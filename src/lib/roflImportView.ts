/**
 * 30/11/2026: when the review offers « Importer le replay (.rofl) »: the game still has its provisional `live_…` id after
 * the post-game Riot lookup gave up (its budget is ~4.5 min, postGameTimingCore.ts), so 6 minutes after the game end.
 */
export const RIOT_LOOKUP_GRACE_MS = 6 * 60_000

export function isRiotNotFound(game: { matchId?: string | null; gameEndAt?: string | Date | null }, now = Date.now()): boolean {
  if (!game.matchId?.startsWith('live_')) return false
  const end = game.gameEndAt ? new Date(game.gameEndAt).getTime() : NaN
  return Number.isFinite(end) && now - end >= RIOT_LOOKUP_GRACE_MS
}
