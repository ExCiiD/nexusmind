import { describe, expect, it } from 'vitest'
import { PRESET_THEMES, apca, derive, seriesColors, tokensToCss } from '../../src/lib/themeV3'

// B-2 (final review 30/11): every series colour and every data colour reads at APCA Lc 60 on ground, surface and
// raised, in the 14 presets and in light / saturated custom themes.
const CUSTOMS = {
  // The final review's two customs (final-sweep.mjs), then a brighter red and a cream.
  'custom-white': { bg: '#FFFFFF', primary: '#FFE600', secondary: '#00B7FF' },
  'custom-red': { bg: '#7A0010', primary: '#FF2D2D', secondary: '#FFD60A' },
  red: { bg: '#B3121D', primary: '#FFFFFF', secondary: '#FFD27A' },
  cream: { bg: '#FFF6E0', primary: '#7A4B00', secondary: '#3B6E8F' },
}

describe('series colours', () => {
  const all = { ...PRESET_THEMES, ...CUSTOMS }
  for (const [id, input] of Object.entries(all)) {
    it(`${id}: Lc ≥ 60 on every surface`, () => {
      const t = derive(input).tokens
      const s = seriesColors(t)
      for (const [k, c] of Object.entries({ ...s, fatale: t.fatale, grave: t.grave, win: t.win, blue: t.blue, behind: t.behind })) {
        for (const bg of [t.ground, t.surface, t.raised]) expect(Math.abs(apca(c, bg)), `${id} ${k} ${c} on ${bg}`).toBeGreaterThanOrEqual(59.9)
      }
    })
  }
  it('are exported as --series-* custom properties', () => {
    const css = tokensToCss(derive(PRESET_THEMES.craie).tokens)
    expect(Object.keys(css).filter((k) => k.startsWith('--series-')).sort()).toEqual(['--series-cyan', '--series-gold', '--series-orange', '--series-rose', '--series-teal', '--series-violet'])
  })
})
