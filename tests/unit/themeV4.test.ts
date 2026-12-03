import { describe, expect, it } from 'vitest'
import { CHECK_IDS, PALETTES, PAIR_FIX_KEY, apcaLc, checkTokens, decodeShare, deriveCustom, encodeShare, fixCustom, fixKeyFor, greyOfLuminance, tokensToCss, type CustomInput } from '@/lib/themeV4'
import { applyAppearanceVarsForTest } from './themeV4.helpers'
import reference from '../../docs/design/refonte-ui/v2/themes-v4/themes-v4.json'

const ref = reference as Array<{ id: string; tokens: Record<string, string> }>

describe('themes v4: palettes', () => {
  it('matches the design reference (themes-v4.json) token for token', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(ref.map((r) => r.id))
    for (const r of ref) {
      const mine = PALETTES.find((p) => p.id === r.id)!.tokens as unknown as Record<string, string>
      for (const [k, v] of Object.entries(r.tokens)) expect(mine[k], `${r.id}.${k}`).toBe(v)
    }
  })
  it('reads on every palette: 0 APCA failure on the 13 pairs', () => {
    for (const p of PALETTES) expect(checkTokens(p.tokens).filter((c) => !c.ok).map((c) => c.id), p.id).toEqual([])
  })
  it('keeps the button text at Lc 75 thanks to accentFill', () => {
    for (const p of PALETTES) expect(apcaLc(p.tokens.onAccent, p.tokens.accentFill), p.id).toBeGreaterThanOrEqual(74.95)
  })
  it('writes the CSS variables the stylesheet reads, the ground first', () => {
    const css = tokensToCss(PALETTES[0].tokens)
    for (const k of ['--ground', '--surface', '--sidebar-bg', '--sidebar-text', '--accent-fill', '--on-accent', '--link', '--field', '--behind', '--series-gold']) expect(css[k], k).toBeTruthy()
  })
})

describe('themes v4: custom theme', () => {
  const dark: CustomInput = { sidebar: '#120D08', ground: '#0D0A06', text: '#D9CDB8', surface: '#1C140C', accent: '#E0B060' }
  it('derives readable tokens from a readable choice', () => {
    expect(checkTokens(deriveCustom(dark)).every((c) => c.ok)).toBe(true)
  })
  it('computes the sidebar text from the sidebar own background, not the app background (bug of 02/12)', () => {
    const t = deriveCustom({ ...dark, sidebar: '#E8D8F0', ground: '#000000', text: '#F0F0F0', surface: '#111111' })
    expect(apcaLc(t.sidebarText, '#E8D8F0')).toBeGreaterThanOrEqual(75)
    expect(t.sidebar).toBe('#E8D8F0')
    expect(t.ground).toBe('#000000')
  })
  it('measures, never refuses: a mid-grey card gives warnings, and « Corriger » moves only what is needed', () => {
    const grey: CustomInput = { sidebar: '#2A2A2A', ground: '#B3A8A8', text: '#808080', surface: '#B3A8A8', accent: '#C0C0C0' }
    const failing = checkTokens(deriveCustom(grey)).filter((c) => !c.ok)
    expect(failing.length).toBeGreaterThan(0)
    let fixed = grey
    for (const id of CHECK_IDS) { const bad = checkTokens(deriveCustom(fixed)).find((c) => c.id === id && !c.ok); if (bad) fixed = fixCustom(fixed, PAIR_FIX_KEY[id]) }
    expect(checkTokens(deriveCustom(fixed)).filter((c) => !c.ok).map((c) => c.id)).toEqual([])
    // The sidebar was not touched: no pair about it failed.
    expect(fixed.sidebar).toBe(grey.sidebar)
  })
  it('sets the menu text apart (03/12): Auto follows the menu, a hand-picked one is kept and checked', () => {
    // A white menu over a black background image: the menu text reads on the menu, the content text on the content.
    const whiteMenu: CustomInput = { ...dark, sidebar: '#F4F1EC', textAuto: true }
    const auto = deriveCustom(whiteMenu, { color: greyOfLuminance(0.01) })
    expect(apcaLc(auto.sidebarText, '#F4F1EC')).toBeGreaterThanOrEqual(75)
    expect(apcaLc(auto.sidebarTextHi, '#F4F1EC')).toBeGreaterThanOrEqual(90)
    expect(apcaLc(auto.text, greyOfLuminance(0.01))).toBeGreaterThanOrEqual(75)
    expect(checkTokens(auto).find((c) => c.id === 'sidebar')!.ok).toBe(true)
    // Picked by hand and unreadable: kept, the check warns, « Corriger » moves that text only.
    const manual: CustomInput = { ...whiteMenu, sidebarText: '#E0E0E0' }
    const t = deriveCustom(manual)
    expect(t.sidebarText).toBe('#E0E0E0')
    expect(checkTokens(t).find((c) => c.id === 'sidebar')!.ok).toBe(false)
    const fixed = fixCustom(manual, fixKeyFor('sidebar', manual))
    expect(fixed.sidebar).toBe(manual.sidebar)
    expect(apcaLc(fixed.sidebarText!, manual.sidebar)).toBeGreaterThanOrEqual(75)
  })
  it("Auto content text follows what is behind it: a light page gets dark text, the theme's ground otherwise", () => {
    const t = deriveCustom({ ...dark, surface: '#F2EFEA', textAuto: true }, { color: greyOfLuminance(0.8) })
    expect(apcaLc(t.text, greyOfLuminance(0.8))).toBeGreaterThanOrEqual(75)
    expect(apcaLc(t.text, '#F2EFEA')).toBeGreaterThanOrEqual(75)
    // Without a page, a hand-picked content text stays exactly as chosen.
    expect(deriveCustom(dark).text).toBe(dark.text)
  })
  it('fixes the text colour alone when that is enough', () => {
    const faint: CustomInput = { ...dark, text: '#4A4036' }
    const fixed = fixCustom(faint, 'text')
    expect(fixed.surface).toBe(faint.surface)
    expect(fixed.text).not.toBe(faint.text)
    expect(apcaLc(fixed.text, faint.surface)).toBeGreaterThanOrEqual(75)
  })
})

