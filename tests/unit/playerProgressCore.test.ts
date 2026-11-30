import { describe, it, expect } from 'vitest'
import {
  buildProgress, clampWindow, filterRows, indicatorStats, mistakeTrends, patchesOf, progressRowOf, quantile, statsSplits, trendOf,
  type ProgressGameRow,
} from '../../src/lib/playerProgressCore'

const ME = 'm'.repeat(30)
const OPP = 'o'.repeat(30)
const NOW = Date.UTC(2026, 10, 30, 12)
const HOUR = 3600_000

function body(over: Record<string, unknown> = {}, me: Record<string, unknown> = {}) {
  return {
    metadata: { matchId: 'EUW1_1' },
    info: {
      queueId: 420, gameVersion: '16.23.512.1234', gameDuration: 1800, gameEndTimestamp: Date.UTC(2026, 10, 29, 21),
      participants: [
        { puuid: ME, participantId: 3, teamId: 100, teamPosition: 'MIDDLE', championName: 'Ahri', win: true, kills: 7, deaths: 2, assists: 9, totalMinionsKilled: 220, neutralMinionsKilled: 20, visionScore: 30, ...me },
        { puuid: OPP, participantId: 8, teamId: 200, teamPosition: 'MIDDLE', championName: 'Syndra', win: false, kills: 2, deaths: 7, assists: 3 },
      ],
      ...over,
    },
  }
}
const timeline = {
  info: {
    frames: [
      { timestamp: 0, participantFrames: {}, events: [] },
      { timestamp: 600_000, participantFrames: {}, events: [{ type: 'CHAMPION_KILL', victimId: 3, timestamp: 590_000 }, { type: 'CHAMPION_KILL', victimId: 8, timestamp: 595_000 }] },
      { timestamp: 900_100, participantFrames: { 3: { totalGold: 6000 }, 8: { totalGold: 4660 } }, events: [{ type: 'CHAMPION_KILL', victimId: 3, timestamp: 899_000 }] },
      { timestamp: 960_000, participantFrames: {}, events: [{ type: 'CHAMPION_KILL', victimId: 3, timestamp: 950_000 }] },
    ],
  },
}

describe('progressRowOf', () => {
  it('reads one game: K/D/A, CS and vision per minute, patch, gold diff at 15:00 vs the lane opponent, deaths before 15:00', () => {
    const r = progressRowOf(body(), timeline, ME)!
    expect(r).toMatchObject({
      matchId: 'EUW1_1', queueId: 420, role: 'MIDDLE', champion: 'Ahri', patch: '16.23', win: true, durationSec: 1800,
      kills: 7, deaths: 2, assists: 9, kda: 8, csPerMin: 8, visionPerMin: 1, goldDiff15: 1340, deathsBefore15: 2,
    })
    expect(r.score === null || (r.score >= 0 && r.score <= 10)).toBe(true)
  })

  it('without timeline: gold diff and early deaths are null; remakes and strangers are null', () => {
    expect(progressRowOf(body(), null, ME)).toMatchObject({ goldDiff15: null, deathsBefore15: null })
    expect(progressRowOf(body({ gameDuration: 200 }), timeline, ME)).toBeNull()
    expect(progressRowOf(body(), timeline, 'x'.repeat(30))).toBeNull()
    expect(progressRowOf(null, null, ME)).toBeNull()
  })

  it('no gold diff without a lane opponent or in a game shorter than 15 min', () => {
    expect(progressRowOf(body({}, { teamPosition: '' , individualPosition: '' }), timeline, ME)?.goldDiff15).toBeNull()
    expect(progressRowOf(body({ gameDuration: 840 }), timeline, ME)?.goldDiff15).toBeNull()
  })
})

let n = 0
function row(over: Partial<ProgressGameRow> = {}): ProgressGameRow {
  n++
  return {
    matchId: `EUW1_${n}`, playedAt: NOW - n * HOUR * 5, queueId: 420, role: 'MIDDLE', champion: 'Ahri', patch: '16.23', win: true,
    durationSec: 1800, kills: 5, deaths: 3, assists: 5, kda: 3.33, csPerMin: 7, visionPerMin: 1, goldDiff15: 100, deathsBefore15: 1, score: 6,
    ...over,
  }
}

