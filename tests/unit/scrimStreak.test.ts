import { describe, it, expect } from 'vitest'
import { auraTier, scrimOutcome, scrimStreak, teamAuraLevel, type AuraSessionLike, type ScrimSessionLike } from '../../src/lib/scrimStreak'

const s = (day: number, wins: number, losses: number, extra: Partial<ScrimSessionLike> = {}): ScrimSessionLike =>
  ({ kind: 'scrim', startsAt: `2026-12-${String(day).padStart(2, '0')}T19:00:00Z`, wins, losses, ...extra })

describe('scrimOutcome', () => {
  it('more games won → won, more lost → lost, equal → tie, none → none', () => {
    expect(scrimOutcome({ wins: 2, losses: 1 })).toBe('won')
    expect(scrimOutcome({ wins: 1, losses: 3 })).toBe('lost')
    expect(scrimOutcome({ wins: 2, losses: 2 })).toBe('tie')
    expect(scrimOutcome({ wins: 0, losses: 0 })).toBe('none')
  })
})

describe('scrimStreak', () => {
  it('counts the scrims won since the last lost one, most recent first, whatever the order given', () => {
    const r = scrimStreak([s(1, 3, 0), s(4, 2, 1), s(2, 0, 3), s(3, 3, 2)])
    expect(r).toEqual({ count: 2, since: '2026-12-03T19:00:00Z', lastDecidedAt: '2026-12-04T19:00:00Z' })
  })

  it('a tie is neutral: it neither adds nor breaks the streak (decision 05/12)', () => {
    expect(scrimStreak([s(1, 2, 0), s(2, 1, 1), s(3, 2, 0)]).count).toBe(2)
    expect(scrimStreak([s(1, 2, 2)])).toEqual({ count: 0, since: null, lastDecidedAt: null })
  })

  it('counts scrims, not games: a 3-0 and a 2-1 are two scrims', () => {
    expect(scrimStreak([s(1, 3, 0), s(2, 2, 1)]).count).toBe(2)
  })

  it('a lost last scrim ends the streak at 0', () => {
    expect(scrimStreak([s(1, 2, 0), s(2, 2, 0), s(3, 0, 2)])).toEqual({ count: 0, since: null, lastDecidedAt: '2026-12-03T19:00:00Z' })
  })

  it('leaves out other kinds, scrims with no counted game and sessions still running', () => {
    const r = scrimStreak([
      s(1, 2, 0),
      s(2, 0, 3, { kind: 'flex' }), s(3, 0, 3, { kind: 'tournament' }), s(4, 0, 0, { kind: 'meeting' }),
      s(5, 0, 0), // cancelled, or games not fetched yet
      s(6, 0, 2, { ended: false }), // running
    ])
    expect(r).toEqual({ count: 1, since: '2026-12-01T19:00:00Z', lastDecidedAt: '2026-12-01T19:00:00Z' })
  })

  it('no scrim: nothing', () => {
    expect(scrimStreak([])).toEqual({ count: 0, since: null, lastDecidedAt: null })
    expect(scrimStreak([s(1, 2, 0, { startsAt: 'not a date' })]).count).toBe(0)
  })
})

describe('teamAuraLevel (the team fire aura, DECISIONS 05/12)', () => {
  const t = (day: number, wins: number, losses: number, extra: Partial<AuraSessionLike> = {}): AuraSessionLike =>
    ({ ...s(day, wins, losses), kind: 'tournament', ...extra })

  it('climbs by 1 per scrim won', () => {
    const r = teamAuraLevel([s(1, 2, 0), s(2, 2, 1), s(3, 3, 0)])
    expect(r).toMatchObject({ level: 3, tier: 3, lossStreak: 0 })
    expect(r.history.map((h) => h.level)).toEqual([1, 2, 3])
  })

  it('losses in a row cost more and more (−1, −2, −3), never under 0, and a win resets them', () => {
    const wins = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => s(d, 2, 0))
    expect(teamAuraLevel([...wins, s(9, 0, 2)]).level).toBe(7)
    expect(teamAuraLevel([...wins, s(9, 0, 2), s(10, 0, 2)]).level).toBe(5)
    const r = teamAuraLevel([...wins, s(9, 0, 2), s(10, 0, 2), s(11, 0, 2)])
    expect(r).toMatchObject({ level: 2, lossStreak: 3 })
    expect(teamAuraLevel([...wins, s(9, 0, 2), s(10, 0, 2), s(11, 0, 2), s(12, 0, 2)]).level).toBe(0)
    const back = teamAuraLevel([...wins, s(9, 0, 2), s(10, 2, 0), s(11, 0, 2)])
    expect(back).toMatchObject({ level: 7, lossStreak: 1 })
  })

  it('a tournament lost halves the level (rounded down), won multiplies it by 1.5 (rounded, +1 at least)', () => {
    const five = [1, 2, 3, 4, 5].map((d) => s(d, 2, 0))
    expect(teamAuraLevel([...five, t(6, 0, 2)]).level).toBe(2)
    expect(teamAuraLevel([...five, t(6, 2, 1)]).level).toBe(8)
    expect(teamAuraLevel([t(1, 2, 0)]).level).toBe(1)
    expect(teamAuraLevel([s(1, 2, 0), t(2, 2, 0)]).level).toBe(2)
    expect(teamAuraLevel([t(1, 0, 2)]).level).toBe(0)
  })

  it('a tournament leaves the scrim loss streak as it is', () => {
    const wins = [1, 2, 3, 4, 5, 6].map((d) => s(d, 2, 0))
    const r = teamAuraLevel([...wins, s(7, 0, 2), t(8, 2, 0), s(9, 0, 2)])
    // 6 → 5 (−1) → 8 (×1.5) → 6 (−2: the second scrim loss in a row)
    expect(r).toMatchObject({ level: 6, lossStreak: 2 })
  })

  it("prefers the Lot 26 match result (forfeits included) to the session's games", () => {
    expect(teamAuraLevel([s(1, 2, 0), s(2, 2, 0), t(3, 0, 0, { tournamentResult: 'forfeit_loss' })]).level).toBe(1)
    expect(teamAuraLevel([s(1, 2, 0), t(2, 0, 2, { tournamentResult: 'win' })]).level).toBe(2)
  })

  it('a tie, a session with no game and a session still running are neutral', () => {
    const r = teamAuraLevel([s(1, 2, 0), s(2, 1, 1), s(3, 0, 0), s(4, 0, 2, { ended: false }), t(5, 1, 1), s(6, 0, 0, { kind: 'flex' })])
    expect(r).toMatchObject({ level: 1, lossStreak: 0 })
    expect(r.history).toHaveLength(1)
  })

  it('tiers: 0 none, then 1, 2, 3, 5, 8, 12', () => {
    expect([0, 1, 2, 3, 4, 5, 7, 8, 11, 12, 40].map(auraTier)).toEqual([0, 1, 2, 3, 3, 4, 4, 5, 5, 6, 6])
  })
})
