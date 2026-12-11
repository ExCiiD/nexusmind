// Pure core of the in-room help bubbles (Drafter lot 8, spec 6.3, 6.5 and 6.8). No React, no network, no clock.
//
// Everything here is computed in the browser of the current holder from (a) the public state of the draft and (b) the
// preparation, the answers library and the compositions read under the holder's own account. Nothing is sent to the
// server: no function of this file talks to the protocol (spec 4.1). The data models are the ones of the spec (6.2 for
// `draft_answers`, 6.4 for `draft_compositions`, 6.8 for `draft_preps`); the readers of lots 7 and 11 give the rows.
import { LANES, SEQUENCE } from '../../../cloudflare/draft-room/src/sequence'
import type { Side } from '../../../cloudflare/draft-room/src/sequence'

export type Lane = (typeof LANES)[number]

// ---------------------------------------------------------------- models (spec 6.2, 6.4, 6.8)

export type AnswerKind = 'counter' | 'ban' | 'neutralize'
export interface AnswerSynergy { champion: string; note?: string | null }
export interface AnswerItem { champion: string; kind: AnswerKind; note?: string | null; synergies: AnswerSynergy[] }
/** A row of `draft_answers`: one threatening champion and its answers (the library of the group). */
export interface AnswerEntry { champion: string; answers: AnswerItem[] }

export interface CompPick { champion: string; kind: 'flex' | 'situational'; links: string[] }
export interface CompLane extends CompPick { lane: Lane; irreplaceable: boolean; alternatives: CompPick[] }
export interface Composition {
  id: string
  name: string
  /** null for a general composition */
  opponentKey: string | null
  active: boolean
  position: number
  champions: CompLane[]
  priorityBans: { champion: string; note?: string | null }[]
  threats: { champion: string; note?: string | null }[]
}

export interface PrepThreat { champion: string; role?: string | null; priority?: number; note?: string | null }
export interface PlanAction { step: number; kind: 'ban' | 'pick'; team: 'us' | 'them'; champion: string | null }
export interface PickSlot { champion: string; lane?: string | null }
export interface Scenario {
  id: string
  name: string
  note?: string | null
  side: Side | 'any'
  mode: 'simulation' | 'free'
  /** simulation: the 20 steps, a step may stay empty */
  actions?: PlanAction[]
  /** free draft: 5 slots at most each, a slot may be empty */
  our_picks?: (PickSlot | null)[]
  their_picks?: (PickSlot | null)[]
  our_bans?: (string | null)[]
  their_bans?: (string | null)[]
}
export interface PrepSwitch {
  at: { team: 'them'; kind: 'pick'; index: number }
  cases: { champion: string; scenario_id: string }[]
  otherwise?: string | null
}
export interface Prep {
  id: string
  name: string
  position: number
  opponentKey: string | null
  eventId: string | null
  active: boolean
  /** ISO date or epoch ms: the most recently modified wins a tie */
  updatedAt: string | number
  threats: PrepThreat[]
  scenarios: Scenario[]
  switch: PrepSwitch | null
}

// ---------------------------------------------------------------- the public state of the draft, as the help sees it

export interface DraftView {
  game: number
  /** our side in this game */
  ourSide: Side
  /** global step 0-19 of the action in progress */
  step: number
  /** our validated picks / bans (pick order), the hover is never part of it */
  ourPicks: string[]
  theirPicks: string[]
  ourBans: string[]
  theirBans: string[]
  /** unplayable for us / for them (fearless) */
  burnedUs: ReadonlySet<string>
  burnedThem: ReadonlySet<string>
}

const stepSide = (i: number): Side => SEQUENCE[i].side
export const stepType = (i: number): 'ban' | 'pick' => SEQUENCE[i].type

/** Ban phase 1 is steps 0-5, ban phase 2 is steps 12-15 (the order 13 to 16 of the spec). */
export function banPhaseOf(step: number): 1 | 2 | null {
  if (SEQUENCE[step]?.type !== 'ban') return null
  return SEQUENCE[step].order <= 12 ? 1 : 2
}

