/**
 * Calibration of the minimap wave reader (03/12, RAPPORT_03-12_minimap_contexte.md § 4.1) on the recorded Riot games.
 * Read-only on a COPY of the cache, no network. Usage:
 *   npx tsx scripts/calibrate-minimap-waves.ts <db copy> <recordings dir> <champions cache dir> <waves cache dir>   env ONLY
 * Reads each video once at 1 frame/s and caches its coloured dots (<waves cache dir>/<matchId>.json); the champion and
 * turret exclusions are applied at measure time, so their settings can be swept (env CHAMPS now|near, PAD, TPAD,
 * MAXBOX, MINFILL). Measures against match-v5:
 *   M1 our minion within 1 500 of their turret in the 10 s before a plate or turret we took;
 *   M2 their minion within 1 500 of our turret in the 10 s before a plate or turret we lost;
 *   M3 their minion within 1 500 of our laner in a minute where he gained ≥ 3 CS;
 *   M4 minions read on the lanes between 0:05 and 0:28 (the first wave leaves the base at 0:30), per lane and second;
 * and the CPU time of the dot step.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { MINIMAP_SPEC, applyMap, changeMap, locateSquare, type Detection, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import type { Point, TeamId } from '../src/lib/microReview/geometry'
import { RING_SPEC, WAVE_SPEC, WaveReader, minionsOfDots, turretPixels, type Dot, type Ring, type WaveSpec } from './lib/minimapWaves'
import { alignRead, pct, quantile, recordedGames, type RecordedGame } from './lib/wardCalib'

const [dbPath, recDir, champDir, waveDir] = process.argv.slice(2)
if (!dbPath || !recDir || !champDir || !waveDir) throw new Error('usage: calibrate-minimap-waves.ts <db copy> <recordings dir> <champions cache dir> <waves cache dir>')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const R = Number(process.env.RADIUS ?? 1500), BEFORE = Number(process.env.BEFORE ?? 10), CLUSTER = Number(process.env.CLUSTER ?? 1), M4TO = Number(process.env.M4TO ?? 28)

/** [video sec, dots as [px, py, team (1 ally, 2 enemy), area, box w, box h]] */
type DotRow = [number, number, number, number, number, number]
interface WaveCache { matchId: string; offset: number; dotMs: number; frames: number; rings?: number; secs: Array<[number, DotRow[]]> }

async function readGame(g: RecordedGame, c: any): Promise<WaveCache | null> {
  const det = new Map<number, Detection[]>(c.det)
  const al = alignRead(det, c.size, c.guess, g.timeline, null)
  if (!al.a) return null
  const probe = (await probeVideo(ffmpeg, g.file))!
  if (!Number.isFinite(probe.durationSec)) probe.durationSec = 3600
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  // Second pass (03/12): fixed pixels judged on a window centred on each frame, champion rings found and erased
  // (env RINGS=0 to compare without the rings).
  const reader = new WaveReader(crop.w, crop.h, c.champR, WAVE_SPEC, process.env.RINGS === '0' ? null : { ...RING_SPEC, vote: process.env.VOTE !== '0' })
  const secs: WaveCache['secs'] = []
  let ms = 0, frames = 0, rings = 0
  const keep = (list: Array<{ sec: number; dots: Dot[]; rings: Ring[] }>) => {
    for (const o of list) { rings += o.rings.length; secs.push([o.sec, o.dots.map((d): DotRow => [d.px, d.py, d.team === 'ally' ? 1 : 2, d.n, d.bw, d.bh])]) }
  }
  await readFrames({
    ffmpeg, file: g.file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      // Before the game starts (loading screen), nothing to read, and the fixed-pixel mask must not learn from it.
      if (i < al.offset) return
      const t0 = performance.now()
      keep(reader.push(f, i, [i - 1, i, i + 1].flatMap((k) => det.get(k) ?? []), det.get(i) ?? []))
      ms += performance.now() - t0; frames++
    },
  }).done
  const t0 = performance.now()
  keep(reader.flush())
  ms += performance.now() - t0
  return { matchId: g.matchId, offset: al.offset, dotMs: Math.round(ms), frames, rings, secs }
}

