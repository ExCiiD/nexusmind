/**
 * Cut-outs from Riot's loading art of the skin, for group splashes (06/12/2026, the user's choice):
 *
 *   npm run cutout:loading -- --from D:\DEV\NexusMind\cutout-audit\todo4.json [--out ..\cutout-fix-loading]
 *
 * The loading art (img/champion/loading/<Champion>_<num>.jpg) is Riot's own portrait of that skin, framed on the
 * champion: cutting it out cannot pick another champion of a group splash (Shen_6 gave Nunu from the splash, Shen
 * from its loading art). Costs: 308 × 560 pixels, and the body stops where Riot's frame stops. The dark vignette
 * of the frame is faded out at the edges the body touches. Processor only, 2 threads, low priority. Every result
 * is still looked at by a person before it is hosted (manifest `"source": "loading"`, `"proof": "reviewed"`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { constants, homedir, setPriority } from 'os'
import { join, resolve } from 'path'
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'
import {
  CUTOUT_MODELS, composeRgba, cutoutConfidence, fuseMasks, guidedFilter, luminance, maskFromLogits, refineMask, toInputTensor,
} from '../src/lib/championCutoutCore'
import { ddImage, skinIndex } from './cutout-verify'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const OUT = resolve(arg('out') ?? join(__dirname, '..', '..', 'cutout-fix-loading'))
const HOME = join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'AscendCutout')

export interface LoadingEntry { key: string; kept: boolean; why: string; source: 'loading'; w?: number; h?: number }

/** Fades the alpha in a band along the left, right and bottom edges: Riot's frame darkens them (vignette). */
export function fadeFrameEdges(alpha: Uint8Array, w: number, h: number, share = 0.05): void {
  const band = Math.max(2, Math.round(w * share))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x, w - 1 - x, h - 1 - y)
      if (d >= band) continue
      const t = d / band
      alpha[y * w + x] = Math.round(alpha[y * w + x] * t * t * (3 - 2 * t))
    }
  }
}

/** The opaque box of an alpha mask (alpha ≥ 16), or null when empty. */
function opaqueBox(alpha: Uint8Array, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] >= 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

async function main(): Promise<void> {
  const from = arg('from')
  const keys = arg('keys')?.split(',').map((s) => s.trim()).filter(Boolean)
    ?? (from ? (JSON.parse(readFileSync(from, 'utf8')) as { keys: string[] }).keys : [])
  if (!keys.length) throw new Error('--keys ou --from requis')
  mkdirSync(OUT, { recursive: true })
  const index = await skinIndex(arg('ddragon') ?? '16.23.1')
  const fixFile = join(OUT, 'fix.json')
  const fix: { entries: Record<string, LoadingEntry> } = existsSync(fixFile) ? JSON.parse(readFileSync(fixFile, 'utf8')) : { entries: {} }

  // Light on the PC (05/12: a full-speed run froze it). Processor only: never the graphics card (DECISIONS 05/12).
  try { setPriority(constants.priority.PRIORITY_LOW) } catch { /* not allowed: keep the default */ }
  const threads = Math.max(1, Number(arg('threads') ?? 2))
  const opts = { graphOptimizationLevel: 'all' as const, intraOpNumThreads: threads, interOpNumThreads: 1, executionMode: 'sequential' as const, executionProviders: ['cpu'] }
  const sessions: ort.InferenceSession[] = []
  for (const m of CUTOUT_MODELS) sessions.push(await ort.InferenceSession.create(join(HOME, 'models', `${m.id}.onnx`), opts))
  console.log(`${keys.length} skins → ${OUT} (CPU seul, ${threads} threads, priorité basse)`)

  for (const [i, key] of keys.entries()) {
    const known = index.get(key)
    const [champ, num] = key.split(/_(?=\d+$)/)
    let entry: LoadingEntry
    const jpg = known && !known.chroma ? await ddImage('loading', champ, Number(num)) : null
    if (!known || known.chroma) entry = { key, kept: false, source: 'loading', why: 'pas un skin avec son propre art' }
    else if (!jpg) entry = { key, kept: false, source: 'loading', why: 'art de chargement introuvable' }
    else {
      const { data, info } = await sharp(jpg).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const { width: w, height: h } = info
      const bgra = new Uint8Array(data.length)
      for (let p = 0; p < data.length; p += 4) { bgra[p] = data[p + 2]; bgra[p + 1] = data[p + 1]; bgra[p + 2] = data[p]; bgra[p + 3] = 255 }
      const rect = { x: 0, y: 0, w, h }
      const masks: Uint8Array[] = []
      for (const [k, m] of CUTOUT_MODELS.entries()) {
        const n = m.inputSize
        const res = await sessions[k].run({ [sessions[k].inputNames[0]]: new ort.Tensor('float32', toInputTensor(bgra, w, h, rect, n, m.mean, m.std), [1, 3, n, n]) })
        masks.push(Uint8Array.from(maskFromLogits(res[sessions[k].outputNames[0]].data as Float32Array, n, w, h)))
      }
      const fused = fuseMasks(masks)
      // A portrait touches its frame on three sides: only a mask running along most of it (the scene kept) is refused.
      const conf = cutoutConfidence(fused, w, h, 0.75, 0.3)
      if (!conf.ok) entry = { key, kept: false, source: 'loading', why: `fond gardé ou masque incertain (bord ${conf.border.toFixed(2)}, incertain ${conf.unsure.toFixed(2)})` }
      else {
        const alpha = refineMask(guidedFilter(luminance(bgra, w, h), fused, w, h), w, h)
        fadeFrameEdges(alpha, w, h)
        const box = opaqueBox(alpha, w, h)
        if (!box) entry = { key, kept: false, source: 'loading', why: 'masque vide' }
        else {
          const sub = new Uint8Array(box.w * box.h)
          for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) sub[y * box.w + x] = alpha[(box.y + y) * w + box.x + x]
          const rgba = composeRgba(bgra, w, box, sub)
          await sharp(Buffer.from(rgba), { raw: { width: box.w, height: box.h, channels: 4 } }).webp({ quality: 90, alphaQuality: 90, effort: 5 }).toFile(join(OUT, `${key}.webp`))
          entry = { key, kept: true, source: 'loading', why: 'ok', w: box.w, h: box.h }
        }
      }
    }
    fix.entries[key] = entry
    writeFileSync(fixFile, JSON.stringify(fix, null, 1))
    console.log(`[${i + 1}/${keys.length}] ${key.padEnd(18)} ${entry.kept ? `gardé ${entry.w}×${entry.h}` : `NON — ${entry.why}`}`)
    await new Promise((r) => setTimeout(r, 300))
  }
  console.log(`Terminé : ${Object.values(fix.entries).filter((e) => e.kept).length} gardés → ${OUT}`)
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1) })
