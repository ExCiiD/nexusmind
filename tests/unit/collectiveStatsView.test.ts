import { describe, expect, it } from 'vitest'
import { carryRows, carryScale, kpiDelta, refGap, sortPlayers, teamTotals, weeklyTrend, weeklyWinRates, minutesOf } from '../../src/lib/collectiveStatsView'
import type { SynergyPlayerStats } from '../../src/lib/synergyStats'
import type { RankReferenceTable } from '../../src/lib/rankReferenceCore'

function player(id: string, role: string, over: Partial<SynergyPlayerStats> & { a?: Partial<SynergyPlayerStats['averages']>; s?: Partial<SynergyPlayerStats['shares']> } = {}): SynergyPlayerStats {
  const { a, s, ...rest } = over
  return {
    memberId: id, displayName: id, role, gamesPlayed: 20, wins: 12, winRate: 60,
    averages: { kda: 3, kills: 5, deaths: 3, assists: 4, cs: 200, csPerMin: 8, damage: 25000, damagePerMin: 1000, damageTaken: 15000, ccTime: 10, visionScore: 25, wardsPlaced: 10, wardsKilled: 3, controlWards: 2, gold: 12000, goldPerMin: 480, xpPerMin: 500, damagePerGold: 2, ...a },
    shares: { damagePct: 20, goldPct: 20, visionPct: 20, damageTakenPct: 20, ccPct: 20, kpPct: 60, ...s },
    byChampion: [],
    ...rest,
  }
}

const table = {
  v: 1, source: 'lobbies', labelKey: 'x', season: 2026, patches: [], builtAt: '', games: 1, queueId: 420, minDurationSec: 900,
  roles: { BOTTOM: { kda: { n: 1, mean: 3 }, csm: { n: 1, mean: 8 }, goldm: { n: 1, mean: 400 }, dmgm: { n: 1, mean: 1000 }, kp: { n: 1, mean: 50 }, vspm: { n: 1, mean: 1 } } },
} as unknown as RankReferenceTable

describe('teamTotals', () => {
  it('sums per-game figures, KDA from the sums, KP weighted by games', () => {
    const t = teamTotals([player('a', 'TOP'), player('b', 'MID', { gamesPlayed: 10, wins: 4, s: { kpPct: 30 } })], 20)
    expect(t.kills).toBe(10)
    expect(t.kda).toBeCloseTo((10 + 8) / 6)
    expect(t.goldPerMin).toBe(960)
    expect(t.kpPct).toBeCloseTo((60 * 20 + 30 * 10) / 30)
    expect(t.winRate).toBeCloseTo((16 / 30) * 100)
  })

  it('uses the exact team wins when the backend sends them', () => {
    expect(teamTotals([player('a', 'TOP')], 63, 39).winRate).toBeCloseTo(61.9, 1)
  })
})

describe('kpiDelta', () => {
  it('is null without the window before, never 0 made up', () => {
    expect(kpiDelta(62, undefined)).toBeNull()
    expect(kpiDelta(62, 58)).toBe(4)
  })
})

describe('sortPlayers', () => {
  const rows = [player('a', 'TOP', { winRate: 50 }), player('b', 'MID', { winRate: 70 }), player('c', 'ADC', { winRate: 50 })]
  it('sorts by any column, ties keep the lane order', () => {
    expect(sortPlayers(rows, 'winRate', 'desc').map((p) => p.memberId)).toEqual(['b', 'a', 'c'])
    expect(sortPlayers(rows, 'winRate', 'asc').map((p) => p.memberId)).toEqual(['a', 'c', 'b'])
    expect(sortPlayers(rows, 'name', 'desc').map((p) => p.memberId)).toEqual(['a', 'b', 'c'])
  })
})

