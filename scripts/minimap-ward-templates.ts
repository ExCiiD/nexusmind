/**
 * Ward templates learned from the recordings themselves (03/12, RAPPORT_03-12_minimap_contexte.md § 3, track 3): the
 * CommunityDragon icons scaled to 10 px do not look like the minimap's own rendering. Read-only on a COPY of the cache:
 *   npx tsx scripts/minimap-ward-templates.ts <db copy> <recordings dir> <cache dir of calibrate-minimap-wards> <out dir>
 * For every ward of match-v5 (type known) matched to a detected place that appears 0-4 s after it and lasts 30 s or
 * more, the icon is cut out of the video a few seconds later (the placer has walked off), aligned and averaged per type.
 * Writes <out dir>/ward_<type>.png (15 × 15, RGBA, opaque) and a contact sheet; nothing else, no network.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { MINIMAP_SPEC, changeMap, locateSquare, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_SPEC, wardEvents, type WardCandidate, type WardKind } from './lib/minimapWards'
import { alignRead, matchWards, offsetGuessOf, recordedGames, truthWards } from './lib/wardCalib'
import type { Detection, PixelMap } from '../electron/main/minimap/minimapCore'

const [dbPath, recDir, cacheDir, outDir] = process.argv.slice(2)
if (!dbPath || !recDir || !cacheDir || !outDir) throw new Error('usage: minimap-ward-templates.ts <db copy> <recordings dir> <cache dir> <out dir>')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const P = 15, H = P >> 1
const LATER = [6, 14, 24]
// Strict match for the cuts (03/12): the place appears 0-4 s after the match-v5 placement, within 1 500 of the placer.

interface Cut { kind: WardKind; px: Rgb }

async function cutsOf(file: string, wanted: Array<{ sec: number; x: number; y: number; kind: WardKind }>): Promise<Cut[]> {
  const probe = (await probeVideo(ffmpeg, file))!
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  const bySec = new Map<number, typeof wanted>()
  for (const w of wanted) bySec.set(w.sec, [...(bySec.get(w.sec) ?? []), w])
  const out: Cut[] = []
  await readFrames({
    ffmpeg, file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      for (const w of bySec.get(i) ?? []) {
        if (w.x - H < 0 || w.y - H < 0 || w.x + H >= f.w || w.y + H >= f.h) continue
        const d = new Uint8Array(P * P * 3)
        for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) for (let c = 0; c < 3; c++) d[(y * P + x) * 3 + c] = f.data[((w.y - H + y) * f.w + (w.x - H + x)) * 3 + c]
        out.push({ kind: w.kind, px: { w: P, h: P, data: d } })
      }
    },
  }).done
  return out
}

/** Correlation of two patches over their common window, b shifted by (dx, dy). */
function corr(a: Float32Array, b: Rgb, dx: number, dy: number): number {
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0
  for (let y = 2; y < P - 2; y++) for (let x = 2; x < P - 2; x++) for (let c = 0; c < 3; c++) {
    const va = a[(y * P + x) * 3 + c], vb = b.data[((y + dy) * P + (x + dx)) * 3 + c]
    sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb; n++
  }
  const cov = sab - (sa * sb) / n, va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : -1
}

function average(cuts: Rgb[]): Float32Array {
  let mean = new Float32Array(P * P * 3)
  for (const c of cuts) for (let i = 0; i < mean.length; i++) mean[i] += c.data[i] / cuts.length
  // Two passes: each cut shifted by up to 1 px to best fit the mean, then averaged again.
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(P * P * 3)
    let n = 0
    for (const c of cuts) {
      let best = { dx: 0, dy: 0, s: -2 }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const s = corr(mean, c, dx, dy); if (s > best.s) best = { dx, dy, s } }
      if (best.s < 0.3) continue
      n++
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
        const sy = Math.min(P - 1, Math.max(0, y + best.dy)), sx = Math.min(P - 1, Math.max(0, x + best.dx))
        for (let ch = 0; ch < 3; ch++) next[(y * P + x) * 3 + ch] += c.data[(sy * P + sx) * 3 + ch]
      }
    }
    if (n) { for (let i = 0; i < next.length; i++) next[i] /= n; mean = next }
  }
  return mean
}

