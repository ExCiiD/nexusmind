import { describe, expect, it } from 'vitest'
import { auraSessionsOf } from '@/lib/teamAuraInput'
import { teamAuraLevel } from '@/lib/scrimStreak'

const row = (kind: string, day: number, wins: number, losses: number, slot: string | null = null) =>
  ({ kind, startsAt: `2026-11-${String(day).padStart(2, '0')}T20:00:00Z`, wins, losses, calendarEventId: slot })

describe('auraSessionsOf (the team aura input, DECISIONS 05/12)', () => {
  it('keeps the scrims and tournaments only, a tournament with its Lot 26 match result', () => {
    const out = auraSessionsOf(
      [row('scrim', 1, 2, 1), row('flex', 2, 3, 0), row('meeting', 3, 0, 0), row('tournament', 4, 2, 0, 'ev-t'), row('tournament', 5, 1, 0, 'ev-u')],
      [{ calendarEventId: 'ev-t', result: 'forfeit_loss' }, { calendarEventId: 'ev-u', result: null }, { calendarEventId: null, result: 'win' }],
    )
    expect(out.map((s) => s.kind)).toEqual(['scrim', 'tournament', 'tournament'])
    expect(out[1].tournamentResult).toBe('forfeit_loss')
    expect('tournamentResult' in out[2]).toBe(false)
  })
  it('feeds teamAuraLevel: the match result wins over the games', () => {
    const sessions = auraSessionsOf([row('scrim', 1, 2, 0), row('scrim', 2, 2, 1), row('tournament', 3, 2, 0, 'ev')], [{ calendarEventId: 'ev', result: 'loss' }])
    expect(teamAuraLevel(sessions).level).toBe(1)
  })
})