describe('filters', () => {
  it('keeps the current season, the queue, role, patch and champion, newest first, one row per match', () => {
    const a = row({ playedAt: NOW - HOUR })
    const b = row({ playedAt: NOW - 2 * HOUR, queueId: 440 })
    const old = row({ playedAt: Date.UTC(2025, 11, 31) })
    const aram = row({ queueId: 450 })
    const top = row({ role: 'TOP' })
    expect(filterRows([b, a, a, old, aram, top], {}, NOW).map((r) => r.matchId)).toEqual([a.matchId, b.matchId, top.matchId])
    expect(filterRows([a, b], { queue: 'flex' }, NOW)).toEqual([b])
    expect(filterRows([a, top], { role: 'TOP' }, NOW)).toEqual([top])
    expect(filterRows([a, row({ patch: '16.22' })], { patch: '16.22' }, NOW)).toHaveLength(1)
    expect(filterRows([a, row({ champion: 'Syndra' })], { champion: 'Syndra' }, NOW)).toHaveLength(1)
  })

  it('lists the patches newest first with their count', () => {
    expect(patchesOf([row({ patch: '16.9' }), row({ patch: '16.10' }), row({ patch: '16.10' }), row({ patch: '' })]))
      .toEqual([{ patch: '16.10', games: 2 }, { patch: '16.9', games: 1 }])
  })
})

describe('base and trend', () => {
  it('quantile interpolates like a spreadsheet', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75)
    expect(quantile([], 0.5)).toBeNull()
  })

  it('trend: up / down / stable at the threshold, better by polarity, unknown under 5 games', () => {
    expect(trendOf([2, 2, 2, 2, 2], [1, 1, 1, 1, 1], 0.5, true)).toMatchObject({ direction: 'up', better: true, recent: 2, previous: 1, nRecent: 5, nPrevious: 5 })
    expect(trendOf([2, 2, 2, 2, 2], [1, 1, 1, 1, 1], 0.5, false)).toMatchObject({ direction: 'up', better: false })
    expect(trendOf([1.3, 1.3, 1.3, 1.3, 1.3], [1, 1, 1, 1, 1], 0.3, true)).toMatchObject({ direction: 'up' })
    expect(trendOf([1.2, 1.2, 1.2, 1.2, 1.2], [1, 1, 1, 1, 1], 0.3, true)).toMatchObject({ direction: 'stable', better: null })
    expect(trendOf([1, 1, 1, 1], [2, 2, 2, 2, 2], 0.3, true)).toMatchObject({ direction: 'unknown', nRecent: 4 })
  })

  it('« Ta base »: median, p25, p75 of the last window; winrate as a rate; last game; series over 2 windows oldest first', () => {
    const recent = Array.from({ length: 20 }, (_, i) => row({ csPerMin: i + 1, win: i % 2 === 0, deathsBefore15: 1 }))
    const previous = Array.from({ length: 20 }, () => row({ csPerMin: 1, win: false, deathsBefore15: 3 }))
    const stats = indicatorStats([...recent, ...previous])
    const cs = stats.find((s) => s.key === 'csPerMin')!
    expect(cs).toMatchObject({ n: 20, base: { median: 10.5, p25: 5.75, p75: 15.25 }, value: 10.5, last: 1 })
    expect(cs.trend).toMatchObject({ direction: 'up', better: true, nRecent: 20, nPrevious: 20, threshold: 0.3 })
    expect(cs.series).toHaveLength(40)
    expect(cs.series[39]).toBe(1)
    expect(cs.series[38]).toBe(2)
    const wr = stats.find((s) => s.key === 'winrate')!
    expect(wr).toMatchObject({ value: 0.5, base: { median: 0.5, p25: 0.5, p75: 0.5 } })
    expect(wr.trend).toMatchObject({ direction: 'up', better: true })
    expect(stats.find((s) => s.key === 'deathsBefore15')!.trend).toMatchObject({ direction: 'down', better: true })
  })

  it('a game without timeline does not count in the gold base', () => {
    const stats = indicatorStats([row({ goldDiff15: null }), row({ goldDiff15: 200 })])
    expect(stats.find((s) => s.key === 'goldDiff15')).toMatchObject({ n: 1, base: { median: 200 }, last: null })
  })
})

