/**
 * Prio before an objective, crossmap when an objective is not contested, duo botlane attribution
 * (docs/moteur/engine-reports/2026-11-27-prio-crossmap-duo.md, phase 1: FIGURES ONLY, no Mistake Lab tag yet), and the
 * late-game organisation around the objectives after 20:00 (2026-11-29-phase2-late-game.md, phase 2, figures only too),
 * and the win conditions of both teams (2026-11-29-phase3-win-conditions.md, phase 3: `winCondition.ts`, tags off too).
 *
 * Pure: reads a Match-V5 + Timeline-V5 pair through the shared ledger track (ledgerCore.ts), no Riot request, nothing
 * shown here. Every threshold lives in OBJECTIVE_RULES_SPEC so the calibration (scripts/calibrate-prio-crossmap.ts) can
 * move them without touching the code. The timeline holds no minion: the lane prio is READ from what proves it (a plate
 * or a tower, an opponent dead or in base) then from what suggests it (positions, CS); see `LaneRead.proof`.
 */
import {
  ALLY_RADIUS, BARON_PIT, DRAGON_PIT, PIT_FIGHT_RADIUS, PIT_INSIDE_RADIUS, TURRETS, dist, inBaseBox, laneOf, tempoLineD, territoryOf,
  type Point, type TeamId,
} from './geometry'
import { buildLedgerTrack, plateGold, type LedgerTrack } from './ledgerCore'
import { isTank } from './championClasses'
import { WINCON_SPEC, winconBlock, winconsAt, type WinconBlock } from './winCondition'
import { GARBAGE_HIGH, GARBAGE_LOW, OBJECTIVE_WEIGHT, objectiveGoldEq, winProbAt, winProbabilityCurve } from './winProbability'
import { ROAM_THRESHOLDS, roamLedger, type RoamEntry, type RoamThresholds } from './roamLedger'
import { POSITION_SPEC, type PositionEstimate } from './positionTrack'
import { SESSION_SHEET_SPEC, lineHold, type LineHold } from './sessionSheetRules'

// ── Spec ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const OBJECTIVE_RULES_SPEC = {
  /** Bump when the output changes: stored blocks with an older version are computed again. v5 (02/12): positions read
   *  with their confidence radius (positionTrack.ts), an uncertain one proves nothing. v6 (03/12): the lane prio is the
   *  user's median line rule (sessionSheetRules.ts), read in the minute before every objective. v7 (05/12): the corner of
   *  the side lanes is the lane (geometry.onLane), a quarter to a third of the held instants were not read. The server
   *  accepts a version up to private.max_objective_rules_version() (7 in migration 20261205190000, tested). */
  version: 7,
  /** Blocks from this version on have the same shape and can still be SHOWN (the web has no raw timeline to read again,
   *  and the server refuses a v7 write until its migration is applied). They are read again where the raw timeline is. */
  readableFrom: 6,
  /** The Mistake Lab tags stay off until the video review (phase 3). The figures are always computed. */
  tagsEnabled: { prio: false, crossmap: false, duo: false, lateGame: false, wincon: false },
  prio: {
    /** Wave grid (wiki Minion, 26.1): first wave 0:30, every 30 s, 25 s from 14:00, 20 s from 30:00. */
    waveFirstSec: 30, waveStepSec: 30, waveStepLateSec: 25, lateFromSec: 840, waveStepVeryLateSec: 20, veryLateFromSec: 1800,
    /** Walk of a wave to the middle of the lane (estimated, ±5 s, to film). */
    waveTravelSec: 25, waveTravelLateSec: 30,
    /** A pushed wave reaches the enemy turret and crashes this long after the middle. */
    crashSec: 10,
    /** Climax window W = [S + travel − before, S + travel + after], cut at the reference time and at the take. */
    climaxBeforeSec: 5, climaxAfterSec: 20,
    /** After this delay the objective counts as played from the moment someone starts it, not from its spawn. */
    playDelaySec: 90,
    plateLookbackSec: 30,
    crashRadius: 1500,
    frontMargin: 1000,
    oppAwayMinSec: 15,
    csTieBreakAhead: 5, csTieBreakBehind: 2,
    sampleSec: 5,
    /** Side with the advantage: gap between the two sides and minimal edge, in gold + XP. */
    sideGap: 1500, sideMinEdge: 500, sideAbsentBonus: 1000, sidePrioBonus: 500,
    junglerEdgeGold: 1500, junglerEdgeLevels: 1,
    otherSideAvailSec: 60,
    engageSec: 90,
    /** The prio figures are read from this to 20:00 (after it, the late-game rules of the report take over, phase 2). */
    fromSec: 300, untilSec: 1200,
    supportHelpSec: 90,
    /** Strength a signal gives a side: 3 proven, 2 probable, 1 suggested. */
    strength: { P1: 3, P2: 3, P3: 2, P4: 1, P5: 1 },
  },
  crossmap: {
    contestBeforeSec: 60, contestAfterSec: 10, contestPitSec: 45,
    windowBeforeSec: 60, windowAfterSec: 60,
    plateRadius: 1500, numbersRadius: ALLY_RADIUS, numbersMinSamples: 2, invadeMinCs: 8, sampleSec: 5,
    /** Share of the window spent on the opposite half of the map for a player to count as having crossed. */
    presenceShare: { JUNGLE: 0.5, MIDDLE: 0.3, UTILITY: 0.3 } as Record<string, number>,
    /** Roles judged on an uncontested objective (top and ADC keep the 20/11 exemption before 14:00 in soloQ). */
    roles: ['JUNGLE', 'MIDDLE', 'UTILITY'] as readonly string[],
    /**
     * « Traded » only when what was taken across is worth at least this share of the objective conceded (30/11, 404
     * uncontested objectives: below 1× the team still loses 900-1 500 g in the next 2 min and wins 24-42 %; from 1× it
     * gains 167 g and wins 50.7 %). A plate, a kill, an invade alone no longer trade a Dragon. Gold: plates at their
     * price, 300 a tower and a kill, an objective across = the full value.
     */
    tradeMinShare: 1, towerGold: 300, killGold: 300,
  },
  duo: {
    adcBehindGold: 1500, adcBehindLevels: 2,
    diveTowerRadius: 1100,
    absentDistance: 3000,
    regroupAllies: 2, regroupRadius: ALLY_RADIUS,
    minAttackers: 2,
    farmAdvanceMargin: 1000,
    killLookbackSec: 15,
    lookbackSec: 10,
    after14Sec: 840, sameFightSec: 20,
    advanceStepSec: 10, advanceMinSec: 10, advanceMergeSec: 30,
    crashLookbackSec: 60,
  },
  /**
   * Late game (phase 2, 29/11): objectives whose reference is from 20:00. Calibrated on 488 cached games
   * (scripts/calibrate-late-game.ts): the ADC alone in a side lane takes the objective 37.5 % of the time (51.5 % otherwise),
   * the top alone with no pressure ~15 points less, ahead or behind.
   */
  late: {
    fromSec: 1200,
    /** After 20:00 the setup is judged in the minute before the take: reference = max(phase 1 reference, take − this). */
    refBeforeTakeSec: 60,
    windowBeforeSec: 90, windowAfterSec: 15, sampleSec: 5,
    /** "Alone" = no living ally this close. */
    allyRadius: ALLY_RADIUS,
    /** "At the objective" = this close to the pit in [take − before, take + after], or in a kill around it. */
    presentRadius: PIT_FIGHT_RADIUS, presentBeforeSec: 30, presentAfterSec: 10,
    /** Botlane: the two snapshots read before the reference, and a death alone in a side lane in this lookback. */
    botlaneSamplesSec: [60, 0] as readonly number[], diedLookbackSec: 90,
    /** Top: share of the window on the opposite side lane, share of it alone; a held enemy = this close, on so many points. */
    oppositeShare: 0.5, aloneShare: 0.5, holdRadius: 2500, holdMinSamples: 2, resourceRadius: 1500,
  },
  garbage: { low: GARBAGE_LOW, high: GARBAGE_HIGH },
} as const

type Widen<T> = T extends number ? number : T extends boolean ? boolean : T extends readonly string[] ? readonly string[] : T extends readonly number[] ? readonly number[] : T extends object ? { [K in keyof T]: Widen<T[K]> } : T
/** The spec with its numbers widened: a calibration (or a test) can pass its own values. */
export type ObjectiveRulesSpec = Widen<typeof OBJECTIVE_RULES_SPEC>

// ── Types (stored in TimelinePlayers.objectiveRules, read by the session and collective figures) ──────────────────

