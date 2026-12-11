import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  collectiveStats, loadFrom, periodWindows, teamReference, weekWindows, WEEKS, type CollectiveMember, type DatedMatch,
} from '../../src/lib/collectiveStatsCore'
import { loadCollectiveStats, resetCollectiveStatsCacheForTests } from '../../src/lib/collectiveStatsData'
import { aggregateMatchLike } from '../../src/lib/scoutingCore'
import type { RankReferenceTable } from '../../src/lib/rankReferenceCore'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 1, 12)
const P = (c: string) => c.repeat(40)
const members: CollectiveMember[] = [
  { id: 'm1', displayName: 'Top', ign: 'Top', role: 'TOP', puuid: P('a') },
  { id: 'm2', displayName: 'Jgl', ign: 'Jgl', role: 'JUNGLE', puuid: P('b') },
  { id: 'm3', displayName: 'Mid', ign: 'Mid', role: 'MID', puuid: P('c') },
  { id: 'g1', displayName: 'Guest', ign: 'Guest', role: 'ADC', puuid: P('d'), guestId: 'gu1' },
]
const part = (puuid: string, pos: string, win: boolean, over: Record<string, unknown> = {}) => ({
  puuid, teamId: 100, win, teamPosition: pos, kills: 4, deaths: 2, assists: 6, totalMinionsKilled: 180, neutralMinionsKilled: 0,
  goldEarned: 12000, totalDamageDealtToChampions: 20000, totalDamageTaken: 15000, visionScore: 30, wardsPlaced: 10, wardsKilled: 2,
  champExperience: 14000, championName: 'Garen', ...over,
})
/** A flex game `daysAgo`, our 4 players on side 100, an enemy on 200. */
function game(daysAgo: number, win: boolean, source: DatedMatch['source'] = 'flex', over: Record<string, unknown> = {}): DatedMatch {
  return {
    durationSec: 1800, playedAt: daysAgo == null ? null : NOW - daysAgo * DAY, source,
    participants: [
      part(P('a'), 'TOP', win, over), part(P('b'), 'JUNGLE', win, over), part(P('c'), 'MIDDLE', win, over), part(P('d'), 'BOTTOM', win, over),
      { puuid: P('z'), teamId: 200, win: !win, teamPosition: 'TOP', kills: 1, deaths: 1, assists: 1 },
    ],
  }
}

describe('remakes (11/12)', () => {
  it('a remake under 5 min counts in neither the team KPIs nor the players', () => {
    const remake = { ...game(2, false), durationSec: 150 }
    const out = collectiveStats(members, [game(1, true), game(3, false), remake], { source: 'flex', period: '30d', minTogether: 3, now: NOW })
    expect(out.team).toMatchObject({ games: 2, wins: 1, losses: 1 })
    const agg = aggregateMatchLike({ id: 't', members: [...members] }, [game(1, true), remake], 3) as unknown as { players: Array<{ gamesPlayed: number }> }
    expect(agg.players.length).toBeGreaterThan(0)
    expect(agg.players.every((p) => p.gamesPlayed === 1)).toBe(true)
  })
})

describe('windows', () => {
  it('30 j and the 30 j before; 7 j and the 7 j before; Split = the season, no previous', () => {
    expect(periodWindows('30d', NOW)).toEqual({ window: { from: NOW + 1 - 30 * DAY, to: NOW + 1 }, previous: { from: NOW + 1 - 60 * DAY, to: NOW + 1 - 30 * DAY } })
    expect(periodWindows('7d', NOW).previous).toEqual({ from: NOW + 1 - 14 * DAY, to: NOW + 1 - 7 * DAY })
    expect(periodWindows('split', NOW)).toEqual({ window: { from: Date.UTC(2026, 0, 1), to: NOW + 1 }, previous: null })
  })
  it('8 rolling weeks, oldest first, the last ending now; the load reaches the older of the previous window and the weeks', () => {
    const w = weekWindows(NOW)
    expect(w).toHaveLength(WEEKS)
    expect(w[7].to).toBe(NOW + 1)
    expect(w[0].from).toBe(NOW + 1 - 56 * DAY)
    expect(loadFrom('30d', NOW)).toBe(NOW + 1 - 60 * DAY)
    expect(loadFrom('7d', NOW)).toBe(NOW + 1 - 56 * DAY)
    expect(loadFrom('split', NOW)).toBe(Date.UTC(2026, 0, 1))
  })
})

