/**
 * Rules of the team session sheets (03/12, docs/moteur/RAPPORT_03-12_fiches_session.md): the lane prio by the median
 * line, the enemy jungle camps taken, and how each death reads (alone, in a fight, an ally near, uncertain).
 *
 * Pure: reads the shared ledger track (ledgerCore.ts) of a Match-V5 + Timeline-V5 pair, positions with their confidence
 * radius (positionTrack.ts). Computed once when the timeline summary is extracted (desktop, raw timeline at hand); the
 * summary is stored and the web reads it as it is.
 */
import { OUTER_TURRETS, dist, inBaseBox, laneOf, nearestCamp, onLane, territoryOf, type Point, type TeamId } from './geometry'
import { POSITION_SPEC, nearOf, type PositionEstimate } from './positionTrack'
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
  /** Teamfights and skirmishes (05/12, docs/notes/RAPPORT_FIGHTS_A_REVOIR_05-12.md, validated by the user). */
  fights: {
    /** A kill joins a fight at most this long after its last kill… */
    gapSec: 15,
    /** …and this close to one of its kills (chaining: the fight can move). */
    linkRadius: 3000,
    /** A player this close to one of the fight's kills, at that kill, is involved (precise positions only). */
    nearRadius: 2000,
    preciseRadius: 1500,
    /** A skirmish needs this many kills (a single death is already a death moment). */
    minSkirmishKills: 2,
    /**
     * 05/12, the user's definition (« ne compte pas les 10 joueurs, compte si une des 2 équipes est au complet pendant le
     * fight, donc même en 4v5 ») : a teamfight has this many players of ONE team involved.
     */
    teamfightFullTeam: 5,
    /**
     * 05/12, the user's ruling (« 5 contre 1 et 5 contre 2 : ce n'est pas un teamfight, c'est un catch ») : a full team
     * against this many players of the other team at most is a catch. Each death of the caught side reads as an isolated
     * death, and that side is expected to answer across the map.
     */
    catchMaxCaught: 2,
    /** Won: at least this many kills net (same as « Fights non convertis »). */
    wonNetKills: 2,
    /** Lost after the fight: in this window after its last kill… */
    lossWindowSec: 90,
    /** …the enemy takes this many plates on mid or on the fight's side (no cut-off at 14:00: as long as the timeline logs them)… */
    lossPlates: 2,
    /** …or, after a tie, an objective or a turret. */
    tieLosesToObjective: true,
    /** A fight this close to the mid diagonal is on the mid side (only mid plates count). */
    midBand: 1700,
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
  // v7 (05/12): the corner of a side lane is the lane (geometry.onLane): a quarter (top) to a third (bot) of the instants
  // a side laner really held the line were outside the corridor and read nothing.
  if (!e || e.kind === 'dead' || !onLane(e.pos, lane)) return 0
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
  /** 05/12: the death belongs to a catch of this team (a full enemy team on one or two players): read « alone ». */
  caught?: boolean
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
  // 05/12 (user): caught by a full team with one teammate at most, the death is an isolated death — the two of them did
  // not make it a fight.
  const catches = fightReads(tr, team, { objectives: [], plates: [] }).filter((f) => f.type === 'catch' && f.caught === 'ours')
  if (catches.length) for (const d of out) {
    const k = kills.find((q) => q.t === d.t && q.victim === d.pid)
    const hit = catches.find((f) => d.t >= f.t0 && d.t <= f.t1 && (f.x == null || f.y == null || k?.x == null || k?.y == null || Math.hypot(k.x - f.x, k.y - f.y) <= SESSION_SHEET_SPEC.fights.linkRadius))
    if (hit) { d.read = 'alone'; d.caught = true }
  }
  return out
}


// ── Teamfights and skirmishes (05/12, docs/notes/RAPPORT_FIGHTS_A_REVOIR_05-12.md) ─────────────────────────────────

/** Our lanes: support and ADC are the same lane, bot. */
export type FightLane = 'top' | 'jungle' | 'mid' | 'bot'
const FIGHT_LANE_OF: Record<string, FightLane> = { TOP: 'top', JUNGLE: 'jungle', MIDDLE: 'mid', BOTTOM: 'bot', UTILITY: 'bot' }

