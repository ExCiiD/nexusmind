/**
 * Session figures of the prio / crossmap / duo rules (docs/moteur/engine-reports/2026-11-27-prio-crossmap-duo.md § 4.1, 4.2)
 * and of the late-game organisation (2026-11-29-phase2-late-game.md § 2-3) and the win conditions (2026-11-29-phase3-win-conditions.md).
 * Pure and ADDITIVE: one `RuleCounts` per game (for a player, or for the whole team), summed over a session with
 * `addRuleCounts`. Nothing here asks Riot for anything: the block is read from the summary (`TimelinePlayers.objectiveRules`),
 * null when a game has none (the figure is then unknown, never 0).
 */
import {
  OBJECTIVE_RULES_SPEC, isReadableObjectiveRules, type BlockedReason, type BotlaneLate, type CrossVerdict, type DuoDeath, type DuoFault, type ObjectiveRuleEntry, type ObjectiveRulesBlock, type RuleKind, type TopLate,
} from './microReview/objectiveRules'
import type { WinconDeathKind, WinconTag } from './microReview/winCondition'

export const RULE_KINDS: readonly RuleKind[] = ['dragon', 'elder', 'grubs', 'herald', 'baron']
const FAULTS: readonly DuoFault[] = ['support', 'adc', 'shared', 'none']

/** How the prio of one lane read over a set of objectives (`oursProven`: of `ours`, those proven; the rest, probable or suggested, are estimates — 05/12, RAPPORT_REVUE_MOTEUR_05-12.md § 3: « probable » agreed with the minimap 24 times out of 46). */
export interface PrioTally { ours: number; oursProven: number; even: number; theirs: number; unknown: number }
export interface DuoSplit {
  /** Our ADC's deaths (or our support's) while the partner was away, by who is at fault. */
  adcDeaths: Record<DuoFault, number>
  supDeaths: Record<DuoFault, number>
}
export interface CrossmapSplit {
  /** Objectives taken by them that nobody of ours contested. */
  uncontested: number
  traded: number
  noTrade: number
  justified: number
  /** The player's own verdict (jungler, mid, support only): objectives judged / crossed. */
  judged: number
  crossed: number
}

/**
 * Late game (objectives from 20:00, out of garbage time). Counts of readings: for a player, their own (ADC / support:
 * `botlane`, top: `top`); for the team, the ADC and the support summed in `botlane` and the top in `top`.
 * `taken` = of those, objectives our team took (to show the benchmark « wave on the objective's side then back » against
 * the rest). `away` (dead or in base) is counted but judged by nobody.
 */
export interface LateSplit<K extends string> { judged: number; by: Record<K, number>; taken: Record<K, number> }
export interface LateFigures {
  objectives: number
  botlane: LateSplit<BotlaneLate>
  top: LateSplit<TopLate> & { tank: number }
}
export const BOTLANE_LATE: readonly BotlaneLate[] = ['side-and-back', 'grouped', 'alone', 'died-alone', 'away']
export const TOP_LATE: readonly TopLate[] = ['at-objective', 'split-resource', 'split-holds', 'grouped', 'alone-objective-side', 'alone-mid', 'split-no-pressure', 'alone-elsewhere', 'away']

/**
 * Win conditions (from 14:00). For a player: their own deaths, the fights of a win condition they could join, their
 * takedowns on the enemy win condition and the deaths it caused them; for the team: everyone summed. `leaderGames`: the
 * player was a win condition at some point (team: games with at least one win condition of ours).
 */
export interface WinconFigures {
  games: number
  leaderGames: number
  deaths: Record<WinconDeathKind, number>
  /** Deaths that will carry a tag once the tags are on (after the duo / late-game readings took theirs). */
  tagged: Record<WinconTag, number>
  /** Fights of our win conditions: total; places an ally could take (eligible) and took (joined); fights with 2+ allies missing, and those lost. */
  fights: { total: number; eligible: number; joined: number; shortHanded: number; shortHandedLost: number }
  /** The enemy win condition: its fights, died in them, died 1st or 2nd (the focus); our takedowns on it; our deaths and those it caused. */
  enemy: { fights: number; died: number; diedEarly: number; takedowns: number; ourDeaths: number; caused: number }
}
export const WINCON_DEATH_KINDS: readonly WinconDeathKind[] = ['far-alone', 'near-alone', 'not-alone', 'to-enemy-wincon-alone', 'uncertain']
export const WINCON_TAGS: readonly WinconTag[] = ['died-far-from-wincon', 'died-alone-to-enemy-wincon']

