import { describe, it, expect } from 'vitest'
import { sanitizeAppearance, appearanceVars, DEFAULT_APPEARANCE } from '../../src/lib/appearance'

describe('sanitizeAppearance', () => {
  it('falls back to defaults on garbage', () => {
    expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(sanitizeAppearance('nope')).toEqual(DEFAULT_APPEARANCE)
  })

  it('rejects unknown images, bad colors and clamps ranges', () => {
    const p = sanitizeAppearance({ imageId: 'missing', tintColor: 'red', dim: 400, blur: -3, tintStrength: 55, mode: 'color', solidColor: '#123456' })
    expect(p.imageId).toBe(DEFAULT_APPEARANCE.imageId)
    expect(p.tintColor).toBe(DEFAULT_APPEARANCE.tintColor)
    expect(p.dim).toBe(95)
    expect(p.blur).toBe(0)
    expect(p.tintStrength).toBe(55)
    expect(p).toMatchObject({ mode: 'color', solidColor: '#123456' })
  })
})

describe('appearanceVars', () => {
  it('drops the image and the filter in solid-color mode', () => {
    const v = appearanceVars({ ...DEFAULT_APPEARANCE, imageOn: true, mode: 'color', solidColor: '#101826', tintStrength: 80 })
    expect(v['--app-bg-image']).toBe('none')
    // Lot 17: a plain colour is a veil over the theme's ground, it never replaces it.
    expect(v['--app-bg-color']).toContain('var(--ground)')
    expect(v['--app-bg-color']).toContain('#101826')
    expect(v['--app-bg-tint-opacity']).toBe('0')
  })

  it('maps dim to brightness', () => {
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, dim: 70 })['--app-bg-brightness']).toBe('0.3')
  })
})

describe('appearance v2 defaults', () => {
  it('starts without a background image, comfortable, with the curve glyphs on', () => {
    expect(DEFAULT_APPEARANCE).toMatchObject({ imageOn: false, density: 'comfortable', reducedMotion: false, curveGlyphs: true })
    expect(appearanceVars(DEFAULT_APPEARANCE)['--app-bg-image']).toBe('none')
  })
  it('keeps the image of someone who had saved preferences before v2', () => {
    expect(sanitizeAppearance({ imageId: 'abysse' }).imageOn).toBe(true)
    expect(sanitizeAppearance({ imageId: 'abysse', imageOn: false }).imageOn).toBe(false)
  })
})
