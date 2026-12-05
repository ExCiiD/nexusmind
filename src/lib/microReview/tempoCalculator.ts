/**
 * Tempo calculator (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md): time a player spends in the river, in the enemy jungle,
 * out of their lane and on a lane that is not theirs; and what each instant of the game was for — combat, resource,
 * silent tempo (no resource taken, but preparing something: a flank, vision, the walk back to lane, an objective) or dead
 * tempo (nothing). Pure: reads a LedgerTrack (Match-V5 + Timeline-V5, plus the minimap readings when the desktop read
 * the recording) and returns figures; nothing is fetched.
 *
 * The timeline gives XP / CS once a minute and positions between anchors as estimates with a radius: every zone time
 * comes with a range (the confidence disc is probed), and every class that rests on a guess is counted apart.
 */
import { JUNGLE_CAMPS, dist, inBaseBox, onLane, zoneOf as mapZoneOf, type Point, type TeamId, type Zone } from './geometry'
import { POSITION_SPEC, nearOf, type PositionEstimate } from './positionTrack'
import { SESSION_SHEET_SPEC, enemyCampsTaken } from './sessionSheetRules'
import { DETECTOR_SPEC } from './anomalyDetector'
import type { LedgerTrack } from './ledgerCore'

export const TEMPO_SPEC = {
  version: 3,
  /** Sample step (s). */
  stepSec: 5,
  /** Activity (combat / resource / silent / dead) is read from here: first waves in contact, camps up since 0:55-1:07. */
  activeStartSec: SESSION_SHEET_SPEC.prio.firstWaveSec,
  combat: {
    /** In combat from this long before a kill… */
    beforeSec: SESSION_SHEET_SPEC.fights.gapSec,
    /** …to this long after it… */
    afterSec: 5,
    /** …when involved in it, or this close to it (fights validated on 05/12). */
    nearRadius: SESSION_SHEET_SPEC.fights.nearRadius,
  },
  resource: {
    /** An objective, a building or a plate of the player this close in time: taking resources. */
    eventSec: 8,
    /** This close to a camp centre during a minute with jungle CS: farming the camp. */
    campRadius: SESSION_SHEET_SPEC.camps.campRadius,
  },
  reach: {
    /** The next productive moment is looked for this far ahead. */
    horizonSec: 45,
    /** Walking speed without boots (low on purpose: the player is given time to get there). */
    walkSpeed: 340,
    /** Extra seconds on top of the walk. */
    slackSec: 10,
  },
  objective: {
    /** An epic monster falling this long after an idle instant… */
    horizonSec: 90,
    /** …this close to the player: setting it up. */
    radius: 2800,
  },
  reward: {
    /** A reward within this long after an idle stretch requalifies it… */
    afterSec: 20,
    /** …up to this long back from its end. */
    maxRequalifySec: 60,
    /** A dead stretch keeps the delay of the next reward up to this (shown, never requalifies). */
    noteSec: 60,
  },
  idle: {
    /** Idle runs shorter than this are a beat between two actions, not dead tempo. */
    minSec: 10,
  },
  /** v3 (P1, P2): the zone times are read in the laning phase only; without a minimap, on the exact snapshots. */
  zones: {
    fromSec: SESSION_SHEET_SPEC.prio.firstWaveSec,
    untilSec: 840,
    /** Snapshots used without a minimap: one per minute, from this minute to that one (each stands for 60 s). */
    frameFromMin: 2,
    frameToMin: 13,
  },
  late: {
    /** « Productive share » is read from here on… */
    fromSec: 1500,
    /** …in games with at least this much time alive out of base after it. */
    minOutSec: 120,
  },
  recall: {
    /** A visit to the shop: purchases closer than this are the same visit (anomalyDetector.tradeRecall). */
    visitGapSec: DETECTOR_SPEC.tradeRecall.visitGapSec,
    /** The recall started this long before the purchase. */
    channelSec: DETECTOR_SPEC.tradeRecall.channelSec,
    /** A recall started this long or less before an epic monster spawns leaves the player out of its opening. */
    beforeSpawnSec: DETECTOR_SPEC.tradeRecall.beforeSpawnSec,
  },
  still: {
    /** Minimap only: all readings within ± this (s)… */
    halfWindowSec: 5,
    /** …inside a box this wide (units)… */
    maxSpan: 300,
    /** …with at least this many readings: standing still. */
    minReadings: 6,
  },
} as const
export type TempoSpec = typeof TEMPO_SPEC

/**
 * A side lane cuts its corner: the wave meets on the straight line between the two outer turrets, outside the edge
 * corridor of geometry.laneOf. A point this close to that line is on the lane (v2, 05/12: on 474 games, 18-20 % of the
 * exact snapshots of top and bot laners before 10:00 stood there and read « river »).
 */
