/**
 * 02/12/2026 (« ajoute la maj automatique sans action manuelle des users »): when a downloaded update may install
 * itself, silently, and what happens after the restart. Pure: no Electron, no IO (autoUpdate.ts does those).
 *
 * Ascend lives in the tray and rarely quits, so installing on quit alone left most users on old versions. A downloaded
 * update now installs by itself (NSIS /S, app relaunched) once nothing would be cut short: no game running or about to
 * start, no recording / encode / upload / minimap read, the user away from the keyboard (or the window hidden), and no
 * unsaved edit open. A failed install never loops: each failure doubles the wait, and after 3 failures for the same
 * version only the install on quit (as before) is left.
 */

/** A check at start-up, then this often (prereleases included). */
export const CHECK_EVERY_MS = 30 * 60_000
/**
 * 02/12/2026 (beta.35, published 08:14:41; the user restarted Ascend at 08:17 because nothing had come, the next
 * periodic check was due at 08:29): the user bringing Ascend to the front checks too, once this long has passed since
 * the last check. GitHub's release feed is read, not its rate-limited API.
 */
export const CHECK_ON_FOCUS_AFTER_MS = 10 * 60_000

/** Should a check run now? Periodic ones at CHECK_EVERY_MS, a window brought to the front after CHECK_ON_FOCUS_AFTER_MS. */
export function shouldCheckNow(lastCheckAtMs: number | null, nowMs: number, why: 'initial' | 'periodic' | 'focus'): boolean {
  if (why === 'initial' || lastCheckAtMs === null) return true
  return nowMs - lastCheckAtMs >= (why === 'focus' ? CHECK_ON_FOCUS_AFTER_MS : CHECK_EVERY_MS - 60_000)
}
/** While an update waits, how often the safe moment is looked for. */
export const SAFE_POLL_MS = 60_000
/** No keyboard / mouse input for this long counts as away (when the window is shown). */
export const IDLE_MIN_SEC = 180
/** Silent installs tried per version before only the install on quit is left. */
export const MAX_SILENT_ATTEMPTS = 3
/** The first retry after a failed install; doubled at each failure. */
export const RETRY_BASE_MS = 30 * 60_000
/** A silent install that has not quit the app after this long failed. */
export const INSTALL_TIMEOUT_MS = 2 * 60_000

/**
 * Cyber U2 (02/12/2026): a downloaded update blocked this long (an edit left open, a job that never ends) is offered
 * to the user: a banner « Mise à jour prête — redémarre quand tu veux » with « Redémarrer ». Never forced.
 */
export const STALE_UPDATE_MS = 24 * 3600_000

/** Should the « restart when you want » banner be shown now (once per session; never while installing)? */
export function shouldOfferManualRestart(downloadedAtMs: number | null, nowMs: number, blockers: readonly string[], alreadyOffered: boolean): boolean {
  return !alreadyOffered && downloadedAtMs !== null && blockers.length > 0 && nowMs - downloadedAtMs >= STALE_UPDATE_MS
}

/**
 * League client phases during which the app must keep running: in queue (a game may pop), ready check, champ select,
 * loading, in game, reconnecting, and the end of game (the app files and analyses the game then).
 */
export const UNSAFE_GAMEFLOW_PHASES: ReadonlySet<string> = new Set([
  'Matchmaking', 'CheckedIntoTournament', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect',
  'WaitingForStats', 'PreEndOfGame', 'EndOfGame',
])

export interface SafetySnapshot {
  /** The live game API answers (gameDetector). */
  inGame: boolean
  /** The League client's gameflow phase, null when the client is closed or silent. */
  gameflowPhase: string | null
  /** A capture is running. */
  recording: boolean
  /** A capture is being finalised (stop, remux). */
  finalizing: boolean
  /** Work still running (busyWork.ts labels: ffmpeg, youtube upload, minimap read…). */
  busy: readonly string[]
  /** Seconds since the last keyboard / mouse input on this PC. */
  idleSec: number
  /** The window is on screen (shown and not minimised). */
  windowShown: boolean
  /** What the renderer reports open and unsaved (review notes, an edited field…), null when nothing. */
  unsavedEdit: string | null
}

