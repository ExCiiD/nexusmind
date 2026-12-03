/**
 * Contact sheet of the false ward places of one recorded game (03/12, RAPPORT_03-12_minimap_contexte.md § 3): what the
 * detector takes for a ward. Read-only. Usage:
 *   npx tsx scripts/minimap-ward-falses.ts <db copy> <recordings dir> <cache dir> <matchId> <out.png> [true]
 * With `true`, the matched (true) wards instead. Cuts 21 × 21 px around each place, 5 s after it appears.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type PixelMap, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_SPEC, wardEvents, type WardCandidate } from './lib/minimapWards'
import { alignRead, matchWards, recordedGames, truthWards } from './lib/wardCalib'

const [dbPath, recDir, cacheDir, matchId, out, which] = process.argv.slice(2)
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const P = 21, H = 10, N = 48

async function main(): Promise<void> {
  const g = recordedGames(dbPath, recDir, { lcu: true }).find((x) => x.matchId === matchId)!
  const c = JSON.parse(readFileSync(join(cacheDir, `${matchId}.json`), 'utf8'))
  const al = alignRead(new Map(c.det), c.size, c.guess, g.timeline, null as PixelMap | null)
  const evs = wardEvents(new Map<number, WardCandidate[]>(c.cands.learned), new Map<number, Detection[]>(c.det), al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: 20, typeBy: 'vote' })
  const m = matchWards(evs, truthWards(g), { before: 3, after: 10, radius: 1500 })
  const list = (which === 'true' ? m.pairs.map((p) => p.event) : m.extra).sort((a, b) => ((b.toSec ?? 9999) - b.fromSec) - ((a.toSec ?? 9999) - a.fromSec)).slice(0, N)
  const probe = (await probeVideo(ffmpeg, g.file))!
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  const want = new Map<number, typeof list>()
  for (const e of list) { const s = Math.round(e.fromSec + al.offset + 5); want.set(s, [...(want.get(s) ?? []), e]) }
  const tiles: Array<{ input: Buffer; left: number; top: number }> = []
  let k = 0
  await readFrames({
    ffmpeg, file: g.file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      for (const e of want.get(i) ?? []) {
        const d = Buffer.alloc(P * P * 3)
        for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
          const sx = Math.min(f.w - 1, Math.max(0, e.px!.x - H + x)), sy = Math.min(f.h - 1, Math.max(0, e.px!.y - H + y))
          for (let ch = 0; ch < 3; ch++) d[(y * P + x) * 3 + ch] = f.data[(sy * f.w + sx) * 3 + ch]
        }
        const n = k++
        tiles.push({ input: d, left: (n % 8) * 130, top: Math.floor(n / 8) * 130 })
      }
    },
  }).done
  const imgs = await Promise.all(tiles.map(async (t) => ({ ...t, input: await sharp(t.input, { raw: { width: P, height: P, channels: 3 } }).resize(126, 126, { kernel: 'nearest' }).png().toBuffer() })))
  await sharp({ create: { width: 8 * 130, height: Math.ceil(imgs.length / 8) * 130, channels: 3, background: '#000' } }).composite(imgs).png().toFile(out)
  console.log(`${list.length} places (${which === 'true' ? 'true' : 'false'}), events ${evs.length}, matched ${m.pairs.length}`)
}
void main()
