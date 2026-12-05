/**
 * Review of the tempo criteria (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md § « Critères : revue »), read-only, on a COPY
 * of the cache. Usage: npx tsx scripts/calibrate-tempo.ts <db copy>
 * For each criterion (the user's and the candidates), per role: its mean, how wide its uncertainty is, and how it
 * separates the winners from the losers of the same games (Cohen's d: 0.2 small, 0.5 medium, 0.8 large).
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { nearOf } from '../src/lib/microReview/positionTrack'
import type { TeamId } from '../src/lib/microReview/geometry'
import { LANE_ZONES, TEMPO_SPEC, ownLaneOf, probeZone, tempoOfGame, tempoZoneOf as zoneOf, type OwnLane, type TempoSample } from '../src/lib/microReview/tempoCalculator'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-tempo.ts <db copy>')
const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
type Zone = ReturnType<typeof zoneOf>
/** The four zone criteria as the user first gave them (every role; « another lane » left the calculator on 05/12, P3). */
function zonePredicate(k: 'river' | 'enemyJungle' | 'offLane' | 'otherLane', lane: OwnLane | null, jungler: boolean): ((z: Zone) => boolean) | null {
  switch (k) {
    case 'river': return (z) => z === 'top-river' || z === 'bot-river'
    case 'enemyJungle': return (z) => z === 'enemy-jungle'
    case 'offLane': return lane ? (z) => z !== 'own-base' && z !== lane : null
    case 'otherLane': return lane ? (z) => LANE_ZONES.includes(z) && z !== lane : jungler ? (z) => LANE_ZONES.includes(z) : null
  }
}
type Role = (typeof ROLES)[number]
const STEP = TEMPO_SPEC.stepSec

/** role → metric → [values of winners, values of losers] */
const data = new Map<string, Map<string, [number[], number[]]>>()
const put = (role: string, metric: string, win: boolean, v: number | null | undefined) => {
  if (v == null || !Number.isFinite(v)) return
  const m = data.get(role) ?? new Map<string, [number[], number[]]>()
  data.set(role, m)
  const pair = m.get(metric) ?? [[], []]
  m.set(metric, pair)
  pair[win ? 0 : 1].push(v)
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN)
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)) }
const cohen = (a: number[], b: number[]) => { const s = Math.sqrt((sd(a) ** 2 + sd(b) ** 2) / 2); return s > 0 ? (mean(a) - mean(b)) / s : 0 }

const productive = (s: TempoSample) => s.cls === 'resource' || s.cls === 'combat'
const out = (s: TempoSample) => s.cls !== 'down' && s.cls !== 'base'

