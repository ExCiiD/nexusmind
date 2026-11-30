/**
 * 29/11/2026, faster post-game data: the timeline of the game that just ended is asked for as soon as its match is
 * found (gameDetector's enrich), in parallel with saving the match and updating the game, instead of after them in the
 * post-game analysis. Same request, same data, started a few hundred ms to seconds earlier.
 *
 * One request per match: a second caller (the analysis through ensureMatchCache, the review page opening meanwhile)
 * gets the same promise. The result stays here a short while after it settles, so a caller that arrives a little late
 * still reuses it; ensureMatchCache stores it as usual.
 */
import { getMatchTimeline } from './riotClient'

export const KEEP_MS = 2 * 60_000

export function createTimelinePrefetcher(fetcher: (matchId: string, platform: string) => Promise<unknown>, keepMs = KEEP_MS) {
  const entries = new Map<string, Promise<unknown | null>>()
  return {
    /** Starts the request (or returns the one already running). Resolves null on failure, never rejects. */
    prefetch(matchId: string, platform: string): Promise<unknown | null> {
      const hit = entries.get(matchId)
      if (hit) return hit
      // Started on the next tick so a fetcher that throws at once is a failure like any other.
      const p = Promise.resolve().then(() => fetcher(matchId, platform))
        .then((t) => t ?? null)
        .catch((err) => {
          console.warn('[timeline] prefetch failed:', (err as Error)?.message ?? err)
          // A failure is not kept: the next caller asks Riot itself.
          entries.delete(matchId)
          return null
        })
      entries.set(matchId, p)
      void p.then(() => { setTimeout(() => { if (entries.get(matchId) === p) entries.delete(matchId) }, keepMs).unref?.() })
      return p
    },
    /** The request started for this match, if any (running or settled a moment ago). */
    pending(matchId: string): Promise<unknown | null> | undefined {
      return entries.get(matchId)
    },
  }
}

// Looked up at call time (tests mock riotClient without it).
const shared = createTimelinePrefetcher((matchId, platform) => getMatchTimeline(matchId, platform))
export const prefetchTimeline = shared.prefetch
export const pendingTimeline = shared.pending
