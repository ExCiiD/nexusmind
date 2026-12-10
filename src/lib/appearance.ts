/**
 * App background (Settings → Appearance), next to the color theme in
 * `theme.ts`. Pure client-side preference — no backend, no sync — applied
 * through CSS custom properties on `<html>` that `.ascend-texture-bg`
 * (src/index.css, put on the layout root) reads. Changing a value re-paints
 * the whole app immediately, which is what gives the settings screen its
 * live preview.
 */
import { BACKGROUNDS, backgroundById, isLightTheme } from './backgroundCatalog'
// theme.ts imports this module too: the cycle is safe, both only call each other's function declarations at run time.
import { refreshCustomForBackground } from './theme'

/** The shared catalog (backgroundCatalog.ts, 06/12) by id. `dim` is the darkness that keeps text readable on that
 *  image — applied when the user picks it (they can still move the slider afterwards). */
export const BACKGROUND_IMAGES: Record<string, { full: string; thumb: string; dim: number }> = Object.fromEntries(
  BACKGROUNDS.map((b) => [b.id, { full: b.full, thumb: b.thumb, dim: b.dim }]),
)
export type BackgroundImageId = string
export const BACKGROUND_IMAGE_IDS: BackgroundImageId[] = BACKGROUNDS.map((b) => b.id)

/** The user's own picture (Settings → Appearance → "Mon image"). Stored only
 *  in this device's IndexedDB (src/lib/localImageStore.ts) — never synced or
 *  uploaded. Its object URL is resolved at boot by `loadCustomBackground()`. */
export const CUSTOM_IMAGE_ID = 'custom'
let customImageUrl: string | null = null
export function setCustomImageUrl(url: string | null): void { customImageUrl = url }
export function getCustomImageUrl(): string | null { return customImageUrl }

export type BackgroundMode = 'image' | 'color'
export type Density = 'comfortable' | 'compact'

export interface AppearancePrefs {
  mode: BackgroundMode
  imageId: BackgroundImageId | typeof CUSTOM_IMAGE_ID
  /** Color filter laid over the image (colorize blend), `#rrggbb`. */
  tintColor: string
  /** 0 = no filter, 100 = fully recolored. */
  tintStrength: number
  /** 0 = image at full brightness, 100 = black. Keeps text readable. */
  dim: number
  /** px of blur on the image. */
  blur: number
  /** Used when `mode === 'color'`, `#rrggbb`. */
  solidColor: string
  /** Panel/card fill over the background, 40 (see-through) – 100 (solid). */
  panelOpacity: number
  /** Refonte v2: the background image is OFF by default (legibility); the settings below only apply when it is on. */
  imageOn: boolean
  /** Table rows: 36 px, or 32 px in compact. */
  density: Density
  /** Cuts every animation but short fades (also follows the OS setting). */
  reducedMotion: boolean
  /** Severity glyphs on the gold curve. */
  curveGlyphs: boolean
}

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  mode: 'image',
  imageId: 'swirl',
  tintColor: '#D4A24C',
  tintStrength: 0,
  dim: 90,
  blur: 0,
  solidColor: '#0D0A06',
  panelOpacity: 90,
  imageOn: false,
  density: 'comfortable',
  reducedMotion: false,
  curveGlyphs: true,
}

const STORAGE_KEY = 'ascend_appearance'
const HEX = /^#[0-9a-f]{6}$/i
const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** Fills gaps / rejects garbage so a corrupted localStorage entry can never
 *  break the layout. */
export function sanitizeAppearance(raw: unknown): AppearancePrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AppearancePrefs>
  const d = DEFAULT_APPEARANCE
  return {
    mode: r.mode === 'color' ? 'color' : 'image',
    imageId: r.imageId === CUSTOM_IMAGE_ID || (typeof r.imageId === 'string' && Object.hasOwn(BACKGROUND_IMAGES, r.imageId)) ? r.imageId : d.imageId,
    tintColor: typeof r.tintColor === 'string' && HEX.test(r.tintColor) ? r.tintColor : d.tintColor,
    tintStrength: clamp(r.tintStrength, 0, 100, d.tintStrength),
    dim: clamp(r.dim, 0, 95, d.dim),
    blur: clamp(r.blur, 0, 16, d.blur),
    solidColor: typeof r.solidColor === 'string' && HEX.test(r.solidColor) ? r.solidColor : d.solidColor,
    panelOpacity: clamp(r.panelOpacity, 40, 100, d.panelOpacity),
    // Someone who saved preferences before v2 keeps the image they chose; a new install starts without.
    imageOn: typeof r.imageOn === 'boolean' ? r.imageOn : Object.keys(r).length > 0,
    density: r.density === 'compact' ? 'compact' : 'comfortable',
    reducedMotion: r.reducedMotion === true,
    curveGlyphs: r.curveGlyphs !== false,
  }
}

