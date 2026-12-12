import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import { normalizeRole } from './teamIdentity'
import type { SoloqGameRow, SoloqGamesResult, TrialRole } from './trials'
import { listGroupStaffLinks, staffLinkedPuuidsOf, type StaffLinkTarget } from './staffLinkedAccountsCore'

/**
 * SoloQ tab of a trial file (user decision of 29/11/2026, docs/contracts/tryouts.md "Onglet SoloQ"): the candidate's
 * latest ranked solo/duo games (queue 420), current season only. Shared by the desktop and the web: only the two
 * Riot calls (list ids, read bodies) differ, passed in as `SoloqDeps`.
 *
 * Rights = reading the trials: the candidate row is read under RLS (owner, coach, manager, analyst), so anyone else
 * gets NOT_FOUND before any Riot call. The puuid is never typed by a client: a guest's is resolved by the server
 * (resolve-guest-puuid), a member's is the verified one of group_members.
 *
 * Pages of 12 (user decision of 29/11). Speed without less data: one id request (100 ids, startTime = season start)
 * covers 8 pages, kept SOLOQ_CACHE_TTL_MS and shared between concurrent callers, and the pages already built are kept
 * too, so reopening a trial file costs no Riot call. Bodies come from each platform's match cache (desktop MatchCache, web
 * in-tab LRU, proxy R2 store), the missing ones fetched in parallel within the proxy budget.
 */

export const SOLOQ_QUEUE = 420
/** User decision of 29/11: 12 games, then « Chercher plus de parties » loads 12 more per click. */
export const SOLOQ_PAGE_SIZE = 12
/** Ids asked per Riot request (Riot's maximum): one request covers 8 pages of games. */
export const SOLOQ_IDS_CHUNK = 100
/** Offset cap: the season's first 1 000 ranked solo games (10 id requests at most). */
export const SOLOQ_MAX_OFFSET = 1000
/**
 * Id lists and pages already loaded are kept this long: reopening a trial file costs no Riot call. A game played
 * meanwhile shows after this delay or with `refresh: true` (the « Actualiser » button).
 */
export const SOLOQ_CACHE_TTL_MS = 30 * 60_000
const REMAKE_SEC = 300

/** A valid page start: a multiple of the page size, from 0 to SOLOQ_MAX_OFFSET. */
export function clampSoloqOffset(offset: number | undefined): number {
  const n = Math.floor(offset ?? 0)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(SOLOQ_MAX_OFFSET, n - (n % SOLOQ_PAGE_SIZE))
}

/** Start of the current season: January 1st 00:00 UTC (same boundary as riotClient.getCurrentSeasonStart). */
export function seasonStartMs(now = Date.now()): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d

