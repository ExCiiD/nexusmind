/**
 * Rules of the team session sheets (03/12, docs/moteur/RAPPORT_03-12_fiches_session.md): the lane prio by the median
 * line, the enemy jungle camps taken, and how each death reads (alone, in a fight, an ally near, uncertain).
 *
 * Pure: reads the shared ledger track (ledgerCore.ts) of a Match-V5 + Timeline-V5 pair, positions with their confidence
 * radius (positionTrack.ts). Computed once when the timeline summary is extracted (desktop, raw timeline at hand); the
 * summary is stored and the web reads it as it is.
 */
import { OUTER_TURRETS, dist, inBaseBox, laneOf, nearestCamp, territoryOf, type Point, type TeamId } from './geometry'
import { POSITION_SPEC, type PositionEstimate } from './positionTrack'
import type { LedgerTrack } from './ledgerCore'

export const SESSION_SHEET_SPEC = {
  prio: {
    /** The prio is read in this window before the objective's reference time. */
    windowSec: 60,
    /** A laner holds the prio after this long, in a row, beyond the median line of his lane (user rule, 03/12). */
    holdSec: 7,
    /** Position samples (s). */
    stepSec: 1,
    /** No wave before this: the window never starts earlier. */
    firstWaveSec: 90,
  },
  deaths: {
    /** An ally this close to the death can help (≈ 6 s at 480 u/s). */
    allyRadius: 3000,
    /** No ally in range during this long before the death. */
    aloneSec: 10,
    stepSec: 1,
    /** A champion kill involving an ally of the victim in [death − before, death + after], this close: a fight. */
    fightBeforeSec: 15, fightAfterSec: 5, fightRadius: 3000,
    /** The rule before 03/12, kept for the calibration and the fallback of older summaries. */
    oldRadius: 2500,
  },
  /** Numbers around an objective (03/12, RAPPORT_03-12_minimap_contexte.md § 5). */
  context: {
    /** In range of the pit: ~11 s at 480 u/s, a player this close joins the fight of the objective (10-20 s). */
    reachRadius: 5500,
    /** « Opposite »: nearer the other pit than this one, and at least this far from this one (pits 7 770 apart). */
    awayMin: 6000,
    /** Backed: at least this many more of them in range than of us. */
    backedMargin: 2,
  },
  camps: {
    /** A sample this close to an enemy camp's centre is in the enemy jungle even inside a lane corridor (raptors). */
    campRadius: 1200,
    sampleSec: 5,
  },
} as const

/**
 * Jungle CS of one camp (jungleMinionsKilled): every camp counts 4 since 2024 (patch 14.1), the scuttle crab 4 as well.
 * Checked on the cache (scripts/calibrate-session-sheets.ts § A): the junglers' counts at 2:00-4:00 are multiples of 4.
 */
export const JUNGLE_CS_PER_CAMP = 4

export type Lane = 'TOP' | 'MID' | 'BOT'

/**
 * Depth of `p` past the median line of `lane` seen from `team`: the signed distance to the perpendicular bisector of
 * the lane's two outer turrets, positive on the enemy turret's side. Fixed for the whole game (the first turrets).
 */
export function medianLineDepth(p: Point, lane: Lane, team: TeamId): number {
  const own = OUTER_TURRETS[team][lane], foe = OUTER_TURRETS[team === 100 ? 200 : 100][lane]
  const mx = (own.x + foe.x) / 2, my = (own.y + foe.y) / 2
  const len = dist(own, foe)
  return ((p.x - mx) * (foe.x - own.x) + (p.y - my) * (foe.y - own.y)) / len
}

/** 3 = surely beyond the line (the whole confidence disc), 2 = estimated beyond with a zone-precise radius, 1 = estimated beyond, 0 = not. */
export type LineLevel = 0 | 1 | 2 | 3
export function lineLevel(e: PositionEstimate | null, lane: Lane, team: TeamId): LineLevel {
  if (!e || e.kind === 'dead' || laneOf(e.pos) !== lane) return 0
  const d = medianLineDepth(e.pos, lane, team)
  if (d <= 0) return 0
  if (d - e.radius > 0) return 3
  return e.radius <= POSITION_SPEC.zoneRadius ? 2 : 1
}

export interface LineHold {
  /** Best level held for `holdSec` in a row (0 = none). */
  level: LineLevel
  holder: number | null
  /** Length of that stretch (s) and when it ended (ms). */
  holdSec: number
  endMs: number
  /** Some laner of the team was readable (zone-precise, dead or in base) at least once in the window. */
  readable: boolean
}

