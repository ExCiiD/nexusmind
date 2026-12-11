import { isProvisionalMatchId } from './provisionalMatch'

/** Under 5 minutes the game is a remake (same bound as playerProgressCore / recordingCoverage): it never counts. */
export const REMAKE_MAX_SEC = 300

/** The fields of a synced `Game` row these helpers read. Older rows may miss `matchId` or `duration`. */
export interface GameResultFields { matchId?: string | null; duration?: number | null; win?: boolean | null }

/** A remake: a known duration under 5 minutes. */
export function isRemake(g: GameResultFields): boolean {
  return typeof g.duration === 'number' && g.duration > 0 && g.duration < REMAKE_MAX_SEC
}

/**
 * 11/12 (suoma1, « 16 parties, 19 % de winrate ») : a game the detector created as `live_<ms>` and that Riot never
 * returned (customs, match-v5 does not serve them) keeps `win: false` from its creation, a placeholder, not a defeat.
 * Its result is unknown: it counts as a game played, never in a winrate.
 */
export function hasKnownResult(g: GameResultFields): boolean {
  return !isProvisionalMatchId(g.matchId) && !isRemake(g)
}

/** Wins over the games with a known result, rounded percent; null when none. Pure. */
export function knownWinrate(games: readonly GameResultFields[]): { decided: number; wins: number; winrate: number | null } {
  const decided = games.filter(hasKnownResult)
  const wins = decided.filter((g) => g.win === true).length
  return { decided: decided.length, wins, winrate: decided.length > 0 ? Math.round((wins / decided.length) * 100) : null }
}

/** What a view shows for a game: a remake or a custom Riot never returned is neither a win nor a loss. */
export type GameOutcome = 'win' | 'loss' | 'remake' | 'unknown'

export function gameOutcome(g: GameResultFields): GameOutcome {
  if (isRemake(g)) return 'remake'
  if (!hasKnownResult(g)) return 'unknown'
  return g.win === true ? 'win' : 'loss'
}

/** Wins, losses and the games without a result (remakes and unknowns), for the « 3 V · 3 D » lines. Pure. */
export function outcomeCounts(games: readonly GameResultFields[]): { wins: number; losses: number; noResult: number; winrate: number | null } {
  let wins = 0, losses = 0, noResult = 0
  for (const g of games) {
    const o = gameOutcome(g)
    if (o === 'win') wins++
    else if (o === 'loss') losses++
    else noResult++
  }
  return { wins, losses, noResult, winrate: wins + losses > 0 ? Math.round((wins / (wins + losses)) * 100) : null }
}
