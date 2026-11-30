import { describe, expect, it } from 'vitest'
import { heldFrames, sanitizeFrameChoice, shownFrame } from '../../src/lib/cardFrameCore'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()

describe('heldFrames', () => {
  it('holds nothing without data', () => {
    expect(heldFrames({ now: NOW })).toEqual([])
  })
  it('sorts by streak › captain › trial › new › starter › sub', () => {
    expect(heldFrames({ now: NOW, lineup: 'starter', isCaptain: true, joinedAt: daysAgo(3), onTrial: true, reviewStreakWeeks: 4 }))
      .toEqual(['review-streak', 'captain', 'trial', 'new', 'starter'])
  })
  it('new only under 14 days, streak only from 3 weeks', () => {
    expect(heldFrames({ now: NOW, joinedAt: daysAgo(14), reviewStreakWeeks: 2, lineup: 'sub' })).toEqual(['sub'])
    expect(heldFrames({ now: NOW, joinedAt: daysAgo(13.9), reviewStreakWeeks: 3 })).toEqual(['review-streak', 'new'])
  })
  it('ignores a join date in the future or garbage', () => {
    expect(heldFrames({ now: NOW, joinedAt: daysAgo(-2) })).toEqual([])
    expect(heldFrames({ now: NOW, joinedAt: 'nope' })).toEqual([])
  })
})

describe('shownFrame', () => {
  it('wears the choice only when held', () => {
    expect(shownFrame(['captain', 'starter'], 'starter')).toBe('starter')
    expect(shownFrame(['starter'], 'captain')).toBe('starter')
    expect(shownFrame([], 'captain')).toBeNull()
    expect(shownFrame(['captain', 'starter'], null)).toBe('captain')
  })
  it('sanitizes a stored choice', () => {
    expect(sanitizeFrameChoice('captain')).toBe('captain')
    expect(sanitizeFrameChoice('gold')).toBeNull()
    expect(sanitizeFrameChoice('mvp')).toBeNull()
  })
})
