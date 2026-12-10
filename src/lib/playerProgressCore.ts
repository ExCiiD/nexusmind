/**
 * Data of the v2 redesign screens (Dashboard, Stats, Mistake lab), docs/contracts/refonte-v2-data.md. Pure: shared by
 * the desktop (electron/main/playerProgress.ts) and the web (web/src/playerProgressWeb.ts), which only load the match
 * bodies, timelines and mistakes and hand them here.
 *
 *  - « Ta base » per indicator: median of the last `window` games (20) and the usual range p25 to p75.
 *  - Trend per indicator and per mistake: the last `window` games against the `window` before, up / down / stable,
 *    with n and the threshold, and the per-game series for a sparkline.
 *  - Stats: winrate ahead / behind at 15:00, one point per game, winrate by game length, winrate after two losses
 *    in a row, the patches seen (filter).
 *
 * Current season only (from 1 January UTC). Remakes (under 5 min) never count.
 */
import { scoreGame } from './weeklyAwardsCore'
import { patchOf } from './teamTimelineCore'

// ── One game ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ProgressGameRow {
  matchId: string
  /** Game end (ms). */
  playedAt: number
  queueId: number
  /** Riot teamPosition: TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY, or '' when unknown. */
  role: string
  champion: string
  /** "16.22", '' when unknown. */
  patch: string
  win: boolean
  durationSec: number
  kills: number
  deaths: number
  assists: number
  kda: number
  csPerMin: number
  visionPerMin: number
  /** 30/11/2026: imported from a .rofl replay / ReplayBook CSV: scoreboard only, no timeline (« partiel (replay) »). */
  partialReplay?: boolean
  /** Gold of the player minus their lane opponent's at 15:00. Null without timeline, opponent or a 15-min game. */
  goldDiff15: number | null
  /** Deaths before 15:00. Null without timeline. */
  deathsBefore15: number | null
  /** Game score 0 to 10, one decimal (weeklyAwardsCore.scoreGame / 10). Null when the game is not scored. */
  score: number | null
  /** Puuids of the teammates (same side, the player not counted): duo synergy (Stats nuit). */
  allies?: string[]
}

/** Ranked solo / duo and ranked flex, the queues the v2 screens read. */
export const PROGRESS_QUEUES = { soloq: [420], flex: [440], both: [420, 440] } as const
export type ProgressQueue = keyof typeof PROGRESS_QUEUES

const MIN_GAME_SEC = 300
const MS_15 = 900_000
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d

export function seasonStartMs(now = Date.now()): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

interface Participant {
  puuid?: string; participantId?: number; teamId?: number; teamPosition?: string; individualPosition?: string
  championName?: string; win?: boolean; kills?: number; deaths?: number; assists?: number
  totalMinionsKilled?: number; neutralMinionsKilled?: number; visionScore?: number
}

/** The frame closest to 15:00 (Riot frames are one a minute). */
function frameAt15(timeline: any): any | null {
  const frames = timeline?.info?.frames
  if (!Array.isArray(frames) || frames.length === 0) return null
  let best: any = null
  let diff = Infinity
  for (const f of frames) {
    const d = Math.abs((f?.timestamp ?? 0) - MS_15)
    if (d < diff) { diff = d; best = f }
  }
  return best
}

/**
 * One game of `puuid` in a match-v5 body (and its timeline, optional): null when the player is not in it, the body
 * is broken or the game is a remake. Same lane opponent rule as extractDetailedStats (same teamPosition).
 */