async function main(): Promise<void> {
  mkdirSync(waveDir, { recursive: true })
  const games = recordedGames(dbPath, recDir).filter((g) => existsSync(join(champDir, `${g.matchId}.json`)))
  const only = process.env.ONLY?.split(',')
  for (const g of games) {
    if (only && !only.includes(g.matchId)) continue
    const file = join(waveDir, `${g.matchId}.json`)
    if (existsSync(file)) continue
    const t0 = Date.now()
    const r = await readGame(g, JSON.parse(readFileSync(join(champDir, `${g.matchId}.json`), 'utf8')))
    if (!r) { console.log(`${g.matchId}: not aligned`); continue }
    writeFileSync(file, JSON.stringify(r))
    console.log(`${g.matchId}: ${r.frames} frames, dot step ${(r.dotMs / 1000).toFixed(1)} s CPU, rings ${((r.rings ?? 0) / Math.max(1, r.frames)).toFixed(1)}/frame, read ${Math.round((Date.now() - t0) / 1000)} s`)
  }
  if (only) return

  const spec: WaveSpec = {
    ...WAVE_SPEC, ally: { ...WAVE_SPEC.ally }, enemy: { ...WAVE_SPEC.enemy }, staticAlly: { ...WAVE_SPEC.staticAlly }, staticEnemy: { ...WAVE_SPEC.staticEnemy },
    champPad: Number(process.env.PAD ?? WAVE_SPEC.champPad), turretPad: Number(process.env.TPAD ?? WAVE_SPEC.turretPad),
    maxBox: Number(process.env.MAXBOX ?? WAVE_SPEC.maxBox), minFill: Number(process.env.MINFILL ?? WAVE_SPEC.minFill),
  }
  const near = process.env.CHAMPS === 'near'
  let m1 = [0, 0], m2 = [0, 0], m3 = [0, 0], m4 = [0, 0], cpu = 0, frames = 0
  const lag1: number[] = [], per: string[] = []
  for (const g of games) {
    const file = join(waveDir, `${g.matchId}.json`)
    if (!existsSync(file)) continue
    const w: WaveCache = JSON.parse(readFileSync(file, 'utf8'))
    cpu += w.dotMs; frames += w.frames
    const champs = JSON.parse(readFileSync(join(champDir, `${g.matchId}.json`), 'utf8'))
    const det = new Map<number, Detection[]>(champs.det)
    const map = alignRead(det, champs.size, champs.guess, g.timeline, null).map
    const tpx = turretPixels(map)
    // Minions per video second: [x, y, team, lane index or −1].
    const bySec = new Map<number, Array<[number, number, number, number]>>()
    for (const [s, rows] of w.secs) {
      const dots: Dot[] = rows.map((r) => ({ px: r[0], py: r[1], team: r[2] === 1 ? 'ally' : 'enemy', n: r[3], bw: r[4], bh: r[5] }))
      const cs = near ? [s - 1, s, s + 1].flatMap((k) => det.get(k) ?? []) : det.get(s) ?? []
      const ms = minionsOfDots(dots, cs, champs.champR, map, tpx, spec)
      // Variant (env CLUSTER = k, defined after the first measure): a minion counts only with k − 1 others of its team within 600.
      const kept = CLUSTER > 1 ? ms.filter((m) => ms.filter((o) => o !== m && o.team === m.team && Math.hypot(o.pos.x - m.pos.x, o.pos.y - m.pos.y) <= 600).length >= CLUSTER - 1) : ms
      bySec.set(s, kept.map((m) => [m.pos.x, m.pos.y, m.team === 'ally' ? 1 : 2, m.lane ? ['TOP', 'MID', 'BOT'].indexOf(m.lane) : -1]))
    }
    const lastSec = Math.max(...w.secs.map(([s]) => s))
    const recTeam = g.match.info.participants.find((p: any) => p.participantId === g.recorder).teamId as TeamId
    const seenNear = (gameSec: number, at: Point, team: 1 | 2): number | null => {
      // Latest second in [gameSec − BEFORE, gameSec] with a minion of `team` within R of `at`; null if none.
      for (let s = Math.round(gameSec + w.offset); s >= Math.round(gameSec + w.offset - BEFORE); s--) {
        if ((bySec.get(s) ?? []).some((m) => m[2] === team && Math.hypot(m[0] - at.x, m[1] - at.y) <= R)) return gameSec + w.offset - s
      }
      return null
    }
    const g1 = [0, 0], g2 = [0, 0], g3 = [0, 0]
    for (const f of g.timeline.info.frames) for (const e of f.events ?? []) {
      const isPlate = e.type === 'TURRET_PLATE_DESTROYED', isTower = e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING'
      if (!(isPlate || isTower) || !e.position) continue
      const t = e.timestamp / 1000
      if (t + w.offset > lastSec - 1 || t + w.offset - BEFORE < 0) continue
      const ours = e.teamId !== recTeam // the turret's owner is the other team: we took it
      const lag = seenNear(t, e.position, ours ? 1 : 2)
      const box = ours ? g1 : g2
      box[1]++; if (lag != null) { box[0]++; if (ours) lag1.push(lag) }
    }
    // M3: our laners' CS per minute.
    const laners = g.match.info.participants.filter((p: any) => p.teamId === recTeam && ['TOP', 'MIDDLE', 'BOTTOM'].includes(p.teamPosition)).map((p: any) => p.participantId as number)
    const fr = g.timeline.info.frames
    for (let m = 2; m < fr.length; m++) for (const pid of laners) {
      const cs = (k: number) => Number(fr[k].participantFrames?.[pid]?.minionsKilled ?? 0)
      if (cs(m) - cs(m - 1) < 3) continue
      const from = Math.round((m - 1) * 60 + w.offset), to = Math.round(m * 60 + w.offset)
      if (to > lastSec) continue
      let ok = false
      for (let s = from; s <= to && !ok; s++) {
        const d = det.get(s)?.find((q) => q.pid === pid)
        if (!d) continue
        const p = applyMap(map, d.x, d.y)
        ok = (bySec.get(s) ?? []).some((q) => q[2] === 2 && Math.hypot(q[0] - p.x, q[1] - p.y) <= R)
      }
      g3[1]++; if (ok) g3[0]++
    }
    // M4: 0:05-0:28 of game time, before the first wave.
    let false4 = 0, n4 = 0
    for (let gs = 5; gs <= M4TO; gs++) { n4 += 3; false4 += (bySec.get(Math.round(gs + w.offset)) ?? []).filter((q) => q[3] >= 0).length }
    m1 = [m1[0] + g1[0], m1[1] + g1[1]]; m2 = [m2[0] + g2[0], m2[1] + g2[1]]; m3 = [m3[0] + g3[0], m3[1] + g3[1]]; m4 = [m4[0] + false4, m4[1] + n4]
    per.push(`${g.matchId}: M1 ${g1[0]}/${g1[1]} M2 ${g2[0]}/${g2[1]} M3 ${g3[0]}/${g3[1]} M4 ${false4}/${n4}`)
  }
  if (process.env.PER) console.log(per.join('\n'))
  console.log(`M1 our wave at their turret: ${pct(m1[0], m1[1])} (${m1[0]}/${m1[1]}), lag p50 ${quantile(lag1, 0.5)} s`)
  console.log(`M2 their wave at our turret: ${pct(m2[0], m2[1])} (${m2[0]}/${m2[1]})`)
  console.log(`M3 their minions near our farming laner: ${pct(m3[0], m3[1])} (${m3[0]}/${m3[1]})`)
  console.log(`M4 false minions 0:05-0:${M4TO}: ${(m4[0] / Math.max(1, m4[1])).toFixed(3)} per lane-second (${m4[0]} over ${m4[1]})`)
  console.log(`CPU of the dot step: ${(cpu / 1000).toFixed(1)} s over ${frames} frames (${(cpu / Math.max(1, frames)).toFixed(2)} ms/frame)`)
}
void main()
