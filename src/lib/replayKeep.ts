/**
 * 03/12/2026 · « Garder en vidéo avant la mise à jour » (DECISIONS 03/12; electron/main/replayKeep.ts): the replays of
 * the patch that ends, played in the League client and recorded before the update makes them unreadable. Desktop only.
 */
export interface KeepCandidate {
  /** match:<matchId> (the client's Replays folder) or ext:<externalGameId> (an outside series). */
  key: string
  source: 'replays' | 'external'
  matchId: string | null
  externalGameId: string | null
  fileName: string
  gameVersion: string
  durationSec: number
  /** A video of this game exists already (recorded live, or kept from its replay). */
  recorded: boolean
}

export type KeepState = 'pending' | 'running' | 'done' | 'failed' | 'canceled'

export interface ReplayKeepView {
  /** The client's patch, « 16.23 » (null: client closed). */
  clientPatch: string | null
  /** Readable today, not kept yet: the replays of the client's patch. */
  ending: KeepCandidate[]
  /** Older patch, not kept: NO LONGER READABLE by this client (the update happened); nothing can play them again. */
  lost: KeepCandidate[]
  /** The client is downloading an update now: the last moment to keep the replays of clientPatch. */
  updating: boolean
  queue: Array<{
    key: string
    state: KeepState
    attempts: number
    /**
     * Last code: a ReplayWatchCode (in-game, client-closed, patching, busy, old-patch, mismatch, bad-file, pick,
     * no-file-name, failed…) or no-start / recorder / timeout / closed-early / empty-video.
     */
    lastError: string | null
    addedAt: number
    nextAt: number | null
    candidate: KeepCandidate | null
  }>
  /** The replay being kept: waiting for an idle client, launching, recording, saving, or waiting for the player to close it. */
  phase: 'idle' | 'waiting-client' | 'launching' | 'recording' | 'saving' | 'waiting-close'
  /** The replay being recorded (null otherwise): progress = gameTimeSec / durationSec. */
  running: KeepRunning | null
  /** « Pause »: the queue waits where it is; on « Reprendre » the replay that was playing starts again from its start. */
  paused: boolean
  /** « Mettre en pause si je lance une partie »: always on (read-only): a queue, a champion select or a game stops the recording. */
  pausesForGames: true
  /** .rofl of the client's Replays folder already kept as a video (never an outside series' file): may go to the Recycle Bin. */
  trashable: KeepCandidate[]
}

export interface KeepRunning {
  key: string
  /** Epoch ms when its recording started. */
  startedAt: number
  /** Where the replay is (game time, s); null when the window stopped answering. */
  gameTimeSec: number | null
  durationSec: number
}

export interface ReplayKeepApi {
  replayKeepStatus?: () => Promise<ReplayKeepView>
  /** « Relire et enregistrer » these replays (keys from replayKeepStatus); one at a time, in order. */
  replayKeepEnqueue?: (keys: string[]) => Promise<{ queued: number }>
  /** Stops the run: the waiting replays leave it, the one recording stops and its partial video is deleted. */
  replayKeepCancel?: () => Promise<void>
  /** A given-up or canceled replay goes back in the queue. */
  replayKeepRetry?: (key: string) => Promise<void>
  /** « Pause » (true) / « Reprendre » (false). */
  replayKeepSetPaused?: (on: boolean) => Promise<void>
  /**
   * The .rofl of a patch (« 16.23 ») already kept as a video go to the Recycle Bin (not deleted for good). Only files of
   * the Replays folder whose video is still on the disk; an outside series' file is never touched.
   */
  replayKeepTrash?: (patch: string) => Promise<{ trashed: number; skipped: number }>
  /** Pushed on every change of the run. */
  onReplayKeepChanged?: (cb: (view: ReplayKeepView) => void) => () => void
  /** The replay being recorded, every 2 s (progress bar). */
  onReplayKeepProgress?: (cb: (running: KeepRunning) => void) => () => void
}