let games = 0
for (const g of cachedCurrentGames(path)) {
  if (g.match?.metadata?.dataVersion === 'lcu') continue
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr || tr.parts.length !== 10 || tr.clock.endMs < 15 * 60_000) continue
  games++
  const elites = tr.events.filter((e) => e.type === 'ELITE_MONSTER_KILL' && e.position)
  for (const p of tr.parts) {
    const role = tr.positionOf(p) as Role
    if (!ROLES.includes(role)) continue
    const win = !!p.win, pid = p.participantId as number, team = p.teamId as number
    let samples: readonly TempoSample[] = []
    const t = tempoOfGame(tr, pid, { onSamples: (s) => { samples = s } })
    if (!t) continue
    const add = (metric: string, v: number | null | undefined) => put(role, metric, win, v)

    // ── The user's criteria ──
    // Whole game, every 5 s, with the range of the confidence disc (the reading reviewed in § 7.3).
    {
      const lane0 = ownLaneOf(role), jungler0 = role === 'JUNGLE'
      const alive = samples.filter((s) => s.cls !== 'down' && s.est && zoneOf(s.est.pos, team as TeamId) !== 'own-base')
      for (const k of ['river', 'enemyJungle', 'offLane', 'otherLane'] as const) {
        const pred = zonePredicate(k, lane0, jungler0)
        if (!pred || alive.length === 0) continue
        let v = 0, lo = 0, hi = 0
        for (const s of alive) { const z = probeZone(s.est!, team as TeamId, pred); if (z.value) v++; if (z.sure) lo++; if (z.possible) hi++ }
        add(`${k} share`, v / alive.length)
        add(`${k} range width (share)`, (hi - lo) / alive.length)
      }
      const w = t.activity.windowSec
      add('deadTempo share', w ? t.activity.seconds.idle / w : null)
      add('deadTempo range width (share)', w ? (t.activity.idleUncertainSec + t.activity.silentAssumedSec) / w : null)
    }
    const a = t.activity
    add('silent share', a.windowSec ? a.seconds.silent / a.windowSec : null)
    add('resource share', a.windowSec ? a.seconds.resource / a.windowSec : null)
    add('combat share', a.windowSec ? a.seconds.combat / a.windowSec : null)
    add('down share (of the game from 1:30)', a.seconds.down / Math.max(1, t.durationSec - TEMPO_SPEC.activeStartSec))
    add('base share', a.seconds.base / Math.max(1, t.durationSec - TEMPO_SPEC.activeStartSec))

    // The four zones in the laning phase only (1:30-14:00), with the share of samples whose zone is sure.
    const lane = ownLaneOf(role), jungler = role === 'JUNGLE'
    const early = samples.filter((s) => s.ms >= 90_000 && s.ms < 840_000 && s.cls !== 'down' && s.est && zoneOf(s.est.pos, team as TeamId) !== 'own-base')
    if (early.length >= 60) for (const k of ['river', 'enemyJungle', 'offLane', 'otherLane'] as const) {
      const pred = zonePredicate(k, lane, jungler)
      if (!pred) continue
      let v = 0, settled = 0
      for (const s of early) { const z = probeZone(s.est!, team as TeamId, pred); if (z.value) v++; if (z.sure || !z.possible) settled++ }
      add(`${k} share before 14:00`, v / early.length)
      add(`${k} before 14:00: samples settled`, settled / early.length)
    }
    // The same before 14:00 on the exact snapshots only (one per minute, minutes 2-13, alive, out of base): no estimate.
    {
      const pts: Array<{ x: number; y: number }> = []
      for (let m = 2; m <= 13 && m < tr.clock.last; m++) {
        const pos = tr.pframe(m, pid)?.position
        if (pos && !tr.deadAt(pid, m * 60_000) && zoneOf(pos, team as TeamId) !== 'own-base') pts.push(pos)
      }
      if (pts.length >= 8) for (const k of ['river', 'enemyJungle', 'offLane', 'otherLane'] as const) {
        const pred = zonePredicate(k, lane, jungler)
        if (pred) add(`${k} share before 14:00, snapshots only`, pts.filter((q) => pred(zoneOf(q, team as TeamId))).length / pts.length)
      }
    }
    // ── Candidates ──
    // Productive share by phase (resource + combat, of the time alive out of base).
    for (const [name, from, to] of [['1:30-14:00', 90, 840], ['14:00-25:00', 840, 1500], ['25:00+', 1500, Infinity]] as const) {
      const ss = samples.filter((s) => s.ms >= from * 1000 && s.ms < to * 1000 && out(s))
      if (ss.length >= 24) add(`productive share ${name}`, ss.filter(productive).length / ss.length)
    }
    // Gaps between two resources: runs alive, out of base, with no resource (combat included in the gap's end).
    const gaps: number[] = []
    let run = 0
    for (const s of samples) {
      if (s.ms < 90_000) continue
      if (out(s) && !productive(s)) run += STEP
      else { if (run > 0) gaps.push(run); run = 0 }
    }
    if (gaps.length) { add('gap between resources, mean (s)', mean(gaps)); add('gaps of 30 s+ per 10 min', gaps.filter((x) => x >= 30).length / (t.durationSec / 600)) }
    // Time back to a resource after a respawn and after a recall (a base run not preceded by a death).
    const afterDeath: number[] = [], afterBack: number[] = []
    for (let i = 1; i < samples.length; i++) {
      if (samples[i - 1].cls !== 'base' || samples[i].cls === 'base' || samples[i].cls === 'down') continue
      let j = i - 1
      while (j >= 0 && samples[j].cls === 'base') j--
      const fromDeath = j >= 0 && samples[j].cls === 'down'
      let k = i
      while (k < samples.length && !productive(samples[k]) && samples[k].cls !== 'down' && samples[k].cls !== 'base') k++
      if (k >= samples.length || !productive(samples[k])) continue
      ;(fromDeath ? afterDeath : afterBack).push((samples[k].ms - samples[i].ms) / 1000)
    }
    if (afterDeath.length) add('respawn → next resource (s)', mean(afterDeath))
    if (afterBack.length) add('recall → next resource (s)', mean(afterBack))
    add('recalls per 10 min', afterBack.length / (t.durationSec / 600))
    if (afterBack.length + afterDeath.length >= 4) add('resets that follow a death (share)', afterDeath.length / (afterBack.length + afterDeath.length))
    // Presence at the epic monsters: at the kill and 30 s before it (three states).
    let at = 0, atUnknown = 0, before = 0, beforeUnknown = 0, n = 0, oursTaken = 0, oursPresent = 0
    for (const e of elites) {
      if (tr.deadAt(pid, e.timestamp)) continue
      n++
      const now = nearOf(tr.posInfoAt(pid, e.timestamp), e.position, TEMPO_SPEC.objective.radius)
      const early = tr.deadAt(pid, e.timestamp - 30_000) ? false : nearOf(tr.posInfoAt(pid, e.timestamp - 30_000), e.position, TEMPO_SPEC.objective.radius)
      if (now === true) at++; else if (now === undefined) atUnknown++
      if (early === true) before++; else if (early === undefined) beforeUnknown++
      if (Number(e.killerTeamId ?? tr.teamOf(e.killerId)) === team) { oursTaken++; if (now === true) oursPresent++ }
    }
    if (n >= 3) {
      add('at the epic monster when it falls (sure)', at / n)
      add('… not settled', atUnknown / n)
      add('at the pit 30 s before (sure)', before / n)
      add('… 30 s before, not settled', beforeUnknown / n)
    }
    // Jungle CS against the opposing jungler at 10 and 15 min, and the enemy jungle share (junglers).
    if (role === 'JUNGLE') {
      const opp = tr.parts.find((x: any) => x.teamId !== team && tr.positionOf(x) === 'JUNGLE')
      if (opp) for (const m of [10, 15]) {
        const jg = (id: number) => Number(tr.pframe(m, id)?.jungleMinionsKilled) || 0
        add(`jungle CS diff @${m}`, jg(pid) - jg(opp.participantId))
      }
    }
  }
}

console.log(`games ${games} (Riot, 15 min+); per role and criterion: mean | winners | losers | Cohen d (winners − losers) | n`)
for (const role of ROLES) {
  console.log(`\n== ${role} ==`)
  const m = data.get(role)
  if (!m) continue
  for (const [metric, [w, l]] of m) {
    const all = [...w, ...l]
    const f = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3))
    console.log(`${metric.padEnd(40)} ${f(mean(all)).padStart(8)} | ${f(mean(w)).padStart(8)} | ${f(mean(l)).padStart(8)} | d ${cohen(w, l).toFixed(2).padStart(5)} | ${all.length}`)
  }
}
