/**
 * Minimap alignment diagnosis (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 1), read-only: the reader's steps
 * 1-3 on one recording, then the alignment tried on a wide offset range, to see where the real video → game offset is
 * and what the reader's first guess was. Usage:
 *   npx tsx scripts/minimap-diagnose.ts <db copy> <matchId> <video> <icons dir> [fromSec] [toSec]
 * Nothing is written; the video is only read by ffmpeg (ffmpeg-static).
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import {
  MINIMAP_SPEC, candidatesOf, changeMap, detectFrame, fitAt, locateSquare, makeTemplate, medianFrame,
  type Detection, type IconTemplate, type Rgb, type Snapshot,
} from '../electron/main/minimap/minimapCore'
import { decodeIcon, probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'

const [dbPath, matchId, file, iconsDir, fromArg, toArg] = process.argv.slice(2)
if (!dbPath || !matchId || !file || !iconsDir) throw new Error('usage: minimap-diagnose.ts <db copy> <matchId> <video> <icons dir> [fromSec] [toSec]')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const decode = (s: string) => (s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString('utf-8') : s)

async function main(): Promise<void> {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  const row = db.prepare('SELECT matchJson, timelineJson FROM MatchCache WHERE matchId = ?').get(matchId) as { matchJson: string; timelineJson: string }
  db.close()
  const match = JSON.parse(decode(row.matchJson)), timeline = JSON.parse(decode(row.timelineJson))
  const stamp = file.match(/lol_(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/)!
  const fileStart = Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}Z`)
  const guess = (Number(match.info.gameStartTimestamp) - fileStart) / 1000
  const probe = (await probeVideo(ffmpeg, file))!
  console.log(`${matchId}: video ${Math.round(probe.durationSec)} s, game ${match.info.gameDuration} s, reader's first guess ${guess.toFixed(1)} s (searched ±${MINIMAP_SPEC.offsetSearchSec} s)`)
  const H = MINIMAP_SPEC.normHeight
  const W = Math.round((probe.w * H) / probe.h / 2) * 2
  const C = Math.min(MINIMAP_SPEC.cornerSize, W, H)
  const common = { ffmpeg, file, height: H, hwaccel: true }
  // 1. Locate (from minute 6 of the video: past any loading screen).
  const frames: Rgb[] = []
  await readFrames({ ...common, fromSec: 360, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: H - C, w: C, h: C }, onFrame: (f) => { frames.push(f) } }).done
  const sq = locateSquare(changeMap(frames), C, C, 'right')
  if (!sq) throw new Error('no minimap square')
  const where = { x: W - C + sq.x, y: H - C + sq.y, size: sq.size }
  console.log('minimap', where)
  // 2. Templates.
  const radii: number[] = []
  for (let r = Math.round(where.size * MINIMAP_SPEC.iconRadiusShare[0]); r <= Math.round(where.size * MINIMAP_SPEC.iconRadiusShare[1]); r++) radii.push(r)
  const templatesAt = new Map<number, IconTemplate[]>()
  for (const r of radii) {
    const list: IconTemplate[] = []
    for (const p of match.info.participants) {
      const f = join(iconsDir, `${p.championName}.png`)
      if (!existsSync(f)) continue
      const img = await decodeIcon(ffmpeg, f, 2 * r)
      if (img) list.push(makeTemplate(p.participantId, img, r))
    }
    templatesAt.set(r, list)
  }
  // 3. Background and radius on minutes 6-7.5 of the video, then detections every second.
  const crop = { x: where.x, y: where.y, w: where.size, h: where.size }
  const prime: Rgb[] = []
  await readFrames({ ...common, fromSec: 360, durationSec: 90, crop, onFrame: (f) => { prime.push(f) } }).done
  let bg = medianFrame(prime.filter((_, i) => i % 3 === 0))
  let bestR = radii[0], bestS = -1
  for (const r of radii) {
    let s = 0, n = 0
    for (let i = 0; i < prime.length; i += 7) for (const d of detectFrame(prime[i], candidatesOf(prime[i], bg, r), templatesAt.get(r)!, { ...MINIMAP_SPEC, minScore: 0.5 }).sort((a, b) => b.score - a.score).slice(0, 4)) { s += d.score; n++ }
    if (n && s / n > bestS) { bestS = s / n; bestR = r }
  }
  const templates = templatesAt.get(bestR)!
  const from = Number(fromArg ?? 0), to = Number(toArg ?? probe.durationSec)
  const detections = new Map<number, Detection[]>()
  const reservoir = prime.filter((_, i) => i % 4 === 0)
  const t0 = Date.now()
  await readFrames({
    ...common, fromSec: from, crop, spanSec: to - from,
    onFrame: (f, i) => {
      const ds = detectFrame(f, candidatesOf(f, bg, bestR), templates)
      if (ds.length) detections.set(from + i, ds)
      if (i % 4 === 0) { reservoir.push(f); if (reservoir.length > 31) reservoir.shift() }
      if (i % 60 === 59 && reservoir.length >= 15) bg = medianFrame(reservoir)
    },
  }).done
  console.log(`icon radius ${bestR}, ${detections.size} seconds with detections, read in ${Math.round((Date.now() - t0) / 1000)} s`)
  // 4. Alignment over a wide range.
  const snaps: Snapshot[] = []
  const kills = timeline.info.frames.flatMap((f: any) => f.events ?? []).filter((e: any) => e.type === 'CHAMPION_KILL')
  timeline.info.frames.forEach((f: any, m: number) => {
    if (m === 0) return
    for (const [k, pf] of Object.entries(f.participantFrames ?? {}) as Array<[string, any]>) {
      const s = { gameSec: (Number(f.timestamp) || m * 60000) / 1000, pid: Number(pf.participantId ?? k), pos: pf.position }
      if (pf.position && !kills.some((e: any) => e.victimId === s.pid && e.timestamp / 1000 <= s.gameSec && e.timestamp / 1000 > s.gameSec - 70)) snaps.push(s)
    }
  })
  const res: Array<{ off: number; err: number; pairs: number }> = []
  for (let off = -60; off <= 400; off++) { const a = fitAt(detections, snaps, off, where.size); if (a) res.push({ off, err: Math.round(a.medianErr), pairs: a.pairs }) }
  res.sort((a, b) => a.err - b.err)
  console.log('best offsets', JSON.stringify(res.slice(0, 6)))
  const inRange = res.filter((r) => Math.abs(r.off - guess) <= MINIMAP_SPEC.offsetSearchSec)
  console.log('best inside the reader\'s range', JSON.stringify(inRange.slice(0, 2)))
}
void main()
