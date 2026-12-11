/**
 * Lot 13 (DIRECTION « Lot 13 », maquette v2/38): what the Stats collectives page shows, computed from the stats the
 * backends already return (TeamSynergyStats). Pure: team totals and KPIs, the deltas and weekly series when the backend
 * sends them (contract docs/contracts/lot13-stats-collectives.md, every field optional, hidden while absent), sorting,
 * the team best / worst highlight, the 8-week trend and « Qui porte l'équipe ». The screen is
 * src/pages/Team/CollectiveStatsTab.tsx.
 */
import type { SynergyPlayerStats } from './synergyStats'
import type { SessionSheets } from './collectiveStatsCore'
import { sortByRole } from './roleOrder'

// ── Optional fields of the Lot 13 contract ────────────────────────────────────────────────────────────────────

export type StatsSource = 'all' | 'flex' | 'scrim' | 'tournament'
export type StatsPeriod = '7d' | '30d' | 'split' | 'season'

/** One week of a series, oldest first; `games: 0` for an empty week. */
export interface StatsWeek { weekStart: string; games: number; wins: number; kda?: number | null; goldPerMin?: number | null; visionScore?: number | null }

/** The extra fields Lot 13 reads on top of TeamSynergyStats; each one absent until the backend sends it. */
export interface CollectiveExtras {
  source?: StatsSource
  period?: StatsPeriod
  /** Team per-game figures over the window just before (same length). */
  previous?: { matchCount: number; wins: number; kda: number; goldPerMin: number; damagePerMin?: number; visionScore: number } | null
  weekly?: { team: StatsWeek[]; players: Record<string, StatsWeek[]> } | null
  /** Team wins over the window (the exact team WR); without it the KPI reads the players' results. */
  team?: { wins: number } | null
}

// ── Team totals ───────────────────────────────────────────────────────────────────────────────────────────────

/** The « Équipe » row: per-game sums over the members (guests left out), KP averaged, shares not summed. */
export interface TeamTotals {
  games: number
  winRate: number | null
  wins: number | null
  kills: number; deaths: number; assists: number; kda: number
  cs: number; csPerMin: number; gold: number; goldPerMin: number
  damage: number; damagePerMin: number; damageTaken: number
  kpPct: number | null
  damagePerGold: number | null
  xpPerMin: number
  visionScore: number; wardsPlaced: number; wardsKilled: number; controlWards: number
}

const sum = (rows: SynergyPlayerStats[], f: (p: SynergyPlayerStats) => number) => rows.reduce((s, p) => s + (f(p) || 0), 0)

/**
 * The team row. `teamWins` (backend) gives the exact WR; without it the WR is the players' results pooled (every player
 * of a game shares its result, so it is the team WR weighted by how many of us played each game).
 */
export function teamTotals(members: SynergyPlayerStats[], matchCount: number, teamWins?: number | null): TeamTotals {
  const games = sum(members, (p) => p.gamesPlayed)
  const pooledWins = sum(members, (p) => p.wins)
  const winRate = teamWins != null && matchCount > 0 ? (teamWins / matchCount) * 100 : games > 0 ? (pooledWins / games) * 100 : null
  const kills = sum(members, (p) => p.averages.kills)
  const deaths = sum(members, (p) => p.averages.deaths)
  const assists = sum(members, (p) => p.averages.assists)
  const gold = sum(members, (p) => p.averages.gold)
  const damage = sum(members, (p) => p.averages.damage)
  const kpRows = members.filter((p) => p.gamesPlayed > 0)
  return {
    games: matchCount,
    winRate,
    wins: teamWins ?? null,
    kills, deaths, assists,
    kda: (kills + assists) / Math.max(1, deaths),
    cs: sum(members, (p) => p.averages.cs),
    csPerMin: sum(members, (p) => p.averages.csPerMin),
    gold,
    goldPerMin: sum(members, (p) => p.averages.goldPerMin),
    damage,
    damagePerMin: sum(members, (p) => p.averages.damagePerMin),
    damageTaken: sum(members, (p) => p.averages.damageTaken),
    kpPct: kpRows.length ? kpRows.reduce((s, p) => s + p.shares.kpPct * p.gamesPlayed, 0) / sum(kpRows, (p) => p.gamesPlayed) : null,
    damagePerGold: gold > 0 ? damage / gold : null,
    xpPerMin: sum(members, (p) => p.averages.xpPerMin),
    visionScore: sum(members, (p) => p.averages.visionScore),
    wardsPlaced: sum(members, (p) => p.averages.wardsPlaced),
    wardsKilled: sum(members, (p) => p.averages.wardsKilled),
    controlWards: sum(members, (p) => p.averages.controlWards),
  }
}