export type RuleKind = 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'
export type PrioState = 'ours' | 'theirs' | 'even' | 'unknown'
/** How the state is known: a plate / a tower / an empty lane (proven), a position at the turret (probable), positions or CS (suggested). */
export type PrioProof = 'proven' | 'probable' | 'suggested' | null
/** P1-P5: the signals of 27/11 (still read for the duo botlane); L7: a laner 7 s beyond the median line (03/12). */
export type PrioSignal = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'L7'

export interface LaneRead {
  state: PrioState
  proof: PrioProof
  signal: PrioSignal | null
  /** v6 (03/12): the laner holding the prio (participantId) and how long he stood beyond the median line (s). */
  holder?: number | null
  holdSec?: number | null
}

export type BlockedReason = 'outnumbered' | 'jungle-away' | 'jungle-out' | 'garbage'

export type CrossVerdict = 'traded' | 'no-trade' | 'justified'
export interface CrossmapRead {
  verdict: CrossVerdict
  /** What was taken on the other side of the map. */
  resources: { objective: boolean; plates: number; towers: number; kills: number; invade: boolean; numbers: boolean }
  /** Our players that crossed (a resource, or enough time on the other half), whatever their role. */
  crossed: number[]
  /** v4 (30/11): gold of what was taken across, and the gold equivalent of the objective conceded. */
  value?: number
  objectiveValue?: number
  /** 02/12: false when « not contested » is only probable (an uncertain position could have been at the objective). */
  sure?: boolean
}

export interface ObjectiveRuleEntry {
  kind: RuleKind
  /** When it was taken, when it spawned, and the reference time the prio is read for (all in game seconds). */
  atSec: number
  spawnSec: number
  refSec: number
  ours: boolean
  side: 'top' | 'bot'
  /** The climax window the prio is read in (null when the objective went too fast to read one). */
  window: [number, number] | null
  /** Lane of the objective's side and the mid, seen from OUR side. */
  sideLane: LaneRead
  mid: LaneRead
  /** Gold + XP edge of each side of the map (ours minus theirs, bonuses included) and the side to play, when one stands out. */
  edge: { top: number; bot: number; favoured: 'top' | 'bot' | null; otherSideAvailable: boolean; junglerEdge: boolean; winconSide: 'top' | 'bot' | null }
  blocked: BlockedReason | null
  /** Our jungler started the objective (in the pit, or a fight of ours around it, or we took it). */
  engaged: boolean
  /** Our supports that were on the side lane or the mid in the 90 s before the objective. */
  helped: number[]
  /** Only for an objective taken by THEM: someone of ours was around (null for ours, and when the positions cannot tell). */
  contested: boolean | null
  /** 02/12, when `contested` is null: what the best estimates say (labelled « probable »). */
  contestedProbable?: boolean
  /**
   * v5 (02/12): the position readings this objective was read from (prio, contest, crossmap), and how many were precise:
   * `spot` = confidence radius ≤ 1 470 (a ward spot), `zone` = ≤ 3 700. An uncertain reading never decides anything.
   */
  positions?: { reads: number; spot: number; zone: number }
  /** Only for an objective taken by THEM and not contested. */
  crossmap: CrossmapRead | null
  /** 03/12: the numbers around the objective at the reference time, and whether the prio was needed (v6). */
  context?: PrioContext
  /** The late-game organisation (reference from 20:00, out of garbage time); null otherwise. */
  late: LateRead | null
}

/**
 * The numbers around an objective at its reference time, seen from our team (03/12, RAPPORT_03-12_minimap_contexte.md
 * § 5, user rules): in range = alive, out of base, within 5 500 of the pit. `prioNeeded`: 'no' when their jungler is
 * on the other side with neither their side laner nor their mid in range; 'not-necessarily' when our side laner or our
 * mid is dead or in base (contesting short-handed risks the fight); 'yes' otherwise (`enemy-backed` when they have 2+
 * more in range, or their jungler in range with their side laner or mid). Positions read with their confidence radius.
 */
export interface PrioContext {
  numbers: { ours: number; theirs: number; uncertain: number }
  missing: Array<'side' | 'mid'>
  enemyJunglerAway: boolean
  enemyBacked: boolean
  prioNeeded: 'no' | 'not-necessarily' | 'yes'
  reason: 'enemy-jungler-away' | 'laner-down' | 'enemy-backed' | 'even'
}

/**
 * Our ADC / support before a late objective: picked up a wave on the objective's side then came back (the benchmark),
 * with the team, alone in a side lane, died alone in a side lane, or dead / in base.
 */
export type BotlaneLate = 'side-and-back' | 'grouped' | 'alone' | 'died-alone' | 'away'
/**
 * Our top (a tank follows the same rule): at the objective, split on the opposite side with a resource or holding an
 * enemy, with the team, or alone with none of that (on the objective's side, in mid, on the opposite side, elsewhere).
 */
export type TopLate =
  | 'at-objective' | 'split-resource' | 'split-holds' | 'grouped'
  | 'alone-objective-side' | 'alone-mid' | 'split-no-pressure' | 'alone-elsewhere' | 'away'
export interface LateRead {
  /** `winCondition`: the player is a win condition of our team at the reference (the ADC tag then weighs one more, § 3ter.5). */
  botlane: Array<{ pid: number; role: 'BOTTOM' | 'UTILITY'; read: BotlaneLate; winCondition: boolean }>
  top: { pid: number; tank: boolean; read: TopLate; winCondition: boolean } | null
}
/** The late readings that will carry a Mistake Lab tag after the video review (the clear cases only, decision 29/11). */
export const LATE_BOTLANE_FLAGS: readonly BotlaneLate[] = ['alone', 'died-alone']
export const LATE_TOP_FLAGS: readonly TopLate[] = ['alone-objective-side', 'alone-mid', 'split-no-pressure']
/**
 * A top reading that will carry the tag: the clear cases, never for a tank (calibration 29/11: the tank readings do not
 * separate, 57 % of objectives taken when flagged against 54 % otherwise; they stay figures), and never when the top is a
 * win condition (phase 3 exemption: the team plays around him; 38 of the 69 clear cases, the 31 left take 25.8 %).
 */
export const lateTopFlagged = (top: LateRead['top']): boolean => !!top && !top.tank && !top.winCondition && LATE_TOP_FLAGS.includes(top.read)

export type DuoFault = 'support' | 'adc' | 'shared' | 'none'
export type DuoReason =
  | 'adc-behind' | 'reset-after-crash' | 'solo-kill' | 'dive' | 'forced-advance' | 'out-of-tower' | 'adc-advanced'
  | 'support-advanced' | 'adc-left' | 'none'
export interface DuoDeath {
  tSec: number
  /** Who died (our ADC or our support) and who was away. */
  pid: number
  role: 'BOTTOM' | 'UTILITY'
  fault: DuoFault
  reason: DuoReason
  attackers: number
  after14: boolean
  /** The partner had left with a roam of the ledger (before 20:00); false = just away (dead, in base, farther than 3 000). */
  roam: boolean
}
export interface DuoAdvance { fromSec: number; toSec: number; died: boolean }

export interface ObjectiveRulesBlock {
  v: number
  roles: Array<{ pid: number; role: string }>
  objectives: ObjectiveRuleEntry[]
  duo: { deaths: DuoDeath[]; advances: DuoAdvance[] }
  /** Win conditions of both teams, deaths and fights around them, the enemy win condition (phase 3). */
  wincon: WinconBlock
}

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────

const ROLE_OF_LANE = { TOP: ['TOP'], MID: ['MIDDLE'], BOT: ['BOTTOM', 'UTILITY'] } as const
type Lane = 'TOP' | 'MID' | 'BOT'
const LANE_TOWERS: Record<Lane, [number, number, number]> = { TOP: [0, 1, 2], MID: [3, 4, 5], BOT: [6, 7, 8] }
const enemyOf = (t: TeamId): TeamId => (t === 100 ? 200 : 100)
const asTeam = (n: number | undefined): TeamId | null => (n === 100 ? 100 : n === 200 ? 200 : null)
const pitOf = (kind: RuleKind): Point => (kind === 'dragon' || kind === 'elder' ? DRAGON_PIT : BARON_PIT)
const sideOf = (kind: RuleKind): 'top' | 'bot' => (kind === 'dragon' || kind === 'elder' ? 'bot' : 'top')
/** Half of the map a point is on (top-left or bottom-right of the diagonal). */
const halfOf = (p: Point): 'top' | 'bot' => (p.y > p.x ? 'top' : 'bot')
/** On the top or bottom half of the map and not in the mid corridor (a point of the mid lane is on neither side). */
const onSide = (p: Point, side: 'top' | 'bot'): boolean => halfOf(p) === side && laneOf(p) !== 'MID'
/** The lane each role holds: standing in it is not a trade. */
const HOME_LANE: Record<string, string> = { TOP: 'TOP', MIDDLE: 'MID', BOTTOM: 'BOT', UTILITY: 'BOT' }

