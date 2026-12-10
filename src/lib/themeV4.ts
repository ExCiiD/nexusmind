/**
 * Themes v4 (Lot 17, 02/12; docs/design/refonte-ui/DIRECTION.md « Lot 17 »): 14 base palettes where every token is specified,
 * a custom theme from separate pickers (sidebar, app background, text, cards, accent, optional borders), a live APCA check on
 * the 13 pairs a person reads, a « Corriger » that moves only the colour concerned, and ASC1- share codes. Port of the design
 * kit docs/design/refonte-ui/v2/themes-v4/kit.js: keep both in step (tests/unit/themeV4.test.ts compares with themes-v4.json).
 * Nothing here ever refuses a choice: the check returns what is below its threshold, the interface warns.
 */
import { seriesColors, SERIES_HUES, type SeriesId } from './themeV3'

// ── Colour maths (same as themes-v3/color.mjs) ─────────────────────────────────────────────────────
const s2l = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
const l2s = (c: number) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255) }
const rgb = (h: string): number[] => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
const hex = (r: number[]) => '#' + r.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()

export function oklch(h: string): [number, number, number] {
  const [r, g, b] = rgb(h).map(s2l)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  let H = (Math.atan2(B, A) * 180) / Math.PI
  if (H < 0) H += 360
  return [L, Math.hypot(A, B), H]
}
function fromOklch(L: number, C: number, H: number): string {
  L = Math.min(1, Math.max(0, L))
  for (let c = C; c >= 0; c -= 0.004) {
    const a = c * Math.cos((H * Math.PI) / 180), b = c * Math.sin((H * Math.PI) / 180)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    if (v.every((x) => x >= -0.001 && x <= 1.001)) return hex(v.map(l2s))
  }
  return hex([0, 0, 0].map(() => l2s(L)))
}
const sY = (h: string) => { const [r, g, b] = rgb(h).map((c) => Math.pow(c / 255, 2.4)); return 0.2126729 * r + 0.7151522 * g + 0.072175 * b }
/** APCA lightness contrast of `fg` on `bg`, as a magnitude (Lc). */
export function apcaLc(fg: string, bg: string): number {
  let t = sY(fg), b = sY(bg)
  const bt = 0.022, bc = 1.414
  t = t > bt ? t : t + Math.pow(bt - t, bc)
  b = b > bt ? b : b + Math.pow(bt - b, bc)
  if (Math.abs(b - t) < 0.0005) return 0
  let o: number
  if (b > t) { const x = (Math.pow(b, 0.56) - Math.pow(t, 0.57)) * 1.14; o = x < 0.1 ? 0 : x - 0.027 }
  else { const x = (Math.pow(b, 0.65) - Math.pow(t, 0.62)) * 1.14; o = x > -0.1 ? 0 : x + 0.027 }
  return Math.abs(o * 100)
}
export const mixHex = (a: string, b: string, k: number): string => { const A = rgb(a).map(s2l), B = rgb(b).map(s2l); return hex(A.map((v, i) => l2s(v * (1 - k) + B[i] * k))) }

// ── Thresholds (themes v3, unchanged) ──────────────────────────────────────────────────────────────
export const TH = { textHi: 90, text: 75, textLow: 60, accent: 60, onAccent: 75, data: 60, ruleStrong: 15, rule: 7, field: 30 } as const

/** Walk a colour's lightness away from the background(s) until it reaches Lc `min` on all of them. */
function reach(color: string, bgs: string[], min: number): string {
  if (bgs.every((b) => apcaLc(color, b) >= min)) return color
  const [L, C, H] = oklch(color), dark = oklch(bgs[0])[0] < 0.6, d = dark ? 1 : -1
  for (let k = 1; k <= 100; k++) { const c = fromOklch(L + d * k * 0.01, C, H); if (bgs.every((b) => apcaLc(c, b) >= min)) return c }
  return dark ? '#FFFFFF' : '#000000'
}

/** Button fill: the accent, moved away from its ink until the label reaches Lc 75. */
function fillFor(accent: string): { fill: string; ink: '#000000' | '#FFFFFF' } {
  const ink = apcaLc('#000000', accent) >= apcaLc('#FFFFFF', accent) ? '#000000' : '#FFFFFF'
  const [L, C, H] = oklch(accent), d = ink === '#000000' ? 1 : -1
  let f = accent
  for (let k = 0; k <= 60 && apcaLc(ink, f) < TH.onAccent; k++) f = fromOklch(L + d * k * 0.01, C, H)
  return { fill: f, ink }
}

