/**
 * Collective stats of a team session (user decision 27/11/2026): what the team did together, per game and over the
 * session. Pure, shared by the desktop and the web, like playerSessionStatsCore.ts, whose geometry (isolation, respawn
 * delay) and timeline types it reuses so the "isolated deaths" figures are the same everywhere.
 *
 * Nothing here calls Riot: it reads the cached match (`match_json`) and the cached timeline summary. A figure that
 * needs the timeline is `null` when the game has none (never 0); the totals taken from the match still work.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import { resolveOurTeamId } from './matchSide'
import { isCurrentTimeline, hasCurrentPlayers, hasWardEvents, hasObjectiveRules, wantsMinimapReread } from './teamTimelineCore'
import { contextOfQueue, ruleCountsOf, sumRuleCounts, type RuleCounts } from './objectiveRuleFigures'
import { MIN_GAME_SECONDS } from './weeklyAwardsCore'
import type { TeamGameTimeline } from './analyst'
import {
  EARLY_DEATH_LIMIT_MS, deathReadOf, ruleEntryOf,
  type DeathReason, type ObjectiveKind, type PlayerGameInput, type TimelineKillEvent, type TimelineObjectiveEvent, type TimelinePlayers,
} from './playerSessionStatsCore'
import type { LaneRead, PrioContext, PrioProof, PrioState } from './microReview/objectiveRules'
import type { PrioTally } from './objectiveRuleFigures'
import { JUNGLE_CS_PER_CAMP, enemyJungleCsIn, type FightLane, type FightLoss } from './microReview/sessionSheetRules'
import { matchParticipantToMember, participantName, type RiotIdMember, type RiotMatchParticipant } from './teamSessionStatsCore'
import { loadSessionMembers, sideIdentity } from './sessionRosterCore'

// ── Thresholds (tunable here only) ──────────────────────────────────────────────────────────────────────────────

/** Our lead (gold) at 15:00 from which a loss counts as "lost while ahead". */
export const LEAD_AHEAD_GOLD = 1500
/** Kills closer than this belong to the same fight. */
export const FIGHT_GAP_MS = 20_000
/** A fight is won with at least this many kills net (ours minus theirs). */
export const FIGHT_WON_NET_KILLS = 2
/** An objective, a plate or an enemy camp taken within this delay after the fight's last kill converts the fight (« Conversion fight », 03/12). */
export const CONVERSION_WINDOW_MS = 90_000
/** Wards of the team placed / cleared this long before an objective are its "setup". */
export const SETUP_WINDOW_MS = 60_000
/** A lost objective is "contested" when one of our kills happened within this delay of it. */
export const CONTEST_WINDOW_MS = 30_000
/** Phases of the game for the deaths: before 14:00, 14:00 to 25:00, after. */
export const MID_GAME_LIMIT_MS = 25 * 60_000
/** Duration buckets of the win rate (seconds). */
export const SHORT_GAME_SEC = 25 * 60
export const LONG_GAME_SEC = 35 * 60

// ── Types ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Pair { ours: number; theirs: number }
export type FirstOwner = 'us' | 'them' | null
export type DragonType = 'fire' | 'water' | 'earth' | 'air' | 'hextech' | 'chemtech' | 'other'
export const DRAGON_TYPES: readonly DragonType[] = ['fire', 'water', 'earth', 'air', 'hextech', 'chemtech', 'other']

export interface CollectiveObjectives {
  /** 'timeline': counted from the events (dragon types and elder known); 'match': the match's team totals only. */
  source: 'timeline' | 'match'
  /** Elemental dragons (the elder is apart when the source is the timeline; in the match totals it may be included). */
  dragons: Pair
  dragonsByType: Record<DragonType, Pair> | null
  elder: Pair | null
  grubs: Pair
  herald: Pair
  baron: Pair
  towers: Pair
  firsts: { blood: FirstOwner; tower: FirstOwner; dragon: FirstOwner; herald: FirstOwner }
}

export interface GoldLead {
  /** Our team's gold minus theirs at 10 / 15 / 20 min; null when the game was shorter or has no timeline. */
  at10: number | null
  at15: number | null
  at20: number | null
  /** Lead of LEAD_AHEAD_GOLD or more at 15:00, then a loss. Null when the lead at 15 is unknown. */
  lostWhileAhead: boolean | null
  /** Lead of LEAD_AHEAD_GOLD or more at 15:00. */
  ahead15: boolean | null
}

/**
 * A fight won and what followed it in CONVERSION_WINDOW_MS (« Conversion fight », DECISIONS 03/12). `objective` /
 * `delaySec`: the first objective (unchanged). `enemyCampsTaken`: enemy jungle camps (CS gained in the enemy jungle /
 * 4, ±1 minute: the CS is known per minute), null in a summary without it. `platesTaken`: null when the source logs no
 * plate (custom games read by the client). `converted`: an objective, a plate or an enemy camp.
 */