export function progressRowOf(match: any, timeline: any | null, puuid: string): ProgressGameRow | null {
  const info = match?.info
  const matchId = match?.metadata?.matchId
  if (!info || typeof matchId !== 'string' || !Array.isArray(info.participants)) return null
  const me = (info.participants as Participant[]).find((p) => p?.puuid === puuid)
  if (!me) return null
  const durationSec = Number(info.gameDuration) || 0
  if (durationSec < MIN_GAME_SEC) return null
  const minutes = durationSec / 60
  const kills = me.kills ?? 0
  const deaths = me.deaths ?? 0
  const assists = me.assists ?? 0
  const role = me.teamPosition || me.individualPosition || ''
  const playedAt = Number(info.gameEndTimestamp) || (Number(info.gameStartTimestamp) || Number(info.gameCreation) || 0) + durationSec * 1000

  let goldDiff15: number | null = null
  let deathsBefore15: number | null = null
  if (timeline?.info?.frames) {
    const pid = me.participantId
    deathsBefore15 = 0
    for (const f of timeline.info.frames) {
      for (const e of f?.events ?? []) {
        if (e?.type === 'CHAMPION_KILL' && e.victimId === pid && (e.timestamp ?? Infinity) < MS_15) deathsBefore15++
      }
    }
    const opp = role
      ? (info.participants as Participant[]).find((p) => p.teamId !== me.teamId && (p.teamPosition || p.individualPosition) === role)
      : undefined
    const frame = durationSec >= 900 ? frameAt15(timeline) : null
    const mine = frame?.participantFrames?.[String(pid)]?.totalGold
    const theirs = opp ? frame?.participantFrames?.[String(opp.participantId)]?.totalGold : undefined
    if (typeof mine === 'number' && typeof theirs === 'number') goldDiff15 = mine - theirs
  }

  const scored = scoreGame(match, puuid)
  return {
    matchId, playedAt, queueId: Number(info.queueId) || 0, role, champion: me.championName ?? '',
    patch: patchOf(info.gameVersion), win: !!me.win, durationSec,
    kills, deaths, assists, kda: round((kills + assists) / Math.max(1, deaths), 2),
    csPerMin: round(((me.totalMinionsKilled ?? 0) + (me.neutralMinionsKilled ?? 0)) / minutes, 2),
    visionPerMin: round((me.visionScore ?? 0) / minutes, 2),
    goldDiff15, deathsBefore15,
    allies: (info.participants as Participant[]).filter((p) => p.teamId === me.teamId && p.puuid && p.puuid !== puuid).map((p) => p.puuid as string),
    // 06/12: the raw lobby score (the MVP reads it against the same result, weeklyAwardsCore.resultPercentile).
    score: scored?.raw != null ? round(scored.raw / 10, 1) : null,
  }
}

// ── Filters ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ProgressFilter {
  queue?: ProgressQueue
  /** Riot teamPosition (TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY). */
  role?: string | null
  /** "16.22". */
  patch?: string | null
  champion?: string | null
}

/** The rows of the current season that pass the filter, newest first, one per match. */
export function filterRows(rows: readonly ProgressGameRow[], f: ProgressFilter, now = Date.now()): ProgressGameRow[] {
  const since = seasonStartMs(now)
  const queues: readonly number[] = PROGRESS_QUEUES[f.queue ?? 'both']
  const seen = new Set<string>()
  return [...rows]
    .sort((a, b) => b.playedAt - a.playedAt)
    .filter((r) => {
      if (seen.has(r.matchId)) return false
      seen.add(r.matchId)
      return r.playedAt >= since && queues.includes(r.queueId)
        && (!f.role || r.role === f.role) && (!f.patch || r.patch === f.patch) && (!f.champion || r.champion === f.champion)
    })
}

/** Patches of the season seen in the rows (before the patch filter), newest first, with their game count. */
export function patchesOf(rows: readonly ProgressGameRow[]): Array<{ patch: string; games: number }> {
  const count = new Map<string, number>()
  for (const r of rows) if (r.patch) count.set(r.patch, (count.get(r.patch) ?? 0) + 1)
  const num = (p: string) => p.split('.').map(Number)
  return [...count.entries()]
    .sort(([a], [b]) => { const [a1, a2] = num(a); const [b1, b2] = num(b); return b1 - a1 || b2 - a2 })
    .map(([patch, games]) => ({ patch, games }))
}

// ── Base and trend ───────────────────────────────────────────────────────────────────────────────────────────────

export const PROGRESS_WINDOW = 20
/** Fewer games than this in a window: the trend is 'unknown'. */
export const MIN_TREND_GAMES = 5

export type IndicatorKey = 'winrate' | 'kda' | 'csPerMin' | 'goldDiff15' | 'visionPerMin' | 'deathsBefore15' | 'score'

