/**
 * Drafter lot 11 (SPEC_DRAFTER_11-12.md, 6.8): the pure logic of a preparation.
 *   - plans: the 20 steps of the lot 1 sequence (cloudflare/draft-room/src/sequence.ts, shared, not copied), the turn in
 *     Simulation, changing side or mode without losing champions, the free-draft slots;
 *   - checks that mirror the database validators (so the staff sees the problem before « Sauvegarder »);
 *   - FOR LOT 8 (the help in the draft room): matchPrepForRoom, initialPlan, planAfterAction, plannedForUs. They read
 *     only what the room's holder loaded under their own account (active preparations of group A) and never a suggestion.
 * No React, no Supabase.
 */
import { SEQUENCE } from '../../cloudflare/draft-room/src/sequence'
import {
  CHAMPION_KEY, MAX_PLANS, MAX_SWITCH_CASES, MAX_THREATS, PLAN_NAME_MAX, PLAN_NOTE_MAX, PREP_NAME_MAX, pickLabel,
  type DraftPrep, type DraftPrepInput, type PrepAction, type PrepLane, type PrepFreeList, type PrepKind, type PrepMode, type PrepPickTarget,
  type PrepScenario, type PrepSide, type PrepSuggestion, type PrepSwitch, type PrepTeam,
} from './draftPrep'

export type GameSide = 'blue' | 'red'

/** The side a plan is read from: `any` reads as blue (the validators' reference). */
export const refSide = (side: PrepSide): GameSide => (side === 'red' ? 'red' : 'blue')
const opposite = (s: GameSide): GameSide => (s === 'blue' ? 'red' : 'blue')

export interface PrepStep { step: number; kind: PrepKind; team: PrepTeam; side: GameSide; /** rank within its team and kind, 0-4 */ index: number }

/** The 20 steps from our point of view when we play `side`. */
export function stepsFor(side: PrepSide): PrepStep[] {
  const us = refSide(side)
  return SEQUENCE.map((s) => ({ step: s.order - 1, kind: s.type, team: s.side === us ? 'us' : 'them', side: s.side, index: s.index }))
}

export const emptyActions = (side: PrepSide): PrepAction[] => stepsFor(side).map(({ step, kind, team }) => ({ step, kind, team, champion: null }))

export function newScenario(id: string, name: string, mode: PrepMode, side: PrepSide): PrepScenario {
  return mode === 'simulation'
    ? { id, name, side, mode, actions: emptyActions(side) }
    : { id, name, side, mode, our_picks: [], their_picks: [], our_bans: [], their_bans: [] }
}

/** The first free plan id (A…H) and its default name « Plan X ». */
export function nextPlanId(scenarios: readonly PrepScenario[]): string | null {
  const taken = new Set(scenarios.map((s) => s.id))
  return [...'ABCDEFGH'].find((c) => !taken.has(c)) ?? (scenarios.length < MAX_PLANS ? `P${Date.now().toString(36)}` : null)
}

/** Champions by (team, kind) in their order, from either mode. */
function lanesOf(s: PrepScenario): Record<PrepFreeList, (string | null)[]> {
  if (s.mode === 'simulation') {
    const out: Record<PrepFreeList, (string | null)[]> = { our_picks: [], their_picks: [], our_bans: [], their_bans: [] }
    for (const st of stepsFor(s.side)) {
      const champ = s.actions?.[st.step]?.champion ?? null
      out[`${st.team === 'us' ? 'our' : 'their'}_${st.kind}s` as PrepFreeList][st.index] = champ
    }
    return out
  }
  return {
    our_picks: (s.our_picks ?? []).map((p) => p?.champion ?? null),
    their_picks: (s.their_picks ?? []).map((p) => p?.champion ?? null),
    our_bans: [...(s.our_bans ?? [])],
    their_bans: [...(s.their_bans ?? [])],
  }
}