export type GameContext = 'soloQ' | 'team'
/** Normal / ranked solo queues are soloQ; flex, scrims, tournament and custom games are team play (the rules weigh more there, decision 27/11). */
export const contextOfQueue = (queueId: unknown): GameContext => (queueId === 400 || queueId === 420 || queueId === 430 || queueId === 490 ? 'soloQ' : 'team')

/** The figures that weigh differently in soloQ and in team play: the own-lane prio (top, ADC, mid) and the objectives given up. */
export interface ContextFigures {
  games: number
  own: { n: number; tally: PrioTally }
  dropped: CrossmapSplit & { objectivesTheirs: number; contested: number }
}

/**
 * Fiche de session (02/12, DECISIONS): one uncontested enemy objective with its verdict, to show « why » with a timer.
 * `reason` = what excused it (justified only); `value` / `objectiveValue` = gold taken across / gold of the objective.
 */
export interface CrossmapExample {
  gameId: string | null
  atSec: number
  kind: RuleKind
  verdict: CrossVerdict
  reason: BlockedReason | null
  value: number | null
  objectiveValue: number | null
}
export const CROSSMAP_EXAMPLES_PER_VERDICT = 2
export const JUSTIFIED_REASONS: readonly BlockedReason[] = ['outnumbered', 'jungle-out', 'jungle-away', 'garbage']

export interface RuleCounts {
  /** Games added into these counts. */
  games: number
  /** The own-lane prio and the objectives given up, split soloQ / team (the totals below are their sum). */
  byContext: Record<GameContext, ContextFigures>
  prio: {
    /** Objectives read (a climax window, before 20:00). */
    objectives: number
    byKind: Record<RuleKind, { n: number; side: PrioTally; mid: PrioTally }>
    /** The lane the role holds on the objective's side: top for TOP on top-side objectives, bot for the ADC on dragons, mid for the mid. Null for a team figure and for the jungler / support. */
    own: { lane: 'TOP' | 'MID' | 'BOT' | null; n: number; tally: PrioTally }
    /** The jungler (the player, or the team's) started an objective: with the prio of the side lane, of the mid only, or none. */
    jungle: { engaged: number; sidePrio: number; midPrioOnly: number; noPrio: number; noPrioTaken: number; wrongSide: number; wrongSideLost: number
      /** 03/12: engaged without prio, but the context did not ask for it (PrioContext.prioNeeded ≠ 'yes'): not in noPrio. */
      noPrioExcused: number }
    /** The support was on the side lane or the mid in the 90 s before the objective. */
    support: { total: number; helped: number }
  }
  /**
   * 02/12: the position readings behind these figures (prio, contest, crossmap): how many, and how many precise enough
   * for a spot (confidence radius ≤ 1 470) or a zone (≤ 3 700). « N positions sur M sont précises ».
   */
  positions?: { reads: number; spot: number; zone: number }
  crossmap: {
    objectivesTheirs: number
    contested: number
    /** 02/12: objectives taken by them whose contest the positions cannot prove either way. */
    uncertain?: number
    /** 02/12: among the verdicts of the splits, those read on « probable » positions (not contested by the best estimate only). */
    probable?: number
    resources: { objective: number; plates: number; towers: number; kills: number; invade: number; numbers: number }
    before14: CrossmapSplit
    after14: CrossmapSplit
    /** 02/12: the « justified » ones by excuse (outnumbered, our jungler dead, our jungler on the other side, garbage time). */
    justifiedBy?: Record<BlockedReason, number>
    /** 02/12: up to CROSSMAP_EXAMPLES_PER_VERDICT per verdict, the earliest first. */
    examples?: CrossmapExample[]
  }
  /** 02/12: the duo section only applies to a bot-lane player (ADC / support) or a team figure. */
  duoApplies?: boolean
  duo: {
    before14: DuoSplit
    after14: DuoSplit
    advances: number
    advancesDied: number
  }
  late: LateFigures
  wincon: WinconFigures
}

