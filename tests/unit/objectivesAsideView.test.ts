import { describe, expect, it } from 'vitest'
import type { SheetTeamFigures } from '@/lib/collectiveStatsCore'
import { objectivesAsideFigures } from '@/lib/objectivesAsideView'

const tally = (ours: number, even: number, theirs: number) => ({ ours, oursProven: ours, even, theirs, unknown: 0 })
const sheet = (x: unknown) => x as SheetTeamFigures

describe('objectivesAsideFigures (Stats collectives › Objectifs, right column)', () => {
  it('reads a current sheet: prep rows, crossmap split, top excuse, objectives given up', () => {
    const f = objectivesAsideFigures(sheet({
      setup: { games: 10, vision: null, byKind: [
        { kind: 'dragon', taken: 7, lost: 3, contested: 2, avgWardsTaken: 3.2, avgWardsLost: 1, wardsKnownItems: 10, prioSide: tally(5, 3, 2), prioMid: tally(1, 1, 1) },
        { kind: 'baron', taken: 4, lost: 2, contested: 0, avgWardsTaken: null, avgWardsLost: null, wardsKnownItems: 0, prioSide: tally(0, 0, 0), prioMid: tally(0, 0, 0) },
      ] },
      rules: { crossmap: { before14: { traded: 1, justified: 1, noTrade: 0 }, after14: { traded: 1, justified: 1, noTrade: 2 }, justifiedBy: { outnumbered: 0, 'jungle-out': 2 } } },
    }))
    expect(f.prep).toEqual([
      { kind: 'dragon', taken: 7, total: 12, prioPct: 50, wards: 3.2 },
      { kind: 'baron', taken: 4, total: 6, prioPct: null, wards: null },
    ])
    expect(f.cross).toEqual({ traded: 2, justified: 2, noTrade: 2 })
    expect(f.given).toBe(6)
    expect(f.topExcuse).toBe('jungle-out')
    expect(f.lost).toEqual([{ kind: 'dragon', lost: 3 }, { kind: 'baron', lost: 2 }])
  })

  it('beta.36 crash: a sheet cached by an older app (no before14 / after14, no prioSide) reads as empty, never throws', () => {
    // The shape that crashed the Objectifs tab in beta.36 (« Cannot read properties of undefined (reading 'traded') »).
    const old = sheet({
      setup: { games: 4, vision: null, byKind: [{ kind: 'dragon', taken: 3, lost: 1, contested: 0, avgWardsTaken: 2 }] },
      rules: { crossmap: { objectivesTheirs: 2, justifiedBy: null } },
    })
    const f = objectivesAsideFigures(old)
    expect(f.prep).toEqual([{ kind: 'dragon', taken: 3, total: 4, prioPct: null, wards: 2 }])
    expect(f.cross).toEqual({ traded: 0, justified: 0, noTrade: 0 })
    expect(f.given).toBe(0)
    expect(f.topExcuse).toBeNull()
    expect(f.lost).toEqual([{ kind: 'dragon', lost: 1 }])
  })

  it('no sheet, no setup, no rules, a broken byKind: everything empty', () => {
    for (const t of [null, undefined, sheet({}), sheet({ setup: null, rules: null }), sheet({ setup: { byKind: null } }), sheet({ setup: { byKind: [null, { kind: 'tower', taken: 1 }] } })]) {
      const f = objectivesAsideFigures(t)
      expect(f.prep).toEqual([])
      expect(f.cross).toBeNull()
      expect(f.given).toBe(0)
      expect(f.lost).toEqual([])
    }
  })
})
