import { describe, expect, it } from 'vitest'
import { groupBySession, type RiotGameEntry, type SessionSummary } from '@/pages/History/HistoryPage'
import { filterGroupsByKind } from '@/pages/History/historyGrouping'

const game = (id: string | null, matchId: string, endAt: string): RiotGameEntry => ({
  gameId: id, matchId, champion: 'Ahri', opponentChampion: null, role: 'MIDDLE', kills: 1, deaths: 1, assists: 1, cs: 100, visionScore: 10, duration: 1800,
  win: true, gameEndAt: endAt, accountName: 'me', imported: !!id, reviewed: false, reviewStatus: 'pending',
})
const session = (id: string, gameIds: string[]): SessionSummary => ({
  id, objectiveId: 'vision_control', subObjective: null, customNote: null, status: 'completed', date: '2026-11-29T18:00:00', aiSummary: null, sessionConclusion: null,
  gamesPlayed: gameIds.length, reviewsCompleted: 0, wins: 0, losses: 0, objectiveSuccessRate: null, avgKDA: 0, avgCSPerMin: 0,
  games: gameIds.map((g) => ({ id: g }) as SessionSummary['games'][number]),
})

describe('history groups', () => {
  it('puts each game in its session and the others in auto sessions cut at breaks of more than 3 h', () => {
    const games = [
      game('g1', 'm1', '2026-11-29T20:00:00'), game('g2', 'm2', '2026-11-29T19:00:00'),
      game('g3', 'm3', '2026-11-28T21:00:00'), game(null, 'm4', '2026-11-28T15:00:00'), game('g5', 'm5', '2026-11-27T12:00:00'),
    ]
    const groups = groupBySession(games, [session('s1', ['g1', 'g2'])])
    expect(groups.map((g) => [g.key, g.games.length, g.auto])).toEqual([
      ['s:s1', 2, false], ['a:2026-11-28T21:00:00', 1, true], ['a:2026-11-28T15:00:00', 1, true], ['a:2026-11-27T12:00:00', 1, true],
    ])
  })

  // 03/12, the user's bug: an evening of scrims past midnight was cut in two « Session du … · auto ».
  it('keeps an evening past midnight in one auto session', () => {
    const games = [game(null, 'olaf', '2026-12-03T00:40:00'), game(null, 'ksante', '2026-12-02T23:55:00'), game(null, 'ambessa', '2026-12-02T23:10:00')]
    const groups = groupBySession(games, [])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ auto: true, day: '2026-12-02', team: null })
    expect(groups[0].games.map((g) => g.matchId)).toEqual(['olaf', 'ksante', 'ambessa'])
  })

  it('makes two sessions of two evenings of the same day (a break of more than 3 h)', () => {
    const games = [game(null, 'late', '2026-12-02T22:30:00'), game(null, 'noon2', '2026-12-02T13:10:00'), game(null, 'noon1', '2026-12-02T12:30:00')]
    const groups = groupBySession(games, [])
    expect(groups.map((g) => g.games.map((x) => x.matchId))).toEqual([['late'], ['noon2', 'noon1']])
  })

  it('cuts at a break between the end of a game and the start of the next, not between their ends', () => {
    // 30 min games: 3 h 20 between the ends, 2 h 50 between the end of one and the start of the next: one session.
    const games = [game(null, 'b', '2026-12-02T23:20:00'), game(null, 'a', '2026-12-02T20:00:00')]
    expect(groupBySession(games, [])).toHaveLength(1)
  })

  it('puts the games of a team session under it, past midnight too, before the auto grouping', () => {
    const team = { sessionId: 'ts1', calendarEventId: 'ev1', title: 'Scrim', opponent: 'Karmine Academy', startsAt: '2026-12-02T21:00:00', kind: 'scrim' }
    const teamOf = new Map([['jax', team], ['gwen', team], ['teemo', team]])
    const games = [game(null, 'teemo', '2026-12-03T00:30:00'), game('x', 'solo', '2026-12-02T23:59:00'), game(null, 'gwen', '2026-12-02T23:40:00'), game(null, 'jax', '2026-12-02T22:50:00')]
    const groups = groupBySession(games, [session('off', ['x'])].map((s) => ({ ...s, objectiveId: '__review_only__' })), teamOf)
    expect(groups.map((g) => [g.key, g.games.map((x) => x.matchId)])).toEqual([['t:ts1', ['teemo', 'gwen', 'jax']], ['a:2026-12-02T23:59:00', ['solo']]])
    expect(groups[0]).toMatchObject({ team, auto: false, day: '2026-12-02', session: null })
    // The auto group of a single off-session container keeps it (its delete and sheet).
    expect(groups[1].session?.id).toBe('off')
  })

  it('shows a game once: the team session wins over the solo session, which says where its games went', () => {
    const team = { sessionId: 'ts1', calendarEventId: 'ev1', title: 'Scrim', opponent: 'Nova', startsAt: '2026-12-02T21:00:00', kind: 'scrim' }
    const games = [game('g2', 'm2', '2026-12-02T23:00:00'), game('g1', 'm1', '2026-12-02T22:00:00'), game('g0', 'm0', '2026-12-02T20:00:00')]
    const groups = groupBySession(games, [session('s1', ['g2', 'g1', 'g0'])], new Map([['m1', team], ['m2', team]]))
    expect(groups.map((g) => [g.key, g.kind, g.games.map((x) => x.matchId)])).toEqual([['t:ts1', 'team', ['m2', 'm1']], ['s:s1', 'solo', ['m0']]])
    expect(groups[1].inTeam).toEqual([{ team, count: 2 }])
    expect(games.length).toBe(groups.reduce((n, g) => n + g.games.length, 0))
  })

  it('keeps a solo session whose games all went to a team session, at the time of those games', () => {
    const team = { sessionId: 'ts1', calendarEventId: 'ev1', title: 'Scrim', opponent: null, startsAt: '2026-12-02T21:00:00', kind: 'scrim' }
    const groups = groupBySession([game('g1', 'm1', '2026-12-02T22:00:00'), game(null, 'x', '2026-11-30T20:00:00')], [session('s1', ['g1'])], new Map([['m1', team]]))
    expect(groups.map((g) => [g.key, g.games.length])).toEqual([['t:ts1', 1], ['s:s1', 0], ['a:2026-11-30T20:00:00', 1]])
  })

  it('filters Tout / Solo / Équipe (Solo holds the auto sessions)', () => {
    const team = { sessionId: 'ts1', calendarEventId: 'ev1', title: 'Scrim', opponent: null, startsAt: '2026-12-02T21:00:00', kind: 'scrim' }
    const groups = groupBySession([game(null, 'm1', '2026-12-02T22:00:00'), game('g5', 'm5', '2026-12-01T12:00:00'), game(null, 'm9', '2026-11-28T12:00:00')], [session('s5', ['g5'])], new Map([['m1', team]]))
    expect(filterGroupsByKind(groups, 'team').map((g) => g.kind)).toEqual(['team'])
    expect(filterGroupsByKind(groups, 'solo').map((g) => g.kind)).toEqual(['solo', 'auto'])
    expect(filterGroupsByKind(groups, 'all')).toHaveLength(3)
  })
})

