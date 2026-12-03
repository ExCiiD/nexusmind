/**
 * Calibration of the team session sheet rules (03/12, docs/moteur/RAPPORT_03-12_fiches_session.md), read-only, on a COPY
 * of the cache. Usage: npx tsx scripts/calibrate-session-sheets.ts <db copy>
 * A. Jungle CS of one camp (the step of jungleMinionsKilled), to turn a jungle CS gain into camps.
 * B. Enemy camps taken, estimated from the CS gains made in the enemy jungle, against Riot's own count
 *    (challenges.enemyJungleMonsterKills, whole game, per player).
 * C. The median line of a lane: how often the position estimate puts a laner on the wrong side of it, by distance to the
 *    nearest exact anchor (frames held out one at a time), and the share of the prio windows read « sure ».
 * D. Isolated deaths: old rule (no living ally within 2 500 on the straight line between snapshots) against the new one.
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { buildAnchors, estimateFromAnchors } from '../src/lib/microReview/positionTrack'
import { OUTER_TURRETS, dist, laneOf, type TeamId } from '../src/lib/microReview/geometry'
import { JUNGLE_CS_PER_CAMP, deathReads, enemyCampsTaken, medianLineDepth } from '../src/lib/microReview/sessionSheetRules'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-session-sheets.ts <db copy>')
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : NaN }

const jgAt: Record<number, Map<number, number>> = { 2: new Map(), 3: new Map(), 4: new Map() }
const campErr: number[] = [], campTruth: number[] = [], campEst: number[] = []
const sideBuckets = new Map<string, { n: number; wrong: number; sure: number; sureWrong: number }>()
let prioObjectives = 0, prioSure = 0, prioProbable = 0, prioNone = 0, prioUnknown = 0
const deaths = { n: 0, oldIso: 0, newIso: 0, fight: 0, near: 0, unknown: 0, oldIsoFight: 0 }
let games = 0
for (const g of cachedCurrentGames(path)) {
  if (g.match?.metadata?.dataVersion === 'lcu') continue
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  games++
  const frames = g.timeline.info.frames
  // A.
  for (const p of tr.parts) {
    if (tr.positionOf(p) !== 'JUNGLE') continue
    for (const m of [2, 3, 4]) {
      const v = Number(tr.pframe(m, p.participantId)?.jungleMinionsKilled) || 0
      jgAt[m].set(v, (jgAt[m].get(v) ?? 0) + 1)
    }
  }
  // B.
  for (const team of [100, 200] as TeamId[]) {
    for (const p of tr.parts.filter((x: any) => x.teamId === team)) {
      const truth = Number(p.challenges?.enemyJungleMonsterKills)
      if (!Number.isFinite(truth)) continue
      const est = enemyCampsTaken(tr, p.participantId, team, 0, (frames.length - 1) * 60_000).cs
      campTruth.push(truth); campEst.push(est); campErr.push(est - truth)
    }
  }
  // C. Hold each laner's snapshot out, estimate it, read the side of the median line.
  const lives = tr.lives
  for (let i = 3; i + 1 < frames.length && i <= 20; i++) {
    const ts = tr.clock.ts(i)
    for (const p of tr.parts) {
      const role = tr.positionOf(p)
      const lane = role === 'TOP' ? 'TOP' : role === 'MIDDLE' ? 'MID' : role === 'BOTTOM' || role === 'UTILITY' ? 'BOT' : null
      if (!lane || tr.deadAt(p.participantId, ts)) continue
      const truth = frames[i].participantFrames?.[String(p.participantId)]?.position
      if (!truth || laneOf(truth) !== lane) continue
      const anchors = buildAnchors(frames, tr.clock.ts, tr.events, lives, tr.teamOf, { exclude: (id, a) => id === p.participantId && a.kind === 'frame' && a.ts === ts })
      const own = lives.get(p.participantId)
      let start = 0, end = Infinity
      if (own) for (const d of own) { if (d.respawn <= ts && d.respawn > start) start = d.respawn; if (d.ts > ts && d.ts < end) end = d.ts }
      const e = estimateFromAnchors(anchors.get(p.participantId), ts, start, end)
      if (!e) continue
      const team = p.teamId as TeamId
      const real = medianLineDepth(truth, lane, team), est = medianLineDepth(e.pos, lane, team)
      const bucket = e.gapSec <= 2 ? '0-2 s' : e.gapSec <= 5 ? '2-5 s' : e.gapSec <= 10 ? '5-10 s' : e.gapSec <= 20 ? '10-20 s' : e.gapSec <= 40 ? '20-40 s' : '40-60 s'
      const b = sideBuckets.get(bucket) ?? { n: 0, wrong: 0, sure: 0, sureWrong: 0 }
      b.n++
      if ((real > 0) !== (est > 0)) b.wrong++
      if (Math.abs(est) > e.radius) { b.sure++; if ((real > 0) !== (est > 0)) b.sureWrong++ }
      sideBuckets.set(bucket, b)
    }
  }
  // C bis. The prio reads of the objectives (both sides of the game).
  const block = objectiveRules(g.match, g.timeline, 100, tr)
  for (const o of block?.objectives ?? []) {
    for (const l of [o.sideLane, o.mid]) {
      prioObjectives++
      if (l.proof === 'proven') prioSure++
      else if (l.proof === 'probable' || l.proof === 'suggested') prioProbable++
      else if (l.state === 'unknown') prioUnknown++
      else prioNone++
    }
  }
  // D.
  for (const team of [100, 200] as TeamId[]) {
    const reads = deathReads(tr, team)
    for (const r of reads) {
      deaths.n++
      if (r.oldIsolated) deaths.oldIso++
      if (r.read === 'alone') deaths.newIso++
      else if (r.read === 'fight') deaths.fight++
      else if (r.read === 'ally-near') deaths.near++
      else deaths.unknown++
      if (r.oldIsolated && r.read === 'fight') deaths.oldIsoFight++
    }
  }
}

console.log(`games ${games}`)
console.log('\nA. Jungler jungleMinionsKilled at 2:00 / 3:00 / 4:00 (value: count, top 8)')
for (const m of [2, 3, 4]) console.log(`  ${m}:00`, [...jgAt[m].entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([v, n]) => `${v}:${n}`).join('  '))
console.log(`  JUNGLE_CS_PER_CAMP = ${JUNGLE_CS_PER_CAMP}`)
console.log('\nB. Enemy jungle CS per player, estimate − Riot (whole game)')
console.log(`  n ${campErr.length}, truth median ${q(campTruth, 0.5)} p90 ${q(campTruth, 0.9)}, error p10 ${q(campErr, 0.1)} median ${q(campErr, 0.5)} p90 ${q(campErr, 0.9)}, |error| median ${q(campErr.map(Math.abs), 0.5)} p90 ${q(campErr.map(Math.abs), 0.9)}`)
const zeroTruth = campTruth.filter((t, i) => t === 0 && campEst[i] === 0).length
console.log(`  both 0: ${pct(zeroTruth, campTruth.filter((t) => t === 0).length)} of the players Riot says took none`)
console.log('\nC. Median line, side read on a held-out snapshot, by distance to the nearest anchor used')
for (const k of ['0-2 s', '2-5 s', '5-10 s', '10-20 s', '20-40 s', '40-60 s']) {
  const b = sideBuckets.get(k)
  if (b) console.log(`  ${k.padEnd(8)} n ${b.n}  wrong side ${pct(b.wrong, b.n)}  read sure ${pct(b.sure, b.n)}  wrong among sure ${pct(b.sureWrong, b.sure)}`)
}
console.log(`  prio reads (lane × objective): ${prioObjectives}, proven ${pct(prioSure, prioObjectives)}, probable/suggested ${pct(prioProbable, prioObjectives)}, nobody ${pct(prioNone, prioObjectives)}, unknown ${pct(prioUnknown, prioObjectives)}`)
console.log('\nD. Our deaths (both teams of every game)')
console.log(`  n ${deaths.n}; old rule isolated ${pct(deaths.oldIso, deaths.n)}; new: isolated ${pct(deaths.newIso, deaths.n)}, fight ${pct(deaths.fight, deaths.n)}, ally near ${pct(deaths.near, deaths.n)}, uncertain ${pct(deaths.unknown, deaths.n)}`)
console.log(`  old « isolated » that are the tail of a fight: ${pct(deaths.oldIsoFight, deaths.oldIso)}`)
void dist; void OUTER_TURRETS
