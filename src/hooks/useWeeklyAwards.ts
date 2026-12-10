import { useEffect, useState } from 'react'
import type { WeeklyAwards } from '@/lib/ipc'

/**
 * The weekly awards of a local team (team:weekly-awards): who wears the MVP
 * and Grinder frames on the player cards, their streaks and totals. Null
 * while loading, without a team, or when the lookup fails (cards simply
 * show no frame). `refreshKey` reloads them (roster changes).
 */
/** How often an open Lobby reads the awards again. 06/12: 5 min (the group's live race, the same in every Lobby; the main
 *  process reads Riot every 30 min and right after a team session game). */
export const AWARDS_RELOAD_MS = 5 * 60_000

export function useWeeklyAwards(teamId: string | null | undefined, refreshKey?: unknown): WeeklyAwards | null {
  const [awards, setAwards] = useState<WeeklyAwards | null>(null)
  useEffect(() => {
    const load = window.api.teamWeeklyAwards
    if (!teamId || !load) {
      setAwards(null)
      return
    }
    let alive = true
    const read = () => load(teamId)
      .then((a) => { if (alive) setAwards(a) })
      .catch(() => { /* keep the frames shown; the next read retries */ })
    void read()
    // 05/12: the frames follow the current week live (« en temps réel »): read again while the Lobby stays open (the main
    // process reads Riot again once its data is FRESH_MS old).
    const timer = setInterval(() => { void read() }, AWARDS_RELOAD_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [teamId, refreshKey])
  return awards
}
