/**
 * Review partielle et review complète (DECISIONS 29/11/2026): IPC of electron/main/reviewProgress.ts.
 * Contract: docs/contracts/review-progress.md.
 */
import { z } from 'zod'
import { validatedHandle, id } from './validate'
import { addWatchTime, getReviewProgress, reviewRate } from '../reviewProgress'
import { MAX_WATCH_BATCH_SEC } from '../../../src/lib/reviewStatusCore'

export function registerReviewProgressHandlers() {
  // One batch of played seconds of the game's video (the player sends one every ~10 s of playback and on close).
  validatedHandle('review-progress:add-watch', z.tuple([id, z.number().finite().positive().max(MAX_WATCH_BATCH_SEC * 10)]),
    (_e, gameId, seconds) => addWatchTime(gameId, seconds))

  // Level, played seconds and status of some games, by id.
  validatedHandle('review-progress:get', z.tuple([z.array(id).max(2000)]), (_e, gameIds) => getReviewProgress(gameIds))

  // Review rate (complete 1, partial 0.5) and the counts, over the player's games or a scope.
  validatedHandle('review-progress:rate', z.tuple([z.object({
    gameIds: z.array(id).max(2000).optional(),
    sessionId: id.optional(),
    last: z.number().int().positive().max(10_000).optional(),
  }).strip().optional()]), (_e, scope) => reviewRate(scope ?? {}))
}
