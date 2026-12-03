/**
 * Calibration of the wards read on the minimap (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 3), read-only:
 * the recorded Riot games of a COPY of the cache, where match-v5 gives the truth (WARD_PLACED: placer, time, type).
 *   npx tsx scripts/calibrate-minimap-wards.ts <db copy> <recordings dir> <champion icons dir> <learned templates dir> <cache dir> [--eval-only]
 * Phase A reads each video once (ffmpeg, 1 frame per second): champion detections, ward candidates with the
 * CommunityDragon icons and with the templates learned from the recordings (scripts/minimap-ward-templates.ts), the
 * luminance of the ring around each candidate and the darkest look of every block (the fog). Phase B builds the ward
 * events for a grid of filters and measures them against the Chief's thresholds (03/12): found ≥ 80 % with a delay
 * p90 ≤ 5 s, events ≤ 1.5 × the true wards, type right ≥ 80 %. Nothing else is written; no network.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import {
  MINIMAP_SPEC, candidatesOf, changeMap, detectFrame, locateSquare, makeTemplate, medianFrame,
  type Detection, type IconTemplate, type PixelMap, type Rgb,
} from '../electron/main/minimap/minimapCore'
import { decodeIcon, probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import {
  VisionMap, WARD_SPEC, decodeIconRgba, makeLearnedTemplate, makeWardTemplate, wardCandidates, wardEvents,
  type WardCandidate, type WardKind, type WardSpec, type WardTemplate,
} from './lib/minimapWards'
import { alignRead, matchWards, offsetGuessOf, pct, quantile, recordedGames, truthWards, type RecordedGame } from './lib/wardCalib'

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const evalOnly = process.argv.includes('--eval-only')
const [dbPath, recDir, iconsDir, learnedDir, cacheDir] = args
if (!dbPath || !recDir || !iconsDir || !learnedDir || !cacheDir) throw new Error('usage: calibrate-minimap-wards.ts <db copy> <recordings dir> <champion icons dir> <learned dir> <cache dir> [--eval-only]')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const CDRAGON: Array<[WardKind, string]> = [
  ['stealth', 'minimap_ward_green_full.png'], ['stealth', 'minimap_ward_green_low.png'], ['control', 'minimap_ward_pink_friendly.png'], ['farsight', 'minimap_ward_blue_full.png'],
]
const LEARNED_RADIUS = 6

interface Cached {
  matchId: string; guess: number; size: number; champR: number
  det: Array<[number, Detection[]]>
  cands: Record<'cdragon' | 'learned', Array<[number, WardCandidate[]]>>
  /** The darkest luminance of each 4 × 4 block (VisionMap.floor), rounded. */
  floor: number[]
}

