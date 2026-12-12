import type { TrialEvaluation, TrialRole } from './trials'

/**
 * Per-lane evaluation grid of the tryouts (DECISIONS 29/11, docs/contracts/tryouts.md § Grille d'évaluation par lane):
 * four fixed families, fourteen criteria per lane, each noted 1 to 5 (12/12: « Communication » added for every role). The stored `criterion` is the stable key
 * (`technical.mechanics`); a free criterion (typed text, not a key) stays possible. LoL jargon stays in English in
 * both languages, so the labels live here and not in the locale files.
 */
export const FAMILIES = ['technical', 'tactical', 'mental', 'communication'] as const
export type Family = (typeof FAMILIES)[number]

/** The fourteen slots, shared by every lane; the label depends on the lane (communication: the same for every lane). */
export const GRID_SLOTS = [
  'technical.mechanics', 'technical.abilities', 'technical.teamfights',
  'tactical.angles', 'tactical.lane', 'tactical.tempo', 'tactical.vision',
  'mental.focus', 'mental.low', 'mental.high',
  'communication.theory', 'communication.ingame', 'communication.flow', 'communication.shotcalling',
] as const
export type GridKey = (typeof GRID_SLOTS)[number]

const MENTAL = ['Low resource gameplay', 'High resource gameplay'] as const

/** 12/12 (user decision): the same four communication criteria for every role. */
const COMMUNICATION = [
  'Connaissance théorique',
  'Communication des connaissances in game',
  "Flux d'informations (infos utiles / clarté / débit)",
  "Prise vocale d'initiative / shotcalling",
] as const

const LABELS: Record<TrialRole, readonly [string, string, string, string, string, string, string, string]> = {
  TOP: ['Mechanics (spacing, reaction time)', 'Ability usage & skillshot accuracy', 'Teamfight phases', 'Engage angles / threat analysis', 'Lane matchups / jungle pathing', 'Map position / lane assignments / tempo', 'Fog usage + vision', 'Concentration'],
  JUNGLE: ['Mechanics (clear speed, kiting camps)', 'Smite & objective control', 'Teamfight phases', 'Gank angles / lane priority read', 'Jungle pathing / jungle tracking', 'Objective setup / tempo', 'Fog usage + vision / counter-jungle', 'Concentration'],
  MID: ['Mechanics (spacing, trades)', 'Ability usage & skillshot accuracy', 'Teamfight phases', 'Lane matchups / prio', 'Roams / side-lane timing', 'Map position / tempo', 'Fog usage + vision', 'Concentration'],
  ADC: ['Mechanics (kiting, spacing, last hit)', 'Ability usage & positioning in fights', 'Teamfight phases', 'Lane matchups / 2v2 with support', 'Wave management / side-lane farming', 'Map position / tempo', 'Fog usage + vision (safe farming)', 'Concentration'],
  SUPPORT: ['Mechanics (spacing, reaction time, peel)', 'Ability usage & engage/skillshot accuracy', 'Teamfight phases', 'Engage angles / threat analysis', '2v2 lane / roam timing', 'Map position / tempo', 'Vision control (wards, sweep, denial)', 'Concentration'],
}

export interface GridCriterion { key: GridKey; family: Family; label: string }

/** The grid of a lane (the top's grid without a target role). */
export function gridFor(role: TrialRole | null | undefined): GridCriterion[] {
  const l = LABELS[role ?? 'TOP']
  const labels = [l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], MENTAL[0], MENTAL[1], ...COMMUNICATION]
  return GRID_SLOTS.map((key, i) => ({ key, family: key.split('.')[0] as Family, label: labels[i] }))
}

export const isGridKey = (c: string): c is GridKey => (GRID_SLOTS as readonly string[]).includes(c)

/** What to show for a stored criterion: the lane's label for a grid key, the typed text otherwise. */
export function criterionLabel(criterion: string, role: TrialRole | null | undefined): string {
  return isGridKey(criterion) ? gridFor(role).find((g) => g.key === criterion)!.label : criterion
}

/** The latest evaluation of each staff member, per criterion (a re-rating replaces that member's earlier one). */
export function latestByAuthor(evals: readonly TrialEvaluation[]): Map<string, Map<string, TrialEvaluation>> {
  const out = new Map<string, Map<string, TrialEvaluation>>()
  for (const e of [...evals].sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
    const m = out.get(e.criterion) ?? new Map<string, TrialEvaluation>()
    m.set(e.createdBy ?? '', e)
    out.set(e.criterion, m)
  }
  return out
}

/** The latest evaluation per criterion, whoever wrote it (free criteria). */
export function latestByCriterion(evals: readonly TrialEvaluation[]): Map<string, TrialEvaluation> {
  const out = new Map<string, TrialEvaluation>()
  for (const e of [...evals].sort((x, y) => x.createdAt.localeCompare(y.createdAt))) out.set(e.criterion, e)
  return out
}

/** One staff member's own latest scores: the grid starts from them (decision 29/11). */
export function mineByCriterion(evals: readonly TrialEvaluation[], userId: string | null): Map<string, TrialEvaluation> {
  const out = new Map<string, TrialEvaluation>()
  for (const [c, m] of latestByAuthor(evals)) { const e = m.get(userId ?? ''); if (e) out.set(c, e) }
  return out
}

/** What the other members rated on one criterion, for the tooltip. */
export function othersOn(evals: readonly TrialEvaluation[], criterion: string, userId: string | null): TrialEvaluation[] {
  return [...(latestByAuthor(evals).get(criterion)?.entries() ?? [])].filter(([a]) => a !== (userId ?? '')).map(([, e]) => e)
}

const avg = (xs: number[]): number | null => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)

export interface GridSummary {
  byFamily: Record<Family, number | null>
  overall: number | null
  /** The lowest rated grid criterion, for « Plus faible ». */
  weakest: { key: GridKey; score: number } | null
  /** Free criteria (outside the grid) with their latest score. */
  free: TrialEvaluation[]
  rated: number
}

/** Family averages and the general average over the grid criteria; an unrated criterion is not counted. */
export function summarize(evals: readonly TrialEvaluation[]): GridSummary {
  const per: Record<Family, number[]> = { technical: [], tactical: [], mental: [], communication: [] }
  const all: number[] = []
  let weakest: GridSummary['weakest'] = null
  const free: TrialEvaluation[] = []
  for (const [c, authors] of latestByAuthor(evals)) {
    const list = [...authors.values()]
    if (!isGridKey(c)) { free.push(list[list.length - 1]); continue }
    // The whole staff counts: each member's latest score, averaged per criterion.
    const mean = list.reduce((n, e) => n + e.score, 0) / list.length
    per[c.split('.')[0] as Family].push(mean)
    all.push(mean)
    if (!weakest || mean < weakest.score) weakest = { key: c, score: Math.round(mean * 10) / 10 }
  }
  return { byFamily: { technical: avg(per.technical), tactical: avg(per.tactical), mental: avg(per.mental), communication: avg(per.communication) }, overall: avg(all), weakest, free, rated: all.length }
}