function samples(fromMs: number, toMs: number, stepMs: number): number[] {
  const out: number[] = []
  for (let t = fromMs; t <= toMs; t += stepMs) out.push(t)
  return out
}

interface Ctx {
  tr: LedgerTrack
  us: TeamId
  them: TeamId
  pidOf: (team: TeamId, role: string) => number | undefined
  idsOf: (team: TeamId) => number[]
  /** Turret destroyed times by team and index in TURRETS[team]. */
  fell: Map<string, number>
  plates: Array<{ t: number; lane: Lane; by: TeamId; killer: number; assists: number[]; pos: Point | null }>
  towers: Array<{ t: number; lane: Lane | null; by: TeamId; killer: number; assists: number[]; pos: Point | null }>
  curve: number[]
  wincon: WinconBlock
  /** Position with its confidence radius (counted in `reads`). */
  est: (id: number, ms: number) => PositionEstimate | null
  reads: { reads: number; spot: number; zone: number }
}

function buildCtx(match: any, timeline: any, us: TeamId, trIn?: LedgerTrack | null): Ctx | null {
  const tr = trIn ?? buildLedgerTrack(match, timeline)
  if (!tr) return null
  const them = enemyOf(us)
  const pidOf = (team: TeamId, role: string) => tr.parts.find((p) => p.teamId === team && tr.positionOf(p) === role)?.participantId as number | undefined
  const idsOf = (team: TeamId) => tr.parts.filter((p) => p.teamId === team).map((p) => p.participantId as number)
  const fell = new Map<string, number>()
  const plates: Ctx['plates'] = []
  const towers: Ctx['towers'] = []
  const laneOfEvent = (e: any): Lane | null => {
    const l = String(e.laneType ?? '').replace(/_LANE$/, '')
    return l === 'TOP' || l === 'MID' || l === 'BOT' ? l : null
  }
  for (const e of tr.events) {
    if (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING') {
      const owner = asTeam(e.teamId)
      if (!owner) continue
      const pos = e.position as Point | undefined
      if (pos) {
        let best = -1, bd = 450
        TURRETS[owner].forEach((p, i) => { const d = dist(p, pos); if (d < bd) { bd = d; best = i } })
        if (best >= 0) fell.set(`${owner}:${best}`, e.timestamp)
      }
      const by = typeof e.killerId === 'number' && e.killerId > 0 ? asTeam(tr.teamOf(e.killerId)) : null
      towers.push({ t: e.timestamp, lane: laneOfEvent(e), by: by ?? enemyOf(owner), killer: e.killerId ?? 0, assists: e.assistingParticipantIds ?? [], pos: pos ?? null })
    } else if (e.type === 'TURRET_PLATE_DESTROYED') {
      const owner = asTeam(e.teamId)
      const lane = laneOfEvent(e)
      if (!owner || !lane) continue
      const by = typeof e.killerId === 'number' && e.killerId > 0 ? asTeam(tr.teamOf(e.killerId)) : null
      plates.push({ t: e.timestamp, lane, by: by ?? enemyOf(owner), killer: e.killerId ?? 0, assists: e.assistingParticipantIds ?? [], pos: (e.position as Point) ?? null })
    }
  }
  const curve = winProbabilityCurve(tr.frames, (pid) => tr.teamOf(pid), us)
  const reads = { reads: 0, spot: 0, zone: 0 }
  const est = (id: number, ms: number): PositionEstimate | null => {
    const e = tr.posInfoAt(id, ms)
    if (e && e.kind !== 'dead') { reads.reads++; if (e.radius <= POSITION_SPEC.spotRadius) reads.spot++; if (e.radius <= POSITION_SPEC.zoneRadius) reads.zone++ }
    return e
  }
  return { tr, us, them, pidOf, idsOf, fell, plates, towers, curve, wincon: winconBlock(tr, us), est, reads }
}

/** The turret still standing in a lane (outer, then inner, then the inhibitor one), or null. */
function standingTower(c: Ctx, team: TeamId, lane: Lane, ms: number): Point | null {
  for (const i of LANE_TOWERS[lane]) {
    const t = c.fell.get(`${team}:${i}`)
    if (t == null || t > ms) return TURRETS[team][i]
  }
  return null
}

const alive = (c: Ctx, pid: number, ms: number) => !c.tr.deadAt(pid, ms)
const ZONE = POSITION_SPEC.zoneRadius

/**
 * Within `radius` of `target` at `ms`, read with the confidence radius (02/12): true when the estimate is inside and
 * precise enough for that size (radius ≤ max(radius, 1 470)), false when even its confidence radius keeps it outside,
 * undefined when the position cannot tell. Dead: where it fell.
 */
function nearAt(c: Ctx, id: number, ms: number, target: Point, radius: number): boolean | undefined {
  const e = c.est(id, ms)
  if (!e) return undefined
  const d = dist(e.pos, target)
  if (e.kind === 'dead') return d <= radius
  if (d <= radius && e.radius <= Math.max(radius, POSITION_SPEC.spotRadius)) return true
  if (d - e.radius > radius) return false
  return undefined
}

/** The position at `ms` when it is precise enough to read a zone (a lane, a half, the base): undefined otherwise. */
function zoneAt(c: Ctx, id: number, ms: number): Point | undefined {
  const e = c.est(id, ms)
  return e && (e.kind === 'dead' || e.radius <= ZONE) ? e.pos : undefined
}

/** Alive and out of base, at zone precision: the point; dead or in base: null; uncertain: undefined. */
function activeZone(c: Ctx, pid: number, ms: number): Point | null | undefined {
  if (!alive(c, pid, ms)) return null
  const p = zoneAt(c, pid, ms)
  if (!p) return undefined
  const team = asTeam(c.tr.teamOf(pid))
  return team && inBaseBox(p, team) ? null : p
}

/** Alive, out of base, and within `radius` of `target` (nearAt): true / false / undefined. */
function activeNear(c: Ctx, pid: number, ms: number, target: Point, radius: number): boolean | undefined {
  if (!alive(c, pid, ms)) return false
  const z = activeZone(c, pid, ms)
  if (z === null) return false
  return nearAt(c, pid, ms, target, radius)
}
/** Alive and outside the base box. */
function active(c: Ctx, pid: number, ms: number): Point | null {
  if (!alive(c, pid, ms)) return null
  const p = c.tr.posAt(pid, ms)
  if (!p) return null
  const team = asTeam(c.tr.teamOf(pid))
  return team && inBaseBox(p, team) ? null : p
}

// ── Wave clock and the climax window ────────────────────────────────────────────────────────────────────────────

/** Spawn times of the waves (seconds), up to an hour. */
export function waveSpawns(spec: ObjectiveRulesSpec['prio'] = OBJECTIVE_RULES_SPEC.prio): number[] {
  const out: number[] = []
  for (let t = spec.waveFirstSec; t <= 3600; t += t < spec.lateFromSec ? spec.waveStepSec : t < spec.veryLateFromSec ? spec.waveStepLateSec : spec.waveStepVeryLateSec) out.push(t)
  return out
}

/**
 * The climax of the prio: the last wave that can still crash before the objective (spawn S with S + walk + crash ≤ refSec),
 * and the window it is read in. Cut at the reference time and at the take; null when nothing is left of it.
 */
export function climaxWindow(refSec: number, takenSec: number, spec: ObjectiveRulesSpec['prio'] = OBJECTIVE_RULES_SPEC.prio): { spawnSec: number; fromSec: number; toSec: number } | null {
  let best: { s: number; travel: number } | null = null
  for (const s of waveSpawns(spec)) {
    const travel = s < spec.lateFromSec ? spec.waveTravelSec : spec.waveTravelLateSec
    if (s + travel + spec.crashSec <= refSec) best = { s, travel }
    else break
  }
  if (!best) return null
  const fromSec = best.s + best.travel - spec.climaxBeforeSec
  const toSec = Math.min(best.s + best.travel + spec.climaxAfterSec, refSec, takenSec)
  return toSec > fromSec ? { spawnSec: best.s, fromSec, toSec } : null
}

// ── laneStateAt ─────────────────────────────────────────────────────────────────────────────────────────────────

interface Signal { level: number; signal: PrioSignal | null }