/** The candidate's rows from match-v5 bodies: ranked solo, current season, most recent first, one per match. */
export function soloqRows(matches: Iterable<unknown>, puuid: string, sinceMs: number): SoloqGameRow[] {
  const out: SoloqGameRow[] = []
  const seen = new Set<string>()
  for (const m of matches as Iterable<any>) {
    const info = m?.info
    const matchId: string | undefined = m?.metadata?.matchId
    if (!info || !matchId || seen.has(matchId) || info.queueId !== SOLOQ_QUEUE) continue
    const start: number = info.gameStartTimestamp ?? info.gameCreation ?? 0
    if (!(start >= sinceMs)) continue
    const p = (info.participants ?? []).find((x: any) => x?.puuid === puuid)
    if (!p) continue
    seen.add(matchId)
    // gameDuration is in seconds since patch 11.20 (older bodies gave ms, never current season).
    const durationSec = Math.max(0, Math.round(info.gameDuration ?? 0))
    const minutes = durationSec / 60
    const cs = (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0)
    const role = normalizeRole(p.teamPosition || p.individualPosition)
    out.push({
      matchId,
      champion: String(p.championName ?? 'Unknown'),
      role: (['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as string[]).includes(role) ? (role as TrialRole) : null,
      kills: p.kills ?? 0, deaths: p.deaths ?? 0, assists: p.assists ?? 0,
      kda: round(((p.kills ?? 0) + (p.assists ?? 0)) / Math.max(1, p.deaths ?? 0), 2),
      csPerMin: minutes > 0 ? round(cs / minutes, 1) : 0,
      win: !!p.win,
      remake: durationSec > 0 && durationSec < REMAKE_SEC,
      durationSec,
      playedAt: new Date(start).toISOString(),
    })
  }
  return out.sort((a, b) => b.playedAt.localeCompare(a.playedAt))
}

/** Totals over the games that count (remakes left out). */
export function soloqSummary(rows: readonly SoloqGameRow[]): SoloqGamesResult['summary'] {
  const played = rows.filter((r) => !r.remake)
  if (played.length === 0) return { games: 0, wins: 0, winRate: null, kda: null, csPerMin: null }
  const wins = played.filter((r) => r.win).length
  const k = played.reduce((s, r) => s + r.kills + r.assists, 0)
  const d = played.reduce((s, r) => s + r.deaths, 0)
  return {
    games: played.length, wins, winRate: round(wins / played.length, 3),
    kda: round(k / Math.max(1, d), 2),
    csPerMin: round(played.reduce((s, r) => s + r.csPerMin, 0) / played.length, 1),
  }
}

export interface SoloqTarget {
  puuid: string
  platform: string | null
  source: 'guest' | 'member'
  riotId: string | null
  /** 12/12: the other verified accounts the staff linked to this player; their games are merged in. */
  extra?: Array<{ puuid: string; platform: string | null }>
}

const isMissing = (e: { code?: string } | null) => e?.code === '42703' || e?.code === '42P01' || e?.code === 'PGRST205'

/**
 * Whose games to show. The trial file read under RLS gives the rights. A guest with a server-resolved puuid wins
 * (it is the account the staff added), else the linked member's verified puuid. 12/12 (comptes reliés par le staff,
 * user decision): the verified accounts the staff linked to this guest or member count as the same player, their
 * games merged in (`extra`); one of them stands in when the player has no own verified account.
 */
export async function soloqTargetOf(sb: SupabaseClient, candidateId: string): Promise<SoloqTarget> {
  const { data: cand, error } = await sb.from('trial_candidates').select('id, group_id, user_id, guest_id').eq('id', candidateId).maybeSingle()
  if (error && !isMissing(error)) fail(error, 'read candidate')
  if (!cand) throw new Error('NOT_FOUND')
  const c = cand as { group_id: string; user_id: string | null; guest_id: string | null }
  let own: SoloqTarget | null = null
  if (c.guest_id) {
    const { data: g, error: gErr } = await sb.from('group_guest_players')
      .select('game_name, tag_line, platform, puuid, puuid_status').eq('id', c.guest_id).maybeSingle()
    if (gErr && !isMissing(gErr)) fail(gErr, 'read guest')
    const guest = g as { game_name: string; tag_line: string; platform: string; puuid: string | null; puuid_status: string | null } | null
    if (guest?.puuid && guest.puuid_status === 'verified') {
      own = { puuid: guest.puuid, platform: guest.platform, source: 'guest', riotId: `${guest.game_name}#${guest.tag_line}` }
    }
  }
  if (!own && c.user_id) {
    const { data: m, error: mErr } = await sb.from('group_members')
      .select('riot_id, puuid, puuid_status').eq('group_id', c.group_id).eq('user_id', c.user_id).maybeSingle()
    if (mErr && !isMissing(mErr)) fail(mErr, 'read member')
    const member = m as { riot_id: string | null; puuid?: string | null; puuid_status?: string | null } | null
    if (member?.puuid && member.puuid_status === 'verified') {
      own = { puuid: member.puuid, platform: null, source: 'member', riotId: member.riot_id }
    }
  }
  const targets: StaffLinkTarget[] = [...(c.guest_id ? [{ guestId: c.guest_id }] : []), ...(c.user_id ? [{ userId: c.user_id }] : [])]
  return withStaffLinks(sb, c.group_id, targets, own, c.guest_id ? 'guest' : 'member')
}

/**
 * 12/12 (Essais › Comparer): the account of a row of the group's own published roster (team_rosters: a sub, the
 * starter): its puuid, else the verified puuid of the member it is linked to, plus the accounts the staff linked to
 * that member. Read under RLS (group members); a scouted opponent's row is NOT_FOUND. The trials' readers are checked
 * by the caller's screen, the roster being readable by the whole group anyway.
 */
export async function soloqTargetOfRoster(sb: SupabaseClient, groupId: string, rosterId: string): Promise<SoloqTarget> {
  const { data: row, error } = await sb.from('team_rosters')
    .select('id, user_id, ign, tag_line, puuid, scouting_id').eq('group_id', groupId).eq('id', rosterId).maybeSingle()
  if (error && !isMissing(error)) fail(error, 'read roster')
  const r = row as { user_id: string | null; ign: string | null; tag_line: string | null; puuid: string | null; scouting_id: string | null } | null
  if (!r || r.scouting_id) throw new Error('NOT_FOUND')
  const riotId = r.ign ? `${r.ign}${r.tag_line ? `#${r.tag_line}` : ''}` : null
  let own: SoloqTarget | null = r.puuid ? { puuid: r.puuid, platform: null, source: 'member', riotId } : null
  if (!own && r.user_id) {
    const { data: m, error: mErr } = await sb.from('group_members')
      .select('riot_id, puuid, puuid_status').eq('group_id', groupId).eq('user_id', r.user_id).maybeSingle()
    if (mErr && !isMissing(mErr)) fail(mErr, 'read member')
    const member = m as { riot_id: string | null; puuid?: string | null; puuid_status?: string | null } | null
    if (member?.puuid && member.puuid_status === 'verified') own = { puuid: member.puuid, platform: null, source: 'member', riotId: member.riot_id ?? riotId }
  }
  return withStaffLinks(sb, groupId, r.user_id ? [{ userId: r.user_id }] : [], own, 'member')
}

/** The player's own account plus the verified accounts the staff linked to them; NO_RIOT_ACCOUNT without any. */
async function withStaffLinks(sb: SupabaseClient, groupId: string, targets: StaffLinkTarget[], own: SoloqTarget | null, source: SoloqTarget['source']): Promise<SoloqTarget> {
  const links = targets.length ? await listGroupStaffLinks(sb, groupId).catch(() => []) : []
  const linked = targets.flatMap((t) => staffLinkedPuuidsOf(links, t))
  const accounts = [...(own ? [{ puuid: own.puuid, platform: own.platform }] : []), ...linked.map((l) => ({ puuid: l.puuid, platform: l.platform as string | null }))]
  const seen = new Set<string>()
  const unique = accounts.filter((a) => (seen.has(a.puuid) ? false : (seen.add(a.puuid), true)))
  if (unique.length === 0) throw new Error('NO_RIOT_ACCOUNT')
  const [first, ...extra] = unique
  const base: SoloqTarget = own ?? { puuid: first.puuid, platform: first.platform, source, riotId: null }
  return extra.length ? { ...base, extra } : base
}

export interface SoloqDeps {
  /**
   * Ranked solo match ids since `sinceSec`, most recent first: ids `start` to `start + count - 1` of the season, in
   * one Riot request (`count` is SOLOQ_IDS_CHUNK).
   */
  listIds: (puuid: string, platform: string | null, start: number, count: number, sinceSec: number) => Promise<string[]>
  /** Match bodies by id, from the platform's cache first. A missing id = unreadable. */
  bodies: (ids: string[], platform: string | null) => Promise<Map<string, unknown>>
  now?: () => number
}

interface IdEntry { at: number; chunks: Map<number, Promise<string[]>> }
interface PageEntry { at: number; page: Promise<SoloqGamesResult> }

/**
 * Per account and season: the id chunks asked (a chunk being fetched is awaited, never asked twice) and the pages
 * already built (a page with an unreadable game is not kept, so it is retried). Both kept SOLOQ_CACHE_TTL_MS.
 */
const idCache = new Map<string, IdEntry>()
const pageCache = new Map<string, PageEntry>()
const MAX_ACCOUNTS = 200
const MAX_PAGES = 2000

export function resetSoloqCacheForTests(): void { idCache.clear(); pageCache.clear() }

function trim<V>(map: Map<string, V>, max: number): void {
  while (map.size > max) map.delete(map.keys().next().value as string)
}

function idChunk(deps: SoloqDeps, target: SoloqTarget, entry: IdEntry, chunk: number, sinceSec: number): Promise<string[]> {
  let ids = entry.chunks.get(chunk)
  if (!ids) {
    ids = deps.listIds(target.puuid, target.platform, chunk * SOLOQ_IDS_CHUNK, SOLOQ_IDS_CHUNK, sinceSec)
    entry.chunks.set(chunk, ids)
    const mine = ids
    ids.catch(() => { if (entry.chunks.get(chunk) === mine) entry.chunks.delete(chunk) })
  }
  return ids
}

/**
 * One page of the SoloQ tab: SOLOQ_PAGE_SIZE games from `offset` (0, 12, 24…). `hasMore` says whether the button
 * « Chercher plus de parties » has more to load (`nextOffset`). One id request covers 8 pages, the bodies of a page
 * are asked only when the page is. A page already loaded comes back from the cache with no Riot call.
 */
export async function loadSoloqGames(deps: SoloqDeps, target: SoloqTarget, opts: { offset?: number; refresh?: boolean } = {}): Promise<SoloqGamesResult> {
  if (target.extra?.length) return loadSoloqMulti(deps, target, opts)
  const now = deps.now?.() ?? Date.now()
  const offset = clampSoloqOffset(opts.offset)
  const since = seasonStartMs(now)
  const account = `${target.puuid}|${since}`
  let entry = idCache.get(account)
  if (opts.refresh) {
    for (const k of [...pageCache.keys()]) if (k.startsWith(`${account}|`)) pageCache.delete(k)
  }
  if (!entry || opts.refresh || now - entry.at >= SOLOQ_CACHE_TTL_MS) {
    entry = { at: now, chunks: new Map() }
    idCache.set(account, entry)
    trim(idCache, MAX_ACCOUNTS)
  }
  const pageKey = `${account}|${offset}|${entry.at}`
  const cached = pageCache.get(pageKey)
  if (cached && now - cached.at < SOLOQ_CACHE_TTL_MS) return cached.page

  const ids = entry
  const page = (async (): Promise<SoloqGamesResult> => {
    const sinceSec = Math.floor(since / 1000)
    const first = Math.floor(offset / SOLOQ_IDS_CHUNK)
    const last = Math.floor((offset + SOLOQ_PAGE_SIZE - 1) / SOLOQ_IDS_CHUNK)
    const chunks = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => idChunk(deps, target, ids, first + i, sinceSec)))
    // The ids from the first chunk asked, contiguous (a short chunk ends the season's list).
    const known: string[] = []
    for (const c of chunks) { known.push(...c); if (c.length < SOLOQ_IDS_CHUNK) break }
    const base = first * SOLOQ_IDS_CHUNK
    const pageIds = known.slice(offset - base, offset - base + SOLOQ_PAGE_SIZE)
    const after = known.length - (offset - base + SOLOQ_PAGE_SIZE)
    const lastChunkFull = chunks[chunks.length - 1]?.length === SOLOQ_IDS_CHUNK && known.length === chunks.length * SOLOQ_IDS_CHUNK
    const nextOffset = offset + SOLOQ_PAGE_SIZE
    const hasMore = pageIds.length === SOLOQ_PAGE_SIZE && nextOffset <= SOLOQ_MAX_OFFSET && (after > 0 || lastChunkFull)
    const bodies = pageIds.length ? await deps.bodies(pageIds, target.platform) : new Map<string, unknown>()
    const games = soloqRows(pageIds.map((id) => bodies.get(id)).filter(Boolean), target.puuid, since)
    return {
      source: target.source, riotId: target.riotId, games, summary: soloqSummary(games),
      offset, nextOffset: hasMore ? nextOffset : null, hasMore,
      listed: pageIds.length, unreadable: pageIds.filter((id) => !bodies.has(id)).length, fetchedAt: new Date(now).toISOString(),
    }
  })()
  pageCache.set(pageKey, { at: now, page })
  trim(pageCache, MAX_PAGES)
  page.then((r) => { if (r.unreadable > 0) pageCache.delete(pageKey) }, () => pageCache.delete(pageKey))
  return page
}

