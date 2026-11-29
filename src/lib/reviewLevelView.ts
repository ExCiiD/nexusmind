import { reviewLevelOf, type ReviewLevel } from './reviewStatusCore'

/**
 * The review level of a game as a screen knows it (docs/contracts/review-progress.md): the `reviewLevel` the main
 * process sent when there is one, else read from what the row carries (a Review row, the reviewed status, columns).
 * `reviewed` is the History list's « has a Review row » flag.
 */
export function levelOfGame(g: {
  reviewLevel?: ReviewLevel | null
  reviewStatus?: string | null
  review?: unknown
  reviewed?: boolean
  watchedSec?: number | null
  reviewActionAt?: string | Date | null
}): ReviewLevel {
  if (g.reviewLevel) return g.reviewLevel
  return reviewLevelOf({ reviewStatus: g.reviewStatus, watchedSec: g.watchedSec, reviewActionAt: g.reviewActionAt, hasReview: g.review != null || g.reviewed === true })
}
