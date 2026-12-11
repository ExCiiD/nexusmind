import { RIOT_LIMITS } from './riotLimits'

/**
 * Time a scout will take, from the Riot requests it needs and the budget the Ascend relay gives one player in the
 * background (decision 12/12/2026: the full scouting shows its estimated time before it starts).
 *
 * The relay (cloudflare/riot-proxy) exposes no budget header: the budget is the one RIOT_LIMITS mirrors from its
 * configuration (wrangler.toml), the same numbers the desktop and web limiters pace themselves on:
 *  - PROXY_BACKGROUND_PER_2_MIN calls per 2 minutes that reach Riot (the player's share of the key, background part);
 *  - PROXY_BACKGROUND_PER_MINUTE calls per minute, the relay's own store hits included;
 *  - PROXY_BACKGROUND_PER_SECOND calls in the same second.
 * Nothing in a game list is known before it is read: a full scout's game count is a typical season (SEASON_GAMES).
 * Pure; tested in tests/scoutEstimateCore.test.ts.
 */

export type ScoutKind = 'light' | 'quick' | 'complete'

export const SCOUT_ESTIMATE = {
  /** Typical ranked games (SoloQ + Flex + Clash) of a scouted player over a season so far. */
  SEASON_GAMES: 350,
  /** Of those, SoloQ (the rest is Flex; Clash is one list page). */
  SOLO_SHARE: 0.75,
  /** Games two scouted teammates share (a flex lobby): read once for the team. */
  SHARED_SHARE: 0.1,
  /** Light scout per player: rank + masteries (+ the account when the puuid is not known yet). */
  LIGHT_PER_PLAYER: 2,
} as const

export interface RelayBudget {
  perSecond: number
  perMinute: number
  perTwoMinutes: number
}

export const RELAY_BACKGROUND_BUDGET: RelayBudget = {
  perSecond: RIOT_LIMITS.PROXY_BACKGROUND_PER_SECOND,
  perMinute: RIOT_LIMITS.PROXY_BACKGROUND_PER_MINUTE,
  perTwoMinutes: RIOT_LIMITS.PROXY_BACKGROUND_PER_2_MIN,
}

/** Season list pages of one player: 100 ids a page, one more page read when a queue fills its last one exactly. */
function listPages(games: number): number {
  const solo = Math.round(games * SCOUT_ESTIMATE.SOLO_SHARE)
  const flex = games - solo
  return Math.floor(solo / 100) + 1 + Math.floor(flex / 100) + 1 + 1 // + Clash
}

/**
 * Riot requests of a scout of `players` players. `unresolved`: players whose puuid is not known yet (one account call
 * each). `seasonGames`: games per player when known (else a typical season).
 */
export function scoutRequests(kind: ScoutKind, players: number, opts: { unresolved?: number; seasonGames?: number } = {}): number {
  const n = Math.max(0, Math.floor(players))
  if (n === 0) return 0
  const accounts = Math.min(n, Math.max(0, Math.floor(opts.unresolved ?? 0)))
  if (kind === 'light') return n * SCOUT_ESTIMATE.LIGHT_PER_PLAYER + accounts
  const games = Math.max(0, Math.round(opts.seasonGames ?? SCOUT_ESTIMATE.SEASON_GAMES))
  const perPlayerGames = kind === 'quick' ? Math.min(RIOT_LIMITS.QUICK_SCOUT_MATCH_COUNT, games) : games
  // The quick scope still lists the whole season (it keeps the most recent games of the list).
  const lists = n * listPages(games)
  const matches = Math.round(n * perPlayerGames * (n > 1 ? 1 - SCOUT_ESTIMATE.SHARED_SHARE : 1))
  return accounts + n /* masteries */ + lists + matches
}

/** Sustained requests per minute one player gets in the background (the 2-minute share is the tighter one). */
export function sustainedPerMinute(budget: RelayBudget = RELAY_BACKGROUND_BUDGET): number {
  return Math.max(0.1, Math.min(budget.perMinute, budget.perTwoMinutes / 2))
}

/**
 * ms to send `requests` requests: the first window's worth goes out at the per-second pace, the rest at the sustained
 * rate. `cachedShare` (0..1): part answered by the relay's store or the local cache (they do not use the 2-minute share).
 */
export function estimateScoutMs(requests: number, opts: { budget?: RelayBudget; cachedShare?: number } = {}): number {
  const budget = opts.budget ?? RELAY_BACKGROUND_BUDGET
  const r = Math.max(0, requests)
  if (r === 0) return 0
  const cached = Math.min(1, Math.max(0, opts.cachedShare ?? 0))
  const toRiot = r * (1 - cached)
  const burst = Math.min(toRiot, budget.perTwoMinutes)
  const burstMs = (burst / Math.max(1, budget.perSecond)) * 1000
  const rest = toRiot - burst
  const riotMs = rest > 0 ? (rest / sustainedPerMinute(budget)) * 60_000 : 0
  // Cached answers still count in the per-minute window.
  const cachedMs = cached > 0 ? ((r * cached) / Math.max(1, budget.perMinute)) * 60_000 : 0
  return Math.round(burstMs + riotMs + cachedMs)
}

/** Requests and time of a scout, in one call (the dialog and the buttons). */
export function scoutEstimate(kind: ScoutKind, players: number, opts: { unresolved?: number; seasonGames?: number; budget?: RelayBudget } = {}): { requests: number; ms: number } {
  const requests = scoutRequests(kind, players, opts)
  return { requests, ms: estimateScoutMs(requests, { budget: opts.budget }) }
}

/**
 * Remaining time of a running full scout: the games left to read at the rate measured so far when there is one
 * (`measuredPerMinute`, the screen measures it after a few games), else at the relay's sustained rate.
 */
export function remainingScoutMs(gamesLeft: number, opts: { measuredPerMinute?: number | null; budget?: RelayBudget } = {}): number {
  const left = Math.max(0, gamesLeft)
  if (left === 0) return 0
  const rate = opts.measuredPerMinute != null && opts.measuredPerMinute > 0 ? opts.measuredPerMinute : sustainedPerMinute(opts.budget)
  return Math.round((left / rate) * 60_000)
}

/** Whole minutes shown (« environ N min »): at least 1. */
export function etaMinutes(ms: number): number {
  return Math.max(1, Math.round(ms / 60_000))
}