function teamSignal(c: Ctx, lane: Lane, team: TeamId, fromSec: number, toSec: number, P: ObjectiveRulesSpec['prio']): Signal {
  const foe = enemyOf(team)
  const mine = ROLE_OF_LANE[lane].map((r) => c.pidOf(team, r)).filter((x): x is number => x != null)
  const theirs = ROLE_OF_LANE[lane].map((r) => c.pidOf(foe, r)).filter((x): x is number => x != null)
  const fromMs = fromSec * 1000, toMs = toSec * 1000
  const best: Signal = { level: 0, signal: null }
  const raise = (signal: Exclude<PrioSignal, 'L7'>) => { const l = P.strength[signal]; if (l > best.level) { best.level = l; best.signal = signal } }

  // P1: a plate or a tower of the lane taken by this team in W or just before it.
  const lo = fromMs - P.plateLookbackSec * 1000
  if (c.plates.some((x) => x.lane === lane && x.by === team && x.t >= lo && x.t <= toMs)
    || c.towers.some((x) => x.lane === lane && x.by === team && x.t >= lo && x.t <= toMs)) raise('P1')

  const step = P.sampleSec * 1000
  const pts = samples(fromMs, toMs, step)
  // P2: every opponent of the lane dead or in base for at least oppAwayMinSec, one of ours alive and out of base.
  if (theirs.length) {
    let awayMs = 0
    for (const t of pts) {
      const away = theirs.every((id) => activeZone(c, id, t) === null)
      if (away && mine.some((id) => !!activeZone(c, id, t))) awayMs += step
    }
    if (awayMs >= P.oppAwayMinSec * 1000) raise('P2')
  }
  // P3: one of ours within crashRadius of the opponent's standing turret of the lane.
  const oppTower = standingTower(c, foe, lane, toMs)
  if (oppTower) {
    for (const t of pts) {
      if (mine.some((id) => activeNear(c, id, t, oppTower, P.crashRadius) === true)) { raise('P3'); break }
    }
  }
  // P4: ours beyond the middle of the lane, the opponent behind it (at the middle of W).
  const ownTower = standingTower(c, team, lane, toMs)
  if (oppTower && ownTower) {
    const mid = (fromMs + toMs) / 2
    const front = mine.some((id) => { const p = activeZone(c, id, mid); return p ? dist(p, oppTower) < dist(p, ownTower) - P.frontMargin : false })
    const oppBack = theirs.length === 0 || theirs.every((id) => { const p = zoneAt(c, id, mid); return !!p && dist(p, oppTower) >= dist(p, ownTower) })
    if (front && oppBack) raise('P4')
  }
  // P5: CS of the wave of the climax between the two snapshots around W (a tie-break).
  const i0 = Math.max(0, Math.floor(fromMs / 60000)), i1 = Math.min(c.tr.frames.length - 1, Math.ceil(toMs / 60000))
  if (i1 > i0 && mine.length && theirs.length) {
    const gain = (ids: number[]) => ids.reduce((s, id) => s + c.tr.csOf(i1, id) - c.tr.csOf(i0, id), 0)
    if (gain(mine) >= P.csTieBreakAhead && gain(theirs) <= P.csTieBreakBehind) raise('P5')
  }
  return best
}

const PROOF_OF: Record<number, PrioProof> = { 0: null, 1: 'suggested', 2: 'probable', 3: 'proven' }

/**
 * Who has the prio of `lane` over the window [fromSec, toSec], seen from `team`: the side with the stronger signal wins;
 * equal signals (or none) = even; unknown when nobody of either side stands in the lane and nothing proves a prio.
 */
export function laneStateAt(c: Ctx, lane: Lane, team: TeamId, fromSec: number, toSec: number, spec: ObjectiveRulesSpec['prio'] = OBJECTIVE_RULES_SPEC.prio): LaneRead {
  const a = teamSignal(c, lane, team, fromSec, toSec, spec)
  const b = teamSignal(c, lane, enemyOf(team), fromSec, toSec, spec)
  if (a.level === 0 && b.level === 0) {
    const stand = (t: TeamId) => ROLE_OF_LANE[lane].some((r) => {
      const id = c.pidOf(t, r)
      if (id == null) return false
      return [fromSec, toSec].some((s) => { const p = activeZone(c, id, s * 1000); return p != null && laneOf(p) === lane })
    })
    return stand(team) || stand(enemyOf(team)) ? { state: 'even', proof: null, signal: null } : { state: 'unknown', proof: null, signal: null }
  }
  if (a.level === b.level) return { state: 'even', proof: PROOF_OF[a.level], signal: a.signal }
  return a.level > b.level
    ? { state: 'ours', proof: PROOF_OF[a.level], signal: a.signal }
    : { state: 'theirs', proof: PROOF_OF[b.level], signal: b.signal }
}

/**
 * v6 (03/12, user rule): the team whose laner stands beyond the median line of the lane (between its two first
 * turrets) for 7 s in a row over [fromSec, toSec] has the prio; both: the one whose stretch ends last; none: even;
 * no laner readable: unknown. proof = the level of the stretch: whole confidence disc beyond (proven), estimate beyond
 * with a zone-precise radius (probable), estimate beyond (suggested).
 */
export function linePrioAt(c: Ctx, lane: Lane, fromSec: number, toSec: number, P = SESSION_SHEET_SPEC.prio): LaneRead {
  const read = (team: TeamId): LineHold => {
    const ids = ROLE_OF_LANE[lane].map((r) => c.pidOf(team, r)).filter((x): x is number => x != null)
    return lineHold(c.est, ids, lane, team, fromSec * 1000, toSec * 1000, P)
  }
  const a = read(c.us), b = read(c.them)
  const proofOf = (h: LineHold): PrioProof => PROOF_OF[h.level]
  const win = (state: 'ours' | 'theirs', h: LineHold): LaneRead => ({ state, proof: proofOf(h), signal: 'L7', holder: h.holder, holdSec: h.holdSec })
  if (a.level === 0 && b.level === 0) return { state: a.readable || b.readable ? 'even' : 'unknown', proof: null, signal: null, holder: null, holdSec: null }
  if (b.level === 0 || a.level > b.level) return win('ours', a)
  if (a.level === 0 || b.level > a.level) return win('theirs', b)
  if (a.endMs !== b.endMs) return a.endMs > b.endMs ? win('ours', a) : win('theirs', b)
  return { state: 'even', proof: proofOf(a), signal: 'L7', holder: null, holdSec: null }
}

/** The window the prio is read in: the minute before the reference time, never before the first wave. */
export function prioWindow(refSec: number, P = SESSION_SHEET_SPEC.prio): [number, number] | null {
  const from = Math.max(P.firstWaveSec, refSec - P.windowSec)
  return refSec - from >= P.holdSec ? [from, refSec] : null
}

/** The numbers around the pit at `refSec` and whether the prio was needed (PrioContext). */
export function prioContext(c: Ctx, kind: RuleKind, refSec: number, K = SESSION_SHEET_SPEC.context): PrioContext {
  const ms = refSec * 1000
  const pit = pitOf(kind), other = pit === DRAGON_PIT ? BARON_PIT : DRAGON_PIT
  const inRange = (id: number) => activeNear(c, id, ms, pit, K.reachRadius)
  const count = (team: TeamId) => c.idsOf(team).map(inRange)
  const ours = count(c.us), theirs = count(c.them)
  const numbers = {
    ours: ours.filter((x) => x === true).length, theirs: theirs.filter((x) => x === true).length,
    uncertain: [...ours, ...theirs].filter((x) => x === undefined).length,
  }
  const sideRole = sideOf(kind) === 'top' ? ['TOP'] : ['BOTTOM', 'UTILITY']
  const down = (id: number | undefined) => id != null && activeZone(c, id, ms) === null
  const missing: PrioContext['missing'] = []
  if (sideRole.some((r) => down(c.pidOf(c.us, r)))) missing.push('side')
  if (down(c.pidOf(c.us, 'MIDDLE'))) missing.push('mid')
  const ejg = c.pidOf(c.them, 'JUNGLE')
  const ejgPos = ejg == null ? undefined : zoneAt(c, ejg, ms)
  const theirLanersNear = [...sideRole, 'MIDDLE'].some((r) => { const id = c.pidOf(c.them, r); return id != null && inRange(id) === true })
  const enemyJunglerAway = !!ejgPos && alive(c, ejg!, ms) && dist(ejgPos, other) < dist(ejgPos, pit) && dist(ejgPos, pit) >= K.awayMin
  const enemyBacked = numbers.theirs - numbers.ours >= K.backedMargin || (ejg != null && inRange(ejg) === true && theirLanersNear)
  if (enemyJunglerAway && !theirLanersNear) return { numbers, missing, enemyJunglerAway, enemyBacked: false, prioNeeded: 'no', reason: 'enemy-jungler-away' }
  if (missing.length) return { numbers, missing, enemyJunglerAway, enemyBacked, prioNeeded: 'not-necessarily', reason: 'laner-down' }
  return { numbers, missing, enemyJunglerAway, enemyBacked, prioNeeded: 'yes', reason: enemyBacked ? 'enemy-backed' : 'even' }
}

// ── The objectives of a game ────────────────────────────────────────────────────────────────────────────────────

interface RawObjective { kind: RuleKind; atSec: number; spawnSec: number; team: TeamId; killer: number; assists: number[] }