// ── Tokens ─────────────────────────────────────────────────────────────────────────────────────────
/** What a palette gives (the 14 « taken from the palette » tokens). */
export interface PaletteSource {
  sidebar: string; ground: string; surface: string; raised: string; rule: string; ruleStrong: string
  textHi: string; text: string; textLow: string; accent: string; fatale: string; grave: string; win: string; blue: string
}
/** The 23 tokens of the design plus what the app's stylesheet still reads (field, behind, link, the sidebar's own text levels). */
export interface ThemeTokens extends PaletteSource {
  sidebarText: string; sidebarHover: string; sidebarActive: string; sidebarActiveText: string
  accentFill: string; onAccent: string
  field: string; behind: string; link: string; sidebarTextHi: string; sidebarTextLow: string
  /** 03/12: the menu's own link and win colours (badges, « Auto »), fitted to the menu; absent = the content's (palettes). */
  sidebarLink?: string; sidebarWin?: string
  /** Player status in the team tables and the pool row (02/12): titulaire, sub, essai. Lc 60 on ground, surface and raised, distinct from each other and from win / grave. */
  statusStarter: string; statusSub: string; statusTrial: string
}

export const PALETTE_IDS = ['obsidian', 'cendre-or', 'arene', 'mocha', 'latte', 'nord', 'dracula', 'gruvbox', 'rosepine', 'dawn', 'ayu-light', 'solar-dark', 'solar-light', 'everforest', 'kanagawa'] as const
export type PaletteId = (typeof PALETTE_IDS)[number]

export interface PaletteInfo { id: PaletteId; name: string; origin: string; licence: string; url: string; light: boolean; source: PaletteSource; tokens: ThemeTokens; adjusted: string[] }

