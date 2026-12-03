/**
 * Which features separate the true wards from the false places (03/12, RAPPORT_03-12_minimap_contexte.md § 3), on the
 * cache of calibrate-minimap-wards.ts. Read-only. Usage:
 *   npx tsx scripts/minimap-ward-features.ts <db copy> <recordings dir> <cache dir> <set: learned|cdragon>
 * Builds the events at a low threshold, matches them with match-v5, and prints the quantiles of each feature for the
 * matched events (true wards) and for the others (false places).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WARD_SPEC, wardEvents, type WardCandidate, type WardEvent } from './lib/minimapWards'
import type { Detection, PixelMap } from '../electron/main/minimap/minimapCore'
import { alignRead, matchWards, quantile, recordedGames, truthWards } from './lib/wardCalib'

const [dbPath, recDir, cacheDir, setArg] = process.argv.slice(2)
const set = (setArg ?? 'learned') as 'learned' | 'cdragon'
const games = recordedGames(dbPath, recDir)
const caches = games.map((g) => ({ g, c: existsSync(join(cacheDir, `${g.matchId}.json`)) ? JSON.parse(readFileSync(join(cacheDir, `${g.matchId}.json`), 'utf8')) : null })).filter((x) => x.c)
let fallback: PixelMap | null = null, fbErr = Infinity
for (const { g, c } of caches) { const r = alignRead(new Map(c.det), c.size, c.guess, g.timeline, null); if (r.a && r.a.medianErr < fbErr) { fbErr = r.a.medianErr; fallback = r.map } }

type Feat = Record<string, number>
const featsTrue: Feat[] = [], featsFalse: Feat[] = []
for (const { g, c } of caches) {
  const al = alignRead(new Map(c.det), c.size, c.guess, g.timeline, fallback)
  const cand = new Map<number, WardCandidate[]>(c.cands[set])
  const evs = wardEvents(cand, new Map<number, Detection[]>(c.det), al.map, al.offset, g.allies, c.champR, { ...WARD_SPEC, holdSec: 10, typeBy: 'vote' })
  const m = matchWards(evs, truthWards(g), { before: 3, after: 30, radius: 2000 })
  const trueSet = new Set<WardEvent>(m.pairs.map((p) => p.event))
  // Per event: the candidates of its place over its life.
  for (const e of evs) {
    const pts: WardCandidate[] = []
    const from = e.fromSec + al.offset, to = (e.toSec ?? e.fromSec + 600) + al.offset
    for (let s = from; s <= to; s++) for (const x of cand.get(s) ?? []) if (Math.abs(x.x - e.px!.x) <= 4 && Math.abs(x.y - e.px!.y) <= 4) pts.push(x)
    const med = (xs: number[]) => quantile(xs, 0.5)
    const f: Feat = {
      life: (e.toSec ?? 9999) - e.fromSec,
      presence: pts.length / Math.max(1, to - from + 1),
      score: med(pts.map((p) => p.score)),
      scoreMax: Math.max(...pts.map((p) => p.score)),
      w: med(pts.map((p) => p.w ?? 0)), h: med(pts.map((p) => p.h ?? 0)),
      lum: med(pts.map((p) => p.lum ?? 0)),
      covered: e.covered ? 1 : 0,
      ownerDist: e.ownerDist ?? 9999,
    }
    ;(trueSet.has(e) ? featsTrue : featsFalse).push(f)
  }
}
console.log(`set ${set}: true events ${featsTrue.length}, false events ${featsFalse.length}`)
for (const k of Object.keys(featsTrue[0] ?? {})) {
  const t = featsTrue.map((f) => f[k]), fl = featsFalse.map((f) => f[k])
  console.log(`${k.padEnd(9)} true p10 ${quantile(t, 0.1)} p50 ${quantile(t, 0.5)} p90 ${quantile(t, 0.9)} | false p10 ${quantile(fl, 0.1)} p50 ${quantile(fl, 0.5)} p90 ${quantile(fl, 0.9)}`)
}