function rawObjectives(c: Ctx): RawObjective[] {
  const out: RawObjective[] = []
  const lastDragon = { t: 0 }, lastBaron = { t: 0 }
  for (const e of c.tr.events) {
    if (e.type !== 'ELITE_MONSTER_KILL') continue
    const team = asTeam(e.killerTeamId) ?? asTeam(c.tr.teamOf(e.killerId))
    if (!team) continue
    const atSec = Math.round(e.timestamp / 1000)
    const base = { team, killer: e.killerId ?? 0, assists: e.assistingParticipantIds ?? [] }
    if (e.monsterType === 'DRAGON') {
      const kind: RuleKind = e.monsterSubType === 'ELDER_DRAGON' ? 'elder' : 'dragon'
      const spawn = lastDragon.t ? lastDragon.t + (kind === 'elder' ? 360 : 300) : 300
      out.push({ kind, atSec, spawnSec: Math.min(spawn, atSec), ...base })
      lastDragon.t = atSec
    } else if (e.monsterType === 'BARON_NASHOR') {
      const spawn = lastBaron.t ? lastBaron.t + 360 : 1200
      out.push({ kind: 'baron', atSec, spawnSec: Math.min(spawn, atSec), ...base })
      lastBaron.t = atSec
    } else if (e.monsterType === 'RIFTHERALD') {
      out.push({ kind: 'herald', atSec, spawnSec: Math.min(900, atSec), ...base })
    } else if (e.monsterType === 'HORDE') {
      // The camp of grubs is killed grub by grub: one objective per take (same team, within 60 s).
      const last = [...out].reverse().find((x) => x.kind === 'grubs')
      if (last && last.team === team && atSec - last.atSec <= 60) { last.atSec = atSec; continue }
      out.push({ kind: 'grubs', atSec, spawnSec: Math.min(480, atSec), ...base })
    }
  }
  return out
}

/**
 * Reference time of the prio: the spawn when the objective is played within playDelaySec of it, else the moment someone
 * starts it (a champion in the pit, or a fight around it); the take itself when nothing is seen.
 */
function referenceSec(c: Ctx, o: RawObjective, P: ObjectiveRulesSpec['prio']): number {
  if (o.atSec - o.spawnSec <= P.playDelaySec) return o.spawnSec
  const pit = pitOf(o.kind)
  const fights = c.tr.kills.filter((k) => k.position && dist(k.position, pit) <= PIT_FIGHT_RADIUS).map((k) => k.timestamp)
  for (let s = o.spawnSec; s <= o.atSec; s += P.sampleSec) {
    const ms = s * 1000
    const inPit = c.tr.parts.some((p) => activeNear(c, p.participantId, ms, pit, PIT_INSIDE_RADIUS) === true)
    if (inPit || fights.some((t) => Math.abs(t - ms) <= 5000)) return Math.max(s, o.spawnSec)
  }
  return o.atSec
}

function sideEdgeOf(c: Ctx, side: 'top' | 'bot', atSec: number, read: LaneRead, win: { from: number; to: number } | null, P: ObjectiveRulesSpec['prio']): number {
  const roles = side === 'top' ? ['TOP'] : ['BOTTOM', 'UTILITY']
  // 02/12: gold and XP at the time itself (timelineState: line between the snapshots + kill bounties), not up to 60 s old.
  const ms = atSec * 1000
  const sum = (team: TeamId) => roles.reduce((s, r) => { const id = c.pidOf(team, r); return id == null ? s : s + c.tr.state.goldAt(id, ms) + c.tr.state.xpAt(id, ms) }, 0)
  let edge = sum(c.us) - sum(c.them)
  if (win) {
    const mid = ((win.from + win.to) / 2) * 1000
    for (const r of roles) {
      const id = c.pidOf(c.them, r)
      if (id != null && activeZone(c, id, mid) === null) edge += P.sideAbsentBonus
      const mine = c.pidOf(c.us, r)
      if (mine != null && activeZone(c, mine, mid) === null) edge -= P.sideAbsentBonus
    }
  }
  if (read.proof && read.proof !== 'suggested') edge += read.state === 'ours' ? P.sidePrioBonus : read.state === 'theirs' ? -P.sidePrioBonus : 0
  return edge
}

function blockedReason(c: Ctx, o: RawObjective, refSec: number): BlockedReason | null {
  const ms = refSec * 1000
  const winP = winProbAt(c.curve, ms)
  if (winP != null && (winP < OBJECTIVE_RULES_SPEC.garbage.low || winP > OBJECTIVE_RULES_SPEC.garbage.high)) return 'garbage'
  // Out of base unless surely in it (alive is exact, the base box needs a zone-precise position).
  const ours = c.idsOf(c.us).filter((id) => activeZone(c, id, ms) !== null).length
  const theirs = c.idsOf(c.them).filter((id) => activeZone(c, id, ms) !== null).length
  if (ours < theirs) return 'outnumbered'
  const jg = c.pidOf(c.us, 'JUNGLE')
  if (jg == null) return null
  if (activeZone(c, jg, ms) === null) return 'jungle-out'
  const p = zoneAt(c, jg, ms - 30_000)
  if (p) {
    const here = pitOf(o.kind), other = here === DRAGON_PIT ? BARON_PIT : DRAGON_PIT
    if (dist(p, other) < dist(p, here)) return 'jungle-away'
  }
  return null
}

/** The jungler started the objective: in the pit, a fight of ours around it, or we took it. */
function junglerEngaged(c: Ctx, o: RawObjective, refSec: number, P: ObjectiveRulesSpec['prio']): boolean {
  if (o.team === c.us) return true
  const jg = c.pidOf(c.us, 'JUNGLE')
  if (jg == null) return false
  const pit = pitOf(o.kind)
  const to = Math.min(o.atSec, refSec + P.engageSec)
  for (let s = refSec; s <= to; s += P.sampleSec) {
    if (activeNear(c, jg, s * 1000, pit, PIT_INSIDE_RADIUS) === true) return true
  }
  return c.tr.kills.some((k) => k.position && k.timestamp >= refSec * 1000 && k.timestamp <= to * 1000 && dist(k.position, pit) <= PIT_FIGHT_RADIUS
    && (c.tr.teamOf(k.killerId) === c.us || (k.assistingParticipantIds ?? []).some((a: number) => c.tr.teamOf(a) === c.us)))
}

function supportsWhoHelped(c: Ctx, o: RawObjective, refSec: number, P: ObjectiveRulesSpec['prio']): number[] {
  const sup = c.pidOf(c.us, 'UTILITY')
  if (sup == null) return []
  const sideLane: Lane = sideOf(o.kind) === 'top' ? 'TOP' : 'BOT'
  for (let s = Math.max(0, refSec - P.supportHelpSec); s <= refSec; s += P.sampleSec) {
    const p = activeZone(c, sup, s * 1000)
    if (!p) continue
    const l = laneOf(p)
    if (l === sideLane || l === 'MID') return [sup]
  }
  return []
}

// ── Crossmap ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Someone of ours was around the take: true / false, or null when an uncertain position could have been there (02/12). */
function wasContested(c: Ctx, o: RawObjective, X: ObjectiveRulesSpec['crossmap']): boolean | null {
  const pit = pitOf(o.kind)
  const tk = o.atSec * 1000
  const ours = c.idsOf(c.us)
  let unsure = false
  for (const id of ours) {
    const near = activeNear(c, id, tk, pit, PIT_FIGHT_RADIUS)
    if (near === true) return true
    if (near === undefined) unsure = true
  }
  const inFight = c.tr.kills.some((k) => k.position && k.timestamp >= tk - X.contestBeforeSec * 1000 && k.timestamp <= tk + X.contestAfterSec * 1000
    && dist(k.position, pit) <= PIT_FIGHT_RADIUS
    && (c.tr.teamOf(k.killerId) === c.us || c.tr.teamOf(k.victimId) === c.us || (k.assistingParticipantIds ?? []).some((a: number) => c.tr.teamOf(a) === c.us)))
  if (inFight) return true
  for (let s = o.atSec - X.contestPitSec; s <= o.atSec; s += X.sampleSec) {
    for (const id of ours) {
      const inPit = activeNear(c, id, s * 1000, pit, PIT_INSIDE_RADIUS)
      if (inPit === true) return true
      if (inPit === undefined) unsure = true
    }
  }
  return unsure ? null : false
}

/**
 * The same question on the best estimate of each position, trusted whatever its radius (the reading before 02/12): what
 * PROBABLY happened. Only used, and labelled « probable », when the sure reading cannot tell.
 */
