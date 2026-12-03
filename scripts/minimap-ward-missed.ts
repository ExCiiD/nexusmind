/**
 * Diagnostic (03/12, RAPPORT_03-12_minimap_contexte.md § 3.2 quater): what do the MISSED truth wards look like? Cuts 41x41 around the placer's minimap pixel at the placement,
* at t-2, t+2, t+6, t+12, t+25 (one row per ward). Read-only. Usage:
 *   npx tsx scripts/minimap-ward-missed.ts <db> <rec> <cache> <matchId> <out.png>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_SPEC, wardEvents, type WardCandidate } from './lib/minimapWards'
import { alignRead, matchWards, recordedGames, truthWards } from './lib/wardCalib'

const [dbPath, recDir, cacheDir, matchId, out] = process.argv.slice(2)
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const P = 41, H = 20, LAG = [-2, 2, 6, 12, 25], ROWS = 24, Z = 3

async function main(): Promise<void> {
  const g = recordedGames(dbPath, recDir).find((x) => x.matchId === matchId)!
  const c = JSON.parse(readFileSync(join(cacheDir, `${matchId}.json`), 'utf8'))
  const det = new Map<number, Detection[]>(c.det)
  const al = alignRead(det, c.size, c.guess, g.timeline, null)
  const cand = new Map<number, WardCandidate[]>((c.cands.cdragon as Array<[number, WardCandidate[]]>).map(([s, l]) => [s, l.filter((x) => x.score >= 0.6)]))
  const evs = wardEvents(cand, det, al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: 20 })
  const m = matchWards(evs, truthWards(g), { before: 3, after: 10, radius: 1500 })
  const rows: Array<{ kind: string; sec: number; x: number; y: number }> = []
  for (const w of m.missed) {
    const s = Math.round(w.t + al.offset)
    let d: Detection | undefined
    for (const k of [0, -1, 1, -2, 2]) { d = det.get(s + k)?.find((q) => q.pid === w.creator); if (d) break }
    if (d) rows.push({ kind: w.kind, sec: s, x: Math.round(d.x), y: Math.round(d.y) })
    if (rows.length >= ROWS) break
  }
  console.log(`offset ${al.offset}, aligned ${!!al.a}, missed ${m.missed.length}/${m.missed.length + m.pairs.length}, rows ${rows.length}`, rows.map((r) => r.kind[0]).join(''))
  const probe = (await probeVideo(ffmpeg, g.file))!
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  console.log('minimap px', sq.size)
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  const want = new Map<number, Array<{ r: number; c: number; x: number; y: number }>>()
  rows.forEach((r, i) => LAG.forEach((k, j) => { const s = r.sec + k; want.set(s, [...(want.get(s) ?? []), { r: i, c: j, x: r.x, y: r.y }]) }))
  const tiles: Array<{ input: Buffer; left: number; top: number }> = []
  const raws: Array<{ d: Buffer; left: number; top: number }> = []
  await readFrames({
    ffmpeg, file: g.file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      for (const w of want.get(i) ?? []) {
        const d = Buffer.alloc(P * P * 3)
        for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
          const sx = Math.min(f.w - 1, Math.max(0, w.x - H + x)), sy = Math.min(f.h - 1, Math.max(0, w.y - H + y))
          for (let ch = 0; ch < 3; ch++) d[(y * P + x) * 3 + ch] = f.data[(sy * f.w + sx) * 3 + ch]
        }
        raws.push({ d, left: w.c * (P * Z + 4), top: w.r * (P * Z + 4) })
      }
    },
  }).done
  for (const r of raws) tiles.push({ input: await sharp(r.d, { raw: { width: P, height: P, channels: 3 } }).resize(P * Z, P * Z, { kernel: 'nearest' }).png().toBuffer(), left: r.left, top: r.top })
  await sharp({ create: { width: LAG.length * (P * Z + 4), height: rows.length * (P * Z + 4), channels: 3, background: '#400' } }).composite(tiles).png().toFile(out)
}
void main()
