import { describe, expect, it } from 'vitest'
import {
  careerTotals, championPool, filterGames, matchups, monthlyTrend, mvpScoreOf, parseProfile, roleLines, statLine,
  teamsOf, tournamentLines, type CompetitiveGame, type LobbyPct,
} from '@/lib/playerProfileStatsCore'
import { ROLE_NORMS, SCORE_METRICS, lobbyPercentile, scoreGame, toScoreRole } from '@/lib/weeklyAwardsCore'

const NOW = Date.parse('2026-12-07T12:00:00Z')
let n = 0
const game = (p: Partial<CompetitiveGame> = {}): CompetitiveGame => ({
  id: `g${++n}`, kind: 'scrim', groupId: 'A', groupName: 'Nova', tournamentId: null, tournamentMatchId: null,
  playedAt: NOW - 86_400_000, durationSec: 1800, champion: 'Ahri', role: 'MID', win: true,
  kills: 5, deaths: 2, assists: 7, cs: 240, gold: 12000, damage: 24000, vision: 30, wardsPlaced: 8, controlWards: 3,
  teamKills: 20, teamDamage: 80000, opponentChampion: 'Syndra', pct: null, ...p,
})

/** The server's lobby percentiles (private.capture_competitive_game), mirrored: each player's six stats divided by
 *  their role's norm, then the share of the other nine below. */
function serverPct(body: any, puuid: string): LobbyPct {
  const parts = body.info.participants as any[]
  const minutes = body.info.gameDuration / 60
  const kills = new Map<number, number>(), dmg = new Map<number, number>()
  for (const p of parts) { kills.set(p.teamId, (kills.get(p.teamId) ?? 0) + p.kills); dmg.set(p.teamId, (dmg.get(p.teamId) ?? 0) + p.totalDamageDealtToChampions) }
  const normed = parts.map((p) => {
    const norm = ROLE_NORMS[toScoreRole(p.teamPosition) ?? 'ANY']
    return {
      puuid: p.puuid,
      kda: ((p.kills + p.assists) / Math.max(1, p.deaths)) / norm.kda,
      kp: ((p.kills + p.assists) / kills.get(p.teamId)!) / norm.kp,
      damage: (p.totalDamageDealtToChampions / dmg.get(p.teamId)!) / norm.damage,
      gold: (p.goldEarned / minutes) / norm.gold,
      cs: ((p.totalMinionsKilled + p.neutralMinionsKilled) / minutes) / norm.cs,
      vision: (p.visionScore / minutes) / norm.vision,
    }
  })
  const me = normed.find((x) => x.puuid === puuid)!
  const others = normed.filter((x) => x.puuid !== puuid)
  const out = {} as LobbyPct
  for (const m of SCORE_METRICS) out[m] = Math.round(lobbyPercentile(me[m], others.map((o) => o[m])) * 10000) / 10000
  return out
}

function body(seed: number) {
  const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
  const parts = Array.from({ length: 10 }, (_, i) => {
    const r = (k: number) => ((seed * 31 + i * 17 + k * 7) % 97)
    return {
      puuid: `p${i}`, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5], win: (i < 5) === (seed % 2 === 0),
      kills: r(1) % 12, deaths: r(2) % 9, assists: r(3) % 15, totalDamageDealtToChampions: 8000 + r(4) * 300, goldEarned: 7000 + r(5) * 90,
      totalMinionsKilled: i % 5 === 4 ? 20 + r(6) % 20 : 150 + r(6) * 2, neutralMinionsKilled: i % 5 === 1 ? 120 + r(7) : 0, visionScore: 10 + r(8) % 60,
    }
  })
  return { metadata: { matchId: `EUW1_${seed}` }, info: { queueId: 0, gameDuration: 1500 + seed * 37, gameStartTimestamp: NOW, participants: parts } }
}

describe('mvpScoreOf', () => {
  it('gives scoreGame\'s score from the server\'s lobby percentiles', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = body(seed)
      for (const p of b.info.participants) {
        const expected = scoreGame(b, p.puuid, 'any')!
        const got = mvpScoreOf({ pct: serverPct(b, p.puuid), role: expected.role, win: expected.win })
        expect(got).toBeCloseTo(expected.score!, 0)
      }
    }
  })
  it('is null without percentiles', () => expect(mvpScoreOf({ pct: null, role: 'MID', win: true })).toBeNull())
})

describe('statLine', () => {
  it('sums the games like the app\'s per-game metrics', () => {
    const s = statLine([game(), game({ win: false, kills: 1, deaths: 6, assists: 3, cs: 180, durationSec: 1200 })])
    expect(s.games).toBe(2)
    expect(s.winRate).toBe(50)
    expect(s.kda).toBe(2) // (6 + 10) / 8
    expect(s.csPerMin).toBe(Math.round((420 / 50) * 100) / 100)
    expect(s.kp).toBe(40) // 16 / 40
    expect(s.damageShare).toBe(30) // 48000 / 160000
    expect(s.controlWardsPerGame).toBe(3)
  })
  it('is empty without games', () => {
    const s = statLine([])
    expect(s.winRate).toBeNull()
    expect(s.kda).toBeNull()
    expect(s.avgScore).toBeNull()
  })
})