export interface FightItem {
  atSec: number; kills: number; deaths: number; objective: ObjectiveKind | null; delaySec: number | null
  objectives: ObjectiveKind[]
  enemyCampsTaken: number | null
  platesTaken: number | null
  converted: boolean
}
/** `converted`: fights with an objective, a plate or an enemy camp after; `byObjective`: with an objective. Sums null when no fight has the figure. */
export interface Conversion { fightsWon: number; converted: number; byObjective: number; enemyCampsTaken: number | null; platesTaken: number | null; items: FightItem[] }

export type SetupOutcome = 'taken' | 'lost' | 'contested'
/** The prio of one lane in the minute before an objective (median line rule, 03/12): objectiveRules LaneRead with its lane and window. */
export interface LanePrio {
  lane: 'TOP' | 'MID' | 'BOT'
  state: PrioState
  /** proven = précis, probable = estimé, suggested = incertain (« ≈ »); null without a stretch. */
  proof: PrioProof
  holder: number | null
  holdSec: number | null
  window: [number, number]
}
export interface SetupPrio { side: LanePrio; mid: LanePrio }
export type SetupKind = 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'
export interface SetupItem {
  kind: SetupKind
  atSec: number
  /** 0 when `wardsKnown` is false: then show « — », never 0. */
  wardsPlaced: number
  wardsCleared: number
  /** 03/12: false when the source logs no ward (custom games read by the League client). */
  wardsKnown: boolean
  outcome: SetupOutcome
  /** 03/12: the prio of the objective's side lane and the mid (« Préparation objectifs »); null without the rules block. */
  prio: SetupPrio | null
  /** 03/12: the numbers around it and whether the prio was needed (« 4v3, jungler adverse topside : prio non nécessaire »). */
  context?: PrioContext | null
}
/** Our team's vision at the end of the game (match totals: known for every source, timing unknown). */
export interface TeamVision { placed: number; cleared: number; controlBought: number; score: number }
export interface Setup { items: SetupItem[]; wardsKnown: boolean; vision: TeamVision | null }

export interface DeathPhase {
  isolated: number; grouped: number; /** No position to judge, or uncertain. */ unknown: number
  /** 03/12: deaths in a fight (an ally in a kill around it), counted in `grouped` too. Absent on older figures. */
  fight?: number
}
/** One of our deaths, to list behind each count: who, on which champion, in which game, at what second. */
export interface DeathEvent {
  gameIndex: number; tSec: number; player: string; champion: string; phase: 'early' | 'mid' | 'late'; zone: 'isolated' | 'grouped' | 'unknown'
  /** 03/12, « Revoir »: the session game row, the Riot match id (the recordings' key), the exact game time (ms), the victim. */
  gameId?: string
  matchId?: string
  tMs?: number
  pid?: number
  /** alone → isolated; fight / ally-near → grouped; uncertain or no position → unknown. */
  reason?: DeathReason | null
}
export interface DeathBreakdown { early: DeathPhase; mid: DeathPhase; late: DeathPhase; total: number; /** Every death behind the counts (absent on a figure built before this field). */ events?: DeathEvent[] }

export interface PlayerKp { memberId: string; displayName: string; kpPct: number; gapPct: number }

export interface GameCollective {
  gameId: string
  gameIndex: number
  win: boolean
  /** A remake (under 5 minutes or an early surrender vote): kept in `games`, left out of every session figure. */
  remake: boolean
  durationSec: number
  side: 'blue' | 'red'
  timeline: 'ready' | 'no-players' | 'no-timeline'
  objectives: CollectiveObjectives
  goldLead: GoldLead | null
  /** « Conversion fight » (ex « conversion », renamed 03/12). */
  fightConversion: Conversion | null
  /** 05/12: lost teamfights and skirmishes. Null without the summary's fight block. */
  lostFights?: LostFightItem[] | null
  /** Null without a timeline. 03/12: built without ward events too (`wardsKnown` false), for the prio. */
  setup: Setup | null
  deaths: DeathBreakdown | null
  /** Prio / crossmap / duo of the whole team in this game (objectiveRuleFigures.ts). Null without the block. */
  rules: RuleCounts | null
  kp: PlayerKp[]
}

export interface WinCount { games: number; wins: number }

