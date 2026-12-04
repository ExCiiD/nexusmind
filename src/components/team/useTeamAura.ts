/**
 * The team aura's tier for a group (DECISIONS 05/12): teamAuraLevel (scrimStreak.ts, Back) over the group's finished
 * scrim and tournament sessions (Team sessions history, the same server rows on every PC, so every member sees the same
 * aura), the Lot 26 match results on their slots (auraSessionsOf). Reloaded with the Planning's shared refresh.
 * window.__ascendAuraTier (harness, captures) overrides it.
 */
import { useCallback, useEffect, useState } from 'react'
import { teamAuraLevel } from '@/lib/scrimStreak'
import { auraSessionsOf, type AuraRowLike } from '@/lib/teamAuraInput'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useTournaments } from '@/components/Tournaments/useTournaments'

/** Pages of 50, newest first, per kind; 20 pages (1 000 sessions) at most. */
const PAGE = 50
const MAX_PAGES = 20

async function rowsOf(groupId: string, kind: 'scrim' | 'tournament'): Promise<AuraRowLike[]> {
  const out: TeamSessionHistoryRow[] = []
  let before: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await window.api.teamSessionHistoryList(groupId, { kind, period: 'all', limit: PAGE, before })
    out.push(...page.sessions)
    if (!page.hasMore || page.sessions.length === 0) break
    before = page.sessions[page.sessions.length - 1].startsAt
  }
  return out
}

export function useTeamAuraTier(groupId: string | null | undefined): number {
  const [rows, setRows] = useState<AuraRowLike[] | null>(null)
  const { bundle } = useTournaments(groupId ?? null)
  const load = useCallback(() => {
    if (!groupId || typeof window.api?.teamSessionHistoryList !== 'function') { setRows(null); return }
    let live = true
    void Promise.all([rowsOf(groupId, 'scrim'), rowsOf(groupId, 'tournament')])
      .then(([a, b]) => { if (live) setRows([...a, ...b]) })
      .catch(() => { if (live) setRows(null) })
    return () => { live = false }
  }, [groupId])
  useEffect(() => load(), [load])
  useSharedDataRefresh(['calendar'], () => { load() }, { groupId: groupId ?? null, enabled: !!groupId })
  const sim = typeof window !== 'undefined' ? window.__ascendAuraTier : undefined
  if (typeof sim === 'number' && Number.isFinite(sim)) return Math.max(0, Math.min(6, Math.floor(sim)))
  if (!rows) return 0
  return teamAuraLevel(auraSessionsOf(rows, bundle?.matches ?? [])).tier
}
