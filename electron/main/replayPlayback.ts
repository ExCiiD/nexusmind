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

/**
 * Cyber R1 (05/12): the client phases of a real game (a replay never goes through them). Seen while the mark is on, the
 * mark goes at once, so the game is detected and recorded as usual.
 */
export const REAL_GAME_PHASES: readonly string[] = ['ChampSelect', 'GameStart', 'InProgress']

/** Clears the mark when `phase` is one of a real game; true when it did (or the mark was already off and the phase is a game's). */
export function clearReplayPlaybackOnPhase(phase: string | null | undefined): boolean {
  if (!phase || !REAL_GAME_PHASES.includes(phase)) return false
  since = null
  return true
}

/**
 * Cyber R3 (05/12): what an error may say in a log: its code (ENOENT, EACCES…) or its name, never its message (a
 * message often holds a full path, so the Windows user name).
 */
export function errorCode(err: unknown): string {
  const e = err as { code?: unknown; name?: unknown } | null
  if (e && typeof e.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(e.code)) return e.code
  if (e && typeof e.name === 'string' && /^[A-Za-z]{1,40}$/.test(e.name)) return e.name
  return 'error'
}