async function main(): Promise<void> {
  const games = recordedGames(dbPath, recDir)
  const caches = games.map((g) => ({ g, c: existsSync(join(cacheDir, `${g.matchId}.json`)) ? JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8')) : null })).filter((x) => x.c)
  let fallback: PixelMap | null = null, fbErr = Infinity
  for (const { g, c } of caches) { const r = alignRead(new Map(c.det), c.size, c.guess ?? offsetGuessOf(g.file, g.match), g.timeline, null); if (r.a && r.a.medianErr < fbErr) { fbErr = r.a.medianErr; fallback = r.map } }
  const all: Cut[] = []
  for (const { g, c } of caches) {
    const al = alignRead(new Map(c.det), c.size, c.guess, g.timeline, fallback)
    const cand = new Map<number, WardCandidate[]>((c.cands[10] as Array<[number, WardCandidate[]]>).map(([s, l]) => [s, l.filter((x) => x.score >= 0.45)]))
    const evs = wardEvents(cand, new Map<number, Detection[]>(c.det), al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: 30 })
    const m = matchWards(evs, truthWards(g), { before: 1, after: 4, radius: 1500 })
    const wanted = m.pairs.flatMap(({ truth, event }) => LATER.map((k) => ({ sec: Math.round(truth.t + al.offset + k), x: event.px!.x, y: event.px!.y, kind: truth.kind })))
    const cuts = await cutsOf(g.file, wanted)
    all.push(...cuts)
    console.log(`${g.matchId}: ${m.pairs.length} wards matched, ${cuts.length} cuts`)
  }
  mkdirSync(outDir, { recursive: true })
  const sheet: Array<{ input: Buffer; left: number; top: number }> = []
  for (const [i, kind] of (['stealth', 'control', 'farsight'] as WardKind[]).entries()) {
    const cuts = all.filter((x) => x.kind === kind).map((x) => x.px)
    if (!cuts.length) { console.log(`${kind}: no cut`); continue }
    const mean = average(cuts)
    const rgba = Buffer.alloc(P * P * 4)
    for (let p = 0; p < P * P; p++) { for (let ch = 0; ch < 3; ch++) rgba[p * 4 + ch] = Math.round(mean[p * 3 + ch]); rgba[p * 4 + 3] = 255 }
    const png = await sharp(rgba, { raw: { width: P, height: P, channels: 4 } }).png().toBuffer()
    writeFileSync(join(outDir, `ward_${kind}.png`), png)
    sheet.push({ input: await sharp(png).resize(150, 150, { kernel: 'nearest' }).png().toBuffer(), left: i * 160, top: 0 })
    console.log(`${kind}: ${cuts.length} cuts averaged`)
  }
  await sharp({ create: { width: 480, height: 150, channels: 4, background: '#000' } }).composite(sheet).png().toFile(join(outDir, 'sheet.png'))
  // 03/12 (Chief: check the three looks on known placements): the first 24 single cuts of each type, one row per type.
  const rows: Array<{ input: Buffer; left: number; top: number }> = []
  for (const [r, kind] of (['stealth', 'control', 'farsight'] as WardKind[]).entries()) {
    const cuts = all.filter((x) => x.kind === kind).filter((_, i) => i % 3 === 0).slice(0, 24)
    for (const [i, cut] of cuts.entries()) {
      const png = await sharp(Buffer.from(cut.px.data), { raw: { width: P, height: P, channels: 3 } }).resize(60, 60, { kernel: 'nearest' }).png().toBuffer()
      rows.push({ input: png, left: i * 64, top: r * 64 })
    }
  }
  await sharp({ create: { width: 24 * 64, height: 3 * 64, channels: 3, background: '#000' } }).composite(rows).png().toFile(join(outDir, 'cuts-by-type.png'))
}
void main()