function fromLanes(base: PrepScenario, mode: PrepMode, side: PrepSide, l: Record<PrepFreeList, (string | null)[]>, lanes?: (PrepPickSlot | null)[]): PrepScenario {
  const { actions: _a, our_picks: _op, their_picks: _tp, our_bans: _ob, their_bans: _tb, ...rest } = base
  if (mode === 'simulation') {
    return { ...rest, side, mode, actions: stepsFor(side).map(({ step, kind, team, index }) => ({ step, kind, team, champion: l[`${team === 'us' ? 'our' : 'their'}_${kind}s` as PrepFreeList][index] ?? null })) }
  }
  const trim = <T>(a: (T | null)[]) => { const c = a.slice(0, 5).map((x) => x ?? null); while (c.length && c[c.length - 1] === null) c.pop(); return c }
  return {
    ...rest, side, mode,
    our_picks: trim(l.our_picks.map((c, i) => (c ? { champion: c, ...(lanes?.[i]?.lane ? { lane: lanes[i]!.lane } : {}) } : null))),
    their_picks: trim(l.their_picks.map((c) => (c ? { champion: c } : null))),
    our_bans: trim(l.our_bans), their_bans: trim(l.their_bans),
  }
}
type PrepPickSlot = NonNullable<NonNullable<PrepScenario['our_picks']>[number]>

/** Changing « Mon côté » keeps every champion on its team, kind and rank (our 2nd pick stays our 2nd pick). */
export function withSide(s: PrepScenario, side: PrepSide): PrepScenario {
  return s.mode === 'simulation' ? fromLanes(s, 'simulation', side, lanesOf(s)) : { ...s, side }
}

/** Simulation ⇄ Draft libre, keeping the champions. */
export function withMode(s: PrepScenario, mode: PrepMode): PrepScenario {
  if (s.mode === mode) return s
  return fromLanes(s, mode, s.side, lanesOf(s), s.our_picks)
}

/** Simulation: the step to play (the first empty one), 20 when the draft is complete. */
export function currentStep(s: PrepScenario): number {
  const i = (s.actions ?? []).findIndex((a) => !a.champion)
  return i < 0 ? 20 : i
}

/** Simulation « ✓ Valider »: puts the champion on the step and the turn moves to the next empty step. */
export function playStep(s: PrepScenario, step: number, champion: string | null): PrepScenario {
  if (s.mode !== 'simulation' || !s.actions) return s
  const actions = s.actions.map((a) => (a.step === step ? { ...a, champion } : champion && a.champion === champion ? { ...a, champion: null } : a))
  return { ...s, actions }
}

/** Free draft: sets one slot (null clears it). A champion already elsewhere in the plan moves here. */
export function setFreeSlot(s: PrepScenario, list: PrepFreeList, index: number, champion: string | null): PrepScenario {
  if (s.mode !== 'free') return s
  const l = lanesOf(s)
  if (champion) for (const k of Object.keys(l) as PrepFreeList[]) l[k] = l[k].map((c) => (c === champion ? null : c))
  while (l[list].length <= index) l[list].push(null)
  l[list][index] = champion
  return fromLanes(s, 'free', s.side, l, s.our_picks)
}

export function setFreeLane(s: PrepScenario, index: number, lane: PrepPickSlot['lane']): PrepScenario {
  if (s.mode !== 'free') return s
  const picks = [...(s.our_picks ?? [])]
  const p = picks[index]
  if (!p) return s
  picks[index] = lane ? { ...p, lane } : { champion: p.champion }
  return { ...s, our_picks: picks }
}

/** Every champion of the plan (to grey them in the grid). */
export function usedChampions(s: PrepScenario | null | undefined): Set<string> {
  if (!s) return new Set()
  const l = lanesOf(s)
  return new Set([...l.our_picks, ...l.their_picks, ...l.our_bans, ...l.their_bans].filter((c): c is string => !!c))
}

/** The four columns of the screen (5 slots each), whichever the mode. */
export function slotsOf(s: PrepScenario): Record<PrepFreeList, (string | null)[]> {
  const l = lanesOf(s)
  for (const k of Object.keys(l) as PrepFreeList[]) { while (l[k].length < 5) l[k].push(null); l[k] = l[k].slice(0, 5) }
  return l
}

