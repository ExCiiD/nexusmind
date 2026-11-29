/**
 * Review partielle et review complète (DECISIONS 29/11/2026). Pure, tested (tests/unit/reviewStatusCore.test.ts).
 *
 * Each game has a review level computed from what the player really did:
 * - `complete`: at least one action on the game: answered or dismissed a micro-review moment, added / removed /
 *   retagged a mistake, ticked an objective (saved review), wrote a note (review, player note). Stamped on the game
 *   as `Game.reviewActionAt` (electron/main/reviewProgress.ts), and caught up from the existing data at launch.
 * - `partial`: the game's video played for at least 60 s (cumulated playback, `Game.watchedSec`), with no action.
 *   Games reviewed with the « Review courte » of 20/11 by watching (status `reviewed`, no action) are partial too.
 * - `none`: neither.
 *
 * A partial or complete game leaves « reviews en attente » (its `reviewStatus` becomes `reviewed`). The review rate
 * counts a complete game for 1 and a partial one for 0.5.
 */
import { addWatched } from './shortReview'

export type ReviewLevel = 'none' | 'partial' | 'complete'

/** Cumulated seconds of the game's video played for a partial review. */
export const PARTIAL_REVIEW_WATCH_SEC = 60
/** The player sends the played time to the main process by batches of this many seconds (and when it closes). */
export const WATCH_FLUSH_SEC = 10
/** One batch never adds more than this (a 10 s batch at 4x speed is 40 s of video). */
export const MAX_WATCH_BATCH_SEC = 120
/** Cap of the stored total, far above any game. */
export const MAX_WATCHED_SEC = 6 * 3600
/** Weight of a partial review in the review rate. */
export const PARTIAL_REVIEW_WEIGHT = 0.5

/** What the level is read from: columns of the Game row (+ whether it has a Review row). */
export interface ReviewLevelInput {
  reviewActionAt?: Date | string | null
  watchedSec?: number | null
  reviewStatus?: string | null
  /** The game has a Review row (saved review form: objectives ticked, notes). */
  hasReview?: boolean
}

export function reviewLevelOf(g: ReviewLevelInput): ReviewLevel {
  if (g.reviewActionAt || g.hasReview) return 'complete'
  if ((g.watchedSec ?? 0) >= PARTIAL_REVIEW_WATCH_SEC) return 'partial'
  // « Review courte » by watching (20/11/2026): reviewed with no action on record.
  if (g.reviewStatus === 'reviewed') return 'partial'
  return 'none'
}

/** A game still « en attente de review »: no partial nor complete review. */
export const isReviewPending = (g: ReviewLevelInput): boolean => reviewLevelOf(g) === 'none'

/** Counts of the existing data that prove a complete review (catch-up of the games already played). */
export interface ReviewEvidence {
  hasReview: boolean
  /** MicroReviewAnswer rows (answered or dismissed moments) */
  microReviewAnswers: number
  /** Mistakes the player added (autoDetected = false: manual, micro-review, retagged, confirmed) */
  manualMistakes: number
  /** MistakeCorrection rows (removed or retagged detected mistakes) */
  mistakeCorrections: number
  /** IgnoredMistake rows (detected mistakes the player removed) */
  ignoredMistakes: number
  /** Notes taken in the player (bookmarks of the note colour) on the game's recording */
  noteBookmarks: number
}

export function hasCompleteEvidence(e: Partial<ReviewEvidence>): boolean {
  return !!e.hasReview || (e.microReviewAnswers ?? 0) > 0 || (e.manualMistakes ?? 0) > 0 ||
    (e.mistakeCorrections ?? 0) > 0 || (e.ignoredMistakes ?? 0) > 0 || (e.noteBookmarks ?? 0) > 0
}

/**
 * The `reviewStatus` a game should carry for its level. A reviewed level always gives `reviewed` (out of the pending
 * list, also when it was postponed with `to_be_reviewed`). With no review, a `reviewed` status goes back to `pending`
 * (after the review is deleted) and the other statuses stay.
 */
export function reviewStatusFor(current: string, level: ReviewLevel): string {
  if (level !== 'none') return 'reviewed'
  return current === 'reviewed' ? 'pending' : current
}

/** Played seconds after a batch: positive, bounded batch, capped total. */
export function addWatchBatch(total: number, batchSec: number): number {
  if (!Number.isFinite(batchSec) || batchSec <= 0) return total
  const add = Math.min(batchSec, MAX_WATCH_BATCH_SEC)
  return Math.min(MAX_WATCHED_SEC, Math.max(0, total || 0) + add)
}

export interface ReviewRateSummary {
  total: number
  complete: number
  partial: number
  none: number
  /** complete + 0.5 × partial */
  score: number
  /** score / total, 0..1; null with no game */
  rate: number | null
  /** rate in whole percent; null with no game */
  ratePct: number | null
}

export function reviewRateSummary(levels: ReviewLevel[]): ReviewRateSummary {
  let complete = 0
  let partial = 0
  for (const l of levels) {
    if (l === 'complete') complete++
    else if (l === 'partial') partial++
  }
  const total = levels.length
  const score = complete + PARTIAL_REVIEW_WEIGHT * partial
  const rate = total ? score / total : null
  return { total, complete, partial, none: total - complete - partial, score, rate, ratePct: rate == null ? null : Math.round(rate * 100) }
}

/**
 * Played time of a <video>, for the batches sent to the main process. Only real playback counts: a paused video,
 * a seek or a rewind add nothing (see addWatched).
 */
export class WatchAccumulator {
  private prev: number | null = null
  private unsent = 0
  total = 0

  /** A `timeupdate`: the video's current time, and whether it is paused. */
  onTime(currentTime: number, paused: boolean): void {
    const before = this.total
    this.total = addWatched(this.total, paused ? null : this.prev, currentTime)
    this.unsent += this.total - before
    this.prev = currentTime
  }

  /** A `seeked` or a `pause`: the next update starts from here. */
  reset(currentTime: number | null): void { this.prev = currentTime }

  get pending(): number { return this.unsent }

  /** A batch is due. */
  due(batchSec = WATCH_FLUSH_SEC): boolean { return this.unsent >= batchSec }

  /** Takes the unsent seconds (0 when nothing to send). */
  take(): number {
    const s = this.unsent
    this.unsent = 0
    return s
  }

  /** Puts back a batch that could not be sent. */
  restore(sec: number): void { if (sec > 0) this.unsent += sec }
}

/** What the main process returns for one game (IPC review-progress:*, docs/contracts/review-progress.md). */
export interface GameReviewProgress {
  gameId: string
  reviewLevel: ReviewLevel
  watchedSec: number
  reviewActionAt: string | null
  reviewStatus: string
}

/** Which games the review rate covers (all fields optional, combined). */
export interface ReviewRateScope {
  /** Only these games */
  gameIds?: string[]
  /** Only the games of this session */
  sessionId?: string
  /** Only the N latest games */
  last?: number
}