const isBanned = (v: DraftView, c: string) => v.ourBans.includes(c) || v.theirBans.includes(c)
const isTakenByThem = (v: DraftView, c: string) => v.theirPicks.includes(c)
const isTakenByUs = (v: DraftView, c: string) => v.ourPicks.includes(c)
/** Available for us: neither banned, nor taken by the opponent, nor burned for us (it may be taken by us already). */
export const availableForUs = (v: DraftView, c: string): boolean => !isBanned(v, c) && !isTakenByThem(v, c) && !v.burnedUs.has(c)
/** Still to be taken by us: available and not ours yet. */
export const freeForUs = (v: DraftView, c: string): boolean => availableForUs(v, c) && !isTakenByUs(v, c)
/** A threat: not banned, not taken (by anybody), not burned for the opponent. */
export const freeThreat = (v: DraftView, c: string): boolean => !isBanned(v, c) && !isTakenByThem(v, c) && !isTakenByUs(v, c) && !v.burnedThem.has(c)

// ---------------------------------------------------------------- matching a preparation to the room (spec 6.8)

export interface RoomLink {
  /** `draft_series.event_id` */
  eventId: string | null
  /** key of the opponent of the event (scrim `opponent_key`, or the tournament team) */
  eventOpponentKey: string | null
  /** `opponentKeyOf(team B name)` */
  teamBKey: string | null
}

const stamp = (p: Prep): number => (typeof p.updatedAt === 'number' ? p.updatedAt : Date.parse(p.updatedAt) || 0)

/**
 * Candidates at the best level that has any (event, then the opponent of the event, then the name of team B); only
 * `active` preparations. Ties: the most recently modified first, then the smallest `position`. No preparation: [].
 */
export function matchPreps(preps: readonly Prep[], link: RoomLink): Prep[] {
  const act = preps.filter((p) => p.active)
  const levels: Prep[][] = [
    link.eventId ? act.filter((p) => p.eventId === link.eventId) : [],
    link.eventOpponentKey ? act.filter((p) => p.opponentKey === link.eventOpponentKey) : [],
    link.teamBKey ? act.filter((p) => p.opponentKey === link.teamBKey) : [],
  ]
  const best = levels.find((l) => l.length > 0) ?? []
  return [...best].sort((a, b) => stamp(b) - stamp(a) || a.position - b.position)
}

/** The retained preparation: the local choice when it is among the candidates, else the first one. */
export function retainedPrep(cands: readonly Prep[], choiceId: string | null): Prep | null {
  return cands.find((p) => p.id === choiceId) ?? cands[0] ?? null
}

// ---------------------------------------------------------------- plans (spec 6.8)

/** What the plan says, normalised on the real draft: team, kind, rank within that team+kind, champion. */
export interface PlannedAction { team: 'us' | 'them'; kind: 'ban' | 'pick'; rank: number; champion: string; realStep: number; /** free draft: the lane the coach gave the pick */ lane?: string }

/**
 * A simulation plan is written for its side (`any`: blue is the reference). The actions are matched to the real draft by
 * (team, kind, rank): « our 2nd pick », whatever the side we really play, so a plan written for blue serves the red side.
 */