// [id, name, origin, licence, url, values]
const P: Array<[PaletteId, string, string, string, string, PaletteSource]> = [
  // 06/12 (DECISIONS: « garde uniquement la nouvelle palette graphique »): Void / Slate / Raised, Molten Gold, Ivory, Steel,
  // signals blue / green / orange / red. The default since 07/12 (src/lib/theme.ts).
  ['obsidian', 'Obsidian & Molten Gold', 'Ascend (refonte v2, 06/12)', 'Ascend', '', { sidebar: '#0E1118', ground: '#07080C', surface: '#0E1118', raised: '#161C28', rule: '#1C2333', ruleStrong: '#2C3548', textHi: '#F4F6FA', text: '#B4BCCD', textLow: '#6E7891', accent: '#E5A93C', fatale: '#FF5E5B', grave: '#FF9F43', win: '#2ED573', blue: '#4DA3FF' }],
  ['cendre-or', 'Cendre et or', 'Ascend (Lot 14)', 'Ascend', '', { sidebar: '#120D08', ground: '#0D0A06', surface: '#1C140C', raised: '#2A1D11', rule: '#3D2F1F', ruleStrong: '#6B5330', textHi: '#F5E3BE', text: '#D9CDB8', textLow: '#A8987D', accent: '#D4A24C', fatale: '#F08A7E', grave: '#F0A860', win: '#7FCB8E', blue: '#81BCEF' }],
  ['arene', 'Arène', 'Ascend, inspiré des habillages esport', 'Ascend', '', { sidebar: '#080C18', ground: '#0B1020', surface: '#131A2E', raised: '#1C2540', rule: '#26304D', ruleStrong: '#3A4670', textHi: '#EEF2FF', text: '#C9D2EE', textLow: '#8E99BF', accent: '#2EE6C5', fatale: '#FF7A8A', grave: '#FFB357', win: '#7DDC6A', blue: '#6AB8FF' }],
  ['mocha', 'Catppuccin Mocha', 'Catppuccin', 'MIT', 'https://github.com/catppuccin/palette', { sidebar: '#11111B', ground: '#1E1E2E', surface: '#313244', raised: '#45475A', rule: '#45475A', ruleStrong: '#585B70', textHi: '#CDD6F4', text: '#BAC2DE', textLow: '#A6ADC8', accent: '#CBA6F7', fatale: '#F38BA8', grave: '#FAB387', win: '#A6E3A1', blue: '#89B4FA' }],
  ['latte', 'Catppuccin Latte', 'Catppuccin', 'MIT', 'https://github.com/catppuccin/palette', { sidebar: '#DCE0E8', ground: '#E6E9EF', surface: '#EFF1F5', raised: '#CCD0DA', rule: '#CCD0DA', ruleStrong: '#BCC0CC', textHi: '#4C4F69', text: '#5C5F77', textLow: '#6C6F85', accent: '#8839EF', fatale: '#D20F39', grave: '#FE640B', win: '#40A02B', blue: '#1E66F5' }],
  ['nord', 'Nord', 'Arctic Ice Studio', 'MIT', 'https://www.nordtheme.com', { sidebar: '#2E3440', ground: '#3B4252', surface: '#434C5E', raised: '#4C566A', rule: '#4C566A', ruleStrong: '#616E88', textHi: '#ECEFF4', text: '#E5E9F0', textLow: '#D8DEE9', accent: '#88C0D0', fatale: '#BF616A', grave: '#D08770', win: '#A3BE8C', blue: '#81A1C1' }],
  ['dracula', 'Dracula', 'Dracula Theme', 'MIT', 'https://draculatheme.com', { sidebar: '#21222C', ground: '#282A36', surface: '#303341', raised: '#44475A', rule: '#44475A', ruleStrong: '#6272A4', textHi: '#F8F8F2', text: '#E2E2DC', textLow: '#6272A4', accent: '#FF79C6', fatale: '#FF5555', grave: '#FFB86C', win: '#50FA7B', blue: '#8BE9FD' }],
  ['gruvbox', 'Gruvbox', 'morhetz/gruvbox', 'MIT', 'https://github.com/morhetz/gruvbox', { sidebar: '#1D2021', ground: '#282828', surface: '#32302F', raised: '#3C3836', rule: '#3C3836', ruleStrong: '#504945', textHi: '#FBF1C7', text: '#EBDBB2', textLow: '#A89984', accent: '#FABD2F', fatale: '#FB4934', grave: '#FE8019', win: '#B8BB26', blue: '#83A598' }],
  ['rosepine', 'Rosé Pine', 'Rosé Pine', 'MIT', 'https://rosepinetheme.com', { sidebar: '#1F1D2E', ground: '#191724', surface: '#1F1D2E', raised: '#26233A', rule: '#26233A', ruleStrong: '#403D52', textHi: '#E0DEF4', text: '#E0DEF4', textLow: '#908CAA', accent: '#EBBCBA', fatale: '#EB6F92', grave: '#F6C177', win: '#9CCFD8', blue: '#C4A7E7' }],
  ['dawn', 'Rosé Pine Dawn', 'Rosé Pine', 'MIT', 'https://rosepinetheme.com', { sidebar: '#F2E9E1', ground: '#FAF4ED', surface: '#FFFAF3', raised: '#F2E9E1', rule: '#DFDAD9', ruleStrong: '#CECACD', textHi: '#575279', text: '#575279', textLow: '#797593', accent: '#D7827E', fatale: '#B4637A', grave: '#EA9D34', win: '#286983', blue: '#907AA9' }],
  ['ayu-light', 'Ayu Light', 'ayu-theme', 'MIT', 'https://github.com/ayu-theme/ayu-colors', { sidebar: '#F3F4F5', ground: '#F8F9FA', surface: '#FFFFFF', raised: '#EDEFF1', rule: '#E7EAED', ruleStrong: '#C9CDD2', textHi: '#2A2F36', text: '#5C6166', textLow: '#787B80', accent: '#FA8D3E', fatale: '#E65050', grave: '#ED9366', win: '#6CBF43', blue: '#399EE6' }],
  ['solar-dark', 'Solarized Dark', 'Ethan Schoonover', 'MIT', 'https://ethanschoonover.com/solarized/', { sidebar: '#00252F', ground: '#002B36', surface: '#073642', raised: '#0A4250', rule: '#0A4250', ruleStrong: '#586E75', textHi: '#EEE8D5', text: '#93A1A1', textLow: '#839496', accent: '#268BD2', fatale: '#DC322F', grave: '#CB4B16', win: '#859900', blue: '#268BD2' }],
  ['solar-light', 'Solarized Light', 'Ethan Schoonover', 'MIT', 'https://ethanschoonover.com/solarized/', { sidebar: '#EEE8D5', ground: '#FDF6E3', surface: '#FFFCF3', raised: '#EEE8D5', rule: '#E4DDC8', ruleStrong: '#93A1A1', textHi: '#073642', text: '#586E75', textLow: '#657B83', accent: '#268BD2', fatale: '#DC322F', grave: '#CB4B16', win: '#859900', blue: '#6C71C4' }],
  ['everforest', 'Everforest', 'sainnhe/everforest', 'MIT', 'https://github.com/sainnhe/everforest', { sidebar: '#232A2E', ground: '#2D353B', surface: '#343F44', raised: '#3D484D', rule: '#3D484D', ruleStrong: '#475258', textHi: '#D3C6AA', text: '#D3C6AA', textLow: '#9DA9A0', accent: '#A7C080', fatale: '#E67E80', grave: '#E69875', win: '#83C092', blue: '#7FBBB3' }],
  ['kanagawa', 'Kanagawa', 'rebelot/kanagawa.nvim', 'MIT', 'https://github.com/rebelot/kanagawa.nvim', { sidebar: '#16161D', ground: '#1F1F28', surface: '#2A2A37', raised: '#363646', rule: '#363646', ruleStrong: '#54546D', textHi: '#DCD7BA', text: '#C8C093', textLow: '#727169', accent: '#E6C384', fatale: '#E46876', grave: '#FFA066', win: '#98BB6C', blue: '#7FB4CA' }],
]

