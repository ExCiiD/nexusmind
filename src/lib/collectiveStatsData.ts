/**
 * Loading of the Lot 13 collective stats (collectiveStatsCore.ts), shared by the desktop (electron/main/ipc/
 * collectiveStats.ipc.ts) and the web (web/src/teamStatsWeb.ts), which only give their access: the roster, the flex id
 * lists, the match bodies (cache first) and the imported games. docs/contracts/lot13-stats-collectives.md.
 *
 * Speed without fetching less:
 *  - one result per (team, source, period, minTogether) kept 5 min, and a computation already running is awaited;
 *  - the flex id lists are read BY DATE (from the previous window or the 8 weeks, whichever is older; every page), in
 *    parallel per player, each list kept 5 min and shared between periods and sources;
 *  - only the games listed for `minTogether` players are read, cache first, in chunks with a progress callback;
 *  - no Riot call at all for the Scrim / Tournoi sources.
 */
import { indexMatchIds, matchLikeFromCustom, matchLikeFromRiot, sharedMatchIds } from './scoutingCore'
import {
  collectiveStats, customPlayedAt, loadFrom, riotPlayedAt, splitStartMs,
  type CollectiveMember, type CollectiveSource, type CollectiveStats, type CollectiveStatsOptions, type DatedMatch,
} from './collectiveStatsCore'
import { kpiWeekSeries, weekOfDay, calendarWeeks, type KpiSeriesInputs, type TrackedKpiRef } from './followupKpiSeriesCore'
import type { FollowupKpiSeries } from './teamFollowup'
import type { RankReferenceTable } from './rankReferenceCore'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DatedSessionGame, GameSource } from './collectiveStatsCore'
import type { RiotIdMember } from './teamSessionStatsCore'
import { loadSessionMembers } from './sessionRosterCore'
import { buildSessionsReview, type ReviewSessionMeta, type SessionsReview, type SessionsReviewOptions } from './sessionsReviewCore'
import { matchIdOfSourceFile, type SessionGameRow } from './sessionCustomGames'
import { extractTeamTimeline, isCurrentTimeline, needsLocalReread } from './teamTimelineCore'
import { memberMatcher } from './memberMatch'
import type { TeamGameTimeline } from './analyst'

export interface CollectiveRosterMember extends CollectiveMember { region: string | null }
export interface CollectiveCustomGame {
  gameType: string; durationSec: number; participantsJson: string; gameDate?: string | Date | null
  /** v2: the row id (`session:<team_session_games id>` for a session game), its session and replay file, to find its timeline. */
  id?: string; sessionId?: string | null; sourceFile?: string | null
}

export interface CollectiveStatsDeps {
  /** The team's roster (members and the guests that count), puuids resolved when possible. */
  roster: () => Promise<CollectiveRosterMember[]>
  /** Flex (440) ids of an account since `sinceSec`, every page, newest first. */
  listFlexIds: (puuid: string, region: string, sinceSec: number) => Promise<string[]>
  /** Match bodies, cache first; `region` of each id from the members who listed it. Missing ids are left out. */
  bodies: (byRegion: Map<string, string[]>) => Promise<Map<string, unknown>>
  /** The team's imported scrim / tournament games. */
  customs: () => Promise<CollectiveCustomGame[]>
  /** The season's rank reference (rankReference.currentReference). */
  reference: () => RankReferenceTable | null
  /** 02/12: the group's team session games since `fromMs` and the sheets' members (readSessionSheetGames). */
  sessions?: (fromMs: number) => Promise<{ games: DatedSessionGame[]; members: RiotIdMember[] }>
  onProgress?: (done: number, total: number) => void
  now?: () => number
  /**
   * v2 (10/12): a flex game's match-v5 timeline, cache first (desktop: matchStore, then Riot in the background). A flex
   * game outside any team session (before Ascend too) then carries the same figures as a session game. Null = unknown.
   */
  timeline?: (matchId: string, region: string) => Promise<any | null>
}

export const COLLECTIVE_TTL_MS = 5 * 60_000
const BODY_CHUNK = 25