export function plannedActions(sc: Scenario, ourSide: Side): PlannedAction[] {
  const out: PlannedAction[] = []
  if (sc.mode === 'simulation') {
    const ref: Side = sc.side === 'red' ? 'red' : 'blue'
    for (const a of sc.actions ?? []) {
      const st = SEQUENCE[a.step]
      if (!a.champion || !st) continue
      // the plan's `team` is authoritative; the rank is the one of the step in the reference draft
      const team = a.team
      const refTeamSide: Side = team === 'us' ? ref : ref === 'blue' ? 'red' : 'blue'
      if (st.side !== refTeamSide) continue // inconsistent action: ignored, the validator of lot 11 refuses it
      const realSide: Side = team === 'us' ? ourSide : ourSide === 'blue' ? 'red' : 'blue'
      const realStep = SEQUENCE.findIndex((x) => x.side === realSide && x.type === st.type && x.index === st.index)
      out.push({ team, kind: st.type, rank: st.index + 1, champion: a.champion, realStep })
    }
  } else {
    // a slot may be empty: its index is its rank, so an empty slot leaves a hole
    const add = (list: readonly ({ champion: string; lane?: string | null } | string | null)[] | undefined, team: 'us' | 'them', kind: 'ban' | 'pick') => {
      ;(list ?? []).slice(0, 5).forEach((raw, i) => {
        const x = typeof raw === 'string' ? { champion: raw } : raw
        if (!x?.champion) return
        const realSide: Side = team === 'us' ? ourSide : ourSide === 'blue' ? 'red' : 'blue'
        const realStep = SEQUENCE.findIndex((st) => st.side === realSide && st.type === kind && st.index === i)
        out.push({ team, kind, rank: i + 1, champion: x.champion, realStep, ...('lane' in x && x.lane ? { lane: x.lane } : {}) })
      })
    }
    add(sc.our_picks, 'us', 'pick')
    add(sc.our_bans, 'us', 'ban')
    add(sc.their_picks, 'them', 'pick')
    add(sc.their_bans, 'them', 'ban')
  }
  return out.sort((a, b) => a.realStep - b.realStep)
}

export interface ManualPlan { game: number; scenarioId: string; /** was the automatic switch already done when the choice was made */ switched: boolean }

/** The scenario the automatic switch designates, null when it has not fired yet (or points nowhere). */
export function switchTarget(prep: Prep, v: DraftView): { fired: boolean; scenarioId: string | null } {
  const sw = prep.switch
  if (!sw) return { fired: false, scenarioId: null }
  const champ = v.theirPicks[sw.at.index - 1]
  if (!champ) return { fired: false, scenarioId: null }
  const hit = sw.cases.find((c) => c.champion === champ)
  const id = hit ? hit.scenario_id : sw.otherwise
  return { fired: true, scenarioId: id && prep.scenarios.some((s) => s.id === id) ? id : null }
}

/**
 * The active plan: at the start the first plan of our side (or `any`); the automatic switch replaces it when the
 * designated action is validated; a manual choice holds until the next automatic switch or the next game.
 */
export function activePlan(prep: Prep, v: DraftView, manual: ManualPlan | null): Scenario | null {
  const base = prep.scenarios.find((s) => s.side === v.ourSide || s.side === 'any') ?? null
  const sw = switchTarget(prep, v)
  if (manual && manual.game === v.game && manual.switched === sw.fired) {
    const m = prep.scenarios.find((s) => s.id === manual.scenarioId)
    if (m) return m
  }
  if (sw.fired && sw.scenarioId) return prep.scenarios.find((s) => s.id === sw.scenarioId) ?? base
  return base
}

/** Our planned picks still available to us: none left = the plan is set aside for the game. */
export function planAlive(sc: Scenario, v: DraftView): boolean {
  return plannedActions(sc, v.ourSide).some((a) => a.team === 'us' && a.kind === 'pick' && freeForUs(v, a.champion))
}

/** The enemy picks the plan expects, still free (they feed « Menaces libres » in the ban phases). */
export function expectedEnemyPicks(sc: Scenario, v: DraftView): string[] {
  const seen = new Set<string>()
  return plannedActions(sc, v.ourSide)
    .filter((a) => a.team === 'them' && a.kind === 'pick')
    .map((a) => a.champion)
    .filter((c) => (seen.has(c) ? false : (seen.add(c), true)))
}

export interface PlanItem { champion: string; kind: 'ban' | 'pick'; /** simulation: B1…B5 / R1…R5 for a pick, 1…5 for a ban; free draft: no order, so no label */ label: string; current: boolean; lane?: string }