export type FightType = 'teamfight' | 'skirmish' | 'catch' | 'other'
/** What the caught team took across the map while it was caught (same resources as objectiveRules' crossmap reading). */
export interface CatchResponse {
  objective: boolean
  towers: number
  plates: number
  kills: number
  /** Enemy jungle camps taken by the caught team's living players. */
  camps: number
  /** At least one of them: the catch was answered. false = a missed occasion. */
  answered: boolean
}
export type FightStatus = 'won' | 'lost' | 'even'
/** Why a fight is lost: more deaths than kills, enemy plates after it, or an enemy objective / turret after a tie. */
export type FightLoss = 'kills' | 'plates' | 'objective'

export interface FightRead {
  /** First and last kill (ms). */
  t0: number
  t1: number
  /** Centre of its kills (null when Riot placed none). */
  x: number | null
  y: number | null
  type: FightType
  /** Our kills (enemy deaths) and our deaths. */
  kills: number
  deaths: number
  /** Our lanes involved, and how many players of each team. */
  lanes: FightLane[]
  involvedOurs: number
  involvedTheirs: number
  /** One status per fight (user's choice, 05/12): lost wins over won. */
  status: FightStatus
  lostBy: FightLoss | null
  /** Enemy plates on mid or on the fight's side, and whether the enemy took an objective or a turret, in the window after. */
  enemyPlates: number
  enemyObjective: boolean
  /**
   * 05/12 (docs/moteur/RAPPORT_REVUE_MOTEUR_05-12.md): what the positions cannot settle. Players alive whom no kill names,
   * neither proven near one of the fight's kills nor proven away from all of them; the enemy lanes involved; and the type
   * the fight would have if every one of those players was there (equal to the type when it is sure). Absent in
   * older summaries.
   */
  maybeOurs?: number
  maybeTheirs?: number
  lanesTheirs?: FightLane[]
  typeMax?: FightType
  /** Teamfight or catch: which team was complete (five of its players involved). Absent otherwise. */
  fullTeam?: 'ours' | 'theirs' | 'both'
  /** Catch: the team that was caught, and what it took across the map in the window (lossWindowSec after the last kill). */
  caught?: 'ours' | 'theirs'
  response?: CatchResponse
}

/**
 * The type of a fight from who is involved (the user's definitions, 05/12): one team complete = a teamfight (4v5
 * included), unless the other team has catchMaxCaught players or fewer = a catch; else a skirmish with 2+ lanes of
 * EITHER team and 2+ kills (our bot dived by their bot and their jungler is one).
 */
export function fightTypeOf(ours: number, theirs: number, ourLanes: number, theirLanes: number, kills: number, F = SESSION_SHEET_SPEC.fights): FightType {
  const full = fullTeamOf(ours, theirs, F)
  if (full) return caughtOf(ours, theirs, F) ? 'catch' : 'teamfight'
  return Math.max(ourLanes, theirLanes) >= 2 && kills >= F.minSkirmishKills ? 'skirmish' : 'other'
}

/** The team a full team caught (catchMaxCaught of its players or fewer involved), or null. */
export function caughtOf(ours: number, theirs: number, F = SESSION_SHEET_SPEC.fights): 'ours' | 'theirs' | null {
  if (theirs >= F.teamfightFullTeam && ours <= F.catchMaxCaught) return 'ours'
  if (ours >= F.teamfightFullTeam && theirs <= F.catchMaxCaught) return 'theirs'
  return null
}

/**
 * What `team` took across the map in [fromMs, toMs], away from a catch at `at` (rapport § 7.4): the same resources
 * as the crossmap reading of objectiveRules — an epic monster, towers, plates (the mid ones count), takedowns, and enemy
 * jungle camps by the players who were not caught. « Across »: the other half of the map (split by the mid diagonal);
 * when the catch is on the mid band, anything farther than linkRadius from it.
 */
