/**
 * End-to-end measure of the minimap ward network (03/12, RAPPORT_03-12_minimap_contexte.md § 3.2 quater) against the
 * Chief's thresholds (found ≥ 80 % with delay p90 ≤ 5 s, places ≤ 1.5 × wards, type ≥ 80 %). Read-only, no network.
 *   scan:  npx tsx scripts/eval-ward-net.ts scan <db copy> <recordings dir> <cache dir> <models dir> <peaks dir>   env STEP (s), ONLY
 *   sweep: npx tsx scripts/eval-ward-net.ts sweep <db copy> <recordings dir> <cache dir> <peaks dir>
 * Each game is scanned with the model of the fold that left it out (models/fold-k.json lists them): the whole minimap,
 * every STEP seconds; the local maxima of P(ward) ≥ 0.3 are kept in <peaks dir>/<matchId>.json. The sweep turns them
 * into ward events (`wardEvents`, the same tracking and placer as the colour detector) and matches them with match-v5.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_KINDS, WARD_SPEC, wardEvents, type WardCandidate } from './lib/minimapWards'
import { WardNetScanner, decodeWardNet, type WardNetWeights } from './lib/wardNet'
import { alignRead, matchWards, pct, quantile, recordedGames } from './lib/wardCalib'
import { truthWards } from './lib/wardCalib'

const [mode, dbPath, recDir, cacheDir, a4, a5] = process.argv.slice(2)
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const STEP = Number(process.env.STEP ?? 1)
const KEEP = 0.3

type Peak = [number, number, number, number, number, number] // x, y, P(ward), P(stealth), P(control), P(farsight)

function peaksOf(m: WardNetScanner): Peak[] {
  const pw = (i: number, j: number) => (i < 0 || j < 0 || i >= m.nx || j >= m.ny ? 0 : 1 - m.p[(j * m.nx + i) * 4])
  const out: Peak[] = []
  for (let j = 0; j < m.ny; j++) for (let i = 0; i < m.nx; i++) {
    const v = pw(i, j)
    if (v < KEEP) continue
    let top = true
    for (let dj = -2; dj <= 2 && top; dj++) for (let di = -2; di <= 2; di++) { if ((di || dj) && (pw(i + di, j + dj) > v || (pw(i + di, j + dj) === v && (dj < 0 || (dj === 0 && di < 0))))) { top = false; break } }
    if (!top) continue
    const b = (j * m.nx + i) * 4
    out.push([m.x0 + 2 * i, m.y0 + 2 * j, +v.toFixed(3), +m.p[b + 1].toFixed(3), +m.p[b + 2].toFixed(3), +m.p[b + 3].toFixed(3)])
  }
  return out
}

async function scan(modelsDir: string, peaksDir: string): Promise<void> {
  mkdirSync(peaksDir, { recursive: true })
  const modelOf = new Map<string, WardNetWeights>()
  for (const f of readdirSync(modelsDir).filter((x) => /^fold-\d+\.json$/.test(x))) {
    const meta = JSON.parse(readFileSync(join(modelsDir, f), 'utf8'))
    const w = decodeWardNet(new Uint8Array(readFileSync(join(modelsDir, f.replace('.json', '.wnet')))))
    if (!w) throw new Error(`${f}: bad weights`)
    for (const id of meta.heldOut) modelOf.set(id, w)
  }
  for (const g of recordedGames(dbPath, recDir)) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(g.matchId)) continue
    const w = modelOf.get(g.matchId)
    if (!w || existsSync(join(peaksDir, `${g.matchId}.json`))) continue
    const t0 = Date.now()
    const probe = (await probeVideo(ffmpeg, g.file))!
    if (!Number.isFinite(probe.durationSec)) probe.durationSec = 3600
    const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
    const loc: Rgb[] = []
    await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
    const sq = locateSquare(changeMap(loc), C, C, 'right')!
    const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
    const peaks: Array<[number, Peak[]]> = []
    const sc = new WardNetScanner(w, crop.w, crop.h, Number(process.env.TILE ?? 20), Number(process.env.DIFF ?? 24))
    let frames = 0
    // By windows of 60 s: the scan is slower than the decoding, and ffmpeg must not stall on a full pipe meanwhile.
    for (let from = 0; from < probe.durationSec; from += 60) {
      const batch: Rgb[] = []
      const r = await readFrames({ ffmpeg, file: g.file, height: Hh, fromSec: from, durationSec: 60, crop, onFrame: (f) => { batch.push(f) } }).done
      batch.forEach((f, i) => { if ((from + i) % STEP === 0) { sc.step(f); frames++; peaks.push([from + i, peaksOf(sc)]) } })
      if (!batch.length || r.error) break
    }
    writeFileSync(join(peaksDir, `${g.matchId}.json`), JSON.stringify({ step: STEP, peaks }))
    const tiles = Math.ceil(sc.nx / Number(process.env.TILE ?? 20)) * Math.ceil(sc.ny / Number(process.env.TILE ?? 20))
    console.log(`${g.matchId}: ${peaks.length} frames, tiles computed ${((100 * sc.computed) / (tiles * frames)).toFixed(1)}%, ${peaks.reduce((a, [, l]) => a + l.length, 0)} peaks, ${Math.round((Date.now() - t0) / 1000)} s`)
  }
}

function sweep(peaksDir: string): void {
  const games = recordedGames(dbPath, recDir).filter((g) => existsSync(join(peaksDir, `${g.matchId}.json`)) && existsSync(join(cacheDir, `${g.matchId}.json`)))
  const prepared = games.map((g) => {
    const c = JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8'))
    const det = new Map<number, Detection[]>(c.det)
    const al = alignRead(det, c.size, c.guess, g.timeline, null)
    const pk = JSON.parse(readFileSync(join(peaksDir, `${g.matchId}.json`), 'utf8')) as { step: number; peaks: Array<[number, Peak[]]> }
    // Only the wards placed while the video runs (a recording can stop before the end of the game).
    const lastSec = Math.max(...pk.peaks.map(([q]) => q))
    return { g, c, det, al, pk, truth: truthWards(g).filter((w) => w.t + al.offset <= lastSec - 15) }
  }).filter((x) => x.al.a)
  console.log(`${prepared.length} aligned games, ${prepared.reduce((a, x) => a + x.truth.length, 0)} truth wards`)
  const ths = (process.env.THS ?? '0.5,0.7,0.85,0.95').split(',').map(Number)
  const holds = (process.env.HOLDS ?? '3,6,10').split(',').map(Number)
  const unders = (process.env.UNDERS ?? '0,0.85').split(',').map(Number)
  const nmsPx = Number(process.env.NMS ?? 7), link = Number(process.env.LINK ?? 6)
  const APPEAR = process.env.APPEAR === '1', LO = Number(process.env.LO ?? 0.5), PRE = Number(process.env.PRE ?? 0.5), BEFORE = Number(process.env.BEFORE ?? 8), GONE = Number(process.env.GONE ?? 8)
  // One place per ward: a peak gives way to a stronger one within nmsPx (the scan keeps peaks 4 px apart).
  const nms = (list: Peak[]) => { const out: Peak[] = []; for (const p of [...list].sort((a, b) => b[2] - a[2])) if (!out.some((q) => Math.abs(q[0] - p[0]) <= nmsPx && Math.abs(q[1] - p[1]) <= nmsPx)) out.push(p); return out }
  for (const th of ths) for (const hold of holds) for (const under of unders) {
    let truthN = 0, found = 0, found5 = 0, events = 0, typeOk = 0
    const lags: number[] = []
    const own: Record<string, [number, number]> = { sure: [0, 0], probable: [0, 0], uncertain: [0, 0] }
    for (const { g, c, det, al, pk, truth } of prepared) {
      const toCand = (p: Peak): WardCandidate => { const k = [p[3], p[4], p[5]]; return { x: p[0], y: p[1], kind: WARD_KINDS[k.indexOf(Math.max(...k))], score: p[2] } }
      const cand = new Map<number, WardCandidate[]>()
      if (APPEAR) {
        // Appearance rule: a place starts when P ≥ th now and over the next seconds while it stayed under PRE over the
        // BEFORE seconds; it then lasts while P ≥ LO (gaps under a champion's icon or up to GONE s are bridged).
        const byS = new Map<number, Peak[]>(pk.peaks.map(([s, l]) => [s, nms(l.filter((p) => p[2] >= LO))]))
        const near = (s: number, x: number, y: number) => Math.max(0, ...(byS.get(s) ?? []).filter((q) => Math.abs(q[0] - x) <= link && Math.abs(q[1] - y) <= link).map((q) => q[2]))
        const covered = (s: number, x: number, y: number) => (det.get(s) ?? []).some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 <= (c.champR + 4) ** 2)
        const open: Array<{ x: number; y: number; last: number; pts: Array<[number, Peak]> }> = []
        const done: typeof open = []
        const secs = [...byS.keys()].sort((a, b) => a - b)
        for (const s of secs) {
          const list = byS.get(s)!
          const used = new Set<Peak>()
          for (const t of open) {
            const p = list.find((q) => !used.has(q) && Math.abs(q[0] - t.x) <= link && Math.abs(q[1] - t.y) <= link)
            if (p) { used.add(p); t.pts.push([s, p]); t.last = s }
          }
          for (const p of list) {
            if (used.has(p) || p[2] < th) continue
            let pre = 0
            for (let q = s - BEFORE; q < s; q++) pre = Math.max(pre, near(q, p[0], p[1]))
            if (pre >= PRE) continue
            const next = [1, 2, 3].map((k) => near(s + k, p[0], p[1])).sort((a, b) => a - b)[1]
            if (next < th * 0.9) continue
            open.push({ x: p[0], y: p[1], last: s, pts: [[s, p]] })
          }
          for (let i = open.length - 1; i >= 0; i--) {
            const t = open[i]
            if (s - t.last <= GONE) continue
            let free = 0
            for (let q = t.last + 1; q <= s; q++) if (!covered(q, t.x, t.y)) free++
            if (free > GONE || s - t.last > 60) { done.push(t); open.splice(i, 1) }
          }
        }
        for (const t of [...done, ...open]) for (const [s, p] of t.pts) for (let q = 0; q < pk.step; q++) cand.set(s + q, [...(cand.get(s + q) ?? []), toCand(p)])
      } else for (const [s, list] of pk.peaks) {
        const keep = nms(list.filter((p) => p[2] >= th)).map(toCand)
        // Stepped scans: the peaks stand for the seconds up to the next scan.
        for (let q = 0; q < pk.step; q++) cand.set(s + q, keep)
      }
      const evs = wardEvents(cand, det, al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: hold, underChampionShare: under, typeBy: 'vote', goneSec: 8, linkPx: link })
      const m = matchWards(evs, truth, { before: 3, after: 10, radius: 1500 })
      truthN += truth.length; found += m.pairs.length; events += evs.length
      for (const p of m.pairs) {
        const lag = p.event.fromSec - p.truth.t
        lags.push(lag)
        if (lag <= 5) found5++
        if (p.event.kind === p.truth.kind) typeOk++
        const o = own[p.event.ownerConfidence]; o[1]++; if (p.event.owner === p.truth.creator) o[0]++
      }
    }
    const ownTxt = Object.entries(own).map(([k, [ok, n]]) => `${k} ${pct(ok, n)} (n ${n})`).join(', ')
    console.log(`P≥${th} hold ${hold} under×${under}: found ${pct(found, truthN)}, ≤5 s ${pct(found5, truthN)}, places ${(events / truthN).toFixed(2)}×, type ${pct(typeOk, found)}, lag p50 ${quantile(lags, 0.5)} p90 ${quantile(lags, 0.9)} s | placer ${ownTxt}`)
  }
}

if (mode === 'scan') void scan(a4, a5)
else if (mode === 'sweep') sweep(a4)
else throw new Error('usage: eval-ward-net.ts scan|sweep …')