/** The action planned for the step in progress (if available), then the next one; an unavailable one is skipped. */
export function planItems(sc: Scenario, v: DraftView): PlanItem[] {
  const letter = v.ourSide === 'blue' ? 'B' : 'R'
  // simulation: from the step in progress on; free draft: no order, every planned action of ours counts
  const mine = plannedActions(sc, v.ourSide).filter((a) => a.team === 'us' && (sc.mode === 'free' || a.realStep >= v.step))
  const ok = mine.filter((a) => (a.kind === 'pick' ? freeForUs(v, a.champion) : !isBanned(v, a.champion) && !isTakenByThem(v, a.champion) && !isTakenByUs(v, a.champion) && !v.burnedThem.has(a.champion)))
  // « draft libre »: no order, the actions of the phase come first
  const inPhase = sc.mode === 'free' ? ok.filter((a) => a.kind === stepType(v.step)) : ok
  return inPhase.slice(0, sc.mode === 'free' ? 5 : 2).map((a) => ({ champion: a.champion, kind: a.kind, label: sc.mode === 'free' ? '' : a.kind === 'pick' ? `${letter}${a.rank}` : `${a.rank}`, current: sc.mode !== 'free' && a.realStep === v.step, ...(a.lane ? { lane: a.lane } : {}) }))
}

// ---------------------------------------------------------------- compositions (spec 6.4 and 6.5)

interface Member extends CompPick { lane: Lane; irreplaceable: boolean; alternative: boolean }

function membersOf(c: Composition): Member[] {
  const out: Member[] = []
  for (const l of c.champions) {
    out.push({ champion: l.champion, kind: l.kind, links: l.links, lane: l.lane, irreplaceable: l.irreplaceable, alternative: false })
    for (const a of l.alternatives) out.push({ champion: a.champion, kind: a.kind, links: a.links, lane: l.lane, irreplaceable: false, alternative: true })
  }
  return out
}

/** The compatibility of two picks of the same composition (spec 6.5 « Paire de champions »). */
export function incompatible(a: Member, b: Member, all: readonly Member[]): boolean {
  if (a.lane === b.lane) return false
  if (a.kind === 'flex' || b.kind === 'flex') return false
  const linked = (x: Member): Set<Lane> => {
    const s = new Set<Lane>()
    for (const m of all) if (x.links.includes(m.champion) || m.links.includes(x.champion)) s.add(m.lane)
    return s
  }
  const related = linked(a).has(b.lane) || linked(b).has(a.lane)
  const checked = a.links.includes(b.champion) || b.links.includes(a.champion)
  return related && !checked
}

export type Mention = { kind: 'with'; partner: string } | { kind: 'if'; partners: string[] } | null
export interface CompOption { champion: string; mention: Mention }
export interface CompLaneView { lane: Lane; picked: string | null; options: CompOption[]; onlyAlternative: boolean }
export type CompState = 'viable' | 'possible' | 'impossible'

export interface CompEval {
  comp: Composition
  state: CompState
  /** our picks that belong to the composition */
  have: number
  lanes: CompLaneView[]
  /** lanes that rest only on an alternative (a ranking criterion) */
  fragile: number
  /** champions of the composition we can still take that are compatible */
  open: string[]
}