import { overlapping } from '@/pages/History/useTeamSessionOfMatch'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'

describe('history: team sessions read for my games', () => {
  const row = (id: string, startsAt: string, endsAt: string, kind: TeamSessionHistoryRow['kind'] = 'scrim', games = 1) =>
    ({ sessionId: id, calendarEventId: 'e' + id, kind, title: id, opponent: null, startsAt, endsAt, format: null, games: Array.from({ length: games }, (_, i) => ({ gameId: id + i, win: true, durationSec: 1800 })), wins: 1, losses: 0, playedSec: 0, objectives: { total: 0, held: 0, judged: 0 }, hasNotes: false, review: 'none' }) as TeamSessionHistoryRow
  it('keeps only the sessions with games whose slot covers one of my games (late games included)', () => {
    const rows = [row('evening', '2026-12-02T20:00:00', '2026-12-02T22:00:00'), row('meeting', '2026-12-02T20:00:00', '2026-12-02T21:00:00', 'meeting'),
      row('empty', '2026-12-02T20:00:00', '2026-12-02T22:00:00', 'scrim', 0), row('lastWeek', '2026-11-25T20:00:00', '2026-11-25T22:00:00')]
    expect(overlapping(rows, [Date.parse('2026-12-03T00:40:00')]).map((r) => r.sessionId)).toEqual(['evening'])
  })
})

import { mergeSessionGames, sheetPathOf } from '@/pages/History/HistoryPage'

describe('history: sessions older than the Riot list', () => {
  const full = (id: string, endAt: string) => ({ id, matchId: 'old-' + id, champion: 'Ahri', opponentChampion: null, role: 'MIDDLE', kills: 1, deaths: 2, assists: 3, cs: 100, visionScore: 10, duration: 1800, win: false, gameEndAt: endAt, reviewStatus: 'pending', review: null }) as unknown as SessionSummary['games'][number]
  it('keeps their games, so the session and its sheet stay reachable', () => {
    const s: SessionSummary = { ...session('s9', []), games: [full('g9', '2026-10-01T20:00:00'), full('g8', '2026-10-01T19:00:00')] }
    const merged = mergeSessionGames([game('g1', 'm1', '2026-11-29T20:00:00')], [s])
    expect(merged.map((g) => g.gameId)).toEqual(['g1', 'g9', 'g8'])
    expect(groupBySession(merged, [s]).map((g) => g.key)).toEqual(['a:2026-11-29T20:00:00', 's:s9'])
  })
  it('gives each game of a session its sheet path (rank in the session), none without a session', () => {
    const s: SessionSummary = { ...session('s1', []), games: [full('a', '2026-11-01T10:00:00'), full('b', '2026-11-01T12:00:00')] }
    expect(sheetPathOf(s, game('b', 'mb', '2026-11-01T12:00:00'))).toBe('/history/session/s1/stats?game=2')
    expect(sheetPathOf(null, game('b', 'mb', '2026-11-01T12:00:00'))).toBeUndefined()
  })
})
