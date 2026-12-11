import type { DetectionVerdict, TeamLabData } from './teamMistakeLabCore'

export type { TeamLabData } from './teamMistakeLabCore'

/**
 * 05/12/2026 · Team Mistake Lab (src/lib/teamMistakeLabCore.ts): window.api, desktop and web alike.
 * The desktop also sends this PC's team games (teamLabSync); the web only reads.
 */
export interface TeamMistakeLabApi {
  /** The group's Lab over the last `days` (roster players and staff; see the migration 20261205230000). */
  teamLabLoad: (groupId: string, days: number) => Promise<TeamLabData>
  /** Sends this PC's team games of the group now (desktop; the web answers 0). */
  teamLabSync: (groupId: string) => Promise<{ sent: number }>
  /** 11/12: my verdict on a mistake a teammate's app detected for me (or on the whole game). */
  teamLabReview?: (groupId: string, matchId: string, slug: string | null, gameTimeSec: number | null, verdict: DetectionVerdict) => Promise<number>
  /** 11/12: whether my teammates may detect my mistakes (null: the server has no such setting yet). */
  teamLabPeerGet?: () => Promise<boolean | null>
  /** 11/12: allow or refuse it; refusing deletes the detections made for me. */
  teamLabPeerSet?: (allow: boolean) => Promise<boolean>
}
