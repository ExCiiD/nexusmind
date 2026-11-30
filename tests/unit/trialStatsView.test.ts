import { describe, expect, it } from 'vitest'
import { FIGURES, curvePoints, diagonalSide, gapOf, minutesOf, scatterDomain } from '../../src/lib/trialStatsView'
import type { SynergyPlayerStats } from '../../src/lib/synergyStats'

const row = (over: Partial<SynergyPlayerStats['averages']> = {}, shares: Partial<SynergyPlayerStats['shares']> = {}): SynergyPlayerStats => ({
  memberId: 'x', displayName: 'X', role: 'ADC', gamesPlayed: 6, wins: 4, winRate: 67,
  averages: { kda: 5.2, kills: 6.8, deaths: 2.7, assists: 7.2, cs: 236, csPerMin: 7.9, damage: 24300, damagePerMin: 812, damageTaken: 14000, ccTime: 10, visionScore: 28, wardsPlaced: 11, wardsKilled: 4, controlWards: 2.3, gold: 12900, goldPerMin: 431, xpPerMin: 498, damagePerGold: 1.19, ...over },
  shares: { damagePct: 31, goldPct: 26, visionPct: 18, damageTakenPct: 12, ccPct: 15, kpPct: 68, ...shares },
  byChampion: [],
})

describe('gapOf', () => {
  it('reads a share in points, scaled to ± 10', () => {
    expect(gapOf(FIGURES.wr, 67, 54)).toEqual({ delta: 13, unit: 'pts', tone: 'better', bar: 1 })
    expect(gapOf(FIGURES.kp, 68, 62)).toMatchObject({ delta: 6, bar: 0.6, tone: 'better' })
    expect(gapOf(FIGURES.tankPct, 12, 13)?.tone).toBe('even')
  })
  it('reads a volume in % of the base, scaled to ± 30 %', () => {
    const g = gapOf(FIGURES.dmgMin, 812, 724)!
    expect(g.unit).toBe('pct')
    expect(g.delta).toBeCloseTo(0.1215, 3)
    expect(g.bar).toBeCloseTo(0.405, 2)
    expect(gapOf(FIGURES.goldMin, 431, 442)?.tone).toBe('even')
    expect(gapOf(FIGURES.csMin, 7.9, 8.4)?.tone).toBe('worse')
    expect(gapOf(FIGURES.xpMin, 498, 506)?.tone).toBe('even')
    expect(gapOf(FIGURES.kda, 9, 3)?.bar).toBe(1)
  })
  it('flips the colour for deaths, not the bar', () => {
    const g = gapOf(FIGURES.deaths, 2.7, 3.4)!
    expect(g.tone).toBe('better')
    expect(g.bar).toBeLessThan(0)
  })
  it('has no gap without a base, for the game count, or on a zero volume base', () => {
    expect(gapOf(FIGURES.wr, 67, null)).toBeNull()
    expect(gapOf(FIGURES.games, 6, 18)).toBeNull()
    expect(gapOf(FIGURES.wardsKilled, 4, 0)).toBeNull()
  })
})

describe('figures', () => {
  it('reads per-minute tank and vision over the real game length (durationSec)', () => {
    const s = row()
    expect(minutesOf(1800)).toBe(30)
    expect(minutesOf(null)).toBeNull()
    expect(minutesOf(0)).toBeNull()
    expect(FIGURES.vsMin.get(s, 30)).toBeCloseTo(0.933, 3)
    expect(FIGURES.tankMin.get(s, 30)).toBeCloseTo(466.7, 1)
    expect(FIGURES.vsMin.get(s, null)).toBeNull()
  })
  it('curve: one point per game with a value, in order', () => {
    const rows = [{ win: true, durationSec: 1800, values: row({ damagePerMin: 700 }) }, { win: false, durationSec: null, values: row() }, { win: false, durationSec: 1500, values: row({ damagePerMin: 900 }) }]
    expect(curvePoints(rows, 'dmgMin')).toEqual([{ i: 0, value: 700, win: true }, { i: 1, value: 812, win: false }, { i: 2, value: 900, win: false }])
    expect(curvePoints(rows, 'vsMin').map((p) => p.i)).toEqual([0, 2])
  })
})

describe('scatter', () => {
  it('one domain for both axes, padded to fives', () => {
    expect(scatterDomain([{ x: 26, y: 31 }, { x: 18, y: 14 }])).toEqual([10, 35])
    expect(scatterDomain([])).toEqual([10, 30])
    expect(scatterDomain([{ x: null, y: 20 }])).toEqual([15, 25])
  })
  it('says which side of the diagonal', () => {
    expect(diagonalSide(26, 31)).toBe('above')
    expect(diagonalSide(25, 25.5)).toBe('on')
    expect(diagonalSide(30, 22)).toBe('under')
  })
})