describe('collectiveStats', () => {
  const games = [
    game(2, true), game(5, true), game(10, false), // current 30 j
    game(40, false), game(45, true),               // previous 30 j
    game(3, true, 'scrim'), game(20, false, 'tournament'),
  ]

  it('the rows are today\'s aggregator on the period\'s games; the previous window has its own rows', () => {
    const out = collectiveStats(members, games, { source: 'flex', period: '30d', minTogether: 3, now: NOW })
    const flexNow = games.filter((g) => g.source === 'flex' && g.playedAt! > NOW - 30 * DAY)
    const ref = aggregateMatchLike({ id: 'team', members }, flexNow, 3) as { players: Array<{ memberId: string; wins: number; gamesPlayed: number }> }
    expect(out.players.map((p) => [p.memberId, p.gamesPlayed, p.wins])).toEqual(ref.players.map((p) => [p.memberId, p.gamesPlayed, p.wins]))
    expect(out.players.find((p) => p.memberId === 'm1')?.previous).toMatchObject({ gamesPlayed: 2, wins: 1 })
    expect(out.players.find((p) => p.memberId === 'g1')?.guestId).toBe('gu1')
  })

  it('team KPIs and their previous window', () => {
    const out = collectiveStats(members, games, { source: 'all', period: '30d', minTogether: 3, now: NOW })
    expect(out.team).toMatchObject({ games: 5, wins: 3, losses: 2, winRate: 60, sources: { flex: 3, scrim: 1, tournament: 1 } })
    // Side of 4: (16 + 24) / 8 = 5 KDA, 48 000 gold over 30 min = 1 600 / min, vision 120 per game.
    expect(out.team.kda).toBeCloseTo(5)
    expect(out.team.goldPerMin).toBeCloseTo(1600)
    expect(out.team.visionPerGame).toBeCloseTo(120)
    expect(out.team.perGame).toMatchObject({ kills: 16, deaths: 8, assists: 24, wardsPlaced: 40, wardsKilled: 8 })
    expect(out.previousTeam).toMatchObject({ games: 2, wins: 1, winRate: 50 })
  })

  it('the source filter; Split counts an imported game without date, 7 j / 30 j and the weeks do not', () => {
    const undated = { ...game(0, true, 'scrim'), playedAt: null }
    expect(collectiveStats(members, [...games, undated], { source: 'scrim', period: 'split', minTogether: 1, now: NOW }).team.games).toBe(2)
    expect(collectiveStats(members, [...games, undated], { source: 'scrim', period: '30d', minTogether: 1, now: NOW }).team.games).toBe(1)
    expect(collectiveStats(members, games, { source: 'split' as never, period: 'split', now: NOW }).team.games).toBe(0)
  })

  it('8 weeks per player and for the team, an empty week null (a gap, not a zero)', () => {
    const out = collectiveStats(members, games, { source: 'flex', period: '7d', minTogether: 3, now: NOW })
    expect(out.weeks).toHaveLength(8)
    expect(out.weeks[7]).toMatchObject({ games: 2, wins: 2, winRate: 100 })
    expect(out.weeks[5]).toMatchObject({ games: 0, winRate: null, kda: null, goldPerMin: null })
    const top = out.players.find((p) => p.memberId === 'm1')!
    expect(top.weeks[6]).toMatchObject({ games: 1, wins: 0, winRate: 0 })
    expect(top.weeks.map((w) => w.games)).toEqual([0, 1, 1, 0, 0, 0, 1, 2]) // 45 and 40 days ago are inside the 8 weeks
  })

  it('VS / min per player for the reference; the 6 tinted medians per role, null without a table', () => {
    const out = collectiveStats(members, games, { source: 'flex', period: '30d', minTogether: 3, now: NOW })
    expect(out.players[0].visionPerMin).toBeCloseTo(1)
    expect(out.players[0].avgDurationSec).toBe(1800)
    expect(out.reference).toBeNull()
    const q = (m: number) => [0, 0, 0, 0, 0, m, 0, 0, 0, 0, 0]
    const table = {
      v: 1, source: 'lobbies', labelKey: 'refonte.reference.lobbies', season: 2026, games: 10,
      roles: { TOP: { kda: { n: 1, mean: 3, q: q(2.5) }, csm: { n: 1, mean: 7, q: q(7.2) }, goldm: { n: 1, mean: 4, q: q(411) }, dmgm: { n: 1, mean: 8, q: q(787) }, kp: { n: 1, mean: 3, q: q(35.3) }, vspm: { n: 1, mean: 1, q: q(0.78) } } },
    } as unknown as RankReferenceTable
    const ref = teamReference(table)!
    expect(ref.roles.TOP).toEqual({ kda: 2.5, csPerMin: 7.2, goldPerMin: 411, damagePerMin: 787, kp: 35.3, visionPerMin: 0.78 })
    expect(ref.roles.SUPPORT).toBeNull()
    expect(ref).toMatchObject({ source: 'lobbies', labelKey: 'refonte.reference.lobbies', season: 2026 })
  })
})