/** Tokens the stylesheet reads beyond the 23 of the design, derived the same way for a palette and a custom theme. */
const okDist = (a: string, b: string) => { const [L1, C1, H1] = oklch(a), [L2, C2, H2] = oklch(b); const r = Math.PI / 180; return Math.hypot(L1 - L2, C1 * Math.cos(H1 * r) - C2 * Math.cos(H2 * r), C1 * Math.sin(H1 * r) - C2 * Math.sin(H2 * r)) }
/** Status colours: starter = the accent, trial = a violet (H 310), sub = the blue; when the blue is too close to the accent or the trial violet
 *  (Solarized: accent and blue are the same), sub takes the first of teal / amber-green that is. All brought to Lc 60 on the three grounds. */
function statusColors(t: PaletteSource & { accent: string }, base: string[]): Pick<ThemeTokens, 'statusStarter' | 'statusSub' | 'statusTrial'> {
  const dark = oklch(t.ground)[0] < 0.6
  const at = (h: number) => reach(fromOklch(dark ? 0.76 : 0.5, 0.13, h), base, TH.data)
  const starter = reach(t.accent, base, TH.data)
  const trial = [310, 330, 290].map(at).find((c) => okDist(c, starter) >= 0.08) ?? at(310)
  const others = [starter, trial, t.win, t.grave]
  const cands = [reach(t.blue, base, TH.data), at(235), at(195), at(120)]
  const sub = cands.find((c) => others.every((o) => okDist(c, o) >= 0.07)) ?? cands[0]
  return { statusStarter: starter, statusSub: sub, statusTrial: trial }
}

function extras(t: PaletteSource & Pick<ThemeTokens, 'sidebarText'>): Pick<ThemeTokens, 'field' | 'behind' | 'link' | 'sidebarTextHi' | 'sidebarTextLow' | 'statusStarter' | 'statusSub' | 'statusTrial'> {
  const base = [t.ground, t.surface, t.raised]
  const field = reach(mixHex(t.surface, t.text, 0.4), base, TH.field)
  const [BL, , ] = oklch(t.ground)
  const behind = reach(fromOklch(BL < 0.6 ? 0.74 : 0.55, 0.07, 45), base, TH.data)
  return {
    field, behind,
    link: reach(t.blue, base, TH.data),
    ...statusColors(t, base),
    sidebarTextHi: reach(t.textHi, [t.sidebar], TH.textHi),
    sidebarTextLow: reach(mixHex(t.sidebarText, t.sidebar, 0.25), [t.sidebar], TH.textLow),
  }
}