/**
 * The longest stretch, at each level, where one of `ids` stood beyond the median line of `lane`, sampled every
 * `stepSec` over [fromMs, toMs]; the best level held for at least `holdSec`. `est` reads a position with its radius.
 */
export function lineHold(est: (id: number, ms: number) => PositionEstimate | null, ids: number[], lane: Lane, team: TeamId, fromMs: number, toMs: number, P = SESSION_SHEET_SPEC.prio): LineHold {
  const out: LineHold = { level: 0, holder: null, holdSec: 0, endMs: 0, readable: false }
  const step = P.stepSec * 1000
  for (const id of ids) {
    const runs: Array<{ start: number | null; best: number; end: number }> = [0, 1, 2, 3].map(() => ({ start: null, best: 0, end: 0 }))
    const close = (L: number, t: number) => {
      const r = runs[L]
      if (r.start == null) return
      const len = (t - r.start) / 1000
      if (len >= r.best) { r.best = len; r.end = t }
      r.start = null
    }
    for (let t = fromMs; t <= toMs; t += step) {
      const e = est(id, t)
      if (e && (e.kind === 'dead' || e.radius <= POSITION_SPEC.zoneRadius)) out.readable = true
      const lv = lineLevel(e, lane, team)
      for (let L = 1; L <= 3; L++) {
        if (lv >= L) { if (runs[L].start == null) runs[L].start = t } else close(L, t)
      }
    }
    for (let L = 1; L <= 3; L++) close(L, toMs + step)
    for (let L = 3; L >= 1; L--) {
      if (runs[L].best < P.holdSec) continue
      const better = L > out.level || (L === out.level && runs[L].end > out.endMs)
      if (better) { out.level = L as LineLevel; out.holder = id; out.holdSec = runs[L].best; out.endMs = runs[L].end }
      break
    }
  }
  return out
}

// ── Enemy jungle camps ─────────────────────────────────────────────────────────────────────────────────────────

const MAP_SIDE: Record<TeamId, 'blue' | 'red'> = { 100: 'blue', 200: 'red' }

/** In the jungle of the team facing `team`: its half of the jungle, or within campRadius of one of its camps. */
export function inEnemyJungle(p: Point, team: TeamId): boolean {
  const c = nearestCamp(p)
  if (c.d <= SESSION_SHEET_SPEC.camps.campRadius) return c.side !== MAP_SIDE[team]
  return laneOf(p) === 'JUNGLE' && territoryOf(p, team) === 'enemy'
}

/**
 * Per minute i (index = frame), the jungle CS `pid` gained between frames i−1 and i while in the enemy jungle: the gain
 * times the share of the 5 s position samples of that minute spent there (zone-precise samples; the best estimate when
 * none is). Index 0 is 0.
 */
export function enemyJungleCsSeries(tr: LedgerTrack, pid: number, team: TeamId): number[] {
  const out: number[] = [0]
  const step = SESSION_SHEET_SPEC.camps.sampleSec * 1000
  for (let i = 1; i < tr.frames.length; i++) {
    const gain = (Number(tr.pframe(i, pid)?.jungleMinionsKilled) || 0) - (Number(tr.pframe(i - 1, pid)?.jungleMinionsKilled) || 0)
    if (gain <= 0) { out.push(0); continue }
    const t0 = tr.clock.ts(i - 1), t1 = tr.clock.ts(i)
    let sure = 0, sureIn = 0, any = 0, anyIn = 0
    for (let t = t0 + step; t <= t1; t += step) {
      const e = tr.posInfoAt(pid, t)
      if (!e || e.kind === 'dead') continue
      const inside = inEnemyJungle(e.pos, team)
      any++; if (inside) anyIn++
      if (e.radius <= POSITION_SPEC.zoneRadius) { sure++; if (inside) sureIn++ }
    }
    const share = sure > 0 ? sureIn / sure : any > 0 ? anyIn / any : 0
    out.push(Math.round(gain * share * 10) / 10)
  }
  return out
}

/** Enemy jungle CS of a per-minute series (enemyJungleCsSeries) over [fromMs, toMs], a minute's gain spread evenly over it. */
export function enemyJungleCsIn(series: readonly number[], fromMs: number, toMs: number): number {
  let cs = 0
  for (let i = 1; i < series.length; i++) {
    const a = (i - 1) * 60_000, b = i * 60_000
    const overlap = Math.max(0, Math.min(b, toMs) - Math.max(a, fromMs))
    if (overlap > 0) cs += series[i] * (overlap / 60_000)
  }
  return cs
}

