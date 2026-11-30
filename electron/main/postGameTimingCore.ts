/**
 * Timing of the Riot lookup of the game that just ended (gameDetector.ts enrichWithMatchApi). Pure, no IO.
 *
 * 29/11/2026: the lookup starts at game end (it used to start after the ~40 s video finalisation) and its first tries
 * come sooner: on the user's games the match was out 13-19 s after the nexus fell. A try before the match is out costs
 * one 404 (one more match-id list per account without the game log), no data is ever fetched twice. The total budget
 * stays ~270 s for a slow Riot publication (quick FF).
 */
export const ENRICH_DELAYS_MS: readonly number[] = [4_000, 4_000, 5_000, 7_000, 10_000, 15_000, 20_000, 30_000, 45_000, 60_000, 75_000]

/** Time from the start of the lookup to each try, in ms. */
export function enrichTryTimesMs(delays: readonly number[] = ENRICH_DELAYS_MS): number[] {
  let t = 0
  return delays.map((d) => (t += d))
}
