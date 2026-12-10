/**
 * A player sends a review to their coach (10/12/2026, DECISIONS 10/12 « Envoyer une review au coach », migration
 * 20261210214500_shared_reviews.sql). Renderer-side types and the API both platforms implement the same way
 * (src/lib/sharedReviewsDb.ts on the desktop main process and on the web).
 */

/** An external review (YouTube video) or one of the player's games reviewed in Ascend. */
export type SharedReviewSource = 'external' | 'game'

/** One timeline note as the coach receives it: its label (game or video clock), text, video second and kind. */
export interface SharedReviewNote {
  time: string
  note: string
  /** The YouTube video's second the note seeks to; absent when the player's note had none. */
  sec?: number
  kind?: 'moment' | 'mistake'
}

/** A few display facts of the game (never the recording). */
export interface SharedReviewMeta {
  champion?: string
  opponentChampion?: string
  role?: string
  win?: boolean
  kills?: number
  deaths?: number
  assists?: number
  durationSec?: number
  gameEndAt?: string
}

export interface SharedReviewInput {
  groupId: string
  /** One of my open tasks of that group, which the review completes; null sends it directly. */
  taskId: string | null
  source: SharedReviewSource
  /** The local review's id (external) or the game's id (game): sending it again updates the same shared review. */
  localRef: string
  title: string
  youtubeVideoId: string
  videoStart: number | null
  notes: SharedReviewNote[]
  analysis: string
  matchId: string | null
  meta: SharedReviewMeta | null
}

export interface SharedReview {
  id: string
  groupId: string
  senderId: string
  source: SharedReviewSource
  localRef: string
  title: string
  youtubeVideoId: string
  videoStart: number | null
  notes: SharedReviewNote[]
  analysis: string
  matchId: string | null
  meta: SharedReviewMeta | null
  taskId: string | null
  createdAt: string
  updatedAt: string
}

export interface ShareReviewResult {
  id: string
  /** false: an earlier send of the same review was updated. */
  created: boolean
  taskDone: boolean
  /** How many staff members were told. */
  notified: number
}

/** 10/12: a staff member's own timed note on a shared review (the sender sees it at once). */
export interface SharedReviewCoachNote {
  id: string
  reviewId: string
  authorId: string
  /** The YouTube video's second. */
  sec: number
  kind: 'moment' | 'mistake' | null
  note: string
  createdAt: string
  updatedAt: string
}

export interface CoachNoteInput { sec: number; kind: 'moment' | 'mistake' | null; note: string }

export interface SharedReviewsApi {
  /** The coach notes of these shared reviews (who reads the review reads them). */
  sharedReviewNotes: (reviewIds: string[]) => Promise<SharedReviewCoachNote[]>
  /** The staff adds a note; the sender is told. */
  sharedReviewNoteAdd: (reviewId: string, input: CoachNoteInput) => Promise<string>
  /** The author edits / deletes their own note. */
  sharedReviewNoteUpdate: (id: string, input: CoachNoteInput) => Promise<void>
  sharedReviewNoteDelete: (id: string) => Promise<void>
  /** Sends (or sends again) a review to the group's coach, optionally completing one of my open tasks. */
  sharedReviewSend: (input: SharedReviewInput) => Promise<ShareReviewResult>
  /** The group's shared reviews I may read: all of them for the staff, mine for a player. Newest first. */
  sharedReviewsList: (groupId: string) => Promise<SharedReview[]>
  /** My sends of one local review (every group), to show « Envoyée » and take it back. */
  sharedReviewsMine: (source: SharedReviewSource, localRef: string) => Promise<Array<Pick<SharedReview, 'id' | 'groupId' | 'taskId' | 'updatedAt'>>>
  /** Takes a review back (its task opens again). */
  sharedReviewUnshare: (id: string) => Promise<void>
}
