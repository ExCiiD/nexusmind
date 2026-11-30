import { describe, expect, it } from 'vitest'
import { COLOR_THEMES, normalizeTheme, resolveTheme } from '@/lib/theme'
import { PRESET_THEMES, apca, derive } from '@/lib/themeV3'
import reference from '../../docs/design/refonte-ui/themes-v3/themes-v3.json'

describe('themes v3', () => {
  it('has the 14 predefined themes and the custom one, Or first', () => {
    expect(COLOR_THEMES.length).toBe(15)
    expect(COLOR_THEMES[0]).toBe('or')
    expect(COLOR_THEMES.at(-1)).toBe('custom')
  })
  it('moves a stored region theme or the old gold id to Or', () => {
    for (const old of ['piltover', 'noxus', 'void', 'ionia', 'shurima', 'freljord', 'zaun', 'hextech', 'garbage', null]) expect(normalizeTheme(old)).toBe('or')
    expect(normalizeTheme('noir')).toBe('noir')
    expect(normalizeTheme('givre')).toBe('givre')
  })
  it('derives every predefined theme as the design reference does', () => {
    const ref = reference as Record<string, { tokens: Record<string, string> }>
    for (const id of Object.keys(PRESET_THEMES)) expect(resolveTheme(id as keyof typeof PRESET_THEMES).tokens, id).toEqual(ref[id].tokens)
  })
  it('keeps APCA text contrast on every predefined theme (light ones included)', () => {
    for (const id of Object.keys(PRESET_THEMES)) {
      const t = resolveTheme(id as keyof typeof PRESET_THEMES).tokens
      for (const bg of [t.ground, t.surface, t.sidebar]) expect(Math.abs(apca(t.textHi, bg)), `${id} textHi/${bg}`).toBeGreaterThanOrEqual(89.9)
      expect(Math.abs(apca(t.text, t.raised)), `${id} text/raised`).toBeGreaterThanOrEqual(74.9)
      expect(Math.abs(apca(t.onAccent, t.accent)), `${id} onAccent`).toBeGreaterThanOrEqual(74.9)
    }
  })
  it('takes any background for the custom theme: white, saturated red, mid grey', () => {
    const white = derive({ bg: '#FFFFFF', primary: '#1F6FEB', secondary: '#6E40C9' })
    expect(white.polarity).toBe('clair')
    expect(white.adjusted).toEqual([])
    const red = derive({ bg: '#B3122E', primary: '#FFE08A', secondary: '#FFFFFF' })
    expect(red.adjusted.some((a) => a.startsWith('bg:'))).toBe(true)
    expect(red.warnings.length).toBeGreaterThan(0)
    const grey = derive({ bg: '#7F7F7F', primary: '#E85D2A', secondary: '#3A7BD5' })
    expect(Math.abs(apca(grey.tokens.textHi, grey.tokens.ground))).toBeGreaterThanOrEqual(89.9)
  })
})