const tally = (): PrioTally => ({ ours: 0, oursProven: 0, even: 0, theirs: 0, unknown: 0 })
const faults = (): Record<DuoFault, number> => ({ support: 0, adc: 0, shared: 0, none: 0 })
const split = (): CrossmapSplit => ({ uncontested: 0, traded: 0, noTrade: 0, justified: 0, judged: 0, crossed: 0 })
const duoSplit = (): DuoSplit => ({ adcDeaths: faults(), supDeaths: faults() })

const zeros = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
const lateSplit = <K extends string>(keys: readonly K[]): LateSplit<K> => ({ judged: 0, by: zeros(keys), taken: zeros(keys) })
const emptyLate = (): LateFigures => ({ objectives: 0, botlane: lateSplit(BOTLANE_LATE), top: { ...lateSplit(TOP_LATE), tank: 0 } })

const emptyWincon = (): WinconFigures => ({
  games: 0, leaderGames: 0, deaths: zeros(WINCON_DEATH_KINDS), tagged: zeros(WINCON_TAGS),
  fights: { total: 0, eligible: 0, joined: 0, shortHanded: 0, shortHandedLost: 0 },
  enemy: { fights: 0, died: 0, diedEarly: 0, takedowns: 0, ourDeaths: 0, caused: 0 },
})

/** Keeps up to CROSSMAP_EXAMPLES_PER_VERDICT examples per verdict. */
function addExample(list: CrossmapExample[], e: CrossmapExample): void {
  if (list.filter((x) => x.verdict === e.verdict).length < CROSSMAP_EXAMPLES_PER_VERDICT) list.push(e)
}

const emptyContext = (): ContextFigures => ({ games: 0, own: { n: 0, tally: tally() }, dropped: { ...split(), objectivesTheirs: 0, contested: 0 } })

export function emptyRuleCounts(): RuleCounts {
  return {
    games: 0,
    byContext: { soloQ: emptyContext(), team: emptyContext() },
    prio: {
      objectives: 0,
      byKind: Object.fromEntries(RULE_KINDS.map((k) => [k, { n: 0, side: tally(), mid: tally() }])) as RuleCounts['prio']['byKind'],
      own: { lane: null, n: 0, tally: tally() },
      jungle: { engaged: 0, sidePrio: 0, midPrioOnly: 0, noPrio: 0, noPrioTaken: 0, wrongSide: 0, wrongSideLost: 0, noPrioExcused: 0 },
      support: { total: 0, helped: 0 },
    },
    positions: { reads: 0, spot: 0, zone: 0 },
    crossmap: { objectivesTheirs: 0, contested: 0, uncertain: 0, probable: 0, resources: { objective: 0, plates: 0, towers: 0, kills: 0, invade: 0, numbers: 0 }, before14: split(), after14: split(), justifiedBy: zeros(JUSTIFIED_REASONS), examples: [] },
    duoApplies: false,
    duo: { before14: duoSplit(), after14: duoSplit(), advances: 0, advancesDied: 0 },
    late: emptyLate(),
    wincon: emptyWincon(),
  }
}

function put(t: PrioTally, l: ObjectiveRuleEntry['mid']): void {
  if (l.state === 'ours') { t.ours++; if (l.proof === 'proven') t.oursProven++ } else t[l.state]++
}

const OWN_LANE: Record<string, 'TOP' | 'MID' | 'BOT'> = { TOP: 'TOP', MIDDLE: 'MID', BOTTOM: 'BOT' }

