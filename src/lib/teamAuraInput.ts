/**
 * The input of the team aura (DECISIONS 05/12; teamAuraLevel in scrimStreak.ts): the group's finished scrim and
 * tournament sessions (Team sessions history rows), each tournament session with its Lot 26 match result when one of
 * the group's tournament matches sits on the same Planning slot (tournament_matches.calendar_event_id) — that result
 * wins over the session's games (forfeits included). Pure.
 */
import type { AuraSessionLike } from './scrimStreak'
import type { MatchResult } from './tournaments'

export interface AuraRowLike {
  calendarEventId: string | null
  kind: string
  startsAt: string
  wins: number
  losses: number
}

export function auraSessionsOf(rows: readonly AuraRowLike[], matches: ReadonlyArray<{ calendarEventId: string | null; result: MatchResult | null }>): AuraSessionLike[] {
  const bySlot = new Map<string, MatchResult>()
  for (const m of matches) if (m.calendarEventId && m.result) bySlot.set(m.calendarEventId, m.result)
  return rows
    .filter((r) => r.kind === 'scrim' || r.kind === 'tournament')
    .map((r) => ({
      kind: r.kind,
      startsAt: r.startsAt,
      wins: r.wins,
      losses: r.losses,
      ...(r.kind === 'tournament' && r.calendarEventId && bySlot.has(r.calendarEventId) ? { tournamentResult: bySlot.get(r.calendarEventId)! } : {}),
    }))
}
