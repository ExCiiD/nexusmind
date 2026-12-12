/**
 * Team-play evaluation (user decision 12/12, design docs/notes/eval-joueurs/, migration
 * 20261220100000_team_eval_grid_player_evals): the group's own grid, shared by Essais and Coaching › Joueurs, and the
 * evaluations of the roster's players. Pure: the grid (default or the group's), the staff average, the history by
 * month, the criteria to work on. The calls are src/lib/teamEvalCore.ts.
 *
 * Team play only: mistake tags, reviews, personal reviews and fundamentals stay the individual bases.
 */
import type { TrialEvaluation, TrialRole } from './trials'
import { FAMILIES, gridFor } from './tryoutsGrid'

export const EVAL_LANES: readonly TrialRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
/** The default families' labels (LoL jargon stays English in both languages). */
const DEFAULT_FAMILY_LABELS: Record<string, string> = { technical: 'Technical', tactical: 'Tactical', mental: 'Mental', communication: 'Communication' }
export const MAX_FAMILIES = 12
export const MAX_CRITERIA = 60
export const MAX_SCORES_PER_ROUND = 80
/** « vs le mois d'avant » is marked from this gap on. */
export const EVAL_TREND_NET = 0.5
/** « À travailler »: the lowest criteria. */
export const WORK_ON_COUNT = 3

export interface TeamGridFamily { key: string; label: string; position: number; archived: boolean }
export interface TeamGridCriterion {
  key: string
  family: string
  /** The label for every lane, unless laneLabels has one. */
  label: string
  laneLabels: Partial<Record<TrialRole, string>> | null
  /** null = every lane. */
  lanes: TrialRole[] | null
  position: number
  archived: boolean
}
export interface TeamGrid {
  /** false: the built-in grid (nothing stored for the group yet). */
  custom: boolean
  families: TeamGridFamily[]
  criteria: TeamGridCriterion[]
}

/** The built-in grid (tryoutsGrid.ts) as a team grid: same keys, the lanes' own labels. */
export function defaultTeamGrid(): TeamGrid {
  const families = FAMILIES.map((key, i) => ({ key, label: DEFAULT_FAMILY_LABELS[key], position: i, archived: false }))
  const top = gridFor('TOP')
  const criteria: TeamGridCriterion[] = top.map((c, i) => {
    const laneLabels: Partial<Record<TrialRole, string>> = {}
    for (const lane of EVAL_LANES) { const l = gridFor(lane)[i].label; if (l !== c.label) laneLabels[lane] = l }
    // The common label is the top's; a lane label only where it differs.
    return { key: c.key, family: c.family, label: c.label, laneLabels: Object.keys(laneLabels).length ? laneLabels : null, lanes: null, position: i, archived: false }
  })
  return { custom: false, families, criteria }
}

const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position

/** One line of a lane's grid. */
export interface LaneCriterion { key: string; family: string; label: string }

/** The active families and criteria for a lane, in order (no lane: the common labels, every criterion). */
export function laneGrid(grid: TeamGrid, lane: TrialRole | null | undefined): { families: TeamGridFamily[]; criteria: LaneCriterion[] } {
  const families = grid.families.filter((f) => !f.archived).sort(byPos)
  const famKeys = new Set(families.map((f) => f.key))
  const criteria = families.flatMap((f) => grid.criteria
    .filter((c) => c.family === f.key && !c.archived && famKeys.has(c.family) && (!lane || !c.lanes || c.lanes.includes(lane)))
    .sort(byPos)
    .map((c) => ({ key: c.key, family: c.family, label: (lane && c.laneLabels?.[lane]) || c.label })))
  return { families: families.filter((f) => criteria.some((c) => c.family === f.key)), criteria }
}

/** The label of any key (archived ones included, for the history); a key unknown to the grid shows itself. */
export function labelOf(grid: TeamGrid, key: string, lane?: TrialRole | null): string {
  const c = grid.criteria.find((x) => x.key === key)
  return c ? (lane && c.laneLabels?.[lane]) || c.label : key
}

// ── Evaluations of the roster's players ─────────────────────────────────────────────────────────────────────────────

export interface EvalScore { criterion: string; score: number; note: string | null }
export interface EvalRound {
  id: string
  groupId: string
  playerId: string
  lane: TrialRole | null
  visible: boolean
  note: string | null
  /** null for the player's own view (signed « le staff », decision 12/12). */
  createdBy: string | null
  createdAt: string
  scores: EvalScore[]
}

export interface NewEvalRound {
  playerId: string
  lane: TrialRole | null
  visible: boolean
  note: string | null
  scores: EvalScore[]
}

