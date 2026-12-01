import { describe, expect, it } from 'vitest'
import { groupBySession, type RiotGameEntry, type SessionSummary } from '@/pages/History/HistoryPage'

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
  it('puts each game in its session and the others of one day in a day session of their own', () => {
    const games = [
      game('g1', 'm1', '2026-11-29T20:00:00'), game('g2', 'm2', '2026-11-29T19:00:00'),
      game('g3', 'm3', '2026-11-28T21:00:00'), game(null, 'm4', '2026-11-28T15:00:00'), game('g5', 'm5', '2026-11-27T12:00:00'),
    ]
    const groups = groupBySession(games, [session('s1', ['g1', 'g2'])])
    expect(groups.map((g) => [g.key, g.games.length, g.auto])).toEqual([['s:s1', 2, false], ['d:2026-11-28', 2, true], ['d:2026-11-27', 1, true]])
  })
})

import { mergeSessionGames, sheetPathOf } from '@/pages/History/HistoryPage'

describe('history: sessions older than the Riot list', () => {
  const full = (id: string, endAt: string) => ({ id, matchId: 'old-' + id, champion: 'Ahri', opponentChampion: null, role: 'MIDDLE', kills: 1, deaths: 2, assists: 3, cs: 100, visionScore: 10, duration: 1800, win: false, gameEndAt: endAt, reviewStatus: 'pending', review: null }) as unknown as SessionSummary['games'][number]
  it('keeps their games, so the session and its sheet stay reachable', () => {
    const s: SessionSummary = { ...session('s9', []), games: [full('g9', '2026-10-01T20:00:00'), full('g8', '2026-10-01T19:00:00')] }
    const merged = mergeSessionGames([game('g1', 'm1', '2026-11-29T20:00:00')], [s])
    expect(merged.map((g) => g.gameId)).toEqual(['g1', 'g9', 'g8'])
    expect(groupBySession(merged, [s]).map((g) => g.key)).toEqual(['d:2026-11-29', 's:s9'])
  })
  it('gives each game of a session its sheet path (rank in the session), none without a session', () => {
    const s: SessionSummary = { ...session('s1', []), games: [full('a', '2026-11-01T10:00:00'), full('b', '2026-11-01T12:00:00')] }
    expect(sheetPathOf(s, game('b', 'mb', '2026-11-01T12:00:00'))).toBe('/history/session/s1/stats?game=2')
    expect(sheetPathOf(null, game('b', 'mb', '2026-11-01T12:00:00'))).toBeUndefined()
  })
})