const results = new Map<string, { at: number; value: Promise<CollectiveStats> }>()
const idLists = new Map<string, { at: number; ids: Promise<string[]> }>()
/** v2: the inputs of a (team, source, period, min), so a change of the shared filters only computes again in memory. */
const inputsCache = new Map<string, { at: number; value: Promise<CollectiveInputs> }>()
/** v2: timeline summaries of flex games outside the sessions, by match id and side (extracted once per app run). */
const summaries = new Map<string, Promise<TeamGameTimeline | null>>()
const SUMMARY_KEEP = 2000
const TIMELINE_PARALLEL = 4

export function resetCollectiveStatsCacheForTests(): void { results.clear(); idLists.clear(); inputsCache.clear(); summaries.clear() }

/** The filters' part of a result key (roles and unchecked rows sorted, so the same choice is the same key). */
export function filtersKey(opts: Pick<CollectiveStatsOptions, 'unplanned' | 'roles' | 'excluded'>): string {
  const roles = Object.entries(opts.roles ?? {}).filter(([, v]) => !!v).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(',')
  return `${opts.unplanned === false ? 'u0' : 'u1'}|${roles}|${[...(opts.excluded ?? [])].sort().join(',')}`
}

export function loadCollectiveStats(teamKey: string, opts: CollectiveStatsOptions, deps: CollectiveStatsDeps): Promise<CollectiveStats> {
  const now = (deps.now ?? Date.now)()
  const minTogether = Math.min(5, Math.max(2, opts.minTogether ?? 3))
  const key = `${teamKey}|${opts.source}|${opts.period}|${minTogether}|${filtersKey(opts)}`
  const hit = results.get(key)
  if (!opts.refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) return hit.value
  const value = compute(teamKey, opts, minTogether, deps, now, !!opts.refresh)
  const entry = { at: now, value }
  results.set(key, entry)
  value.catch(() => { if (results.get(key) === entry) results.delete(key) })
  return value
}

function listOnce(deps: CollectiveStatsDeps, puuid: string, region: string, sinceSec: number, now: number, refresh: boolean): Promise<string[]> {
  // Keyed by day so a list taken for 30 j serves 7 j and the weeks too (a later start is a subset).
  const key = `${puuid}|${region}|${Math.floor(sinceSec / 86_400)}`
  const hit = idLists.get(key)
  if (!refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) return hit.ids
  const ids = deps.listFlexIds(puuid, region, sinceSec)
  const entry = { at: now, ids }
  idLists.set(key, entry)
  ids.catch(() => { if (idLists.get(key) === entry) idLists.delete(key) })
  return ids
}

async function compute(teamKey: string, opts: CollectiveStatsOptions, minTogether: number, deps: CollectiveStatsDeps, now: number, refresh: boolean): Promise<CollectiveStats> {
  // v2: the inputs are kept 5 min per (team, source, period, min): changing a shared filter computes in memory.
  const fullKey = `${teamKey}|${opts.source}|${opts.period}|${minTogether}`
  const hit = inputsCache.get(fullKey)
  let inputs: Promise<CollectiveInputs>
  if (!refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) inputs = hit.value
  else {
    inputs = buildInputs(opts.source, loadFrom(opts.period, now), minTogether, deps, now, refresh)
    const entry = { at: now, value: inputs }
    inputsCache.set(fullKey, entry)
    inputs.catch(() => { if (inputsCache.get(fullKey) === entry) inputsCache.delete(fullKey) })
  }
  const { roster, games, sessions } = await inputs
  // Imported games keep today's rule (Custom stats: one roster player is enough), flex games need minTogether; « Toutes »
  // keeps the Combined rule (minTogether for all), as the page did.
  const rule = opts.source === 'scrim' || opts.source === 'tournament' ? 1 : minTogether
  return collectiveStats(roster, games, {
    source: opts.source, period: opts.period, minTogether: rule, now, reference: deps.reference(), sessions: sessions ?? undefined,
    unplanned: opts.unplanned, roles: opts.roles, excluded: opts.excluded,
  })
}

/** Our side in a Riot match: the side with the most roster players. */
function ourTeamOf(body: any, match: (p: any) => unknown): 100 | 200 | null {
  const ps: any[] = body?.info?.participants ?? []
  const n = (t: number) => ps.filter((p) => p.teamId === t && match(p)).length
  if (!n(100) && !n(200)) return null
  return n(100) >= n(200) ? 100 : 200
}