/** Rounds as trial-like evaluations (one per score), to share the staff-average rules of the trials. */
export function roundsAsEvaluations(rounds: readonly EvalRound[]): TrialEvaluation[] {
  return rounds.flatMap((r) => r.scores.map((s) => ({
    id: `${r.id}:${s.criterion}`, candidateId: r.id, criterion: s.criterion, score: s.score, note: s.note,
    // The player's view has no author: each round counts as its own voice.
    createdBy: r.createdBy ?? `round:${r.id}`, createdAt: r.createdAt,
  })))
}

const round1 = (x: number) => Math.round(x * 10) / 10
const mean = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

/** Per criterion: each staff member's latest score, averaged (the trials' rule). */
export function currentByCriterion(evals: readonly TrialEvaluation[]): Map<string, number> {
  const latest = new Map<string, Map<string, TrialEvaluation>>()
  for (const e of [...evals].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const m = latest.get(e.criterion) ?? new Map<string, TrialEvaluation>()
    m.set(e.createdBy ?? '', e)
    latest.set(e.criterion, m)
  }
  const out = new Map<string, number>()
  for (const [k, m] of latest) out.set(k, mean([...m.values()].map((e) => e.score)) as number)
  return out
}

export interface GridSummary {
  /** criterion key → value */
  byCriterion: Map<string, number>
  /** family key → mean of its criteria (null without a value) */
  byFamily: Map<string, number | null>
  overall: number | null
}

/** Family and overall means over the lane's active criteria. */
export function summarizeGrid(values: ReadonlyMap<string, number>, lane: ReturnType<typeof laneGrid>): GridSummary {
  const byFamily = new Map<string, number | null>()
  const all: number[] = []
  for (const f of lane.families) {
    const xs = lane.criteria.filter((c) => c.family === f.key).map((c) => values.get(c.key)).filter((v): v is number => v != null)
    byFamily.set(f.key, mean(xs))
    all.push(...xs)
  }
  return { byCriterion: new Map(values), byFamily, overall: mean(all) }
}

/** « 2026-11 » of an ISO date (UTC). */
export const monthKey = (iso: string): string => iso.slice(0, 7)

/**
 * The history: for each of the `count` months before the current one, the staff average as it stood at the end of
 * that month (the latest score of each member up to then). A month without any score yet is null.
 */
export function monthlyHistory(evals: readonly TrialEvaluation[], now: number, count = 2): Array<{ month: string; values: Map<string, number> | null }> {
  const d = new Date(now)
  const out: Array<{ month: string; values: Map<string, number> | null }> = []
  for (let i = count; i >= 1; i--) {
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1))
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1)).toISOString()
    const upTo = evals.filter((e) => e.createdAt < end)
    out.push({ month: start.toISOString().slice(0, 7), values: upTo.length ? currentByCriterion(upTo) : null })
  }
  return out
}

/** The lowest criteria of the lane (ties: grid order), for « À travailler ». */
export function workOn(values: ReadonlyMap<string, number>, lane: ReturnType<typeof laneGrid>, n = WORK_ON_COUNT): Array<LaneCriterion & { value: number }> {
  return lane.criteria
    .map((c, i) => ({ ...c, value: values.get(c.key), i }))
    .filter((c): c is LaneCriterion & { value: number; i: number } => c.value != null)
    .sort((a, b) => a.value - b.value || a.i - b.i)
    .slice(0, n)
    .map(({ i: _i, ...c }) => c)
}

/** The latest staff note on a criterion among the rounds given (newest first). */
export function latestNote(rounds: readonly EvalRound[], key: string): string | null {
  for (const r of [...rounds].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const s = r.scores.find((x) => x.criterion === key && x.note)
    if (s?.note) return s.note
  }
  return null
}

/** The lowest scored criterion of one round (for the list of rounds). */
export function roundSummary(r: EvalRound): { mean: number | null; lowest: string | null } {
  if (!r.scores.length) return { mean: null, lowest: null }
  const low = [...r.scores].sort((a, b) => a.score - b.score)[0]
  return { mean: mean(r.scores.map((s) => s.score)), lowest: low.criterion }
}

// ── Grid editing ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A new key: `<family>.<slug of the label>`, made unique among the keys already used. */
export function newCriterionKey(family: string, label: string, used: ReadonlySet<string>): string {
  const base = slug(label) || 'critere'
  let k = `${family}.${base}`.slice(0, 64)
  for (let i = 2; used.has(k); i++) k = `${family}.${base.slice(0, 28)}_${i}`
  return k
}