interface IndicatorSpec {
  key: IndicatorKey
  value: (r: ProgressGameRow) => number | null
  /** A gap smaller than this between the two windows is 'stable'. */
  threshold: number
  /** true: higher is better. */
  higherIsBetter: boolean
}

export const INDICATORS: readonly IndicatorSpec[] = [
  { key: 'winrate', value: (r) => (r.win ? 1 : 0), threshold: 0.05, higherIsBetter: true },
  { key: 'kda', value: (r) => r.kda, threshold: 0.3, higherIsBetter: true },
  { key: 'csPerMin', value: (r) => r.csPerMin, threshold: 0.3, higherIsBetter: true },
  { key: 'goldDiff15', value: (r) => r.goldDiff15, threshold: 150, higherIsBetter: true },
  { key: 'visionPerMin', value: (r) => r.visionPerMin, threshold: 0.1, higherIsBetter: true },
  { key: 'deathsBefore15', value: (r) => r.deathsBefore15, threshold: 0.3, higherIsBetter: false },
  { key: 'score', value: (r) => r.score, threshold: 0.3, higherIsBetter: true },
]

/** Quantile with linear interpolation (type 7, as in spreadsheets). Null on an empty list. */
export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q))
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return s[lo] + (s[hi] - s[lo]) * (pos - lo)
}

const mean = (v: readonly number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

export type TrendDirection = 'up' | 'down' | 'stable' | 'unknown'

export interface Trend {
  /** Of the number itself: 'up' = it went up by the threshold or more. 'unknown' under MIN_TREND_GAMES games. */
  direction: TrendDirection
  /** true: the change is an improvement (deaths and mistakes going down are). Null when stable or unknown. */
  better: boolean | null
  /** Mean (a rate for winrate and mistakes) over the last window and the window before. */
  recent: number | null
  previous: number | null
  nRecent: number
  nPrevious: number
  threshold: number
}

export function trendOf(recent: readonly number[], previous: readonly number[], threshold: number, higherIsBetter: boolean): Trend {
  const r = mean(recent)
  const p = mean(previous)
  const base = { recent: r == null ? null : round(r, 3), previous: p == null ? null : round(p, 3), nRecent: recent.length, nPrevious: previous.length, threshold }
  if (r == null || p == null || recent.length < MIN_TREND_GAMES || previous.length < MIN_TREND_GAMES) return { ...base, direction: 'unknown', better: null }
  const gap = r - p
  // A small epsilon so that a gap equal to the threshold counts despite floating point.
  if (Math.abs(gap) + 1e-9 < threshold) return { ...base, direction: 'stable', better: null }
  const up = gap > 0
  return { ...base, direction: up ? 'up' : 'down', better: up === higherIsBetter }
}

export interface IndicatorStat {
  key: IndicatorKey
  /** Games of the last window with a value. */
  n: number
  /** « Ta base »: median of the last window and the usual range p25 to p75. For winrate, the rate (median, p25 and p75 equal it). */
  base: { median: number; p25: number; p75: number } | null
  /** Mean of the last window (winrate: the rate, 0 to 1). The « Toi » column. */
  value: number | null
  /** The most recent game's value (Dashboard: last game against « ta base »). */
  last: number | null
  trend: Trend
  /** Per game, oldest first, over the last 2 windows: the sparkline. Null where the game has no value. */
  series: Array<number | null>
}

/** `rows`: filtered, newest first. */
export function indicatorStats(rows: readonly ProgressGameRow[], window = PROGRESS_WINDOW): IndicatorStat[] {
  const recentRows = rows.slice(0, window)
  const previousRows = rows.slice(window, window * 2)
  return INDICATORS.map((spec) => {
    const vals = (rs: readonly ProgressGameRow[]) => rs.map(spec.value).filter((v): v is number => v != null)
    const recent = vals(recentRows)
    const value = mean(recent)
    let base: IndicatorStat['base'] = null
    if (recent.length > 0) {
      base = spec.key === 'winrate'
        ? { median: round(value as number, 3), p25: round(value as number, 3), p75: round(value as number, 3) }
        : { median: round(quantile(recent, 0.5) as number, 2), p25: round(quantile(recent, 0.25) as number, 2), p75: round(quantile(recent, 0.75) as number, 2) }
    }
    return {
      key: spec.key,
      n: recent.length,
      base,
      value: value == null ? null : round(value, 3),
      last: recentRows[0] ? spec.value(recentRows[0]) : null,
      trend: trendOf(recent, vals(previousRows), spec.threshold, spec.higherIsBetter),
      series: rows.slice(0, window * 2).map(spec.value).reverse(),
    }
  })
}

// ── Mistakes ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface GameMistakes {
  matchId: string
  /** One entry per mistake of the game. */
  mistakes: ReadonlyArray<{ tagSlug: string; label: string }>
}