/** The simulation step of a slot (team, kind, rank), or null. */
export function stepOfSlot(s: PrepScenario, list: PrepFreeList, index: number): number | null {
  const team: PrepTeam = list.startsWith('our') ? 'us' : 'them'
  const kind: PrepKind = list.endsWith('picks') ? 'pick' : 'ban'
  return stepsFor(s.side).find((st) => st.team === team && st.kind === kind && st.index === index)?.step ?? null
}

/** The slot of a simulation step. */
export function slotOfStep(s: PrepScenario, step: number): { list: PrepFreeList; index: number } | null {
  const st = stepsFor(s.side)[step]
  return st ? { list: `${st.team === 'us' ? 'our' : 'their'}_${st.kind}s` as PrepFreeList, index: st.index } : null
}

/** B1…B5 / R1…R5 of a pick slot of `team` in a plan. */
export function slotPickLabel(s: PrepScenario, team: PrepTeam, index: number): string {
  const us = refSide(s.side)
  return pickLabel(team === 'us' ? us : opposite(us), index)
}

/** What the tab of a plan says under its name: « <Champion> pické » (a switch case) or « autre pick » (otherwise). */
export function planCondition(sw: PrepSwitch | null, scenarioId: string): { kind: 'case'; champions: string[] } | { kind: 'otherwise' } | null {
  if (!sw) return null
  const champions = sw.cases.filter((c) => c.scenario_id === scenarioId).map((c) => c.champion)
  if (champions.length) return { kind: 'case', champions }
  return sw.otherwise === scenarioId ? { kind: 'otherwise' } : null
}

/** Removing a plan also removes it from the switch (the database refuses a switch towards a missing plan). */
export function withoutPlan(input: DraftPrepInput, scenarioId: string): DraftPrepInput {
  const scenarios = input.scenarios.filter((s) => s.id !== scenarioId)
  let sw = input.switch
  if (sw) {
    const cases = sw.cases.filter((c) => c.scenario_id !== scenarioId)
    const otherwise = sw.otherwise === scenarioId ? null : sw.otherwise ?? null
    sw = cases.length ? { ...sw, cases, otherwise } : null
  }
  return { ...input, scenarios, switch: scenarios.length > 1 ? sw : null }
}

// ── Checks (mirror of the database validators) ───────────────────────────

export type PrepProblem =
  | 'name' | 'tooManyPlans' | 'tooManyThreats' | 'threatTwice' | 'planName' | 'planNote' | 'planTwice'
  | 'championTwice' | 'badChampion' | 'steps' | 'switchPlan' | 'switchCase' | 'switchIndex'

export function prepProblems(input: DraftPrepInput): PrepProblem[] {
  const out = new Set<PrepProblem>()
  const name = input.name.trim()
  if (!name || name.length > PREP_NAME_MAX) out.add('name')
  if (input.scenarios.length > MAX_PLANS) out.add('tooManyPlans')
  if (input.threats.length > MAX_THREATS) out.add('tooManyThreats')
  if (new Set(input.threats.map((t) => t.champion)).size !== input.threats.length) out.add('threatTwice')
  if (input.threats.some((t) => !CHAMPION_KEY.test(t.champion))) out.add('badChampion')
  if (new Set(input.scenarios.map((s) => s.id)).size !== input.scenarios.length) out.add('planTwice')
  for (const s of input.scenarios) {
    if (!s.name.trim() || s.name.trim().length > PLAN_NAME_MAX) out.add('planName')
    if ((s.note ?? '').length > PLAN_NOTE_MAX) out.add('planNote')
    const l = lanesOf(s)
    const champs = [...l.our_picks, ...l.their_picks, ...l.our_bans, ...l.their_bans].filter((c): c is string => !!c)
    if (new Set(champs).size !== champs.length) out.add('championTwice')
    if (champs.some((c) => !CHAMPION_KEY.test(c))) out.add('badChampion')
    if (s.mode === 'simulation') {
      const ref = stepsFor(s.side)
      if (s.actions?.length !== 20 || s.actions.some((a, i) => a.step !== i || a.kind !== ref[i].kind || a.team !== ref[i].team)) out.add('steps')
    } else if ([s.our_picks, s.their_picks, s.our_bans, s.their_bans].some((a) => (a?.length ?? 0) > 5)) out.add('steps')
  }
  const sw = input.switch
  if (sw) {
    const ids = new Set(input.scenarios.map((s) => s.id))
    if (sw.cases.some((c) => !ids.has(c.scenario_id)) || (sw.otherwise && !ids.has(sw.otherwise))) out.add('switchPlan')
    if (!sw.cases.length || sw.cases.length > MAX_SWITCH_CASES || new Set(sw.cases.map((c) => c.champion)).size !== sw.cases.length) out.add('switchCase')
    if (!(sw.at.index >= 1 && sw.at.index <= 5)) out.add('switchIndex')
  }
  return [...out]
}

