/**
 * Drafter: the link made with a scrim or tournament event (SPEC_DRAFTER_11-12.md 5.10, migration 20261218000000).
 * The series and its two tokens exist as soon as the event does (a server trigger). The room itself is created at its
 * real opening: by the holder's page at the scheduled time, or earlier on « Ouvrir maintenant », or later by any
 * confirmed member of the group. Desktop (IPC) and web call these with their own Supabase client.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { draftShortLink } from './draftLaunchCore'

export interface EventDraftLink {
  seriesId: string
  /** null for a player who is not holder: only the holder, the staff and the calendar editors read the tokens (AL-3) */
  adverseLink: string | null
  spectatorLink: string | null
  /** the member's own link: the room's address, no token, opened with their account */
  memberLink: string
  /** ISO time the room opens (the event's start) */
  scheduledAt: string
  /** ISO time the room really opened, null before */
  openedAt: string | null
  status: 'open' | 'ended'
}

const TOKEN = /^[A-Za-z0-9_-]{32}$/
const SERIES_ID = /^[A-Za-z0-9_-]{8,32}$/
export const DRAFT_ROOM_ORIGIN = 'https://app.asc3nd.app'
/** A member's own link to the room (no token: the room recognises them by their account). */
export const draftMemberLink = (id: string): string => `${DRAFT_ROOM_ORIGIN}/draft/${id}`

/** A row of draft_series with its embedded draft_series_links, as PostgREST returns it. Null when unusable. */
export function toEventDraftLink(row: unknown): EventDraftLink | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  const raw = Array.isArray(r.draft_series_links) ? r.draft_series_links[0] : r.draft_series_links
  if (typeof r.id !== 'string' || !SERIES_ID.test(r.id) || typeof r.scheduled_at !== 'string') return null
  // No row: row security hides the tokens from this member (AL-3). A row: both tokens must be valid.
  let tokens: { adverse: string; spectator: string } | null = null
  if (raw && typeof raw === 'object') {
    const l = raw as Record<string, unknown>
    if (typeof l.adverse_token !== 'string' || typeof l.spectator_token !== 'string' || !TOKEN.test(l.adverse_token) || !TOKEN.test(l.spectator_token)) return null
    tokens = { adverse: l.adverse_token, spectator: l.spectator_token }
  } else if (raw !== null && raw !== undefined) {
    return null
  }
  return {
    seriesId: r.id,
    adverseLink: tokens ? draftShortLink(r.id, tokens.adverse) : null,
    spectatorLink: tokens ? draftShortLink(r.id, tokens.spectator) : null,
    memberLink: draftMemberLink(r.id),
    scheduledAt: r.scheduled_at,
    openedAt: typeof r.opened_at === 'string' ? r.opened_at : null,
    status: r.status === 'ended' ? 'ended' : 'open',
  }
}

/** The event's link, null when it has none (or when the database does not have the migration yet). */
export async function loadEventDraftLink(sb: SupabaseClient, eventId: string): Promise<EventDraftLink | null> {
  const { data, error } = await sb
    .from('draft_series')
    .select('id,scheduled_at,opened_at,status,draft_series_links(adverse_token,spectator_token)')
    .eq('event_id', eventId)
    .eq('auto', true)
    .maybeSingle()
  if (error) {
    // not deployed yet: no column `auto`, no table of links
    if (error.code === '42703' || error.code === '42P01' || error.code === 'PGRST200' || error.code === 'PGRST204') return null
    throw new Error('UNREACHABLE')
  }
  return toEventDraftLink(data)
}

export type AutoLinkErrorCode = 'FORBIDDEN' | 'INVALID_EVENT' | 'DAILY_LIMIT' | 'TOO_EARLY' | 'INVALID_SERIES' | 'NO_SESSION' | 'ROOM_FAILED' | 'UNREACHABLE'
const CODES: AutoLinkErrorCode[] = ['FORBIDDEN', 'INVALID_EVENT', 'DAILY_LIMIT', 'TOO_EARLY', 'INVALID_SERIES', 'NO_SESSION', 'ROOM_FAILED']

/** Screens translate the code (`draftAutoLink.errors.<CODE>`). */
export function autoLinkErrorCode(err: unknown): AutoLinkErrorCode {
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? '')
  for (const c of CODES) if (msg.includes(c)) return c
  return 'UNREACHABLE'
}

