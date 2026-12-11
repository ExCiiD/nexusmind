import { describe, expect, it } from 'vitest'
import { retroLines, retroSignals, toggleRetroLine, type SignalGame } from '../../src/lib/personalReviewCore'

const g = (win: boolean, deaths = 5, cs = 180, vision = 25, i = 0): SignalGame => ({ win, deaths, cs, visionScore: vision, duration: 1800, endAt: 1_000_000 + i * 3_600_000 })

describe('retroSignals (Revue UX 11/12)', () => {
  it('needs 5 games in the period', () => {
    expect(retroSignals([g(true), g(true)], [], [])).toEqual([])
  })

  it('reads progress against the games before, streaks and mistakes', () => {
    const before = Array.from({ length: 6 }, (_, i) => g(i % 2 === 0, 7, 165, 20, i))
    const period = [true, true, true, false, false, true, false, false, false].map((w, i) => g(w, 5, 195, 25, 10 + i))
    const s = retroSignals(period, before, [{ slug: 'x', label: 'Pas de ward', count: 9 }, { slug: 'y', label: 'Rare', count: 2 }])
    const keys = s.map((x) => `${x.side}:${x.key}`)
    expect(keys).toContain('wentWell:csUp')
    expect(keys).toContain('wentWell:deathsDown')
    expect(keys).toContain('wentWell:winStreak')
    expect(keys).toContain('costMe:lossStreak')
    expect(s.find((x) => x.key === 'mistake')?.tag?.slug).toBe('x')
    expect(s.filter((x) => x.key === 'mistake')).toHaveLength(1)
  })

  it('flags the games after two losses in a row when they are mostly lost', () => {
    const period = [false, false, false, false, false, true, false, false].map((w, i) => g(w, 5, 180, 25, i))
    expect(retroSignals(period, [], []).some((x) => x.key === 'tiltAfterLosses')).toBe(true)
  })

  it('keeps at most 5 chips per side', () => {
    const period = Array.from({ length: 10 }, (_, i) => g(false, 5, 180, 25, i))
    const mistakes = Array.from({ length: 8 }, (_, i) => ({ slug: `m${i}`, label: `M${i}`, count: 10 + i }))
    expect(retroSignals(period, [], mistakes).filter((x) => x.side === 'costMe').length).toBeLessThanOrEqual(5)
  })
})

describe('toggleRetroLine', () => {
  it('adds then removes a chip sentence as a line', () => {
    const one = toggleRetroLine('Mon texte', 'Farm en hausse')
    expect(retroLines(one)).toEqual(['Mon texte', 'Farm en hausse'])
    expect(retroLines(toggleRetroLine(one, 'Farm en hausse'))).toEqual(['Mon texte'])
  })
})
