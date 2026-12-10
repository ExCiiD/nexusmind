/**
 * 10/12/2026 · Team .rofl replays on the session sheet (electron/main/teamRofl.ts does the I/O). Pure renderer rules:
 * what each game's chip says, what a launch code tells the coach, and the « Enregistrer ta review ? » choice.
 */

export type RoflPlayState = 'playable' | 'old-patch' | 'unknown-client'

export interface SessionRoflView { sessionGameId: string; patch: string; sizeMb: number; state: RoflPlayState; createdAt: string }
export interface SessionRofls { rofls: SessionRoflView[]; clientPatch: string | null; autoDownload: boolean }
export interface ReviewDisplay { id: string; label: string; width: number; height: number; primary: boolean }

export type TeamRoflLaunchCode =
  | 'ok' | 'pick' | 'no-file-name' | 'client-closed' | 'in-game' | 'patching' | 'old-patch' | 'no-replay-dir'
  | 'canceled' | 'mismatch' | 'bad-file' | 'exists' | 'busy' | 'too-soon' | 'refused' | 'failed'
  | 'no-replay' | 'download-failed' | 'hash' | 'size' | 'version'

/** One game's chip: its replay, or why there is none yet. */
export type ReplayChip =
  | { kind: 'playable'; patch: string }
  | { kind: 'old-patch'; patch: string }
  | { kind: 'unknown-client'; patch: string }
  | { kind: 'waiting' }

/** A game without a replay is « waiting » for 3 days (the responsible's app downloads it), then has no chip at all. */
export function replayChipOf(gameId: string, list: SessionRoflView[], gameCreatedAt: string | null, now: number): ReplayChip | null {
  const r = list.find((x) => x.sessionGameId === gameId)
  if (r) return { kind: r.state, patch: r.patch }
  const created = gameCreatedAt ? Date.parse(gameCreatedAt) : NaN
  if (Number.isFinite(created) && now - created > 3 * 24 * 3600_000) return null
  return { kind: 'waiting' }
}

/** The i18n key of a launch result (teamRofl.launch.*): every code the main process can return has one. */
export function launchMessageKey(code: TeamRoflLaunchCode): string {
  switch (code) {
    case 'ok': return 'teamRofl.launch.ok'
    case 'client-closed': case 'no-replay-dir': return 'teamRofl.launch.noGame'
    case 'in-game': return 'teamRofl.launch.inGame'
    case 'patching': return 'teamRofl.launch.patching'
    case 'old-patch': case 'version': return 'teamRofl.launch.oldPatch'
    case 'busy': case 'too-soon': return 'teamRofl.launch.busy'
    case 'no-replay': return 'teamRofl.launch.noReplay'
    case 'download-failed': return 'teamRofl.launch.downloadFailed'
    case 'hash': case 'size': case 'bad-file': case 'mismatch': return 'teamRofl.launch.badFile'
    default: return 'teamRofl.launch.failed'
  }
}

/** The display picked first in the prompt: the one chosen last time if still there, else the primary, else the first. */
export function defaultDisplay(displays: ReviewDisplay[], remembered: string | null): string | null {
  if (remembered && displays.some((d) => d.id === remembered)) return remembered
  return displays.find((d) => d.primary)?.id ?? displays[0]?.id ?? null
}

/** What « Lancer le replay » does after the prompt. */
export type ReviewChoice = { record: false } | { record: true; displayId: string; desktopAudio: boolean }

/**
 * Cyber (10/12): the PC's sound holds the replay's sound but also the voices of a Discord call, so it is recorded only
 * when the coach chose « Micro + son du PC »; the default is the mic only.
 */
export function reviewChoice(record: boolean, displayId: string | null, canRecord: boolean, withPcSound = false): ReviewChoice {
  return record && canRecord && displayId ? { record: true, displayId, desktopAudio: withPcSound } : { record: false }
}

/** The game's review already holds a recording: recording again replaces it on the sheet (one per-game review). */
export function replacesRecording(review: { recordingLocalPath: string | null } | null): boolean {
  return !!review?.recordingLocalPath
}

/** « 03:12 » / « 1:04:09 » for the recording bar. */
export function elapsedLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
}

/** Recording time without the paused spans. */
export function recordedMs(startedAt: number, pauses: Array<{ from: number; to: number | null }>, now: number): number {
  const paused = pauses.reduce((n, p) => n + Math.max(0, (p.to ?? now) - p.from), 0)
  return Math.max(0, now - startedAt - paused)
}
