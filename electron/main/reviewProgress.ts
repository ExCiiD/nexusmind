/**
 * Review partielle et review complète (DECISIONS 29/11/2026): the main-process side of src/lib/reviewStatusCore.ts.
 * - addWatchTime: the player's batches of played seconds (Game.watchedSec); 60 s make the game partially reviewed.
 * - markReviewAction: an action on the game (micro-review, mistake added / removed / retagged, review saved, note)
 *   stamps Game.reviewActionAt once: complete review.
 * - Both take the game out of « reviews en attente » (reviewStatus `reviewed`), never downgrade it.
 * - backfillReviewProgress: at launch, the games already played get their level from the existing data (no history
 *   of playback exists for them, so they are complete or not, never partial by watching).
 * Contract: docs/contracts/review-progress.md.
 */
import { getPrisma } from './database'
import {
  addWatchBatch, hasCompleteEvidence, reviewLevelOf, reviewRateSummary, reviewStatusFor,
  type GameReviewProgress, type ReviewEvidence, type ReviewLevel, type ReviewRateScope, type ReviewRateSummary,
} from '../../src/lib/reviewStatusCore'
import { NOTE_BOOKMARK_COLOR } from '../../src/lib/playerLayers'

export type { GameReviewProgress, ReviewRateScope }

const PROGRESS_SELECT = { id: true, reviewStatus: true, watchedSec: true, reviewActionAt: true, review: { select: { id: true, createdAt: true } } } as const
type ProgressRow = { id: string; reviewStatus: string; watchedSec: number; reviewActionAt: Date | null; review: { id: string; createdAt: Date } | null }

const toProgress = (g: ProgressRow): GameReviewProgress => ({
  gameId: g.id,
  reviewLevel: reviewLevelOf({ ...g, hasReview: !!g.review }),
  watchedSec: g.watchedSec ?? 0,
  reviewActionAt: g.reviewActionAt ? new Date(g.reviewActionAt).toISOString() : null,
  reviewStatus: g.reviewStatus,
})

/** The level of a Game row read with its review (any payload that spreads the row). */
export const reviewLevelOfRow = (g: { reviewStatus?: string | null; watchedSec?: number | null; reviewActionAt?: Date | string | null; review?: unknown }): ReviewLevel =>
  reviewLevelOf({ ...g, hasReview: g.review != null })

async function readRow(gameId: string): Promise<ProgressRow | null> {
  return getPrisma().game.findUnique({ where: { id: gameId }, select: PROGRESS_SELECT }) as Promise<ProgressRow | null>
}

/** Adds one batch of played seconds. Throws NOT_FOUND. */
export async function addWatchTime(gameId: string, batchSec: number): Promise<GameReviewProgress> {
  const prisma = getPrisma()
  const g = await readRow(gameId)
  if (!g) throw new Error('NOT_FOUND')
  const watchedSec = addWatchBatch(g.watchedSec, batchSec)
  if (watchedSec === g.watchedSec) return toProgress(g)
  const next = { ...g, watchedSec }
  const level = reviewLevelOf({ ...next, hasReview: !!g.review })
  const reviewStatus = level === 'none' ? g.reviewStatus : 'reviewed'
  await prisma.game.update({ where: { id: gameId }, data: { watchedSec, ...(reviewStatus !== g.reviewStatus ? { reviewStatus } : {}) } })
  return toProgress({ ...next, reviewStatus })
}

/** An action of the player on the game: complete review. Idempotent; null for an unknown game. */
export async function markReviewAction(gameId: string | null | undefined): Promise<GameReviewProgress | null> {
  if (!gameId) return null
  const g = await readRow(gameId)
  if (!g) return null
  const data: { reviewActionAt?: Date; reviewStatus?: string } = {}
  if (!g.reviewActionAt) data.reviewActionAt = new Date()
  if (g.reviewStatus !== 'reviewed') data.reviewStatus = 'reviewed'
  if (Object.keys(data).length) await getPrisma().game.update({ where: { id: gameId }, data })
  return toProgress({ ...g, ...data })
}

/** Best effort, for the IPC handlers: a failure never breaks the player's action. */
export function noteReviewAction(gameId: string | null | undefined): void {
  void markReviewAction(gameId).catch((err) => console.warn('[review-progress] action not stamped:', (err as Error)?.message))
}

/** Same, from a recording (bookmarks, notes taken in the player). */
export function noteReviewActionForRecording(recordingId: string | null | undefined): void {
  if (!recordingId) return
  void getPrisma().recording.findUnique({ where: { id: recordingId }, select: { gameId: true } })
    .then((r) => markReviewAction(r?.gameId))
    .catch((err) => console.warn('[review-progress] action not stamped:', (err as Error)?.message))
}

