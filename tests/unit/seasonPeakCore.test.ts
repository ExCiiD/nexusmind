import { describe, it, expect } from 'vitest'
import {
  mergeSeasonPeaks,
  mergeStoredSeasonPeak,
  parseLcuRankedStats,
  parseSharedSeasonPeaks,
  parseStoredSeasonPeak,
  queuePeakScore,
  seasonOf,
} from '../../src/lib/seasonPeakCore'
import { lftRankLine, pickShownRank } from '../../src/lib/lftEditorCore'
import { rankLabel, type PlayerPeaks, type PlayerRanks } from '../../src/lib/rankCore'

const NOW = Date.UTC(2026, 11, 5, 12)
const tierName = (t: string) => t

describe('parseLcuRankedStats (zod, strict on what is read)', () => {
  it('reads highestTier and highestDivision of Solo/Duo and Flex, nothing else', () => {
    const raw = {
      queueMap: {
        RANKED_SOLO_5x5: { highestTier: 'EMERALD', highestDivision: 'II', leaguePoints: 40, wins: 10 },
        RANKED_FLEX_SR: { highestTier: 'MASTER', highestDivision: 'NA' },
        RANKED_TFT: { highestTier: 'CHALLENGER', highestDivision: 'NA' },
      },
      highestRankedEntry: { tier: 'CHALLENGER' },
    }
    expect(parseLcuRankedStats(raw)).toEqual({ solo: { tier: 'EMERALD', division: 'II' }, flex: { tier: 'MASTER', division: null } })
  })

  it('unranked, missing or odd values give no peak; a broken answer gives null', () => {
    expect(parseLcuRankedStats({ queueMap: { RANKED_SOLO_5x5: { highestTier: 'NONE', highestDivision: 'NA' } } })).toEqual({ solo: null, flex: null })
    expect(parseLcuRankedStats({ queueMap: { RANKED_SOLO_5x5: { highestTier: 'GOLD', highestDivision: 'V' } } })).toEqual({ solo: null, flex: null })
    expect(parseLcuRankedStats({ queueMap: { RANKED_SOLO_5x5: { highestTier: 'gold', highestDivision: 'I' } } })).toEqual({ solo: null, flex: null })
    expect(parseLcuRankedStats({ queueMap: {} })).toEqual({ solo: null, flex: null })
    expect(parseLcuRankedStats({ queueMap: { RANKED_SOLO_5x5: { highestTier: 42 } } })).toBeNull()
    expect(parseLcuRankedStats({ queueMap: { RANKED_SOLO_5x5: { highestTier: 'G'.repeat(50) } } })).toBeNull()
    expect(parseLcuRankedStats(null)).toBeNull()
    expect(parseLcuRankedStats('GOLD')).toBeNull()
  })
})

describe('the stored peak', () => {
  it('keeps the higher of the two per queue in the same season', () => {
    const prev = { season: 2026, readAt: 1, solo: { tier: 'DIAMOND' as const, division: 'IV' as const }, flex: null }
    const next = mergeStoredSeasonPeak(prev, { solo: { tier: 'EMERALD', division: 'I' }, flex: { tier: 'GOLD', division: 'II' } }, NOW)
    expect(next).toEqual({ season: 2026, readAt: NOW, solo: { tier: 'DIAMOND', division: 'IV' }, flex: { tier: 'GOLD', division: 'II' } })
  })

  it('a new season starts from the reading alone', () => {
    const prev = { season: 2025, readAt: 1, solo: { tier: 'CHALLENGER' as const, division: null }, flex: null }
    expect(mergeStoredSeasonPeak(prev, { solo: { tier: 'SILVER', division: 'I' }, flex: null }, NOW).solo).toEqual({ tier: 'SILVER', division: 'I' })
  })

  it('round-trips, and forgets another season or a broken value', () => {
    const v = mergeStoredSeasonPeak(null, { solo: { tier: 'MASTER', division: null }, flex: { tier: 'GOLD', division: 'I' } }, NOW)
    expect(parseStoredSeasonPeak(JSON.stringify(v), NOW)).toEqual(v)
    expect(parseStoredSeasonPeak(JSON.stringify(v), Date.UTC(2027, 0, 1))).toBeNull()
    expect(parseStoredSeasonPeak('{', NOW)).toBeNull()
    expect(parseStoredSeasonPeak(JSON.stringify({ ...v, solo: { tier: 'GOLD', division: 'IX' } }), NOW)?.solo).toBeNull()
  })

  it('the season is the UTC year', () => {
    expect(seasonOf(Date.UTC(2026, 11, 31, 23, 59))).toBe(2026)
    expect(seasonOf(Date.UTC(2027, 0, 1))).toBe(2027)
  })

  it('scores tier then division', () => {
    expect(queuePeakScore({ tier: 'GOLD', division: 'I' })).toBeGreaterThan(queuePeakScore({ tier: 'GOLD', division: 'IV' }))
    expect(queuePeakScore({ tier: 'MASTER', division: null })).toBeGreaterThan(queuePeakScore({ tier: 'DIAMOND', division: 'I' }))
  })
})