export function evalComposition(comp: Composition, v: DraftView): CompEval {
  const all = membersOf(comp)
  const byChamp = new Map(all.map((m) => [m.champion, m]))
  const P = v.ourPicks.map((c) => byChamp.get(c)).filter((m): m is Member => !!m)
  const compat = (m: Member, others: readonly Member[]) => others.every((p) => p.champion === m.champion || !incompatible(m, p, all))
  const picksCompat = P.every((p, i) => P.every((q, j) => i === j || !incompatible(p, q, all)))
  const laneTaken = (lane: Lane) => P.some((p) => p.lane === lane)

  const status = (m: Member): Mention | 'ok' | 'no' => {
    if (!compat(m, P)) return 'no'
    if (m.kind === 'flex') return 'ok'
    const confirmed = P.find((p) => m.links.includes(p.champion) || p.links.includes(m.champion))
    if (confirmed) return { kind: 'with', partner: confirmed.champion }
    const linkedLanes = new Set<Lane>()
    for (const x of all) if (m.links.includes(x.champion) || x.links.includes(m.champion)) linkedLanes.add(x.lane)
    if (P.some((p) => p.kind === 'flex' && linkedLanes.has(p.lane))) return 'ok'
    const partners = all.filter(
      (q) => q.lane !== m.lane && !P.includes(q) && freeForUs(v, q.champion) && !laneTaken(q.lane) && compat(q, P) &&
        (m.links.includes(q.champion) || q.links.includes(m.champion) || (q.kind === 'flex' && linkedLanes.has(q.lane))),
    )
    if (partners.length === 0) return 'no'
    return { kind: 'if', partners: partners.filter((q) => m.links.includes(q.champion) || q.links.includes(m.champion)).map((q) => q.champion) }
  }

  const lanes: CompLaneView[] = comp.champions.map((l) => {
    const placed = P.find((p) => p.lane === l.lane)
    if (placed) return { lane: l.lane, picked: placed.champion, options: [], onlyAlternative: false }
    const opts: { m: Member; mention: Mention; rank: number }[] = []
    for (const m of all.filter((x) => x.lane === l.lane)) {
      if (!freeForUs(v, m.champion)) continue
      const s = status(m)
      if (s === 'no') continue
      const mention: Mention = s === 'ok' ? null : s
      // order: « avec X », then the flex, then the waiting ones (« si X »); the composition order inside a group
      const rank = mention?.kind === 'with' ? 0 : m.kind === 'flex' || s === 'ok' ? 1 : 2
      opts.push({ m, mention, rank })
    }
    opts.sort((x, y) => x.rank - y.rank)
    return {
      lane: l.lane,
      picked: null,
      options: opts.map((o) => ({ champion: o.m.champion, mention: o.mention })),
      onlyAlternative: opts.length > 0 && opts.every((o) => o.m.alternative),
    }
  })

  const irr = comp.champions.filter((l) => l.irreplaceable)
  const viable = irr.every((l) => isTakenByUs(v, l.champion) || freeForUs(v, l.champion))
  const irrPicked = irr.every((l) => isTakenByUs(v, l.champion))
  const everyLaneOk = lanes.every((l) => l.picked !== null || l.options.length > 0)
  // impossible: an irreplaceable lost, two of our picks incompatible, or a lane with neither a pick nor a compatible champion
  const state: CompState = !viable || !picksCompat || !everyLaneOk ? 'impossible' : irrPicked ? 'possible' : 'viable'
  return {
    comp,
    state,
    have: P.length,
    lanes,
    fragile: lanes.filter((l) => l.onlyAlternative).length,
    open: [...new Set(lanes.flatMap((l) => l.options.map((o) => o.champion)))],
  }
}

/** Active compositions, general or linked to the opponent (decision C2), in the coach's order. */
export function candidateComps(comps: readonly Composition[], opponentKeys: readonly string[]): Composition[] {
  return comps
    .filter((c) => c.active && (c.opponentKey === null || opponentKeys.includes(c.opponentKey)))
    .sort((a, b) => a.position - b.position)
}

/** Ranking (spec 6.5, case 1): most champions already picked, then fewest lanes resting on an alternative, then the coach's order. */
export function rankPossible(evals: readonly CompEval[]): CompEval[] {
  return [...evals].sort((a, b) => b.have - a.have || a.fragile - b.fragile || a.comp.position - b.comp.position)
}

// ---------------------------------------------------------------- the bubbles

export type BubbleTone = 'comp' | 'plan' | 'threat' | 'answer' | 'synergy'
export interface ReplyItem { champion: string; kind: AnswerKind; /** picked by us: stays, marked « prise » */ taken: boolean }

export type Bubble =
  | { id: 'bans'; tone: 'comp'; champions: string[]; numbered: string[] }
  | { id: 'threats'; tone: 'threat'; champions: string[] }
  | { id: `replies:${string}`; tone: 'answer'; subject: string; items: ReplyItem[]; champions: string[] }
  | { id: `syn:${string}`; tone: 'synergy'; subject: string; champions: string[] }
  | { id: `plan:${string}`; tone: 'plan'; name: string; scenarioId: string; items: PlanItem[]; champions: string[] }
  | { id: 'comps'; tone: 'comp'; comps: CompBubbleComp[]; shown: number; champions: string[] }

export interface CompBubbleComp { id: string; name: string; lanes: CompLaneView[] }

