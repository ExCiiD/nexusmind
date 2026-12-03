/**
 * Ward or not, by the look of the place (03/12, RAPPORT_03-12_minimap_contexte.md § 3, after the user's remark: spell
 * objects — Teemo's mushrooms, Maokai's saplings, Jhin's traps — look like wards to the colour and template tests).
 * Read-only on a COPY of the cache. Usage:
 *   npx tsx scripts/minimap-ward-knn.ts <db copy> <recordings dir> <cache dir of calibrate-minimap-wards> <patch cache dir>
 * 1. Every ward place of a permissive detection (CommunityDragon templates, score ≥ 0.6, held 20 s) gets two 15 × 15 cuts
 *    of the video (5 and 12 s after it appears); on the Riot games it is labelled with match-v5 (a true ward appears
 *    0-10 s after a placement, within 1 500 of the placer; its type is the placement's).
 * 2. Each place is classified by its k nearest cuts of the OTHER games (correlation of the centre disc): ward or not, and
 *    the type. Measured against the Chief's thresholds (found ≤ 5 s ≥ 80 %, events ≤ 1.5 × wards, type ≥ 80 %).
 * 3. The custom games (no truth, spell objects of Teemo / Maokai / Jhin / Zyra / Caitlyn) are classified with every Riot
 *    cut: how many places are kept against the wards placed (end-of-game totals).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { MINIMAP_SPEC, changeMap, locateSquare, type Detection, type PixelMap, type Rgb } from '../electron/main/minimap/minimapCore'
import { probeVideo, readFrames } from '../electron/main/minimap/ffmpegFrames'
import { WARD_SPEC, wardEvents, type WardCandidate, type WardEvent, type WardKind } from './lib/minimapWards'
import { alignRead, matchWards, pct, quantile, recordedGames, truthWards, type RecordedGame } from './lib/wardCalib'

const [dbPath, recDir, cacheDir, patchDir] = process.argv.slice(2)
if (!dbPath || !recDir || !cacheDir || !patchDir) throw new Error('usage: minimap-ward-knn.ts <db copy> <recordings dir> <cache dir> <patch cache dir>')
const ffmpeg: string = createRequire(__filename)('ffmpeg-static')
const P = 15, H = 7, R = 6, LATER = [5, 12]
const K = Number(process.env.K ?? 7)

interface Place {
  fromSec: number; toSec: number | null; pos: { x: number; y: number }; label: 'ward' | 'other' | null; kind: WardKind | null; lag: number | null; cuts: string[]
  /** The placer read on the minimap, its confidence, and the true placer (match-v5) when matched. */
  owner: number | null; ownerConfidence: string; creator: number | null
}
interface GamePlaces { matchId: string; lcu: boolean; truth: number; placedEnd: number; places: Place[] }

async function cutsOf(file: string, wanted: Array<{ sec: number; x: number; y: number; i: number }>): Promise<Map<number, string[]>> {
  const probe = (await probeVideo(ffmpeg, file))!
  if (!Number.isFinite(probe.durationSec)) probe.durationSec = 3600
  const Hh = MINIMAP_SPEC.normHeight, W = Math.round((probe.w * Hh) / probe.h / 2) * 2, C = Math.min(MINIMAP_SPEC.cornerSize, W, Hh)
  const loc: Rgb[] = []
  await readFrames({ ffmpeg, file, height: Hh, fromSec: 400, durationSec: 360, fps: 1 / 6, crop: { x: W - C, y: Hh - C, w: C, h: C }, onFrame: (f) => { loc.push(f) } }).done
  const sq = locateSquare(changeMap(loc), C, C, 'right')!
  const crop = { x: W - C + sq.x, y: Hh - C + sq.y, w: sq.size, h: sq.size }
  const bySec = new Map<number, typeof wanted>()
  for (const w of wanted) bySec.set(w.sec, [...(bySec.get(w.sec) ?? []), w])
  const out = new Map<number, string[]>()
  await readFrames({
    ffmpeg, file, height: Hh, fromSec: 0, crop, spanSec: probe.durationSec,
    onFrame: (f, s) => {
      for (const w of bySec.get(s) ?? []) {
        const d = Buffer.alloc(P * P * 3)
        for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
          const sx = Math.min(f.w - 1, Math.max(0, w.x - H + x)), sy = Math.min(f.h - 1, Math.max(0, w.y - H + y))
          for (let ch = 0; ch < 3; ch++) d[(y * P + x) * 3 + ch] = f.data[(sy * f.w + sx) * 3 + ch]
        }
        out.set(w.i, [...(out.get(w.i) ?? []), d.toString('base64')])
      }
    },
  }).done
  return out
}

