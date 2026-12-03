/**
 * Writes the minimap of a recorded game at given video seconds as PNG, scaled ×3 (03/12, RAPPORT_03-12_minimap_contexte.md
 * § 4, waves: to look at the minions). Read-only. Usage:
 *   npx tsx scripts/minimap-frame-dump.ts <db copy> <recordings dir> <matchId> <out dir> <sec>[,<sec>…]
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { MINIMAP_SPEC, changeMap, locateSquare, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { recordedGames } from './lib/wardCalib'

const [dbPath, recDir, matchId, outDir, secs] = process.argv.slice(2)
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  const g = recordedGames(dbPath, recDir, { lcu: true }).find((x) => x.matchId === matchId)!
  const probe = (await probeVideo(ffmpeg, g.file))!
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  for (const s of secs.split(',').map(Number)) {
    let got: Rgb | null = null
    await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: s, durationSec: 1, crop, onFrame: (f) => { got = f; return 'stop' } }).done
    if (got) { const f = got as Rgb; await sharp(Buffer.from(f.data), { raw: { width: f.w, height: f.h, channels: 3 } }).resize(f.w * 3, f.h * 3, { kernel: 'nearest' }).png().toFile(join(outDir, `${matchId}-${s}.png`)) }
  }
}
void main()