describe('pool, roles, matchups, trend', () => {
  const list = [
    game({ champion: 'Ahri', opponentChampion: 'Syndra' }), game({ champion: 'Ahri', opponentChampion: 'Syndra' }),
    game({ champion: 'Ahri', opponentChampion: 'Zed', win: false }), game({ champion: 'Ahri', opponentChampion: 'Zed', win: false }),
    game({ champion: 'Sylas', opponentChampion: 'Zed', role: 'TOP' }),
  ]
  it('ranks the champions by games', () => {
    expect(championPool(list).map((c) => [c.champion, c.games, c.winRate])).toEqual([['Ahri', 4, 50], ['Sylas', 1, 100]])
  })
  it('splits by role, the most played first', () => {
    expect(roleLines(list).map((r) => [r.role, r.games])).toEqual([['MID', 4], ['TOP', 1]])
  })
  it('keeps matchups of two games or more, best and worst apart', () => {
    const m = matchups(list)
    expect(m.best.map((x) => `${x.champion}>${x.opponent}`)).toEqual(['Ahri>Syndra'])
    expect(m.worst.map((x) => `${x.champion}>${x.opponent}`)).toEqual(['Ahri>Zed'])
  })
  it('a month a point, oldest first', () => {
    const t = monthlyTrend([game({ playedAt: Date.parse('2026-10-03') }), game({ playedAt: Date.parse('2026-12-01') }), game({ playedAt: Date.parse('2026-12-02'), win: false })])
    expect(t.map((p) => [p.key, p.games, p.winRate])).toEqual([['2026-10', 1, 100], ['2026-12', 2, 50]])
  })
})

describe('filters', () => {
  const list = [
    game({ groupId: 'A', groupName: 'Nova', playedAt: NOW - 5 * 86_400_000 }),
    game({ groupId: 'B', groupName: 'Zenith', playedAt: NOW - 60 * 86_400_000 }),
    game({ groupId: null, groupName: 'Old team', playedAt: Date.parse('2025-12-01'), kind: 'tournament' }),
  ]
  it('by period', () => {
    expect(filterGames(list, { period: '30d' }, NOW)).toHaveLength(1)
    expect(filterGames(list, { period: '90d' }, NOW)).toHaveLength(2)
    expect(filterGames(list, { period: 'season' }, NOW)).toHaveLength(2)
    expect(filterGames(list, { period: 'all' }, NOW)).toHaveLength(3)
  })
  it('by team, a deleted group by its name', () => {
    const teams = teamsOf(list)
    expect(teams.map((t) => t.name).sort()).toEqual(['Nova', 'Old team', 'Zenith'])
    expect(filterGames(list, { team: teams.find((t) => t.name === 'Old team')!.key }, NOW)).toHaveLength(1)
  })
  it('by kind', () => expect(filterGames(list, { kind: 'scrim' }, NOW)).toHaveLength(2))
})

describe('tournaments', () => {
  const profile = parseProfile({
    player: { displayName: 'Kenji', riotId: 'Kenji#EUW' },
    games: [
      { id: 'x1', kind: 'tournament', tournamentId: 't1', playedAt: '2026-11-10T19:00:00Z', win: true, kills: 3, deaths: 1, assists: 9, durationSec: 1800, teamKills: 20, teamDamage: 70000, damage: 20000, cs: 250, gold: 12000, vision: 25, champion: 'Ahri', role: 'MID' },
      { id: 'x2', kind: 'tournament', tournamentId: 't2', playedAt: '2026-12-01T19:00:00Z', win: false, kills: 1, deaths: 4, assists: 2, durationSec: 1600, teamKills: 10, teamDamage: 60000, damage: 14000, cs: 200, gold: 9000, vision: 20, champion: 'Syndra', role: 'MID' },
      { id: 'bad', kind: 'other', playedAt: 'never' },
    ],
    tournaments: [
      { tournamentId: 't2', name: 'Winter Cup', status: 'ongoing', gamesPlayed: 1, gamesTotal: 2, matches: [{ id: 'm1', result: 'loss', opponent: 'Orion' }] },
      { tournamentId: 't1', name: 'Nova Open', status: 'finished', placeFrom: 1, placeTo: 1, gamesPlayed: 4, gamesTotal: 5, color: '#4DA3FF',
        matches: [{ id: 'm2', result: 'win' }, { id: 'm3', result: 'forfeit_win' }] },
      { name: '' },
    ],
  })
  it('parses and drops what cannot be read', () => {
    expect(profile.games.map((g) => g.id)).toEqual(['x1', 'x2'])
    expect(profile.tournaments.map((t) => t.name)).toEqual(['Winter Cup', 'Nova Open'])
  })
  it('each tournament with the player\'s games and the team\'s series', () => {
    const lines = tournamentLines(profile)
    expect(lines[1].stats.games).toBe(1)
    expect(lines[1].seriesWon).toBe(2)
    expect(lines[0].seriesLost).toBe(1)
  })
  it('career totals', () => {
    const c = careerTotals(tournamentLines(profile))
    expect(c).toMatchObject({ tournaments: 2, finished: 1, titles: 1, podiums: 1, bestPlace: 1, gamesPlayed: 5 })
    expect(c.stats.games).toBe(2)
  })
})