export function newFamilyKey(label: string, used: ReadonlySet<string>): string {
  const base = `f_${slug(label) || 'categorie'}`.slice(0, 30)
  let k = base
  for (let i = 2; used.has(k); i++) k = `${base.slice(0, 27)}_${i}`
  return k
}

function slug(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)
}

/** Problems that would make the server refuse the grid (empty labels, caps). */
export function gridProblems(grid: TeamGrid): Array<'emptyLabel' | 'tooManyFamilies' | 'tooManyCriteria' | 'noCriterion'> {
  const out: Array<'emptyLabel' | 'tooManyFamilies' | 'tooManyCriteria' | 'noCriterion'> = []
  if ([...grid.families, ...grid.criteria].some((x) => !x.label.trim() || x.label.trim().length > 80)
    || grid.criteria.some((c) => Object.values(c.laneLabels ?? {}).some((l) => !l?.trim() || l.trim().length > 80))) out.push('emptyLabel')
  if (grid.families.length > MAX_FAMILIES) out.push('tooManyFamilies')
  if (grid.criteria.length > MAX_CRITERIA) out.push('tooManyCriteria')
  if (!grid.criteria.some((c) => !c.archived)) out.push('noCriterion')
  return out
}

/** A lane name from a match role ('BOTTOM', 'UTILITY', 'mid'…), null when unknown. */
export function laneOf(role: string | null | undefined): TrialRole | null {
  const r = (role ?? '').toUpperCase()
  if (r === 'BOTTOM' || r === 'BOT' || r === 'ADC') return 'ADC'
  if (r === 'UTILITY' || r === 'SUPPORT' || r === 'SUP') return 'SUPPORT'
  if (r === 'MIDDLE' || r === 'MID') return 'MID'
  if (r === 'JUNGLE' || r === 'JGL') return 'JUNGLE'
  if (r === 'TOP') return 'TOP'
  return null
}

/** window.api (desktop and web, same calls: src/lib/teamEvalCore.ts). */
export interface TeamEvalApi {
  /** The group's grid; the default one when nothing is stored yet. Every member reads it. */
  teamGridGet: (groupId: string) => Promise<TeamGrid>
  /** Owner and head coach. Errors: FORBIDDEN (RLS), NOT_AVAILABLE (before the migration), LIMIT. */
  teamGridSave: (groupId: string, grid: TeamGrid) => Promise<void>
  /** The staff's view of players' rounds, newest first. */
  playerEvalsList: (groupId: string, playerIds: string[]) => Promise<EvalRound[]>
  playerEvalCreate: (groupId: string, input: NewEvalRound) => Promise<string>
  /** Visibility (author or roster manager); note and lane (author only: AUTHOR_ONLY). */
  playerEvalUpdate: (roundId: string, patch: { visible?: boolean; note?: string | null; lane?: TrialRole | null }) => Promise<void>
  /** The author replaces their scores. */
  playerEvalScoresSet: (roundId: string, scores: EvalScore[]) => Promise<void>
  playerEvalDelete: (roundId: string) => Promise<void>
  /** The player's own visible rounds, without the author. */
  myTeamEvals: (groupId: string) => Promise<EvalRound[]>
}

/** A trial file's summary on the group's grid (the trials' card: per family, overall, weakest, free criteria). */
export interface TrialGridSummary {
  families: Array<{ key: string; label: string; value: number | null }>
  overall: number | null
  weakest: { key: string; label: string; score: number } | null
  /** Criteria outside the grid (typed text, or a key the grid no longer has), each with its latest score. */
  free: TrialEvaluation[]
  /** Criteria of the lane's grid with a score. */
  rated: number
}

export function summarizeTrial(evals: readonly TrialEvaluation[], grid: TeamGrid, lane: TrialRole | null | undefined): TrialGridSummary {
  const g = laneGrid(grid, lane)
  const values = currentByCriterion(evals)
  const sum = summarizeGrid(values, g)
  const known = new Set(grid.criteria.map((c) => c.key))
  const latest = new Map<string, TrialEvaluation>()
  for (const e of [...evals].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (!known.has(e.criterion)) latest.set(e.criterion, e)
  const low = workOn(values, g, 1)[0]
  return {
    families: g.families.map((f) => ({ key: f.key, label: f.label, value: sum.byFamily.get(f.key) ?? null })),
    overall: sum.overall,
    weakest: low ? { key: low.key, label: low.label, score: low.value } : null,
    free: [...latest.values()],
    rated: g.criteria.filter((c) => values.has(c.key)).length,
  }
}