export interface SessionCollective {
  /** Every game, remakes included (flagged). */
  games: GameCollective[]
  /** Games in the figures below: remakes are out. */
  gamesCounted: number
  remakes: number
  gamesWithTimeline: number
  objectives: {
    dragons: Pair; dragonsByType: Record<DragonType, Pair>; elder: Pair; grubs: Pair; herald: Pair; baron: Pair; towers: Pair
    /** Games where we got the first blood / tower / dragon / herald, and where they did. */
    firsts: Record<'blood' | 'tower' | 'dragon' | 'herald', { us: number; them: number; games: number }>
  }
  goldLead: { avgAt10: number | null; avgAt15: number | null; avgAt20: number | null; ahead15: number; lostWhileAhead: number; gamesJudged: number }
  /** « Conversion fight » (ex « conversion », renamed 03/12). */
  fightConversion: { fightsWon: number; converted: number; ratePct: number | null; byObjective: number; enemyCampsTaken: number | null; platesTaken: number | null }
  setup: {
    games: number
    /** avgWards*: over the items whose wards are known; null when none. prioSide / prioMid: the median line prio (03/12). */
    byKind: Array<{ kind: SetupKind; taken: number; lost: number; contested: number; avgWardsTaken: number | null; avgWardsLost: number | null; wardsKnownItems: number; prioSide: PrioTally; prioMid: PrioTally }>
    /** Sum of the games' end-of-game vision (null when no game has it). */
    vision: TeamVision | null
  } | null
  deaths: DeathBreakdown | null
  /** Sum of the counted games' team figures; null when no game has the block. */
  rules: RuleCounts | null
  kp: Array<{ memberId: string; displayName: string; games: number; kpPct: number; gapPct: number }>
  bySide: { blue: WinCount; red: WinCount }
  byDuration: { short: WinCount; medium: WinCount; long: WinCount }
}

// ── Reading the match ───────────────────────────────────────────────────────────────────────────────────────────

type Part = RiotMatchParticipant & { participantId?: number }
interface MatchTeam {
  teamId?: number
  objectives?: Record<string, { first?: boolean; kills?: number } | undefined>
}

const zeroPair = (): Pair => ({ ours: 0, theirs: 0 })
const emptyTypes = (): Record<DragonType, Pair> => Object.fromEntries(DRAGON_TYPES.map((t) => [t, zeroPair()])) as Record<DragonType, Pair>
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function dragonType(subType: string | undefined): DragonType {
  const t = (subType ?? '').toLowerCase()
  return (DRAGON_TYPES as readonly string[]).includes(t) && t !== 'other' ? (t as DragonType) : 'other'
}

function fromMatchTotals(teams: MatchTeam[], us: 100 | 200): CollectiveObjectives {
  const mine = teams.find((t) => t.teamId === us)?.objectives ?? {}
  const theirs = teams.find((t) => t.teamId !== us && (t.teamId === 100 || t.teamId === 200))?.objectives ?? {}
  const pair = (key: string): Pair => ({ ours: num(mine[key]?.kills), theirs: num(theirs[key]?.kills) })
  const first = (key: string): FirstOwner => (mine[key]?.first ? 'us' : theirs[key]?.first ? 'them' : null)
  return {
    source: 'match', dragons: pair('dragon'), dragonsByType: null, elder: null, grubs: pair('horde'), herald: pair('riftHerald'),
    baron: pair('baron'), towers: pair('tower'),
    firsts: { blood: first('champion'), tower: first('tower'), dragon: first('dragon'), herald: first('riftHerald') },
  }
}

function fromTimeline(tp: TimelinePlayers, teams: MatchTeam[], us: 100 | 200): CollectiveObjectives {
  const base = fromMatchTotals(teams, us)
  const events = tp.objectives ?? []
  const count = (kind: ObjectiveKind): Pair => {
    const p = zeroPair()
    for (const e of events) if (e.kind === kind) { if (e.teamId === us) p.ours++; else p.theirs++ }
    return p
  }
  const byType = emptyTypes()
  for (const e of events) if (e.kind === 'dragon') byType[dragonType(e.subType)][e.teamId === us ? 'ours' : 'theirs']++
  // The match totals keep the first-blood / first-tower / first-dragon / first-herald flags (not in the events).
  return {
    ...base, source: 'timeline', dragons: count('dragon'), dragonsByType: byType, elder: count('elder'), grubs: count('grubs'),
    herald: count('herald'), baron: count('baron'), towers: count('tower'),
  }
}

// ── Timeline figures ────────────────────────────────────────────────────────────────────────────────────────────

function teamGoldAt(tp: TimelinePlayers, team: 100 | 200, minute: number): number | null {
  const rows = tp.players.filter((p) => p.teamId === team)
  if (rows.length === 0) return null
  let total = 0
  for (const r of rows) {
    const g = r.gold[minute]
    if (typeof g !== 'number') return null
    total += g
  }
  return total
}

function leadAt(tp: TimelinePlayers, us: 100 | 200, minute: number): number | null {
  const a = teamGoldAt(tp, us, minute), b = teamGoldAt(tp, us === 100 ? 200 : 100, minute)
  return a === null || b === null ? null : a - b
}