async function placesOf(g: RecordedGame, c: any, fallback: PixelMap | null): Promise<GamePlaces> {
  const al = alignRead(new Map(c.det), c.size, c.guess, g.timeline, fallback)
  const cand = new Map<number, WardCandidate[]>((c.cands.cdragon as Array<[number, WardCandidate[]]>).map(([s, l]) => [s, l.filter((x) => x.score >= 0.6)]))
  const evs = wardEvents(cand, new Map<number, Detection[]>(c.det), al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: 20 })
  const truth = truthWards(g)
  const lcu = g.match?.metadata?.dataVersion === 'lcu'
  const m = matchWards(evs, truth, { before: 3, after: 10, radius: 1500 })
  const lab = new Map<WardEvent, { kind: WardKind; lag: number; creator: number }>(m.pairs.map((p) => [p.event, { kind: p.truth.kind, lag: p.event.fromSec - p.truth.t, creator: p.truth.creator }]))
  const wanted = evs.flatMap((e, i) => LATER.map((k) => ({ sec: Math.round(e.fromSec + al.offset + k), x: e.px!.x, y: e.px!.y, i })))
  const cuts = await cutsOf(g.file, wanted)
  const placedEnd = g.match.info.participants.filter((p: any) => g.allies.includes(p.participantId)).reduce((n: number, p: any) => n + (p.wardsPlaced ?? 0), 0)
  return {
    matchId: g.matchId, lcu, truth: truth.length, placedEnd,
    places: evs.map((e, i) => ({
      fromSec: e.fromSec, toSec: e.toSec, pos: e.pos, label: lcu ? null : lab.has(e) ? 'ward' : 'other', kind: lab.get(e)?.kind ?? null, lag: lab.get(e)?.lag ?? null, cuts: cuts.get(i) ?? [],
      owner: e.owner, ownerConfidence: e.ownerConfidence, creator: lab.get(e)?.creator ?? null,
    })),
  }
}

// ── Similarity: zero-normalised correlation of the centre disc ──────────────────────────────────────────────────
const IDX: number[] = []
for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) if ((x - H) ** 2 + (y - H) ** 2 <= R * R) for (let ch = 0; ch < 3; ch++) IDX.push((y * P + x) * 3 + ch)
function vec(b64: string): Float32Array {
  const d = Buffer.from(b64, 'base64')
  const v = new Float32Array(IDX.length)
  let m = 0
  IDX.forEach((j, k) => { v[k] = d[j]; m += d[j] })
  m /= IDX.length
  let n = 0
  for (let k = 0; k < v.length; k++) { v[k] -= m; n += v[k] * v[k] }
  n = Math.sqrt(n) || 1
  for (let k = 0; k < v.length; k++) v[k] /= n
  return v
}
const dot = (a: Float32Array, b: Float32Array) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s }

interface Ref { game: string; label: 'ward' | 'other'; kind: WardKind | null; v: Float32Array[] }
function classify(p: Place, refs: Ref[], game: string): { ward: boolean; kind: WardKind | null; share: number } {
  const vs = p.cuts.map(vec)
  if (!vs.length) return { ward: false, kind: null, share: 0 }
  const sims: Array<{ s: number; r: Ref }> = []
  for (const r of refs) {
    if (r.game === game) continue
    let best = -1
    for (const a of vs) for (const b of r.v) { const s = dot(a, b); if (s > best) best = s }
    sims.push({ s: best, r })
  }
  sims.sort((a, b) => b.s - a.s)
  const top = sims.slice(0, K)
  const wards = top.filter((x) => x.r.label === 'ward')
  const share = wards.length / Math.max(1, top.length)
  const votes: Record<string, number> = {}
  for (const w of wards) if (w.r.kind) votes[w.r.kind] = (votes[w.r.kind] ?? 0) + 1
  const kind = (Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] as WardKind | undefined) ?? null
  return { ward: share >= Number(process.env.SHARE ?? 0.5), kind, share }
}