/** A KPI delta vs the window before, null without the previous window (never a made-up 0). */
export function kpiDelta(now: number | null, before: number | null | undefined): number | null {
  if (now == null || before == null || !Number.isFinite(before)) return null
  return now - before
}

// ── Sorting ───────────────────────────────────────────────────────────────────────────────────────────────────

export type SortKey =
  | 'name' | 'games' | 'winRate' | 'kills' | 'deaths' | 'assists' | 'kda' | 'cs' | 'csPerMin' | 'gold' | 'goldPerMin'
  | 'damage' | 'damagePerMin' | 'damageTaken' | 'damageTakenPct' | 'kpPct' | 'goldPct' | 'damagePct' | 'damagePerGold'
  | 'xpPerMin' | 'visionScore' | 'wardsPlaced' | 'wardsKilled' | 'controlWards' | 'trend'

export function sortValue(p: SynergyPlayerStats, key: SortKey, trend?: number | null): number | string {
  const a = p.averages, s = p.shares
  switch (key) {
    case 'name': return p.displayName.toLowerCase()
    case 'games': return p.gamesPlayed
    case 'winRate': return p.winRate
    case 'damageTakenPct': return s.damageTakenPct
    case 'kpPct': return s.kpPct
    case 'goldPct': return s.goldPct
    case 'damagePct': return s.damagePct
    case 'trend': return trend ?? -Infinity
    default: return a[key]
  }
}

/**
 * Sorted rows; ties keep the incoming (lane) order. Names sort A→Z on « desc » too (one click = the natural order).
 * No key (nothing clicked) = the lane order as it came in (DECISIONS 02/12: « les tableaux doivent toujours être dans l'ordre »).
 */
export function sortPlayers<T extends SynergyPlayerStats>(rows: T[], key: SortKey | null, dir: 'asc' | 'desc', trendOf?: (p: T) => number | null): T[] {
  if (key == null) return [...rows]
  const sign = key === 'name' ? (dir === 'desc' ? 1 : -1) : dir === 'desc' ? -1 : 1
  return rows
    .map((p, i) => ({ p, i, v: sortValue(p, key, trendOf?.(p)) }))
    .sort((x, y) => {
      if (x.v === y.v) return x.i - y.i
      return (x.v < y.v ? -1 : 1) * sign
    })
    .map((x) => x.p)
}

// ── Best and worst of the team ────────────────────────────────────────────────────────────────────────────────

/**
 * The key columns where the team's best and worst player are highlighted. Decision 02/12: compare inside the team
 * only, no outside reference (« surligne juste les perf supérieures et inférieures dans la team »).
 */
export type KeyColumn = 'kda' | 'deaths' | 'csPerMin' | 'goldPerMin' | 'damagePerMin' | 'kpPct' | 'visionScore'
export const KEY_COLUMNS: readonly KeyColumn[] = ['kda', 'deaths', 'csPerMin', 'goldPerMin', 'damagePerMin', 'kpPct', 'visionScore']
/** Columns where the smallest value is the best one. */
export const LOWER_IS_BETTER: ReadonlySet<KeyColumn> = new Set<KeyColumn>(['deaths'])

/** Fewer games than this: no highlight, no curve, « peu de parties ». */
export const FEW_GAMES = 5
/** Fewer comparable players than this: no highlight (with two, best and worst would be everyone). */
export const EXTREMES_MIN_PLAYERS = 3

export type Extreme = 'best' | 'worst'
export type PlayerExtremes = Partial<Record<KeyColumn, Extreme>>

/** The value as the table shows it (2 decimals), so two players that read the same are equal. */
function shown(p: SynergyPlayerStats, col: KeyColumn): number {
  const v = col === 'kpPct' ? p.shares.kpPct : p.averages[col]
  return Math.round(v * 100) / 100
}

/**
 * For each key column, the team's best and worst players (ties all marked), by member id. Only players with enough
 * games compare; a column stays neutral when fewer than 3 compare or everyone is equal.
 */
