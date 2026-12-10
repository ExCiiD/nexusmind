import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_THEMES, getStoredTheme, normalizeTheme, resolveTheme } from '@/lib/theme'
import { PALETTES } from '@/lib/themeV4'

describe('themes v4 (Lot 17)', () => {
  it('has the 15 palettes and the custom one, Obsidian & Molten Gold first (07/12)', () => {
    expect(COLOR_THEMES.length).toBe(16)
    expect(COLOR_THEMES[0]).toBe('obsidian')
    expect(COLOR_THEMES.at(-1)).toBe('custom')
    expect(PALETTES.length).toBe(15)
    expect(PALETTES[0].source).toMatchObject({ ground: '#07080C', surface: '#0E1118', raised: '#161C28', accent: '#E5A93C', textHi: '#F4F6FA', textLow: '#6E7891', blue: '#4DA3FF', win: '#2ED573', grave: '#FF9F43', fatale: '#FF5E5B' })
  })
  it('maps a stored v3 theme to its closest new palette, garbage to the default', () => {
    expect(normalizeTheme('or')).toBe('cendre-or')
    expect(normalizeTheme('craie')).toBe('solar-light')
    expect(normalizeTheme('givre')).toBe('ayu-light')
    expect(normalizeTheme('abysse')).toBe('arene')
    for (const old of ['piltover', 'noxus', 'hextech', 'garbage', null]) expect(normalizeTheme(old)).toBe('obsidian')
    expect(normalizeTheme('mocha')).toBe('mocha')
    expect(normalizeTheme('custom')).toBe('custom')
  })
  it('gives every palette polarity and tokens', () => {
    expect(resolveTheme('latte').polarity).toBe('clair')
    expect(resolveTheme('mocha').polarity).toBe('sombre')
    expect(resolveTheme('cendre-or').tokens.accentFill).toMatch(/^#[0-9A-F]{6}$/)
  })
})

describe('the default palette (07/12)', () => {
  // The node test environment has no localStorage: a plain in-memory one.
  beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, clear: () => m.clear() }) })
  afterEach(() => vi.unstubAllGlobals())
  it('moves a never-picked old default to Obsidian, keeps a real choice', () => {
    expect(getStoredTheme()).toBe('obsidian')
    localStorage.setItem('ascend_color_theme', 'cendre-or')
    expect(getStoredTheme()).toBe('obsidian')
    localStorage.setItem('ascend_color_theme_chosen', '1')
    expect(getStoredTheme()).toBe('cendre-or')
    localStorage.clear()
    localStorage.setItem('ascend_color_theme', 'nord')
    expect(getStoredTheme()).toBe('nord')
  })
})
