/** Review partielle et review complète (DECISIONS 29/11/2026): played time, actions, catch-up, rate (main side). */
import { describe, it, expect, vi, beforeEach } from 'vitest'

type G = { id: string; sessionId: string; reviewStatus: string; watchedSec: number; reviewActionAt: Date | null; isSessionEligible: boolean; gameEndAt: Date; review: { id: string; createdAt: Date } | null }
const h = vi.hoisted(() => ({
  games: new Map<string, any>(),
  answers: [] as Array<{ gameId: string }>,
  mistakes: [] as Array<{ gameId: string; autoDetected: boolean }>,
  corrections: [] as Array<{ gameId: string }>,
  ignored: [] as Array<{ gameId: string }>,
  bookmarks: [] as Array<{ color: string | null; recording: { gameId: string | null } }>,
  updates: 0,
}))

const groupCount = (rows: Array<{ gameId: string }>, where: any = {}) => {
  const ids: string[] | undefined = where.gameId?.in
  const m = new Map<string, number>()
  for (const r of rows) {
    if (ids && !ids.includes(r.gameId)) continue
    if (where.autoDetected !== undefined && (r as any).autoDetected !== where.autoDetected) continue
    m.set(r.gameId, (m.get(r.gameId) ?? 0) + 1)
  }
  return [...m].map(([gameId, n]) => ({ gameId, _count: { _all: n } }))
}

