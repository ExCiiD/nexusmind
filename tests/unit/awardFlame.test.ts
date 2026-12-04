import { describe, expect, it } from 'vitest'
import { FLAME_PALETTES, FLAME_RAMPS, auraStreakOfTier, flameCoverage, flameHeat, flameTier } from '../../src/lib/awardFlame'

describe('flameTier', () => {
  it('follows the MVP streak thresholds', () => {
    expect(flameTier(1)).toBe('grey')
    expect(flameTier(2)).toBe('white')
    expect(flameTier(3)).toBe('blue')
    expect(flameTier(4)).toBe('blue')
    expect(flameTier(5)).toBe('red')
    expect(flameTier(7)).toBe('red')
    expect(flameTier(8)).toBe('purple')
    expect(flameTier(30)).toBe('purple')
  })

  it('shows no flame without a won week', () => {
    expect(flameTier(0)).toBeNull()
    expect(flameTier(-2)).toBeNull()
    expect(flameTier(Number.NaN)).toBeNull()
  })

  it('has a palette for every tier', () => {
    for (const s of [1, 2, 3, 5, 8]) expect(FLAME_PALETTES[flameTier(s)!]).toBeDefined()
  })
})

describe('the Mix fire', () => {
  it('covers the whole loop from the first week (decision 04/12), nothing without a streak', () => {
    expect(flameCoverage(0)).toBe(0)
    for (const w of [1, 2, 3, 5, 8, 12, 40]) expect(flameCoverage(w)).toBeGreaterThan(1)
  })
  it('heats from 0 to 1 over 12 weeks', () => {
    expect([0, 1, 6.5, 12, 30].map(flameHeat)).toEqual([0, 0, 0.5, 1, 1])
  })
  it('has a 5-stop ramp of hex colours per tier', () => {
    for (const t of Object.keys(FLAME_PALETTES) as Array<keyof typeof FLAME_RAMPS>) {
      expect(FLAME_RAMPS[t]).toHaveLength(5)
      for (const c of FLAME_RAMPS[t]) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
})

describe('the team aura (DECISIONS 05/12)', () => {
  it('draws tiers 1..6 as the 6 visual stages, nothing at 0', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9, -1, NaN].map(auraStreakOfTier)).toEqual([0, 1, 2, 3, 5, 8, 12, 12, 0, 0])
    expect([1, 2, 3, 4, 5, 6].map((t) => flameTier(auraStreakOfTier(t)))).toEqual(['grey', 'white', 'blue', 'red', 'purple', 'purple'])
  })
})