function probablyContested(c: Ctx, o: RawObjective, X: ObjectiveRulesSpec['crossmap']): boolean {
  const pit = pitOf(o.kind)
  const tk = o.atSec * 1000
  const ours = c.idsOf(c.us)
  if (ours.some((id) => { const p = active(c, id, tk); return !!p && dist(p, pit) <= PIT_FIGHT_RADIUS })) return true
  for (let s = o.atSec - X.contestPitSec; s <= o.atSec; s += X.sampleSec) {
    if (ours.some((id) => { const p = active(c, id, s * 1000); return !!p && dist(p, pit) <= PIT_INSIDE_RADIUS })) return true
  }
  return false
}

function crossmapRead(c: Ctx, o: RawObjective, blocked: BlockedReason | null, X: ObjectiveRulesSpec['crossmap']): CrossmapRead {
  const opp = sideOf(o.kind) === 'bot' ? 'top' : 'bot'
  const from = (o.atSec - X.windowBeforeSec) * 1000, to = (o.atSec + X.windowAfterSec) * 1000
  const crossed = new Set<number>()
  const res = { objective: false, plates: 0, towers: 0, kills: 0, invade: false, numbers: false }
  const add = (...ids: number[]) => { for (const id of ids) if (c.tr.teamOf(id) === c.us && id > 0) crossed.add(id) }
  const oppLane: Lane = opp === 'top' ? 'TOP' : 'BOT'
  // An objective of the other pit taken by us.
  for (const x of rawObjectives(c)) {
    if (x.team === c.us && sideOf(x.kind) === opp && x.atSec * 1000 >= from && x.atSec * 1000 <= to) { res.objective = true; add(x.killer, ...x.assists) }
  }
  // Plates and towers of the other side (and the mid plates, which count for the mid).
  const near = (id: number, p: Point | null, t: number) => !!p && activeNear(c, id, t, p, X.plateRadius) === true
  for (const pl of c.plates) {
    if (pl.by !== c.us || pl.t < from || pl.t > to || (pl.lane !== oppLane && pl.lane !== 'MID')) continue
    res.plates++
    add(pl.killer, ...pl.assists)
    for (const id of c.idsOf(c.us)) if (near(id, pl.pos, pl.t)) add(id)
  }
  for (const tw of c.towers) {
    if (tw.by !== c.us || tw.t < from || tw.t > to || tw.lane !== oppLane) continue
    res.towers++
    add(tw.killer, ...tw.assists)
  }
  // Takedowns on the other half of the map.
  for (const k of c.tr.kills) {
    if (k.timestamp < from || k.timestamp > to || !k.position || !onSide(k.position, opp) || c.tr.teamOf(k.killerId) !== c.us) continue
    res.kills++
    add(k.killerId, ...(k.assistingParticipantIds ?? []))
  }
  // The jungler invades: camps cleared on the other half, in the enemy jungle.
  const jg = c.pidOf(c.us, 'JUNGLE')
  const pts = samples(from, to, X.sampleSec * 1000)
  if (jg != null) {
    const i0 = Math.max(0, Math.floor(from / 60000)), i1 = Math.min(c.tr.frames.length - 1, Math.ceil(to / 60000))
    const cs = (i: number) => Number(c.tr.pframe(i, jg)?.jungleMinionsKilled) || 0
    const inEnemyJungle = pts.filter((t) => { const p = activeZone(c, jg, t); return p != null && onSide(p, opp) && laneOf(p) === 'JUNGLE' && (c.us === 100 ? p.x + p.y > 15000 : p.x + p.y < 15000) }).length
    if (cs(i1) - cs(i0) >= X.invadeMinCs && inEnemyJungle >= 2) { res.invade = true; add(jg) }
  }
  // A numbers advantage on the other half: at least two of ours around a point where fewer of theirs stand (and one of them).
  let streak = 0
  for (const t of pts) {
    const mine = c.idsOf(c.us).map((id) => ({ id, p: activeZone(c, id, t) })).filter((x): x is { id: number; p: Point } => !!x.p && onSide(x.p, opp) && territoryOf(x.p, c.us) === 'enemy')
    const foes = c.idsOf(c.them).map((id) => activeZone(c, id, t)).filter((p): p is Point => !!p)
    let hit = false
    for (const m of mine) {
      const around = mine.filter((x) => dist(x.p, m.p) <= X.numbersRadius)
      const against = foes.filter((p) => dist(p, m.p) <= X.numbersRadius).length
      if (around.length >= 2 && against >= 1 && around.length > against) { if (streak + 1 >= X.numbersMinSamples) add(...around.map((x) => x.id)); hit = true }
    }
    streak = hit ? streak + 1 : 0
    if (streak >= X.numbersMinSamples) res.numbers = true
  }
  // Time spent on the other half, role by role.
  const span = Math.max(1, pts.length)
  for (const role of X.roles) {
    const id = c.pidOf(c.us, role)
    if (id == null) continue
    const there = pts.filter((t) => { const p = activeZone(c, id, t); return p != null && onSide(p, opp) && laneOf(p) !== HOME_LANE[role] && dist(p, pitOf(o.kind)) > PIT_FIGHT_RADIUS }).length
    if (there / span >= (X.presenceShare[role] ?? 0.5)) crossed.add(id)
  }
  // The team verdict reads proven resources only, worth at least tradeMinShare of the objective (30/11); time spent on
  // the other half is a per-player figure (`crossed`).
  const minutes = o.atSec / 60
  const objectiveValue = objectiveGoldEq(OBJECTIVE_WEIGHT[o.kind], minutes)
  const value = Math.round(res.plates * plateGold(minutes) + res.towers * X.towerGold + res.kills * X.killGold + (res.objective ? objectiveValue : 0))
  const traded = value > 0 && value >= X.tradeMinShare * objectiveValue
  return { verdict: traded ? 'traded' : blocked ? 'justified' : 'no-trade', resources: res, crossed: [...crossed].sort((a, b) => a - b), value, objectiveValue }
}

// ── Late game (phase 2) ─────────────────────────────────────────────────────────────────────────────────────────

const isSideLane = (p: Point) => { const l = laneOf(p); return l === 'TOP' || l === 'BOT' }

/** Living allies of `id` within `radius` at `ms`. */
function alliesAround(c: Ctx, id: number, ms: number, radius: number): number {
  const p = c.tr.posAt(id, ms)
  if (!p) return 0
  return c.idsOf(c.us).filter((x) => x !== id && alive(c, x, ms) && (() => { const q = c.tr.posAt(x, ms); return !!q && dist(q, p) <= radius })()).length
}

/** At the objective: near the pit around the take, or in a kill around it. */
function presentAtObjective(c: Ctx, o: RawObjective, id: number, L: ObjectiveRulesSpec['late']): boolean {
  const pit = pitOf(o.kind)
  const from = (o.atSec - L.presentBeforeSec) * 1000, to = (o.atSec + L.presentAfterSec) * 1000
  for (const t of samples(from, to, L.sampleSec * 1000)) { const p = active(c, id, t); if (p && dist(p, pit) <= L.presentRadius) return true }
  return c.tr.kills.some((k) => k.timestamp >= from && k.timestamp <= to && k.position && dist(k.position, pit) <= L.presentRadius && (c.tr.involves(k, id) || k.victimId === id))
}

function botlaneLate(c: Ctx, o: RawObjective, refSec: number, id: number, L: ObjectiveRulesSpec['late']): BotlaneLate {
  const ref = refSec * 1000
  const side = sideOf(o.kind)
  const diedAlone = c.tr.kills.some((k) => k.victimId === id && k.timestamp >= ref - L.diedLookbackSec * 1000 && k.timestamp <= ref
    && k.position && isSideLane(k.position) && alliesAround(c, id, k.timestamp, L.allyRadius) === 0)
  if (diedAlone) return 'died-alone'
  let n = 0, alone = 0
  for (const back of L.botlaneSamplesSec) {
    const t = ref - back * 1000
    const p = active(c, id, t)
    if (!p) continue
    n++
    if (isSideLane(p) && alliesAround(c, id, t, L.allyRadius) === 0) alone++
  }
  if (n === 0) return 'away'
  // The benchmark: in a side lane on the objective's side at the first snapshot (a wave picked up), then at the objective.
  const first = active(c, id, ref - (L.botlaneSamplesSec[0] ?? 60) * 1000)
  const sideAndBack = !!first && isSideLane(first) && halfOf(first) === side && presentAtObjective(c, o, id, L)
  if (sideAndBack) return 'side-and-back'
  return alone === n ? 'alone' : 'grouped'
}

