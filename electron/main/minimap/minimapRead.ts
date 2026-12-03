/**
 * Reading one recording's minimap (02/12): locate, background, icon size, detection every second, alignment on the
 * timeline snapshots. Returns the track or why it failed (the engine then keeps the timeline estimate). The video is
 * read only; nothing is written here.
 */
import {
  MINIMAP_SPEC, align, candidatesOf, changeMap, detectFrame, locateSquare, makeTemplate, medianFrame, toTrack,
  type Detection, type IconTemplate, type MinimapTrack, type Rgb, type Snapshot,
} from './minimapCore'
import { decodeIcon, probeVideo, readFrames } from './ffmpegFrames'

export type MinimapFailure =
  | 'no-video' | 'no-minimap' | 'no-icons' | 'no-match' | 'not-aligned' | 'stopped' | 'ffmpeg-error'

export interface MinimapReadResult {
  track: MinimapTrack | null
  /** The same readings before cleaning (calibration only). */
  raw?: MinimapTrack
  failure: MinimapFailure | null
  detail: string
  stats: { frames: number; detections: number; seconds: number; size: number | null; corner: 'right' | 'left' | null; iconRadius: number | null; offsetGuess: number }
}

export interface MinimapReadInput {
  ffmpeg: string
  file: string
  matchId: string
  match: any
  timeline: any
  /** Local path of each participant's champion icon (Data Dragon square art). */
  iconOf: (championName: string) => Promise<string | null>
  /** Video second at which the game clock reads 0:00, first guess (from the file's start time and the game start). */
  offsetGuessSec: number
  /** Asked between frames: 'stop' ends the read (a game started, the app quits). */
  shouldStop?: () => boolean
  hwaccel?: boolean
  lowPriority?: boolean
}

const H = MINIMAP_SPEC.normHeight

