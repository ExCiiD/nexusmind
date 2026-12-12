/**
 * Essais › Comparer (decision 12/12, mock-up docs/notes/essais-comparaison): 2 to 4 players of one lane side by side,
 * trial candidates and the lane's roster players (subs, and the starter as a reference). Pure: the window, the staff
 * grid per player, the best value of a row and the gap. The view is src/components/Trials/CompareView.tsx, the data
 * trialsCompare (trialTeamStatsData.loadTrialCompare, cache only) and the SoloQ pages (trialsSoloqGames /
 * rosterSoloqGames).
 *
 * The roster players are compared on their evaluation rounds when they have some (Coaching › Joueurs › Évaluation,
 * 12/12), else on the stats only.
 */
import type { SynergyPlayerStats } from './synergyStats'
import type { TeamGameSource, TrialRoleKey } from './trialTeamStatsCore'
import type { TrialCandidate, TrialEvaluation } from './trials'
import { currentByCriterion, laneGrid, summarizeGrid, type TeamGrid } from './teamEval'

// ── Settings the user may change (12/12: the default period and the games threshold are still being decided) ──────

/**
 * The window every player is read over (user decision 12/12: one week by default):
 *  - 'last7': the last 7 days;
 *  - 'trials': from the start of the earliest trial period among the candidates compared to now (no candidate with a
 *    period: the last 30 days);
 *  - 'last30': the last 30 days;
 *  - 'season': the current season.
 */