export function getStoredAppearance(): AppearancePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return sanitizeAppearance(raw ? JSON.parse(raw) : null)
  } catch {
    return DEFAULT_APPEARANCE
  }
}

/** How much of the plain background colour shows over the theme's ground, in %. */
export const SOLID_VEIL = 35

/** CSS custom properties for a given preference set — also used inline by
 *  the small preview tile in Settings so it matches the real thing. */
export function appearanceVars(p: AppearancePrefs): Record<string, string> {
  const src = p.imageId === CUSTOM_IMAGE_ID ? customImageUrl : BACKGROUND_IMAGES[p.imageId].full
  // Custom image not loaded (yet / deleted elsewhere): fall back to the default.
  const image = p.mode !== 'image' || !p.imageOn ? 'none' : `url("${src ?? BACKGROUND_IMAGES.swirl.full}")`
  // 06/12: a bright picture, or any picture under a light theme, is faded towards the theme's ground (a veil of `dim` %)
  // instead of darkened: darkening a bright picture under a light theme's dark text would make both unreadable.
  const fade = image !== 'none' && (isLightTheme() || backgroundById(p.imageId)?.light === true)
  return {
    // ONE ground (Lot 17): the theme's. A plain colour is laid over it as a veil, it never replaces --ground (the sidebar and the
    // surfaces derive from the ground, so replacing it left a black app beside a pink sidebar).
    '--app-bg-color': p.mode === 'color' && p.imageOn ? `color-mix(in srgb, var(--ground) ${100 - SOLID_VEIL}%, ${p.solidColor})` : 'var(--ground)',
    '--app-bg-image': image,
    '--app-bg-brightness': fade ? '1' : String(Number((1 - p.dim / 100).toFixed(2))),
    '--app-bg-veil': fade ? `color-mix(in srgb, var(--ground) ${p.dim}%, transparent)` : 'transparent',
    '--app-bg-blur': `${p.blur}px`,
    '--app-bg-tint': p.tintColor,
    '--app-bg-tint-opacity': p.mode === 'image' && p.imageOn ? String(p.tintStrength / 100) : '0',
    '--app-panel-opacity': `${p.panelOpacity}%`,
  }
}

export function applyAppearance(p: AppearancePrefs, persist = true): void {
  const style = document.documentElement.style
  for (const [k, v] of Object.entries(appearanceVars(p))) style.setProperty(k, v)
  const root = document.documentElement
  root.setAttribute('data-density', p.density)
  if (p.reducedMotion) root.setAttribute('data-motion', 'reduced'); else root.removeAttribute('data-motion')
  root.setAttribute('data-curve-glyphs', p.curveGlyphs ? 'on' : 'off')
  style.setProperty('--row-h', p.density === 'compact' ? '32px' : '36px')
  if (persist) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)) } catch { /* per-viewer convenience only */ }
  }
  // 03/12: a custom theme's Auto text follows the background (theme.ts). 07/12: a static import (the dynamic one put
  // theme.ts in no separate chunk and warned in the web build); still deferred a tick, as before.
  void Promise.resolve().then(refreshCustomForBackground).catch(() => undefined)
}

/** Boot helper: resolves the user's own image from local storage, then
 *  (re)applies the stored preferences so it shows once ready. */
export async function loadCustomBackground(): Promise<void> {
  const { getLocalImage } = await import('./localImageStore')
  const blob = await getLocalImage(CUSTOM_IMAGE_ID).catch(() => null)
  if (customImageUrl) URL.revokeObjectURL(customImageUrl)
  setCustomImageUrl(blob ? URL.createObjectURL(blob) : null)
  applyAppearance(getStoredAppearance(), false)
}