export async function readMinimap(inp: MinimapReadInput): Promise<MinimapReadResult> {
  const t0 = Date.now()
  const stats: MinimapReadResult['stats'] = { frames: 0, detections: 0, seconds: 0, size: null, corner: null, iconRadius: null, offsetGuess: inp.offsetGuessSec }
  const fail = (failure: MinimapFailure, detail: string): MinimapReadResult => ({ track: null, failure, detail, stats: { ...stats, seconds: Math.round((Date.now() - t0) / 1000) } })
  const probe = await probeVideo(inp.ffmpeg, inp.file)
  if (!probe) return fail('no-video', 'ffmpeg cannot read the file')
  // No duration in the container (WebM of the browser recorder): the game's own length after the first guess.
  if (!Number.isFinite(probe.durationSec)) probe.durationSec = Math.max(0, inp.offsetGuessSec) + (Number(inp.match?.info?.gameDuration) || 1800) + 60
  const W = Math.round((probe.w * H) / probe.h / 2) * 2
  const C = Math.min(MINIMAP_SPEC.cornerSize, W, H)
  const common = { ffmpeg: inp.ffmpeg, file: inp.file, height: H, hwaccel: inp.hwaccel, lowPriority: inp.lowPriority }

  // 1. Locate, on a frame every 6 s over 6 minutes from minute 4 (the camera moves, the minimap does not; an open shop or
  //    a death screen only covers some of the frames).
  const locFrom = Math.min(Math.max(0, inp.offsetGuessSec + 240), Math.max(0, probe.durationSec - 370))
  let where: { x: number; y: number; size: number; corner: 'right' | 'left' } | null = null
  for (const corner of ['right', 'left'] as const) {
    const frames: Rgb[] = []
    const job = readFrames({ ...common, fromSec: locFrom, durationSec: 360, fps: 1 / 6, crop: { x: corner === 'right' ? W - C : 0, y: H - C, w: C, h: C }, onFrame: (f) => { frames.push(f) } })
    const r = await job.done
    if (r.error) return fail('ffmpeg-error', r.error)
    if (frames.length < 20) return fail('no-video', `only ${frames.length} frames at ${locFrom}s`)
    const sq = locateSquare(changeMap(frames), C, C, corner)
    if (sq && (!where || sq.score > 0)) { where = { x: (corner === 'right' ? W - C : 0) + sq.x, y: H - C + sq.y, size: sq.size, corner }; break }
    if (inp.shouldStop?.()) return fail('stopped', 'stopped while locating')
  }
  if (!where) return fail('no-minimap', 'no static square in a bottom corner (minimap hidden, moved or covered)')
  stats.size = where.size; stats.corner = where.corner

  // 2. Templates: the 10 champions, at a few icon radii (picked on the first frames).
  const parts: any[] = inp.match?.info?.participants ?? []
  const icons = new Map<number, string>()
  for (const p of parts) { const f = await inp.iconOf(p.championName); if (f) icons.set(p.participantId, f) }
  if (icons.size < 6) return fail('no-icons', `${icons.size} champion icons available`)
  const radii: number[] = []
  for (let r = Math.round(where.size * MINIMAP_SPEC.iconRadiusShare[0]); r <= Math.round(where.size * MINIMAP_SPEC.iconRadiusShare[1]); r++) radii.push(r)
  const templatesAt = new Map<number, IconTemplate[]>()
  for (const r of radii) {
    const list: IconTemplate[] = []
    for (const [pid, file] of icons) { const img = await decodeIcon(inp.ffmpeg, file, 2 * r); if (img) list.push(makeTemplate(pid, img, r)) }
    templatesAt.set(r, list)
  }

  // 3. Background and icon size from one minute of play (minutes 2-3, after the walk out of the fountain), then every
  //    second of the game.
  const crop = { x: where.x, y: where.y, w: where.size, h: where.size }
  const primeFrames: Rgb[] = []
  const pr = await readFrames({ ...common, fromSec: Math.min(Math.max(0, inp.offsetGuessSec + 120), Math.max(0, probe.durationSec - 95)), durationSec: 90, crop, onFrame: (f) => { primeFrames.push(f) } }).done
  if (pr.error) return fail('ffmpeg-error', pr.error)
  if (primeFrames.length < 20) return fail('no-video', `only ${primeFrames.length} frames to prime`)
  let bg: Rgb = medianFrame(primeFrames.filter((_, i) => i % 3 === 0))
  let bestR = radii[0], bestS = -1
  for (const r of radii) {
    const ts = templatesAt.get(r)!
    let s = 0, n = 0
    for (let i = 0; i < primeFrames.length; i += Math.max(1, Math.floor(primeFrames.length / 12))) {
      const ds = detectFrame(primeFrames[i], candidatesOf(primeFrames[i], bg, r), ts, { ...MINIMAP_SPEC, minScore: 0.5 })
      for (const d of ds.sort((a, b) => b.score - a.score).slice(0, 4)) { s += d.score; n++ }
    }
    const m = n ? s / n : 0
    if (m > bestS) { bestS = m; bestR = r }
  }
  const templates = templatesAt.get(bestR)!
  stats.iconRadius = bestR
  if (inp.shouldStop?.()) return fail('stopped', 'stopped while priming')

  // 03/12: from the earliest offset searched (the wide range starts before 0: the video's start).
  const start = Math.max(0, Math.floor(Math.min(inp.offsetGuessSec - MINIMAP_SPEC.offsetSearchSec, MINIMAP_SPEC.offsetRangeSec[0]) - 5))
  const detections = new Map<number, Detection[]>()
  // Fog and pings change the map: the background follows the last 2 minutes (a frame every 4 s, refreshed each minute).
  const reservoir: Rgb[] = primeFrames.filter((_, i) => i % 4 === 0)
  const job = readFrames({
    ...common, fromSec: start, crop, spanSec: Math.max(60, probe.durationSec - start),
    onFrame: (f, i) => {
      stats.frames++
      if (inp.shouldStop?.()) return 'stop'
      const videoSec = start + i
      const cands = candidatesOf(f, bg, bestR)
      const ds = cands.length > 6000 ? [] : detectFrame(f, cands, templates)
      if (ds.length) { detections.set(videoSec, ds); stats.detections += ds.length }
      if (i % 4 === 0) { reservoir.push(f); if (reservoir.length > 31) reservoir.shift() }
      if (i % 60 === 59 && reservoir.length >= 15) bg = medianFrame(reservoir)
    },
  })
  const res = await job.done
  if (res.stopped) return fail('stopped', `stopped after ${res.frames} frames`)
  if (res.error) return fail('ffmpeg-error', res.error)
  if (!stats.detections) return fail('no-match', 'no champion icon recognised (colourblind HUD, overlay, tiny minimap?)')

  // 4. Alignment on the snapshots.
  const snaps: Snapshot[] = []
  const frames: any[] = inp.timeline?.info?.frames ?? []
  frames.forEach((f, m) => { if (m === 0) return; for (const [k, pf] of Object.entries((f?.participantFrames ?? {}) as Record<string, any>)) if (pf?.position) snaps.push({ gameSec: (Number(f.timestamp) || m * 60000) / 1000, pid: Number(pf.participantId ?? k), pos: pf.position }) })
  // A dead champion's snapshot is its body; drop the minutes where it died around them.
  const kills = frames.flatMap((f) => f.events ?? []).filter((e: any) => e.type === 'CHAMPION_KILL')
  const live = snaps.filter((s) => !kills.some((k: any) => k.victimId === s.pid && k.timestamp / 1000 <= s.gameSec && k.timestamp / 1000 > s.gameSec - 70))
  const a = align(detections, live, inp.offsetGuessSec, where.size)
  if (!a || a.medianErr > 1500) return fail('not-aligned', a ? `median error ${Math.round(a.medianErr)} after alignment` : 'too few snapshots matched')
  stats.seconds = Math.round((Date.now() - t0) / 1000)
  return { track: toTrack(inp.matchId, detections, a), raw: toTrack(inp.matchId, detections, a, false), failure: null, detail: `offset ${a.offsetSec}s, ${a.pairs} snapshot pairs, median ${Math.round(a.medianErr)}`, stats }
}
