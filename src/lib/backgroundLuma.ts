/**
 * What really sits behind the content (03/12, the custom theme's Auto text): the theme's ground, a plain colour's veil
 * over it, or the background image under its veil. An image is measured once (its mean relative luminance, a 48 × 48
 * sample on a canvas) and cached per image on this device; until then a dark mid-tone stands in.
 */
import { BACKGROUND_IMAGES, CUSTOM_IMAGE_ID, SOLID_VEIL, getCustomImageUrl, type AppearancePrefs } from './appearance'
import { backgroundById, isLightTheme } from './backgroundCatalog'
import { greyOfLuminance, mixHex } from './themeV4'

const STORE = 'ascend_bg_luma'
/** Before the measure: a typical background art's mean luminance. */
const UNKNOWN_LUMA = 0.18
const mem = new Map<string, number>()

/** The cache key of the image a preference shows, null without an image. */
export function backgroundImageKey(p: AppearancePrefs): string | null {
  if (!p.imageOn || p.mode !== 'image') return null
  if (p.imageId === CUSTOM_IMAGE_ID) { const u = getCustomImageUrl(); return u ? `custom:${u}` : null }
  return p.imageId
}

function readStore(): Record<string, number> {
  try { const r = JSON.parse(localStorage.getItem(STORE) ?? '{}'); return r && typeof r === 'object' ? r as Record<string, number> : {} } catch { return {} }
}

export function cachedLuma(key: string): number | null {
  if (mem.has(key)) return mem.get(key)!
  // A custom image's object URL changes every boot: only the built-in ones are kept across sessions.
  const v = key.startsWith('custom:') ? undefined : readStore()[key]
  return typeof v === 'number' ? v : null
}

/** Measures an image's mean relative luminance (0-1) and caches it; null when it cannot be read. */
export async function measureLuma(p: AppearancePrefs): Promise<number | null> {
  const key = backgroundImageKey(p)
  if (!key) return null
  const known = cachedLuma(key)
  if (known != null) return known
  const src = p.imageId === CUSTOM_IMAGE_ID ? getCustomImageUrl() : BACKGROUND_IMAGES[p.imageId as keyof typeof BACKGROUND_IMAGES]?.full
  if (!src) return null
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  try { await img.decode() } catch { return null }
  const canvas = document.createElement('canvas')
  canvas.width = 48; canvas.height = 48
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, 48, 48)
  let data: Uint8ClampedArray
  try { data = ctx.getImageData(0, 0, 48, 48).data } catch { return null }
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2])
  const luma = sum / (data.length / 4)
  mem.set(key, luma)
  if (!key.startsWith('custom:')) { try { localStorage.setItem(STORE, JSON.stringify({ ...readStore(), [key]: luma })) } catch { /* convenience */ } }
  return luma
}

/**
 * The colour behind the content for these preferences over this ground: the ground; a plain colour's veil
 * (SOLID_VEIL % over the ground); or the image's mean luminance dimmed by its veil (`dim`), as a grey. Null = the ground.
 */
export function pageBackground(p: AppearancePrefs, ground: string): { color: string } | null {
  if (!p.imageOn) return null
  if (p.mode === 'color') return { color: mixHex(ground, p.solidColor, SOLID_VEIL / 100) }
  const key = backgroundImageKey(p)
  if (!key) return null
  const luma = cachedLuma(key) ?? UNKNOWN_LUMA
  // 06/12: a faded picture (bright, or under a light theme) is veiled with the ground, not darkened (appearance.ts).
  if (isLightTheme() || backgroundById(p.imageId)?.light) return { color: mixHex(greyOfLuminance(luma), ground, p.dim / 100) }
  return { color: greyOfLuminance(luma * (1 - p.dim / 100)) }
}
