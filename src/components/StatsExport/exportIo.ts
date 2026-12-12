/**
 * Export des stats: the browser side, shared by the app and the web (DECISIONS 12/12, « coût serveur nul »).
 *  - rasterize: SVG string → PNG blob on a canvas at the card's exact size (a data: URL: allowed by both CSPs, and the
 *    canvas stays clean because the SVG embeds everything);
 *  - the assets the SVG embeds: the fonts and icons are inlined by Vite in a chunk loaded only when someone exports, the
 *    champion squares read once from Data Dragon (connect-src allows it in the app and on the web);
 *  - saving: the desktop's save dialog (statsexport:*), else a download / the browser's print page;
 *  - copying: the image or a text to the clipboard.
 */
import { championArtUrl } from '@/lib/lftCore'
import { getDdragonVersion } from '@/lib/ddragon'
import type { CardAssets } from '@/lib/statsExport/card'
import type { ExportLang } from '@/lib/statsExport/types'

export type SaveResult = 'ok' | 'canceled' | 'failed'

let baseAssets: Promise<Omit<CardAssets, 'champions'>> | null = null

/** Fonts, the Ascend mark and the role icons, as data: URLs (one lazy chunk, ~120 KB, loaded on the first export). */
export function loadBaseAssets(): Promise<Omit<CardAssets, 'champions'>> {
  baseAssets ??= import('./exportAssets').then((m) => m.EXPORT_ASSETS).catch(() => ({}))
  return baseAssets
}

const champCache = new Map<string, Promise<string | null>>()
const blobToDataUrl = (b: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(b) })

/** Champion squares as data: URLs; a key that fails is simply left out (the card draws an empty square). */
export async function loadChampions(keys: readonly string[]): Promise<Record<string, string>> {
  const version = await getDdragonVersion().catch(() => null)
  if (!version) return {}
  const out: Record<string, string> = {}
  await Promise.all(keys.filter((k) => /^[A-Za-z0-9]+$/.test(k)).map(async (k) => {
    if (!champCache.has(k)) champCache.set(k, fetch(championArtUrl('icon', k, version)).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? blobToDataUrl(b) : null)).catch(() => null))
    const v = await champCache.get(k)
    if (v) out[k] = v
  }))
  return out
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** Draws the SVG on a canvas of its own size and returns the PNG. `transparent` keeps the alpha (lone charts). */
export async function rasterize(svg: string, width: number, height: number): Promise<Blob> {
  const image = new Image()
  image.decoding = 'async'
  await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('svg_load')); image.src = svgDataUrl(svg) })
  // The embedded fonts settle a frame after the load on some builds: one more frame before drawing.
  await new Promise((r) => requestAnimationFrame(() => r(null)))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no_canvas')
  ctx.drawImage(image, 0, 0, width, height)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode_failed'))), 'image/png'))
}

const blobToBase64 = async (b: Blob) => (await blobToDataUrl(b)).replace(/^data:[^,]*,/, '')

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const MIME = { csv: 'text/csv', json: 'application/json', svg: 'image/svg+xml', png: 'image/png' } as const

/** Saves a file: the desktop's dialog when there is one, a download otherwise. */
export async function saveFile(ext: keyof typeof MIME, base: string, content: string | Blob): Promise<SaveResult> {
  try {
    if (window.api?.statsExportSave) {
      const payload = typeof content === 'string' ? content : await blobToBase64(content)
      const r = await window.api.statsExportSave?.(ext, base, payload)
      return r === 'ok' ? 'ok' : r === 'canceled' ? 'canceled' : 'failed'
    }
    download(`${base}.${ext}`, typeof content === 'string' ? new Blob([content], { type: `${MIME[ext]};charset=utf-8` }) : content)
    return 'ok'
  } catch {
    return 'failed'
  }
}

/** The PDF: printed by the desktop in a hidden window; on the web, the browser's print page of a script-less window. */
export async function savePdf(base: string, html: string, lang: ExportLang): Promise<SaveResult> {
  try {
    if (window.api?.statsExportSavePdf) {
      const r = await window.api.statsExportSavePdf?.(base, html, lang)
      return r === 'ok' ? 'ok' : 'canceled'
    }
    const w = window.open('', '_blank')
    if (!w) return 'failed'
    // The browser prints its own footer here; the page carries the notice at its end.
    w.document.open(); w.document.write(html); w.document.close()
    w.focus()
    setTimeout(() => { try { w.print() } catch { /* the person prints by hand */ } }, 400)
    return 'ok'
  } catch {
    return 'failed'
  }
}

export async function copyImage(blob: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
