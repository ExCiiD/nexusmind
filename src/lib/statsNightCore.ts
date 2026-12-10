/**
 * « Stats nuit » (30/11, docs/contracts/refonte-v2-data.md): more Stats views for the post-game companion, built from
 * the season's game rows (playerProgressCore.ProgressGameRow) and the reviews. Pure, shared by the desktop and the web.
 *
 *  - champion pool: games, WR, KDA, CS/min, score and the trend per champion;
 *  - by role;
 *  - by hour of the day and day of the week (the viewer's time zone);
 *  - by position in a sitting (« how many games in a row before the level drops »);
 *  - duo synergy with the team's players (my games with them on my side);
 *  - objectives met per week (n / N), from the reviews.
 *
 * Engine owns the gold, timeline and win-condition figures (section « Or »): none here.
 */
import { MIN_TREND_GAMES, filterRows, seasonStartMs, trendOf, type ProgressGameRow, type Trend } from './playerProgressCore'

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d
const mean = (v: readonly number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

export interface PerfLine {
  games: number
  wins: number
  winRate: number | null
  /** (kills + assists) / max(1, deaths) of the summed totals. */
  kda: number | null
  csPerMin: number | null
  visionPerMin: number | null
  /** Game score 0 to 10, mean of the scored games. */
  score: number | null
}

export function perfOf(rows: readonly ProgressGameRow[]): PerfLine {
  const wins = rows.filter((r) => r.win).length
  const k = rows.reduce((s, r) => s + r.kills, 0)
  const d = rows.reduce((s, r) => s + r.deaths, 0)
  const a = rows.reduce((s, r) => s + r.assists, 0)
  const cs = mean(rows.map((r) => r.csPerMin))
  const vis = mean(rows.map((r) => r.visionPerMin))
  const score = mean(rows.map((r) => r.score).filter((v): v is number => v != null))
  return {
    games: rows.length, wins,
    winRate: rows.length ? round(wins / rows.length, 3) : null,
    kda: rows.length ? round((k + a) / Math.max(1, d), 2) : null,
    csPerMin: cs == null ? null : round(cs, 2),
    visionPerMin: vis == null ? null : round(vis, 2),
    score: score == null ? null : round(score, 1),
  }
}

// ── Champion pool ────────────────────────────────────────────────────────────────────────────────────────────────

export interface PoolChampion extends PerfLine {
  champion: string
  lastPlayedAt: number
  /** Winrate of its last 10 games against the 10 before (threshold 10 points, 5 games each at least). */
  trend: Trend
  /** Game score of the same windows (threshold 0.5). */
  scoreTrend: Trend
}

export const POOL_TREND_WINDOW = 10

/** `rows`: newest first. Most played first, then most recent. */
export function championPool(rows: readonly ProgressGameRow[]): PoolChampion[] {
  const by = new Map<string, ProgressGameRow[]>()
  for (const r of rows) if (r.champion) by.set(r.champion, [...(by.get(r.champion) ?? []), r])
  return [...by.entries()].map(([champion, list]) => {
    const recent = list.slice(0, POOL_TREND_WINDOW)
    const before = list.slice(POOL_TREND_WINDOW, POOL_TREND_WINDOW * 2)
    const scores = (rs: ProgressGameRow[]) => rs.map((r) => r.score).filter((v): v is number => v != null)
    return {
      champion, ...perfOf(list), lastPlayedAt: list[0].playedAt,
      trend: trendOf(recent.map((r) => (r.win ? 1 : 0)), before.map((r) => (r.win ? 1 : 0)), 0.1, true),
      scoreTrend: trendOf(scores(recent), scores(before), 0.5, true),
    }
  }).sort((a, b) => b.games - a.games || b.lastPlayedAt - a.lastPlayedAt)
}

// ── Role ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const

export interface RoleLine extends PerfLine {
  role: string
  /** Mean gold diff at 15:00 of the games that have one. */
  goldDiff15: number | null
  /** Share of the season's games. */
  share: number
}

export function byRole(rows: readonly ProgressGameRow[]): RoleLine[] {
  const total = rows.length
  const roles = [...ROLES, ...new Set(rows.map((r) => r.role).filter((r) => r && !(ROLES as readonly string[]).includes(r)))]
  return roles.map((role) => {
    const list = rows.filter((r) => r.role === role)
    const gold = mean(list.map((r) => r.goldDiff15).filter((v): v is number => v != null))
    return { role, ...perfOf(list), goldDiff15: gold == null ? null : Math.round(gold), share: total ? round(list.length / total, 3) : 0 }
  }).filter((l) => l.games > 0)
}

// ── Time ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface TimeLine extends PerfLine { key: number }

/** Local time of a game's start in the viewer's zone (`tzOffsetMin` as Date#getTimezoneOffset). */
function localStart(r: ProgressGameRow, tzOffsetMin: number): Date {
  return new Date(r.playedAt - r.durationSec * 1000 - tzOffsetMin * 60_000)
}

export const DAY_PARTS = [
  { key: 'night', from: 0, to: 6 }, { key: 'morning', from: 6, to: 12 },
  { key: 'afternoon', from: 12, to: 18 }, { key: 'evening', from: 18, to: 24 },
] as const

export function byTime(rows: readonly ProgressGameRow[], tzOffsetMin = 0): {
  /** 0 to 23, the hour the game started. Hours without a game are left out. */
  byHour: TimeLine[]
  /** 1 = Monday … 7 = Sunday. */
  byWeekday: TimeLine[]
  byDayPart: Array<PerfLine & { key: (typeof DAY_PARTS)[number]['key'] }>
} {
  const hourOf = (r: ProgressGameRow) => localStart(r, tzOffsetMin).getUTCHours()
  const dayOf = (r: ProgressGameRow) => ((localStart(r, tzOffsetMin).getUTCDay() + 6) % 7) + 1
  const group = (keyOf: (r: ProgressGameRow) => number, keys: number[]) =>
    keys.map((key) => ({ key, ...perfOf(rows.filter((r) => keyOf(r) === key)) })).filter((l) => l.games > 0)
  return {
    byHour: group(hourOf, Array.from({ length: 24 }, (_, h) => h)),
    byWeekday: group(dayOf, [1, 2, 3, 4, 5, 6, 7]),
    byDayPart: DAY_PARTS.map((p) => ({ key: p.key, ...perfOf(rows.filter((r) => hourOf(r) >= p.from && hourOf(r) < p.to)) })).filter((l) => l.games > 0),
  }
}

// ── Sitting length ───────────────────────────────────────────────────────────────────────────────────────────────

/** Two games are in the same sitting when the next one starts at most this long after the end of the previous one. */
export const SITTING_GAP_MS = 60 * 60_000
/** Positions from this one on are pooled (« 5e partie et + »). */
export const SITTING_MAX_POSITION = 5
/** A drop: winrate down 10 points or more against the games before, 5 games at least at that position. */
export const SITTING_DROP_THRESHOLD = 0.1

export interface SittingLine extends PerfLine {
  /** 1 = the first game of a sitting; SITTING_MAX_POSITION = that one and the ones after. */
  position: number
}

export function bySitting(rows: readonly ProgressGameRow[]): {
  sittings: number
  /** Mean games per sitting. */
  meanLength: number | null
  byPosition: SittingLine[]
  /** First position whose winrate is SITTING_DROP_THRESHOLD below the games before it (null: no drop seen). */
  dropAt: number | null
} {
  const asc = [...rows].sort((a, b) => a.playedAt - b.playedAt)
  const pos = new Map<ProgressGameRow, number>()
  let sittings = 0
  let prev: ProgressGameRow | null = null
  let n = 0
  for (const r of asc) {
    const start = r.playedAt - r.durationSec * 1000
    if (!prev || start - prev.playedAt > SITTING_GAP_MS) { sittings++; n = 0 }
    n++
    pos.set(r, Math.min(n, SITTING_MAX_POSITION))
    prev = r
  }
  const byPosition = Array.from({ length: SITTING_MAX_POSITION }, (_, i) => i + 1)
    .map((position) => ({ position, ...perfOf(asc.filter((r) => pos.get(r) === position)) }))
    .filter((l) => l.games > 0)
  let dropAt: number | null = null
  for (const line of byPosition) {
    if (line.position === 1 || line.games < MIN_TREND_GAMES || line.winRate == null) continue
    const before = perfOf(asc.filter((r) => (pos.get(r) ?? 0) < line.position))
    if (before.winRate != null && before.winRate - line.winRate >= SITTING_DROP_THRESHOLD - 1e-9) { dropAt = line.position; break }
  }
  return { sittings, meanLength: sittings ? round(asc.length / sittings, 2) : null, byPosition, dropAt }
}

// ── Duo synergy ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface DuoLine extends PerfLine {
  /** The teammate (RosterEntry key / ids). */
  key: string
  userId: string | null
  guestId: string | null
  /** My figures in my games where they were on my side. */
  withWinRateDelta: number | null
}