/**
 * The counts of one game. `pid` = the player (their own lane, their crossmap verdict), or null for the whole team.
 * Null when the game has no block (or one of an older version).
 */
export function ruleCountsOf(block: ObjectiveRulesBlock | null | undefined, pid: number | null, context: GameContext = 'team', gameId: string | null = null): RuleCounts | null {
  if (!isReadableObjectiveRules(block)) return null
  const P = OBJECTIVE_RULES_SPEC.prio
  const role = pid == null ? null : block.roles.find((r) => r.pid === pid)?.role ?? null
  if (pid != null && role == null) return null
  const c = emptyRuleCounts()
  c.games = 1
  const cx = c.byContext[context]
  cx.games = 1
  const ownLane = role ? OWN_LANE[role] ?? null : null
  c.prio.own.lane = ownLane
  c.duoApplies = role == null || role === 'BOTTOM' || role === 'UTILITY'

  for (const o of block.objectives) {
    if (o.positions) { c.positions!.reads += o.positions.reads; c.positions!.spot += o.positions.spot; c.positions!.zone += o.positions.zone }
    // ── Prio (read at the climax, until 20:00) ──
    if (o.window && o.refSec <= P.untilSec) {
      c.prio.objectives++
      const k = c.prio.byKind[o.kind]
      k.n++
      put(k.side, o.sideLane); put(k.mid, o.mid)
      const ownRead = ownLane === 'MID' ? o.mid : (ownLane === 'TOP' && o.side === 'top') || (ownLane === 'BOT' && o.side === 'bot') ? o.sideLane : null
      if (ownRead) { c.prio.own.n++; put(c.prio.own.tally, ownRead); cx.own.n++; put(cx.own.tally, ownRead) }
      if (role == null || role === 'JUNGLE') {
        if (o.engaged) {
          c.prio.jungle.engaged++
          if (o.sideLane.state === 'ours') c.prio.jungle.sidePrio++
          else if (o.mid.state === 'ours') c.prio.jungle.midPrioOnly++
          // 03/12: no prio is not a fault when the context did not ask for it (their jungler away, our laner down).
          else if (o.context && o.context.prioNeeded !== 'yes') c.prio.jungle.noPrioExcused++
          else { c.prio.jungle.noPrio++; if (o.ours) c.prio.jungle.noPrioTaken++ }
          if (o.edge.favoured && o.edge.favoured !== o.side && o.edge.otherSideAvailable && !o.edge.junglerEdge) {
            c.prio.jungle.wrongSide++
            if (!o.ours) c.prio.jungle.wrongSideLost++
          }
        }
      }
      if (role == null || role === 'UTILITY') {
        c.prio.support.total++
        if (pid == null ? o.helped.length > 0 : o.helped.includes(pid)) c.prio.support.helped++
      }
    }
    // ── Late game (from 20:00) ──
    if (o.late) {
      c.late.objectives++
      for (const b of o.late.botlane) {
        if (pid != null && b.pid !== pid) continue
        if (b.read !== 'away') c.late.botlane.judged++
        c.late.botlane.by[b.read]++
        if (o.ours) c.late.botlane.taken[b.read]++
      }
      const t = o.late.top
      if (t && (pid == null || t.pid === pid)) {
        if (t.read !== 'away') c.late.top.judged++
        c.late.top.by[t.read]++
        if (o.ours) c.late.top.taken[t.read]++
        if (t.tank) c.late.top.tank++
      }
    }
    // ── Crossmap (objectives taken by them) ──
    if (!o.ours) {
      c.crossmap.objectivesTheirs++
      cx.dropped.objectivesTheirs++
      if (o.contested == null) c.crossmap.uncertain!++
      if (o.contested || (o.contested == null && o.contestedProbable)) { c.crossmap.contested++; cx.dropped.contested++ }
      else if (o.crossmap) {
        if (o.crossmap.sure === false) c.crossmap.probable!++
        const s = o.atSec < OBJECTIVE_RULES_SPEC.duo.after14Sec ? c.crossmap.before14 : c.crossmap.after14
        s.uncontested++; cx.dropped.uncontested++
        if (o.crossmap.verdict === 'traded') { s.traded++; cx.dropped.traded++ }
        else if (o.crossmap.verdict === 'no-trade') { s.noTrade++; cx.dropped.noTrade++ }
        else { s.justified++; cx.dropped.justified++; if (o.blocked) c.crossmap.justifiedBy![o.blocked]++ }
        addExample(c.crossmap.examples!, { gameId, atSec: Math.round(o.atSec), kind: o.kind, verdict: o.crossmap.verdict, reason: o.crossmap.verdict === 'justified' ? o.blocked : null, value: o.crossmap.value ?? null, objectiveValue: o.crossmap.objectiveValue ?? null })
        const r = o.crossmap.resources
        if (r.objective) c.crossmap.resources.objective++
        if (r.plates) c.crossmap.resources.plates++
        if (r.towers) c.crossmap.resources.towers++
        if (r.kills) c.crossmap.resources.kills++
        if (r.invade) c.crossmap.resources.invade++
        if (r.numbers) c.crossmap.resources.numbers++
        if (pid != null && OBJECTIVE_RULES_SPEC.crossmap.roles.includes(role ?? '') && o.crossmap.verdict !== 'justified') {
          s.judged++; cx.dropped.judged++
          if (o.crossmap.crossed.includes(pid)) { s.crossed++; cx.dropped.crossed++ }
        }
      }
    }
  }
  // ── Duo ──
  for (const d of block.duo.deaths as DuoDeath[]) {
    const s = d.after14 ? c.duo.after14 : c.duo.before14
    ;(d.role === 'BOTTOM' ? s.adcDeaths : s.supDeaths)[d.fault]++
  }
  // ── Win conditions ──
  const w = block.wincon
  if (w) {
    const W = c.wincon
    W.games = 1
    W.leaderGames = (pid == null ? w.ours.length > 0 : w.ours.some((s) => s.pid === pid)) ? 1 : 0
    for (const d of w.deaths) {
      if (pid != null && d.pid !== pid) continue
      W.deaths[d.kind]++
      if (d.tag) W.tagged[d.tag]++
    }
    for (const f of w.fights) {
      if (pid != null && !f.eligible.includes(pid)) continue
      W.fights.total++
      const places = pid == null ? f.eligible : [pid]
      W.fights.eligible += places.length
      W.fights.joined += places.filter((id) => !f.missing.includes(id)).length
      if (f.missing.length >= 2) { W.fights.shortHanded++; if (f.lost) W.fights.shortHandedLost++ }
    }
    W.enemy.fights = w.enemy.fights; W.enemy.died = w.enemy.died; W.enemy.diedEarly = w.enemy.diedEarly
    W.enemy.takedowns = w.enemy.takedowns.filter((x) => pid == null || x.pid === pid).reduce((s, x) => s + x.n, 0)
    W.enemy.caused = w.enemy.caused.filter((x) => pid == null || x.pid === pid).reduce((s, x) => s + x.n, 0)
    W.enemy.ourDeaths = w.enemy.ourDeaths
  }
  c.duo.advances = block.duo.advances.length
  c.duo.advancesDied = block.duo.advances.filter((a) => a.died).length
  return c
}