/** CS and camps (rounded) of the enemy jungle taken by `pid` over [fromMs, toMs]. */
export function enemyCampsTaken(tr: LedgerTrack, pid: number, team: TeamId, fromMs: number, toMs: number): { cs: number; camps: number } {
  const cs = enemyJungleCsIn(enemyJungleCsSeries(tr, pid, team), fromMs, toMs)
  return { cs: Math.round(cs * 10) / 10, camps: Math.round(cs / JUNGLE_CS_PER_CAMP) }
}

// ── Deaths ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** alone: no ally surely in range for 10 s; fight: an ally took part in a kill around it; ally-near; uncertain. */
export type DeathReason = 'alone' | 'fight' | 'ally-near' | 'uncertain'
export interface DeathRead {
  /** Exact game time of the death (ms) and the victim. */
  t: number
  pid: number
  read: DeathReason
  /** Best estimate of the nearest living ally over the 10 s before (units), null when none was placed. */
  nearest: number | null
  /** The rule before 03/12 said « isolated » (calibration only, not stored). */
  oldIsolated?: boolean
}

/** An ally of the victim (not the victim) took part in a champion kill in [t − before, t + after], within fightRadius of `pos`. */
export function inFight(kills: Array<{ t: number; killer: number; victim: number; assists: number[]; x: number | null; y: number | null }>, victim: number, allies: readonly number[], t: number, pos: Point, D = SESSION_SHEET_SPEC.deaths): boolean {
  return kills.some((k) => k.t >= t - D.fightBeforeSec * 1000 && k.t <= t + D.fightAfterSec * 1000 && k.x != null && k.y != null
    && Math.hypot(k.x - pos.x, k.y - pos.y) <= D.fightRadius
    && [k.victim, k.killer, ...k.assists].some((id) => id !== victim && allies.includes(id)))
}

/** How each death of `team` reads (report § 3.2), in the order of the timeline. */
export function deathReads(tr: LedgerTrack, team: TeamId, D = SESSION_SHEET_SPEC.deaths): DeathRead[] {
  const allies = tr.parts.filter((p) => p.teamId === team).map((p) => p.participantId as number)
  const kills = tr.kills.map((k) => ({
    t: k.timestamp as number, killer: Number(k.killerId) || 0, victim: k.victimId as number, assists: (k.assistingParticipantIds ?? []) as number[],
    x: typeof k.position?.x === 'number' ? k.position.x : null, y: typeof k.position?.y === 'number' ? k.position.y : null,
  }))
  const out: DeathRead[] = []
  for (const k of kills) {
    if (!allies.includes(k.victim)) continue
    if (k.x == null || k.y == null) { out.push({ t: k.t, pid: k.victim, read: 'uncertain', nearest: null }); continue }
    const pos = { x: k.x, y: k.y }
    let near = false, unsure = false, nearest: number | null = null
    for (let s = k.t - D.aloneSec * 1000; s <= k.t; s += D.stepSec * 1000) {
      for (const a of allies) {
        if (a === k.victim || tr.deadAt(a, s)) continue
        const e = tr.posInfoAt(a, s)
        if (!e) { unsure = true; continue }
        if (e.radius <= POSITION_SPEC.zoneRadius && inBaseBox(e.pos, team)) continue
        const d = dist(e.pos, pos)
        if (nearest == null || d < nearest) nearest = d
        if (d <= D.allyRadius) near = true
        else if (d - e.radius <= D.allyRadius) unsure = true
      }
    }
    // The rule before 03/12: no living ally within 2 500 on the straight line between snapshots, at the death itself.
    const oldIsolated = !allies.some((a) => {
      if (a === k.victim || tr.deadAt(a, k.t)) return false
      const p = tr.posLinearAt(a, k.t)
      return !!p && dist(p, pos) <= D.oldRadius
    })
    const read: DeathReason = inFight(kills, k.victim, allies, k.t, pos, D) ? 'fight' : near ? 'ally-near' : unsure ? 'uncertain' : 'alone'
    out.push({ t: k.t, pid: k.victim, read, nearest: nearest == null ? null : Math.round(nearest), oldIsolated })
  }
  return out
}