/** A flex game's summary: the timeline (cache first) read once per match and side, null when no timeline is available. */
function flexSummary(deps: CollectiveStatsDeps, matchId: string, region: string, body: any, ourTeamId: 100 | 200): Promise<TeamGameTimeline | null> {
  const key = `${matchId}|${ourTeamId}`
  const hit = summaries.get(key)
  if (hit) return hit
  if (summaries.size > SUMMARY_KEEP) summaries.delete(summaries.keys().next().value as string)
  const value = (deps.timeline ? deps.timeline(matchId, region) : Promise.resolve(null)).then((tl) => {
    if (!tl) return null
    try { return extractTeamTimeline(body, tl, { gameId: matchId, matchId, source: 'flex', ourTeamId, opponentName: null }) } catch { return null }
  }).catch(() => null)
  summaries.set(key, value)
  value.then((v) => { if (v == null && summaries.get(key) === value) summaries.delete(key) }).catch(() => {})
  return value
}

interface CollectiveInputs {
  roster: CollectiveRosterMember[]
  games: DatedMatch[]
  sessions: { games: DatedSessionGame[]; members: RiotIdMember[] } | null
}

/** The roster and the dated games of a source since `from` (03/12: taken out of compute, unchanged, for the follow-up curves). */
async function buildInputs(source: CollectiveSource, from: number, minTogether: number, deps: CollectiveStatsDeps, now: number, refresh: boolean, withTimelines = true): Promise<CollectiveInputs> {
  const wantsFlex = source === 'all' || source === 'flex'
  const wantsCustom = source !== 'flex'
  const sinceSec = Math.floor(from / 1000)

  // The session sheets are read in parallel with the rest (database only, no Riot); a failure only drops them.
  const sessionsP = deps.sessions ? deps.sessions(from).catch(() => null) : Promise.resolve(null)
  const [roster, customs] = await Promise.all([deps.roster(), wantsCustom ? deps.customs().catch(() => []) : Promise.resolve([])])
  const games: DatedMatch[] = []
  const bodyOf = new Map<string, any>()
  const regionOfMatch = new Map<string, string>()

  if (wantsFlex) {
    const resolved = roster.filter((m): m is CollectiveRosterMember & { puuid: string; region: string } => !!m.puuid && !!m.region)
    const index = new Map<string, Set<string>>()
    const regionOf = new Map<string, string>()
    // 12/12: every account of a player (main, own linked accounts, accounts the staff linked) is listed, and the index
    // counts the PLAYER (row id) once, so a player's smurf brings his flex games and two of his accounts never make two.
    await Promise.all(resolved.flatMap((m) => {
      const puuids = [...new Set([m.puuid, ...(m.accounts ?? []).map((a) => a.puuid).filter((p): p is string => !!p)])]
      return puuids.map(async (puuid) => {
        // One account's list failing only drops that account's games.
        const ids = await listOnce(deps, puuid, m.region, sinceSec, now, refresh).catch(() => [] as string[])
        indexMatchIds(index, m.id, ids)
        for (const id of ids) if (!regionOf.has(id)) regionOf.set(id, m.region)
      })
    }))
    const wanted = sharedMatchIds(index, minTogether)
    let done = 0
    deps.onProgress?.(0, wanted.length)
    const chunks: string[][] = []
    for (let i = 0; i < wanted.length; i += BODY_CHUNK) chunks.push(wanted.slice(i, i + BODY_CHUNK))
    await Promise.all(chunks.map(async (chunk) => {
      const byRegion = new Map<string, string[]>()
      for (const id of chunk) { const r = regionOf.get(id) ?? 'EUW1'; byRegion.set(r, [...(byRegion.get(r) ?? []), id]) }
      const got = await deps.bodies(byRegion).catch(() => new Map<string, unknown>())
      for (const id of chunk) {
        const body = got.get(id) as any
        if (!body) continue
        const playedAt = riotPlayedAt(body)
        if (playedAt != null && playedAt < from) continue
        bodyOf.set(id, body)
        regionOfMatch.set(id, regionOf.get(id) ?? 'EUW1')
        games.push({ ...matchLikeFromRiot(body), playedAt, source: 'flex', matchId: id } as DatedMatch)
      }
      done += chunk.length
      deps.onProgress?.(done, wanted.length)
    }))
  }

  const sessions = await sessionsP
  // v2: the session games by id and by match id, to give every game its session, its Riot match and its summary.
  const sessionById = new Map((sessions?.games ?? []).map((g) => [g.input.id, g]))
  const sessionByMatch = new Map((sessions?.games ?? []).filter((g) => g.input.matchId).map((g) => [g.input.matchId, g]))
  const fromSession = (sg: DatedSessionGame | undefined, key: string): DatedMatch['raw'] | undefined => sg ? {
    key, matchJson: sg.input.matchJson ?? null, summary: isCurrentTimeline(sg.input.timelineSummary) ? sg.input.timelineSummary : null,
    ourTeamId: sg.input.ourTeamId ?? null, sessionId: sg.sessionId, unplanned: !!sg.unplanned,
  } : undefined

  for (const c of customs) {
    const source = c.gameType === 'tournament' ? 'tournament' : c.gameType === 'scrim' ? 'scrim' : null
    if (!source) continue
    const twin = c.id?.startsWith('session:') ? sessionById.get(c.id.slice(8)) : (() => { const id = matchIdOfSourceFile(c.sourceFile); return id ? sessionByMatch.get(id) : undefined })()
    const key = c.id ?? `${source}:${customPlayedAt(c) ?? 0}:${c.durationSec}`
    games.push({ ...matchLikeFromCustom(c), playedAt: customPlayedAt(c), source, raw: fromSession(twin, key) ?? { key, matchJson: null, summary: null, ourTeamId: null, sessionId: c.sessionId ?? null, unplanned: false } })
  }

  // v2: each flex game its session (when it is one), else its timeline summary read here (before Ascend too).
  if (wantsFlex) {
    const match = memberMatcher(roster)
    const todo: Array<() => Promise<void>> = []
    for (const g of games) {
      if (g.source !== 'flex' || !g.matchId) continue
      const sg = sessionByMatch.get(g.matchId)
      if (sg) { g.raw = fromSession(sg, g.matchId); continue }
      const body = bodyOf.get(g.matchId)
      const side = ourTeamOf(body, match)
      g.raw = { key: g.matchId, matchJson: body ?? null, summary: null, ourTeamId: side, sessionId: null, unplanned: false }
      if (!side || !body) continue
      const raw = g.raw
      const id = g.matchId
      todo.push(async () => { raw.summary = await flexSummary(deps, id, regionOfMatch.get(id) ?? 'EUW1', body, side) })
    }
    if (todo.length && deps.timeline && withTimelines) {
      let next = 0
      let done = 0
      deps.onProgress?.(0, todo.length)
      await Promise.all(Array.from({ length: Math.min(TIMELINE_PARALLEL, todo.length) }, async () => {
        while (next < todo.length) { await todo[next++](); deps.onProgress?.(++done, todo.length) }
      }))
    }
  }
  // 02/12: a flex game of a team session counts as flex even when the flex lists did not give it (same match id: once).
  // The scrim / tournament session games come with the imported ones (deps.customs, mergeSessionGames).
  if (wantsFlex && sessions) {
    const have = new Set(games.filter((g) => g.source === 'flex').map((g) => (g as { matchId?: string }).matchId).filter(Boolean))
    for (const sg of sessions.games) {
      if (sg.source !== 'flex' || have.has(sg.input.matchId)) continue
      if (sg.playedAt != null && sg.playedAt < from) continue
      have.add(sg.input.matchId)
      games.push({ ...matchLikeFromRiot(sg.input.matchJson), playedAt: sg.playedAt, source: 'flex', matchId: sg.input.matchId, raw: fromSession(sg, sg.input.matchId) } as DatedMatch)
    }
  }
  return { roster, games, sessions: sessions ? { games: sessions.games, members: sessions.members } : null }
}