export function buildGoldLead(tp: TimelinePlayers, us: 100 | 200, win: boolean): GoldLead {
  const at10 = leadAt(tp, us, 10), at15 = leadAt(tp, us, 15), at20 = leadAt(tp, us, 20)
  const ahead15 = at15 === null ? null : at15 >= LEAD_AHEAD_GOLD
  return { at10, at15, at20, ahead15, lostWhileAhead: ahead15 === null ? null : ahead15 && !win }
}

const teamOfPid = (tp: TimelinePlayers, pid: number): number | null => tp.players.find((p) => p.pid === pid)?.teamId ?? null

/**
 * Fights won (>= FIGHT_WON_NET_KILLS net) and what our team took within CONVERSION_WINDOW_MS after: objectives, plates
 * (when the source logs them) and enemy jungle camps (when the summary has the enemy jungle CS of our players).
 */
export function buildConversion(tp: TimelinePlayers, us: 100 | 200): Conversion {
  // 05/12 (user's choice): the won fights of the summary's fight block (sessionSheetRules.fightReads: time + distance
  // grouping, one status per fight, a fight lost by plates is not « won »). Older summaries: the time-only grouping.
  const won: Array<{ end: number; kills: number; deaths: number }> = []
  if (Array.isArray(tp.fights)) {
    for (const f of tp.fights) if (f.status === 'won') won.push({ end: f.t1, kills: f.kills, deaths: f.deaths })
  } else {
    const kills = [...tp.kills].sort((a, b) => a.t - b.t)
    const fights: TimelineKillEvent[][] = []
    for (const k of kills) {
      const last = fights[fights.length - 1]
      if (last && k.t - last[last.length - 1].t <= FIGHT_GAP_MS) last.push(k)
      else fights.push([k])
    }
    for (const f of fights) {
      const ourKills = f.filter((k) => teamOfPid(tp, k.victim) !== us && teamOfPid(tp, k.victim) !== null).length
      const ourDeaths = f.filter((k) => teamOfPid(tp, k.victim) === us).length
      if (ourKills - ourDeaths >= FIGHT_WON_NET_KILLS) won.push({ end: f[f.length - 1].t, kills: ourKills, deaths: ourDeaths })
    }
  }
  const ours = (tp.objectives ?? []).filter((o) => o.teamId === us)
  const platesKnown = !!tp.sources?.plates && Array.isArray(tp.plates)
  const ourSeries = tp.players.filter((p) => p.teamId === us)
  const campSeries = ourSeries.length > 0 && ourSeries.every((p) => Array.isArray(p.ejcs)) ? ourSeries.map((p) => p.ejcs!) : null
  const items: FightItem[] = []
  for (const { end, kills: ourKills, deaths: ourDeaths } of won) {
    const inWindow = (t: number) => t > end - 1 && t <= end + CONVERSION_WINDOW_MS
    const taken = ours.filter((o) => inWindow(o.t))
    const next = taken[0]
    const platesTaken = platesKnown ? (tp.plates ?? []).filter((p) => p.teamId === us && inWindow(p.t)).length : null
    const enemyCampsTaken = campSeries ? Math.round(campSeries.reduce((n, s) => n + enemyJungleCsIn(s, end, end + CONVERSION_WINDOW_MS), 0) / JUNGLE_CS_PER_CAMP) : null
    items.push({
      atSec: Math.round(end / 1000), kills: ourKills, deaths: ourDeaths,
      objective: next?.kind ?? null, delaySec: next ? Math.round((next.t - end) / 1000) : null,
      objectives: taken.map((o) => o.kind), enemyCampsTaken, platesTaken,
      converted: taken.length > 0 || (platesTaken ?? 0) > 0 || (enemyCampsTaken ?? 0) > 0,
    })
  }
  const total = (pick: (i: FightItem) => number | null): number | null => (items.length && items.every((i) => pick(i) != null) ? items.reduce((n, i) => n + (pick(i) ?? 0), 0) : items.length ? null : 0)
  return {
    fightsWon: items.length, converted: items.filter((i) => i.converted).length, byObjective: items.filter((i) => i.objective).length,
    enemyCampsTaken: campSeries ? total((i) => i.enemyCampsTaken) : null, platesTaken: platesKnown ? total((i) => i.platesTaken) : null, items,
  }
}

/** 05/12: a fight lost by our team, teamfight or skirmish (« À revoir », docs/notes/RAPPORT_FIGHTS_A_REVOIR_05-12.md). */
export interface LostFightItem {
  /** First and last kill (s). */
  startSec: number
  atSec: number
  type: 'teamfight' | 'skirmish'
  kills: number
  deaths: number
  lanes: FightLane[]
  involvedOurs: number
  involvedTheirs: number
  lostBy: FightLoss
  enemyPlates: number
  enemyObjective: boolean
  x: number | null
  y: number | null
}

