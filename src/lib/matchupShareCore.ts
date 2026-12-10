/**
 * « Fiches matchup » shared with a group (supabase/migrations/20261210230000_matchup_boards_shared.sql): the copy one
 * player sends (one champion, one lane, its cards and the rune pages they use), and the reading of the group's copies.
 * The payload is rebuilt from known fields on the way out AND re-checked on the way in (another member's row is
 * untrusted input). Data access takes the Supabase client, so the desktop (main process) and the web app share it.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  isChampionKey, isLane, isVerdict, normalizeContent, normalizeRunePage, parsePerkIds,
  type Lane, type MatchupRow, type RunePageRow,
} from './matchupBoardCore'

export const SHARE_VERSION = 1
const MAX_CARDS = 200
const MAX_PAGES = 200
const ID = /^[A-Za-z0-9_-]{1,64}$/

export interface SharedBoardPayload {
  v: number
  cards: Array<Omit<MatchupRow, 'champion' | 'lane'>>
  pages: RunePageRow[]
}

export interface SharedBoard {
  id: string
  groupId: string
  ownerId: string
  ownerName: string | null
  champion: string
  lane: Lane
  updatedAt: string
  cards: MatchupRow[]
  pages: RunePageRow[]
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const iso = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date(0).toISOString())

function readPage(raw: unknown): RunePageRow | null {
  const x = obj(raw)
  const perkIds = parsePerkIds(x.perkIds)
  if (typeof x.id !== 'string' || !ID.test(x.id) || perkIds.length !== 9 || !Number.isInteger(x.primaryStyleId) || !Number.isInteger(x.subStyleId)) return null
  const base = normalizeRunePage({
    name: typeof x.name === 'string' ? x.name : '', champion: isChampionKey(x.champion) ? x.champion : null, lane: isLane(x.lane) ? x.lane : null,
    primaryStyleId: x.primaryStyleId as number, subStyleId: x.subStyleId as number, perkIds, note: typeof x.note === 'string' ? x.note : '',
  })
  if (!base.name) return null
  return { ...base, id: x.id, keystoneId: perkIds[0], updatedAt: iso(x.updatedAt) }
}

/** The payload of one board: its cards for that champion and lane, and only the rune pages they point at. */
export function buildSharePayload(champion: string, lane: Lane, rows: MatchupRow[], pages: RunePageRow[]): SharedBoardPayload {
  const cards = rows.filter((r) => r.champion === champion && r.lane === lane).slice(0, MAX_CARDS)
  const used = new Set(cards.map((c) => c.runePageId).filter(Boolean))
  return {
    v: SHARE_VERSION,
    cards: cards.map((c) => ({ id: c.id, opponent: c.opponent, verdict: c.verdict, runePageId: c.runePageId, content: normalizeContent(c.content), updatedAt: c.updatedAt })),
    pages: pages.filter((p) => used.has(p.id)).slice(0, MAX_PAGES).map((p) => ({ ...normalizeRunePage(p), id: p.id, keystoneId: p.perkIds[0] ?? p.keystoneId, updatedAt: p.updatedAt })),
  }
}

/** A row of matchup_boards_shared → a board, every field re-checked; null when unusable. */
export function readSharedRow(raw: unknown, names: Map<string, string> = new Map()): SharedBoard | null {
  const r = obj(raw)
  if (typeof r.id !== 'string' || typeof r.group_id !== 'string' || typeof r.owner_id !== 'string') return null
  if (!isChampionKey(r.champion) || !isLane(r.lane)) return null
  const board = obj(r.board)
  const pages = (Array.isArray(board.pages) ? board.pages : []).slice(0, MAX_PAGES).map(readPage).filter((p): p is RunePageRow => !!p)
  const pageIds = new Set(pages.map((p) => p.id))
  const seen = new Set<string>()
  const cards: MatchupRow[] = []
  for (const c of (Array.isArray(board.cards) ? board.cards : []).slice(0, MAX_CARDS)) {
    const x = obj(c)
    if (typeof x.id !== 'string' || !ID.test(x.id) || !isChampionKey(x.opponent) || seen.has(x.opponent)) continue
    seen.add(x.opponent)
    cards.push({
      id: x.id, champion: r.champion, lane: r.lane, opponent: x.opponent,
      verdict: isVerdict(x.verdict) ? x.verdict : null,
      runePageId: typeof x.runePageId === 'string' && pageIds.has(x.runePageId) ? x.runePageId : null,
      content: normalizeContent(x.content), updatedAt: iso(x.updatedAt),
    })
  }
  return {
    id: r.id, groupId: r.group_id, ownerId: r.owner_id, ownerName: names.get(r.owner_id) ?? null,
    champion: r.champion, lane: r.lane, updatedAt: iso(r.updated_at), cards, pages,
  }
}