const addTally = (a: PrioTally, b: PrioTally): void => { a.ours += b.ours; a.oursProven += b.oursProven; a.even += b.even; a.theirs += b.theirs; a.unknown += b.unknown }
const addSplit = (a: CrossmapSplit, b: CrossmapSplit): void => { for (const k of Object.keys(a) as Array<keyof CrossmapSplit>) a[k] += b[k] }
const addFaults = (a: Record<DuoFault, number>, b: Record<DuoFault, number>): void => { for (const f of FAULTS) a[f] += b[f] }

const addLate = <K extends string>(a: LateSplit<K>, b: LateSplit<K>, keys: readonly K[]): void => {
  a.judged += b.judged
  for (const k of keys) { a.by[k] += b.by[k]; a.taken[k] += b.taken[k] }
}

/** Sum of the games' counts; null when no game has one. */
export function sumRuleCounts(list: Array<RuleCounts | null | undefined>): RuleCounts | null {
  const rows = list.filter((x): x is RuleCounts => !!x)
  if (!rows.length) return null
  const t = emptyRuleCounts()
  t.prio.own.lane = rows.find((r) => r.prio.own.lane)?.prio.own.lane ?? null
  for (const r of rows) {
    t.games += r.games
    for (const k of ['soloQ', 'team'] as const) {
      const a = t.byContext[k], b = r.byContext[k]
      a.games += b.games; a.own.n += b.own.n; addTally(a.own.tally, b.own.tally)
      for (const f of Object.keys(a.dropped) as Array<keyof ContextFigures['dropped']>) a.dropped[f] += b.dropped[f]
    }
    t.prio.objectives += r.prio.objectives
    for (const k of RULE_KINDS) { t.prio.byKind[k].n += r.prio.byKind[k].n; addTally(t.prio.byKind[k].side, r.prio.byKind[k].side); addTally(t.prio.byKind[k].mid, r.prio.byKind[k].mid) }
    t.prio.own.n += r.prio.own.n; addTally(t.prio.own.tally, r.prio.own.tally)
    // Counts built before a field (noPrioExcused, 03/12) add nothing.
    for (const k of Object.keys(t.prio.jungle) as Array<keyof RuleCounts['prio']['jungle']>) t.prio.jungle[k] += (r.prio.jungle[k] as number | undefined) ?? 0
    t.prio.support.total += r.prio.support.total; t.prio.support.helped += r.prio.support.helped
    t.crossmap.objectivesTheirs += r.crossmap.objectivesTheirs; t.crossmap.contested += r.crossmap.contested
    t.crossmap.uncertain! += r.crossmap.uncertain ?? 0
    t.crossmap.probable! += r.crossmap.probable ?? 0
    if (r.positions) { t.positions!.reads += r.positions.reads; t.positions!.spot += r.positions.spot; t.positions!.zone += r.positions.zone }
    for (const k of Object.keys(t.crossmap.resources) as Array<keyof RuleCounts['crossmap']['resources']>) t.crossmap.resources[k] += r.crossmap.resources[k]
    addSplit(t.crossmap.before14, r.crossmap.before14); addSplit(t.crossmap.after14, r.crossmap.after14)
    for (const s of ['before14', 'after14'] as const) { addFaults(t.duo[s].adcDeaths, r.duo[s].adcDeaths); addFaults(t.duo[s].supDeaths, r.duo[s].supDeaths) }
    t.duo.advances += r.duo.advances; t.duo.advancesDied += r.duo.advancesDied
    // 02/12 fields; counts built before them add nothing.
    if (r.crossmap.justifiedBy) for (const k of JUSTIFIED_REASONS) t.crossmap.justifiedBy![k] += r.crossmap.justifiedBy[k] ?? 0
    for (const e of r.crossmap.examples ?? []) addExample(t.crossmap.examples!, e)
    if (r.duoApplies) t.duoApplies = true
    // Counts built before the late-game figures existed have no `late`: they add nothing to it.
    if (r.late) {
      t.late.objectives += r.late.objectives
      addLate(t.late.botlane, r.late.botlane, BOTLANE_LATE); addLate(t.late.top, r.late.top, TOP_LATE); t.late.top.tank += r.late.top.tank
    }
    if (r.wincon) {
      const a = t.wincon, b = r.wincon
      a.games += b.games; a.leaderGames += b.leaderGames
      for (const k of WINCON_DEATH_KINDS) a.deaths[k] += b.deaths[k] ?? 0
      for (const k of WINCON_TAGS) a.tagged[k] += b.tagged[k]
      for (const k of Object.keys(a.fights) as Array<keyof WinconFigures['fights']>) a.fights[k] += b.fights[k]
      for (const k of Object.keys(a.enemy) as Array<keyof WinconFigures['enemy']>) a.enemy[k] += b.enemy[k]
    }
  }
  return t
}
