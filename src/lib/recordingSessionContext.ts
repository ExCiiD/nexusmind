/** 05/12: the sessions a recorded game belongs to (electron/main/ipc/recordingContext.ipc.ts answers it). */
export interface RecordingSessionContext {
  /** The local solo session holding the game, and the game's number in it. */
  solo: { sessionId: string; date: string; gameNumber: number; games: number; auto: boolean } | null
  /** Each team session of my groups holding the same Riot match: its calendar event's title and kind, and the game's number. */
  team: Array<{ sessionId: string; title: string | null; kind: string | null; date: string | null; gameNumber: number; games: number }>
}