describe('loadCollectiveStats', () => {
  beforeEach(() => resetCollectiveStatsCacheForTests())
  const body = (id: string, daysAgo: number, win: boolean) => ({
    metadata: { matchId: id }, info: { queueId: 440, gameDuration: 1800, gameEndTimestamp: NOW - daysAgo * DAY, participants: game(daysAgo, win).participants },
  })
  function deps(over: Record<string, unknown> = {}) {
    return {
      roster: vi.fn(async () => members.map((m) => ({ ...m, region: 'EUW1' }))),
      listFlexIds: vi.fn(async () => ['EUW1_1', 'EUW1_2', 'EUW1_3']),
      bodies: vi.fn(async (byRegion: Map<string, string[]>) => new Map([...byRegion.values()].flat().map((id) => [id, body(id, id === 'EUW1_3' ? 70 : 3, true)] as [string, unknown]))),
      customs: vi.fn(async () => [{ gameType: 'scrim', durationSec: 1800, gameDate: new Date(NOW - DAY).toISOString(), participantsJson: JSON.stringify([{ playerName: 'Top', teamId: 100, win: true, kills: 1, deaths: 1, assists: 1 }]) }]),
      reference: () => null,
      onProgress: vi.fn(),
      now: () => NOW,
      ...over,
    }
  }

  it('lists by date from the load start, reads only the shared games, reports progress, drops games before the load start', async () => {
    const d = deps()
    const out = await loadCollectiveStats('t1', { source: 'flex', period: '30d' }, d)
    expect(d.listFlexIds).toHaveBeenCalledTimes(4)
    expect(d.listFlexIds).toHaveBeenCalledWith(P('a'), 'EUW1', Math.floor(loadFrom('30d', NOW) / 1000))
    expect(d.onProgress).toHaveBeenLastCalledWith(3, 3)
    expect(out.team.games).toBe(2) // EUW1_3 is 70 days old: before the previous window
    expect(d.customs).not.toHaveBeenCalled()
  })

  it('Scrim: no Riot call, one roster player is enough (today\'s Custom rule)', async () => {
    const d = deps()
    const out = await loadCollectiveStats('t1', { source: 'scrim', period: '30d' }, d)
    expect(d.listFlexIds).not.toHaveBeenCalled()
    expect(d.bodies).not.toHaveBeenCalled()
    expect(out.team).toMatchObject({ games: 1, sources: { flex: 0, scrim: 1, tournament: 0 } })
  })

  it('kept 5 min per (team, source, period, minTogether); refresh recomputes; the id lists are shared between periods', async () => {
    const d = deps()
    await loadCollectiveStats('t1', { source: 'flex', period: '30d' }, d)
    await loadCollectiveStats('t1', { source: 'flex', period: '30d' }, d)
    expect(d.roster).toHaveBeenCalledTimes(1)
    await loadCollectiveStats('t1', { source: 'all', period: '30d' }, d)
    expect(d.roster).toHaveBeenCalledTimes(2)
    expect(d.listFlexIds).toHaveBeenCalledTimes(4) // same lists reused
    await loadCollectiveStats('t1', { source: 'flex', period: '30d', refresh: true }, d)
    expect(d.listFlexIds).toHaveBeenCalledTimes(8)
  })
})

