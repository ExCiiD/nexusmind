import { OLD_THEME_TO_PALETTE, PALETTES, PALETTE_IDS, DEFAULT_CUSTOM, deriveCustom, isHex, paletteById, tokensToCss, type CustomInput, type PaletteId, type ThemeTokens } from './themeV4'
import { measureLuma, pageBackground } from './backgroundLuma'
import { appearanceVars, getStoredAppearance } from './appearance'
import { derive as deriveV3 } from './themeV3'

/**
 * Color themes (Settings → Appearance). Pure client-side preference, no backend, no sync, applied by writing the theme's
 * tokens inline on `<html>` (they win over the stylesheet) and a `data-theme` attribute. Every other color token in the app
 * (`hextech-*`, the shadcn aliases in tailwind.config.ts) reads those variables, so switching themes re-colors the whole app.
 *
 * Lot 17 (02/12): 14 base palettes where every token is specified, and a custom theme from separate pickers
 * (src/lib/themeV4.ts). `--ground` is the ONE app ground: the background setting (appearance.ts) sits over it, it never replaces it.
 * `red`/`green` are deliberately not themed beyond their data colours: they carry a fixed meaning (loss, win).
 */
export const COLOR_THEMES = [...PALETTE_IDS, 'custom'] as readonly [...PaletteId[], 'custom']
export type ColorTheme = PaletteId | 'custom'
export type { CustomInput, ThemeTokens }

const STORAGE_KEY = 'ascend_color_theme'
/** The custom colours the app wears when the applied theme is `custom` (always a readable version unless « Appliquer quand même »). */
const CUSTOM_KEY = 'ascend_custom_theme_v4'
/** The editor's draft, kept even when it is not applied (a warning is active). */
const DRAFT_KEY = 'ascend_custom_draft_v4'
const LEGACY_CUSTOM_KEY = 'ascend_custom_theme'
/** 07/12 (decision 06/12): the Obsidian & Molten Gold palette. Before it, the default was `cendre-or`. */
const DEFAULT_THEME: ColorTheme = 'obsidian'
/** Set once the player picks a theme in Settings › Apparence (07/12): a stored `cendre-or` without it was the old default, not a choice. */
const CHOSEN_KEY = 'ascend_color_theme_chosen'
const OLD_DEFAULT = 'cendre-or'

/** Everything a theme sets: its tokens and polarity. */
export function resolveTheme(theme: ColorTheme, custom: CustomInput = getCustomInput()): { tokens: ThemeTokens; polarity: 'sombre' | 'clair' } {
  const tokens = theme === 'custom' ? deriveCustom(custom, customPage(custom)) : paletteById(theme)!.tokens
  const l = (h: string) => { const m = h.replace('#', ''); const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  return { tokens, polarity: l(tokens.ground) < 0.4 ? 'sombre' : 'clair' }
}

/** Anything stored before Lot 17 lands on its closest new palette (Or → Cendre et or, Craie → Solarized Light…); garbage on the default. */
export function normalizeTheme(value: string | null): ColorTheme {
  if (isColorTheme(value)) return value
  return (value && OLD_THEME_TO_PALETTE[value]) || DEFAULT_THEME
}

export function isColorTheme(value: string | null): value is ColorTheme {
  return !!value && (COLOR_THEMES as readonly string[]).includes(value)
}

export function getStoredTheme(): ColorTheme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    // The boot used to store whatever it applied: the old default, never picked, moves to the new default.
    if (raw === OLD_DEFAULT && localStorage.getItem(CHOSEN_KEY) !== '1') return DEFAULT_THEME
    return normalizeTheme(raw)
  } catch {
    return DEFAULT_THEME
  }
}

/** What sits behind the content of a custom theme (03/12: its Auto text reads it), from the stored background setting. */
export function customPage(custom: CustomInput): { color: string } | null {
  return pageBackground(getStoredAppearance(), custom.ground)
}

function readInput(key: string): CustomInput | null {
  try {
    const r = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!r || typeof r !== 'object') return null
    const { sidebar, ground, text, surface, accent, border, sidebarText, textAuto } = r as Record<string, unknown>
    if (![sidebar, ground, text, surface, accent].every(isHex)) return null
    return {
      sidebar: sidebar as string, ground: ground as string, text: text as string, surface: surface as string, accent: accent as string,
      ...(isHex(border) ? { border } : {}),
      // 03/12: the menu's own text (absent = Auto) and the content's Auto text.
      ...(isHex(sidebarText) ? { sidebarText } : {}),
      ...(textAuto === true ? { textAuto: true } : {}),
    }
  } catch {
    return null
  }
}

/** A v3 custom theme (background, primary, secondary) becomes the same look in the new pickers. */
function fromLegacyCustom(): CustomInput | null {
  try {
    const r = JSON.parse(localStorage.getItem(LEGACY_CUSTOM_KEY) ?? 'null')
    if (!r || ![r.base, r.accent, r.secondary].every(isHex)) return null
    const t = deriveV3({ bg: r.base, primary: r.accent, secondary: r.secondary }).tokens
    return { sidebar: t.sidebar, ground: t.ground, text: t.text, surface: t.surface, accent: t.accent }
  } catch {
    return null
  }
}

/** The custom colours the app wears. */
export function getCustomInput(): CustomInput {
  return readInput(CUSTOM_KEY) ?? fromLegacyCustom() ?? DEFAULT_CUSTOM
}
/** The editor's draft (what the player is working on), else what the app wears. */
export function getCustomDraft(): CustomInput {
  return readInput(DRAFT_KEY) ?? getCustomInput()
}
export function saveCustomDraft(p: CustomInput): void {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(p)) } catch { /* per-viewer convenience only */ }
}

/** Writes the tokens inline on `<html>` and persists the choice. Call once at boot with `getStoredTheme()`, and again whenever
 *  the player picks a theme in Settings. For `custom`, `input` is what gets applied (and stored as what the app wears). */
export function applyTheme(theme: ColorTheme, input?: CustomInput, remember = true): void {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  if (theme === 'custom' && input) { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(input)) } catch { /* per-viewer convenience only */ } }
  const { tokens, polarity } = resolveTheme(theme, theme === 'custom' ? input ?? getCustomInput() : undefined)
  const css = tokensToCss(tokens)
  for (const k of Object.keys(css)) root.style.setProperty(k, css[k])
  // Native controls (scrollbars, date pickers, selects) follow the polarity.
  root.style.colorScheme = polarity === 'clair' ? 'light' : 'dark'
  // 06/12: the background's veil follows the polarity (a light theme fades the picture instead of darkening it).
  for (const [k, v] of Object.entries(appearanceVars(getStoredAppearance()))) root.style.setProperty(k, v)
  // `remember` is false at boot (src/main.tsx): only a choice in Settings is kept, so the default can change later.
  if (remember) { try { localStorage.setItem(STORAGE_KEY, theme); localStorage.setItem(CHOSEN_KEY, '1') } catch { /* per-viewer convenience only */ } }
}

/**
 * 03/12: the background changed (Settings › Apparence, or the user's image loaded at boot): a custom theme's Auto text
 * follows it. Measures the image first when it is new, then re-applies the custom theme; palettes are left alone.
 */
export async function refreshCustomForBackground(): Promise<void> {
  if (getStoredTheme() !== 'custom') return
  applyTheme('custom', getCustomInput())
  const luma = await measureLuma(getStoredAppearance()).catch(() => null)
  if (luma != null && getStoredTheme() === 'custom') applyTheme('custom', getCustomInput())
}

export { PALETTES }