// ── Suggestions ──────────────────────────────────────────────────────────

/** Where a pick suggestion sits: its plan and its slot (the same in both modes). */
export function suggestionSlot(prep: DraftPrep, target: PrepPickTarget): { scenarioId: string; list: PrepFreeList; index: number } | null {
  const s = prep.scenarios.find((x) => x.id === target.scenario_id)
  if (!s) return null
  if ('step' in target) { const slot = slotOfStep(s, target.step); return slot ? { scenarioId: s.id, ...slot } : null }
  return { scenarioId: s.id, list: target.list, index: target.index }
}

/** The pick target of a slot of a plan, in the plan's mode. */
export function pickTargetOf(s: PrepScenario, list: PrepFreeList, index: number): PrepPickTarget | null {
  if (s.mode === 'free') return { scenario_id: s.id, list, index }
  const step = stepOfSlot(s, list, index)
  return step === null ? null : { scenario_id: s.id, step }
}

/** How many suggestions the staff has to answer, per preparation. */
export function openSuggestionCount(suggestions: readonly PrepSuggestion[], prepId?: string): number {
  return prepId ? suggestions.filter((s) => s.prepId === prepId).length : suggestions.length
}

// ── For lot 8: the draft room ────────────────────────────────────────────

export type RoomMatchLevel = 'event' | 'eventOpponent' | 'teamB'
export interface RoomContext {
  /** draft_series.event_id */
  eventId?: string | null
  /** scrims.opponent_key, or opponentKeyOf(tournament team name) */
  eventOpponentKey?: string | null
  /** opponentKeyOf(draft_series.team_b_name) */
  teamBKey?: string | null
}
export interface RoomMatch { level: RoomMatchLevel; chosen: DraftPrep; candidates: DraftPrep[] }