/** The lost teamfights and skirmishes of a game; null when the summary has no fight block (older summary). */
export function buildLostFights(tp: TimelinePlayers): LostFightItem[] | null {
  if (!Array.isArray(tp.fights)) return null
  return tp.fights
    .filter((f) => f.status === 'lost' && f.lostBy && (f.type === 'teamfight' || f.type === 'skirmish'))
    .map((f) => ({
      startSec: Math.round(f.t0 / 1000), atSec: Math.round(f.t1 / 1000), type: f.type as 'teamfight' | 'skirmish', kills: f.kills, deaths: f.deaths, lanes: f.lanes,
      involvedOurs: f.involvedOurs, involvedTheirs: f.involvedTheirs, lostBy: f.lostBy!, enemyPlates: f.enemyPlates, enemyObjective: f.enemyObjective, x: f.x, y: f.y,
    }))
}

const lanePrioOf = (r: LaneRead, lane: LanePrio['lane'], window: [number, number]): LanePrio =>
  ({ lane, state: r.state, proof: r.proof, holder: r.holder ?? null, holdSec: r.holdSec ?? null, window })

/** Our team's end-of-game vision, from the match (every source has it). */
export function teamVisionOf(ours: Array<Record<string, unknown>>): TeamVision | null {
  if (ours.length === 0 || !ours.some((p) => typeof p.wardsPlaced === 'number' || typeof p.visionScore === 'number')) return null
  const sum = (k: string) => ours.reduce((n, p) => n + num(p[k]), 0)
  return { placed: sum('wardsPlaced'), cleared: sum('wardsKilled'), controlBought: sum('visionWardsBoughtInGame'), score: sum('visionScore') }
}

/**
 * « Préparation objectifs »: each dragon / elder / grubs camp / herald / baron, the wards the team put down and cleared
 * in the minute before it (when the source logs wards), how it went, and the prio of its side lane and the mid in the
 * minute before it (median line rule, read in objectiveRules). Null without objective events.
 */
export function buildSetup(tp: TimelinePlayers, us: 100 | 200, vision: TeamVision | null = null): Setup | null {
  if (!tp.objectives) return null
  const wards = tp.wards ?? []
  // An older summary without `sources`: the wards are known when it kept some.
  const wardsKnown = tp.sources ? tp.sources.wards : wards.length > 0
  const ourKillTimes = tp.kills.filter((k) => teamOfPid(tp, k.killer) === us).map((k) => k.t)
  const items: SetupItem[] = []
  let lastGrubs: TimelineObjectiveEvent | null = null
  for (const o of tp.objectives as TimelineObjectiveEvent[]) {
    if (o.kind !== 'dragon' && o.kind !== 'elder' && o.kind !== 'baron' && o.kind !== 'herald' && o.kind !== 'grubs') continue
    if (o.kind === 'grubs') {
      // One line per take of the camp (one event per grub).
      const same = lastGrubs && lastGrubs.teamId === o.teamId && o.t - lastGrubs.t <= 60_000
      lastGrubs = o
      if (same) continue
    }
    const inWindow = (w: { t: number }) => w.t >= o.t - SETUP_WINDOW_MS && w.t < o.t
    const taken = o.teamId === us
    const fought = ourKillTimes.some((t) => Math.abs(t - o.t) <= CONTEST_WINDOW_MS)
    const atSec = Math.round(o.t / 1000)
    const rule = ruleEntryOf(tp.objectiveRules, o.kind, atSec)
    const sideLane: LanePrio['lane'] = o.kind === 'dragon' || o.kind === 'elder' ? 'BOT' : 'TOP'
    items.push({
      kind: o.kind, atSec,
      wardsPlaced: wardsKnown ? wards.filter((w) => w.kind === 'place' && inWindow(w)).length : 0,
      wardsCleared: wardsKnown ? wards.filter((w) => w.kind === 'clear' && inWindow(w)).length : 0,
      wardsKnown,
      outcome: taken ? 'taken' : fought ? 'contested' : 'lost',
      prio: rule?.window ? { side: lanePrioOf(rule.sideLane, sideLane, rule.window), mid: lanePrioOf(rule.mid, 'MID', rule.window) } : null,
      context: rule?.context ?? null,
    })
  }
  return { items, wardsKnown, vision }
}

const emptyPhase = (): DeathPhase => ({ isolated: 0, grouped: 0, unknown: 0, fight: 0 })

/**
 * Our deaths by phase: isolated (03/12 rule, same as the player sheets: deathReadOf), grouped (a fight, or an ally near)
 * or unknown (uncertain, no position). Each event carries what « Revoir » needs: game, match id, exact time.
 */