/** Evidence of a complete review in the existing data, per game id (all games, or only `gameIds`). */
export async function loadReviewEvidence(gameIds?: string[]): Promise<Map<string, ReviewEvidence>> {
  const prisma = getPrisma()
  const inIds = gameIds ? { gameId: { in: gameIds } } : {}
  const [reviews, answers, manual, corrections, ignored, notes] = await Promise.all([
    prisma.review.findMany({ where: inIds, select: { gameId: true } }),
    prisma.microReviewAnswer.groupBy({ by: ['gameId'], where: inIds, _count: { _all: true } }),
    prisma.mistake.groupBy({ by: ['gameId'], where: { ...inIds, autoDetected: false }, _count: { _all: true } }),
    prisma.mistakeCorrection.groupBy({ by: ['gameId'], where: inIds, _count: { _all: true } }),
    prisma.ignoredMistake.groupBy({ by: ['gameId'], where: inIds, _count: { _all: true } }),
    prisma.bookmark.findMany({
      where: { color: NOTE_BOOKMARK_COLOR, recording: gameIds ? { gameId: { in: gameIds } } : { gameId: { not: null } } },
      select: { recording: { select: { gameId: true } } },
    }),
  ])
  const out = new Map<string, ReviewEvidence>()
  const get = (id: string) => {
    let e = out.get(id)
    if (!e) { e = { hasReview: false, microReviewAnswers: 0, manualMistakes: 0, mistakeCorrections: 0, ignoredMistakes: 0, noteBookmarks: 0 }; out.set(id, e) }
    return e
  }
  for (const r of reviews) get(r.gameId).hasReview = true
  for (const r of answers) get(r.gameId).microReviewAnswers = r._count._all
  for (const r of manual) get(r.gameId).manualMistakes = r._count._all
  for (const r of corrections) get(r.gameId).mistakeCorrections = r._count._all
  for (const r of ignored) get(r.gameId).ignoredMistakes = r._count._all
  for (const b of notes) if (b.recording?.gameId) get(b.recording.gameId).noteBookmarks++
  return out
}

/**
 * After the review form was deleted: the level is read again from the data left (the stamp stays only with other
 * evidence; the old « reviewed » status alone no longer counts). Back to `pending` with no review left.
 */
export async function refreshAfterReviewRemoved(gameId: string): Promise<GameReviewProgress | null> {
  const g = await readRow(gameId)
  if (!g) return null
  const evidence = (await loadReviewEvidence([gameId])).get(gameId)
  const complete = hasCompleteEvidence({ ...evidence, hasReview: !!g.review })
  const reviewActionAt = complete ? g.reviewActionAt ?? new Date() : null
  const level = reviewLevelOf({ reviewActionAt, watchedSec: g.watchedSec, hasReview: !!g.review })
  const reviewStatus = reviewStatusFor(g.reviewStatus, level)
  const changed = reviewStatus !== g.reviewStatus || (reviewActionAt?.getTime() ?? null) !== (g.reviewActionAt?.getTime() ?? null)
  if (changed) await getPrisma().game.update({ where: { id: gameId }, data: { reviewStatus, reviewActionAt } })
  return toProgress({ ...g, reviewStatus, reviewActionAt })
}

/**
 * Launch catch-up, idempotent: every game with evidence of an action and no stamp gets one (the review's date when it
 * has one), and every reviewed level leaves the pending list. Also heals rows another device synced. Never downgrades.
 */
export async function backfillReviewProgress(): Promise<{ stamped: number; statusChanged: number }> {
  const prisma = getPrisma()
  const games = await prisma.game.findMany({
    where: { OR: [{ reviewActionAt: null }, { reviewStatus: { not: 'reviewed' } }] },
    select: PROGRESS_SELECT,
  }) as ProgressRow[]
  if (!games.length) return { stamped: 0, statusChanged: 0 }
  const evidence = await loadReviewEvidence()
  const updates: Array<{ id: string; data: { reviewActionAt?: Date; reviewStatus?: string } }> = []
  let stamped = 0
  let statusChanged = 0
  for (const g of games) {
    const data: { reviewActionAt?: Date; reviewStatus?: string } = {}
    if (!g.reviewActionAt && hasCompleteEvidence({ ...evidence.get(g.id), hasReview: !!g.review })) {
      data.reviewActionAt = g.review?.createdAt ?? new Date()
      stamped++
    }
    const level = reviewLevelOf({ ...g, ...data, hasReview: !!g.review })
    if (level !== 'none' && g.reviewStatus !== 'reviewed') { data.reviewStatus = 'reviewed'; statusChanged++ }
    if (Object.keys(data).length) updates.push({ id: g.id, data })
  }
  for (let i = 0; i < updates.length; i += 200) {
    await prisma.$transaction(updates.slice(i, i + 200).map((u) => prisma.game.update({ where: { id: u.id }, data: u.data })))
  }
  return { stamped, statusChanged }
}

/** The progress of some games (unknown ids are left out). */
export async function getReviewProgress(gameIds: string[]): Promise<Record<string, GameReviewProgress>> {
  if (!gameIds.length) return {}
  const rows = await getPrisma().game.findMany({ where: { id: { in: gameIds } }, select: PROGRESS_SELECT }) as ProgressRow[]
  return Object.fromEntries(rows.map((g) => [g.id, toProgress(g)]))
}

/**
 * Review rate of the active player's games (complete 1, partial 0.5), with the counts. Games postponed with
 * « à reviewer plus tard » count, as not reviewed; games out of sessions (isSessionEligible false) don't.
 */
export async function reviewRate(scope: ReviewRateScope = {}): Promise<ReviewRateSummary> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return reviewRateSummary([])
  const rows = await prisma.game.findMany({
    where: {
      session: { userId: user.id },
      isSessionEligible: true,
      ...(scope.gameIds ? { id: { in: scope.gameIds } } : {}),
      ...(scope.sessionId ? { sessionId: scope.sessionId } : {}),
    },
    orderBy: { gameEndAt: 'desc' },
    ...(scope.last ? { take: scope.last } : {}),
    select: PROGRESS_SELECT,
  }) as ProgressRow[]
  return reviewRateSummary(rows.map((g) => reviewLevelOf({ ...g, hasReview: !!g.review })))
}
