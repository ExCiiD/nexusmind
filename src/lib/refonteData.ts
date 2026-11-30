/**
 * window.api of the v2 redesign data (docs/contracts/refonte-v2-data.md), the same on the desktop and the web.
 * lookupRiotAccount (onboarding) is declared in ipc.ts next to connectRiot.
 */
import type { ProgressData, ProgressQuery } from './playerProgressCore'
import type { NextScrimAvailability, ReviewStreak } from './dashboardExtrasCore'
import type { LobbyForm } from './lobbyFormCore'
import type { TeamHome } from './teamHomeData'
import type { StatsNight, StatsNightQuery } from './statsNightCore'
import type { SessionUnitSummary } from './sessionUnitsCore'

export interface RefonteDataApi {
  /** « Ta base », trends (indicators and mistakes), Stats splits, patches. Current season, ranked solo and flex. */
  progressGet: (query?: ProgressQuery) => Promise<ProgressData>
  /** The next scrim or tournament game of the group within 14 days and who can play it. null when none is planned. */
  dashboardNextScrim: (groupId: string) => Promise<NextScrimAvailability | null>
  /** Weeks in a row with 3 complete reviews or more. */
  reviewStreakGet: () => Promise<ReviewStreak>
  /** Team Lobby: per player (members and guests) champions, last 5 results and KDA in the team's games, and the team's form. */
  lobbyFormGet: (groupId: string, opts?: { refresh?: boolean }) => Promise<LobbyForm>
  /** Web home: the team's last 10 games together and its costliest recurring mistake (gold once synced, else frequency). */
  teamHomeGet: (groupId: string, opts?: { refresh?: boolean }) => Promise<TeamHome>
  /** « Stats nuit »: pool, roles, time, sitting length, duo and team synergy, objectives per week. Current season. */
  statsNightGet: (query?: StatsNightQuery) => Promise<StatsNight>
  /**
   * 30/11 (docs/DECISIONS.md « Historique : parties et sessions fusionnées »): the sessions as they count everywhere,
   * the day sessions of the games played outside any session included (sessionUnitsCore.ts). Null when signed out.
   */
  sessionsSummary: () => Promise<SessionUnitSummary | null>
}
