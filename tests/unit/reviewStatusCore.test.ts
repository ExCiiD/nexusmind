/** Review partielle et review complète (DECISIONS 29/11/2026): the pure rules. */
import { describe, it, expect } from 'vitest'
import {
  MAX_WATCH_BATCH_SEC, MAX_WATCHED_SEC, PARTIAL_REVIEW_WATCH_SEC, WATCH_FLUSH_SEC, WatchAccumulator,
  addWatchBatch, hasCompleteEvidence, isReviewPending, reviewLevelOf, reviewRateSummary, reviewStatusFor,
} from '../../src/lib/reviewStatusCore'

describe('reviewLevelOf: the 60 s threshold', () => {
  it('59.9 s played is no review, 60 s is a partial one', () => {
    expect(PARTIAL_REVIEW_WATCH_SEC).toBe(60)
    expect(reviewLevelOf({ watchedSec: 0, reviewStatus: 'pending' })).toBe('none')
    expect(reviewLevelOf({ watchedSec: 59.9, reviewStatus: 'pending' })).toBe('none')
    expect(reviewLevelOf({ watchedSec: 60, reviewStatus: 'pending' })).toBe('partial')
    expect(reviewLevelOf({ watchedSec: 600, reviewStatus: 'to_be_reviewed' })).toBe('partial')
  })
  it('an action makes it complete, whatever the played time', () => {
    expect(reviewLevelOf({ watchedSec: 0, reviewActionAt: new Date() })).toBe('complete')
    expect(reviewLevelOf({ watchedSec: 120, reviewActionAt: '2026-11-29T10:00:00.000Z' })).toBe('complete')
    expect(reviewLevelOf({ hasReview: true })).toBe('complete')
  })
  it('a « Review courte » by watching (20/11: reviewed, no action) stays partial', () => {
    expect(reviewLevelOf({ reviewStatus: 'reviewed', watchedSec: 0 })).toBe('partial')
  })
  it('pending = no review at all', () => {
    expect(isReviewPending({ reviewStatus: 'pending' })).toBe(true)
    expect(isReviewPending({ reviewStatus: 'to_be_reviewed', watchedSec: 30 })).toBe(true)
    expect(isReviewPending({ watchedSec: 60 })).toBe(false)
    expect(isReviewPending({ reviewActionAt: new Date() })).toBe(false)
  })
})

describe('hasCompleteEvidence: each action of the player', () => {
  const none = { hasReview: false, microReviewAnswers: 0, manualMistakes: 0, mistakeCorrections: 0, ignoredMistakes: 0, noteBookmarks: 0 }
  it('nothing is no evidence', () => {
    expect(hasCompleteEvidence(none)).toBe(false)
    expect(hasCompleteEvidence({})).toBe(false)
  })
  it.each([
    ['micro-review answered or dismissed', { microReviewAnswers: 1 }],
    ['mistake added (manual)', { manualMistakes: 1 }],
    ['mistake removed or retagged (correction)', { mistakeCorrections: 1 }],
    ['detected mistake removed', { ignoredMistakes: 1 }],
    ['objective ticked / notes (saved review)', { hasReview: true }],
    ['note in the player', { noteBookmarks: 1 }],
  ])('%s', (_label, e) => {
    expect(hasCompleteEvidence({ ...none, ...e })).toBe(true)
  })
})

describe('reviewStatusFor', () => {
  it('a reviewed level leaves the pending list, also a postponed game', () => {
    expect(reviewStatusFor('pending', 'partial')).toBe('reviewed')
    expect(reviewStatusFor('to_be_reviewed', 'partial')).toBe('reviewed')
    expect(reviewStatusFor('pending', 'complete')).toBe('reviewed')
  })
  it('no review: reviewed goes back to pending, the others stay', () => {
    expect(reviewStatusFor('reviewed', 'none')).toBe('pending')
    expect(reviewStatusFor('to_be_reviewed', 'none')).toBe('to_be_reviewed')
    expect(reviewStatusFor('pending', 'none')).toBe('pending')
  })
})

describe('addWatchBatch', () => {
  it('adds positive batches, bounded, capped', () => {
    expect(addWatchBatch(50, 10)).toBe(60)
    expect(addWatchBatch(50, 0)).toBe(50)
    expect(addWatchBatch(50, -5)).toBe(50)
    expect(addWatchBatch(50, Number.NaN)).toBe(50)
    expect(addWatchBatch(0, 10_000)).toBe(MAX_WATCH_BATCH_SEC)
    expect(addWatchBatch(MAX_WATCHED_SEC - 1, 10)).toBe(MAX_WATCHED_SEC)
  })
})

describe('reviewRateSummary: complete 1, partial 0.5', () => {
  it('counts and rate', () => {
    const s = reviewRateSummary(['complete', 'partial', 'partial', 'none'])
    expect(s).toEqual({ total: 4, complete: 1, partial: 2, none: 1, score: 2, rate: 0.5, ratePct: 50 })
  })
  it('all partial is half', () => {
    expect(reviewRateSummary(['partial', 'partial']).ratePct).toBe(50)
  })
  it('no game: no rate', () => {
    expect(reviewRateSummary([])).toEqual({ total: 0, complete: 0, partial: 0, none: 0, score: 0, rate: null, ratePct: null })
  })
  it('rounds the percent', () => {
    expect(reviewRateSummary(['complete', 'partial', 'none']).ratePct).toBe(50) // 1.5 / 3
    expect(reviewRateSummary(['partial', 'none', 'none']).ratePct).toBe(17) // 0.5 / 3
  })
})

describe('WatchAccumulator: real playback only, by batches', () => {
  const play = (acc: WatchAccumulator, from: number, to: number, paused = false) => {
    for (let t = from; t <= to + 1e-9; t += 0.25) acc.onTime(t, paused)
  }
  it('counts forward playback and is due every 10 s', () => {
    const acc = new WatchAccumulator()
    play(acc, 100, 105)
    expect(acc.pending).toBeCloseTo(5)
    expect(acc.due()).toBe(false)
    play(acc, 105.25, 110)
    expect(acc.due()).toBe(true)
    expect(acc.take()).toBeCloseTo(WATCH_FLUSH_SEC)
    expect(acc.pending).toBe(0)
  })
  it('a paused video adds nothing (page open, video paused)', () => {
    const acc = new WatchAccumulator()
    for (let i = 0; i < 100; i++) acc.onTime(42, true)
    expect(acc.total).toBe(0)
  })
  it('a seek or a rewind adds nothing', () => {
    const acc = new WatchAccumulator()
    play(acc, 0, 2)
    acc.onTime(600, false) // seek forward
    acc.onTime(10, false) // rewind
    expect(acc.total).toBeCloseTo(2)
    acc.reset(10)
    play(acc, 10.25, 12)
    expect(acc.total).toBeCloseTo(4)
  })
  it('a batch that failed is put back', () => {
    const acc = new WatchAccumulator()
    play(acc, 0, 10)
    const sec = acc.take()
    acc.restore(sec)
    expect(acc.pending).toBeCloseTo(10)
  })
  it('60 s of playback cut by pauses cross the threshold', () => {
    const acc = new WatchAccumulator()
    let stored = 0
    for (let i = 0; i < 6; i++) {
      play(acc, i * 100, i * 100 + 10)
      acc.reset(null) // pause
      stored = addWatchBatch(stored, acc.take())
    }
    expect(reviewLevelOf({ watchedSec: stored })).toBe('partial')
  })
})