describe('themes v4: share codes', () => {
  it('round-trips 5 and 6 colours, ASC1- prefixed, 26 to 30 characters', () => {
    const five: CustomInput = { sidebar: '#120D08', ground: '#0D0A06', text: '#D9CDB8', surface: '#1C140C', accent: '#D4A24C' }
    const six = { ...five, border: '#3D2F1F' }
    for (const c of [five, six]) {
      const code = encodeShare(c)
      expect(code.startsWith('ASC1-')).toBe(true)
      expect(code.length).toBeGreaterThanOrEqual(25)
      expect(code.length).toBeLessThanOrEqual(30)
      expect(decodeShare(code)).toEqual(c)
    }
  })
  it('rejects anything that is not a code, without throwing', () => {
    for (const bad of ['', 'hello', 'ASC1-', 'ASC1-!!!', 'ASC2-AAAAAAAAAAAAAAAAAAAA', 'ASC1-AAAA']) expect(decodeShare(bad)).toBeNull()
  })
})

describe('themes v4: one ground', () => {
  it('lays the plain background colour over the theme ground, never in place of it', () => {
    expect(applyAppearanceVarsForTest('#000000')).toContain('var(--ground)')
  })
})

describe('themes v4: player status colours', () => {
  it('reads at Lc 60 on ground, surface and raised, and is distinct, on every palette', () => {
    for (const p of PALETTES) {
      const t = p.tokens
      const three = [t.statusStarter, t.statusSub, t.statusTrial]
      for (const c of three) for (const bg of [t.ground, t.surface, t.raised]) expect(apcaLc(c, bg), `${p.id} ${c}/${bg}`).toBeGreaterThanOrEqual(59.9)
      expect(new Set(three).size, p.id).toBe(3)
    }
  })
  it('is written as CSS variables', () => {
    const css = tokensToCss(PALETTES[0].tokens)
    for (const k of ['--status-starter', '--status-sub', '--status-trial']) expect(css[k], k).toMatch(/^#[0-9A-F]{6}$/)
  })
})