// ── 03/12 · Lot 19: the weekly curves of the tracked KPIs (followupKpiSeriesCore) ────────────────────────────────

const seriesInputs = new Map<string, { at: number; value: Promise<KpiSeriesInputs> }>()
export function resetKpiSeriesCacheForTests(): void { seriesInputs.clear() }

/**
 * The tracked KPIs' weekly curves of a team: the Stats collectives inputs (source « Toutes », default rule of 3 roster
 * players) from the oldest week needed (the weeks shown or a « point posé » week, never before the season start), then
 * the screens' own computations week by week. The inputs are kept 5 min per team and start day, like the stats.
 */
export async function loadKpiSeries(
  teamKey: string, kpis: readonly TrackedKpiRef[], deps: CollectiveStatsDeps,
  opts: { weeks?: number; myUserId: string | null; refresh?: boolean; filters?: KpiSeriesInputs['filters'] },
): Promise<FollowupKpiSeries> {
  const now = (deps.now ?? Date.now)()
  const weeks = Math.min(Math.max(Math.trunc(opts.weeks ?? 6) || 6, 1), 26)
  const oldest = Math.min(calendarWeeks(now, weeks)[0].from, ...kpis.map((k) => weekOfDay(k.pinnedOn).from))
  const from = Math.max(splitStartMs(now), oldest)
  // 10/12: « min du roster » of the Stats collectives shared filters (3 by default); the list reads that many players.
  const minTogether = Math.min(5, Math.max(2, opts.filters?.minTogether ?? 3))
  const key = `${teamKey}|${Math.floor(from / 86_400_000)}|${minTogether}`
  const hit = seriesInputs.get(key)
  let value: Promise<KpiSeriesInputs>
  if (!opts.refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) value = hit.value
  else {
    // 10/12: with the flex timelines (cache first), so the Récap / Objectifs KPIs have their games.
    value = buildInputs('all', from, minTogether, deps, now, !!opts.refresh).then((i) => ({ members: i.roster, matches: i.games, minTogether, sessions: i.sessions }))
    const entry = { at: now, value }
    seriesInputs.set(key, entry)
    value.catch(() => { if (seriesInputs.get(key) === entry) seriesInputs.delete(key) })
  }
  const inputs = await value
  return kpiWeekSeries(opts.filters ? { ...inputs, filters: opts.filters } : inputs, kpis, { now, weeks, myUserId: opts.myUserId })
}