/** Every token of a palette from its values: fill the derived tokens, bring each text and data colour to its threshold. */
function complete(v: PaletteSource): { tokens: ThemeTokens; adjusted: string[] } {
  const t: PaletteSource & Partial<ThemeTokens> = { ...v }
  const adj: string[] = []
  const fit = (k: 'textHi' | 'text' | 'textLow' | 'accent' | 'fatale' | 'grave' | 'win' | 'blue' | 'rule' | 'ruleStrong', bgs: string[], min: number) => {
    const n = reach(t[k], bgs, min)
    if (n !== t[k]) { adj.push(`${k} ${t[k]} → ${n}`); t[k] = n }
  }
  const dark = oklch(t.ground)[0] < 0.6
  const sidebarText = apcaLc(t.text, t.sidebar) >= TH.text ? t.text : reach(t.text, [t.sidebar], TH.text)
  fit('textHi', [t.ground, t.surface], TH.textHi); fit('text', [t.ground, t.surface], TH.text); fit('textLow', [t.ground, t.surface], TH.textLow)
  fit('accent', [t.surface, t.ground], TH.accent)
  for (const k of ['fatale', 'grave', 'win', 'blue'] as const) fit(k, [t.surface, t.ground], TH.data)
  const f = fillFor(t.accent)
  const sidebarHover = mixHex(t.sidebar, sidebarText, dark ? 0.07 : 0.06)
  const sidebarActive = mixHex(t.sidebar, t.accent, dark ? 0.18 : 0.14)
  const sidebarActiveText = apcaLc(t.accent, sidebarActive) >= TH.accent ? t.accent : reach(t.accent, [sidebarActive], TH.accent)
  if (apcaLc(t.rule, t.surface) < TH.rule) fit('rule', [t.surface], TH.rule)
  if (apcaLc(t.ruleStrong, t.surface) < TH.ruleStrong) fit('ruleStrong', [t.surface], TH.ruleStrong)
  const full = { ...t, sidebarText, accentFill: f.fill, onAccent: f.ink, sidebarHover, sidebarActive, sidebarActiveText } as PaletteSource & Pick<ThemeTokens, 'sidebarText' | 'accentFill' | 'onAccent' | 'sidebarHover' | 'sidebarActive' | 'sidebarActiveText'>
  return { tokens: { ...full, ...extras(full) }, adjusted: adj }
}

export const PALETTES: readonly PaletteInfo[] = P.map(([id, name, origin, licence, url, v]) => {
  const c = complete(v)
  return { id, name, origin, licence, url, light: oklch(v.ground)[0] >= 0.6, source: v, ...c }
})
export const paletteById = (id: string): PaletteInfo | undefined => PALETTES.find((p) => p.id === id)

// ── The pairs a person reads ───────────────────────────────────────────────────────────────────────
export const CHECK_IDS = ['title', 'text', 'cardText', 'low', 'sidebar', 'active', 'accent', 'button', 'fatale', 'grave', 'win', 'blue', 'border'] as const
export type CheckId = (typeof CHECK_IDS)[number]
export interface PairCheck { id: CheckId; fg: string; bg: string; min: number; lc: number; ok: boolean }

/** The 13 pairs with their threshold; `lc` is measured, `ok` is false below the threshold. */
export function checkTokens(t: ThemeTokens): PairCheck[] {
  const pairs: Array<[CheckId, string, string, number]> = [
    ['title', t.textHi, t.ground, TH.textHi], ['text', t.text, t.ground, TH.text], ['cardText', t.text, t.surface, TH.text], ['low', t.textLow, t.surface, TH.textLow],
    ['sidebar', t.sidebarText, t.sidebar, TH.text], ['active', t.sidebarActiveText, t.sidebarActive, TH.accent], ['accent', t.accent, t.surface, TH.accent], ['button', t.onAccent, t.accentFill, TH.onAccent],
    ['fatale', t.fatale, t.surface, TH.data], ['grave', t.grave, t.surface, TH.data], ['win', t.win, t.surface, TH.data], ['blue', t.blue, t.surface, TH.data], ['border', t.rule, t.surface, TH.rule],
  ]
  return pairs.map(([id, fg, bg, min]) => { const lc = apcaLc(fg, bg); return { id, fg, bg, min, lc: +lc.toFixed(1), ok: lc >= min - 0.05 } })
}