export function buildDeathBreakdown(tp: TimelinePlayers, ourPids: number[], who?: ReadonlyMap<number, { player: string; champion: string }>, gameIndex = 0, ids: { gameId?: string; matchId?: string } = {}): DeathBreakdown {
  const out: DeathBreakdown = { early: emptyPhase(), mid: emptyPhase(), late: emptyPhase(), total: 0, events: [] }
  for (const k of tp.kills) {
    if (!ourPids.includes(k.victim)) continue
    const phaseKey = k.t < EARLY_DEATH_LIMIT_MS ? 'early' : k.t < MID_GAME_LIMIT_MS ? 'mid' : 'late'
    const phase = out[phaseKey]
    const { reason, isolated: iso } = deathReadOf(tp, ourPids, k)
    if (iso === null) phase.unknown++
    else if (iso) phase.isolated++
    else phase.grouped++
    if (reason === 'fight') phase.fight = (phase.fight ?? 0) + 1
    out.total++
    const w = who?.get(k.victim)
    out.events!.push({
      gameIndex, tSec: Math.round(k.t / 1000), player: w?.player ?? '', champion: w?.champion ?? '', phase: phaseKey, zone: iso === null ? 'unknown' : iso ? 'isolated' : 'grouped',
      ...(ids.gameId ? { gameId: ids.gameId } : {}), ...(ids.matchId ? { matchId: ids.matchId } : {}), tMs: k.t, pid: k.victim, reason,
    })
  }
  return out
}

// ── One game ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CollectiveContext {
  members: RiotIdMember[]
}

/** The collective figures of one game, or null when the cached match is unusable (no side, no participants). */
export function buildGameCollective(g: PlayerGameInput, gameIndex: number, members: RiotIdMember[]): GameCollective | null {
  const match = g.matchJson as { info?: { participants?: Part[]; gameDuration?: number; teams?: MatchTeam[] } } | null
  const participants = match?.info?.participants
  const durationSec = match?.info?.gameDuration
  if (!Array.isArray(participants) || typeof durationSec !== 'number' || durationSec <= 0) return null
  const us = g.ourTeamId ?? resolveOurTeamId(participants, sideIdentity(members).riotIds, sideIdentity(members).puuids)
  if (us !== 100 && us !== 200) return null
  const ours = participants.filter((p) => p.teamId === us)
  if (ours.length === 0) return null
  const teams = match?.info?.teams ?? []
  const summary = isCurrentTimeline(g.timelineSummary) ? (g.timelineSummary as TeamGameTimeline) : null
  const tp = summary?.players ?? null
  const timeline: GameCollective['timeline'] = summary ? (hasCurrentPlayers(summary) ? 'ready' : 'no-players') : 'no-timeline'
  const ready = timeline === 'ready' && tp ? tp : null
  const win = !!ours[0].win
  const remake = durationSec < MIN_GAME_SECONDS || participants.some((p) => (p as { gameEndedInEarlySurrender?: boolean }).gameEndedInEarlySurrender === true)
  const ourPids = ours.map((p) => p.participantId).filter((n): n is number => typeof n === 'number')

  const teamKills = ours.reduce((s, p) => s + num(p.kills), 0)
  const kpOf = (p: Part) => (teamKills > 0 ? ((num(p.kills) + num(p.assists)) / teamKills) * 100 : 0)
  const teamAvg = ours.reduce((s, p) => s + kpOf(p), 0) / ours.length
  const kp: PlayerKp[] = []
  for (const p of ours) {
    const m = matchParticipantToMember(p, members)
    if (!m) continue
    kp.push({ memberId: m.userId, displayName: m.displayName ?? participantName(p), kpPct: kpOf(p), gapPct: kpOf(p) - teamAvg })
  }

  return {
    gameId: g.id, gameIndex, win, remake, durationSec, side: us === 100 ? 'blue' : 'red', timeline,
    objectives: ready ? fromTimeline(ready, teams, us) : fromMatchTotals(teams, us),
    goldLead: ready ? buildGoldLead(ready, us, win) : null,
    fightConversion: ready ? buildConversion(ready, us) : null,
    lostFights: ready ? buildLostFights(ready) : null,
    setup: ready ? buildSetup(ready, us, teamVisionOf(ours as unknown as Array<Record<string, unknown>>)) : null,
    deaths: ready && ready.players.some((p) => p.x) ? buildDeathBreakdown(ready, ourPids, new Map(ours.map((p) => [p.participantId as number, { player: matchParticipantToMember(p, members)?.displayName ?? participantName(p), champion: String((p as { championName?: unknown }).championName ?? '') }])), gameIndex, { gameId: g.id, matchId: g.matchId }) : null,
    rules: ready ? ruleCountsOf(ready.objectiveRules, null, contextOfQueue((match as { info?: { queueId?: unknown } } | null)?.info?.queueId)) : null,
    kp,
  }
}

// ── The session ─────────────────────────────────────────────────────────────────────────────────────────────────

