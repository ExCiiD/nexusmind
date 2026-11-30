/**
 * A game that just ended is created at once with `matchId = live_<detected start ms>` (gameDetector.ts), then gets
 * its real Riot match id (SG2_123…) when the post-game lookup finds the match. Until then there is no Riot data to
 * load for it: callers wait for `game:updated` instead of asking Riot with this id.
 */
export const PROVISIONAL_MATCH_PREFIX = 'live_'

export function isProvisionalMatchId(matchId: string | null | undefined): boolean {
  return typeof matchId === 'string' && matchId.startsWith(PROVISIONAL_MATCH_PREFIX)
}