/**
 * The group's team session games since `fromMs` (team_session_games with their stored match and timeline summary, under
 * RLS: any member of the group), with their source: flex for queue 440, else tournament when the session's event is a
 * tournament, else scrim. Paged reads, no Riot call. Shared by the desktop and the web.
 */
export interface SessionSheetData { games: DatedSessionGame[]; members: RiotIdMember[]; sessions: ReviewSessionMeta[] }

export async function readSessionSheetGames(
  sb: SupabaseClient, groupId: string, fromMs: number, onProgress?: (done: number, total: number) => void,
  opts: { timeline?: boolean } = {},
): Promise<SessionSheetData> {
  const [sessionsRes, members] = await Promise.all([
    // 10/12: '*' so team_sessions.unplanned is read once the column exists, and missing (false) before.
    sb.from('team_sessions').select('*').eq('group_id', groupId),
    loadSessionMembers(sb, groupId),
  ])
  if (sessionsRes.error) throw new Error(sessionsRes.error.message)
  type Row = { id: string; calendar_event_id: string | null; event_kind: string | null; event_title: string | null; event_starts_at: string | null; started_at: string | null; created_at: string | null; unplanned?: boolean | null }
  const rows = (sessionsRes.data ?? []) as Row[]
  if (rows.length === 0) return { games: [], members, sessions: [] }
  // The slot's kind is copied on the session (20261120110436); older rows without it read their calendar event.
  const eventIds = [...new Set(rows.filter((s) => !s.event_kind).map((s) => s.calendar_event_id).filter(Boolean))] as string[]
  const kinds = new Map<string, string>()
  await Promise.all(Array.from({ length: Math.ceil(eventIds.length / 100) }, async (_, i) => {
    const { data } = await sb.from('calendar_events').select('id, kind').in('id', eventIds.slice(i * 100, i * 100 + 100))
    for (const e of (data ?? []) as Array<{ id: string; kind: string }>) kinds.set(e.id, e.kind)
  }))
  const kindOf = new Map(rows.map((s) => [s.id, s.event_kind ?? (s.calendar_event_id ? kinds.get(s.calendar_event_id) ?? null : null)]))
  const dateOf = (v: string | null) => (v ? Date.parse(v) || null : null)
  const sessions: ReviewSessionMeta[] = rows.map((s) => ({
    id: s.id, title: s.event_title ?? null, eventKind: kindOf.get(s.id) ?? null,
    startsAt: dateOf(s.event_starts_at) ?? dateOf(s.started_at) ?? dateOf(s.created_at),
    unplanned: s.unplanned === true,
  }))
  const unplannedIds = new Set(rows.filter((s) => s.unplanned === true).map((s) => s.id))
  const games: DatedSessionGame[] = []
  const ids = rows.map((s) => s.id)
  const pages: string[][] = []
  for (let i = 0; i < ids.length; i += 50) pages.push(ids.slice(i, i + 50))
  // The timeline summary is left out when only the match is needed (the imports list, mergeSessionGames).
  const columns: string = opts.timeline === false ? 'id, session_id, match_id, created_at, match_json, our_team_id' : 'id, session_id, match_id, created_at, match_json, our_team_id, timeline_summary'
  let done = 0
  onProgress?.(0, pages.length)
  await Promise.all(pages.map(async (page) => {
    const { data } = await sb.from('team_session_games')
      .select(columns)
      .in('session_id', page).eq('status', 'fetched')
    for (const g of (data ?? []) as unknown as Array<{ id: string; session_id: string; match_id: string; created_at: string; match_json: any; our_team_id: 100 | 200 | null; timeline_summary: unknown }>) {
      if (!g.match_json) continue
      const at = riotPlayedAt(g.match_json) ?? (Date.parse(g.created_at) || null)
      if (at != null && at < fromMs) continue
      const source: GameSource = g.match_json?.info?.queueId === 440 ? 'flex' : kindOf.get(g.session_id) === 'tournament' ? 'tournament' : 'scrim'
      games.push({
        playedAt: at, source, sessionId: g.session_id,
        input: { id: g.id, matchId: g.match_id, matchJson: g.match_json, ourTeamId: g.our_team_id, timelineSummary: g.timeline_summary ?? null },
        unplanned: unplannedIds.has(g.session_id),
      })
    }
    onProgress?.(++done, pages.length)
  }))
  return { games, members, sessions }
}