/**
 * My games with each player of the team on my side (ranked solo duo or flex), against my winrate overall. `teammates`:
 * the roster entries with a puuid, me excluded by the caller or by `myPuuids`.
 */
export function duoSynergy(
  rows: readonly ProgressGameRow[],
  teammates: ReadonlyArray<{ key: string | null; puuid: string | null; userId: string | null; guestId: string | null }>,
  myPuuids: readonly string[],
): DuoLine[] {
  const overall = perfOf(rows).winRate
  const mine = new Set(myPuuids)
  return teammates
    .filter((t): t is typeof t & { puuid: string } => !!t.puuid && !mine.has(t.puuid))
    .map((t) => {
      const line = perfOf(rows.filter((r) => r.allies?.includes(t.puuid)))
      return {
        key: t.key ?? t.puuid, userId: t.userId, guestId: t.guestId, ...line,
        withWinRateDelta: line.winRate != null && overall != null ? round(line.winRate - overall, 3) : null,
      }
    })
    .filter((l) => l.games > 0)
    .sort((a, b) => b.games - a.games)
}

// ── Objectives per week ──────────────────────────────────────────────────────────────────────────────────────────

export interface ReviewedObjectives {
  /** When the game was played (ISO or ms). */
  playedAt: string | number
  /** The session's fundamental objective, judged in the review (null: none set or not judged). */
  objectiveRespected: boolean | null
  /** The written objectives' results. */
  custom: ReadonlyArray<{ result: 'yes' | 'no' | 'partial' | string }>
}

