/**
 * Themes v3 (DECISIONS 30/11, DIRECTION.md « Thèmes v3 »): ONE derivation from (background, primary, secondary) to every
 * token. The predefined themes are inputs of this same function, the custom theme is any input. Port of the reference
 * code docs/design/refonte-ui/themes-v3/{color,derive}.mjs; keep both in step (tests/unit/themeV3.test.ts compares the
 * results with themes-v3.json). OKLCH for the steps, APCA 0.0.98G-4g for the contrast, never blocking: adjustments and
 * warnings are returned for the interface to show.
 */

// ── Colour maths ─────────────────────────────────────────────────────────────────────────────────

const srgbToLinear = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
const linearToSrgb = (c: number) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255) }
const hexToRgb = (h: string): number[] => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
const rgbToHex = (r: number[]) => '#' + r.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()

export function hexToOklch(h: string): [number, number, number] {
  const [r, g, b] = hexToRgb(h).map(srgbToLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  let H = (Math.atan2(B, A) * 180) / Math.PI
  if (H < 0) H += 360
  return [L, Math.hypot(A, B), H]
}

function lms(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180)
  return [(L + 0.3963377774 * a + 0.2158037573 * b) ** 3, (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, (L - 0.0894841775 * a - 1.291485548 * b) ** 3]
}
function linearRgb(L: number, C: number, H: number): number[] {
  const [l, m, s] = lms(L, C, H)
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
const oklchToHex = (L: number, C: number, H: number) => rgbToHex(linearRgb(L, C, H).map(linearToSrgb))
const inGamut = (L: number, C: number, H: number) => linearRgb(L, C, H).every((x) => x >= -0.001 && x <= 1.001)

function sY(h: string) { const [r, g, b] = hexToRgb(h).map((c) => Math.pow(c / 255, 2.4)); return 0.2126729 * r + 0.7151522 * g + 0.072175 * b }
/** APCA 0.0.98G-4g lightness contrast of text `fg` on `bg` (signed: positive = dark text on light). */
export function apca(fg: string, bg: string): number {
  let t = sY(fg), b = sY(bg)
  const bt = 0.022, bc = 1.414
  t = t > bt ? t : t + Math.pow(bt - t, bc)
  b = b > bt ? b : b + Math.pow(bt - b, bc)
  if (Math.abs(b - t) < 0.0005) return 0
  let out: number
  if (b > t) { const s = (Math.pow(b, 0.56) - Math.pow(t, 0.57)) * 1.14; out = s < 0.1 ? 0 : s - 0.027 }
  else { const s = (Math.pow(b, 0.65) - Math.pow(t, 0.62)) * 1.14; out = s > -0.1 ? 0 : s + 0.027 }
  return out * 100
}
function dE(h1: string, h2: string): number {
  const [L1, C1, H1] = hexToOklch(h1), [L2, C2, H2] = hexToOklch(h2)
  const a1 = C1 * Math.cos((H1 * Math.PI) / 180), b1 = C1 * Math.sin((H1 * Math.PI) / 180)
  const a2 = C2 * Math.cos((H2 * Math.PI) / 180), b2 = C2 * Math.sin((H2 * Math.PI) / 180)
  return Math.hypot(L1 - L2, a1 - a2, b1 - b2)
}

// ── Derivation ───────────────────────────────────────────────────────────────────────────────────

export const THRESH = { textHi: 90, textHiRaised: 80, text: 75, textLow: 60, accent: 60, data: 60, field: 30, ruleStrong: 15, rule: 7, onAccent: 75 } as const
/** Data hues are fixed in every theme (severity, result, side). */
export const DATA_HUES = { fatale: 28, grave: 62, win: 150, blue: 245, behind: 45 } as const
const DATA_L_DARK = { fatale: 0.79, grave: 0.835, win: 0.8, blue: 0.775, behind: 0.74 } as const
const DATA_CHROMA = { fatale: 0.14, grave: 0.12, win: 0.14, blue: 0.095, behind: 0.07 } as const

export interface ThemeInput { bg: string; primary: string; secondary: string }
export interface ThemeTokens {
  ground: string; surface: string; raised: string
  sidebar: string; sidebarHover: string; sidebarActive: string; sidebarActiveText: string
  rule: string; ruleStrong: string; field: string
  textLow: string; text: string; textHi: string
  accent: string; onAccent: string; secondary: string
  fatale: string; grave: string; win: string; blue: string; behind: string
}
export interface DerivedTheme { tokens: ThemeTokens; polarity: 'sombre' | 'clair'; warnings: string[]; adjusted: string[] }

const lc = (fg: string, bg: string) => Math.abs(apca(fg, bg))
const clip = (L: number, C: number, H: number) => { L = Math.min(1, Math.max(0, L)); while (C > 0 && !inGamut(L, C, H)) C -= 0.002; return oklchToHex(L, Math.max(0, C), H) }
const minLc = (hex: string, bgs: string[]) => Math.min(...bgs.map((b) => lc(hex, b)))

/** Walk L from `from` toward the text pole until `hex` reaches `need` on every background. */
function findL(from: number, C: number, H: number, dir: number, bgs: string[], need: number, step = 0.0025): { hex: string; ok: boolean } {
  for (let L = from; dir > 0 ? L <= 1.0001 : L >= -0.0001; L += dir * step) { const h = clip(L, C, H); if (minLc(h, bgs) >= need) return { hex: h, ok: true } }
  return { hex: clip(dir > 0 ? 1 : 0, 0, H), ok: false }
}
function mixLab(a: string, b: string, t: number): string {
  const A = hexToOklch(a), B = hexToOklch(b)
  const la = [A[0], A[1] * Math.cos((A[2] * Math.PI) / 180), A[1] * Math.sin((A[2] * Math.PI) / 180)]
  const lb = [B[0], B[1] * Math.cos((B[2] * Math.PI) / 180), B[1] * Math.sin((B[2] * Math.PI) / 180)]
  const m = la.map((v, i) => v + (lb[i] - v) * t)
  const C = Math.hypot(m[1], m[2])
  let H = (Math.atan2(m[2], m[1]) * 180) / Math.PI
  if (H < 0) H += 360
  return clip(m[0], C, H)
}
const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }

export function derive({ bg, primary, secondary }: ThemeInput): DerivedTheme {
  const warnings: string[] = []
  const adjusted: string[] = []
  const [L00, C0, H00] = hexToOklch(bg)
  let L0 = L00
  const H0 = C0 < 0.004 ? 0 : H00
  // 1. Polarity: the text pole that contrasts more with the background.
  const dark = lc('#FFFFFF', bg) >= lc('#000000', bg)
  const d = dark ? 1 : -1
  // 2. Mid-tone guard: push the background away from the middle until the pole reaches Lc 96.
  let ground = bg
  while (lc(dark ? '#FFFFFF' : '#000000', ground) < 96 && (dark ? L0 > 0 : L0 < 1)) { L0 -= d * 0.01; ground = clip(L0, C0, H0) }
  if (ground !== bg) adjusted.push(`bg:${dark ? 'darkened' : 'lightened'}:${bg}:${ground}`)
  const Cs = Math.min(C0, 0.09)
  // 3. Surfaces.
  const surf = (dl: number, dc = 1, floor = 0) => clip(Math.max(L0 + d * dl, floor), Cs * dc, H0)
  const lightUp = L0 <= 0.955
  const surface = dark ? surf(0.04, 1.25, 0.18) : lightUp ? clip(Math.min(1, L0 + 0.035), Cs * 0.6, H0) : clip(L0 - 0.025, Cs * 0.8 + 0.004, H0)
  const raised = dark ? surf(0.085, 1.4, 0.23) : lightUp ? clip(Math.min(1, L0 + 0.06), Cs * 0.4, H0) : clip(L0 - 0.05, Cs * 0.9 + 0.006, H0)
  // 4. Sidebar.
  const sbC = C0 < 0.004 ? 0 : Math.min(0.07, Cs * 1.3 + 0.006)
  const sidebar = clip(dark ? Math.max(L0 + 0.028, 0.12) : L0 + 0.02, sbC, H0)
  const sidebarHover = clip(hexToOklch(sidebar)[0] + d * (dark ? 0.045 : 0.03), sbC, H0)
  const bgs = [ground, surface, raised, sidebar, sidebarHover]
  // 5. Text levels and lines.
  const tC = C0 < 0.004 ? 0 : Math.min(0.02, Cs * 0.5 + 0.004)
  const hiA = findL(L0, tC * 0.6, H0, d, [ground, surface, sidebar], THRESH.textHi)
  const hiB = findL(L0, tC * 0.6, H0, d, [raised, sidebarHover], THRESH.textHiRaised)
  const hiBase = (hexToOklch(hiA.hex)[0] - hexToOklch(hiB.hex)[0]) * d >= 0 ? hiA.hex : hiB.hex
  const textHi = { ok: hiA.ok && hiB.ok, hex: clip(hexToOklch(hiBase)[0] + d * 0.03, tC * 0.6, H0) }
  const text = findL(L0, tC, H0, d, bgs, THRESH.text)
  const textLow = findL(L0, tC * 1.2, H0, d, bgs, THRESH.textLow)
  const field = findL(L0, tC * 1.5, H0, d, [ground, surface, raised], THRESH.field)
  const ruleStrong = findL(L0, tC * 1.6, H0, d, [ground, surface, raised], THRESH.ruleStrong)
  const rule = findL(L0, tC * 1.6, H0, d, [surface, raised], THRESH.rule)
  if (!textHi.ok) warnings.push('text:low')
  // 6. Primary and secondary.
  const tune = (hex: string, name: string) => {
    const [L, C, H] = hexToOklch(hex)
    const r = minLc(hex, [ground, surface, raised, sidebar]) >= THRESH.accent ? { hex } : findL(L, C, H, d, [ground, surface, raised, sidebar], THRESH.accent)
    if (r.hex !== hex) adjusted.push(`${name}:${hex}:${r.hex}`)
    return r.hex
  }
  const accent = tune(primary, 'primary')
  const second = tune(secondary, 'secondary')
  // 7. Text on a filled accent.
  const inks = [clip(0.16, Math.min(0.03, Cs), H0), '#FFFFFF', '#000000']
  const onOf = (c: string) => inks.reduce((best, k) => (lc(k, c) > lc(best, c) ? k : best), inks[0])
  let accentF = accent
  { const [, C, H] = hexToOklch(accentF); let [L] = hexToOklch(accentF); while (lc(onOf(accentF), accentF) < THRESH.onAccent && L > 0 && L < 1) { L += d * 0.005; accentF = clip(L, C, H) } }
  if (accentF !== accent) adjusted.push(`primary:${accent}:${accentF}`)
  const onAccent = onOf(accentF)
  if (lc(onAccent, accentF) < THRESH.onAccent) warnings.push(`onAccent:${lc(onAccent, accentF).toFixed(0)}`)
  // 8. Sidebar active item.
  const sidebarActive = mixLab(sidebar, accentF, dark ? 0.16 : 0.12)
  const sidebarActiveText = lc(accentF, sidebarActive) >= THRESH.accent ? accentF : textHi.hex
  // 9. Data colours.
  const data = {} as Record<keyof typeof DATA_HUES, string>
  for (const k of Object.keys(DATA_HUES) as Array<keyof typeof DATA_HUES>) {
    const start = dark ? DATA_L_DARK[k] : 0.62
    data[k] = findL(start, DATA_CHROMA[k], DATA_HUES[k], d, [ground, surface, raised], THRESH.data).hex
  }
  // 10. Warnings: primary / secondary close to a severity or result colour; background on such a hue.
  for (const [nm, c, strict] of [['primary', accentF, true], ['secondary', second, false]] as const) {
    const [, Cc, Hc] = hexToOklch(c)
    for (const k of ['fatale', 'grave', 'win'] as const) {
      const [, , Hk] = hexToOklch(data[k])
      if ((Cc > 0.05 && hueGap(Hc, Hk) < 22) || dE(c, data[k]) < (strict ? 0.09 : 0.06)) warnings.push(`near:${nm}:${k}`)
    }
  }
  if (C0 > 0.06) for (const k of ['fatale', 'grave', 'win'] as const) if (hueGap(H0, DATA_HUES[k]) < 25) warnings.push(`bgHue:${k}`)
  const tokens: ThemeTokens = {
    ground, surface, raised, sidebar, sidebarHover, sidebarActive, sidebarActiveText,
    rule: rule.hex, ruleStrong: ruleStrong.hex, field: field.hex,
    textLow: textLow.hex, text: text.hex, textHi: textHi.hex,
    accent: accentF, onAccent, secondary: second, ...data,
  }
  return { tokens, polarity: dark ? 'sombre' : 'clair', warnings, adjusted }
}

// ── Predefined themes: inputs of derive() ───────────────────────────────────────────────────────

export const PRESET_THEMES = {
  or: { bg: '#110C07', primary: '#F3DE8C', secondary: '#CDC3AF' },
  noir: { bg: '#000000', primary: '#F2F2F2', secondary: '#9A9A9A' },
  graphite: { bg: '#252628', primary: '#C6B1F0', secondary: '#A7AEBB' },
  abysse: { bg: '#02081B', primary: '#85E2ED', secondary: '#8CA4D8' },
  marine: { bg: '#122239', primary: '#E5D99C', secondary: '#84B3CA' },
  acier: { bg: '#243037', primary: '#B6F2F1', secondary: '#9FB5C2' },
  givre: { bg: '#ECF5FA', primary: '#1E4B8D', secondary: '#177F8E' },
  cuir: { bg: '#321F14', primary: '#E9DEBD', secondary: '#8DB1C6' },
  cafe: { bg: '#130803', primary: '#F0E7D6', secondary: '#8FB3AE' },
  bronze: { bg: '#281D0F', primary: '#E9D6A7', secondary: '#84BEB9' },
  cramoisi: { bg: '#210104', primary: '#ECDEAA', secondary: '#DBA4C8' },
  bordeaux: { bg: '#37151E', primary: '#F2E3C3', secondary: '#C8A4C3' },
  foret: { bg: '#05100B', primary: '#EDD8AE', secondary: '#8DB9AC' },
  craie: { bg: '#F4EFE7', primary: '#2D457D', secondary: '#716146' },
} as const satisfies Record<string, ThemeInput>
export type PresetThemeId = keyof typeof PRESET_THEMES

// ── Categorical series (B-2, final review 30/11) ─────────────────────────────────────────────────────────────
/**
 * Colours for categories that are not severity, result or side: chart series (team stats columns, donut slices) and
 * calendar kinds (Planning). Fixed hues like the data colours, each found at the lightness that reads at APCA Lc 60
 * on ground, surface and raised, so they stay legible on light themes (Craie, Givre, a white or red custom) too.
 * Derived from the token set rather than stored in it: the presets' reference tokens (themes-v3.json) don't change.
 */
export const SERIES_HUES = { gold: 88, teal: 185, violet: 300, rose: 355, cyan: 220, orange: 55 } as const
const SERIES_CHROMA = { gold: 0.12, teal: 0.09, violet: 0.11, rose: 0.12, cyan: 0.09, orange: 0.13 } as const
export type SeriesId = keyof typeof SERIES_HUES

export function seriesColors(t: Pick<ThemeTokens, 'ground' | 'surface' | 'raised'>): Record<SeriesId, string> {
  const dark = lc('#FFFFFF', t.ground) >= lc('#000000', t.ground)
  const out = {} as Record<SeriesId, string>
  for (const k of Object.keys(SERIES_HUES) as SeriesId[]) {
    out[k] = findL(dark ? 0.78 : 0.62, SERIES_CHROMA[k], SERIES_HUES[k], dark ? 1 : -1, [t.ground, t.surface, t.raised], THRESH.data).hex
  }
  return out
}

/** The CSS custom properties of a token set (src/index.css names). */
export function tokensToCss(t: ThemeTokens): Record<string, string> {
  const series = seriesColors(t)
  return {
    ...Object.fromEntries(Object.entries(series).map(([k, v]) => [`--series-${k}`, v])),
    '--ground': t.ground, '--surface': t.surface, '--raised': t.raised,
    '--sidebar-bg': t.sidebar, '--sidebar-hover': t.sidebarHover, '--sidebar-active': t.sidebarActive, '--sidebar-active-text': t.sidebarActiveText,
    '--rule': t.rule, '--rule-strong': t.ruleStrong, '--field': t.field,
    '--text-low': t.textLow, '--text': t.text, '--text-hi': t.textHi,
    '--accent': t.accent, '--on-accent': t.onAccent, '--link': t.secondary,
    '--fatale': t.fatale, '--grave': t.grave, '--win': t.win, '--blue': t.blue, '--behind': t.behind,
    // The win-rate scale follows the data colours, so it stays readable on a light background too.
    '--wr-high': t.win, '--wr-mid': t.behind, '--wr-low': t.grave, '--wr-bad': t.fatale,
  }
}