// ── 02/12: team session games as custom games (« capté automatiquement ») ──────────────────────────────────────

const sessionRows = new Map<string, { at: number; rows: Promise<SessionGameRow[]> }>()
const SESSION_ROWS_TTL_MS = 60_000

/**
 * Every team session game of the group (no timeline: the match only), for mergeSessionGames. Kept 60 s per group: the
 * imports list, the Scrim / Tournoi stats and an import's duplicate check read it in a row.
 */
export function readSessionGameRows(sb: SupabaseClient, groupId: string, now = Date.now()): Promise<SessionGameRow[]> {
  const hit = sessionRows.get(groupId)
  if (hit && now - hit.at < SESSION_ROWS_TTL_MS) return hit.rows
  const rows = readSessionSheetGames(sb, groupId, 0, undefined, { timeline: false }).then((d) => d.games.map((g): SessionGameRow => ({
    id: g.input.id, sessionId: g.sessionId, matchId: g.input.matchId, playedAt: g.playedAt, source: g.source,
    matchJson: g.input.matchJson, ourTeamId: g.input.ourTeamId,
  })))
  const entry = { at: now, rows }
  sessionRows.set(groupId, entry)
  rows.catch(() => { if (sessionRows.get(groupId) === entry) sessionRows.delete(groupId) })
  return rows
}
export function resetSessionGameRowsForTests(): void { sessionRows.clear() }
/** After a session game is deleted: the next list reads the group again. */
export function forgetSessionGameRows(groupId?: string): void { if (groupId) sessionRows.delete(groupId); else sessionRows.clear() }

// ── « Bilan des sessions » (02/12): docs/contracts/bilan-sessions.md ─────────────────────────────────────────────

export interface SessionsReviewDeps {
  /** Every team session game of the group (readSessionSheetGames with fromMs 0), with the sessions and the sheets' members. */
  read: (onProgress: (done: number, total: number) => void) => Promise<SessionSheetData>
  onProgress?: (done: number, total: number) => void
  now?: () => number
}

/**
 * 05/12 (« les teamfights / skirmishes perdus ne fonctionnent pas »): the review read the summaries as stored, and a
 * summary written before beta.37 has no fight block, so no lost fight ever showed. On the desktop, each game whose summary
 * needs it (needsLocalReread) is extracted again from the raw timeline kept on this PC, never from Riot, and written for
 * the group by `enrich` (loadTeamGameTimeline, the RPC decides who may write). A game this PC cannot read keeps its summary.
 * A few games at a time; progress counts them after the pages.
 */
