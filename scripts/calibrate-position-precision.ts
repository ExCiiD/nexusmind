/**
 * Calibration of the position estimate (02/12, docs/moteur/RAPPORT_02-12_precision_positions.md), read-only, on a COPY of
 * the cache. Usage: npx tsx scripts/calibrate-position-precision.ts <db copy> [--speed=480]
 * Holdout test: a snapshot is removed and estimated back from what is left, (a) the snapshots only (the old straight
 * line), (b) every anchor of the timeline. The error against the removed snapshot, and whether the confidence radius held.
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { dist } from '../src/lib/microReview/geometry'
import { POSITION_SPEC, buildAnchors, estimateFromAnchors, type Anchor } from '../src/lib/microReview/positionTrack'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-position-precision.ts <db copy>')
const speed = Number(process.argv.find((a) => a.startsWith('--speed='))?.slice(8)) || POSITION_SPEC.speed
const spec = { ...POSITION_SPEC, speed }
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : NaN }
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')

interface Acc { cells: Map<string, number[]>; pairs: Array<[number, number]>; err: number[]; rad: number[]; covered: number; byGap: Map<string, number[]>; byRad: Map<string, { n: number; covered: number; err: number[] }> }
const acc = (): Acc => ({ cells: new Map(), pairs: [], err: [], rad: [], covered: 0, byGap: new Map(), byRad: new Map() })
const old = acc(), now = acc(), oldMid = acc(), nowMid = acc()
const gapB = (g: number) => (g <= 2 ? '0-2s' : g <= 5 ? '2-5s' : g <= 10 ? '5-10s' : g <= 20 ? '10-20s' : g <= 40 ? '20-40s' : '40s+')
const radB = (r: number) => (r <= 1470 ? '<=1470' : r <= 3700 ? '<=3700' : r <= 7000 ? '<=7000' : '>7000')
const kinds = new Map<string, number>()
const BOUND = [1500, 3000, 6000, 10000, Infinity], SPREAD = [1000, 3000, 6000, Infinity]
const bin = (x: number, edges: number[]) => edges.findIndex((e) => x <= e)
function cell(A: Acc, e: { bound: number; spread?: number; kind: string }, err: number) {
  if (e.spread == null) return
  const k = `${bin(e.bound, BOUND)}:${bin(e.spread, SPREAD)}`
  A.cells.set(k, [...(A.cells.get(k) ?? []), err])
}
let games = 0
/** Radii the real readings get: the placer of each ward, every player every 5 s of each prio window (W of an objective). */
const prod = { ward: { old: [] as number[], now: [] as number[] }, prio: { old: [] as number[], now: [] as number[] } }
for (const g of cachedCurrentGames(path)) {
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  games++
  const frameTs = (i: number) => tr.clock.ts(i)
  const lifeOf = (id: number, ms: number) => {
    const ls = tr.lives.get(id) ?? []
    let start = 0, end = Infinity
    for (const d of ls) { if (d.respawn <= ms) start = Math.max(start, d.respawn); if (d.ts >= ms) end = Math.min(end, d.ts) }
    return { start, end }
  }
  const all = buildAnchors(tr.frames, frameTs, tr.events, tr.lives, tr.teamOf, { spec })
  for (const list of all.values()) for (const a of list) kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1)
  for (let i = 1; i + 1 < tr.frames.length; i++) {
    const ms = frameTs(i)
    for (const p of tr.parts) {
      const id = p.participantId
      const truth = tr.pframe(i, id)?.position
      if (!truth || tr.deadAt(id, ms)) continue
      const { start, end } = lifeOf(id, ms)
      const drop = (a: Anchor) => a.kind === 'frame' && a.ts === ms
      const oldList = (all.get(id) ?? []).filter((a) => !drop(a) && (a.kind === 'frame' || a.kind === 'death' || a.kind === 'respawn'))
      const newList = (all.get(id) ?? []).filter((a) => !drop(a))
      for (const [A, list] of [[old, oldList], [now, newList]] as const) {
        const e = estimateFromAnchors(list, ms, start, end, spec)
        if (!e) continue
        const err = dist(e.pos, truth)
        A.err.push(err); A.rad.push(e.radius); A.pairs.push([err, e.bound]); cell(A, e, err); if (err <= e.radius) A.covered++
        const gb = gapB(e.gapSec); A.byGap.set(gb, [...(A.byGap.get(gb) ?? []), err])
        const rb = radB(e.radius); const s = A.byRad.get(rb) ?? { n: 0, covered: 0, err: [] }; s.n++; if (err <= e.radius) s.covered++; s.err.push(err); A.byRad.set(rb, s)
      }
    }
  }
  const isOld = (a: Anchor) => a.kind === 'frame' || a.kind === 'death' || a.kind === 'respawn'
  const radiusAt = (id: number, ms: number, old: boolean): number | null => {
    if (tr.deadAt(id, ms)) return null
    const { start, end } = lifeOf(id, ms)
    const list = all.get(id) ?? []
    return estimateFromAnchors(old ? list.filter(isOld) : list, ms, start, end, spec)?.radius ?? null
  }
  for (const e of tr.events) {
    if (e.type !== 'WARD_PLACED' || !(e.creatorId > 0) || e.wardType === 'UNDEFINED') continue
    const o = radiusAt(e.creatorId, e.timestamp, true), n = radiusAt(e.creatorId, e.timestamp, false)
    if (o != null && n != null) { prod.ward.old.push(o); prod.ward.now.push(n) }
  }
  for (const ob of objectiveRules(g.match, g.timeline, 100, tr)?.objectives ?? []) {
    if (!ob.window) continue
    for (let t = ob.window[0]; t <= ob.window[1]; t += 5) for (const p of tr.parts) {
      const o = radiusAt(p.participantId, t * 1000, true), n = radiusAt(p.participantId, t * 1000, false)
      if (o != null && n != null) { prod.prio.old.push(o); prod.prio.now.push(n) }
    }
  }
  // Mid-minute truth: the killer of a multikill / first blood stands at the event's position (p90 320). Hold every anchor
  // of that killer within 1 s out and estimate it back, with the real snapshots 0-60 s away.
  for (const e of tr.events) {
    if (e.type !== 'CHAMPION_SPECIAL_KILL' || !e.position || !(e.killerId > 0)) continue
    const id = e.killerId, ms = e.timestamp
    if (tr.deadAt(id, ms)) continue
    const { start, end } = lifeOf(id, ms)
    const keep = (a: Anchor) => Math.abs(a.ts - ms) > 1000
    const oldList = (all.get(id) ?? []).filter((a) => keep(a) && (a.kind === 'frame' || a.kind === 'death' || a.kind === 'respawn'))
    const newList = (all.get(id) ?? []).filter(keep)
    for (const [A, list] of [[oldMid, oldList], [nowMid, newList]] as const) {
      const est = estimateFromAnchors(list, ms, start, end, spec)
      if (!est) continue
      const err = dist(est.pos, e.position)
      A.err.push(err); A.rad.push(est.radius); A.pairs.push([err, est.bound]); cell(A, est, err); if (err <= est.radius) A.covered++
      const gb = gapB(est.gapSec); A.byGap.set(gb, [...(A.byGap.get(gb) ?? []), err])
      const rb = radB(est.radius); const s = A.byRad.get(rb) ?? { n: 0, covered: 0, err: [] }; s.n++; if (err <= est.radius) s.covered++; s.err.push(err); A.byRad.set(rb, s)
    }
  }
}
console.log(`games ${games}, speed ${speed} u/s; anchors: ${[...kinds.entries()].map(([k, v]) => `${k}=${v}`).join(' ')}`)
for (const [name, A] of [['HOLDOUT snapshot, 60 s from both: snapshots only (old)', old], ['HOLDOUT snapshot: all anchors (new)', now], ['MID-MINUTE (special kills): snapshots only (old)', oldMid], ['MID-MINUTE: all anchors (new)', nowMid]] as const) {
  console.log(`\n== ${name}: n=${A.err.length} error p50 ${q(A.err, 0.5)} p75 ${q(A.err, 0.75)} p90 ${q(A.err, 0.9)}; radius p50 ${q(A.rad, 0.5)}; radius held ${pct(A.covered, A.err.length)}`)
  console.log(`   error <=1470 ${pct(A.err.filter((x) => x <= 1470).length, A.err.length)}, <=3700 ${pct(A.err.filter((x) => x <= 3700).length, A.err.length)}`)
  for (const k of ['0-2s', '2-5s', '5-10s', '10-20s', '20-40s', '40s+']) { const v = A.byGap.get(k); if (v) console.log(`   nearest anchor ${k.padEnd(6)} n=${String(v.length).padStart(6)} error p50 ${q(v, 0.5)} p90 ${q(v, 0.9)}`) }
  for (const k of ['<=1470', '<=3700', '<=7000', '>7000']) { const s = A.byRad.get(k); if (s) console.log(`   radius ${k.padEnd(7)} n=${String(s.n).padStart(6)} (${pct(s.n, A.err.length)}) held ${pct(s.covered, s.n)} error p50 ${q(s.err, 0.5)} p90 ${q(s.err, 0.9)}`) }
}