export interface MistakeTrend {
  tagSlug: string
  label: string
  /** Games of the last window where the mistake happened at least once (« 11 / 20 »). */
  gamesWith: number
  /** Games of the last window with mistakes tracked (the « / 20 »). */
  games: number
  /** Mistakes per game over the last window (« Par partie »), and the window before (« Ta base »). */
  perGame: number | null
  trend: Trend
  /** Count per tracked game, oldest first, over the 2 windows. */
  series: number[]
}

/** Mistakes per game: a gap of 0.2 a game or more is a change. */
export const MISTAKE_TREND_THRESHOLD = 0.2

/**
 * `rows`: filtered games, newest first. `tracked`: the mistakes of the games that have them recorded (a game the
 * player imported); games of `rows` missing from it are left out of the rates, not counted as clean.
 */
export function mistakeTrends(rows: readonly ProgressGameRow[], tracked: readonly GameMistakes[], window = PROGRESS_WINDOW): MistakeTrend[] {
  const byMatch = new Map(tracked.map((g) => [g.matchId, g]))
  const games = rows.map((r) => byMatch.get(r.matchId)).filter((g): g is GameMistakes => !!g)
  const recent = games.slice(0, window)
  const previous = games.slice(window, window * 2)
  const labels = new Map<string, string>()
  for (const g of games.slice(0, window * 2)) for (const m of g.mistakes) if (!labels.has(m.tagSlug)) labels.set(m.tagSlug, m.label)
  const countIn = (g: GameMistakes, slug: string) => g.mistakes.filter((m) => m.tagSlug === slug).length
  return [...labels.entries()].map(([tagSlug, label]) => {
    const r = recent.map((g) => countIn(g, tagSlug))
    const p = previous.map((g) => countIn(g, tagSlug))
    const perGame = mean(r)
    return {
      tagSlug, label,
      gamesWith: r.filter((c) => c > 0).length,
      games: r.length,
      perGame: perGame == null ? null : round(perGame, 2),
      trend: trendOf(r, p, MISTAKE_TREND_THRESHOLD, false),
      series: games.slice(0, window * 2).map((g) => countIn(g, tagSlug)).reverse(),
    }
  }).sort((a, b) => b.gamesWith - a.gamesWith || (b.perGame ?? 0) - (a.perGame ?? 0) || a.label.localeCompare(b.label))
}

// ── Stats ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface WinSplit { n: number; wins: number; winRate: number | null }

const split = (rs: readonly ProgressGameRow[]): WinSplit => {
  const wins = rs.filter((r) => r.win).length
  return { n: rs.length, wins, winRate: rs.length ? round(wins / rs.length, 3) : null }
}

export const DURATION_BUCKETS = [
  { key: 'under25', fromMin: 0, toMin: 25 },
  { key: '25to32', fromMin: 25, toMin: 32 },
  { key: 'over32', fromMin: 32, toMin: Infinity },
] as const

/** Two games are in a row when the next one ends at most this long after (start of the next included). */
export const STREAK_GAP_MS = 3 * 3600_000