/** An account's id entry for the season (created, or renewed past the TTL / on refresh). */
function accountEntry(puuid: string, since: number, now: number, refresh: boolean): IdEntry {
  const key = `${puuid}|${since}`
  let entry = idCache.get(key)
  if (!entry || refresh || now - entry.at >= SOLOQ_CACHE_TTL_MS) {
    entry = { at: now, chunks: new Map() }
    idCache.set(key, entry)
    trim(idCache, MAX_ACCOUNTS)
  }
  return entry
}

/** Riot match ids grow with time on a platform: the number orders games of several accounts (most recent first). */
const idOrder = (id: string) => Number(id.split('_')[1]) || 0

/**
 * 12/12 (comptes reliés par le staff): a page over several accounts of the same player. Each account's ids are listed
 * as far as the page needs (same cached chunks as one account), merged newest first, then only the page's bodies are
 * read, each from its account's platform.
 */
async function loadSoloqMulti(deps: SoloqDeps, target: SoloqTarget, opts: { offset?: number; refresh?: boolean }): Promise<SoloqGamesResult> {
  const now = deps.now?.() ?? Date.now()
  const offset = clampSoloqOffset(opts.offset)
  const since = seasonStartMs(now)
  const accounts = [{ puuid: target.puuid, platform: target.platform }, ...(target.extra ?? [])]
  const multiKey = `${accounts.map((a) => a.puuid).sort().join('+')}|${since}`
  if (opts.refresh) for (const k of [...pageCache.keys()]) if (k.startsWith(`${multiKey}|`)) pageCache.delete(k)
  const entries = accounts.map((a) => accountEntry(a.puuid, since, now, !!opts.refresh))
  const pageKey = `${multiKey}|${offset}|${Math.min(...entries.map((e) => e.at))}`
  const cached = pageCache.get(pageKey)
  if (cached && now - cached.at < SOLOQ_CACHE_TTL_MS) return cached.page

  const page = (async (): Promise<SoloqGamesResult> => {
    const sinceSec = Math.floor(since / 1000)
    const need = offset + SOLOQ_PAGE_SIZE + 1
    // Each account's ids, chunk after chunk, until it has `need` or its season list ends.
    const lists = await Promise.all(accounts.map(async (a, i) => {
      const ids: string[] = []
      let full = false
      for (let chunk = 0; ids.length < need; chunk++) {
        const c = await idChunk(deps, { ...target, puuid: a.puuid, platform: a.platform }, entries[i], chunk, sinceSec)
        ids.push(...c)
        full = c.length === SOLOQ_IDS_CHUNK
        if (!full) break
      }
      return { account: a, ids, more: full || ids.length >= need }
    }))
    const merged = lists.flatMap((l) => l.ids.map((id) => ({ id, account: l.account }))).sort((x, y) => idOrder(y.id) - idOrder(x.id))
    const seen = new Set<string>()
    const unique = merged.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
    const slice = unique.slice(offset, offset + SOLOQ_PAGE_SIZE)
    const nextOffset = offset + SOLOQ_PAGE_SIZE
    const hasMore = slice.length === SOLOQ_PAGE_SIZE && nextOffset <= SOLOQ_MAX_OFFSET && (unique.length > nextOffset || lists.some((l) => l.more))
    const games: SoloqGameRow[] = []
    let unreadable = 0
    await Promise.all(accounts.map(async (a) => {
      const ids = slice.filter((m) => m.account === a).map((m) => m.id)
      if (!ids.length) return
      const bodies = await deps.bodies(ids, a.platform)
      unreadable += ids.filter((id) => !bodies.has(id)).length
      games.push(...soloqRows(ids.map((id) => bodies.get(id)).filter(Boolean), a.puuid, since))
    }))
    games.sort((x, y) => y.playedAt.localeCompare(x.playedAt))
    return {
      source: target.source, riotId: target.riotId, games, summary: soloqSummary(games),
      offset, nextOffset: hasMore ? nextOffset : null, hasMore,
      listed: slice.length, unreadable, fetchedAt: new Date(now).toISOString(),
    }
  })()
  pageCache.set(pageKey, { at: now, page })
  trim(pageCache, MAX_PAGES)
  page.then((r) => { if (r.unreadable > 0) pageCache.delete(pageKey) }, () => pageCache.delete(pageKey))
  return page
}