const addPair = (a: Pair, b: Pair) => { a.ours += b.ours; a.theirs += b.theirs }
const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const known = (xs: Array<number | null>): number[] => xs.filter((x): x is number => typeof x === 'number')
const bump = (w: WinCount, win: boolean) => { w.games++; if (win) w.wins++ }

/** Every game of the session plus their sum. `games` keeps the game order; a game with no usable match is left out. */
export function buildSessionCollective(inputs: PlayerGameInput[], members: RiotIdMember[]): SessionCollective | null {
  const games: GameCollective[] = []
  inputs.forEach((g, i) => {
    const c = buildGameCollective(g, i + 1, members)
    if (c) games.push(c)
  })
  if (games.length === 0) return null
  const all = games
  const counted = games.filter((g) => !g.remake)

  const objectives: SessionCollective['objectives'] = {
    dragons: zeroPair(), dragonsByType: emptyTypes(), elder: zeroPair(), grubs: zeroPair(), herald: zeroPair(), baron: zeroPair(), towers: zeroPair(),
    firsts: { blood: { us: 0, them: 0, games: 0 }, tower: { us: 0, them: 0, games: 0 }, dragon: { us: 0, them: 0, games: 0 }, herald: { us: 0, them: 0, games: 0 } },
  }
  for (const g of counted) {
    const o = g.objectives
    addPair(objectives.dragons, o.dragons); addPair(objectives.grubs, o.grubs); addPair(objectives.herald, o.herald)
    addPair(objectives.baron, o.baron); addPair(objectives.towers, o.towers)
    if (o.elder) addPair(objectives.elder, o.elder)
    if (o.dragonsByType) for (const t of DRAGON_TYPES) addPair(objectives.dragonsByType[t], o.dragonsByType[t])
    for (const k of ['blood', 'tower', 'dragon', 'herald'] as const) {
      const f = o.firsts[k]
      if (f === null) continue
      objectives.firsts[k].games++
      objectives.firsts[k][f]++
    }
  }

  const leads = counted.map((g) => g.goldLead).filter((l): l is GoldLead => !!l)
  const judged = leads.filter((l) => l.ahead15 !== null)
  const goldLead: SessionCollective['goldLead'] = {
    avgAt10: mean(known(leads.map((l) => l.at10))), avgAt15: mean(known(leads.map((l) => l.at15))), avgAt20: mean(known(leads.map((l) => l.at20))),
    ahead15: judged.filter((l) => l.ahead15).length, lostWhileAhead: judged.filter((l) => l.lostWhileAhead).length, gamesJudged: judged.length,
  }

  const conv = counted.map((g) => g.fightConversion).filter((c): c is Conversion => !!c)
  const fightsWon = conv.reduce((s, c) => s + c.fightsWon, 0), converted = conv.reduce((s, c) => s + c.converted, 0)
  const byObjective = conv.reduce((s, c) => s + c.byObjective, 0)
  const sumKnown = (pick: (c: Conversion) => number | null): number | null => { const v = conv.map(pick).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null }

  const setups = counted.map((g) => g.setup).filter((s): s is Setup => !!s)
  const kinds: SetupKind[] = ['dragon', 'elder', 'grubs', 'herald', 'baron']
  const tally = (reads: LanePrio[]): PrioTally => {
    const t: PrioTally = { ours: 0, oursProven: 0, even: 0, theirs: 0, unknown: 0 }
    for (const r of reads) { t[r.state]++; if (r.state === 'ours' && (r.proof === 'proven' || r.proof === 'probable')) t.oursProven++ }
    return t
  }
  const visions = setups.map((s) => s.vision).filter((v): v is TeamVision => !!v)
  const setup: SessionCollective['setup'] = setups.length === 0 ? null : {
    games: setups.length,
    byKind: kinds.map((kind) => {
      const items = setups.flatMap((s) => s.items).filter((i) => i.kind === kind)
      const of = (o: SetupOutcome) => items.filter((i) => i.outcome === o)
      const w = (list: SetupItem[]) => mean(list.filter((i) => i.wardsKnown).map((i) => i.wardsPlaced))
      return {
        kind, taken: of('taken').length, lost: of('lost').length, contested: of('contested').length,
        avgWardsTaken: w(of('taken')), avgWardsLost: w([...of('lost'), ...of('contested')]),
        wardsKnownItems: items.filter((i) => i.wardsKnown).length,
        prioSide: tally(items.flatMap((i) => (i.prio ? [i.prio.side] : []))), prioMid: tally(items.flatMap((i) => (i.prio ? [i.prio.mid] : []))),
      }
    }),
    vision: visions.length === 0 ? null : visions.reduce((a, v) => ({ placed: a.placed + v.placed, cleared: a.cleared + v.cleared, controlBought: a.controlBought + v.controlBought, score: a.score + v.score }), { placed: 0, cleared: 0, controlBought: 0, score: 0 }),
  }

  const deathGames = counted.map((g) => g.deaths).filter((d): d is DeathBreakdown => !!d)
  const deaths: DeathBreakdown | null = deathGames.length === 0 ? null : deathGames.reduce((acc, d) => {
    for (const p of ['early', 'mid', 'late'] as const) { acc[p].isolated += d[p].isolated; acc[p].grouped += d[p].grouped; acc[p].unknown += d[p].unknown; acc[p].fight = (acc[p].fight ?? 0) + (d[p].fight ?? 0) }
    acc.total += d.total
    if (d.events) acc.events = [...(acc.events ?? []), ...d.events]
    return acc
  }, { early: emptyPhase(), mid: emptyPhase(), late: emptyPhase(), total: 0, events: [] } as DeathBreakdown)

  const kpById = new Map<string, { displayName: string; kp: number[]; gap: number[] }>()
  for (const g of counted) for (const k of g.kp) {
    const row = kpById.get(k.memberId) ?? { displayName: k.displayName, kp: [], gap: [] }
    row.kp.push(k.kpPct); row.gap.push(k.gapPct)
    kpById.set(k.memberId, row)
  }

  const bySide = { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } }
  const byDuration = { short: { games: 0, wins: 0 }, medium: { games: 0, wins: 0 }, long: { games: 0, wins: 0 } }
  for (const g of counted) {
    bump(bySide[g.side], g.win)
    bump(g.durationSec < SHORT_GAME_SEC ? byDuration.short : g.durationSec < LONG_GAME_SEC ? byDuration.medium : byDuration.long, g.win)
  }

  return {
    games: all, gamesCounted: counted.length, remakes: all.length - counted.length, gamesWithTimeline: counted.filter((g) => g.timeline === 'ready').length,
    objectives, goldLead,
    fightConversion: { fightsWon, converted, ratePct: fightsWon > 0 ? (converted / fightsWon) * 100 : null, byObjective, enemyCampsTaken: sumKnown((c) => c.enemyCampsTaken), platesTaken: sumKnown((c) => c.platesTaken) },
    setup, deaths,
    rules: sumRuleCounts(counted.map((g) => g.rules)),
    kp: [...kpById.entries()].map(([memberId, r]) => ({ memberId, displayName: r.displayName, games: r.kp.length, kpPct: mean(r.kp) ?? 0, gapPct: mean(r.gap) ?? 0 })),
    bySide, byDuration,
  }
}

