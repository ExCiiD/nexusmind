/**
 * Calibration of the ward reads (02/12, docs/moteur/RAPPORT_02-12_wards_crossmap.md), read-only, on a COPY of the cache.
 * Usage: npx tsx scripts/calibrate-ward-reads.ts <db copy>
 * 1. How far is a placer's estimated position from the truth? Riot gives no ward position: we test the ledger's estimate
 *    on the minute snapshots it does know (the position between two snapshots, 60 s from each, against the real one).
 * 2. The ward classes on 16.x games, and what follows them (objective taken, play won).
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { OLD, useOldPositions } from './lib/oldPositions'
import { dist } from '../src/lib/microReview/geometry'
import { WARD_SPEC, wardReads } from '../src/lib/microReview/wardReads'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-ward-reads.ts <db copy>')
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : NaN }

const err60: number[] = [], err30: number[] = []
let wards = 0, games = 0
const zone = { dragon: 0, baron: 0, other: 0, uncertain: 0 }, stance = { offensive: 0, defensive: 0, neutral: 0, uncertain: 0 }, precision = { spot: 0, zone: 0, uncertain: 0 }, deep = { offensive: 0, defensive: 0 }
let setup = 0, bad = 0
const objSetup = { with: [0, 0], without: [0, 0] }
const badPlay = { n: 0, lost: 0 }, goodPlay = { n: 0, lost: 0 }
for (const g of cachedCurrentGames(path)) {
  const built = buildLedgerTrack(g.match, g.timeline)
  const tr = built && OLD ? useOldPositions(built) : built
  if (!tr) continue
  games++
  const frames = g.timeline.info.frames
  // 1. Snapshot test: frame i against the straight line between frames i−1 and i+1 (60 s from each).
  for (let i = 1; i + 1 < frames.length; i++) for (const p of tr.parts) {
    const id = String(p.participantId)
    const a = frames[i - 1].participantFrames?.[id]?.position, b = frames[i].participantFrames?.[id]?.position, c = frames[i + 1].participantFrames?.[id]?.position
    if (!a || !b || !c) continue
    err60.push(dist(b, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }))
    err30.push(dist(b, { x: (3 * b.x + c.x) / 4 + (a.x - b.x) * 0, y: (3 * b.y + c.y) / 4 }) ) // 15 s off a snapshot, straight to the next
  }
  const rules = { 100: objectiveRules(g.match, g.timeline, 100, tr), 200: objectiveRules(g.match, g.timeline, 200, tr) } as const
  const reads = wardReads(g.match, g.timeline, { track: tr, rules })
  if (!reads) continue
  for (const r of reads) {
    wards++; zone[r.zone]++; stance[r.stance]++; precision[r.precision]++; if (r.deep) deep[r.deep]++; if (r.setupFor) setup++; if (r.bad) bad++
  }
  // Objectives: did the team that took it (or not) have setup wards in its perimeter in the minute before?
  for (const team of [100, 200] as const) for (const o of rules[team]?.objectives ?? []) {
    if (o.kind === 'grubs' || o.blocked === 'garbage') continue
    const had = reads.some((r) => r.team === team && r.setupFor && r.setupFor.atSec === Math.round(o.atSec) && r.setupFor.kind === o.kind)
    const b = had ? objSetup.with : objSetup.without; b[0]++; if (o.ours) b[1]++
  }
  // Bad wards: did the placer's team lose the play (objective / tower to them, or more deaths than kills in the fight)?
  for (const r of reads) {
    if (!r.bad && !(r.tSec > 0)) continue
    const at = r.bad?.atSec
    if (at == null) continue
    const objLost = (rules[r.team]?.objectives ?? []).some((o) => Math.abs(o.atSec - at) <= 2 && !o.ours)
    const towerLost = tr.events.some((e: any) => e.type === 'BUILDING_KILL' && Math.abs(e.timestamp / 1000 - at) <= 2 && e.teamId === r.team)
    const ks = tr.kills.filter((k: any) => k.timestamp / 1000 >= at && k.timestamp / 1000 <= at + WARD_SPEC.fightGapSec)
    const fightLost = ks.filter((k: any) => tr.teamOf(k.victimId) === r.team).length > ks.filter((k: any) => tr.teamOf(k.killerId) === r.team).length
    badPlay.n++; if (objLost || towerLost || fightLost) badPlay.lost++
  }
  void goodPlay
}
console.log(`games ${games}, wards ${wards} (${(wards / Math.max(1, games)).toFixed(1)} per game)`)
console.log(`position estimate, snapshot test: 60 s from both snapshots median ${q(err60, 0.5)} p75 ${q(err60, 0.75)} p90 ${q(err60, 0.9)} units; spot radius ${WARD_SPEC.spotRadius}, ward cast range ~600`)
console.log(`precision (02/12 confidence radius): spot ${pct(precision.spot, wards)} zone ${pct(precision.zone, wards)} uncertain ${pct(precision.uncertain, wards)}`)
console.log(`zones: dragon ${pct(zone.dragon, wards)} baron ${pct(zone.baron, wards)} other ${pct(zone.other, wards)} uncertain ${pct(zone.uncertain, wards)}`)
console.log(`stance: offensive ${pct(stance.offensive, wards)} defensive ${pct(stance.defensive, wards)} neutral ${pct(stance.neutral, wards)}; deep offensive ${pct(deep.offensive, wards)} defensive ${pct(deep.defensive, wards)}`)
console.log(`setup wards ${pct(setup, wards)}; objectives with a team setup ward: n=${objSetup.with[0]} taken ${pct(objSetup.with[1], objSetup.with[0])} | without n=${objSetup.without[0]} taken ${pct(objSetup.without[1], objSetup.without[0])}`)
console.log(`bad wards ${pct(bad, wards)} (${(bad / Math.max(1, games)).toFixed(1)} per game); the play that followed was lost by the placer's team ${pct(badPlay.lost, badPlay.n)}`)
void err30