/** Sends (or replaces) one board in a group. RLS checks the membership and the owner. */
export async function shareBoard(sb: SupabaseClient, uid: string, groupId: string, champion: string, lane: Lane, payload: SharedBoardPayload): Promise<void> {
  const { error } = await sb.from('matchup_boards_shared')
    .upsert({ group_id: groupId, owner_id: uid, champion, lane, board: payload }, { onConflict: 'group_id,owner_id,champion,lane' })
  if (error) throw new Error(error.message)
}

export async function unshareBoard(sb: SupabaseClient, uid: string, groupId: string, champion: string, lane: Lane): Promise<void> {
  const { error } = await sb.from('matchup_boards_shared').delete()
    .eq('group_id', groupId).eq('owner_id', uid).eq('champion', champion).eq('lane', lane)
  if (error) throw new Error(error.message)
}

/** The group's shared boards (RLS: members only), with each owner's display name in the group. */
export async function listSharedBoards(sb: SupabaseClient, groupId: string): Promise<SharedBoard[]> {
  const [{ data, error }, members] = await Promise.all([
    sb.from('matchup_boards_shared').select('id, group_id, owner_id, champion, lane, board, updated_at').eq('group_id', groupId).order('updated_at', { ascending: false }).limit(300),
    sb.from('group_members').select('user_id, display_name').eq('group_id', groupId),
  ])
  if (error) throw new Error(error.message)
  const names = new Map<string, string>((members.data ?? []).map((m: { user_id: string; display_name: string | null }) => [m.user_id, m.display_name ?? '']))
  return (data ?? []).map((row) => readSharedRow(row, names)).filter((b): b is SharedBoard => !!b)
}

// ── Share codes (any Ascend player; supabase/migrations/20261210230100_matchup_board_links.sql) ────────────────────

export const SHARE_CODE = /^[A-Za-z0-9]{16}$/
export interface MyShareCode { code: string; champion: string; lane: Lane; createdAt: string; expiresAt: string }

/** Makes a code for one board (a copy: later edits are not in it). */
export async function createShareCode(sb: SupabaseClient, champion: string, lane: Lane, payload: SharedBoardPayload): Promise<string> {
  const { data, error } = await sb.rpc('create_matchup_board_link', { p_champion: champion, p_lane: lane, p_board: payload })
  if (error) throw new Error(error.message.includes('rate limit') || error.message.includes('cap') ? 'LIMIT' : error.message)
  if (typeof data !== 'string' || !SHARE_CODE.test(data)) throw new Error('BAD_CODE')
  return data
}

/** The board behind a code (re-checked field by field like a group copy), or null (wrong, expired or revoked code). */
export async function readShareCode(sb: SupabaseClient, code: string, names: Map<string, string> = new Map()): Promise<SharedBoard | null> {
  const c = code.trim()
  if (!SHARE_CODE.test(c)) return null
  const { data, error } = await sb.rpc('read_matchup_board_link', { p_code: c })
  if (error) throw new Error(error.message.includes('limit') ? 'LIMIT' : error.message)
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  return readSharedRow({ id: c, group_id: '', owner_id: '', champion: d.champion, lane: d.lane, board: d.board, updated_at: d.created_at }, names)
}

export async function listMyShareCodes(sb: SupabaseClient): Promise<MyShareCode[]> {
  const { data, error } = await sb.rpc('list_my_matchup_board_links')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<Record<string, unknown>>).flatMap((r) => (typeof r.code === 'string' && SHARE_CODE.test(r.code) && isChampionKey(r.champion) && isLane(r.lane)
    ? [{ code: r.code, champion: r.champion, lane: r.lane, createdAt: String(r.created_at), expiresAt: String(r.expires_at) }] : []))
}

export async function revokeShareCode(sb: SupabaseClient, code: string): Promise<boolean> {
  if (!SHARE_CODE.test(code)) return false
  const { data, error } = await sb.rpc('revoke_matchup_board_link', { p_code: code })
  if (error) throw new Error(error.message)
  return data === true
}
