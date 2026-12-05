/** Renderer-side mirror of the shared team-ops tables (E7). Announcements
 *  moved to src/lib/announcements.ts in Phase 2 of the Planning rework
 *  (docs/PLAN_GESTION_EQUIPE.md §9) — Tasks and StaffNotes stay here. */

export type TaskStatus = 'open' | 'done'
/** 05/12 (migration 20261205170000): a POV request (staff → player) or a review request (player → coach). */
export type TaskKind = 'pov_request' | 'review_request'
export interface TaskPayload {
  matchId: string
  /** « Jhin · ADC · 19 nov. » */
  label?: string
  /** A review request: what to review and at which timers, in the player's words. */
  message?: string
  /** A review request: the player who asked. */
  playerId?: string
}

/** A player's YouTube video of one of their games, shared with their staff (share_reviews consent). */
export interface GameVodLink {
  userId: string
  matchId: string
  youtubeVideoId: string
  videoOffsetSec: number | null
}

export interface Task {
  id: string
  groupId: string
  title: string
  assigneeId: string | null
  dueDate: string | null
  status: TaskStatus
  createdBy: string | null // null once the author deleted their account (S19-16 / #33)
  createdAt: string
  updatedAt: string
  /** 05/12: null or absent for an ordinary task (and before the migration). */
  kind?: TaskKind | null
  payload?: TaskPayload | null
  /** When the assignee first opened it (null: never: the Discord bot reminds it after 72 h). */
  openedAt?: string | null
}

export interface NewTaskInput {
  title: string
  assigneeId?: string | null
  dueDate?: string | null
}

export interface StaffNote {
  id: string
  groupId: string
  playerId: string
  body: string
  createdBy: string | null // null once the author deleted their account (S19-16 / #33)
  createdAt: string
  updatedAt: string
}

/**
 * All of this is server-only (no local Prisma data), so desktop and web
 * implement every method the same way — same pattern as devPlan.ts.
 */
export interface TeamOpsApi {
  tasksList: (groupId: string) => Promise<Task[]>
  tasksCreate: (groupId: string, input: NewTaskInput) => Promise<string>
  tasksSetStatus: (id: string, status: TaskStatus) => Promise<void>
  tasksDelete: (id: string) => Promise<void>
  /** 05/12: the staff asks a player for a game's POV on YouTube (a task in the player's list). */
  tasksRequestPov: (groupId: string, playerId: string, req: { matchId: string; label: string }) => Promise<string>
  /** 05/12: a player asks the coach(es) to review a game; answers how many coaches got the task. */
  tasksRequestReview: (groupId: string, req: { matchId: string; label: string; message: string }) => Promise<number>
  /** 05/12: the assignee opened the task (stops the 72 h Discord reminder). */
  tasksMarkOpened: (id: string) => Promise<void>
  /** 05/12: a player's shared game videos, for these matches (staff, or the player). */
  gameVodLinks: (playerId: string, matchIds: string[]) => Promise<GameVodLink[]>

  /** Staff only (RLS-enforced); the player this is about never sees these. */
  staffNotesList: (groupId: string, playerId: string) => Promise<StaffNote[]>
  staffNotesAdd: (groupId: string, playerId: string, body: string) => Promise<void>
  staffNotesDelete: (id: string) => Promise<void>
}
