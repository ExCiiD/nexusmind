/**
 * Lot 19 · the weekly curves of the tracked KPIs: calendar weeks, each week's games through the screens' OWN
 * computations (teamKpis for the Stats collectives, sessionSheets / buildPlayerSessionStats for the sheets), the
 * « point posé » week and value, and the loader that reads the same games as the Stats collectives.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const sheets = vi.hoisted(() => ({ sessionSheets: vi.fn(), buildPlayerSessionStats: vi.fn() }))
vi.mock('../../src/lib/collectiveStatsCore', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/collectiveStatsCore')>()),
  sessionSheets: sheets.sessionSheets,
}))
vi.mock('../../src/lib/playerSessionStatsCore', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/playerSessionStatsCore')>()),
  buildPlayerSessionStats: sheets.buildPlayerSessionStats,
}))

import { calendarWeeks, kpiWeekSeries, weekOfDay, type KpiSeriesInputs } from '../../src/lib/followupKpiSeriesCore'
import { teamKpis, type DatedMatch, type DatedSessionGame } from '../../src/lib/collectiveStatsCore'
import { loadKpiSeries, resetKpiSeriesCacheForTests } from '../../src/lib/collectiveStatsData'
import { FOLLOWUP_KPI_CATALOG } from '../../src/lib/teamFollowup'

const NOW = new Date(2026, 11, 3, 12).getTime() // Thursday 3 Dec 2026, week of Monday 30/11
const members = ['p1', 'p2', 'p3', 'p4', 'p5'].map((puuid, i) => ({ id: `m${i}`, displayName: puuid, ign: puuid, role: '', puuid }))

function body(day: Date, win: boolean, gold = 10_000) {
  return {
    info: {
      gameDuration: 1800, gameEndTimestamp: day.getTime(),
      participants: [
        ...members.map((m) => ({ puuid: m.puuid, teamId: 100, win, kills: 2, deaths: 1, assists: 3, goldEarned: gold, totalDamageDealtToChampions: 20_000, visionScore: 30 })),
        ...[6, 7, 8, 9, 10].map((n) => ({ puuid: `x${n}`, teamId: 200, win: !win, kills: 1, deaths: 2, assists: 1 })),
      ],
    },
  }
}
const match = (day: Date, win: boolean, gold?: number): DatedMatch => ({ ...{ durationSec: 1800, participants: body(day, win, gold).info.participants }, playedAt: day.getTime(), source: 'flex' })

beforeEach(() => { sheets.sessionSheets.mockReset(); sheets.buildPlayerSessionStats.mockReset(); resetKpiSeriesCacheForTests() })

describe('calendar weeks', () => {
  it('local Mondays, oldest first, the last one holding now', () => {
    expect(calendarWeeks(NOW, 3).map((w) => w.start)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30'])
    expect(weekOfDay('2026-11-26').start).toBe('2026-11-23')
    expect(weekOfDay('2026-11-30').start).toBe('2026-11-30')
  })
})

describe('kpiWeekSeries', () => {
  it('Stats collectives KPIs: each week = teamKpis over that week\'s games; null without a game', () => {
    const thisWeek = [match(new Date(2026, 11, 1, 20), true), match(new Date(2026, 11, 2, 20), false, 12_000)]
    const lastWeek = [match(new Date(2026, 10, 25, 20), true)]
    const inputs: KpiSeriesInputs = { members, matches: [...thisWeek, ...lastWeek], minTogether: 3, sessions: null }
    const s = kpiWeekSeries(inputs, [
      { id: 'k-wr', kpiKey: 'winRate', source: 'collective', pinnedOn: '2026-11-24' },
      { id: 'k-gm', kpiKey: 'goldPerMin', source: 'collective', pinnedOn: '2026-10-01' },
    ], { now: NOW, weeks: 3, myUserId: null })
    expect(s.weekStarts).toEqual(['2026-11-16', '2026-11-23', '2026-11-30'])
    expect(s.byKpi['k-wr'].weekly).toEqual([null, 100, 50])
    expect(s.byKpi['k-wr']).toMatchObject({ pointSetWeek: 1, pinnedValue: 100 })
    // Exactly the Stats collectives computation, not a copy of it.
    expect(s.byKpi['k-gm'].weekly[2]).toBe(teamKpis(members, thisWeek, 3).goldPerMin)
    // A « point posé » older than the weeks shown: no index, the value of its own week (no game then: null).
    expect(s.byKpi['k-gm']).toMatchObject({ pointSetWeek: null, pinnedValue: null })
    expect(s.mine).toEqual({})
  })

  it('session sheet KPIs: sessionSheets over the week\'s session games, divided as the sheets screen does', () => {
    const g = (day: Date): DatedSessionGame => ({ playedAt: day.getTime(), source: 'scrim', sessionId: 's', input: { id: 'g', matchId: 'm', matchJson: {}, ourTeamId: 100, timelineSummary: null } as never })
    const team = {
      gamesCounted: 4, goldLead: { avgAt10: 320, avgAt15: -150, avgAt20: null },
      fightConversion: { ratePct: 62.5 },
      objectives: { dragons: { ours: 6, theirs: 2 }, grubs: { ours: 3, theirs: 3 }, herald: { ours: 1, theirs: 1 }, baron: { ours: 2, theirs: 0 }, towers: { ours: 20, theirs: 8 },
        firsts: { blood: { us: 3, them: 1, games: 4 }, tower: { us: 1, them: 3, games: 4 }, dragon: { us: 2, them: 2, games: 4 }, herald: { us: 0, them: 0, games: 0 } } },
    }
    sheets.sessionSheets.mockReturnValue({ sessions: 1, games: 4, team, players: [] })
    const inputs: KpiSeriesInputs = { members, matches: [], minTogether: 3, sessions: { games: [g(new Date(2026, 11, 1, 20))], members: [] } }
    const keys = ['goldLead10', 'goldLead20', 'fightConversion', 'firstBlood', 'firstHerald', 'dragonsPerGame', 'towersPerGame']
    const s = kpiWeekSeries(inputs, keys.map((k) => ({ id: k, kpiKey: k, source: 'sheet' as const, pinnedOn: '2026-12-01' })), { now: NOW, weeks: 2, myUserId: null })
    expect(Object.fromEntries(keys.map((k) => [k, s.byKpi[k].weekly]))).toEqual({
      goldLead10: [null, 320], goldLead20: [null, null], fightConversion: [null, 62.5], firstBlood: [null, 75],
      firstHerald: [null, null], dragonsPerGame: [null, 1.5], towersPerGame: [null, 5],
    })
    // One sheets computation per week with games, shared by every sheet KPI.
    expect(sheets.sessionSheets).toHaveBeenCalledTimes(1)
  })

  it('« Ta progression »: my own sheet tiles per week, from buildPlayerSessionStats; nothing for the others', () => {
    const g = (day: Date): DatedSessionGame => ({ playedAt: day.getTime(), source: 'scrim', sessionId: 's', input: { id: 'g' } as never })
    sheets.buildPlayerSessionStats.mockReturnValue([
      { source: 'team', memberId: 'me', gamesCounted: 2, total: { base: { averages: { kda: 3.5, csPerMin: 7.2, goldPerMin: 410, damagePerMin: 620, visionScore: 21, deaths: 3.1 }, shares: { damagePct: 24, kpPct: 61 } } } },
      { source: 'team', memberId: 'other', gamesCounted: 2, total: { base: { averages: { kda: 9 }, shares: {} } } },
    ])
    const inputs: KpiSeriesInputs = { members, matches: [], minTogether: 3, sessions: { games: [g(new Date(2026, 11, 2, 20))], members: [] } }
    const s = kpiWeekSeries(inputs, [], { now: NOW, weeks: 2, myUserId: 'me' })
    expect(Object.keys(s.mine).sort()).toEqual(FOLLOWUP_KPI_CATALOG.filter((d) => d.scope === 'player').map((d) => d.key).sort())
    expect(s.mine['player.kda']).toEqual([null, 3.5])
    expect(s.mine['player.kp']).toEqual([null, 61])
    expect(s.mine['player.deaths']).toEqual([null, 3.1])
    expect(sheets.buildPlayerSessionStats).toHaveBeenCalledTimes(1)
    expect(kpiWeekSeries(inputs, [], { now: NOW, weeks: 2, myUserId: 'nobody' }).mine['player.kda']).toEqual([null, null])
  })

  it('an unknown key gives a null curve instead of failing', () => {
    const s = kpiWeekSeries({ members, matches: [match(new Date(2026, 11, 1), true)], minTogether: 3, sessions: null },
      [{ id: 'k', kpiKey: 'nope', source: 'collective', pinnedOn: '2026-12-01' }], { now: NOW, weeks: 2, myUserId: null })
    expect(s.byKpi.k.weekly).toEqual([null, null])
  })
})

describe('loadKpiSeries', () => {
  it('reads the Stats collectives games (flex lists, bodies, session games) from the oldest week needed, kept 5 min', async () => {
    const listFlexIds = vi.fn(async (_puuid: string, _region: string, _sinceSec: number) => ['EUW1_1', 'EUW1_2'])
    const bodies = vi.fn(async () => new Map<string, unknown>([['EUW1_1', body(new Date(2026, 11, 1, 20), true)], ['EUW1_2', body(new Date(2026, 10, 25, 20), false)]]))
    const deps = {
      roster: async () => members.map((m) => ({ ...m, region: 'EUW1' })),
      listFlexIds, bodies,
      customs: async () => [],
      reference: () => null,
      now: () => NOW,
    }
    const kpis = [{ id: 'k', kpiKey: 'winRate', source: 'collective' as const, pinnedOn: '2026-11-02' }]
    const s = await loadKpiSeries('team1', kpis, deps, { weeks: 3, myUserId: null })
    expect(s.byKpi.k.weekly).toEqual([null, 0, 100])
    // The « point posé » week (2/11) is older than the 3 weeks: the lists start there.
    expect(listFlexIds.mock.calls[0][2]).toBe(Math.floor(new Date(2026, 10, 2).getTime() / 1000))
    await loadKpiSeries('team1', kpis, deps, { weeks: 3, myUserId: null })
    expect(bodies).toHaveBeenCalledTimes(1)
  })
})
