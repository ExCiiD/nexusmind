import { PRESET_THEMES, derive, tokensToCss, type DerivedTheme, type PresetThemeId } from './themeV3'

/**
 * Color themes (Settings → Appearance). Pure client-side preference — no
 * backend, no sync — applied via a `data-theme` attribute on `<html>` that
 * the CSS custom properties in `src/index.css` key off of. Every other
 * color token in the app (`hextech-*`, plus the shadcn `primary`/`accent`/
 * etc. aliases in tailwind.config.ts) reads those same variables, so
 * switching themes re-colors the whole app without a rebuild.
 *
 * `red`/`green` are deliberately NOT themed (see index.css) — they carry a
 * fixed semantic meaning (loss/danger, win/success) that shouldn't change
 * with the cosmetic theme.
 */

/**
 * Themes v3 (DECISIONS 30/11): 14 predefined themes and a free custom one, all produced by the same derivation
 * (src/lib/themeV3.ts). Or is the default; a stored choice that is not one of these (a region theme, the old `hextech`
 * id) becomes Or, see `normalizeTheme`.
 */
export const COLOR_THEMES = [...(Object.keys(PRESET_THEMES) as PresetThemeId[]), 'custom'] as readonly [...PresetThemeId[], 'custom']
export type ColorTheme = PresetThemeId | 'custom'

const STORAGE_KEY = 'ascend_color_theme'
const CUSTOM_KEY = 'ascend_custom_theme'
const DEFAULT_THEME: ColorTheme = 'or'

/** The three colors a user picks for the "custom" theme: background, primary (buttons, active item) and secondary
 *  (badges, links, focus). Anything, light or saturated included: derive() adjusts and warns, never refuses. */
export interface CustomPalette {
  base: string
  accent: string
  secondary: string
}

export const DEFAULT_CUSTOM_PALETTE: CustomPalette = { base: '#0E0F14', accent: '#FF6B3D', secondary: '#4FB3D9' }

const HEX = /^#[0-9a-f]{6}$/i

/** Everything a theme sets: tokens, polarity, and what the derivation adjusted or warned about. */
export function resolveTheme(theme: ColorTheme, palette: CustomPalette = DEFAULT_CUSTOM_PALETTE): DerivedTheme {
  return derive(theme === 'custom' ? { bg: palette.base, primary: palette.accent, secondary: palette.secondary } : PRESET_THEMES[theme])
}

/** Anything stored before v2 (a region theme, the old `hextech` id) lands on Or. */
export function normalizeTheme(value: string | null): ColorTheme {
  return isColorTheme(value) ? value : DEFAULT_THEME
}

export function isColorTheme(value: string | null): value is ColorTheme {
  return !!value && (COLOR_THEMES as readonly string[]).includes(value)
}

export function getStoredTheme(): ColorTheme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return normalizeTheme(stored)
  } catch {
    return DEFAULT_THEME
  }
}

export function getCustomPalette(): CustomPalette {
  try {
    const r = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? 'null') ?? {}
    const pick = (k: keyof CustomPalette) => (typeof r[k] === 'string' && HEX.test(r[k]) ? r[k] : DEFAULT_CUSTOM_PALETTE[k])
    return { base: pick('base'), accent: pick('accent'), secondary: pick('secondary') }
  } catch {
    return DEFAULT_CUSTOM_PALETTE
  }
}

export function saveCustomPalette(p: CustomPalette): void {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(p)) } catch { /* per-viewer convenience only */ }
}

/** Sets the `data-theme` attribute and persists the choice. Call once at boot with `getStoredTheme()`, and again whenever
 *  the user picks a new theme in Settings. Or is the stylesheet's own (first paint, no flash): its inline tokens are
 *  cleared; every other theme, custom included, writes its derived tokens inline on `<html>` (they win over the stylesheet). */
export function applyTheme(theme: ColorTheme, palette?: CustomPalette): void {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  const derived = resolveTheme(theme, palette ?? getCustomPalette())
  const css = tokensToCss(derived.tokens)
  for (const k of Object.keys(css)) {
    if (theme === 'or') root.style.removeProperty(k)
    else root.style.setProperty(k, css[k])
  }
  // Native controls (scrollbars, date pickers, selects) follow the polarity.
  root.style.colorScheme = derived.polarity === 'clair' ? 'light' : 'dark'
  try { localStorage.setItem(STORAGE_KEY, theme) } catch { /* per-viewer convenience only */ }
}