vi.mock('../../electron/main/database', () => ({
  getPrisma: () => ({
    user: { findFirst: async () => ({ id: 'u1' }) },
    game: {
      findUnique: async ({ where }: any) => h.games.get(where.id) ?? null,
      findMany: async ({ where, take }: any) => {
        let rows = [...h.games.values()] as G[]
        if (where?.OR) rows = rows.filter((g) => g.reviewActionAt === null || g.reviewStatus !== 'reviewed')
        if (where?.id?.in) rows = rows.filter((g) => where.id.in.includes(g.id))
        if (where?.sessionId) rows = rows.filter((g) => g.sessionId === where.sessionId)
        if (where?.isSessionEligible) rows = rows.filter((g) => g.isSessionEligible)
        rows.sort((a, b) => b.gameEndAt.getTime() - a.gameEndAt.getTime())
        return take ? rows.slice(0, take) : rows
      },
      update: async ({ where, data }: any) => { h.updates++; Object.assign(h.games.get(where.id), data); return {} },
    },
    review: { findMany: async ({ where }: any) => [...h.games.values()].filter((g) => g.review && (!where?.gameId?.in || where.gameId.in.includes(g.id))).map((g) => ({ gameId: g.id })) },
    microReviewAnswer: { groupBy: async ({ where }: any) => groupCount(h.answers, where) },
    mistake: { groupBy: async ({ where }: any) => groupCount(h.mistakes, where) },
    mistakeCorrection: { groupBy: async ({ where }: any) => groupCount(h.corrections, where) },
    ignoredMistake: { groupBy: async ({ where }: any) => groupCount(h.ignored, where) },
    bookmark: {
      findMany: async ({ where }: any) => h.bookmarks.filter((b) => b.color === where.color && b.recording.gameId &&
        (!where.recording?.gameId?.in || where.recording.gameId.in.includes(b.recording.gameId))),
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  }),
}))

import { addWatchTime, backfillReviewProgress, markReviewAction, refreshAfterReviewRemoved, reviewRate } from '../../electron/main/reviewProgress'
import { NOTE_BOOKMARK_COLOR } from '../../src/lib/playerLayers'

let t = 0
const game = (id: string, over: Partial<G> = {}): G => {
  const g: G = { id, sessionId: 's1', reviewStatus: 'pending', watchedSec: 0, reviewActionAt: null, isSessionEligible: true, gameEndAt: new Date(2026, 10, 1, 0, t++), review: null, ...over }
  h.games.set(id, g)
  return g
}

beforeEach(() => {
  h.games.clear(); h.answers = []; h.mistakes = []; h.corrections = []; h.ignored = []; h.bookmarks = []; h.updates = 0
})

describe('addWatchTime: the 60 s of playback', () => {
  it('batches add up; at 60 s the game is partial and leaves the pending list', async () => {
    game('g1')
    for (let i = 0; i < 5; i++) expect((await addWatchTime('g1', 10)).reviewLevel).toBe('none')
    expect(h.games.get('g1').reviewStatus).toBe('pending')
    const p = await addWatchTime('g1', 10)
    expect(p).toMatchObject({ reviewLevel: 'partial', watchedSec: 60, reviewStatus: 'reviewed' })
  })
  it('a game postponed (à reviewer plus tard) leaves too', async () => {
    game('g2', { reviewStatus: 'to_be_reviewed', watchedSec: 55 })
    expect((await addWatchTime('g2', 10)).reviewStatus).toBe('reviewed')
  })
  it('a complete game stays complete; nothing written for an empty batch', async () => {
    game('g3', { reviewStatus: 'reviewed', reviewActionAt: new Date() })
    expect((await addWatchTime('g3', 30)).reviewLevel).toBe('complete')
    const before = h.updates
    await addWatchTime('g3', 0)
    expect(h.updates).toBe(before)
  })
  it('an unknown game fails', async () => {
    await expect(addWatchTime('nope', 10)).rejects.toThrow('NOT_FOUND')
  })
})

describe('markReviewAction: an action makes it complete', () => {
  it('stamps once, sets reviewed, idempotent', async () => {
    game('g1', { reviewStatus: 'to_be_reviewed' })
    const p = await markReviewAction('g1')
    expect(p).toMatchObject({ reviewLevel: 'complete', reviewStatus: 'reviewed' })
    const at = h.games.get('g1').reviewActionAt
    expect(at).toBeInstanceOf(Date)
    const n = h.updates
    await markReviewAction('g1')
    expect(h.updates).toBe(n)
    expect(h.games.get('g1').reviewActionAt).toBe(at)
  })
  it('null for no game', async () => {
    expect(await markReviewAction(null)).toBeNull()
    expect(await markReviewAction('nope')).toBeNull()
  })
})

describe('backfillReviewProgress: the games already played', () => {
  it('each kind of existing action makes a game complete; nothing leaves it pending; never partial by watching', async () => {
    const reviewDate = new Date(2026, 9, 1)
    game('review', { review: { id: 'r', createdAt: reviewDate } })
    game('micro'); h.answers.push({ gameId: 'micro' })
    game('manual'); h.mistakes.push({ gameId: 'manual', autoDetected: false })
    game('autoOnly'); h.mistakes.push({ gameId: 'autoOnly', autoDetected: true })
    game('corrected'); h.corrections.push({ gameId: 'corrected' })
    game('ignored'); h.ignored.push({ gameId: 'ignored' })
    game('note'); h.bookmarks.push({ color: NOTE_BOOKMARK_COLOR, recording: { gameId: 'note' } })
    game('marker'); h.bookmarks.push({ color: '#E24C3A', recording: { gameId: 'marker' } })
    game('postponed', { reviewStatus: 'to_be_reviewed' }); h.answers.push({ gameId: 'postponed' })
    game('nothing')

    const r = await backfillReviewProgress()
    expect(r).toEqual({ stamped: 7, statusChanged: 7 })
    for (const id of ['review', 'micro', 'manual', 'corrected', 'ignored', 'note', 'postponed']) {
      expect(h.games.get(id).reviewStatus, id).toBe('reviewed')
      expect(h.games.get(id).reviewActionAt, id).toBeInstanceOf(Date)
    }
    expect(h.games.get('review').reviewActionAt).toBe(reviewDate)
    for (const id of ['autoOnly', 'marker', 'nothing']) {
      expect(h.games.get(id).reviewStatus, id).toBe('pending')
      expect(h.games.get(id).reviewActionAt, id).toBeNull()
    }
  })
  it('is idempotent', async () => {
    game('micro'); h.answers.push({ gameId: 'micro' })
    await backfillReviewProgress()
    const n = h.updates
    expect(await backfillReviewProgress()).toEqual({ stamped: 0, statusChanged: 0 })
    expect(h.updates).toBe(n)
  })
  it('a « Review courte » of 20/11 (reviewed, no action) stays reviewed, as partial', async () => {
    game('short', { reviewStatus: 'reviewed' })
    await backfillReviewProgress()
    expect(h.games.get('short')).toMatchObject({ reviewStatus: 'reviewed', reviewActionAt: null })
    expect((await reviewRate()).partial).toBe(1)
  })
  it('heals a row synced from another device (60 s watched, still pending)', async () => {
    game('synced', { watchedSec: 75 })
    expect(await backfillReviewProgress()).toEqual({ stamped: 0, statusChanged: 1 })
    expect(h.games.get('synced').reviewStatus).toBe('reviewed')
  })
})

describe('refreshAfterReviewRemoved', () => {
  it('back to pending with nothing else', async () => {
    game('g1', { reviewStatus: 'reviewed', reviewActionAt: new Date() })
    expect(await refreshAfterReviewRemoved('g1')).toMatchObject({ reviewLevel: 'none', reviewStatus: 'pending', reviewActionAt: null })
  })
  it('stays complete with another action, partial with 60 s watched', async () => {
    game('g2', { reviewStatus: 'reviewed', reviewActionAt: new Date() }); h.mistakes.push({ gameId: 'g2', autoDetected: false })
    game('g3', { reviewStatus: 'reviewed', reviewActionAt: new Date(), watchedSec: 90 })
    expect((await refreshAfterReviewRemoved('g2'))?.reviewLevel).toBe('complete')
    expect(await refreshAfterReviewRemoved('g3')).toMatchObject({ reviewLevel: 'partial', reviewStatus: 'reviewed', reviewActionAt: null })
  })
})

describe('reviewRate: complete 1, partial 0.5', () => {
  it('over the player games, a session, the latest N', async () => {
    game('c', { reviewActionAt: new Date(), reviewStatus: 'reviewed' })
    game('p', { watchedSec: 60, reviewStatus: 'reviewed' })
    game('n')
    game('other', { sessionId: 's2', watchedSec: 61, reviewStatus: 'reviewed' })
    game('aram', { isSessionEligible: false, reviewActionAt: new Date() })
    expect(await reviewRate()).toMatchObject({ total: 4, complete: 1, partial: 2, none: 1, score: 2, ratePct: 50 })
    expect(await reviewRate({ sessionId: 's1' })).toMatchObject({ total: 3, complete: 1, partial: 1, ratePct: 50 })
    expect(await reviewRate({ last: 1 })).toMatchObject({ total: 1, partial: 1 }) // 'other' is the newest
    expect(await reviewRate({ gameIds: ['c', 'n'] })).toMatchObject({ total: 2, complete: 1, ratePct: 50 })
  })
})
