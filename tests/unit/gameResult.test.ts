import { describe, it, expect } from 'vitest'
import { hasKnownResult, isRemake, knownWinrate } from '../../src/lib/gameResult'

describe('gameResult', () => {
  it('a provisional live_ game (a custom Riot never returned) has no known result', () => {
    expect(hasKnownResult({ matchId: 'live_1796920281042', duration: 2029, win: false })).toBe(false)
    expect(hasKnownResult({ matchId: 'EUW1_8071303391', duration: 1459, win: true })).toBe(true)
    // Older rows without a matchId keep counting.
    expect(hasKnownResult({ win: true })).toBe(true)
  })

  it('a remake (under 5 min) has no known result', () => {
    expect(isRemake({ duration: 72 })).toBe(true)
    expect(isRemake({ duration: 300 })).toBe(false)
    expect(isRemake({})).toBe(false)
  })

  it('11/12 regression (suoma1): 3 wins in 6 confirmed games + 10 live_ customs read 50 %, not 19 %', () => {
    const confirmed = [true, true, true, false, false, false].map((win, i) => ({ matchId: `EUW1_${i}`, duration: 1800, win }))
    const live = Array.from({ length: 10 }, (_, i) => ({ matchId: `live_${i}`, duration: 1800, win: false }))
    expect(knownWinrate([...confirmed, ...live])).toEqual({ decided: 6, wins: 3, winrate: 50 })
    expect(knownWinrate(live)).toEqual({ decided: 0, wins: 0, winrate: null })
  })
})

import { gameOutcome, outcomeCounts } from '../../src/lib/gameResult'

describe('gameOutcome / outcomeCounts (11/12, Historique and the other views)', () => {
  it('a live_ custom reads unknown, a remake reads remake, never a defeat', () => {
    expect(gameOutcome({ matchId: 'live_1', duration: 1800, win: false })).toBe('unknown')
    expect(gameOutcome({ matchId: 'EUW1_1', duration: 90, win: false })).toBe('remake')
    expect(gameOutcome({ matchId: 'EUW1_2', duration: 1800, win: false })).toBe('loss')
    expect(gameOutcome({ matchId: 'EUW1_3', duration: 1800, win: true })).toBe('win')
  })
  it('counts V / D over the games with a result, the others apart', () => {
    const games = [
      { matchId: 'EUW1_1', duration: 1800, win: true }, { matchId: 'EUW1_2', duration: 1800, win: false },
      { matchId: 'live_3', duration: 1800, win: false }, { matchId: 'EUW1_4', duration: 120, win: true },
    ]
    expect(outcomeCounts(games)).toEqual({ wins: 1, losses: 1, noResult: 2, winrate: 50 })
    expect(outcomeCounts([{ matchId: 'live_1', duration: 1800, win: false }]).winrate).toBeNull()
  })
})
