import { describe, expect, it } from 'vitest'
import {
  addFreeTrait, cleanFreeTraits, DEFAULT_RANK_SETTING, lftRankLine, minRankLabel, minutesAgo, pickShownRank, placePopup, sanitizeMinRank, sanitizeRankSetting,
} from '../../src/lib/lftEditorCore'
import { peakFromReadings, type QueueRank } from '../../src/lib/rankCore'

const FR: Record<string, string> = { MASTER: 'Maître', GRANDMASTER: 'Grand Maître', CHALLENGER: 'Challenger', DIAMOND: 'Diamant', EMERALD: 'Émeraude', SILVER: 'Argent' }
const fr = (tier: string) => FR[tier] ?? tier
const rank = (tier: string, division: string | null, lp: number, wins = 96, losses = 90, queue: 'solo' | 'flex' = 'solo') =>
  ({ queue, tier, division, lp, wins, losses }) as QueueRank

describe('lftRankLine', () => {
  it('writes the LP with the rank from Master up, even with the stats hidden', () => {
    const line = lftRankLine(rank('MASTER', null, 247), { ...DEFAULT_RANK_SETTING, stats: false }, fr)
    expect(line).toEqual({ title: 'Maître · 247 LP', lpInTitle: true, stats: null })
    expect(lftRankLine(rank('CHALLENGER', null, 1480), DEFAULT_RANK_SETTING, fr).title).toBe('Challenger · 1480 LP')
  })

  it('leaves the LP out of the stats line when they are in the title', () => {
    const line = lftRankLine(rank('GRANDMASTER', null, 612, 100, 86), DEFAULT_RANK_SETTING, fr)
    expect(line.stats).toEqual({ lp: null, winRate: 54, games: 186 })
  })

  it('changes nothing below Master', () => {
    const line = lftRankLine(rank('DIAMOND', 'IV', 12), DEFAULT_RANK_SETTING, fr)
    expect(line).toEqual({ title: 'Diamant IV', lpInTitle: false, stats: { lp: 12, winRate: 52, games: 186 } })
    expect(lftRankLine(rank('DIAMOND', 'IV', 12), { ...DEFAULT_RANK_SETTING, lp: false, games: false }, fr).stats).toEqual({ lp: null, winRate: 52, games: null })
  })

  it('has no stats line when nothing is asked or known', () => {
    expect(lftRankLine(rank('MASTER', null, 10, 0, 0), { ...DEFAULT_RANK_SETTING, lp: true }, fr).stats).toBeNull()
  })
})

describe('pickShownRank', () => {
  const ranks = { solo: rank('DIAMOND', 'IV', 12), flex: rank('EMERALD', 'I', 40, 10, 8, 'flex') }
  const peaks = { solo: { ...rank('MASTER', null, 312), since: 1000 }, flex: null }

  it('shows the current rank, the peak when asked and known, nothing when hidden', () => {
    expect(pickShownRank(ranks, peaks, { mode: 'current' }).rank?.tier).toBe('DIAMOND')
    expect(pickShownRank(ranks, peaks, { mode: 'peak' })).toMatchObject({ rank: { tier: 'MASTER', lp: 312 }, peak: true, since: 1000 })
    expect(pickShownRank(ranks, peaks, { mode: 'hidden' }).rank).toBeNull()
  })

  it('falls back to the current rank when the peak is unknown', () => {
    expect(pickShownRank(ranks, peaks, { mode: 'peak' }, 'flex')).toMatchObject({ rank: { tier: 'EMERALD' }, peak: false })
    expect(pickShownRank({ solo: null, flex: ranks.flex }, null, { mode: 'current' }).rank?.queue).toBe('flex')
  })
})

describe('peakFromReadings', () => {
  const row = (queue: string, tier: string, division: string | null, lp: number, takenAt: number) => ({ queue, tier, division, lp, wins: 10, losses: 5, takenAt })
  it('keeps the highest reading of the season per queue, and since when the readings run', () => {
    const p = peakFromReadings([
      row('solo', 'DIAMOND', 'II', 50, 100),
      row('solo', 'MASTER', null, 120, 300),
      row('solo', 'MASTER', null, 80, 400),
      row('solo', 'CHALLENGER', null, 900, 10),
      row('flex', 'GOLD', 'I', 0, 250),
    ], 50)
    expect(p.solo).toMatchObject({ tier: 'MASTER', lp: 120, division: null, since: 100 })
    expect(p.flex).toMatchObject({ tier: 'GOLD', division: 'I', since: 250 })
    expect(peakFromReadings([row('solo', 'GOLD', 'I', 0, 10)], 50)).toEqual({ solo: null, flex: null })
  })
})

describe('minimum rank of a seat', () => {
  it('reads « Diamant IV+ », no division from Master up', () => {
    expect(minRankLabel({ tier: 'DIAMOND', division: 'IV' }, fr)).toBe('Diamant IV+')
    expect(minRankLabel({ tier: 'MASTER', division: null }, fr)).toBe('Maître+')
    expect(sanitizeMinRank({ tier: 'MASTER', division: 'II' })).toEqual({ tier: 'MASTER', division: null })
    expect(sanitizeMinRank({ tier: 'GOLD' })).toEqual({ tier: 'GOLD', division: 'IV' })
    expect(sanitizeMinRank({ tier: 'WOOD' })).toBeNull()
  })
})

describe('free strengths', () => {
  it('keeps hand-written labels and fundamentals, 4 at most, no duplicate', () => {
    expect(cleanFreeTraits(['trades', '  Shotcall   en anglais ', 'TRADES', '', 3], 4)).toEqual(['trades', 'Shotcall en anglais'])
    expect(addFreeTrait(['a', 'b', 'c', 'd'], 'e', 4)).toEqual(['a', 'b', 'c', 'd'])
    expect(cleanFreeTraits(['x'.repeat(60)], 4)[0]).toHaveLength(40)
  })
})

describe('settings and helpers', () => {
  it('sanitizes a stored rank setting', () => {
    expect(sanitizeRankSetting({ mode: 'peak', lp: false })).toEqual({ ...DEFAULT_RANK_SETTING, mode: 'peak', lp: false })
    expect(sanitizeRankSetting('x')).toEqual(DEFAULT_RANK_SETTING)
  })

  it('places a pop-up beside the zone, inside the window', () => {
    const view = { w: 1440, h: 900 }
    expect(placePopup({ x: 100, y: 300, w: 200, h: 100 }, { w: 400, h: 300 }, view)).toEqual({ x: 310, y: 300 })
    expect(placePopup({ x: 1100, y: 300, w: 200, h: 100 }, { w: 400, h: 300 }, view)).toEqual({ x: 690, y: 300 })
    expect(placePopup({ x: 100, y: 800, w: 1240, h: 60 }, { w: 400, h: 300 }, view)).toEqual({ x: 100, y: 490 })
    expect(minutesAgo(Date.now() - 4 * 60_000)).toBe(4)
    expect(minutesAgo(null)).toBeNull()
  })
})

// 05/12: the stats line is common to every card of a multi announcement; a card set apart keeps only its rank mode.
describe('cardRankSetting', () => {
  it('keeps the card own mode and takes the common stats', async () => {
    const { cardRankSetting } = await import('../../src/lib/lftEditorCore')
    const common = { mode: 'current' as const, stats: true, lp: true, winRate: false, games: true }
    expect(cardRankSetting(undefined, common)).toBe(common)
    expect(cardRankSetting({ mode: 'peak', stats: false, lp: false, winRate: true, games: false }, common))
      .toEqual({ mode: 'peak', stats: true, lp: true, winRate: false, games: true })
  })
})