/** Most recently changed first, then the smallest position (spec 6.8, « Plusieurs préparations au même niveau »). */
export const byRecency = (a: DraftPrep, b: DraftPrep): number =>
  (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.position - b.position

/**
 * The preparation of a room. Only `active` ones are candidates. Level 1: the event, 2: the event's opponent, 3: the name
 * of team B. The first level that has candidates wins, never a merge. `chosenId` is the holder's local choice in the
 * selector (kept for the series in their browser), ignored when it is not a candidate of that level. Null: no preparation.
 */
export function matchPrepForRoom(preps: readonly DraftPrep[], ctx: RoomContext, chosenId?: string | null): RoomMatch | null {
  const active = preps.filter((p) => p.active)
  const levels: [RoomMatchLevel, (p: DraftPrep) => boolean][] = [
    ['event', (p) => !!ctx.eventId && p.eventId === ctx.eventId],
    ['eventOpponent', (p) => !!ctx.eventOpponentKey && p.opponentKey === ctx.eventOpponentKey],
    ['teamB', (p) => !!ctx.teamBKey && p.opponentKey === ctx.teamBKey],
  ]
  for (const [level, test] of levels) {
    const candidates = active.filter(test).sort(byRecency)
    if (candidates.length) return { level, candidates, chosen: candidates.find((p) => p.id === chosenId) ?? candidates[0] }
  }
  return null
}

/** The plan at the start of a game: the first whose side is ours this game, or `any`. Null: no plan for this side. */
export function initialPlan(prep: DraftPrep, gameSide: GameSide): PrepScenario | null {
  return prep.scenarios.find((s) => s.side === gameSide || s.side === 'any') ?? null
}

/** A validated action of the room, from our point of view. `index` counts from 1 within its team and kind. */
export interface RoomAction { team: PrepTeam; kind: PrepKind; index: number; champion: string | null }

/**
 * The automatic switch: when the action named by `switch.at` is validated, the plan becomes the case of that champion,
 * else `otherwise` (unchanged when there is none). Any other action keeps `currentId`, including a manual choice.
 */
export function planAfterAction(prep: DraftPrep, currentId: string | null, action: RoomAction): string | null {
  const sw = prep.switch
  if (!sw || action.team !== sw.at.team || action.kind !== sw.at.kind || action.index !== sw.at.index) return currentId
  const hit = action.champion ? sw.cases.find((c) => c.champion === action.champion) : undefined
  const next = hit?.scenario_id ?? sw.otherwise ?? null
  return next && prep.scenarios.some((s) => s.id === next) ? next : currentId
}

/**
 * What the plan plans for us, in order, still available (not banned, not picked, not burnt by fearless).
 * Simulation: our steps from `fromStep` on. Free draft: our picks or our bans by phase.
 */
export function plannedForUs(s: PrepScenario, kind: PrepKind, unavailable: ReadonlySet<string>, fromStep = 0): string[] {
  if (s.mode === 'simulation') {
    return (s.actions ?? []).filter((a) => a.team === 'us' && a.kind === kind && a.step >= fromStep && a.champion && !unavailable.has(a.champion)).map((a) => a.champion!)
  }
  const l = lanesOf(s)
  return (kind === 'pick' ? l.our_picks : l.our_bans).filter((c): c is string => !!c && !unavailable.has(c))
}

/** The plan is dropped for the game when none of our planned picks is still available. */
export function planDropped(s: PrepScenario, unavailable: ReadonlySet<string>): boolean {
  return plannedForUs(s, 'pick', unavailable).length === 0
}

/** Their picks the plan expects (added to the free threats during the ban phases, spec 6.8). */
export function expectedTheirPicks(s: PrepScenario): string[] {
  return lanesOf(s).their_picks.filter((c): c is string => !!c)
}

/**
 * « Ouvrir dans Préparation » (Journal): a draft of the log as a free plan. Keys that are not Data Dragon ids and repeats
 * are dropped, so the plan always passes the validators.
 */
export function freePlanFromDraft(d: {
  side: GameSide
  ourPicks: { champion: string; role?: string | null }[]
  theirPicks: { champion: string }[]
  ourBans: string[] | null
  theirBans: string[] | null
}, name: string): PrepScenario {
  const seen = new Set<string>()
  const ok = (c: string | null | undefined): c is string => !!c && CHAMPION_KEY.test(c) && !seen.has(c) && !!seen.add(c)
  const lanes = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
  return {
    id: 'A', name, side: d.side, mode: 'free',
    our_picks: d.ourPicks.slice(0, 5).filter((p) => ok(p.champion)).map((p) => (p.role && lanes.includes(p.role) ? { champion: p.champion, lane: p.role as PrepLane } : { champion: p.champion })),
    their_picks: d.theirPicks.slice(0, 5).filter((p) => ok(p.champion)).map((p) => ({ champion: p.champion })),
    our_bans: (d.ourBans ?? []).slice(0, 5).filter(ok),
    their_bans: (d.theirBans ?? []).slice(0, 5).filter(ok),
  }
}