export interface WeekObjectives {
  /** Monday of the week, local, YYYY-MM-DD. */
  week: string
  met: number
  partial: number
  /** Objectives judged (« n / N »: met / total). */
  total: number
  rate: number | null
}

function mondayOf(t: number, tzOffsetMin: number): string {
  const d = new Date(t - tzOffsetMin * 60_000)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

/** Weeks of the season with a judged objective, oldest first. A partial result counts in `partial`, not in `met`. */
export function objectivesByWeek(reviews: readonly ReviewedObjectives[], opts: { since: number; tzOffsetMin?: number }): WeekObjectives[] {
  const weeks = new Map<string, WeekObjectives>()
  for (const r of reviews) {
    const t = new Date(r.playedAt).getTime()
    if (!Number.isFinite(t) || t < opts.since) continue
    const key = mondayOf(t, opts.tzOffsetMin ?? 0)
    const w = weeks.get(key) ?? { week: key, met: 0, partial: 0, total: 0, rate: null }
    if (r.objectiveRespected != null) { w.total++; if (r.objectiveRespected) w.met++ }
    for (const c of r.custom) {
      if (c.result !== 'yes' && c.result !== 'no' && c.result !== 'partial') continue
      w.total++
      if (c.result === 'yes') w.met++
      if (c.result === 'partial') w.partial++
    }
    weeks.set(key, w)
  }
  return [...weeks.values()].filter((w) => w.total > 0)
    .map((w) => ({ ...w, rate: round(w.met / w.total, 3) }))
    .sort((a, b) => a.week.localeCompare(b.week))
}

// ── Everything ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface StatsNight {
  /** Season games read (after the queue, role, patch and champion filters). */
  games: number
  pool: PoolChampion[]
  roles: RoleLine[]
  time: ReturnType<typeof byTime>
  sitting: ReturnType<typeof bySitting>
  duo: DuoLine[]
  /** Team synergy (pairs in the team's games together): LobbyForm.pairs, given here too when a group is asked. */
  /** `a`/`b`: stats player keys; `aName`/`bName`: the roster's display names (05/12: the screen showed raw keys). */
  teamPairs: Array<{ a: string; b: string; aName?: string | null; bName?: string | null; games: number; wins: number; winRate: number | null }>
  objectives: WeekObjectives[]
  fetchedAt: string
}

export interface StatsNightQuery {
  /** One of the player's accounts; absent = all. */
  puuid?: string | null
  queue?: 'soloq' | 'flex' | 'both'
  role?: string | null
  patch?: string | null
  champion?: string | null
  /** The team for the duo and team synergy (members and guests of the group's roster). */
  groupId?: string | null
}

export function buildStatsNight(input: {
  rows: readonly ProgressGameRow[]
  query: StatsNightQuery
  myPuuids: readonly string[]
  teammates?: ReadonlyArray<{ key: string | null; puuid: string | null; userId: string | null; guestId: string | null }>
  teamPairs?: StatsNight['teamPairs']
  reviews?: readonly ReviewedObjectives[]
  now?: number
  tzOffsetMin?: number
}): StatsNight {
  const now = input.now ?? Date.now()
  const tz = input.tzOffsetMin ?? 0
  const rows = filterRows(input.rows, input.query, now)
  return {
    games: rows.length,
    pool: championPool(rows),
    roles: byRole(filterRows(input.rows, { ...input.query, role: null }, now)),
    time: byTime(rows, tz),
    sitting: bySitting(rows),
    duo: duoSynergy(rows, input.teammates ?? [], input.myPuuids),
    teamPairs: input.teamPairs ?? [],
    objectives: objectivesByWeek(input.reviews ?? [], { since: seasonStartMs(now), tzOffsetMin: tz }),
    fetchedAt: new Date(now).toISOString(),
  }
}

/** The roster's display names on each team pair (the pairs carry stats player keys only). */
export function pairsWithNames(roster: ReadonlyArray<{ key: string | null; displayName: string; riotId: string | null }>, pairs: StatsNight['teamPairs']): StatsNight['teamPairs'] {
  const names = new Map<string, string>()
  for (const r of roster) if (r.key) names.set(r.key, r.displayName || r.riotId?.split('#')[0] || '')
  return pairs.map((p) => ({ ...p, aName: names.get(p.a) || null, bName: names.get(p.b) || null }))
}
