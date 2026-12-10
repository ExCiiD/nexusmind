import type { TeamLabData } from './teamMistakeLabCore'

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
}
