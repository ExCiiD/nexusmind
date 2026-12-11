/**
 * Features coded but not shipped yet (user decision 03/12/2026, release beta.36 « sans la lecture replay et la
 * sauvegarde patch »). 05/12: both ON for the beta.37 (Chief, after Cyber R1-R3), which ships only after the user's
 * test on a real client (docs/prod/TEST_REPLAY_CLIENT_03-12.md). Off = no IPC handler registered, nothing exposed by the preload, no button: the code stays for a
 * later release. Read by the main process, the preload and the renderer.
 */

/** « Lancer le replay » of an imported .rofl in League's own replay player (replayWatch.ts, external:watch). */
export const REPLAY_LAUNCH_ENABLED = true

/** « Garder en vidéo avant la mise à jour » (replayKeep.ts): replays of the ending patch recorded as videos. */
export const REPLAY_KEEP_ENABLED = true

/**
 * 12/12/2026 (docs/DECISIONS.md, « scouting léger par défaut, laisse une option "full scouting" et donne le temps
 * estimée »): while the Riot key is a Personal one (100 requests / 2 min for the whole app), a scout reads ranks and
 * masteries only (2-3 requests per player); the full scout (whole season, game by game) is a secondary button that
 * shows its estimated time. The day the production key arrives: set this to false (and raise the relay's limits and
 * RIOT_LIMITS), the scout buttons then go back to the full scout with its scope dialog.
 */
export const LIGHT_SCOUT_DEFAULT = true

/**
 * 03/12/2026 · testing a feature on one's own PC before its release (docs/prod/TEST_REPLAY_CLIENT_03-12.md): the
 * environment variable ASCEND_FEATURES (« replay-launch,replay-keep ») turns these on, read by the main process and the
 * preload at start-up. Unset, nothing changes: the constants above decide. Unknown names are ignored. The renderer never
 * reads it: it shows a button when the preload exposes its method.
 */
export type Feature = 'replay-launch' | 'replay-keep'
const FEATURES: readonly Feature[] = ['replay-launch', 'replay-keep']

export function featuresFromEnv(raw: string | null | undefined): Set<Feature> {
  const out = new Set<Feature>()
  for (const part of String(raw ?? '').split(',')) {
    const f = part.trim().toLowerCase()
    if ((FEATURES as readonly string[]).includes(f)) out.add(f as Feature)
  }
  return out
}

/** ASCEND_FEATURES of this process (main or preload); undefined in the renderer or when unset. */
function envFeatures(): string | undefined {
  try { return typeof process !== 'undefined' ? process.env?.ASCEND_FEATURES : undefined } catch { return undefined }
}

/** « Lancer le replay »: shipped, or turned on locally by ASCEND_FEATURES. */
export const replayLaunchOn = (raw: string | null | undefined = envFeatures()): boolean => REPLAY_LAUNCH_ENABLED || featuresFromEnv(raw).has('replay-launch')
/** « Garder en vidéo »: shipped, or turned on locally by ASCEND_FEATURES. */
export const replayKeepOn = (raw: string | null | undefined = envFeatures()): boolean => REPLAY_KEEP_ENABLED || featuresFromEnv(raw).has('replay-keep')