export async function rereadLocalSummaries(
  data: SessionSheetData,
  enrich: (gameId: string) => Promise<unknown>,
  onProgress?: (done: number, total: number) => void,
  parallel = 3,
): Promise<SessionSheetData> {
  const todo = data.games.filter((g) => g.input.matchJson && needsLocalReread(g.input.timelineSummary, g.input.matchId))
  if (todo.length === 0) return data
  let next = 0
  let done = 0
  onProgress?.(0, todo.length)
  const worker = async () => {
    while (next < todo.length) {
      const g = todo[next++]
      try {
        const fresh = await enrich(g.input.id)
        if (fresh && typeof fresh === 'object' && !('unavailable' in fresh)) g.input = { ...g.input, timelineSummary: fresh }
      } catch { /* this game keeps its stored summary */ }
      onProgress?.(++done, todo.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker))
  return data
}

/**
 * v2 (10/12): the session games the page's shared filters keep (Fiche joueur). A game counts when at least
 * `minTogether` of the players still counted are on our side (a scrim or a tournament: one), whatever role they
 * played (12/12); an unplanned session's games leave when the toggle is off. No filter = every game (unchanged).
 */
export function filterSessionGames(games: readonly DatedSessionGame[], members: readonly RiotIdMember[], f: Pick<SessionsReviewOptions, 'unplanned' | 'minTogether' | 'roles' | 'excluded'>): DatedSessionGame[] {
  // 12/12: the role chosen for a player no longer decides whether a game counts (filterRecords' rule): every checked
  // player present counts toward « min du roster », whatever role he played.
  const excluded = new Set(f.excluded ?? [])
  const min = f.minTogether ?? 0
  if (f.unplanned !== false && !excluded.size && min <= 1) return [...games]
  const byPuuid = new Map<string, string>()
  for (const m of members) {
    if (m.puuid) byPuuid.set(m.puuid, m.userId)
    for (const a of m.accounts ?? []) if (a.puuid) byPuuid.set(a.puuid, m.userId)
  }
  return games.filter((g) => {
    if (g.unplanned && f.unplanned === false) return false
    const ps: any[] = (g.input.matchJson as any)?.info?.participants ?? []
    const ours = ps.filter((p) => p.teamId === g.input.ourTeamId)
    if (!ours.length) return true
    let n = 0
    for (const p of ours) {
      const id = p.puuid ? byPuuid.get(p.puuid) : undefined
      if (!id || excluded.has(id)) continue
      n++
    }
    return n >= (g.source === 'flex' ? min : 1)
  })
}

const reviewRaw = new Map<string, { at: number; data: Promise<SessionSheetData> }>()
const reviewResults = new Map<string, { at: number; value: Promise<SessionsReview> }>()

export function resetSessionsReviewCacheForTests(): void { reviewRaw.clear(); reviewResults.clear() }

/**
 * The review of a group for a period and a source. Speed without reading less: the group's session games are read ONCE
 * (every game, all time, pages in parallel with progress) and kept 5 min, so changing the period or the source only
 * recomputes in memory; each result is kept 5 min too, and a read already running is awaited.
 */
export function loadSessionsReview(groupKey: string, opts: SessionsReviewOptions, deps: SessionsReviewDeps): Promise<SessionsReview> {
  const now = (deps.now ?? Date.now)()
  const key = `${groupKey}|${opts.source}|${opts.period}|${opts.minTogether ?? 0}|${filtersKey(opts)}`
  const hit = reviewResults.get(key)
  if (!opts.refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) return hit.value
  let raw = reviewRaw.get(groupKey)
  if (opts.refresh || !raw || now - raw.at >= COLLECTIVE_TTL_MS) {
    const entry = { at: now, data: deps.read((done, total) => deps.onProgress?.(done, total)) }
    reviewRaw.set(groupKey, entry)
    entry.data.catch(() => { if (reviewRaw.get(groupKey) === entry) reviewRaw.delete(groupKey) })
    raw = entry
  }
  const value = raw.data.then((d) => buildSessionsReview(filterSessionGames(d.games, d.members, opts), d.members, d.sessions, { source: opts.source, period: opts.period, now }))
  const entry = { at: now, value }
  reviewResults.set(key, entry)
  value.catch(() => { if (reviewResults.get(key) === entry) reviewResults.delete(key) })
  return value
}