export function catchResponseOf(tr: LedgerTrack, team: TeamId, at: Point | null, fromMs: number, toMs: number, caught: readonly number[], F = SESSION_SHEET_SPEC.fights): CatchResponse {
  const onMid = !at || Math.abs(at.x - at.y) < F.midBand
  const top = !!at && at.y > at.x
  const across = (p: Point | null | undefined): boolean => {
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return false
    if (!at) return true
    return onMid ? dist(p, at) > F.linkRadius : (p.y > p.x) !== top
  }
  const acrossLane = (lane: string): boolean => lane === 'MID' || onMid || (lane === 'TOP') !== top
  const r: CatchResponse = { objective: false, towers: 0, plates: 0, kills: 0, camps: 0, answered: false }
  for (const e of tr.events) {
    const t = e.timestamp as number
    if (t < fromMs || t > toMs) continue
    if (e.type === 'ELITE_MONSTER_KILL' && Number(e.killerTeamId ?? tr.teamOf(e.killerId)) === team && across(e.position)) r.objective = true
    // BUILDING_KILL and TURRET_PLATE_DESTROYED carry the team that LOST the building.
    else if (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING' && (e.teamId === 100 || e.teamId === 200) && e.teamId !== team && acrossLane(String(e.laneType ?? '').replace(/_LANE$/, ''))) r.towers++
    else if (e.type === 'TURRET_PLATE_DESTROYED' && (e.teamId === 100 || e.teamId === 200) && e.teamId !== team && acrossLane(String(e.laneType ?? '').replace(/_LANE$/, ''))) r.plates++
    else if (e.type === 'CHAMPION_KILL' && tr.teamOf(e.killerId) === team && across(e.position)) r.kills++
  }
  let cs = 0
  for (const p of tr.parts) {
    const id = p.participantId as number
    if (p.teamId !== team || caught.includes(id)) continue
    cs += enemyJungleCsIn(enemyJungleCsSeries(tr, id, team), fromMs, toMs)
  }
  r.camps = Math.round(cs / JUNGLE_CS_PER_CAMP)
  r.answered = r.objective || r.towers > 0 || r.plates > 0 || r.kills > 0 || r.camps > 0
  return r
}

/** Which team is complete in a fight (its five players involved), or null: the teamfight test. */
export function fullTeamOf(ours: number, theirs: number, F = SESSION_SHEET_SPEC.fights): 'ours' | 'theirs' | 'both' | null {
  const a = ours >= F.teamfightFullTeam, b = theirs >= F.teamfightFullTeam
  return a && b ? 'both' : a ? 'ours' : b ? 'theirs' : null
}

/**
 * Every fight of a game seen from `team`: kills chained by time and distance, the players involved (killer, victim,
 * assists, and anyone proven near one of its kills), the type (fightTypeOf: teamfight, catch, skirmish, other) and the
 * status. `objectives` and `plates` are the summary's (plates: none in custom games).
 */
export function fightReads(
  tr: LedgerTrack, team: TeamId,
  after: { objectives: ReadonlyArray<{ t: number; teamId: number }>; plates: ReadonlyArray<{ t: number; teamId: number; lane?: Lane }> },
  F = SESSION_SHEET_SPEC.fights,
): FightRead[] {
  const kills = tr.kills
    .filter((k) => typeof k.timestamp === 'number' && typeof k.victimId === 'number')
    .map((k) => ({
      t: k.timestamp as number, killer: Number(k.killerId) || 0, victim: k.victimId as number, assists: ((k.assistingParticipantIds ?? []) as number[]).filter((a) => a > 0),
      pos: typeof k.position?.x === 'number' && typeof k.position?.y === 'number' ? { x: k.position.x as number, y: k.position.y as number } : null,
    }))
    .sort((a, b) => a.t - b.t)
  // Grouping: within gapSec of the fight's last kill and within linkRadius of one of its kills (an unplaced kill links by time).
  const groups: Array<typeof kills> = []
  for (const k of kills) {
    let g: typeof kills | undefined
    for (let i = groups.length - 1; i >= 0; i--) {
      const c = groups[i]
      if (k.t - c[c.length - 1].t > F.gapSec * 1000) continue
      if (!k.pos || c.some((q) => !q.pos || dist(q.pos, k.pos!) <= F.linkRadius)) { g = c; break }
    }
    if (g) g.push(k); else groups.push([k])
  }
  const ids = tr.parts.map((p) => p.participantId as number)
  const other = team === 100 ? 200 : 100
  const out: FightRead[] = []
  for (const g of groups) {
    const involved = new Set<number>()
    for (const k of g) { if (k.killer) involved.add(k.killer); involved.add(k.victim); for (const a of k.assists) involved.add(a) }
    // Presence, three states per player and kill (positionTrack.nearOf): proven near, proven away, or not settled.
    // A player is involved when proven near one kill; « maybe » when alive at one of them and not proven away from all.
    const seen = new Map<number, { near: boolean; open: boolean }>()
    for (const k of g) {
      if (!k.pos) continue
      for (const id of ids) {
        if (involved.has(id) || tr.deadAt(id, k.t)) continue
        const s = seen.get(id) ?? { near: false, open: false }
        const near = nearOf(tr.posInfoAt(id, k.t), k.pos, F.nearRadius)
        if (near === true) s.near = true
        else if (near === undefined) s.open = true
        seen.set(id, s)
      }
    }
    const maybe: number[] = []
    for (const [id, s] of seen) { if (s.near) involved.add(id); else if (s.open) maybe.push(id) }
    const ours = [...involved].filter((id) => tr.teamOf(id) === team)
    const theirs = [...involved].filter((id) => tr.teamOf(id) === other)
    const lanesOf = (list: number[]) => [...new Set(list.map((id) => FIGHT_LANE_OF[tr.roleOfId(id)]).filter((l): l is FightLane => !!l))].sort()
    const lanes = lanesOf(ours)
    const maybeOurs = maybe.filter((id) => tr.teamOf(id) === team)
    const deaths = g.filter((k) => tr.teamOf(k.victim) === team).length
    const killsOurs = g.filter((k) => tr.teamOf(k.victim) === other).length
    // Only players proven there count (a kill names them, or their position is proven near one): « unsettled » ones
    // only raise typeMax.
    const fullTeam = fullTeamOf(ours.length, theirs.length, F)
    const maybeTheirsIds = maybe.filter((id) => tr.teamOf(id) === other)
    const type = fightTypeOf(ours.length, theirs.length, lanes.length, lanesOf(theirs).length, g.length, F)
    const typeMax = fightTypeOf(ours.length + maybeOurs.length, theirs.length + maybeTheirsIds.length, lanesOf([...ours, ...maybeOurs]).length, lanesOf([...theirs, ...maybeTheirsIds]).length, g.length, F)
    const caught = type === 'catch' ? caughtOf(ours.length, theirs.length, F) : null
    const placed = g.filter((k) => k.pos)
    const x = placed.length ? placed.reduce((s, k) => s + k.pos!.x, 0) / placed.length : null
    const y = placed.length ? placed.reduce((s, k) => s + k.pos!.y, 0) / placed.length : null
    // The fight's side: mid near the diagonal (mid plates only), else top or bot (that lane's plates and mid's).
    const side: Lane = x == null || y == null || Math.abs(x - y) < F.midBand ? 'MID' : y > x ? 'TOP' : 'BOT'
    const t1 = g[g.length - 1].t
    const inWindow = (t: number) => t > t1 && t <= t1 + F.lossWindowSec * 1000
    const enemyPlates = after.plates.filter((p) => p.teamId === other && inWindow(p.t) && (p.lane === 'MID' || p.lane === side)).length
    const enemyObjective = after.objectives.some((o) => o.teamId === other && inWindow(o.t))
    const net = killsOurs - deaths
    const lostBy: FightLoss | null = net <= -1 ? 'kills' : enemyPlates >= F.lossPlates ? 'plates' : net === 0 && F.tieLosesToObjective && enemyObjective ? 'objective' : null
    const status: FightStatus = lostBy ? 'lost' : net >= F.wonNetKills ? 'won' : 'even'
    // A catch: what the caught team took across the map from the first kill to the end of the window after the last one.
    const response = caught
      ? catchResponseOf(tr, caught === 'ours' ? team : other, x == null || y == null ? null : { x, y }, g[0].t, t1 + F.lossWindowSec * 1000, caught === 'ours' ? ours : theirs, F)
      : null
    out.push({
      t0: g[0].t, t1, x: x == null ? null : Math.round(x), y: y == null ? null : Math.round(y), type, kills: killsOurs, deaths, lanes,
      involvedOurs: ours.length, involvedTheirs: theirs.length, status, lostBy, enemyPlates, enemyObjective,
      maybeOurs: maybeOurs.length, maybeTheirs: maybe.length - maybeOurs.length, lanesTheirs: lanesOf(theirs), typeMax, ...(fullTeam ? { fullTeam } : {}), ...(caught && response ? { caught, response } : {}),
    })
  }
  return out
}