describe('mistakeTrends', () => {
  it('per tag: games with it, per game, base of the window before, trend going down is better; untracked games left out', () => {
    const rows = Array.from({ length: 40 }, () => row())
    const tracked = rows.map((r, i) => ({
      matchId: r.matchId,
      mistakes: i < 20
        ? (i % 2 === 0 ? [{ tagSlug: 'death-no-vision', label: 'Mort sans vision' }] : [])
        : [{ tagSlug: 'death-no-vision', label: 'Mort sans vision' }, { tagSlug: 'death-no-vision', label: 'Mort sans vision' }],
    }))
    tracked.splice(5, 1) // one game not imported
    const [t] = mistakeTrends(rows, tracked)
    expect(t).toMatchObject({ tagSlug: 'death-no-vision', label: 'Mort sans vision', games: 20 })
    expect(t.trend).toMatchObject({ direction: 'down', better: true, threshold: 0.2 })
    expect(t.trend.previous).toBe(2)
    expect(t.series).toHaveLength(39)
  })
})

describe('statsSplits', () => {
  it('ahead / behind at 15:00, points, buckets by length, n', () => {
    const rows = [
      row({ goldDiff15: 500, win: true, durationSec: 20 * 60 }),
      row({ goldDiff15: 300, win: false, durationSec: 28 * 60 }),
      row({ goldDiff15: -400, win: false, durationSec: 35 * 60 }),
      row({ goldDiff15: 0, win: true, durationSec: 25 * 60 }),
      row({ goldDiff15: null, win: true, durationSec: 32 * 60 }),
    ]
    const s = statsSplits(rows)
    expect(s.n).toBe(5)
    expect(s.leadAt15).toEqual({ ahead: { n: 2, wins: 1, winRate: 0.5 }, behind: { n: 1, wins: 0, winRate: 0 }, even: 1, unknown: 1 })
    expect(s.points).toHaveLength(4)
    expect(s.byDuration.map((b) => [b.key, b.n, b.toMin])).toEqual([['under25', 1, 25], ['25to32', 2, 32], ['over32', 2, null]])
  })

  it('after two losses in a row (same sitting), the two losses may be older than the window', () => {
    const t = NOW - HOUR
    const rows = [
      row({ playedAt: t, win: true, durationSec: 1800 }),
      row({ playedAt: t - HOUR, win: false }),
      row({ playedAt: t - 2 * HOUR, win: false }),
      // A long break: this loss and the next do not make a streak for the game after them.
      row({ playedAt: t - 10 * HOUR, win: false }),
    ]
    const s = statsSplits(rows, 1)
    expect(s.afterTwoLosses).toMatchObject({ n: 1, wins: 1, winRate: 1, matchIds: [rows[0].matchId] })
    expect(statsSplits(rows, 2).afterTwoLosses.n).toBe(1)
  })
})

describe('buildProgress', () => {
  it('the patch filter keeps the patch list, the window is clamped', () => {
    const rows = [row({ patch: '16.23', playedAt: NOW - HOUR }), row({ patch: '16.22', playedAt: NOW - 2 * HOUR })]
    const out = buildProgress(rows, [], { patch: '16.22', window: 3 }, NOW)
    expect(out.window).toBe(10)
    expect(out.games).toBe(1)
    expect(out.patches.map((p) => p.patch)).toEqual(['16.23', '16.22'])
    expect(out.lastGame?.patch).toBe('16.22')
    expect(clampWindow(80)).toBe(50)
    expect(clampWindow('x')).toBe(20)
  })
})