/**
 * `teamSessionCollectiveStats(sessionId)`: the session's games (cached match + timeline summary, same rights as
 * getPlayerSessionStats: NOT_FOUND when unreadable) and their collective figures. `enrichLocal(gameId)` re-extracts, game
 * by game as the session is opened, a summary that lacks the per-player block or the ward events. It must read the raw
 * timeline kept on this machine only (never Riot): a game it cannot rebuild keeps what it has (no setup).
 */
export async function getSessionCollective(
  sb: SupabaseClient, sessionId: string,
  enrichLocal?: (gameId: string) => Promise<unknown>,
): Promise<SessionCollective | null> {
  const { data: s, error } = await sb.from('team_sessions').select('id, group_id').eq('id', sessionId).maybeSingle()
  if (error) fail(error, 'session')
  if (!s) throw new Error('NOT_FOUND')
  const [gameRows, memberRows] = await Promise.all([
    sb.from('team_session_games').select('id, match_id, created_at, match_json, our_team_id, timeline_summary').eq('session_id', sessionId),
    loadSessionMembers(sb, s.group_id),
  ])
  if (gameRows.error) fail(gameRows.error, 'collective stats')
  const startOf = (g: any) => Number(g.match_json?.info?.gameStartTimestamp) || Date.parse(g.created_at)
  const rows = [...(gameRows.data ?? [])].sort((a: any, b: any) => startOf(a) - startOf(b))
  if (enrichLocal) {
    for (const g of rows as any[]) {
      const sum = g.timeline_summary as TeamGameTimeline
      if (!g.match_json || (isCurrentTimeline(sum) && hasCurrentPlayers(sum) && hasWardEvents(sum) && hasObjectiveRules(sum) && !wantsMinimapReread(sum, g.match_id))) continue
      try {
        const fresh = await enrichLocal(g.id)
        if (fresh && typeof fresh === 'object' && !('unavailable' in fresh)) g.timeline_summary = fresh
      } catch { /* this game's timeline figures stay null */ }
    }
  }
  const members: RiotIdMember[] = memberRows
  return buildSessionCollective(rows.map((g: any) => ({
    id: g.id, matchId: g.match_id, matchJson: g.match_json, ourTeamId: g.our_team_id, timelineSummary: g.timeline_summary,
  })), members)
}
