import type { SessionPov, SessionPovConsent } from './sessionPovsCore'

export type { SessionPov, SessionPovConsent } from './sessionPovsCore'
export { povEmbedUrl, povStartSec, povWatchUrl } from './sessionPovsCore'

/**
 * 03/12/2026 · POV of the team session games (src/lib/sessionPovsCore.ts): window.api, desktop and web alike.
 * The consent is per group, off by default, with the sound on by default (DECISIONS 03/12).
 */
export interface SessionPovsApi {
  povConsentGet: (groupId: string) => Promise<SessionPovConsent>
  povConsentSet: (groupId: string, patch: Partial<SessionPovConsent>) => Promise<void>
  /** The POV of a session's games I may read (staff: all; a player: their own). */
  povsOfSession: (sessionId: string) => Promise<SessionPov[]>
  /** Takes my POV off a session game (the video stays on my channel). */
  povDeleteMine: (sessionGameId: string) => Promise<void>
}
