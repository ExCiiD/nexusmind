/**
 * Drafter lot 10 (spec 6.7): the order of a logged draft, for the Journal viewer and the exports. Pure, shared by the
 * desktop and the web.
 *
 * The 20 steps are the ones of the game (the pro order, as in the room): bans 1 to 3, picks 1 to 3 (B R R B B R),
 * bans 4 and 5, picks 4 and 5 (R B B R). « Order » is rebuilt from what the log has, and its quality says how:
 *   exact       the Drafter's own record (`actions`) is there;
 *   rebuilt     a typed pick order and complete bans: the pro order is replayed with the game's side;
 *   bansPartial a typed pick order but fewer than 5 bans on a side: the bans are laid in the known order, the real place
 *               of a ban is uncertain;
 *   picksUnknown no pick order: the bans are in order, the picks are by role (« ordre des picks inconnu »).
 * The word « actions » never reaches a screen: the UI says « ordre de draft ».
 */
import type { DraftLogEntry } from './analyst'

export type Side = 'blue' | 'red'
export type Team = 'us' | 'them'
export type OrderQuality = 'exact' | 'rebuilt' | 'bansPartial' | 'picksUnknown'

/** The 20 steps of one draft: side, kind, and the phase (1 = bans 1-3 and picks 1-3, 2 = bans 4-5 and picks 4-5). */
export const ORDER: ReadonlyArray<{ side: Side; kind: 'ban' | 'pick'; phase: 1 | 2 }> = [
  { side: 'blue', kind: 'ban', phase: 1 }, { side: 'red', kind: 'ban', phase: 1 }, { side: 'blue', kind: 'ban', phase: 1 },
  { side: 'red', kind: 'ban', phase: 1 }, { side: 'blue', kind: 'ban', phase: 1 }, { side: 'red', kind: 'ban', phase: 1 },
  { side: 'blue', kind: 'pick', phase: 1 }, { side: 'red', kind: 'pick', phase: 1 }, { side: 'red', kind: 'pick', phase: 1 },
  { side: 'blue', kind: 'pick', phase: 1 }, { side: 'blue', kind: 'pick', phase: 1 }, { side: 'red', kind: 'pick', phase: 1 },
  { side: 'red', kind: 'ban', phase: 2 }, { side: 'blue', kind: 'ban', phase: 2 }, { side: 'red', kind: 'ban', phase: 2 },
  { side: 'blue', kind: 'ban', phase: 2 }, { side: 'red', kind: 'pick', phase: 2 }, { side: 'blue', kind: 'pick', phase: 2 },
  { side: 'blue', kind: 'pick', phase: 2 }, { side: 'red', kind: 'pick', phase: 2 },
]

export interface OrderStep {
  /** 1 to 20 */
  n: number
  phase: 1 | 2
  kind: 'ban' | 'pick'
  team: Team
  side: Side
  champion: string | null
  /** the timer ran out (Drafter games only) */
  auto: boolean
}

export interface OrderEvent { afterStep: number; type: 'undo' | 'penalty'; team: Team; champion: string | null }

export interface DraftOrderView {
  quality: OrderQuality
  /** 20 steps; the champion of a pick step is null when the pick order is unknown */
  steps: OrderStep[]
  bans: { us: (string | null)[]; them: (string | null)[] }
  /** each team's picks in pick order (by role when the order is unknown) */
  picks: { us: string[]; them: string[] }
  /** fewer than 5 bans on a side: the place of a ban is uncertain */
  bansUncertain: boolean
  events: OrderEvent[]
}

type Like = Pick<DraftLogEntry, 'side' | 'ourPicks' | 'theirPicks' | 'ourBans' | 'theirBans' | 'pickOrder'> & { actions?: unknown }

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 40

