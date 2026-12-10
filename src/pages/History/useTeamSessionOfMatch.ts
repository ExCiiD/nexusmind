/**
 * Which of my games were played in one of my groups' team sessions (03/12, History bug: a team session cut in two
 * « auto » groups at midnight). With the calls the screens already use, no new server call:
 *  - teamSessionHistoryList of each of my groups, pages read back only as far as my oldest game shown;
 *  - teamSessionListGames (their Riot match ids) only for the sessions whose slot overlaps one of my games.
 * Cached for 5 minutes per session; every failure (offline, no cloud, migration missing) leaves the map empty: the
 * History then groups those games by time, as before.
 */
import { useEffect, useMemo, useState } from 'react'
import type { TeamSessionHistoryPage, TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import type { TeamSessionGame } from '@/lib/teamSessions'
import type { GroupGame, TeamSessionRef } from './historyGrouping'

type Api = {
  teamSessionHistoryList?: (groupId: string, f: { kind: 'all'; period: 'all'; before?: string | null; limit?: number }) => Promise<TeamSessionHistoryPage>
  teamSessionListGames?: (sessionId: string) => Promise<TeamSessionGame[]>
}
const api = (): Api => (typeof window !== 'undefined' ? (window.api as unknown as Api) : {})

const TTL = 5 * 60_000
const HOUR = 3_600_000
/** A session's games can end well after its planned slot (a Bo5, a late start). */
const SLOT_BEFORE = 2 * HOUR
const SLOT_AFTER = 12 * HOUR
const MAX_PAGES = 6

const matchCache = new Map<string, { at: number; value: Promise<string[]> }>()
/** 10/12: a session was switched to team or back to solo (Historique edit): read the lists and their games again. */
const listeners = new Set<() => void>()
export function invalidateTeamSessionsOfMatch(): void {
  matchCache.clear()
  listeners.forEach((l) => l())
}
function matchIdsOf(sessionId: string): Promise<string[]> {
  const hit = matchCache.get(sessionId)
  if (hit && Date.now() - hit.at < TTL) return hit.value
  const call = api().teamSessionListGames
  const value = call ? call(sessionId).then((gs) => (gs ?? []).map((g) => g.matchId).filter(Boolean)).catch(() => []) : Promise.resolve([])
  matchCache.set(sessionId, { at: Date.now(), value })
  return value
}

async function rowsOf(groupId: string, oldest: number): Promise<TeamSessionHistoryRow[]> {
  const list = api().teamSessionHistoryList
  if (!list) return []
  const rows: TeamSessionHistoryRow[] = []
  let before: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: TeamSessionHistoryPage = await list(groupId, { kind: 'all', period: 'all', before, limit: 50 })
    rows.push(...(page?.sessions ?? []))
    const last = page?.sessions?.[page.sessions.length - 1]
    if (!page?.hasMore || !last || Date.parse(last.startsAt) < oldest - SLOT_AFTER) break
    before = last.startsAt
  }
  return rows
}

/** The rows whose slot overlaps one of the games (pure, exported for the tests). */
export function overlapping(rows: readonly TeamSessionHistoryRow[], gameEnds: readonly number[]): TeamSessionHistoryRow[] {
  return rows.filter((r) => r.kind !== 'meeting' && r.games.length > 0 && gameEnds.some((t) => t >= Date.parse(r.startsAt) - SLOT_BEFORE && t <= Date.parse(r.endsAt) + SLOT_AFTER))
}

export function useTeamSessionOfMatch(groupIds: readonly string[], games: readonly GroupGame[]): Map<string, TeamSessionRef> {
  const ends = useMemo(() => games.map((g) => Date.parse(g.gameEndAt)).filter(Number.isFinite), [games])
  // Re-read when the groups change or an older game appears (by day: a new game today does not refetch the lists).
  const oldestDay = ends.length ? Math.floor(Math.min(...ends) / (24 * HOUR)) : null
  const latestDay = ends.length ? Math.floor(Math.max(...ends) / (24 * HOUR)) : null
  const [version, setVersion] = useState(0)
  useEffect(() => { const l = () => setVersion((v) => v + 1); listeners.add(l); return () => { listeners.delete(l) } }, [])
  const key = `${groupIds.join(',')}|${oldestDay}|${latestDay}|${ends.length}|${version}`
  const [map, setMap] = useState<Map<string, TeamSessionRef>>(new Map())
  useEffect(() => {
    if (groupIds.length === 0 || oldestDay == null) return undefined
    let alive = true
    void (async () => {
      const out = new Map<string, TeamSessionRef>()
      const lists = await Promise.all(groupIds.map((id) => rowsOf(id, oldestDay * 24 * HOUR).catch(() => [] as TeamSessionHistoryRow[])))
      const groupOf = new Map<string, string>()
      lists.forEach((rows, i) => rows.forEach((r) => groupOf.set(r.sessionId, groupIds[i])))
      const candidates = overlapping(lists.flat(), ends)
      await Promise.all(candidates.map(async (r) => {
        for (const m of await matchIdsOf(r.sessionId)) {
          out.set(m, { sessionId: r.sessionId, groupId: groupOf.get(r.sessionId), calendarEventId: r.calendarEventId ?? null, eventDeleted: r.eventDeleted, title: r.title, opponent: r.opponent, startsAt: r.startsAt, kind: r.kind, ...(r.unplanned ? { unplanned: true, createdBy: r.createdBy ?? null } : {}) })
        }
      }))
      if (alive) setMap(out)
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds the groups and the games' span
  }, [key])
  return map
}