/** The zone of a point for the tempo: geometry.zoneOf, with the corner of the side lanes read as the lane. */
export function tempoZoneOf(p: Point, team: TeamId): Zone {
  const z = mapZoneOf(p, team)
  if (z !== 'top-river' && z !== 'bot-river' && z !== 'own-jungle' && z !== 'enemy-jungle') return z
  if (onLane(p, 'TOP')) return 'top-lane'
  if (onLane(p, 'BOT')) return 'bot-lane'
  return z
}
const zoneOf = tempoZoneOf

export type OwnLane = 'top-lane' | 'mid-lane' | 'bot-lane'
export const LANE_ZONES: readonly Zone[] = ['top-lane', 'mid-lane', 'bot-lane']

/** The lane of a role (teamPosition); null for the jungler or an unknown role. */
export function ownLaneOf(role: string | null | undefined): OwnLane | null {
  switch (String(role ?? '').toUpperCase()) {
    case 'TOP': return 'top-lane'
    case 'MIDDLE': case 'MID': return 'mid-lane'
    case 'BOTTOM': case 'ADC': case 'UTILITY': case 'SUPPORT': return 'bot-lane'
    default: return null
  }
}

export type ZoneMeasure = 'river' | 'enemyJungle' | 'offLane'
/** The selection the user validated on 05/12 (rapport § 7.5), in its order of value. */
export type TempoMeasure = 'downTime' | 'deadTempo' | 'forcedResets' | 'objectivePresence' | 'jungleDiff' | ZoneMeasure | 'productiveLate' | 'badRecalls'
export const TEMPO_MEASURES: readonly TempoMeasure[] = ['downTime', 'deadTempo', 'forcedResets', 'objectivePresence', 'jungleDiff', 'river', 'enemyJungle', 'offLane', 'productiveLate', 'badRecalls']
/** Roles the river and the enemy jungle are read for (§ 7.5 rank 6): the two roles whose job is there before 14:00. */
const ROAMING_ROLES: readonly string[] = ['JUNGLE', 'UTILITY']

/**
 * The zone predicates (rapport § 3 and § 7.5), by role: river and enemy jungle for the jungler and the support, out of
 * one's lane for the laners. null = the measure does not apply to that role. « Another lane » left on 05/12 (P3: no link
 * with the result; the roam ledger tells what a roam brought).
 */
export function zonePredicate(measure: ZoneMeasure, role: string | null | undefined): ((z: Zone) => boolean) | null {
  const r = String(role ?? '').toUpperCase()
  switch (measure) {
    case 'river': return ROAMING_ROLES.includes(r) ? (z) => z === 'top-river' || z === 'bot-river' : null
    case 'enemyJungle': return ROAMING_ROLES.includes(r) ? (z) => z === 'enemy-jungle' : null
    case 'offLane': { const lane = ownLaneOf(r); return lane ? (z) => z !== 'own-base' && z !== lane : null }
  }
}

/** The centre of the confidence disc and 8 points of its circle (rapport § 2.1); the centre alone when exact. */
export function probePoints(e: Pick<PositionEstimate, 'pos' | 'radius'>): Point[] {
  const out: Point[] = [e.pos]
  if (e.radius > 0) for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4
    out.push({ x: e.pos.x + e.radius * Math.cos(a), y: e.pos.y + e.radius * Math.sin(a) })
  }
  return out
}

/** Value / sure / possible of a zone predicate on one estimate. */
export function probeZone(e: Pick<PositionEstimate, 'pos' | 'radius'>, team: TeamId, pred: (z: Zone) => boolean): { value: boolean; sure: boolean; possible: boolean } {
  const hits = probePoints(e).map((p) => pred(zoneOf(p, team)))
  return { value: hits[0], sure: hits.every(Boolean), possible: hits.some(Boolean) }
}

/** Standing still on the minimap readings (flat [sec, x, y, score, …]) around `sec`; undefined without enough readings. */
export function stillAt(readings: ArrayLike<number> | null | undefined, sec: number, S = TEMPO_SPEC.still): boolean | undefined {
  if (!readings) return undefined
  let n = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let i = 0; i + 3 < readings.length; i += 4) {
    const s = readings[i]
    if (s < sec - S.halfWindowSec) continue
    if (s > sec + S.halfWindowSec) break
    const x = readings[i + 1], y = readings[i + 2]
    n++
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
  }
  if (n < S.minReadings) return undefined
  return maxX - minX <= S.maxSpan && maxY - minY <= S.maxSpan
}

export interface TempoRange { sec: number; minSec: number; maxSec: number }
export type ActivityClass = 'down' | 'base' | 'combat' | 'resource' | 'silent' | 'idle'
export const ACTIVITY_CLASSES: readonly ActivityClass[] = ['combat', 'resource', 'silent', 'idle', 'base', 'down']
export type SilentReason = 'objective' | 'transit' | 'flank' | 'vision' | 'setup' | 'reward' | 'gap'
export const SILENT_REASONS: readonly SilentReason[] = ['transit', 'flank', 'vision', 'objective', 'setup', 'reward', 'gap']

