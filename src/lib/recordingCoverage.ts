/**
 * 29/11/2026 (user: "some games are not recorded properly", a 0:08 video for a 24 min game): a recording that covers
 * much less than its game is said so in the player, instead of an 8 s video looking like the replay.
 * Short games (remakes, early FF under 5 min) are never flagged.
 */
export const MIN_GAME_SEC = 300
export const MIN_COVERAGE = 0.5

export function isTruncatedRecording(videoSec: number | null | undefined, gameSec: number | null | undefined): boolean {
  if (!videoSec || !gameSec || !Number.isFinite(videoSec) || !Number.isFinite(gameSec)) return false
  return gameSec >= MIN_GAME_SEC && videoSec < gameSec * MIN_COVERAGE
}

/** `m:ss` (or `h:mm:ss`) for the notice. */
export function clockOf(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}