console.log('\n== Confidence radius = k x the worst case (POSITION_SPEC.confidence = ' + POSITION_SPEC.confidence + '): held (should be ~90 %), share <=1470 / <=3700')
for (const k of [0.3, 0.35, 0.4, 0.45, 0.5, 0.6]) {
  const line = [['holdout', now], ['mid-minute', nowMid]].map(([n, A]: any) => { const P = A.pairs as Array<[number, number]>; const held = P.filter(([e, r]) => e <= k * r).length; const s1 = P.filter(([, r]) => k * r <= 1470); const s2 = P.filter(([, r]) => k * r <= 3700); return `${n} held ${pct(held, P.length)} | <=1470 ${pct(s1.length, P.length)} (held ${pct(s1.filter(([e, r]) => e <= k * r).length, s1.length)}) | <=3700 ${pct(s2.length, P.length)}` })
  console.log(`k=${k}: ${line.join('  ||  ')}`)
}

console.log('\n== Empirical p90 error by worst case (rows) and distance between the two anchors (columns), two-sided estimates')
for (const [name, A] of [['holdout', now], ['mid-minute', nowMid]] as const) {
  console.log(name + ' | spread <=1000 | <=3000 | <=6000 | >6000')
  BOUND.forEach((b, i) => console.log(`  bound <=${b} | ${SPREAD.map((_, j) => { const v = A.cells.get(`${i}:${j}`) ?? []; return v.length >= 30 ? `p90 ${q(v, 0.9)} (n ${v.length})` : '-' }).join(' | ')}`))
}

console.log('\n== Real readings: share whose confidence radius is <= 1470 (spot) / <= 3700 (zone)')
for (const [name, P] of [['wards (placer at placement)', prod.ward], ['prio windows (every player, every 5 s)', prod.prio]] as const) {
  const share = (xs: number[], r: number) => pct(xs.filter((x) => x <= r).length, xs.length)
  console.log(`${name}: n=${P.now.length} | snapshots only <=1470 ${share(P.old, 1470)} <=3700 ${share(P.old, 3700)} radius p50 ${q(P.old, 0.5)} | all anchors <=1470 ${share(P.now, 1470)} <=3700 ${share(P.now, 3700)} radius p50 ${q(P.now, 0.5)}`)
}
