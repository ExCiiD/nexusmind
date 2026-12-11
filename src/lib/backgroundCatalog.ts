/**
 * DECISIONS 06/12 « Fonds Midjourney : partout »: ONE catalog of background pictures, used by the app background
 * (Settings › Apparence › Fond), the looking-for-team announcement (« Style ▾ › Fond Ascend ») and the profile
 * background (Profil › Bannière, shared with the group's roster cards through `profile_banner`).
 *
 * Every file is `src/assets/backgrounds/<id>.webp` (1456×816, the Midjourney originals' native size at webp q90 since 10/12 — never enlarged, see
 * scripts/build-backgrounds-10-12.cjs; 1024 px for the four first ones, whose originals are lost) plus `<id>-thumb.webp`.
 * The ids are stable: they are stored on the device and in `group_members.profile_banner` (`^[a-z0-9_-]{1,32}$`).
 * Sources of the 06/12 renders: assets/sources/midjourney-06-12/ (outside git), prompts in
 * docs/notes/PROMPTS_MIDJOURNEY_FONDS_THEMES.md (one per palette of themeV4.ts; « obsidian » is the future Obsidian Slate).
 */
import swirl from '@/assets/ascend-bg-swirl-1.jpg'
import type { PaletteId } from './themeV4'

const files = import.meta.glob('../assets/backgrounds/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const URLS: Record<string, string> = Object.fromEntries(Object.entries(files).map(([p, url]) => [p.split('/').pop()!.replace(/\.webp$/, ''), url]))

export interface BackgroundDef {
  id: string
  full: string
  thumb: string
  /** The palette it was painted for (its background is suggested first there); null: any. */
  palette: PaletteId | null
  /** A bright picture: it is faded towards the theme's ground instead of darkened (appearance.ts). */
  light: boolean
  /** The veil that keeps text readable on it, in % (`AppearancePrefs.dim`), for a dark theme. */
  dim: number
  /** The base name's i18n key (`backgrounds.name.<base>`) and the variant number (1: none shown). */
  base: string
  variant: number
}

/** [id, palette, light, dim]. Dims: measured centre luminance of each render brought to ≈ 0.075 (06/12). */
const DEFS: Array<[string, PaletteId | null, boolean, number]> = [
  ['abysse', null, false, 55], ['ecarlate', null, false, 70], ['braise', null, false, 55], ['fracture', null, false, 65],
  ['obsidian', null, false, 75], ['obsidian-2', null, false, 60],
  ['cendre-or', 'cendre-or', false, 72], ['cendre-or-2', 'cendre-or', false, 62],
  ['arene', 'arene', false, 68], ['arene-2', 'arene', false, 78],
  ['mocha', 'mocha', false, 83],
  ['latte', 'latte', true, 82],
  ['dracula', 'dracula', false, 79],
  ['rosepine', 'rosepine', false, 73], ['rosepine-2', 'rosepine', false, 79],
  ['solar-dark', 'solar-dark', false, 79], ['solar-dark-2', 'solar-dark', false, 55], ['solar-dark-3', 'solar-dark', false, 58], ['solar-dark-4', 'solar-dark', false, 68],
  ['everforest', 'everforest', false, 82],
  ['kanagawa', 'kanagawa', false, 78],
]

const split = (id: string): { base: string; variant: number } => {
  const m = /^(.*)-(\d+)$/.exec(id)
  return m ? { base: m[1], variant: Number(m[2]) } : { base: id, variant: 1 }
}

export const BACKGROUNDS: readonly BackgroundDef[] = [
  { id: 'swirl', full: swirl, thumb: swirl, palette: null, light: false, dim: 90, base: 'swirl', variant: 1 },
  ...DEFS.filter(([id]) => URLS[id]).map(([id, palette, light, dim]) => ({
    id, full: URLS[id], thumb: URLS[`${id}-thumb`] ?? URLS[id], palette, light, dim, ...split(id),
  })),
]

export const backgroundById = (id: string | null | undefined): BackgroundDef | undefined => (id ? BACKGROUNDS.find((b) => b.id === id) : undefined)
export const isBackgroundId = (id: unknown): id is string => typeof id === 'string' && BACKGROUNDS.some((b) => b.id === id)

/** The catalog for a palette: its own backgrounds first (« suggéré »), then every other one in catalog order. */
export function backgroundsFor(palette: string | null | undefined): { suggested: BackgroundDef[]; others: BackgroundDef[] } {
  const suggested = palette ? BACKGROUNDS.filter((b) => b.palette === palette) : []
  return { suggested, others: BACKGROUNDS.filter((b) => !suggested.includes(b)) }
}

/** The veil to apply when the picture is picked: bright pictures under a light theme only need a light fade. */
export function defaultDim(b: BackgroundDef, lightTheme: boolean): number {
  if (lightTheme) return b.light ? 55 : 82
  return b.dim
}

/** The current palette (data-theme on <html>, set by theme.ts), or null outside the app / for a custom theme. */
export function currentPalette(): string | null {
  if (typeof document === 'undefined') return null
  const t = document.documentElement.getAttribute('data-theme')
  return t && t !== 'custom' ? t : null
}

/** Whether the app wears a light theme (theme.ts sets the color scheme from the palette's polarity). */
export function isLightTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.style.colorScheme === 'light'
}