export interface DeadStretch {
  fromSec: number
  toSec: number
  zone: Zone | null
  /** Seconds from the end of the stretch to the player's next reward, when under reward.noteSec (too late to requalify). */
  nextRewardSec: number | null
  /** Most of its samples rest on an uncertain position. */
  uncertain: boolean
}

export interface TempoZones {
  /**
   * How the zones were read (P2): 'minimap' = every 5 s on the recording's readings, with the range of § 2.1;
   * 'frames' = on the exact snapshots only (one per minute, each standing for 60 s), with no estimate.
   */
  method: 'minimap' | 'frames'
  /** Instants read (alive, out of the own base, in the laning window). */
  samples: number
  /** Their time: the denominator of the zone shares. */
  aliveOutSec: number
  river: TempoRange | null
  enemyJungle: TempoRange | null
  offLane: TempoRange | null
}

/** An epic monster recall: a chosen back started within recall.beforeSpawnSec before a spawn. */
export interface SpawnRecall { atSec: number; objective: 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'; spawnSec: number }

export interface TempoActivity {
  /** Alive, out of the base platform, from activeStartSec: the denominator of the activity shares. */
  windowSec: number
  seconds: Record<ActivityClass, number>
  silentBy: Record<SilentReason, number>
  /** Dead tempo resting on a position known only beyond the zone radius. */
  idleUncertainSec: number
  /** Silent « transit » that assumes the player walked (no minimap to prove it). */
  silentAssumedSec: number
  stretches: DeadStretch[]
}

export interface TempoGame {
  v: number
  stepSec: number
  lane: OwnLane | null
  isJungler: boolean
  positions: 'minimap' | 'timeline'
  durationSec: number
  zones: TempoZones
  activity: TempoActivity
  /** Time dead from activeStartSec, and the length of the game from there (rank 1). */
  down: { sec: number; gameSec: number }
  /** Visits to the base: those that follow a death, and those the player chose (rank 3). */
  resets: { afterDeath: number; chosen: number }
  /** Epic monsters that fell while the player was alive: proven within objective.radius, or not settled (rank 4). */
  objectives: { n: number; present: number; unsettled: number }
  /** Junglers: jungle CS minus the opposing jungler's at 10 and 15 min, and enemy camps taken (rank 5). null otherwise. */
  jungle: { csDiff10: number | null; csDiff15: number | null; enemyCamps: number } | null
  /** Resource + combat time and time alive out of base after late.fromSec; null in a shorter game (rank 7). */
  late: { productiveSec: number; outSec: number } | null
  /** Chosen backs (first purchase of a visit, alive the minute before), and those started just before a spawn (rank 8). */
  recalls: { chosen: number; beforeSpawn: SpawnRecall[] }
}

/** When each epic monster spawns in a game (ms), from the 2026 clock (DETECTOR_SPEC.spawns) and the kills of the timeline. */
export function epicSpawns(events: readonly any[], endMs: number, teamOf: (id: number) => number | undefined, P = DETECTOR_SPEC.spawns): Array<{ ms: number; objective: SpawnRecall['objective'] }> {
  const out: Array<{ ms: number; objective: SpawnRecall['objective'] }> = [
    { ms: P.firstDragonSec * 1000, objective: 'dragon' }, { ms: P.grubsSec * 1000, objective: 'grubs' },
    { ms: P.heraldSec * 1000, objective: 'herald' }, { ms: P.baronSec * 1000, objective: 'baron' },
  ]
  const dragons = new Map<number, number>()
  for (const e of events) {
    if (e?.type !== 'ELITE_MONSTER_KILL' || typeof e.timestamp !== 'number') continue
    if (e.monsterType === 'BARON_NASHOR') out.push({ ms: e.timestamp + P.baronRespawnSec * 1000, objective: 'baron' })
    if (e.monsterType !== 'DRAGON') continue
    if (e.monsterSubType === 'ELDER_DRAGON') { out.push({ ms: e.timestamp + P.elderRespawnSec * 1000, objective: 'elder' }); continue }
    const team = Number(e.killerTeamId ?? teamOf(e.killerId)) || 0
    const n = (dragons.get(team) ?? 0) + 1
    dragons.set(team, n)
    // The soul ends the elemental dragons: the Elder comes next.
    out.push(n >= P.soulDragons ? { ms: e.timestamp + P.elderAfterSoulSec * 1000, objective: 'elder' } : { ms: e.timestamp + P.dragonRespawnSec * 1000, objective: 'dragon' })
  }
  return out.filter((s) => s.ms < endMs).sort((a, b) => a.ms - b.ms)
}

type RewardKind = 'takedown' | 'monster' | 'building' | 'plate' | 'ward'
interface RewardEvent { ms: number; kind: RewardKind }

/** The player's reward events (rapport § 4.2), chronological. */
export function rewardEvents(events: readonly any[], pid: number): RewardEvent[] {
  const out: RewardEvent[] = []
  const inv = (e: any) => e.killerId === pid || (e.assistingParticipantIds ?? []).includes(pid)
  for (const e of events) {
    const ms = e?.timestamp
    if (typeof ms !== 'number') continue
    switch (e.type) {
      case 'CHAMPION_KILL': if (inv(e)) out.push({ ms, kind: 'takedown' }); break
      case 'ELITE_MONSTER_KILL': if (inv(e)) out.push({ ms, kind: 'monster' }); break
      case 'BUILDING_KILL': if (inv(e)) out.push({ ms, kind: 'building' }); break
      case 'TURRET_PLATE_DESTROYED': if (e.killerId === pid) out.push({ ms, kind: 'plate' }); break
      case 'WARD_PLACED': if (e.creatorId === pid && e.wardType !== 'UNDEFINED') out.push({ ms, kind: 'ward' }); break
      case 'WARD_KILL': if (e.killerId === pid) out.push({ ms, kind: 'ward' }); break
    }
  }
  return out.sort((a, b) => a.ms - b.ms)
}

const zeroClasses = (): Record<ActivityClass, number> => ({ down: 0, base: 0, combat: 0, resource: 0, silent: 0, idle: 0 })
const zeroReasons = (): Record<SilentReason, number> => ({ objective: 0, transit: 0, flank: 0, vision: 0, setup: 0, reward: 0, gap: 0 })
const range = (): TempoRange => ({ sec: 0, minSec: 0, maxSec: 0 })

/** One 5 s instant as the calculator classed it (calibration scripts read them through `opts.onSamples`). */
export interface TempoSample {
  ms: number
  est: PositionEstimate | null
  cls: ActivityClass
  reason?: SilentReason
  assumed?: boolean
  active: boolean
}

/**
 * The tempo of one player in one game (rapport §§ 3-4). `minimap`: that player's readings (flat [sec, x, y, score…]),
 * when the recording was read; null otherwise. null when the player is not in the game.
 */
export function tempoOfGame(tr: LedgerTrack, pid: number, opts: { minimap?: ArrayLike<number> | null; spec?: TempoSpec; onSamples?: (samples: readonly TempoSample[]) => void } = {}): TempoGame | null {
  const S = opts.spec ?? TEMPO_SPEC
  const teamRaw = tr.teamOf(pid)
  if (teamRaw !== 100 && teamRaw !== 200) return null
  const team = teamRaw as TeamId
  const role = tr.roleOfId(pid)
  const lane = ownLaneOf(role)
  const isJungler = String(role).toUpperCase() === 'JUNGLE'
  const step = S.stepSec * 1000
  const endMs = tr.clock.endMs
  const minimap = opts.minimap ?? null

  const hasMinimap = !!minimap && minimap.length > 0
  const Z = S.zones
  const preds = { river: zonePredicate('river', role), enemyJungle: zonePredicate('enemyJungle', role), offLane: zonePredicate('offLane', role) }
  const zones: TempoZones = {
    method: hasMinimap ? 'minimap' : 'frames', samples: 0, aliveOutSec: 0,
    river: preds.river ? range() : null, enemyJungle: preds.enemyJungle ? range() : null, offLane: preds.offLane ? range() : null,
  }
  /** One instant of the laning window, alive: its zone, for `weightSec` seconds. */
  const zoneAdd = (e: Pick<PositionEstimate, 'pos' | 'radius'>, weightSec: number) => {
    if (zoneOf(e.pos, team) === 'own-base') return
    zones.samples++
    zones.aliveOutSec += weightSec
    for (const k of ['river', 'enemyJungle', 'offLane'] as const) {
      const pred = preds[k]
      const r = zones[k]
      if (!pred || !r) continue
      const z = probeZone(e, team, pred)
      if (z.value) r.sec += weightSec
      if (z.sure) r.minSec += weightSec
      if (z.possible) r.maxSec += weightSec
    }
  }

  const pf = (i: number) => tr.pframe(i, pid)
  const laneCs = (i: number) => Number(pf(i)?.minionsKilled) || 0
  const jgCs = (i: number) => Number(pf(i)?.jungleMinionsKilled) || 0
  const minuteOf = (ms: number) => {
    const i = tr.clock.indexAt(ms)
    const j = Math.min(tr.clock.last, i + 1)
    return { dLane: laneCs(j) - laneCs(i), dJg: jgCs(j) - jgCs(i), dXp: tr.xpOf(j, pid) - tr.xpOf(i, pid) }
  }
  const kills = tr.kills
  const rewards = rewardEvents(tr.events, pid)
  const resourceEvents = rewards.filter((r) => r.kind === 'monster' || r.kind === 'building' || r.kind === 'plate')
  const elites = tr.events.filter((e) => e.type === 'ELITE_MONSTER_KILL' && e.position)
  const camps = [...Object.values(JUNGLE_CAMPS.blue), ...Object.values(JUNGLE_CAMPS.red)]
  const estOf = (ms: number): PositionEstimate | null => {
    const e = tr.posInfoAt(pid, ms)
    if (e) return e
    const p = tr.posAt(pid, ms)
    // No anchor around: the old straight line, flagged as known beyond the zone radius.
    return p ? { pos: p, radius: Math.round(POSITION_SPEC.zoneRadius * 1.5), bound: Math.round(POSITION_SPEC.zoneRadius * 2.5), kind: 'one-sided', gapSec: 60 } : null
  }

  // ── Pass 1: zones, and the classes read from the instant itself ──
  const samples: TempoSample[] = []
  for (let ms = 0; ms < endMs; ms += step) {
    const down = tr.deadAt(pid, ms)
    const est = estOf(ms)
    const active = ms >= S.activeStartSec * 1000
    // With a minimap: every sample of the laning window, with its range. Without one: the exact snapshots, below.
    if (hasMinimap && !down && est && ms >= Z.fromSec * 1000 && ms < Z.untilSec * 1000) zoneAdd(est, S.stepSec)
    let cls: ActivityClass
    if (down) cls = 'down'
    else if (!est) cls = 'idle'
    else if (inBaseBox(est.pos, team)) cls = 'base'
    else if (kills.some((k) => ms >= k.timestamp - S.combat.beforeSec * 1000 && ms <= k.timestamp + S.combat.afterSec * 1000
      && (tr.involves(k, pid) || k.victimId === pid || (k.position && dist(est.pos, k.position) <= S.combat.nearRadius)))) cls = 'combat'
    else {
      const m = minuteOf(ms)
      const z = zoneOf(est.pos, team)
      const onLane = LANE_ZONES.includes(z)
      const byEvent = resourceEvents.some((r) => Math.abs(r.ms - ms) <= S.resource.eventSec * 1000)
      const byLane = onLane && (m.dLane > 0 || (m.dXp > 0 && m.dJg === 0))
      const byCamp = m.dJg > 0 && camps.some((c) => dist(c, est.pos) <= S.resource.campRadius)
      cls = byEvent || byLane || byCamp ? 'resource' : 'idle'
    }
    samples.push({ ms, est, cls, active })
  }

  if (!hasMinimap) {
    for (let m = Z.frameFromMin; m <= Z.frameToMin && m < tr.clock.last; m++) {
      const pos = pf(m)?.position as Point | undefined
      if (pos && !tr.deadAt(pid, m * 60_000)) zoneAdd({ pos, radius: 0 }, 60)
    }
  }

  // ── Pass 2: idle instants that prepare something (objective set-up, on the way to the next productive moment) ──
  type Productive = { ms: number; pos: Point | null; kind: SilentReason }
  const productive: Productive[] = [
    ...samples.filter((s) => s.cls === 'combat' || s.cls === 'resource').map((s) => ({ ms: s.ms, pos: s.est?.pos ?? null, kind: (s.cls === 'combat' ? 'flank' : 'transit') as SilentReason })),
    ...rewards.map((r) => ({ ms: r.ms, pos: tr.posAt(pid, r.ms), kind: (r.kind === 'ward' ? 'vision' : r.kind === 'takedown' ? 'flank' : 'setup') as SilentReason })),
  ].sort((a, b) => a.ms - b.ms)
  let pi = 0
  for (const s of samples) {
    if (s.cls !== 'idle' || !s.est) continue
    const elite = elites.find((e) => e.timestamp > s.ms && e.timestamp - s.ms <= S.objective.horizonSec * 1000 && dist(s.est!.pos, e.position) <= S.objective.radius)
    if (elite) { s.cls = 'silent'; s.reason = 'objective'; continue }
    while (pi < productive.length && productive[pi].ms <= s.ms) pi++
    const next = productive[pi]
    if (!next || next.ms - s.ms > S.reach.horizonSec * 1000) continue
    const walk = next.pos ? dist(s.est.pos, next.pos) / S.reach.walkSpeed : 0
    if ((next.ms - s.ms) / 1000 > walk + S.reach.slackSec) continue
    if (next.kind === 'transit') {
      const still = stillAt(minimap, s.ms / 1000)
      if (still === true) continue
      s.assumed = still === undefined
    }
    s.cls = 'silent'
    s.reason = next.kind
  }

  // ── Pass 3a: inactive runs (neither combat nor resource: idle or preparing) paid by a reward that follows ──
  const runsOf = (inRun: (s: TempoSample) => boolean): Array<[number, number]> => {
    const out: Array<[number, number]> = []
    for (let i = 0; i < samples.length; i++) {
      if (!inRun(samples[i])) continue
      let j = i
      while (j + 1 < samples.length && inRun(samples[j + 1])) j++
      out.push([i, j])
      i = j
    }
    return out
  }
  for (const [a, b] of runsOf((s) => s.cls === 'idle' || s.cls === 'silent')) {
    const endRun = samples[b].ms + step
    // The run ends where the fight or the farm starts (a kill's fight opens 15 s before it): the reward is read from there.
    // After the last idle instant: a ward placed earlier in the wait does not pay for the wait that follows it.
    let lastIdle = b
    while (lastIdle >= a && samples[lastIdle].cls !== 'idle') lastIdle--
    if (lastIdle < a) continue
    const paid = rewards.some((r) => r.ms > samples[lastIdle].ms && r.ms <= endRun + S.reward.afterSec * 1000)
    if (!paid) continue
    for (let k = a; k <= b; k++) {
      if (samples[k].cls === 'idle' && samples[k].ms >= endRun - S.reward.maxRequalifySec * 1000) { samples[k].cls = 'silent'; samples[k].reason = 'reward' }
    }
  }

  // ── Pass 3b: what stays idle — too short to be dead tempo, or a dead stretch ──
  const stretches: DeadStretch[] = []
  for (const [first, last] of runsOf((s) => s.cls === 'idle')) {
    if ((last - first + 1) * S.stepSec < S.idle.minSec) {
      for (let k = first; k <= last; k++) { samples[k].cls = 'silent'; samples[k].reason = 'gap' }
      continue
    }
    const runEnd = samples[last].ms + step
    const next = rewards.find((r) => r.ms > samples[last].ms)
    const nextSec = next ? Math.max(0, Math.round((next.ms - runEnd) / 1000)) : null
    const uncertainN = samples.slice(first, last + 1).filter((s) => !s.est || s.est.radius > POSITION_SPEC.zoneRadius).length
    const mid = samples[Math.floor((first + last) / 2)]
    stretches.push({
      fromSec: samples[first].ms / 1000,
      toSec: runEnd / 1000,
      zone: mid.est ? zoneOf(mid.est.pos, team) : null,
      nextRewardSec: nextSec != null && nextSec <= S.reward.noteSec ? nextSec : null,
      uncertain: uncertainN * 2 > last - first + 1,
    })
  }

  // ── Totals over the active window ──
  const activity: TempoActivity = { windowSec: 0, seconds: zeroClasses(), silentBy: zeroReasons(), idleUncertainSec: 0, silentAssumedSec: 0, stretches: [] }
  for (const s of samples) {
    if (!s.active) continue
    activity.seconds[s.cls] += S.stepSec
    if (s.cls !== 'down' && s.cls !== 'base') activity.windowSec += S.stepSec
    if (s.cls === 'silent' && s.reason) {
      activity.silentBy[s.reason] += S.stepSec
      if (s.assumed) activity.silentAssumedSec += S.stepSec
    }
    if (s.cls === 'idle' && (!s.est || s.est.radius > POSITION_SPEC.zoneRadius)) activity.idleUncertainSec += S.stepSec
  }
  activity.stretches = stretches.filter((x) => x.fromSec >= S.activeStartSec)
  opts.onSamples?.(samples)

  // ── v3: what the selection of 05/12 adds (rapport § 7.5) ──
  const isProductive = (s: TempoSample) => s.cls === 'resource' || s.cls === 'combat'
  // Visits to the base: a run of base samples; it follows a death when the sample before it is « down ».
  const resets = { afterDeath: 0, chosen: 0 }
  for (let i = 1; i < samples.length; i++) {
    if (!samples[i].active || samples[i].cls !== 'base' || samples[i - 1].cls === 'base') continue
    if (samples[i - 1].cls === 'down') resets.afterDeath++; else resets.chosen++
  }
  // Presence when an epic monster falls (three states).
  const objectives = { n: 0, present: 0, unsettled: 0 }
  for (const e of elites) {
    if (tr.deadAt(pid, e.timestamp)) continue
    objectives.n++
    const near = nearOf(tr.posInfoAt(pid, e.timestamp), e.position, S.objective.radius)
    if (near === true) objectives.present++
    else if (near === undefined) objectives.unsettled++
  }
  // The jungler against the opposing jungler.
  let jungle: TempoGame['jungle'] = null
  if (isJungler) {
    const opp = tr.parts.find((p) => p.teamId !== team && String(tr.positionOf(p)).toUpperCase() === 'JUNGLE')
    const jgOf = (m: number, id: number) => Number(tr.pframe(m, id)?.jungleMinionsKilled) || 0
    const diffAt = (m: number) => (opp && m < tr.clock.last ? jgOf(m, pid) - jgOf(m, opp.participantId as number) : null)
    jungle = { csDiff10: diffAt(10), csDiff15: diffAt(15), enemyCamps: enemyCampsTaken(tr, pid, team, 0, endMs).camps }
  }
  // Productive share late in the game.
  const lateSamples = samples.filter((s) => s.ms >= S.late.fromSec * 1000 && s.cls !== 'down' && s.cls !== 'base')
  const late = lateSamples.length * S.stepSec >= S.late.minOutSec ? { productiveSec: lateSamples.filter(isProductive).length * S.stepSec, outSec: lateSamples.length * S.stepSec } : null
  // Chosen backs, and those started just before a spawn.
  const spawns = epicSpawns(tr.events, endMs, tr.teamOf)
  const recalls: TempoGame['recalls'] = { chosen: 0, beforeSpawn: [] }
  const buys = tr.shopsOf(pid)
  const downIn = (from: number, to: number) => !!tr.lives.get(pid)?.some((d) => d.ts <= to && d.respawn > from)
  for (let k = 0; k < buys.length; k++) {
    const shop = buys[k]
    if (shop <= 60_000 || (k > 0 && shop - buys[k - 1] < S.recall.visitGapSec * 1000) || downIn(shop - 60_000, shop)) continue
    recalls.chosen++
    const start = shop - S.recall.channelSec * 1000
    const spawn = spawns.find((s) => s.ms >= start && s.ms - start <= S.recall.beforeSpawnSec * 1000)
    if (spawn) recalls.beforeSpawn.push({ atSec: Math.round(start / 1000), objective: spawn.objective, spawnSec: Math.round(spawn.ms / 1000) })
  }

  return {
    v: S.version,
    stepSec: S.stepSec,
    lane,
    isJungler,
    positions: hasMinimap ? 'minimap' : 'timeline',
    durationSec: Math.round(endMs / 1000),
    zones,
    activity,
    down: { sec: activity.seconds.down, gameSec: Math.max(0, Math.round(endMs / 1000) - S.activeStartSec) },
    resets,
    objectives,
    jungle,
    late,
    recalls,
  }
}

// ── One measure of one game, and its average over several (rapport § 7.5) ─────────────────────────────────────────

/**
 * How a measure is averaged: 'time' = a share of time, mean of the per-game shares (each game weighs the same);
 * 'count' = events pooled over the games (num / den: a game with 3 objectives says little alone); 'diff' = a signed
 * number, mean of the games.
 */
export type MeasureKind = 'time' | 'count' | 'diff'
export const MEASURE_KIND: Record<TempoMeasure, MeasureKind> = {
  downTime: 'time', deadTempo: 'time', forcedResets: 'count', objectivePresence: 'count', jungleDiff: 'diff',
  river: 'time', enemyJungle: 'time', offLane: 'time', productiveLate: 'time', badRecalls: 'count',
}

export interface MeasureOfGame {
  /** Share (0-1) for 'time' and 'count', the number itself for 'diff'. */
  value: number
  /** What the positions allow at least and at most (equal to `value` when the measure is exact in this game). */
  low: number
  high: number
  num: number
  den: number
  /** Seconds behind a 'time' measure. */
  sec?: number
}

const share = (num: number, den: number): number => (den > 0 ? num / den : 0)

/** One measure of one game; null when it does not apply (role, game too short, nothing to count). */
export function measureOf(g: TempoGame, measure: TempoMeasure): MeasureOfGame | null {
  const exact = (num: number, den: number, sec?: number): MeasureOfGame | null => (den > 0 ? { value: num / den, low: num / den, high: num / den, num, den, sec } : null)
  switch (measure) {
    case 'downTime': return exact(g.down.sec, g.down.gameSec, g.down.sec)
    case 'deadTempo': {
      const a = g.activity
      if (a.windowSec <= 0) return null
      const sec = a.seconds.idle
      return { value: sec / a.windowSec, low: Math.max(0, sec - a.idleUncertainSec) / a.windowSec, high: Math.min(a.windowSec, sec + a.silentAssumedSec) / a.windowSec, num: sec, den: a.windowSec, sec }
    }
    case 'forcedResets': return exact(g.resets.afterDeath, g.resets.afterDeath + g.resets.chosen)
    case 'objectivePresence': {
      const o = g.objectives
      return o.n > 0 ? { value: o.present / o.n, low: o.present / o.n, high: (o.present + o.unsettled) / o.n, num: o.present, den: o.n } : null
    }
    case 'jungleDiff': return g.jungle?.csDiff15 != null ? { value: g.jungle.csDiff15, low: g.jungle.csDiff15, high: g.jungle.csDiff15, num: g.jungle.csDiff15, den: 1 } : null
    case 'river': case 'enemyJungle': case 'offLane': {
      const r = g.zones[measure]
      const den = g.zones.aliveOutSec
      return r && den > 0 ? { value: r.sec / den, low: r.minSec / den, high: r.maxSec / den, num: r.sec, den, sec: r.sec } : null
    }
    case 'productiveLate': return g.late ? exact(g.late.productiveSec, g.late.outSec, g.late.productiveSec) : null
    case 'badRecalls': return exact(g.recalls.beforeSpawn.length, g.recalls.chosen)
  }
}

export interface TempoAverage {
  kind: MeasureKind
  /** Games where the measure applies. */
  n: number
  value: number
  low: number
  high: number
  /** Pooled numerator and denominator ('count'), or their means per game ('time'). */
  num: number
  den: number
  /** Mean seconds per game ('time' measures). */
  meanSec: number | null
  /** Games read on a minimap, and on the exact snapshots only (zone measures). */
  minimapGames: number
  frameGames: number
}

/** 95 % half-width of a share read on `n` independent instants. */
const margin = (p: number, n: number): number => (n > 0 ? 1.96 * Math.sqrt(Math.max(0, p * (1 - p)) / n) : 0)
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

export function averageMeasure(games: readonly TempoGame[], measure: TempoMeasure): TempoAverage | null {
  const vals = games.map((g) => ({ g, m: measureOf(g, measure) })).filter((x): x is { g: TempoGame; m: MeasureOfGame } => !!x.m)
  const n = vals.length
  if (n === 0) return null
  const kind = MEASURE_KIND[measure]
  const mean = (f: (x: { g: TempoGame; m: MeasureOfGame }) => number) => vals.reduce((s, x) => s + f(x), 0) / n
  const zone = measure === 'river' || measure === 'enemyJungle' || measure === 'offLane'
  const base = { kind, n, minimapGames: vals.filter((x) => x.g.positions === 'minimap').length, frameGames: zone ? vals.filter((x) => x.g.zones.method === 'frames').length : 0 }
  if (kind === 'count') {
    const num = vals.reduce((s, x) => s + x.m.num, 0), den = vals.reduce((s, x) => s + x.m.den, 0)
    const value = share(num, den)
    // What the positions leave open (presence), widened by the sampling margin of the pooled count.
    const lo = share(vals.reduce((s, x) => s + x.m.low * x.m.den, 0), den), hi = share(vals.reduce((s, x) => s + x.m.high * x.m.den, 0), den)
    const e = margin(value, den)
    return { ...base, value, low: clamp01(lo - e), high: clamp01(hi + e), num, den, meanSec: null }
  }
  if (kind === 'diff') {
    const value = mean((x) => x.m.value)
    const sd = n > 1 ? Math.sqrt(vals.reduce((s, x) => s + (x.m.value - value) ** 2, 0) / (n - 1)) : 0
    const e = n > 1 ? (1.96 * sd) / Math.sqrt(n) : 0
    return { ...base, value, low: value - e, high: value + e, num: value, den: 1, meanSec: null }
  }
  const value = mean((x) => x.m.value)
  let low = mean((x) => x.m.low), high = mean((x) => x.m.high)
  if (zone) {
    // Games read on snapshots are exact on each instant: their uncertainty is the size of the sample, pooled (P2).
    const frames = vals.filter((x) => x.g.zones.method === 'frames')
    const instants = frames.reduce((s, x) => s + x.g.zones.samples, 0)
    const p = share(frames.reduce((s, x) => s + x.m.num, 0), frames.reduce((s, x) => s + x.m.den, 0))
    const e = margin(p, instants) * (frames.length / n)
    low = clamp01(low - e); high = clamp01(high + e)
  }
  return { ...base, value, low, high, num: mean((x) => x.m.num), den: mean((x) => x.m.den), meanSec: mean((x) => x.m.sec ?? 0) }
}

export interface ActivityAverage {
  n: number
  windowSec: number
  seconds: Record<ActivityClass, number>
  silentBy: Record<SilentReason, number>
  idleUncertainSec: number
  silentAssumedSec: number
  /** Dead stretches per game, and the share of them a reward followed within reward.noteSec. */
  stretchesPerGame: number
  rewardedLaterShare: number | null
}

/** Mean seconds per game of every activity class and silent reason. */
export function averageActivity(games: readonly TempoGame[]): ActivityAverage | null {
  const n = games.length
  if (n === 0) return null
  const seconds = zeroClasses()
  const silentBy = zeroReasons()
  let windowSec = 0, idleUncertainSec = 0, silentAssumedSec = 0, stretches = 0, rewarded = 0
  for (const g of games) {
    const a = g.activity
    windowSec += a.windowSec
    for (const c of ACTIVITY_CLASSES) seconds[c] += a.seconds[c]
    for (const r of SILENT_REASONS) silentBy[r] += a.silentBy[r]
    idleUncertainSec += a.idleUncertainSec
    silentAssumedSec += a.silentAssumedSec
    stretches += a.stretches.length
    rewarded += a.stretches.filter((s) => s.nextRewardSec != null).length
  }
  for (const c of ACTIVITY_CLASSES) seconds[c] /= n
  for (const r of SILENT_REASONS) silentBy[r] /= n
  return {
    n, windowSec: windowSec / n, seconds, silentBy, idleUncertainSec: idleUncertainSec / n, silentAssumedSec: silentAssumedSec / n,
    stretchesPerGame: stretches / n, rewardedLaterShare: stretches > 0 ? rewarded / stretches : null,
  }
}