/** « Créer le lien »: an event made before the feature, or one a cap skipped. Returns the link. */
export async function ensureEventDraftLink(sb: SupabaseClient, eventId: string): Promise<EventDraftLink> {
  const { error } = await sb.rpc('ensure_event_draft_series', { p_event: eventId })
  if (error) throw new Error(autoLinkErrorCode(error))
  const link = await loadEventDraftLink(sb, eventId)
  if (!link) throw new Error('UNREACHABLE')
  return link
}

// ---------------------------------------------------------------- the room page, before the room exists

export type DraftGate =
  | { state: 'unknown' | 'manual' | 'forbidden' }
  | {
      state: 'waiting' | 'open'
      scheduledAt: string
      /** the database's clock when it answered, to correct the countdown */
      serverTime: string
      kind: string | null
      teamAName: string
      teamBName: string
      member: boolean
      holder: boolean
      canOpen: boolean
    }

/** The RPC's answer, checked. Null for anything unexpected (the page then shows the room as before). */
export function parseGate(x: unknown): DraftGate | null {
  if (!x || typeof x !== 'object') return null
  const g = x as Record<string, unknown>
  if (g.state === 'unknown' || g.state === 'manual' || g.state === 'forbidden') return { state: g.state }
  if (g.state !== 'waiting' && g.state !== 'open') return null
  if (typeof g.scheduledAt !== 'string' || typeof g.serverTime !== 'string' || typeof g.teamAName !== 'string' || typeof g.teamBName !== 'string') return null
  return {
    state: g.state,
    scheduledAt: g.scheduledAt,
    serverTime: g.serverTime,
    kind: typeof g.kind === 'string' ? g.kind : null,
    teamAName: g.teamAName,
    teamBName: g.teamBName,
    member: g.member === true,
    holder: g.holder === true,
    canOpen: g.canOpen === true,
  }
}

/** Null when the RPC is not reachable or not deployed: the page shows the room exactly as before. */
export async function readDraftGate(sb: SupabaseClient, seriesId: string, token: string | null): Promise<DraftGate | null> {
  if (!SERIES_ID.test(seriesId)) return { state: 'unknown' }
  const { data, error } = await sb.rpc('draft_series_gate', { p_series: seriesId, p_token: token })
  if (error) return null
  return parseGate(data)
}

/** What the waiting room shows, from the gate and the server's « now ». */
export type WaitView = 'countdown' | 'late' | 'open'
export function waitView(gate: Extract<DraftGate, { state: 'waiting' | 'open' }>, serverNow: number): WaitView {
  if (gate.state === 'open') return 'open'
  return serverNow < Date.parse(gate.scheduledAt) ? 'countdown' : 'late'
}

/** Days, hours, minutes, seconds left (never negative). */
export function countdownParts(ms: number): { d: number; h: number; m: number; s: number } {
  const t = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 }
}

/** « 2 j 04:05:09 », « 04:05:09 », « 05:09 ». */
export function formatCountdown(ms: number, dayUnit = 'j'): string {
  const { d, h, m, s } = countdownParts(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const clock = h > 0 || d > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
  return d > 0 ? `${d} ${dayUnit} ${clock}` : clock
}

/**
 * Opens the room of a series made with its event: claim (the caller becomes holder, the server checks the time),
 * then the worker creates the room with the tokens of the shared link. A room that already exists is fine.
 */
export async function openAutoRoom(sb: SupabaseClient, workerBase: string, seriesId: string, champions: string[], ddragonVersion: string): Promise<void> {
  const { data: sess } = await sb.auth.getSession()
  const jwt = sess.session?.access_token
  if (!jwt) throw new Error('NO_SESSION')
  const { error } = await sb.rpc('claim_draft_series', { p_series: seriesId })
  if (error) throw new Error(autoLinkErrorCode(error))
  await createRoomIfMissing(workerBase, jwt, seriesId, champions, ddragonVersion)
}

/** POST /v1/series: 201 created, 409 already there (both fine). 403 when someone else holds the series. */
export async function createRoomIfMissing(workerBase: string, jwt: string, seriesId: string, champions: string[], ddragonVersion: string): Promise<'created' | 'exists'> {
  let res: Response
  try {
    res = await fetch(`${workerBase.replace(/\/+$/, '')}/v1/series`, {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json' },
      body: JSON.stringify({ seriesId, champions, ddragonVersion }),
    })
  } catch {
    throw new Error('UNREACHABLE')
  }
  if (res.status === 201) return 'created'
  if (res.status === 409) return 'exists'
  if (res.status === 403) throw new Error('FORBIDDEN')
  if (res.status === 429) throw new Error('DAILY_LIMIT')
  throw new Error('ROOM_FAILED')
}