/** The Drafter's record as stored in `draft_log.actions`: `{ actions: [20 steps], events }` (a bare array stays readable). Anything off gives null (never throws). */
export function parseActions(raw: unknown): { steps: { n: number; champion: string | null; auto: boolean; kind: string; team: Team; side: Side }[]; events: OrderEvent[] } | null {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as { actions?: unknown; steps?: unknown; events?: unknown }) : null
  const o = Array.isArray(raw) ? { steps: raw, events: [] as unknown[] } : r ? { steps: r.actions ?? r.steps, events: r.events } : null
  if (!o || !Array.isArray(o.steps) || o.steps.length !== 20) return null
  const steps: NonNullable<ReturnType<typeof parseActions>>['steps'] = []
  for (let i = 0; i < 20; i++) {
    const s = o.steps[i] as Record<string, unknown> | null
    if (!s || typeof s !== 'object') return null
    const spec = ORDER[i]
    // the stored sequence must be the pro order, step for step
    if (s.kind !== spec.kind || (s.side !== 'blue' && s.side !== 'red') || (s.team !== 'us' && s.team !== 'them')) return null
    if (s.champion !== null && s.champion !== undefined && !isStr(s.champion)) return null
    steps.push({ n: i + 1, champion: (s.champion as string | null | undefined) ?? null, auto: s.auto === true, kind: s.kind as string, team: s.team, side: s.side })
  }
  const events: OrderEvent[] = []
  if (Array.isArray(o.events)) {
    for (const e of o.events.slice(0, 30) as Record<string, unknown>[]) {
      if (!e || typeof e !== 'object') continue
      const after = Number(e.after_step ?? e.afterStep)
      if (!Number.isInteger(after) || after < 0 || after > 20 || (e.type !== 'undo' && e.type !== 'penalty') || (e.team !== 'us' && e.team !== 'them')) continue
      events.push({ afterStep: after, type: e.type, team: e.team, champion: isStr(e.champion) ? e.champion : null })
    }
  }
  return { steps, events }
}

/** The teams of the 20 steps for a game where `side` is ours. */
const teamOf = (stepSide: Side, ours: Side): Team => (stepSide === ours ? 'us' : 'them')

export function draftOrder(e: Like): DraftOrderView {
  const ours = e.side
  const parsed = parseActions(e.actions)
  const ourPicks = e.ourPicks.map((p) => p.champion)
  const theirPicks = e.theirPicks.map((p) => p.champion)

  const finish = (steps: OrderStep[], quality: OrderQuality, bansUncertain: boolean, events: OrderEvent[], picks?: { us: string[]; them: string[] }): DraftOrderView => ({
    quality, steps, bansUncertain, events,
    bans: {
      us: steps.filter((s) => s.kind === 'ban' && s.team === 'us').map((s) => s.champion),
      them: steps.filter((s) => s.kind === 'ban' && s.team === 'them').map((s) => s.champion),
    },
    picks: picks ?? {
      us: steps.filter((s) => s.kind === 'pick' && s.team === 'us').map((s) => s.champion).filter((c): c is string => !!c),
      them: steps.filter((s) => s.kind === 'pick' && s.team === 'them').map((s) => s.champion).filter((c): c is string => !!c),
    },
  })

  if (parsed) {
    const steps: OrderStep[] = parsed.steps.map((s, i) => ({ n: i + 1, phase: ORDER[i].phase, kind: ORDER[i].kind, team: teamOf(ORDER[i].side, ours), side: ORDER[i].side, champion: s.champion, auto: s.auto }))
    return finish(steps, 'exact', false, parsed.events)
  }

  // bans: each team's list, in order, laid on that team's ban steps
  const bansOf = (list: string[] | null) => (list ?? []).filter(isStr).slice(0, 5)
  const ourBans = bansOf(e.ourBans)
  const theirBans = bansOf(e.theirBans)
  const bansComplete = ourBans.length === 5 && theirBans.length === 5
  const bansUncertain = (e.ourBans !== null || e.theirBans !== null) && !bansComplete

  const order = e.pickOrder && e.pickOrder.length === 10 ? e.pickOrder : null
  // a stored order that no longer matches the picks is not trusted
  const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')
  const orderOk = !!order && sameSet(order.filter((_, i) => teamOfPickSlot(i, ours) === 'us'), ourPicks) && sameSet(order.filter((_, i) => teamOfPickSlot(i, ours) === 'them'), theirPicks)

  const used = { us: 0, them: 0 }
  let pickIdx = 0
  const steps: OrderStep[] = ORDER.map((spec, i) => {
    const team = teamOf(spec.side, ours)
    let champion: string | null = null
    if (spec.kind === 'ban') champion = (team === 'us' ? ourBans : theirBans)[used[team]++] ?? null
    else if (orderOk) champion = order![pickIdx++]
    return { n: i + 1, phase: spec.phase, kind: spec.kind, team, side: spec.side, champion, auto: false }
  })
  if (orderOk) return finish(steps, bansComplete ? 'rebuilt' : 'bansPartial', bansUncertain, [])
  return finish(steps, 'picksUnknown', bansUncertain, [], { us: ourPicks, them: theirPicks })
}

/** The team of the i-th pick (0-9) along B R R B B R R B B R. */
function teamOfPickSlot(i: number, ours: Side): Team {
  const side: Side = ['blue', 'red', 'red', 'blue', 'blue', 'red', 'red', 'blue', 'blue', 'red'][i] as Side
  return teamOf(side, ours)
}

/** The 5 lanes of the final lineup of a team, from the picks' roles (null when a role is missing). */
export const LANE_ORDER = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