// ── Custom theme ───────────────────────────────────────────────────────────────────────────────────
/**
 * The colours a player picks: sidebar, app background, text, cards, accent, and optionally borders.
 * 03/12 (« un menu blanc avec une image de fond noire »): the menu's text and the content's are set apart.
 * - `sidebarText`: the menu's text, absent = Auto (follows the menu's own colour);
 * - `textAuto`: the content's text follows what it sits on (the background, or the background image with its average
 *   lightness and its veil: deriveCustom's `page`); `text` is then only the hue it starts from.
 * A colour picked by hand is never moved here: the APCA check warns when it does not read (checkTokens).
 */
export interface CustomInput { sidebar: string; ground: string; text: string; surface: string; accent: string; border?: string; sidebarText?: string; textAuto?: boolean }
export type CustomKey = 'sidebar' | 'ground' | 'text' | 'surface' | 'accent' | 'border' | 'sidebarText'

const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

export const DEFAULT_CUSTOM: CustomInput = { sidebar: '#120D08', ground: '#0D0A06', text: '#D9CDB8', surface: '#1C140C', accent: '#D4A24C', textAuto: true }

/** A plain grey of a given relative luminance (0-1): what an image's mean lightness looks like behind the content. */
export function greyOfLuminance(lum: number): string {
  const v = l2s(Math.min(1, Math.max(0, lum)))
  return hex([v, v, v])
}

/**
 * « Auto » text on these backgrounds: a near-white on a dark one, a near-black on a light one, keeping a hint of
 * `hueFrom`'s hue, brought to the text threshold (Lc 75) on all of them.
 */
export function autoInk(bgs: string[], hueFrom: string): string {
  const dark = oklch(bgs[0])[0] < 0.6
  const [, , H] = oklch(hueFrom)
  return reach(fromOklch(dark ? 0.93 : 0.24, 0.02, H), bgs, TH.text)
}

/**
 * Every token from the player's colours. Their own colours are never changed here, only the derived ones are fitted.
 * `page`: what really sits behind the content when it is not the theme's ground (appearance.ts: a plain colour's veil, or
 * the background image's mean lightness under its veil, as a colour); the content's Auto text and levels read it.
 */
export function deriveCustom(inp: CustomInput, page?: { color: string } | null): ThemeTokens {
  const { sidebar, ground, surface, accent } = inp
  const behind = page?.color ?? ground
  const text = inp.textAuto ? autoInk([behind, surface], inp.text) : inp.text
  const dark = oklch(behind)[0] < 0.6
  const [L, C, H] = oklch(text), d = dark ? 1 : -1
  const textHi = reach(fromOklch(L + d * 0.06, C * 0.9, H), [behind, surface], TH.textHi)
  const textLow = reach(mixHex(text, surface, 0.32), [behind, surface], TH.textLow)
  const raised = mixHex(surface, text, 0.07)
  const rule = inp.border || reach(mixHex(surface, text, 0.14), [surface], TH.rule)
  const ruleStrong = reach(mixHex(surface, text, 0.26), [surface], TH.ruleStrong)
  // The sidebar's text follows the SIDEBAR's own background, never the app background (bug of 02/12). 03/12: picked by hand
  // (kept as is, the check warns), or Auto from the menu's own colour.
  const sidebarText = inp.sidebarText ?? autoInk([sidebar], sidebar)
  const cardDark = oklch(surface)[0] < 0.6
  const hue = (h: number) => reach(fromOklch(cardDark ? 0.75 : 0.5, 0.14, h), [surface], TH.data)
  const f = fillFor(accent)
  const sidebarHover = mixHex(sidebar, sidebarText, 0.07)
  const sidebarActive = mixHex(sidebar, accent, 0.18)
  const sidebarActiveText = apcaLc(accent, sidebarActive) >= TH.accent ? accent : reach(accent, [sidebarActive], TH.accent)
  const full = { sidebar, ground, surface, raised, rule, ruleStrong, textHi, text, textLow, accent, fatale: hue(25), grave: hue(62), win: hue(150), blue: hue(245), sidebarText, accentFill: f.fill, onAccent: f.ink, sidebarHover, sidebarActive, sidebarActiveText }
  // The menu's brighter level follows the MENU's text (03/12), not the content's: a white menu keeps dark titles.
  const [SL, SC, SH] = oklch(sidebarText), sd = oklch(sidebar)[0] < 0.6 ? 1 : -1
  const ex = extras(full)
  return {
    ...full, ...ex, sidebarTextHi: reach(fromOklch(SL + sd * 0.06, SC * 0.9, SH), [sidebar], TH.textHi),
    // The menu's badges and « Auto » read on the menu, whatever the content's background (a white menu, a dark image).
    sidebarLink: reach(ex.link, [sidebar], TH.data), sidebarWin: reach(full.win, [sidebar], TH.data),
  }
}

