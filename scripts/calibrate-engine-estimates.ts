/**
 * Audit of the engine's estimates (02/12, docs/moteur/RAPPORT_02-12_precision_positions.md § 7), read-only, on a COPY of
 * the cache. Usage: npx tsx scripts/calibrate-engine-estimates.ts <db copy>
 * A. Level at a death: the minute snapshot before it vs the LEVEL_UP events (exact).
 * B. Respawn timers: snapshots taken while the engine thinks a champion is dead, far from its body = alive already.
 * C. Gold / XP at a time between snapshots: the last snapshot (floor) vs the straight line between both (holdout).
 * D. Team state (who is ahead, ±1 000 g): how often floor and the line disagree with the truth at a snapshot.
 * E. Role attribution: Riot's teamPosition vs the lane the champion stands in 3:00-10:00, and Smite for the jungle.
 * F. After the fixes (02/12): the respawn check with the exact level, how often a call becomes « uncertain » (team state at
 *    each ward, deaths alone, roams and ganks). `--old` replays the old positions (every one trusted).
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { dist, laneOf, FOUNTAIN } from '../src/lib/microReview/geometry'
import { deathTimerSec } from '../src/lib/microReview/gameClock'
import { teamCall } from '../src/lib/microReview/timelineState'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'
import { roamLedger } from '../src/lib/microReview/roamLedger'
import { gankLedger } from '../src/lib/microReview/gankLedger'
import { OLD, useOldPositions } from './lib/oldPositions'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-engine-estimates.ts <db copy>')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : NaN }
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')

let games = 0
const lvl = { n: 0, wrong: 0, timerErr: [] as number[] }
const resp = { inside: 0, aliveEarly: 0, earlyBy: [] as number[], deadFar: [] as number[] }
const gold = { floor: [] as number[], line: [] as number[], xpFloor: [] as number[], xpLine: [] as number[] }
const ahead = { n: 0, floorWrong: 0, lineWrong: 0, floorUnsure: 0 }
const role = { n: 0, missing: 0, laneMismatch: 0, jungleNoSmite: 0, smiteNotJungle: 0, examples: [] as string[] }
const after = { teamAtWard: new Map<string, number>(), teamAtWardOld: new Map<string, number>(), deaths: new Map<string, number>(), roams: new Map<string, number>(), ganks: new Map<string, number>(), respInside: 0, respFar: 0 }
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
const ROLE_LANE: Record<string, string> = { TOP: 'TOP', MIDDLE: 'MID', BOTTOM: 'BOT', UTILITY: 'BOT' }

for (const g of cachedCurrentGames(path)) {
  const built = buildLedgerTrack(g.match, g.timeline)
  if (!built) continue
  const tr = OLD ? useOldPositions(built) : built
  games++
  const frames = tr.frames
  // A. level from LEVEL_UP events
  const ups = new Map<number, number[]>()
  for (const e of tr.events) if (e.type === 'LEVEL_UP' && e.participantId > 0) ups.set(e.participantId, [...(ups.get(e.participantId) ?? []), e.timestamp])
  const levelAt = (id: number, ms: number) => 1 + (ups.get(id) ?? []).filter((t) => t <= ms).length
  for (const k of tr.kills) {
    const v = k.victimId
    if (!(v > 0)) continue
    const snap = Number(tr.pframe(tr.clock.indexAt(k.timestamp), v)?.level) || 1
    const exact = levelAt(v, k.timestamp)
    lvl.n++
    if (snap !== exact) { lvl.wrong++; lvl.timerErr.push(Math.abs(deathTimerSec(exact, k.timestamp / 60000) - deathTimerSec(snap, k.timestamp / 60000))) }
  }
  // B. snapshots inside the computed dead window
  for (const [id, lives] of tr.lives) for (const d of lives) {
    for (let i = 1; i < frames.length; i++) {
      const ts = tr.clock.ts(i)
      if (ts <= d.ts + 1000 || ts >= d.respawn) continue
      const p = tr.pframe(i, id)?.position
      if (!p) continue
      resp.inside++
      const far = dist(p, d.pos)
      resp.deadFar.push(far)
      if (far > 1500) { resp.aliveEarly++; resp.earlyBy.push((d.respawn - ts) / 1000) }
    }
  }
  // C/D. holdout of snapshot i: floor = i−1, line = midpoint of i−1 and i+1
  for (let i = 2; i + 1 < frames.length; i++) {
    let tf = 0, tl = 0, tt = 0
    for (const p of tr.parts) {
      const id = p.participantId, s = p.teamId === 100 ? 1 : -1
      const a = tr.goldOf(i - 1, id), b = tr.goldOf(i, id), c = tr.goldOf(i + 1, id)
      gold.floor.push(Math.abs(a - b)); gold.line.push(Math.abs((a + c) / 2 - b))
      const xa = tr.xpOf(i - 1, id), xb = tr.xpOf(i, id), xc = tr.xpOf(i + 1, id)
      gold.xpFloor.push(Math.abs(xa - xb)); gold.xpLine.push(Math.abs((xa + xc) / 2 - xb))
      tf += s * a; tl += s * (a + c) / 2; tt += s * b
    }
    const cls = (x: number) => (x >= 1000 ? 1 : x <= -1000 ? -1 : 0)
    ahead.n++
    if (cls(tf) !== cls(tt)) ahead.floorWrong++
    if (cls(tl) !== cls(tt)) ahead.lineWrong++
  }
  // F. after the fixes
  for (const [id, lives] of tr.lives) for (const d of lives) for (let i = 1; i < frames.length; i++) {
    const ts = tr.clock.ts(i)
    if (ts <= d.ts + 1000 || ts >= d.respawn) continue
    const p = tr.pframe(i, id)?.position
    if (!p) continue
    after.respInside++
    if (dist(p, d.pos) > 1500) after.respFar++
  }
  for (const e of tr.events) {
    if (e.type !== 'WARD_PLACED' || !(e.creatorId > 0)) continue
    const team = tr.teamOf(e.creatorId)!
    const { gap, margin } = tr.state.teamGapAt(team, e.timestamp)
    bump(after.teamAtWard, teamCall(gap, margin, 1000))
    const i = tr.clock.indexAt(e.timestamp)
    const old = tr.parts.reduce((s2: number, p: any) => s2 + (p.teamId === team ? 1 : -1) * tr.goldOf(i, p.participantId), 0)
    bump(after.teamAtWardOld, teamCall(old, 0, 1000))
  }
  for (const team of [100, 200] as const) for (const d of objectiveRules(g.match, g.timeline, team, tr)?.wincon.deaths ?? []) bump(after.deaths, d.kind)
  for (const p of tr.parts) {
    try { for (const r of roamLedger(g.match, g.timeline, p.participantId, undefined as any, tr)?.entries ?? []) bump(after.roams, r.confidence ?? '?') } catch { /* role without a roam ledger */ }
    if (tr.positionOf(p) === 'JUNGLE') try { for (const k of gankLedger(g.match, g.timeline, p.participantId, undefined as any, tr)?.entries ?? []) bump(after.ganks, k.confidence ?? '?') } catch { /* no gank ledger */ }
  }
  // E. role attribution
  for (const p of g.match.info.participants) {
    const id = p.participantId, pos = p.teamPosition || ''
    role.n++
    if (!pos) { role.missing++; continue }
    const smite = p.summoner1Id === 11 || p.summoner2Id === 11
    if (pos === 'JUNGLE' && !smite) role.jungleNoSmite++
    if (pos !== 'JUNGLE' && smite) role.smiteNotJungle++
    if (ROLE_LANE[pos]) {
      const lanes = new Map<string, number>()
      for (let i = 3; i <= Math.min(10, frames.length - 1); i++) { const q2 = tr.pframe(i, id)?.position; if (q2 && dist(q2, FOUNTAIN[p.teamId as 100 | 200]) > 3000) { const l = laneOf(q2); lanes.set(l, (lanes.get(l) ?? 0) + 1) } }
      const top = [...lanes.entries()].sort((a, b) => b[1] - a[1])[0]
      if (top && top[0] !== ROLE_LANE[pos] && top[1] >= 4) { role.laneMismatch++; if (role.examples.length < 8) role.examples.push(`${g.matchId} pid ${id} ${p.championName} ${pos} stood in ${top[0]} ${top[1]}/8`) }
    }
  }
}
console.log(`games ${games}`)
console.log(`A. level at death from the snapshot before it: wrong in ${pct(lvl.wrong, lvl.n)} of ${lvl.n} deaths; respawn timer off by p50 ${q(lvl.timerErr, 0.5)} s, p90 ${q(lvl.timerErr, 0.9)} s when wrong`)
console.log(`B. snapshots inside the computed dead window: ${resp.inside}; far (>1500) from the body: ${pct(resp.aliveEarly, resp.inside)} (alive earlier than computed by up to p50 ${q(resp.earlyBy, 0.5)} s, p90 ${q(resp.earlyBy, 0.9)} s); distance to the body p50 ${q(resp.deadFar, 0.5)}`)
console.log(`C. gold 60 s off a snapshot: last snapshot p50 ${q(gold.floor, 0.5)} p90 ${q(gold.floor, 0.9)} | straight line p50 ${q(gold.line, 0.5)} p90 ${q(gold.line, 0.9)} (per player)`)
console.log(`   XP: last snapshot p50 ${q(gold.xpFloor, 0.5)} p90 ${q(gold.xpFloor, 0.9)} | straight line p50 ${q(gold.xpLine, 0.5)} p90 ${q(gold.xpLine, 0.9)}`)
console.log(`D. who is ahead (team ±1 000 g) at 60 s from a snapshot: last snapshot wrong ${pct(ahead.floorWrong, ahead.n)}, straight line wrong ${pct(ahead.lineWrong, ahead.n)} (n=${ahead.n})`)
console.log(`E. roles: ${role.n} players, teamPosition missing ${pct(role.missing, role.n)}; laner standing mostly in another lane 3:00-10:00 ${pct(role.laneMismatch, role.n)}; JUNGLE without Smite ${role.jungleNoSmite}; Smite not JUNGLE ${role.smiteNotJungle}`)
for (const e of role.examples) console.log('   ' + e)

const show = (m: Map<string, number>) => { const n = [...m.values()].reduce((a, b) => a + b, 0); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, n)}`).join(', ') + ` (n=${n})` }
console.log(`F. ${OLD ? 'OLD positions' : 'after the fixes'}`)
console.log(`   snapshots inside the dead window far from the body (alive already): ${pct(after.respFar, after.respInside)} of ${after.respInside}`)
console.log(`   team state at each ward (±1 000 g): now ${show(after.teamAtWard)} | last snapshot, no margin: ${show(after.teamAtWardOld)}`)
console.log(`   deaths of ours around the win conditions: ${show(after.deaths)}`)
console.log(`   roams: ${show(after.roams)} | ganks: ${show(after.ganks)}`)