async function readGame(g: RecordedGame, learned: WardTemplate[]): Promise<Cached | null> {
  const guess = offsetGuessOf(g.file, g.match)
  const probe = await probeVideo(ffmpeg, g.file)
  if (!probe) return null
  if (!Number.isFinite(probe.durationSec)) probe.durationSec = Math.max(0, guess) + Number(g.match.info.gameDuration) + 60
  const H = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * H) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, H)
  const common = { ffmpeg, file: g.file, height: H, hwaccel: true }
  const loc: Rgb[] = []
  await readFrames({ ...common, fromSec: Math.max(0, guess + 240), durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: H - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')
  if (!sq) return null
  const crop = { x: W - C + sq.x, y: H - C + sq.y, w: sq.size, h: sq.size }
  const radii: number[] = []
  for (let r = Math.round(sq.size * MINIMAP_SPEC.iconRadiusShare[0]); r <= Math.round(sq.size * MINIMAP_SPEC.iconRadiusShare[1]); r++) radii.push(r)
  const champAt = new Map<number, IconTemplate[]>()
  for (const r of radii) {
    const list: IconTemplate[] = []
    for (const p of g.match.info.participants) {
      const f = join(iconsDir, `${p.championName}.png`)
      if (!existsSync(f)) continue
      const img = await decodeIcon(ffmpeg, f, 2 * r)
      if (img) list.push(makeTemplate(p.participantId, img, r))
    }
    champAt.set(r, list)
  }
  const cdragon: WardTemplate[] = []
  for (const [kind, name] of CDRAGON) { const img = await decodeIconRgba(ffmpeg, join('src/assets/game-icons/minimap', name), 10); if (img) cdragon.push(makeWardTemplate(kind, img)) }
  const prime: Rgb[] = []
  await readFrames({ ...common, fromSec: Math.max(0, guess + 120), durationSec: 90, crop, onFrame: (f) => { prime.push(f) } }).done
  let bg = medianFrame(prime.filter((_, i) => i % 3 === 0))
  let champR = radii[0], bestS = -1
  for (const r of radii) {
    if (!champAt.get(r)!.length) continue
    let sc = 0, n = 0
    for (let i = 0; i < prime.length; i += 7) for (const d of detectFrame(prime[i], candidatesOf(prime[i], bg, r), champAt.get(r)!, { ...MINIMAP_SPEC, minScore: 0.5 }).sort((a, b) => b.score - a.score).slice(0, 4)) { sc += d.score; n++ }
    if (n && sc / n > bestS) { bestS = sc / n; champR = r }
  }
  const det: Array<[number, Detection[]]> = []
  const cands: Cached['cands'] = { cdragon: [], learned: [] }
  const vision = new VisionMap(sq.size, sq.size)
  const reservoir = prime.filter((_, i) => i % 4 === 0)
  await readFrames({
    ...common, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, i) => {
      vision.update(f)
      const ds = champAt.get(champR)!.length ? detectFrame(f, candidatesOf(f, bg, champR), champAt.get(champR)!) : []
      if (ds.length) det.push([i, ds])
      const a = wardCandidates(f, cdragon, WARD_SPEC, 0.35, vision)
      if (a.length) cands.cdragon.push([i, a])
      const b = learned.length ? wardCandidates(f, learned, WARD_SPEC, 0.35, vision) : []
      if (b.length) cands.learned.push([i, b])
      if (i % 4 === 0) { reservoir.push(f); if (reservoir.length > 31) reservoir.shift() }
      if (i % 60 === 59 && reservoir.length >= 15) bg = medianFrame(reservoir)
    },
  }).done
  return { matchId: g.matchId, guess, size: sq.size, champR, det, cands, floor: Array.from(vision.floor, (v) => Math.round(v)) }
}

async function learnedTemplates(): Promise<WardTemplate[]> {
  const out: WardTemplate[] = []
  for (const kind of ['stealth', 'control', 'farsight'] as WardKind[]) {
    const f = join(learnedDir, `ward_${kind}.png`)
    if (!existsSync(f)) continue
    const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    out.push(makeLearnedTemplate(kind, { w: info.width, h: info.height, data: new Uint8Array(data) }, LEARNED_RADIUS))
  }
  return out
}

// ── Phase B ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Filter { set: 'cdragon' | 'learned'; minScore: number; holdSec: number; litRatio: number; byVote: boolean }