export function teamExtremes(players: SynergyPlayerStats[]): Map<string, PlayerExtremes> {
  const out = new Map<string, PlayerExtremes>()
  const pool = players.filter((p) => p.gamesPlayed >= FEW_GAMES)
  if (pool.length < EXTREMES_MIN_PLAYERS) return out
  for (const col of KEY_COLUMNS) {
    const values = pool.map((p) => shown(p, col)).filter((v) => Number.isFinite(v))
    if (values.length < EXTREMES_MIN_PLAYERS) continue
    const lo = Math.min(...values), hi = Math.max(...values)
    if (hi === lo) continue
    const [best, worst] = LOWER_IS_BETTER.has(col) ? [lo, hi] : [hi, lo]
    for (const p of pool) {
      const v = shown(p, col)
      const mark: Extreme | null = v === best ? 'best' : v === worst ? 'worst' : null
      if (mark) out.set(p.memberId, { ...out.get(p.memberId), [col]: mark })
    }
  }
  return out
}

// ── 8 weeks ───────────────────────────────────────────────────────────────────────────────────────────────────

/** WR per week (null for a week without games), oldest first. */
export const weeklyWinRates = (weeks: StatsWeek[] | null | undefined): Array<number | null> =>
  (weeks ?? []).map((w) => (w.games > 0 ? (w.wins / w.games) * 100 : null))

/** Weeks with games needed before a trend means anything (« courbe dès 4 semaines »). */
export const TREND_MIN_WEEKS = 4

/** WR of the last half of the weeks minus the first half, in points (pooled games); null with too few weeks. */
export function weeklyTrend(weeks: StatsWeek[] | null | undefined): number | null {
  const w = weeks ?? []
  if (w.filter((x) => x.games > 0).length < TREND_MIN_WEEKS) return null
  const half = Math.floor(w.length / 2)
  const wr = (xs: StatsWeek[]) => { const g = xs.reduce((s, x) => s + x.games, 0); return g > 0 ? (xs.reduce((s, x) => s + x.wins, 0) / g) * 100 : null }
  const a = wr(w.slice(0, half)), b = wr(w.slice(half))
  return a == null || b == null ? null : Math.round(b - a)
}

// ── Qui porte l'équipe ────────────────────────────────────────────────────────────────────────────────────────

export interface CarryRow { memberId: string; name: string; role: string; goldPct: number; damagePct: number; damagePerGold: number; tankPct: number; kpPct: number; givesBack: boolean }

/** Members in lane order; « gives back » when the damage share beats the gold share. */
export function carryRows(members: SynergyPlayerStats[]): CarryRow[] {
  const rows = members
    .filter((p) => p.gamesPlayed > 0)
    .map((p) => ({
      memberId: p.memberId, name: p.displayName, role: p.role,
      goldPct: p.shares.goldPct, damagePct: p.shares.damagePct, damagePerGold: p.averages.damagePerGold,
      tankPct: p.shares.damageTakenPct, kpPct: p.shares.kpPct, givesBack: p.shares.damagePct > p.shares.goldPct,
    }))
  // Lane order like every team list (DECISIONS 02/12); the common scale shows who gives back more.
  return sortByRole(rows)
}

/** The common scale of the gold → damage dumbbells: the largest share, rounded up to 5 points. */
export const carryScale = (rows: CarryRow[]): number => Math.max(10, Math.ceil(Math.max(0, ...rows.flatMap((r) => [r.goldPct, r.damagePct])) / 5) * 5)

// ── The Lot 13 call (computeCollectiveStats, docs/contracts/lot13-stats-collectives.md) ──────────────────────

/** The team KPIs the backend computes (preferred over the sums of the rows when present). */
export interface ViewTeamKpis {
  winRate: number | null; wins: number; losses: number; kda: number | null
  perGame: { kills: number; deaths: number; assists: number; wardsPlaced: number; wardsKilled: number } | null
  goldPerMin: number | null; damagePerMin: number | null; visionPerGame: number | null
}

