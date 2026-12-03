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
}

export interface ReplayKeepApi {
  replayKeepStatus?: () => Promise<ReplayKeepView>
  /** « Relire et enregistrer » these replays (keys from replayKeepStatus); one at a time, in order. */
  replayKeepEnqueue?: (keys: string[]) => Promise<{ queued: number }>
  /** Stops the run: the waiting replays leave it, the one recording stops and its partial video is deleted. */
  replayKeepCancel?: () => Promise<void>
  /** A given-up or canceled replay goes back in the queue. */
  replayKeepRetry?: (key: string) => Promise<void>
  /** Pushed on every change of the run. */
  onReplayKeepChanged?: (cb: (view: ReplayKeepView) => void) => () => void
}
