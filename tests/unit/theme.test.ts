import { describe, expect, it } from 'vitest'
import { COLOR_THEMES, normalizeTheme, resolveTheme } from '@/lib/theme'
import { PALETTES } from '@/lib/themeV4'

describe('themes v4 (Lot 17)', () => {
  it('has the 14 palettes and the custom one, Cendre et or first', () => {
    expect(COLOR_THEMES.length).toBe(15)
    expect(COLOR_THEMES[0]).toBe('cendre-or')
    expect(COLOR_THEMES.at(-1)).toBe('custom')
    expect(PALETTES.length).toBe(14)
  })
  it('maps a stored v3 theme to its closest new palette, garbage to the default', () => {
    expect(normalizeTheme('or')).toBe('cendre-or')
    expect(normalizeTheme('craie')).toBe('solar-light')
    expect(normalizeTheme('givre')).toBe('ayu-light')
    expect(normalizeTheme('abysse')).toBe('arene')
    for (const old of ['piltover', 'noxus', 'hextech', 'garbage', null]) expect(normalizeTheme(old)).toBe('cendre-or')
    expect(normalizeTheme('mocha')).toBe('mocha')
    expect(normalizeTheme('custom')).toBe('custom')
  })
  it('gives every palette polarity and tokens', () => {
    expect(resolveTheme('latte').polarity).toBe('clair')
    expect(resolveTheme('mocha').polarity).toBe('sombre')
    expect(resolveTheme('cendre-or').tokens.accentFill).toMatch(/^#[0-9A-F]{6}$/)
  })
})
