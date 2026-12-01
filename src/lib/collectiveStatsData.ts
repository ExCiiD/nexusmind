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
  collectiveStats, customPlayedAt, loadFrom, riotPlayedAt,
  type CollectiveMember, type CollectiveStats, type CollectiveStatsOptions, type DatedMatch,
} from './collectiveStatsCore'
import type { RankReferenceTable } from './rankReferenceCore'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DatedSessionGame, GameSource } from './collectiveStatsCore'
import type { RiotIdMember } from './teamSessionStatsCore'
import { loadSessionMembers } from './sessionRosterCore'

export interface CollectiveRosterMember extends CollectiveMember { region: string | null }
export interface CollectiveCustomGame { gameType: string; durationSec: number; participantsJson: string; gameDate?: string | Date | null }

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
}

export const COLLECTIVE_TTL_MS = 5 * 60_000
const BODY_CHUNK = 25

const results = new Map<string, { at: number; value: Promise<CollectiveStats> }>()
const idLists = new Map<string, { at: number; ids: Promise<string[]> }>()

export function resetCollectiveStatsCacheForTests(): void { results.clear(); idLists.clear() }

export function loadCollectiveStats(teamKey: string, opts: CollectiveStatsOptions, deps: CollectiveStatsDeps): Promise<CollectiveStats> {
  const now = (deps.now ?? Date.now)()
  const minTogether = Math.min(5, Math.max(2, opts.minTogether ?? 3))
  const key = `${teamKey}|${opts.source}|${opts.period}|${minTogether}`
  const hit = results.get(key)
  if (!opts.refresh && hit && now - hit.at < COLLECTIVE_TTL_MS) return hit.value
  const value = compute(opts, minTogether, deps, now, !!opts.refresh)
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

async function compute(opts: CollectiveStatsOptions, minTogether: number, deps: CollectiveStatsDeps, now: number, refresh: boolean): Promise<CollectiveStats> {
  const wantsFlex = opts.source === 'all' || opts.source === 'flex'
  const wantsCustom = opts.source !== 'flex'
  const from = loadFrom(opts.period, now)
  const sinceSec = Math.floor(from / 1000)

  // The session sheets are read in parallel with the rest (database only, no Riot); a failure only drops them.
  const sessionsP = deps.sessions ? deps.sessions(from).catch(() => null) : Promise.resolve(null)
  const [roster, customs] = await Promise.all([deps.roster(), wantsCustom ? deps.customs().catch(() => []) : Promise.resolve([])])
  const games: DatedMatch[] = []

  if (wantsFlex) {
    const resolved = roster.filter((m): m is CollectiveRosterMember & { puuid: string; region: string } => !!m.puuid && !!m.region)
    const index = new Map<string, Set<string>>()
    const regionOf = new Map<string, string>()
    await Promise.all(resolved.map(async (m) => {
      // One player's list failing only drops that player's games.
      const ids = await listOnce(deps, m.puuid, m.region, sinceSec, now, refresh).catch(() => [] as string[])
      indexMatchIds(index, m.puuid, ids)
      for (const id of ids) if (!regionOf.has(id)) regionOf.set(id, m.region)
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
        games.push({ ...matchLikeFromRiot(body), playedAt, source: 'flex' })
      }
      done += chunk.length
      deps.onProgress?.(done, wanted.length)
    }))
  }

  for (const c of customs) {
    const source = c.gameType === 'tournament' ? 'tournament' : c.gameType === 'scrim' ? 'scrim' : null
    if (!source) continue
    games.push({ ...matchLikeFromCustom(c), playedAt: customPlayedAt(c), source })
  }

  // Imported games keep today's rule (Custom stats: one roster player is enough), flex games need minTogether; « Toutes »
  // keeps the Combined rule (minTogether for all), as the page did.
  const rule = opts.source === 'scrim' || opts.source === 'tournament' ? 1 : minTogether
  const sessions = await sessionsP
  return collectiveStats(roster, games, {
    source: opts.source, period: opts.period, minTogether: rule, now, reference: deps.reference(), sessions: sessions ?? undefined,
  })
}

/**
 * The group's team session games since `fromMs` (team_session_games with their stored match and timeline summary, under
 * RLS: any member of the group), with their source: flex for queue 440, else tournament when the session's event is a
 * tournament, else scrim. Paged reads, no Riot call. Shared by the desktop and the web.
 */
export async function readSessionSheetGames(sb: SupabaseClient, groupId: string, fromMs: number): Promise<{ games: DatedSessionGame[]; members: RiotIdMember[] }> {
  const [sessionsRes, members] = await Promise.all([
    sb.from('team_sessions').select('id, calendar_event_id').eq('group_id', groupId),
    loadSessionMembers(sb, groupId),
  ])
  const sessions = (sessionsRes.data ?? []) as Array<{ id: string; calendar_event_id: string | null }>
  if (sessions.length === 0) return { games: [], members }
  const eventIds = [...new Set(sessions.map((s) => s.calendar_event_id).filter(Boolean))] as string[]
  const kinds = new Map<string, string>()
  for (let i = 0; i < eventIds.length; i += 100) {
    const { data } = await sb.from('calendar_events').select('id, kind').in('id', eventIds.slice(i, i + 100))
    for (const e of (data ?? []) as Array<{ id: string; kind: string }>) kinds.set(e.id, e.kind)
  }
  const kindOf = new Map(sessions.map((s) => [s.id, s.calendar_event_id ? kinds.get(s.calendar_event_id) ?? null : null]))
  const games: DatedSessionGame[] = []
  const ids = sessions.map((s) => s.id)
  const pages: string[][] = []
  for (let i = 0; i < ids.length; i += 50) pages.push(ids.slice(i, i + 50))
  await Promise.all(pages.map(async (page) => {
    const { data } = await sb.from('team_session_games')
      .select('id, session_id, match_id, created_at, match_json, our_team_id, timeline_summary').in('session_id', page).eq('status', 'fetched')
    for (const g of (data ?? []) as Array<{ id: string; session_id: string; match_id: string; created_at: string; match_json: any; our_team_id: 100 | 200 | null; timeline_summary: unknown }>) {
      if (!g.match_json) continue
      const at = riotPlayedAt(g.match_json) ?? (Date.parse(g.created_at) || null)
      if (at != null && at < fromMs) continue
      const source: GameSource = g.match_json?.info?.queueId === 440 ? 'flex' : kindOf.get(g.session_id) === 'tournament' ? 'tournament' : 'scrim'
      games.push({
        playedAt: at, source, sessionId: g.session_id,
        input: { id: g.id, matchId: g.match_id, matchJson: g.match_json, ourTeamId: g.our_team_id, timelineSummary: g.timeline_summary },
      })
    }
  }))
  return { games, members }
}
