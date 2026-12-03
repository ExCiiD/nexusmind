/**
 * 03/12/2026 · a replay launched by Ascend (« Lancer le replay », piste 3, and the « Garder en vidéo » queue) is not a
 * game of the player. The game window answers the Live Client Data API during a replay too (à vérifier sur un vrai
 * client): without this mark, the game detector would start a session, record it as a game and create a provisional
 * game at its end. While the mark is on, index.ts and gameDetector.ts leave the replay alone. It clears itself after
 * 4 h at most (a replay left open, a crash). No I/O.
 */
const MAX_MS = 4 * 60 * 60 * 1000
let since: number | null = null

export function setReplayPlayback(on: boolean, now: number = Date.now()): void {
  since = on ? now : null
}

export function isReplayPlayback(now: number = Date.now()): boolean {
  if (since === null) return false
  if (now - since > MAX_MS) { since = null; return false }
  return true
}