function evaluate(games: RecordedGame[]): void {
  const caches = games.map((g) => ({ g, c: existsSync(join(cacheDir, `${g.matchId}.json`)) ? (JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8')) as Cached) : null }))
    .filter((x): x is { g: RecordedGame; c: Cached } => !!x.c)
  let fallback: PixelMap | null = null, fbErr = Infinity
  for (const { g, c } of caches) { const r = alignRead(new Map(c.det), c.size, c.guess, g.timeline, null); if (r.a && r.a.medianErr < fbErr) { fbErr = r.a.medianErr; fallback = r.map } }
  const prepared = caches.map(({ g, c }) => {
    const vision = new VisionMap(c.size, c.size)
    vision.floor.set(c.floor)
    return { g, c, al: alignRead(new Map(c.det), c.size, c.guess, g.timeline, fallback), truth: truthWards(g), vision }
  })
  const list = (k: string, d: string) => (process.env[k] ?? d).split(',')
  const filters: Filter[] = []
  for (const set of list('SETS', 'learned,cdragon') as Filter['set'][]) for (const minScore of list('SCORES', '0.6,0.7,0.8').map(Number))
    for (const holdSec of list('HOLDS', '10,20').map(Number)) for (const litRatio of list('LITS', '0,1.15,1.3').map(Number))
      for (const byVote of list('VOTE', '1,0').map((v) => v === '1')) filters.push({ set, minScore, holdSec, litRatio, byVote })
  console.log(`${caches.length} games, fallback map at ${Math.round(fbErr)} units`)
  const rows: Array<{ f: Filter; found5: number; found: number; truth: number; events: number; kindOk: number; lag90: number }> = []
  for (const f of filters) {
    let truthN = 0, found = 0, found5 = 0, events = 0, kindOk = 0
    const lags: number[] = []
    for (const { g, c, al, truth, vision } of prepared) {
      const cand = new Map<number, WardCandidate[]>()
      for (const [sec, l] of c.cands[f.set]) {
        // Track 1: a lit ring (above the place's fogged floor); track 2 lives in wardEvents (structures, holding).
        const keep = l.filter((x) => x.score >= f.minScore && (f.litRatio <= 0 || (x.lum ?? 0) >= f.litRatio * Math.max(1, vision.ring(x.x, x.y, vision.floor))))
        if (keep.length) cand.set(sec, keep)
      }
      const spec: WardSpec = { ...WARD_SPEC, holdSec: f.holdSec, typeBy: f.byVote ? 'vote' : 'shape' }
      const evs = wardEvents(cand, new Map(c.det), al.map, al.offset, g.allies, c.champR, spec)
      events += evs.length
      const m = matchWards(evs, truth, { before: 3, after: 30, radius: 2000 })
      truthN += truth.length
      found += m.pairs.length
      for (const p of m.pairs) {
        const lag = p.event.fromSec - p.truth.t
        lags.push(lag)
        if (lag <= 5) found5++
        if (p.event.kind === p.truth.kind) kindOk++
      }
    }
    rows.push({ f, found5, found, truth: truthN, events, kindOk, lag90: quantile(lags, 0.9) })
  }
  rows.sort((a, b) => b.found5 / b.truth - a.found5 / a.truth)
  const ok = (r: (typeof rows)[number]) => r.found5 / r.truth >= 0.8 && r.events <= 1.5 * r.truth && r.kindOk / Math.max(1, r.found) >= 0.8
  for (const r of rows.slice(0, Number(process.env.TOP ?? 30))) {
    console.log(`${r.f.set} score≥${r.f.minScore} hold ${r.f.holdSec} lit×${r.f.litRatio} type ${r.f.byVote ? 'vote' : 'shape'}: found ≤5 s ${pct(r.found5, r.truth)} (any ${pct(r.found, r.truth)}), events ${r.events} = ${(r.events / r.truth).toFixed(2)}× truth, type ok ${pct(r.kindOk, r.found)}, lag p90 ${r.lag90} s${ok(r) ? '  ✔ seuils' : ''}`)
  }
  const best = rows.filter((r) => r.events <= 1.5 * r.truth).sort((a, b) => b.found5 - a.found5)[0]
  if (best) console.log(`\nbest within 1.5× events: ${best.f.set} score≥${best.f.minScore} hold ${best.f.holdSec} lit×${best.f.litRatio} ${best.f.byVote ? 'vote' : 'shape'}: found ≤5 s ${pct(best.found5, best.truth)}, events ${(best.events / best.truth).toFixed(2)}×, type ${pct(best.kindOk, best.found)}, lag p90 ${best.lag90}`)
}

async function main(): Promise<void> {
  // LCU=1: the custom games too (read for the false places; they have no ward truth).
  const games = recordedGames(dbPath, recDir, { lcu: process.env.LCU === '1' })
  mkdirSync(cacheDir, { recursive: true })
  if (!evalOnly) {
    const learned = await learnedTemplates()
    console.log(`learned templates: ${learned.map((t) => t.kind).join(', ') || 'none'}`)
    for (const g of games) {
      const out = join(cacheDir, `${g.matchId}.json`)
      if (existsSync(out)) continue
      const t0 = Date.now()
      const c = await readGame(g, learned)
      if (c) writeFileSync(out, JSON.stringify(c))
      console.log(`read ${g.matchId} in ${Math.round((Date.now() - t0) / 1000)} s${c ? '' : ' (failed)'}`)
    }
  }
  evaluate(games)
}
void main()
