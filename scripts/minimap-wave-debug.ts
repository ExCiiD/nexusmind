/**
 * Debug of the minimap wave reader on one spot (03/12, RAPPORT_03-12_minimap_contexte.md § 4.2): for each second from
 * the game start, the colour masks and the fixed-pixel state at (x, y), and the dots read within 8 px. Read-only. Usage:
 *   npx tsx scripts/minimap-wave-debug.ts <db copy> <recordings dir> <champions cache dir> <matchId> <x> <y> <seconds>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { StaticMask, WAVE_SPEC, dotsOf, waveMask } from './lib/minimapWaves'
import { alignRead, recordedGames } from './lib/wardCalib'

const [dbPath, recDir, champDir, matchId, xs, ys, secs] = process.argv.slice(2)
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const X = Number(xs), Y = Number(ys)

async function main(): Promise<void> {
  const g = recordedGames(dbPath, recDir).find((q) => q.matchId === matchId)!
  const c = JSON.parse(readFileSync(join(champDir, `${matchId}.json`), 'utf8'))
  const det = new Map<number, Detection[]>(c.det)
  const al = alignRead(det, c.size, c.guess, g.timeline, null)
  const probe = (await probeVideo(ffmpeg, g.file))!
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  const stat = new StaticMask(crop.w, crop.h)
  console.log(`offset ${al.offset}, minimap ${crop.w} px`)
  await readFrames({
    ffmpeg, file: g.file, height: Hh, fromSec: 0, durationSec: al.offset + Number(secs), crop,
    onFrame: (f, i) => {
      if (i < al.offset) return
      const strict = waveMask(f, WAVE_SPEC), loose = waveMask(f, WAVE_SPEC, true)
      const dots = dotsOf(f, stat, WAVE_SPEC, { champs: [i - 1, i, i + 1].flatMap((k) => det.get(k) ?? []), champR: c.champR })
      let lit = '', st = ''
      for (let dx = -3; dx <= 3; dx++) { const k = Y * f.w + X + dx; lit += strict[k] ? 'S' : loose[k] ? 'l' : '.'; st += stat.isStatic(k) ? '#' : '.' }
      const near = dots.filter((d) => Math.abs(d.px - X) <= 8 && Math.abs(d.py - Y) <= 8).map((d) => `${d.px},${d.py}`)
      console.log(`game ${i - al.offset}: row ${lit} static ${st} dots ${near.join(' ')}`)
    },
  }).done
}
void main()
