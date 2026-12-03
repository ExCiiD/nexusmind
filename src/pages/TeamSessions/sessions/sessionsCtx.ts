import type { SessionsReview } from '@/lib/sessionsReviewCore'
import type { TeamSessionHistoryPage, TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import type { Moment, MomentKind, SessionsPeriod } from './sessionsView'

export type SessionsTab = 'history' | 'moments' | 'reviews' | 'player'

/** What every tab of « Sessions d'équipe » reads (built once by the page). */
export interface SessionsCtx {
  groupId: string
  me: string | null
  /** Owner, coach, manager, analyst: the staff's actions (selection, « Faire », « + Note », Modifier). */
  isStaff: boolean
  /** Coach or owner: « Ajouter à l'ordre du jour » (Lot 19: the coach writes the follow-up). */
  isCoach: boolean
  canDelete: boolean
  nameOf: (id: string) => string
  /** « Coach », « Mid »… under a note's author. */
  roleOf: (id: string) => string | null
  objectiveLabel: (id: string) => string
  period: SessionsPeriod
  /** The rows of the period, newest first. */
  rows: TeamSessionHistoryRow[]
  page: TeamSessionHistoryPage | null
  listState: 'loading' | 'ready' | 'error' | 'unavailable'
  review: SessionsReview | null
  reviewLoading: boolean
  moments: Moment[]
  /** gameId → recording id on this PC (null: none). */
  recordings: Record<string, string | null>
  /** « Scrim 02/12 » of a session id. */
  sessionShort: (sessionId: string) => string
  rowOf: (sessionId: string) => TeamSessionHistoryRow | null
  /** Opens À revoir on a session (and a game, a kind). */
  openMoments: (patch: { session?: string | null; game?: number | null; player?: string | null; kinds?: MomentKind[] }) => void
  setPeriod: (p: SessionsPeriod) => void
  loadMore: () => void
  loadingMore: boolean
  refresh: () => void
}