export interface HelpInput {
  view: DraftView
  prep: Prep | null
  answers: ReadonlyMap<string, AnswerEntry> | readonly AnswerEntry[]
  comps: readonly Composition[]
  opponentKeys: readonly string[]
  manualPlan: ManualPlan | null
  /** the bubbles the holder dismissed for the game (`×`) */
  dismissed: ReadonlySet<string>
  /** the « +N aides » click: how far the candidates have been rotated */
  rotation: number
  /** « Masquer l'aide » */
  hidden?: boolean
}

export interface HelpResult {
  /** at most 2 */
  shown: Bubble[]
  /** the candidates waiting: « +N aides » */
  pending: number
  /** the champion → tone of the thin border in the grid (one border per champion: the first shown bubble wins) */
  highlights: Map<string, BubbleTone>
  /** the active plan, for the selector of the holder's view */
  plan: Scenario | null
}

export const MAX_BUBBLES = 2

const asMap = (a: HelpInput['answers']): ReadonlyMap<string, AnswerEntry> => (a instanceof Map ? a : new Map((a as readonly AnswerEntry[]).map((e) => [e.champion, e])))

/** Every source of threats: the retained preparation, the active compositions, and the enemy picks the active plan expects. */
function threatSources(inp: HelpInput, plan: Scenario | null, comps: readonly Composition[], possibleComps: readonly Composition[]): { all: Set<string>; ban: string[] } {
  const prep = inp.prep
  const fromPrep = prep ? [...prep.threats].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)).map((t) => t.champion) : []
  const fromComps = comps.flatMap((c) => c.threats.map((t) => t.champion))
  const fromPlan = plan ? expectedEnemyPicks(plan, inp.view) : []
  const all = new Set([...fromPrep, ...fromComps, ...fromPlan])
  const banList = [...fromPrep, ...(banPhaseOf(inp.view.step) === 2 ? possibleComps.flatMap((c) => c.threats.map((t) => t.champion)) : []), ...fromPlan]
  return { all, ban: [...new Set(banList)] }
}