/** What the page reads, from either the Lot 13 call or the older per-source calls (extras absent then). */
export type ViewStats = {
  matchCount: number; candidateCount: number; membersResolved: number; membersWithGames: number
  players: Array<SynergyPlayerStats & { visionPerMin?: number | null; guestId?: string | null }>
  fetchedAt: number
  sources?: { flex: number; scrim: number; tournament: number }
} & CollectiveExtras & {
  teamKpis?: ViewTeamKpis | null; previousKpis?: ViewTeamKpis | null
  /** Contract § 6: the session sheets' figures over the period and source (totals), null without a session game. */
  sessionSheets?: SessionSheets | null
  /** Lot 20: the sheets of the 4 sessions before the window (« vs les 4 sessions d'avant »). */
  previousSessionSheets?: SessionSheets | null
  /** Contract § 7: the same view without the flex games (source « all » only). */
  withoutFlex?: ViewStats | null
  /** v2 (10/12): every game the shared filters keep (teamRecapCore), the roles per row, the sheets over every game. */
  games?: import('./teamRecapCore').TeamGameRecord[]
  rolesPlayed?: Record<string, Array<{ role: string; games: number }>>
  allSheets?: SessionSheets | null
  /** v2.0 feedback: the sheets over the window before (7 d / 30 d), for the team Empreinte. */
  previousAllSheets?: SessionSheets | null
}

interface LotWeek { from: number; games: number; wins: number; kda: number | null; goldPerMin?: number | null; visionPerGame?: number | null }
const toWeek = (w: LotWeek): StatsWeek => ({ weekStart: new Date(w.from).toISOString(), games: w.games, wins: w.wins, kda: w.kda, goldPerMin: w.goldPerMin ?? null, visionScore: w.visionPerGame ?? null })

/** Maps a CollectiveStats result (contract § 2) onto the view: weeks per player, team KPIs, the window before. */
export function fromCollective(res: {
  matchCount: number; candidateCount: number; membersResolved: number; membersWithGames: number; fetchedAt: number
  source: StatsSource; period: StatsPeriod; sources: { flex: number; scrim: number; tournament: number }
  team: ViewTeamKpis & { games: number }; previousTeam: (ViewTeamKpis & { games: number }) | null; weeks: LotWeek[]
  players: Array<SynergyPlayerStats & { visionPerMin: number | null; weeks: LotWeek[]; guestId: string | null }>
  sessionSheets?: SessionSheets | null
  previousSessionSheets?: SessionSheets | null
  withoutFlex?: Parameters<typeof fromCollective>[0] | null
  games?: import('./teamRecapCore').TeamGameRecord[]
  rolesPlayed?: Record<string, Array<{ role: string; games: number }>>
  allSheets?: SessionSheets | null
  previousAllSheets?: SessionSheets | null
}): ViewStats {
  const prev = res.previousTeam && res.previousTeam.games > 0 ? res.previousTeam : null
  return {
    matchCount: res.matchCount, candidateCount: res.candidateCount, membersResolved: res.membersResolved, membersWithGames: res.membersWithGames,
    fetchedAt: res.fetchedAt, sources: res.sources, source: res.source, period: res.period,
    players: res.players,
    team: { wins: res.team.wins },
    teamKpis: res.team,
    previousKpis: prev,
    previous: prev ? { matchCount: prev.games, wins: prev.wins, kda: prev.kda ?? NaN, goldPerMin: prev.goldPerMin ?? NaN, damagePerMin: prev.damagePerMin ?? undefined, visionScore: prev.visionPerGame ?? NaN } : null,
    weekly: { team: res.weeks.map(toWeek), players: Object.fromEntries(res.players.map((p) => [p.memberId, p.weeks.map(toWeek)])) },
    sessionSheets: res.sessionSheets ?? null,
    previousSessionSheets: res.previousSessionSheets ?? null,
    withoutFlex: res.withoutFlex ? fromCollective(res.withoutFlex) : null,
    games: res.games, rolesPlayed: res.rolesPlayed, allSheets: res.allSheets ?? null, previousAllSheets: res.previousAllSheets ?? null,
  }
}

// ── Session sheets and « Exclure les flex » (decisions 02/12, contract § 6-7) ────────────────────────────────

/** A total over the sheets → a mean per game; null without a total or a game (never a made-up 0). */
export const perGameOf = (total: number | null | undefined, games: number | null | undefined): number | null =>
  total == null || !games ? null : total / games

/** A share in % (0-100), null without a denominator. */
export const pctOf = (n: number, of: number): number | null => (of > 0 ? (n / of) * 100 : null)
