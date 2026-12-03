/**
 * Features coded but not shipped yet (user decision 03/12/2026, release beta.36 « sans la lecture replay et la
 * sauvegarde patch »). Off = no IPC handler registered, nothing exposed by the preload, no button: the code stays for a
 * later release. Read by the main process, the preload and the renderer.
 */

/** « Lancer le replay » of an imported .rofl in League's own replay player (replayWatch.ts, external:watch). */
export const REPLAY_LAUNCH_ENABLED = false

/** « Garder en vidéo avant la mise à jour » (replayKeep.ts): replays of the ending patch recorded as videos. */
export const REPLAY_KEEP_ENABLED = false