async function main(): Promise<void> {
  mkdirSync(patchDir, { recursive: true })
  const games = recordedGames(dbPath, recDir, { lcu: true })
  const caches = games.map((g) => ({ g, c: existsSync(join(cacheDir, `${g.matchId}.json`)) ? JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8')) : null })).filter((x) => x.c)
  let fallback: PixelMap | null = null, fb = Infinity
  for (const { g, c } of caches) { if (g.match?.metadata?.dataVersion === 'lcu') continue; const r = alignRead(new Map(c.det), c.size, c.guess, g.timeline, null); if (r.a && r.a.medianErr < fb) { fb = r.a.medianErr; fallback = r.map } }
  const all: GamePlaces[] = []
  for (const { g, c } of caches) {
    const f = join(patchDir, `${g.matchId}.json`)
    if (!existsSync(f)) { const t0 = Date.now(); writeFileSync(f, JSON.stringify(await placesOf(g, c, fallback))); console.log(`cut ${g.matchId} in ${Math.round((Date.now() - t0) / 1000)} s`) }
    all.push(JSON.parse(readFileSync(f, 'utf8')))
  }
  const refs: Ref[] = all.filter((g) => !g.lcu).flatMap((g) => g.places.filter((p) => p.label && p.cuts.length).map((p) => ({ game: g.matchId, label: p.label!, kind: p.kind, v: p.cuts.map(vec) })))
  console.log(`references: ${refs.filter((r) => r.label === 'ward').length} ward places, ${refs.filter((r) => r.label === 'other').length} other places (k = ${K})`)
  // Riot games, leave one game out: the share of ward neighbours of every place, once; then thresholds.
  const riot = all.filter((x) => !x.lcu)
  const scored = riot.flatMap((g) => g.places.map((p) => ({ p, c: classify(p, refs, g.matchId) })))
  const truthN = riot.reduce((n, g) => n + g.truth, 0)
  for (const th of (process.env.SHARES ?? '0.14,0.28,0.43,0.57').split(',').map(Number)) {
    let found5 = 0, found = 0, kept = 0, kindOk = 0
    const lags: number[] = []
    const owner: Record<string, [number, number]> = { sure: [0, 0], probable: [0, 0], uncertain: [0, 0] }
    for (const { p, c } of scored) {
      if (c.share < th) continue
      kept++
      if (p.label !== 'ward') continue
      found++; lags.push(p.lag!); if (p.lag! <= 5) found5++; if (c.kind === p.kind) kindOk++
      if (p.owner != null) { owner[p.ownerConfidence][0]++; if (p.owner === p.creator) owner[p.ownerConfidence][1]++ }
    }
    console.log(`share ≥ ${th}: found ${pct(found, truthN)}, found ≤ 5 s ${pct(found5, truthN)}; places kept ${kept} = ${(kept / truthN).toFixed(2)}× wards; type right ${pct(kindOk, found)}; lag p90 ${quantile(lags, 0.9)} s; placer ${Object.entries(owner).map(([k, [n, ok]]) => `${k} ${n}→${pct(ok, n)}`).join(' ')}`)
  }
  // What the detector can reach at all: the ward places among all places (before classification).
  const wardPlaces = scored.filter((x) => x.p.label === 'ward')
  console.log(`ceiling: ward places ${wardPlaces.length} of ${truthN} wards (${pct(wardPlaces.length, truthN)}), ≤ 5 s ${pct(wardPlaces.filter((x) => x.p.lag! <= 5).length, truthN)}`)
  const th = Number(process.env.SHARE ?? 0.28)
  for (const g of all.filter((x) => x.lcu)) {
    const keptG = g.places.filter((p) => classify(p, refs, g.matchId).share >= th).length
    console.log(`custom ${g.matchId}: places ${g.places.length} → kept ${keptG}; wards placed (end of game) ${g.placedEnd} → ${(keptG / Math.max(1, g.placedEnd)).toFixed(2)}×`)
  }
}
void main()
