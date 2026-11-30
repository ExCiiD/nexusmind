import { describe, expect, it } from 'vitest'
import { awardFrameOf, awardStreak, flameStage } from '../../src/lib/cardAwardCore'

describe('awardFrameOf', () => {
  it('one award: its own frame; none: no frame', () => {
    expect(awardFrameOf([])).toBeNull()
    expect(awardFrameOf(['mvp'])).toBe('mvp')
    expect(awardFrameOf(['addicted'])).toBe('addicted')
  })
  it('two or three awards: the one combo frame, whatever the order', () => {
    expect(awardFrameOf(['grinder', 'mvp'])).toBe('mvp-grinder')
    expect(awardFrameOf(['addicted', 'mvp'])).toBe('mvp-addicted')
    expect(awardFrameOf(['addicted', 'grinder', 'grinder'])).toBe('grinder-addicted')
    expect(awardFrameOf(['addicted', 'grinder', 'mvp'])).toBe('triple')
  })
  it('ignores unknown kinds', () => {
    expect(awardFrameOf(['captain', 'mvp', 42])).toBe('mvp')
  })
})

describe('flameStage', () => {
  it('climbs 1, 2, 3, 5, 8, 12 weeks', () => {
    expect([0, 1, 2, 3, 4, 5, 7, 8, 11, 12, 40].map(flameStage)).toEqual([null, 1, 2, 3, 3, 4, 4, 5, 5, 6, 6])
    expect(flameStage(Number.NaN)).toBeNull()
  })
  it('the longest streak among the awards held drives it', () => {
    expect(awardStreak([{ kind: 'mvp', streak: 2 }, { kind: 'addicted', streak: 6 }, { kind: 'captain', streak: 9 }])).toBe(6)
    expect(awardStreak([])).toBe(0)
  })
})