describe('02/12: session sheets and « Exclure les flex »', () => {
  const sheetMembers = [
    { userId: 'u1', riotId: 'Top#1', displayName: 'Top', puuid: P('a'), guestId: null },
    { userId: 'u2', riotId: 'Jgl#1', displayName: 'Jgl', puuid: P('b'), guestId: null },
    { userId: 'u3', riotId: 'Mid#1', displayName: 'Mid', puuid: P('c'), guestId: null },
    { userId: 'guest:gu1', riotId: 'Guest#1', displayName: 'Guest', puuid: P('d'), guestId: 'gu1' },
  ]
  const sessionGame = (daysAgo: number, source: DatedMatch['source'], sessionId: string, win = true) => {
    const g = game(daysAgo, win, source)
    const matchJson = {
      metadata: { matchId: `EUW1_s${daysAgo}` },
      info: {
        queueId: source === 'flex' ? 440 : 0, gameDuration: 1800, gameStartTimestamp: g.playedAt,
        participants: g.participants.map((p: any, i: number) => ({ ...p, participantId: i + 1, riotIdGameName: ['Top', 'Jgl', 'Mid', 'Guest', 'Enemy'][i] })),
        teams: [
          { teamId: 100, win, objectives: { dragon: { first: true, kills: 3 }, baron: { first: false, kills: 1 }, tower: { first: true, kills: 8 }, champion: { first: true, kills: 16 } } },
          { teamId: 200, win: !win, objectives: { dragon: { first: false, kills: 1 }, baron: { first: false, kills: 0 }, tower: { first: false, kills: 2 }, champion: { first: false, kills: 4 } } },
        ],
      },
    }
    return { playedAt: g.playedAt, source, sessionId, input: { id: `g${daysAgo}`, matchId: `EUW1_s${daysAgo}`, matchJson, ourTeamId: 100 as const, timelineSummary: null } }
  }
  const sessions = { members: sheetMembers, games: [sessionGame(2, 'scrim', 's1'), sessionGame(3, 'flex', 's2'), sessionGame(50, 'scrim', 's0')] }
  const games = [game(2, true, 'scrim'), game(3, true), game(4, false), game(6, false, 'tournament')]

  it('the sheets\' figures over the period\'s session games, players tied to the table rows (puuid or guest)', () => {
    const out = collectiveStats(members, games, { source: 'all', period: '30d', minTogether: 3, now: NOW, sessions })
    expect(out.sessionSheets).toMatchObject({ sessions: 2, games: 2 })
    expect(out.sessionSheets?.team?.objectives.dragons).toEqual({ ours: 6, theirs: 2 })
    expect(out.sessionSheets?.team?.gamesCounted).toBe(2)
    const ids = out.sessionSheets?.players.map((p) => [p.sheetMemberId, p.memberId, p.gamesCounted])
    expect(ids).toEqual(expect.arrayContaining([['u1', 'm1', 2], ['guest:gu1', 'g1', 2]]))
    expect(out.sessionSheets?.players[0].total).not.toHaveProperty('base')
  })

  it('the source filters the sheets too; none without session games', () => {
    expect(collectiveStats(members, games, { source: 'scrim', period: '30d', minTogether: 1, now: NOW, sessions }).sessionSheets?.games).toBe(1)
    expect(collectiveStats(members, games, { source: 'all', period: '30d', minTogether: 3, now: NOW }).sessionSheets).toBeNull()
  })

  it('« Exclure les flex »: the same shape without the flex games (source all only, no nesting)', () => {
    const out = collectiveStats(members, games, { source: 'all', period: '30d', minTogether: 3, now: NOW, sessions })
    const noFlex = collectiveStats(members, games.filter((g) => g.source !== 'flex'), { source: 'all', period: '30d', minTogether: 3, now: NOW, sessions: { ...sessions, games: sessions.games.filter((g) => g.source !== 'flex') } })
    expect(out.team.sources).toEqual({ flex: 2, scrim: 1, tournament: 1 })
    expect(out.withoutFlex?.team).toEqual(noFlex.team)
    expect(out.withoutFlex?.team.sources.flex).toBe(0)
    expect(out.withoutFlex?.sessionSheets?.games).toBe(1)
    expect(out.withoutFlex?.withoutFlex).toBeNull()
    expect(collectiveStats(members, games, { source: 'flex', period: '30d', now: NOW }).withoutFlex).toBeNull()
  })
})
