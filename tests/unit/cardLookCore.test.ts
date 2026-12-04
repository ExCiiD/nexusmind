import { describe, it, expect } from 'vitest'
import {
  cardLookStyle, sanitizeCardLook, DEFAULT_CARD_LOOK, CARD_BACKGROUNDS, CARD_PATTERN_OPACITY, CARD_TRIMS, CARD_ART_BACKGROUNDS, TRIM_STYLES, artBackgroundLevel, trimLevel, trimStyleOf,
} from '../../src/lib/cardLookCore'

describe('sanitizeCardLook', () => {
  it('falls back to the defaults', () => {
    expect(sanitizeCardLook(null)).toEqual(DEFAULT_CARD_LOOK)
    expect(sanitizeCardLook({ background: 'nope', tintColor: 'red', tintStrength: 'x', blur: -3, light: 400 }))
      .toEqual({ ...DEFAULT_CARD_LOOK, blur: 0, light: 100 })
  })

  it('keeps valid values', () => {
    expect(sanitizeCardLook({ background: 'circuit', tintColor: '#a97bf0', tintStrength: 55.4, blur: 3, light: -40, defaultFrame: 'hextech' }))
      .toEqual({ defaultFrame: 'hextech', trim: null, artBackground: null, background: 'circuit', tintColor: '#A97BF0', tintStrength: 55, blur: 3, light: -40 })
  })

  it('keeps one of the new liserés and backgrounds (DECISIONS 04/12), drops an unknown one', () => {
    expect(sanitizeCardLook({ trim: 'classique-2', artBackground: 'bracket-2' })).toMatchObject({ trim: 'classique-2', artBackground: 'bracket-2', defaultFrame: 'asiatique', background: 'topo' })
    expect(sanitizeCardLook({ trim: 'nope', artBackground: '../x' })).toMatchObject({ trim: null, artBackground: null })
  })

  it('opens the new options with the level, the first styles free', () => {
    expect(CARD_TRIMS.length).toBe(63)
    expect(CARD_ART_BACKGROUNDS.length).toBe(11)
    expect(TRIM_STYLES.length).toBe(16)
    expect(trimStyleOf('art-deco-3')).toBe('art-deco')
    expect(trimLevel('classique-1')).toBe(1)
    expect(trimLevel('solaire-2')).toBe(35)
    expect(artBackgroundLevel('bracket-1')).toBe(1)
    expect(artBackgroundLevel('rayons-4')).toBe(35)
    // Every style has a level of the tiers (1, 3, 6, 10, 15, 20, 27, 35).
    for (const st of TRIM_STYLES) expect([1, 3, 6, 10, 15, 20, 27, 35]).toContain(trimLevel(`${st}-1`))
  })

  it('defaults to the asiatique frame (DECISIONS 03/12), keeps a saved choice, ignores an unknown one', () => {
    expect(sanitizeCardLook({}).defaultFrame).toBe('asiatique')
    expect(sanitizeCardLook({ defaultFrame: 'ancien' }).defaultFrame).toBe('ancien')
    expect(sanitizeCardLook({ defaultFrame: 'nope' }).defaultFrame).toBe('asiatique')
  })

  it('has an opacity for every pattern', () => {
    for (const id of CARD_BACKGROUNDS) expect(CARD_PATTERN_OPACITY[id]).toBeGreaterThan(0)
  })
})

describe('cardLookStyle', () => {
  it('draws nothing extra by default', () => {
    expect(cardLookStyle(DEFAULT_CARD_LOOK)).toEqual({ filter: 'none', tint: null })
  })

  it('builds blur, light and tint, the blur scaled', () => {
    const s = cardLookStyle({ ...DEFAULT_CARD_LOOK, blur: 4, light: -50, tintStrength: 30, tintColor: '#E0473A' }, 2)
    expect(s.filter).toBe('blur(8px) brightness(0.7) saturate(0.9)')
    expect(s.tint).toEqual({ color: '#E0473A', opacity: 0.3 })
  })
})
