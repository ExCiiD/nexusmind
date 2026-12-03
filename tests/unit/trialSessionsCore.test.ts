import { describe, expect, it } from 'vitest'
import type { TeamSessionHistoryDetail } from '@/lib/teamSessionHistory'
import { TRIAL_PLAYER_KEY, combinedTrialDetail, trialIdentity, trialSessions, trialWindow } from '@/lib/trialSessionsCore'

const player = (memberId: string, displayName: string, champ: string) => ({ memberId, displayName, byChampion: [{ championKey: champ, games: 1, wins: 0, winRate: 0 }] })
const session = (id: string, startsAt: string, games: Array<{ win: boolean | null; players: any[] }>, opponent: string | null = 'Karmine') => ({
  header: { sessionId: id, calendarEventId: 'ev-' + id, kind: 'scrim', title: 'Scrim', opponent, startsAt, endsAt: startsAt, format: 'bo3', wins: 0, losses: 0, responsibleUserIds: [], status: 'ended' },
  games: games.map((g, i) => ({ gameId: `${id}-g${i}`, index: i + 1, matchId: 'm', stats: 'ready', win: g.win, durationSec: 1800, enemyTeamName: null, team: null, players: g.players, enemyPlayers: [], duels: [], timeline: null })),
  whole: null,
}) as unknown as TeamSessionHistoryDetail

const guest = trialIdentity({ userId: null, guestId: 'g1', displayName: 'Talon#7781', guest: { gameName: 'Talon' } })

describe("a trial player's team sessions", () => {
  it('finds a guest by its sheet key, counts games, W/L and champions, newest first', () => {
    const rows = trialSessions([
      session('s1', '2026-11-20T19:00:00Z', [{ win: true, players: [player('guest:g1', 'Talon', 'Jinx')] }, { win: false, players: [player('guest:g1', 'Talon', 'Kaisa')] }]),
      session('s2', '2026-11-25T19:00:00Z', [{ win: true, players: [player('guest:g1', 'Talon', 'Jinx')] }]),
      session('s3', '2026-11-26T19:00:00Z', [{ win: true, players: [player('u-adc', 'Rook', 'Ezreal')] }]),
    ], guest, null)
    expect(rows.map((r) => [r.sessionId, r.games, r.wins, r.losses, r.champions.join(',')])).toEqual([['s2', 1, 1, 0, 'Jinx'], ['s1', 2, 1, 1, 'Jinx,Kaisa']])
    expect(rows[0]).toMatchObject({ calendarEventId: 'ev-s2', memberId: 'guest:g1', opponent: 'Karmine' })
  })

  it('falls back on the in-game name (desktop key) only when no key matched in the session', () => {
    const rows = trialSessions([session('s1', '2026-11-20T19:00:00Z', [{ win: true, players: [player('Talon', 'Talon', 'Jinx')] }])], guest, null)
    expect(rows[0]).toMatchObject({ memberId: 'Talon', games: 1 })
    // A member on trial: the user id.
    const member = trialIdentity({ userId: 'u-x', guestId: null, displayName: 'Nova' })
    expect(trialSessions([session('s1', '2026-11-20T19:00:00Z', [{ win: false, players: [player('u-x', 'Nova', 'Ahri')] }])], member, null)[0]).toMatchObject({ memberId: 'u-x', losses: 1 })
  })

  it('joins the sessions into one for the general sheet: the games played, oldest first, the player under one key', () => {
    const details = [
      session('s2', '2026-11-25T19:00:00Z', [{ win: true, players: [player('Talon', 'Talon', 'Jinx')] }]),
      session('s1', '2026-11-20T19:00:00Z', [{ win: false, players: [player('guest:g1', 'Talon', 'Kaisa')] }, { win: true, players: [player('u-adc', 'Rook', 'Ezreal')] }]),
    ]
    const c = combinedTrialDetail(details, trialSessions(details, guest, null))
    // s1's second game (Rook only) is not his; s1 first (older), then s2.
    expect(c.games.map((g) => [g.gameId, g.index, g.players[0].memberId])).toEqual([['s1-g0', 1, TRIAL_PLAYER_KEY], ['s2-g0', 2, TRIAL_PLAYER_KEY]])
    expect(c.sessionOfGame['s2-g0']).toEqual({ calendarEventId: 'ev-s2', index: 1 })
  })

  it("keeps the sessions inside the trial's period, its last day included", () => {
    const w = trialWindow('2026-11-21', '2026-11-25')!
    const rows = trialSessions([
      session('before', new Date(2026, 10, 20, 20).toISOString(), [{ win: true, players: [player('guest:g1', 'Talon', 'Jinx')] }]),
      session('last-day', new Date(2026, 10, 25, 23).toISOString(), [{ win: true, players: [player('guest:g1', 'Talon', 'Jinx')] }]),
      session('after', new Date(2026, 10, 26, 0, 30).toISOString(), [{ win: true, players: [player('guest:g1', 'Talon', 'Jinx')] }]),
    ], guest, w)
    expect(rows.map((r) => r.sessionId)).toEqual(['last-day'])
    expect(trialWindow(null, null)).toBeNull()
  })
})