export interface StatsSplits {
  /** Games of the window (the « n = 20 »). */
  n: number
  leadAt15: {
    /** Gold diff at 15:00 above 0 / below 0. */
    ahead: WinSplit
    behind: WinSplit
    /** Exactly even: in neither. */
    even: number
    /** Games without a gold diff (no timeline, under 15 min). */
    unknown: number
  }
  /** One point per game of the window with a gold diff, newest first. */
  points: Array<{ matchId: string; goldDiff15: number; win: boolean; playedAt: number }>
  byDuration: Array<{ key: (typeof DURATION_BUCKETS)[number]['key']; fromMin: number; toMin: number | null } & WinSplit>
  /** Games of the window played right after two losses in a row (gap STREAK_GAP_MS at most each). */
  afterTwoLosses: WinSplit & { matchIds: string[] }
}

/** `rows`: filtered, newest first. The two games before a game of the window may be older than the window. */
export function statsSplits(rows: readonly ProgressGameRow[], window = PROGRESS_WINDOW): StatsSplits {
  const win = rows.slice(0, window)
  const withGold = win.filter((r) => r.goldDiff15 != null)
  const byDuration = DURATION_BUCKETS.map((b) => ({
    key: b.key, fromMin: b.fromMin, toMin: Number.isFinite(b.toMin) ? b.toMin : null,
    ...split(win.filter((r) => r.durationSec / 60 >= b.fromMin && r.durationSec / 60 < b.toMin)),
  }))
  const after: ProgressGameRow[] = []
  for (let i = 0; i < win.length; i++) {
    const a = rows[i + 1]
    const b = rows[i + 2]
    if (!a || !b || a.win || b.win) continue
    const startOf = (r: ProgressGameRow) => r.playedAt - r.durationSec * 1000
    if (startOf(rows[i]) - a.playedAt <= STREAK_GAP_MS && startOf(a) - b.playedAt <= STREAK_GAP_MS) after.push(rows[i])
  }
  return {
    n: win.length,
    leadAt15: {
      ahead: split(withGold.filter((r) => (r.goldDiff15 as number) > 0)),
      behind: split(withGold.filter((r) => (r.goldDiff15 as number) < 0)),
      even: withGold.filter((r) => r.goldDiff15 === 0).length,
      unknown: win.length - withGold.length,
    },
    points: withGold.map((r) => ({ matchId: r.matchId, goldDiff15: r.goldDiff15 as number, win: r.win, playedAt: r.playedAt })),
    byDuration,
    afterTwoLosses: { ...split(after), matchIds: after.map((r) => r.matchId) },
  }
}

// ── Everything one screen asks ───────────────────────────────────────────────────────────────────────────────────

export interface ProgressQuery extends ProgressFilter {
  /** One of the player's accounts; null / absent = all of them. */
  puuid?: string | null
  /** Games per window, 10 to 50 (default 20). The trend reads twice this. */
  window?: number
}

export interface ProgressData {
  window: number
  /** Games of the season that pass the filter and were read (up to 2 windows). */
  games: number
  /** Patches of the season for the filter (counted before the patch filter). */
  patches: Array<{ patch: string; games: number }>
  indicators: IndicatorStat[]
  mistakes: MistakeTrend[]
  stats: StatsSplits
  /** The most recent game of the filter. */
  lastGame: ProgressGameRow | null
  fetchedAt: string
}

export const clampWindow = (w: unknown): number => {
  const n = Math.floor(Number(w))
  return Number.isFinite(n) ? Math.min(50, Math.max(10, n)) : PROGRESS_WINDOW
}

export function buildProgress(rows: readonly ProgressGameRow[], tracked: readonly GameMistakes[], q: ProgressQuery, now = Date.now()): ProgressData {
  const window = q.window == null ? PROGRESS_WINDOW : clampWindow(q.window)
  const all = filterRows(rows, { ...q, patch: null }, now)
  const filtered = q.patch ? all.filter((r) => r.patch === q.patch) : all
  const used = filtered.slice(0, window * 2)
  return {
    window,
    games: used.length,
    patches: patchesOf(all),
    indicators: indicatorStats(used, window),
    mistakes: mistakeTrends(used, tracked, window),
    stats: statsSplits(filtered, window),
    lastGame: used[0] ?? null,
    fetchedAt: new Date(now).toISOString(),
  }
}