describe('parseSharedSeasonPeaks', () => {
  it('this season only, per puuid and queue, bad rows left out', () => {
    const rows = [
      { puuid: 'a', season: 2026, queue: 'solo', tier: 'GOLD', division: 'I', read_at: '2026-12-04T10:00:00Z' },
      { puuid: 'a', season: 2026, queue: 'flex', tier: 'MASTER', division: null, read_at: '2026-12-05T10:00:00Z' },
      { puuid: 'b', season: 2025, queue: 'solo', tier: 'CHALLENGER', division: null, read_at: '2025-12-04T10:00:00Z' },
      { puuid: 'c', season: 2026, queue: 'aram', tier: 'GOLD', division: 'I' },
      { puuid: 'd', season: 2026, queue: 'solo', tier: 'GOLD', division: 'VII' },
    ]
    const r = parseSharedSeasonPeaks(rows, NOW)
    expect(Object.keys(r)).toEqual(['a'])
    expect(r.a).toEqual({ season: 2026, solo: { tier: 'GOLD', division: 'I' }, flex: { tier: 'MASTER', division: null }, readAt: Date.parse('2026-12-05T10:00:00Z') })
    expect(parseSharedSeasonPeaks(null, NOW)).toEqual({})
  })
})

describe('mergeSeasonPeaks and the LFT card', () => {
  const read = (tier: 'DIAMOND' | 'EMERALD' | 'MASTER', division: 'IV' | 'II' | null, lp: number) =>
    ({ queue: 'solo' as const, tier, division, lp, wins: 30, losses: 20, since: Date.UTC(2026, 10, 12) })

  it('the client peak wins when higher: marked season, no LP', () => {
    const readings: PlayerPeaks = { solo: read('EMERALD', 'II', 55), flex: null }
    const m = mergeSeasonPeaks(readings, { solo: { tier: 'DIAMOND', division: 'IV' }, flex: null }, NOW)
    expect(m.solo).toMatchObject({ tier: 'DIAMOND', division: 'IV', season: true, lpUnknown: true })
    expect(m.flex).toBeNull()
  })

  it('the readings win when higher or on the same tier and division (they carry the LP)', () => {
    const readings: PlayerPeaks = { solo: read('DIAMOND', 'IV', 40), flex: null }
    expect(mergeSeasonPeaks(readings, { solo: { tier: 'DIAMOND', division: 'IV' }, flex: null }, NOW).solo).toEqual(readings.solo)
    expect(mergeSeasonPeaks(readings, { solo: { tier: 'EMERALD', division: 'I' }, flex: null }, NOW).solo).toEqual(readings.solo)
    expect(mergeSeasonPeaks(readings, null, NOW)).toBe(readings)
  })

  it('pickShownRank: a season peak shows without « since »; readings keep their date', () => {
    const ranks: PlayerRanks = { solo: { queue: 'solo', tier: 'EMERALD', division: 'I', lp: 10, wins: 50, losses: 40 }, flex: null }
    const season = mergeSeasonPeaks({ solo: null, flex: null }, { solo: { tier: 'DIAMOND', division: 'II' }, flex: null }, NOW)
    expect(pickShownRank(ranks, season, { mode: 'peak' })).toMatchObject({ rank: { tier: 'DIAMOND', division: 'II' }, peak: true, since: null, season: true })
    const readings = { solo: read('DIAMOND', 'IV', 40), flex: null }
    expect(pickShownRank(ranks, readings, { mode: 'peak' })).toMatchObject({ peak: true, since: Date.UTC(2026, 10, 12), season: false })
    expect(pickShownRank(ranks, { solo: null, flex: null }, { mode: 'peak' })).toMatchObject({ peak: false, season: false })
  })

  it('a season peak never shows LP, win rate or games, even from Master up', () => {
    const all = { stats: true, lp: true, winRate: true, games: true }
    const d = mergeSeasonPeaks({ solo: null, flex: null }, { solo: { tier: 'DIAMOND', division: 'II' }, flex: null }, NOW).solo!
    expect(lftRankLine(d, all, tierName as never)).toEqual({ title: 'DIAMOND II', lpInTitle: false, stats: null })
    const m = mergeSeasonPeaks({ solo: null, flex: null }, { solo: { tier: 'MASTER', division: null }, flex: null }, NOW).solo!
    expect(lftRankLine(m, all, tierName as never)).toEqual({ title: 'MASTER', lpInTitle: false, stats: null })
    expect(rankLabel(m, { lp: true })).toBe('Master')
    // The readings' peak keeps its LP.
    expect(lftRankLine(read('MASTER', null, 312), all, tierName as never).title).toBe('MASTER · 312 LP')
  })
})