function topLate(c: Ctx, o: RawObjective, refSec: number, id: number, L: ObjectiveRulesSpec['late']): TopLate {
  const side = sideOf(o.kind)
  const from = (refSec - L.windowBeforeSec) * 1000, to = (o.atSec + L.windowAfterSec) * 1000
  const foes = c.idsOf(c.them)
  let n = 0, opposite = 0, held = 0, alone = 0
  for (const t of samples(from, to, L.sampleSec * 1000)) {
    const p = active(c, id, t)
    if (!p) continue
    n++
    if (isSideLane(p) && halfOf(p) !== side) opposite++
    if (alliesAround(c, id, t, L.allyRadius) === 0) alone++
    if (foes.some((e) => alive(c, e, t) && (() => { const q = c.tr.posAt(e, t); return !!q && dist(q, p) <= L.holdRadius })())) held++
  }
  if (n === 0) return 'away'
  if (presentAtObjective(c, o, id, L)) return 'at-objective'
  const near = (pos: Point | null, t: number) => { const q = active(c, id, t); return !!q && !!pos && dist(q, pos) <= L.resourceRadius }
  const resource = [...c.plates, ...c.towers].some((x) => x.by === c.us && x.t >= from && x.t <= to && (x.killer === id || x.assists.includes(id) || near(x.pos, x.t)))
    || c.tr.kills.some((k) => k.timestamp >= from && k.timestamp <= to && c.tr.involves(k, id) && k.position && halfOf(k.position) !== side)
  const onOpposite = opposite / n >= L.oppositeShare
  if (onOpposite && resource) return 'split-resource'
  if (onOpposite && held >= L.holdMinSamples) return 'split-holds'
  if (alone / n < L.aloneShare) return 'grouped'
  if (onOpposite) return 'split-no-pressure'
  const at = c.tr.posAt(id, refSec * 1000)
  if (at && isSideLane(at) && halfOf(at) === side) return 'alone-objective-side'
  if (at && laneOf(at) === 'MID') return 'alone-mid'
  return 'alone-elsewhere'
}

/** The late-game organisation of our ADC, support and top around one objective (report § 2-4). */
function lateRead(c: Ctx, o: RawObjective, refSec: number, L: ObjectiveRulesSpec['late']): LateRead {
  const wcs = winconsAt(c.wincon.ours, refSec)
  const isWc = (id: number) => wcs.includes(id)
  const botlane: LateRead['botlane'] = []
  for (const role of ['BOTTOM', 'UTILITY'] as const) {
    const id = c.pidOf(c.us, role)
    if (id != null) botlane.push({ pid: id, role, read: botlaneLate(c, o, refSec, id, L), winCondition: isWc(id) })
  }
  const topId = c.pidOf(c.us, 'TOP')
  const champ = topId == null ? null : c.tr.parts.find((p) => p.participantId === topId)?.championName
  return { botlane, top: topId == null ? null : { pid: topId, tank: isTank(champ), read: topLate(c, o, refSec, topId, L), winCondition: isWc(topId) } }
}

/** The half of the map all our win conditions stand on at `refSec` (from 14:00; mid excluded), or null. */
function winconSideAt(c: Ctx, refSec: number): 'top' | 'bot' | null {
  if (refSec < WINCON_SPEC.playFromSec) return null
  const sides = winconsAt(c.wincon.ours, refSec).map((id) => active(c, id, refSec * 1000)).filter((p): p is Point => !!p && laneOf(p) !== 'MID').map(halfOf)
  return sides.length && sides.every((x) => x === sides[0]) ? sides[0] : null
}

// ── Objectives ──────────────────────────────────────────────────────────────────────────────────────────────────

export function objectiveEntries(c: Ctx, spec: ObjectiveRulesSpec = OBJECTIVE_RULES_SPEC): ObjectiveRuleEntry[] {
  const P = spec.prio
  const raws = rawObjectives(c)
  const out: ObjectiveRuleEntry[] = []
  const unread: LaneRead = { state: 'unknown', proof: null, signal: null }
  for (const o of raws) {
    c.reads.reads = 0; c.reads.spot = 0; c.reads.zone = 0
    const refSec = o.atSec >= spec.late.fromSec ? Math.max(referenceSec(c, o, P), o.atSec - spec.late.refBeforeTakeSec) : referenceSec(c, o, P)
    const win = climaxWindow(refSec, o.atSec, P)
    const side = sideOf(o.kind)
    const pw = prioWindow(refSec)
    const read = (lane: Lane) => (pw ? linePrioAt(c, lane, pw[0], pw[1]) : unread)
    const sideLane = read(side === 'top' ? 'TOP' : 'BOT')
    const mid = read('MID')
    const w = win ? { from: win.fromSec, to: win.toSec } : null
    const atEdge = win ? win.fromSec : refSec
    const topRead = side === 'top' ? sideLane : read('TOP')
    const botRead = side === 'bot' ? sideLane : read('BOT')
    const top = sideEdgeOf(c, 'top', atEdge, topRead, w, P)
    const bot = sideEdgeOf(c, 'bot', atEdge, botRead, w, P)
    // From 14:00 the side to play is the side of our win conditions when they all stand on one (phase 3, § 7); else sideEdge.
    const winconSide = winconSideAt(c, refSec)
    const favoured = winconSide ?? (bot - top >= P.sideGap && bot >= P.sideMinEdge ? 'bot' : top - bot >= P.sideGap && top >= P.sideMinEdge ? 'top' : null)
    const otherSide = side === 'top' ? 'bot' : 'top'
    const otherSideAvailable = raws.some((x) => x !== o && sideOf(x.kind) === otherSide && x.spawnSec <= refSec + P.otherSideAvailSec && x.atSec > refSec)
    const edgeMs = atEdge * 1000
    const jg = c.pidOf(c.us, 'JUNGLE'), ejg = c.pidOf(c.them, 'JUNGLE')
    const lvl = (id: number) => c.tr.state.levelAt(id, edgeMs)
    const junglerEdge = jg != null && ejg != null && c.tr.state.goldAt(jg, edgeMs) - c.tr.state.goldAt(ejg, edgeMs) >= P.junglerEdgeGold && lvl(jg) - lvl(ejg) >= P.junglerEdgeLevels
    const blocked = blockedReason(c, o, refSec)
    const theirs = o.team !== c.us
    const contested = theirs ? wasContested(c, o, spec.crossmap) : null
    const engaged = junglerEngaged(c, o, refSec, P), helped = supportsWhoHelped(c, o, refSec, P)
    const contestedProbable = theirs && contested == null ? probablyContested(c, o, spec.crossmap) : undefined
    const crossmap = theirs && (contested === false || contestedProbable === false)
      ? { ...crossmapRead(c, o, blocked, spec.crossmap), sure: contested === false } : null
    const positions = { ...c.reads }
    out.push({
      kind: o.kind, atSec: o.atSec, spawnSec: o.spawnSec, refSec, ours: !theirs, side,
      window: pw, sideLane, mid,
      edge: { top: Math.round(top), bot: Math.round(bot), favoured, otherSideAvailable, junglerEdge, winconSide },
      blocked, engaged, helped, contested, ...(contestedProbable !== undefined ? { contestedProbable } : {}), crossmap, positions,
      context: prioContext(c, o.kind, refSec),
      late: refSec >= spec.late.fromSec && blocked !== 'garbage' ? lateRead(c, o, refSec, spec.late) : null,
    })
  }
  return out
}

// ── Duo botlane ─────────────────────────────────────────────────────────────────────────────────────────────────

function roamEntries(c: Ctx, match: any, timeline: any, pid: number | undefined, T: RoamThresholds): RoamEntry[] {
  if (pid == null) return []
  return roamLedger(match, timeline, pid, T, c.tr)?.entries ?? []
}