/** « Corriger »: moves only the colour the player asked about, the smallest step that passes; when that colour cannot pass
 *  alone (a mid-tone card), it corrects the card background instead. */
export function fixCustom(inp: CustomInput, key: CustomKey): CustomInput {
  if (key === 'surface') {
    const [L, C, H] = oklch(inp.surface), d = oklch(inp.text)[0] > 0.6 ? -1 : 1
    let s = inp.surface
    for (let i = 1; i <= 80; i++) {
      s = fromOklch(L + d * i * 0.01, C, H)
      const t = deriveCustom({ ...inp, surface: s })
      if (apcaLc(inp.text, s) >= TH.text && (['fatale', 'grave', 'win', 'blue'] as const).every((x) => apcaLc(t[x], s) >= TH.data)) break
    }
    return { ...inp, surface: s }
  }
  if (key === 'sidebarText') {
    const cur = inp.sidebarText ?? autoInk([inp.sidebar], inp.sidebar)
    return { ...inp, sidebarText: reach(cur, [inp.sidebar], TH.text) }
  }
  if (key === 'sidebar') {
    const [L, C, H] = oklch(inp.sidebar), d = oklch(inp.text)[0] > 0.6 ? -1 : 1
    let s = inp.sidebar
    for (let i = 1; i <= 80 && apcaLc(inp.text, s) < TH.text; i++) s = fromOklch(L + d * i * 0.01, C, H)
    return { ...inp, sidebar: s }
  }
  if (key === 'ground') {
    const [L, C, H] = oklch(inp.ground), d = oklch(inp.text)[0] > 0.6 ? -1 : 1
    let s = inp.ground
    for (let i = 1; i <= 80 && apcaLc(deriveCustom({ ...inp, ground: s }).textHi, s) < TH.textHi; i++) s = fromOklch(L + d * i * 0.01, C, H)
    return { ...inp, ground: s }
  }
  const k2 = key as 'text' | 'accent' | 'border'
  const min = { text: TH.text, accent: TH.accent, border: TH.rule }[k2]
  const bgs = { text: [inp.ground, inp.surface], accent: [inp.surface], border: [inp.surface] }[k2]
  const cur = inp[k2] ?? inp.surface
  const n = reach(cur, bgs, min)
  if (bgs.every((g) => apcaLc(n, g) >= min)) return { ...inp, [k2]: n }
  // The colour alone cannot pass (a mid-tone background): correct the background it sits on instead, then bring the colour in.
  const failsOnGround = bgs.includes(inp.ground) && apcaLc(n, inp.ground) < min
  const moved = fixCustom({ ...inp, [k2]: n }, failsOnGround ? 'ground' : 'surface')
  const t2 = key === 'text' ? deriveCustom(moved) : null
  return key === 'text' && t2 && checkTokens(t2).some((p) => !p.ok && PAIR_FIX_KEY[p.id] === 'text') ? fixCustom(moved, 'text') : moved
}

/** What « Corriger » moves for a failing pair of this player's theme: the menu's own text when it was picked by hand. */
export function fixKeyFor(id: CheckId, inp: CustomInput): CustomKey {
  return id === 'sidebar' && inp.sidebarText ? 'sidebarText' : PAIR_FIX_KEY[id]
}

/** Which of the player's colours a failing pair is about (what « Corriger » moves). */
export const PAIR_FIX_KEY: Record<CheckId, CustomKey> = {
  title: 'text', text: 'text', cardText: 'text', low: 'text', sidebar: 'sidebar', active: 'accent', accent: 'accent', button: 'accent',
  fatale: 'surface', grave: 'surface', win: 'surface', blue: 'surface', border: 'border',
}