export function computeHelp(inp: HelpInput): HelpResult {
  const v = inp.view
  const none: HelpResult = { shown: [], pending: 0, highlights: new Map(), plan: null }
  if (inp.hidden) return none
  const answers = asMap(inp.answers)
  const plan = inp.prep ? activePlan(inp.prep, v, inp.manualPlan) : null
  const comps = candidateComps(inp.comps, inp.opponentKeys)
  const evals = comps.map((c) => evalComposition(c, v))
  const viableComps = evals.filter((e) => e.state === 'viable' || e.state === 'possible')
  const possibleComps = evals.filter((e) => e.state === 'possible')
  const src = threatSources(inp, plan, comps, possibleComps.map((e) => e.comp))
  const type = stepType(v.step)
  const cands: Bubble[] = []

  // ---- pick phase: compo possible, plan, replies to the last validated threat, synergies
  const planBubble = (): Bubble | null => {
    if (!plan || !planAlive(plan, v)) return null
    const items = planItems(plan, v)
    return items.length > 0 ? { id: `plan:${plan.id}`, tone: 'plan', name: plan.name, scenarioId: plan.id, items, champions: items.map((i) => i.champion) } : null
  }
  if (type === 'pick') {
    if (v.ourPicks.length < 5) {
      const poss = rankPossible(possibleComps)
      if (poss.length > 0) {
        const top = poss.slice(0, 2)
        const rest = poss.slice(2)
        const list = [...top, ...rest].map((e) => ({ id: e.comp.id, name: e.comp.name, lanes: e.lanes }))
        cands.push({ id: 'comps', tone: 'comp', comps: list, shown: top.length, champions: [...new Set(poss.flatMap((e) => e.open))] })
      }
    }
    const pb = planBubble()
    if (pb) cands.push(pb)
    // replies to the LAST validated enemy pick that is a known threat and has something to show
    for (let i = v.theirPicks.length - 1; i >= 0; i--) {
      const threat = v.theirPicks[i]
      if (!src.all.has(threat)) continue
      const entry = answers.get(threat)
      if (!entry) continue
      const items: ReplyItem[] = entry.answers
        .filter((a) => a.champion !== threat)
        .filter((a) => isTakenByUs(v, a.champion) || freeForUs(v, a.champion))
        .map((a) => ({ champion: a.champion, kind: a.kind, taken: isTakenByUs(v, a.champion) }))
      if (items.length === 0) continue
      cands.push({ id: `replies:${threat}`, tone: 'answer', subject: threat, items, champions: items.filter((x) => !x.taken).map((x) => x.champion) })
      break
    }
    // synergies of the LAST answer we picked, for a threat the enemy picked
    let doneSyn = false
    for (let i = v.ourPicks.length - 1; i >= 0 && !doneSyn; i--) {
      const mine = v.ourPicks[i]
      for (let j = v.theirPicks.length - 1; j >= 0 && !doneSyn; j--) {
        const threat = v.theirPicks[j]
        if (!src.all.has(threat)) continue
        const ans = answers.get(threat)?.answers.find((a) => a.champion === mine)
        if (!ans) continue
        const champs = ans.synergies.map((s) => s.champion).filter((c) => freeForUs(v, c))
        if (champs.length === 0) continue
        cands.push({ id: `syn:${mine}`, tone: 'synergy', subject: mine, champions: [...new Set(champs)] })
        doneSyn = true
      }
    }
  } else {
    // ---- ban phase: priority bans of the compositions, plan, free threats
    const phase = banPhaseOf(v.step)
    const base = phase === 2 ? (possibleComps.length > 0 ? possibleComps : viableComps.filter((e) => e.state === 'viable')) : viableComps
    const wanted = base.flatMap((e) => e.comp.priorityBans.map((b) => b.champion))
    const bans = [...new Set(wanted)].filter((c) => freeThreat(v, c) && !isTakenByUs(v, c))
    if (bans.length > 0) cands.push({ id: 'bans', tone: 'comp', champions: bans, numbered: bans })
    const pb = planBubble()
    if (pb) cands.push(pb)
    const free = src.ban.filter((c) => freeThreat(v, c))
    if (free.length > 0) cands.push({ id: 'threats', tone: 'threat', champions: free })
  }

  const live = cands.filter((b) => !inp.dismissed.has(b.id) && (b.id === 'comps' || b.champions.length > 0 || b.tone === 'answer'))
  if (live.length === 0) return { ...none, plan }
  const rot = ((inp.rotation % live.length) + live.length) % live.length
  const ordered = [...live.slice(rot), ...live.slice(0, rot)]
  const shown = ordered.slice(0, MAX_BUBBLES)
  const highlights = new Map<string, BubbleTone>()
  for (const b of shown) for (const c of b.champions) if (!highlights.has(c) && freeForUs(v, c)) highlights.set(c, b.tone)
  return { shown, pending: ordered.length - shown.length, highlights, plan }
}

// ---------------------------------------------------------------- from the snapshot of the room

/** The structural part of a snapshot the help needs (kept structural so the core stays testable without the worker types). */
export interface SnapshotLike {
  phase: string
  game: number
  step: number
  sides: { A: Side; B: Side }
  games: { n: number; sideA: Side; actions: ({ kind: string; champion: string | null } | null)[] }[]
  unplayable: { A: { champion: string }[]; B: { champion: string }[] }
}

/** The view of team A (the holder's team) during the draft; null outside the draft phase. Only validated actions count. */
export function viewOfSnapshot(s: SnapshotLike): DraftView | null {
  if (s.phase !== 'draft') return null
  const g = s.games[s.game - 1]
  if (!g) return null
  const ourSide = s.sides.A
  const v: DraftView = { game: s.game, ourSide, step: s.step, ourPicks: [], theirPicks: [], ourBans: [], theirBans: [], burnedUs: new Set(s.unplayable.A.map((u) => u.champion)), burnedThem: new Set(s.unplayable.B.map((u) => u.champion)) }
  g.actions.forEach((a, i) => {
    if (!a || a.kind === 'penalty' || !a.champion) return
    const mine = stepSide(i) === ourSide
    const st = SEQUENCE[i].type
    ;(st === 'pick' ? (mine ? v.ourPicks : v.theirPicks) : mine ? v.ourBans : v.theirBans).push(a.champion)
  })
  return v
}
