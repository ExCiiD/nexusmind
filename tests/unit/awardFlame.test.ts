import { describe, expect, it } from 'vitest'
import { FLAME_PALETTES, FLAME_RAMPS, flameCoverage, flameHeat, flameTier } from '../../src/lib/awardFlame'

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
  it('covers more of the outline as the streak grows, the whole loop from 12 weeks', () => {
    expect(flameCoverage(0)).toBe(0)
    expect(flameCoverage(1)).toBeCloseTo(0.05)
    expect(flameCoverage(3)).toBeGreaterThan(flameCoverage(2))
    expect(flameCoverage(12)).toBeGreaterThan(1)
    expect(flameCoverage(40)).toBe(flameCoverage(12))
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