// ── Share codes ────────────────────────────────────────────────────────────────────────────────────
const ORDER: CustomKey[] = ['sidebar', 'ground', 'text', 'surface', 'accent', 'border']
/** `ASC1-` + the 5 or 6 colours as base64url (15 or 18 bytes). */
export function encodeShare(inp: CustomInput): string {
  const bytes = ORDER.filter((k) => inp[k]).flatMap((k) => rgb(inp[k]!))
  return 'ASC1-' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
/** The colours of a share code, or null when it is not one (never throws). */
export function decodeShare(code: string): CustomInput | null {
  const c = code.trim()
  if (!/^ASC1-[A-Za-z0-9_-]{20,24}$/.test(c)) return null
  try {
    let s = c.slice(5).replace(/-/g, '+').replace(/_/g, '/')
    while (s.length % 4) s += '='
    const by = [...atob(s)].map((ch) => ch.charCodeAt(0))
    if (by.length !== 15 && by.length !== 18) return null
    const o: Partial<Record<CustomKey, string>> = {}
    ORDER.forEach((k, i) => { if (by.length >= i * 3 + 3) o[k] = hex(by.slice(i * 3, i * 3 + 3)) })
    return o as CustomInput
  } catch {
    return null
  }
}

// ── CSS ────────────────────────────────────────────────────────────────────────────────────────────
/** The custom properties of a token set (src/index.css names). `--ground` is the ONE app ground: the background setting sits over it. */
export function tokensToCss(t: ThemeTokens): Record<string, string> {
  const series = goldFollowsAccent(seriesColors({ ground: t.ground, surface: t.surface, raised: t.raised }), t.accent)
  return {
    ...Object.fromEntries(Object.entries(series).map(([k, v]) => [`--series-${k}`, v])),
    '--ground': t.ground, '--surface': t.surface, '--raised': t.raised,
    '--sidebar-bg': t.sidebar, '--sidebar-hover': t.sidebarHover, '--sidebar-active': t.sidebarActive, '--sidebar-active-text': t.sidebarActiveText,
    '--sidebar-text': t.sidebarText, '--sidebar-text-hi': t.sidebarTextHi, '--sidebar-text-low': t.sidebarTextLow,
    '--sidebar-link': t.sidebarLink ?? t.link, '--sidebar-win': t.sidebarWin ?? t.win,
    '--rule': t.rule, '--rule-strong': t.ruleStrong, '--field': t.field,
    '--text-low': t.textLow, '--text': t.text, '--text-hi': t.textHi,
    '--accent': t.accent, '--accent-fill': t.accentFill, '--on-accent': t.onAccent, '--link': t.link,
    '--fatale': t.fatale, '--grave': t.grave, '--win': t.win, '--blue': t.blue, '--behind': t.behind,
    '--status-starter': t.statusStarter, '--status-sub': t.statusSub, '--status-trial': t.statusTrial,
    '--wr-high': t.win, '--wr-mid': t.behind, '--wr-low': t.grave, '--wr-bad': t.fatale,
  }
}

/**
 * Audit 10/12 (Latte « restes or / olive »): `--series-gold` also dresses the chrome (tab underlines, progress bars,
 * active chips). On a palette whose accent is not gold (Latte's violet…), that gold reads as an olive leftover. There the
 * gold slot takes the accent and the series nearest to the accent's hue takes the old gold, so the six data series stay
 * six distinct colours.
 */
export function goldFollowsAccent(series: Record<SeriesId, string>, accent: string): Record<SeriesId, string> {
  const [, C, H] = oklch(accent)
  const gap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) }
  if (C < 0.05 || gap(H, SERIES_HUES.gold) <= 40) return series
  const near = (Object.keys(SERIES_HUES) as SeriesId[]).filter((k) => k !== 'gold')
    .sort((a, b) => gap(H, SERIES_HUES[a]) - gap(H, SERIES_HUES[b]))[0]
  return { ...series, gold: accent, [near]: series.gold }
}

// ── Migration of what was stored before Lot 17 ─────────────────────────────────────────────────────
/** The v3 theme ids, each to the closest new palette. */
export const OLD_THEME_TO_PALETTE: Record<string, PaletteId> = {
  or: 'cendre-or', noir: 'kanagawa', graphite: 'mocha', abysse: 'arene', marine: 'solar-dark', acier: 'nord', givre: 'ayu-light',
  cuir: 'gruvbox', cafe: 'cendre-or', bronze: 'gruvbox', cramoisi: 'dracula', bordeaux: 'rosepine', foret: 'everforest', craie: 'solar-light',
}