export const COMPARE_DEFAULT_PERIOD: ComparePeriod = 'last7'
/** Under this many games with the team, a player's figures are greyed and left out of the best value and the gap (12/12: 3). */
export const COMPARE_MIN_GAMES = 3

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const COMPARE_PERIODS = ['last7', 'trials', 'last30', 'season'] as const
export type ComparePeriod = (typeof COMPARE_PERIODS)[number]
export const COMPARE_ROLES: readonly TrialRoleKey[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
export const COMPARE_MIN_PLAYERS = 2
export const COMPARE_MAX_PLAYERS = 4
/** A « net » gap on the staff grid (12/12: 1 point). */
export const GRID_GAP_NET = 1

/** Who is compared: a trial file, or a row of the group's published roster (team_rosters). */
export type ComparePlayerRef = { kind: 'trial'; candidateId: string } | { kind: 'roster'; rosterId: string }

export const refKey = (r: ComparePlayerRef): string => (r.kind === 'trial' ? `t:${r.candidateId}` : `r:${r.rosterId}`)

export interface ComparePlayerStats {
  /** refKey of the player asked. */
  key: string
  displayName: string
  games: number
  sources: Record<TeamGameSource, number>
  /** Mean game length (s), for the per-minute figures; null without games. */
  avgDurationSec: number | null
  /** The team stats table row over the window, null without a game. */
  stats: SynergyPlayerStats | null
}

export interface TrialCompareResult {
  window: { from: number; to: number }
  /** In the order asked; a player that cannot be read (a trial file I cannot see, a roster row gone) is left out. */
  players: ComparePlayerStats[]
}

const DAY = 86_400_000

export function seasonStart(now: number): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

/** The window of a period (ms, end exclusive). */
export function compareWindow(period: ComparePeriod, candidates: ReadonlyArray<Pick<TrialCandidate, 'periodStart'>>, now: number): { from: number; to: number } {
  const to = now + 1
  if (period === 'season') return { from: seasonStart(now), to }
  if (period === 'last7') return { from: now - 7 * DAY, to }
  if (period === 'trials') {
    const starts = candidates.map((c) => (c.periodStart ? Date.parse(`${c.periodStart.slice(0, 10)}T00:00:00Z`) : NaN)).filter((x) => Number.isFinite(x) && x <= now)
    if (starts.length) return { from: Math.min(...starts), to }
  }
  return { from: now - 30 * DAY, to }
}

/**
 * The staff grid of a player: overall, per family and per criterion (each the staff's mean of their latest scores),
 * on the group's team grid (12/12). A candidate's trial evaluations, or a roster player's evaluation rounds
 * (teamEval.roundsAsEvaluations).
 */
export interface GridColumn {
  overall: number | null
  byFamily: Map<string, number | null>
  byCriterion: Map<string, number>
  /** Staff members (or rounds, in a player's anonymous view) who rated at least one grid criterion. */
  raters: number
}

export function gridColumn(evaluations: readonly TrialEvaluation[], grid: TeamGrid, role: TrialRoleKey): GridColumn {
  const lane = laneGrid(grid, role)
  const keys = new Set(lane.criteria.map((c) => c.key))
  const onGrid = evaluations.filter((e) => keys.has(e.criterion))
  const s = summarizeGrid(currentByCriterion(onGrid), lane)
  return { overall: s.overall, byFamily: s.byFamily, byCriterion: s.byCriterion, raters: new Set(onGrid.map((e) => e.createdBy ?? '')).size }
}

/** The grid's rows for a lane: overall, then each family and its criteria. */
export type GridRow = { kind: 'overall' } | { kind: 'family'; family: string; label: string } | { kind: 'criterion'; key: string; label: string }

export function gridRows(grid: TeamGrid, role: TrialRoleKey): GridRow[] {
  const lane = laneGrid(grid, role)
  const out: GridRow[] = [{ kind: 'overall' }]
  for (const f of lane.families) {
    out.push({ kind: 'family', family: f.key, label: f.label })
    for (const c of lane.criteria.filter((x) => x.family === f.key)) out.push({ kind: 'criterion', key: c.key, label: c.label })
  }
  return out
}

export function gridValue(col: GridColumn | null, row: GridRow): number | null {
  if (!col) return null
  return row.kind === 'overall' ? col.overall : row.kind === 'family' ? col.byFamily.get(row.family) ?? null : col.byCriterion.get(row.key) ?? null
}

/**
 * The best of a row and the gap (highest − lowest), over the values that count (null = left out: no value, or under
 * the games threshold). No best when fewer than two values count, or when they are all equal.
 */
export function rowVerdict(values: ReadonlyArray<number | null>, lowerBetter = false): { best: number | null; gap: number | null } {
  const xs = values.filter((v): v is number => v != null && Number.isFinite(v))
  if (xs.length < 2) return { best: null, gap: null }
  const max = Math.max(...xs), min = Math.min(...xs)
  return { best: max === min ? null : lowerBetter ? min : max, gap: max - min }
}

/** The stats rows of the comparison, with the net gap of each (12/12: 10 points of WR; the others as proposed). */
export interface CompareStatRow {
  key: 'games' | 'wr' | 'kda' | 'kp' | 'csMin' | 'dmgMin' | 'dmgPct' | 'goldPct' | 'vsMin' | 'deaths'
  format: 'int' | 'dec1' | 'dec2' | 'pct'
  /** A share in points (WR, KP, % Dmg…): the gap reads « 12 pts ». */
  share?: boolean
  lowerBetter?: boolean
  /** No best, no gap (the number of games, % Gold). */
  plain?: boolean
  /** A net gap from this value on. */
  net?: number
  get: (s: SynergyPlayerStats, minutes: number | null) => number | null
}

const perMin = (v: number, m: number | null) => (m ? v / m : null)

export const STAT_ROWS: readonly CompareStatRow[] = [
  { key: 'games', format: 'int', plain: true, get: (s) => s.gamesPlayed },
  { key: 'wr', format: 'pct', share: true, net: 10, get: (s) => s.winRate },
  { key: 'kda', format: 'dec1', net: 0.5, get: (s) => s.averages.kda },
  { key: 'kp', format: 'pct', share: true, net: 8, get: (s) => s.shares.kpPct },
  { key: 'csMin', format: 'dec1', net: 0.6, get: (s) => s.averages.csPerMin },
  { key: 'dmgMin', format: 'int', net: 80, get: (s) => s.averages.damagePerMin },
  { key: 'dmgPct', format: 'pct', share: true, net: 4, get: (s) => s.shares.damagePct },
  { key: 'goldPct', format: 'pct', share: true, plain: true, get: (s) => s.shares.goldPct },
  { key: 'vsMin', format: 'dec2', net: 0.1, get: (s, m) => perMin(s.averages.visionScore, m) },
  { key: 'deaths', format: 'dec1', lowerBetter: true, net: 0.8, get: (s) => s.averages.deaths },
]

/** The SoloQ rows (the last page of 12 ranked solo games): WR, KDA, CS/min. */
export const SOLOQ_ROWS: ReadonlyArray<{ key: 'wr' | 'kda' | 'csMin'; format: 'pct' | 'dec1'; share?: boolean; net: number }> = [
  { key: 'wr', format: 'pct', share: true, net: 10 },
  { key: 'kda', format: 'dec1', net: 0.5 },
  { key: 'csMin', format: 'dec1', net: 0.6 },
]

/** The value of a stats row for a player, and whether it counts (enough games). */
export function statCell(row: CompareStatRow, p: ComparePlayerStats | null): { value: number | null; counts: boolean } {
  if (!p?.stats) return { value: row.key === 'games' ? (p?.games ?? 0) : null, counts: false }
  const minutes = p.avgDurationSec != null && p.avgDurationSec > 0 ? p.avgDurationSec / 60 : null
  const v = row.get(p.stats, minutes)
  return { value: v != null && Number.isFinite(v) ? v : null, counts: p.games >= COMPARE_MIN_GAMES }
}

/** The candidates and roster players a lane offers, for the picker. */
export interface ComparePick {
  ref: ComparePlayerRef
  displayName: string
  kind: 'trialing' | 'invited' | 'kept' | 'sub' | 'starter'
  role: TrialRoleKey
  /** Games with the team known up front (trial files' guest games), else null. */
  games: number | null
  /** A roster player's Ascend account (their evaluation rounds), else null. */
  userId: string | null
}

export function picksFor(role: TrialRoleKey, candidates: readonly TrialCandidate[], roster: ReadonlyArray<{ id: string; displayName: string; role: string; status: string; scoutingId: string | null; userId?: string | null }>): ComparePick[] {
  const order = { trialing: 0, invited: 1, kept: 2 } as const
  const trials: ComparePick[] = candidates
    .filter((c) => c.role === role && c.status !== 'rejected')
    .sort((a, b) => order[a.status as keyof typeof order] - order[b.status as keyof typeof order])
    .map((c) => ({ ref: { kind: 'trial', candidateId: c.id }, displayName: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName, kind: c.status as 'trialing' | 'invited' | 'kept', role, games: c.guestId ? c.games.length : null, userId: null }))
  const rosterPicks: ComparePick[] = roster
    .filter((r) => !r.scoutingId && r.role.toUpperCase() === role && (r.status === 'substitute' || r.status === 'starter'))
    .sort((a, b) => (a.status === b.status ? a.displayName.localeCompare(b.displayName) : a.status === 'substitute' ? -1 : 1))
    .map((r) => ({ ref: { kind: 'roster', rosterId: r.id }, displayName: r.displayName, kind: r.status === 'starter' ? 'starter' : 'sub', role, games: null, userId: r.userId ?? null }))
  return [...trials, ...rosterPicks]
}

/** The players shown when the view opens: the candidate it was opened from first, then the lane's candidates on trial or invited, then its subs; one slot stays free. */
export function defaultSelection(picks: readonly ComparePick[], from: string | null): ComparePlayerRef[] {
  const first = picks.find((p) => p.ref.kind === 'trial' && p.ref.candidateId === from)
  const rest = picks.filter((p) => p !== first && (p.kind === 'trialing' || p.kind === 'invited' || p.kind === 'sub'))
  return [first, ...rest].filter((p): p is ComparePick => !!p).slice(0, COMPARE_MAX_PLAYERS - 1).map((p) => p.ref)
}