/** Why the update must wait now (empty: it may install). */
export function installBlockers(s: SafetySnapshot): string[] {
  const out: string[] = []
  if (s.inGame) out.push('game running')
  if (s.gameflowPhase && UNSAFE_GAMEFLOW_PHASES.has(s.gameflowPhase)) out.push(`client phase ${s.gameflowPhase}`)
  if (s.recording) out.push('recording')
  if (s.finalizing) out.push('recording finalising')
  for (const b of s.busy) out.push(b)
  if (s.unsavedEdit) out.push(`unsaved: ${s.unsavedEdit}`)
  if (s.windowShown && s.idleSec < IDLE_MIN_SEC) out.push('user active')
  return out
}

/** Written just before a silent install, read at the next start-up. */
export interface RestartMarker {
  fromVersion: string
  toVersion: string
  /** The window was hidden (tray): the relaunched app stays in the tray. */
  hidden: boolean
  /** The window was minimised: the relaunched app comes back minimised. */
  minimized: boolean
  /** When the install was started (ms). */
  at: number
  /** Failed silent installs of `toVersion` before this one. */
  failures: number
}

/** Parses a stored marker; null when absent or not one. */
export function parseMarker(raw: unknown): RestartMarker | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  const ver = (v: unknown) => typeof v === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,6}(-[0-9A-Za-z.-]{1,40})?$/.test(v)
  if (!ver(m.fromVersion) || !ver(m.toVersion)) return null
  if (typeof m.at !== 'number' || !Number.isFinite(m.at)) return null
  const failures = typeof m.failures === 'number' && Number.isInteger(m.failures) && m.failures >= 0 ? Math.min(m.failures, 99) : 0
  return { fromVersion: m.fromVersion as string, toVersion: m.toVersion as string, hidden: m.hidden === true, minimized: m.minimized === true, at: m.at, failures }
}

/** The marker for an install about to start: the failure count carries over for the same version only. */
export function markerForAttempt(
  prev: RestartMarker | null, fromVersion: string, toVersion: string, view: 'tray' | 'minimized' | 'window', now: number,
): RestartMarker {
  return {
    fromVersion, toVersion, hidden: view === 'tray', minimized: view === 'minimized', at: now,
    failures: prev && prev.toVersion === toVersion ? prev.failures : 0,
  }
}

export type StartupOutcome =
  | { kind: 'none' }
  /** The update installed: show « Ascend est à jour », drop the marker. */
  | { kind: 'updated'; version: string; hidden: boolean; minimized: boolean }
  /** Still the old version: the install failed; keep the marker with one more failure (no immediate retry). */
  | { kind: 'failed'; marker: RestartMarker; hidden: boolean; minimized: boolean }

/** What the start-up after a silent install means. */
export function startupOutcome(marker: RestartMarker | null, currentVersion: string): StartupOutcome {
  if (!marker) return { kind: 'none' }
  if (currentVersion === marker.toVersion) return { kind: 'updated', version: currentVersion, hidden: marker.hidden, minimized: marker.minimized }
  if (currentVersion === marker.fromVersion) {
    return { kind: 'failed', marker: { ...marker, failures: marker.failures + 1, hidden: false, minimized: false }, hidden: marker.hidden, minimized: marker.minimized }
  }
  // Another version (installed by hand meanwhile): the marker is stale.
  return { kind: 'none' }
}

/** May a silent install of `toVersion` be tried now (no loop after failures)? */
export function mayAttemptSilentInstall(marker: RestartMarker | null, toVersion: string, now: number): boolean {
  if (!marker || marker.toVersion !== toVersion || marker.failures === 0) return true
  if (marker.failures >= MAX_SILENT_ATTEMPTS) return false
  return now - marker.at >= RETRY_BASE_MS * 2 ** (marker.failures - 1)
}

/** The release page shown by « Voir les nouveautés » (a fixed GitHub URL; the version is checked). */
export function releaseNotesUrl(version: string): string | null {
  return /^\d{1,4}\.\d{1,4}\.\d{1,6}(-[0-9A-Za-z.-]{1,40})?$/.test(version)
    ? `https://github.com/ExCiiD/nexusmind/releases/tag/v${version}`
    : null
}