describe('refGap', () => {
  it('tints above / below the role reference, nothing under 5 %, capped strength', () => {
    expect(refGap(player('r', 'ADC', { a: { goldPerMin: 500 } }), 'goldPerMin', table)).toMatchObject({ tone: 'above', reference: 400 })
    expect(refGap(player('r', 'ADC', { a: { goldPerMin: 410 } }), 'goldPerMin', table)?.tone).toBeNull()
    expect(refGap(player('r', 'ADC', { a: { kda: 1 } }), 'kda', table)).toMatchObject({ tone: 'below', strength: 1 })
  })

  it('compares vision per minute (the table shows it per game)', () => {
    // 25 VS over 25 min = 1 / min = the reference
    expect(minutesOf(player('r', 'ADC'))).toBe(25)
    expect(refGap(player('r', 'ADC'), 'visionScore', table)?.tone).toBeNull()
  })

  it('no tint without a reference, a known role, or enough games', () => {
    expect(refGap(player('r', 'ADC'), 'kda', null)).toBeNull()
    expect(refGap(player('r', 'TOP'), 'kda', table)).toBeNull()
    expect(refGap(player('r', 'ADC', { gamesPlayed: 3 }), 'kda', table)).toBeNull()
  })
})

describe('weekly', () => {
  const w = (games: number, wins: number) => ({ weekStart: '2026-11-01', games, wins })
  it('WR per week, null for an empty week', () => {
    expect(weeklyWinRates([w(2, 1), w(0, 0)])).toEqual([50, null])
  })
  it('trend = last half minus first half, null under 4 weeks with games', () => {
    expect(weeklyTrend([w(4, 2), w(4, 2), w(4, 2), w(4, 2), w(5, 3), w(5, 3), w(5, 3), w(5, 3)])).toBe(10)
    expect(weeklyTrend([w(4, 2), w(0, 0), w(4, 2), w(0, 0), w(4, 2)])).toBeNull()
  })
})

describe('carryRows', () => {
  it('sorts by damage share, marks who gives back more than they take, common scale', () => {
    const rows = carryRows([player('lumi', 'SUPPORT', { s: { damagePct: 5.5, goldPct: 13 } }), player('rook', 'ADC', { s: { damagePct: 29.4, goldPct: 24.4 } })])
    expect(rows.map((r) => [r.memberId, r.givesBack])).toEqual([['rook', true], ['lumi', false]])
    expect(carryScale(rows)).toBe(30)
  })
})

import { fromCollective, perGameOf, pctOf } from '../../src/lib/collectiveStatsView'

describe('session sheets and « Exclure les flex » (02/12)', () => {
  it('divides totals per game, null without data (never 0)', () => {
    expect(perGameOf(12, 4)).toBe(3)
    expect(perGameOf(null, 4)).toBeNull()
    expect(perGameOf(5, 0)).toBeNull()
    expect(pctOf(3, 4)).toBe(75)
    expect(pctOf(3, 0)).toBeNull()
  })

  it('maps the view without flex and the sheets, one level deep', () => {
    const kpis = { games: 10, wins: 6, losses: 4, winRate: 60, kda: 3, perGame: null, goldPerMin: 2000, damagePerMin: 3000, visionPerGame: 190, sources: { flex: 4, scrim: 6, tournament: 0 } }
    const base = { matchCount: 10, candidateCount: 0, membersResolved: 5, membersWithGames: 5, fetchedAt: 1, source: 'all' as const, period: '30d' as const,
      sources: { flex: 4, scrim: 6, tournament: 0 }, team: kpis, previousTeam: null, weeks: [], players: [] }
    const sheets = { sessions: 2, games: 5, team: null, players: [] }
    const v = fromCollective({ ...base, sessionSheets: sheets, withoutFlex: { ...base, matchCount: 6, sessionSheets: null, withoutFlex: null } })
    expect(v.sessionSheets).toBe(sheets)
    expect(v.withoutFlex?.matchCount).toBe(6)
    expect(v.withoutFlex?.withoutFlex).toBeNull()
    expect(v.previous).toBeNull()
  })
})