/** Deaths of our ADC / support while the partner was away, with the fault read from the report's table (§ 3.2). */
export function duoDeaths(c: Ctx, match: any, timeline: any, spec: ObjectiveRulesSpec = OBJECTIVE_RULES_SPEC, T: RoamThresholds = ROAM_THRESHOLDS as RoamThresholds): DuoDeath[] {
  const D = spec.duo
  const adc = c.pidOf(c.us, 'BOTTOM'), sup = c.pidOf(c.us, 'UTILITY')
  const eAdc = c.pidOf(c.them, 'BOTTOM')
  if (adc == null || sup == null) return []
  const supRoams = roamEntries(c, match, timeline, sup, T)
  const adcRoams = roamEntries(c, match, timeline, adc, T)
  const out: DuoDeath[] = []
  const regrouped = (id: number, ms: number): boolean => {
    const p = c.tr.posAt(id, ms)
    if (!p) return false
    return c.idsOf(c.us).filter((x) => x !== id && x !== adc && x !== sup && active(c, x, ms)).filter((x) => { const q = c.tr.posAt(x, ms); return !!q && dist(q, p) <= D.regroupRadius }).length >= D.regroupAllies
  }
  const away = (partner: number, self: number, ms: number): boolean => {
    if (!active(c, partner, ms)) return !c.tr.lives.get(partner)?.some((d) => d.ts <= ms && d.ts >= ms - D.sameFightSec * 1000)
    const p = c.tr.posAt(partner, ms), s = c.tr.posAt(self, ms)
    if (!p || !s) return false
    return dist(p, s) > D.absentDistance && !regrouped(partner, ms)
  }

  for (const k of c.tr.kills) {
    const victim = k.victimId as number
    if ((victim !== adc && victim !== sup) || !k.position) continue
    const t = k.timestamp
    const sampleMs = t - D.lookbackSec * 1000
    const partner = victim === adc ? sup : adc
    if (!away(partner, victim, sampleMs)) continue
    const attackers = (k.killerId > 0 ? 1 : 0) + (k.assistingParticipantIds ?? []).length
    const pos: Point = k.position
    const at = Math.round(t / 1000)
    const after14 = at >= D.after14Sec
    const team = c.us
    const roamEntry = (victim === adc ? supRoams : adcRoams).find((e) => at >= e.fromSec && at <= e.backSec + 15)
    const tower = standingTower(c, team, 'BOT', t)
    const oppTower = standingTower(c, c.them, 'BOT', t)
    const dive = !!tower && (dist(pos, tower) <= D.diveTowerRadius || tempoLineD(pos, team) < tempoLineD(tower, team))
    const base = { tSec: at, pid: victim, role: (victim === adc ? 'BOTTOM' : 'UTILITY') as 'BOTTOM' | 'UTILITY', attackers, after14, roam: !!roamEntry }
    const done = (fault: DuoFault, reason: DuoReason): void => { out.push({ ...base, fault, reason }) }
    const fi = Math.max(0, Math.floor(t / 60000) - 1)
    const lvl = (id: number) => Number(c.tr.pframe(fi, id)?.level) || 1

    if (victim === adc) {
      const behind = eAdc != null && (c.tr.goldOf(fi, adc) - c.tr.goldOf(fi, eAdc) <= -D.adcBehindGold || lvl(eAdc) - lvl(adc) >= D.adcBehindLevels)
      if (behind) { done('none', 'adc-behind'); continue }
      if (roamEntry) {
        // Reset after a crash, ADC stayed: the ADC's fault when he dies out of his tower.
        const stayed = !c.tr.shopsOf(adc).some((s) => s >= (roamEntry.fromSec - D.crashLookbackSec) * 1000 && s <= t)
        if (roamEntry.timer === 'after-recall' && stayed) { done(dive ? 'none' : 'adc', 'reset-after-crash'); continue }
        if (attackers < D.minAttackers) { done('none', 'solo-kill'); continue }
        if (dive) { done('support', 'dive'); continue }
        const badTimer = roamEntry.timer === 'bad' || roamEntry.timer === 'none'
        const waveNotCrashed = !oppTower || (teamSignal(c, 'BOT', team, roamEntry.fromSec - 25, roamEntry.fromSec, spec.prio).level < 2)
        const farming = !!tower && !!oppTower && dist(pos, tower) <= dist(tower, oppTower) / 2 + D.farmAdvanceMargin
        const ownedKillOrPlate = c.tr.kills.some((x) => x.killerId === adc && x.timestamp >= t - D.killLookbackSec * 1000 && x.timestamp < t)
          || c.plates.some((x) => x.killer === adc && x.t >= t - D.killLookbackSec * 1000 && x.t <= t)
        if (badTimer && waveNotCrashed && farming && laneOf(pos) === 'BOT') { done(ownedKillOrPlate ? 'shared' : 'support', 'forced-advance'); continue }
        done('shared', 'out-of-tower'); continue
      }
      // No roam of the ledger: the support is dead, in base or elsewhere. The ADC who stood past the middle is at fault.
      if (attackers < 1) { done('none', 'none'); continue }
      const advanced = !!tower && !!oppTower && dist(pos, oppTower) < dist(pos, tower)
      done(advanced ? 'adc' : 'none', advanced ? 'adc-advanced' : 'none')
    } else {
      if (attackers < D.minAttackers) { done('none', 'solo-kill'); continue }
      const advanced = !!tower && !!oppTower && dist(pos, oppTower) < dist(pos, tower)
      if (advanced) { done('support', 'support-advanced'); continue }
      const adcActive = !!active(c, adc, sampleMs)
      done(adcActive || roamEntry ? 'adc' : 'none', adcActive || roamEntry ? 'adc-left' : 'none')
    }
  }
  return out
}

/** Stretches where the ADC stood past the middle of the lane with the support away (and whether he died in one). */
export function adcAdvances(c: Ctx, spec: ObjectiveRulesSpec = OBJECTIVE_RULES_SPEC): DuoAdvance[] {
  const D = spec.duo
  const adc = c.pidOf(c.us, 'BOTTOM'), sup = c.pidOf(c.us, 'UTILITY')
  if (adc == null || sup == null) return []
  const end = (c.tr.frames.length - 1) * 60_000
  const runs: DuoAdvance[] = []
  let start: number | null = null
  const stepMs = D.advanceStepSec * 1000
  const isOut = (ms: number): boolean => {
    const p = active(c, adc, ms)
    if (!p || laneOf(p) !== 'BOT') return false
    const tower = standingTower(c, c.us, 'BOT', ms), opp = standingTower(c, c.them, 'BOT', ms)
    if (!tower || !opp || dist(p, opp) >= dist(p, tower)) return false
    const sp = active(c, sup, ms)
    return !sp || dist(sp, p) > D.absentDistance
  }
  for (let t = 120_000; t <= end; t += stepMs) {
    if (isOut(t)) { if (start == null) start = t } else if (start != null) { if (t - start >= D.advanceMinSec * 1000) runs.push({ fromSec: start / 1000, toSec: t / 1000, died: false }); start = null }
  }
  if (start != null && end - start >= D.advanceMinSec * 1000) runs.push({ fromSec: start / 1000, toSec: end / 1000, died: false })
  const merged: DuoAdvance[] = []
  for (const r of runs) {
    const last = merged[merged.length - 1]
    if (last && r.fromSec - last.toSec < D.advanceMergeSec) last.toSec = r.toSec
    else merged.push({ ...r })
  }
  for (const r of merged) r.died = c.tr.kills.some((k) => k.victimId === adc && k.timestamp / 1000 >= r.fromSec && k.timestamp / 1000 <= r.toSec + D.lookbackSec)
  return merged
}

// ── Entry point ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The whole block for one game, seen from `ourTeamId`. Null when the pair cannot be read (no frames, no participants). */
export function objectiveRules(match: any, timeline: any, ourTeamId: TeamId, track?: LedgerTrack | null, spec: ObjectiveRulesSpec = OBJECTIVE_RULES_SPEC): ObjectiveRulesBlock | null {
  const c = buildCtx(match, timeline, ourTeamId, track)
  if (!c) return null
  const objectives = objectiveEntries(c, spec)
  const duo = { deaths: duoDeaths(c, match, timeline, spec), advances: adcAdvances(c, spec) }
  // One death, one reading: duo → late game → enemy win condition → far from ours. A death read by the duo (a fault) or
  // by the late game (died alone in a side lane before an objective) carries no win condition tag.
  const readElsewhere = (pid: number, tSec: number) =>
    duo.deaths.some((d) => d.pid === pid && Math.abs(d.tSec - tSec) <= 2 && d.fault !== 'none')
    || objectives.some((o) => o.late?.botlane.some((b) => b.pid === pid && b.read === 'died-alone') && tSec >= o.refSec - spec.late.diedLookbackSec && tSec <= o.refSec)
  const wincon: WinconBlock = { ...c.wincon, deaths: c.wincon.deaths.map((d) => (d.tag && readElsewhere(d.pid, d.tSec) ? { ...d, tag: null } : d)) }
  return {
    v: spec.version,
    roles: c.tr.parts.filter((p) => p.teamId === ourTeamId).map((p) => ({ pid: p.participantId as number, role: c.tr.positionOf(p) })),
    objectives,
    duo,
    wincon,
  }
}

/** A block this code can show: the current version, or an older one of the same shape (readableFrom). */
export const isReadableObjectiveRules = (b: unknown): b is ObjectiveRulesBlock =>
  !!b && typeof b === 'object' && Number.isInteger((b as ObjectiveRulesBlock).v) && (b as ObjectiveRulesBlock).v >= OBJECTIVE_RULES_SPEC.readableFrom
  && (b as ObjectiveRulesBlock).v <= OBJECTIVE_RULES_SPEC.version && Array.isArray((b as ObjectiveRulesBlock).objectives)

/** A block of the current version (an older one is computed again where the raw timeline is at hand). */
export const hasCurrentObjectiveRules = (b: unknown): b is ObjectiveRulesBlock =>
  !!b && typeof b === 'object' && (b as ObjectiveRulesBlock).v === OBJECTIVE_RULES_SPEC.version && Array.isArray((b as ObjectiveRulesBlock).objectives)
