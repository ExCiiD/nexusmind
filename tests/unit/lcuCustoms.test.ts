import { describe, expect, it, vi } from 'vitest'
import { LcuShapeError, isLcuMatch, lcuGameToMatch, lcuTimelineToV5, matchIdOfLcuGame, normalizeTeamPositions, parseLockfile, riotIdKey, teamPositionOf } from '../../electron/main/lcuCore'
import { pickClientGame, LCU_START_TOLERANCE_MS } from '../../electron/main/lcuImport'

vi.mock('../../electron/main/database', () => ({ getPrisma: () => ({}) }))
vi.mock('../../electron/main/riotClient', () => ({ extractPlayerStats: () => null }))
vi.mock('../../electron/main/dataDragon', () => ({ getChampionIdToKey: async () => ({}) }))

/**
 * 01/12/2026, « Oui, lecture LCU »: custom games from the League client's own history (read-only). A synthetic game with
 * the structure seen on the user's 30/11 customs (client 16.23): v4-style game + timeline, mapped to match-v5.
 */
const KEYS: Record<number, string> = { 2: 'Olaf', 113: 'Sejuani', 143: 'Zyra', 51: 'Caitlyn', 43: 'Karma', 24: 'Jax', 102: 'Shyvana', 45: 'Veigar', 498: 'Xayah', 201: 'Braum' }
const ROWS: Array<[number, number, string, string, number, number]> = [
  // champ, team, lane, role, neutral, cs   (the user's game: Olaf top flagged JUNGLE, supports as BOTTOM/SUPPORT)
  [2, 100, 'JUNGLE', 'NONE', 4, 259], [113, 100, 'JUNGLE', 'NONE', 168, 17], [143, 100, 'MIDDLE', 'SOLO', 10, 226],
  [51, 100, 'BOTTOM', 'CARRY', 4, 273], [43, 100, 'BOTTOM', 'SUPPORT', 0, 32], [24, 200, 'TOP', 'SOLO', 5, 244],
  [102, 200, 'JUNGLE', 'NONE', 253, 37], [45, 200, 'MIDDLE', 'SOLO', 0, 245], [498, 200, 'BOTTOM', 'CARRY', 8, 305], [201, 200, 'BOTTOM', 'SUPPORT', 4, 35],
]
const game = (over: Record<string, unknown> = {}) => ({
  gameId: 8061794095, platformId: 'EUW1', gameCreation: 1796066149725, gameDuration: 2120, gameType: 'CUSTOM_GAME', gameMode: 'CLASSIC',
  queueId: 3100, mapId: 11, gameVersion: '16.23.841.8428',
  participants: ROWS.map(([champ, team, lane, role, neutral, cs], i) => ({
    participantId: i + 1, championId: champ, teamId: team, spell1Id: 4, spell2Id: 11, timeline: { lane, role },
    stats: { win: team === 200, kills: i === 0 ? 8 : 1, deaths: 4, assists: 3, goldEarned: 14545, totalMinionsKilled: cs, neutralMinionsKilled: neutral, visionScore: 42, totalDamageDealtToChampions: 28627, item0: 3071 },
  })),
  participantIdentities: ROWS.map((_, i) => ({ participantId: i + 1, player: { gameName: i === 0 ? '3XC' : `P${i}`, tagLine: i === 0 ? 'AIGRI' : 'EUW', puuid: `raw-puuid-${i + 1}-00000000000000000000` } })),
  teams: [{ teamId: 100, win: 'Fail', dragonKills: 2, towerKills: 7, baronKills: 0 }, { teamId: 200, win: 'Win', dragonKills: 4, towerKills: 10, baronKills: 1 }],
  ...over,
})
const timeline = {
  frames: [0, 1, 2].map((m) => ({
    timestamp: m * 60_000,
    participantFrames: Object.fromEntries(ROWS.map((_, i) => [String(i + 1), { participantId: i + 1, currentGold: 167, totalGold: 500 + m * 400, xp: 300 * m, level: 1 + m, minionsKilled: 6 * m, jungleMinionsKilled: 0, position: { x: 1564, y: 11095 } }])),
    events: m === 2 ? [
      { type: 'CHAMPION_KILL', timestamp: 125_000, killerId: 7, victimId: 1, assistingParticipantIds: [8], position: { x: 9000, y: 5000 } },
      { type: 'ELITE_MONSTER_KILL', timestamp: 130_000, killerId: 7, monsterType: 'DRAGON', monsterSubType: 'EARTH_DRAGON', position: { x: 9837, y: 4397 } },
      { type: 'BUILDING_KILL', timestamp: 140_000, killerId: 6, teamId: 100, buildingType: 'TOWER_BUILDING', laneType: 'TOP_LANE', towerType: 'OUTER_TURRET' },
      { type: 'PAUSE_END', timestamp: 0 },
    ] : [],
  })),
}

describe('lockfile and match id', () => {
  it('reads the client lockfile, refuses anything malformed', () => {
    expect(parseLockfile('LeagueClient:1234:61234:aBcD-efGH_1234567:https')).toEqual({ port: 61234, password: 'aBcD-efGH_1234567', protocol: 'https' })
    expect(parseLockfile('LeagueClient:1234:61234:pw:http')).toBeNull()
    expect(parseLockfile('LeagueClient:1234:80:aBcD-efGH_1234567:https')).toBeNull()
    expect(parseLockfile('garbage')).toBeNull()
  })
  it('match id from the client game: platform whitelist', () => {
    expect(matchIdOfLcuGame(game())).toBe('EUW1_8061794095')
    expect(matchIdOfLcuGame(game({ platformId: 'XX9' }))).toBeNull()
    expect(matchIdOfLcuGame(game({ gameId: -1 }))).toBeNull()
  })
})

describe('client game → match-v5 (lcuGameToMatch)', () => {
  it('maps the scoreboard, teams and objectives, flagged lcu', () => {
    const m = lcuGameToMatch(game(), KEYS)
    expect(m.metadata).toMatchObject({ matchId: 'EUW1_8061794095', dataVersion: 'lcu', source: 'lcu' })
    expect(m.info).toMatchObject({ gameDuration: 2120, queueId: 0, gameType: 'CUSTOM_GAME', gameEndTimestamp: 1796066149725 + 2120_000 })
    expect(m.info.participants[0]).toMatchObject({ participantId: 1, championName: 'Olaf', kills: 8, goldEarned: 14545, totalMinionsKilled: 259, visionScore: 42, totalDamageDealtToChampions: 28627, win: false, teamId: 100 })
    expect(m.info.teams[1]).toMatchObject({ teamId: 200, win: true, objectives: { dragon: { kills: 4 }, tower: { kills: 10 }, baron: { kills: 1 } } })
    expect(isLcuMatch(m)).toBe(true)
    expect(isLcuMatch(JSON.stringify(m))).toBe(true)
  })

  it('fixes the custom-game roles: the real jungler keeps JUNGLE, the top laner gets TOP, supports UTILITY', () => {
    const m = lcuGameToMatch(game(), KEYS)
    expect(m.info.participants.map((p: any) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY', 'TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    expect(teamPositionOf('BOTTOM', 'DUO_SUPPORT')).toBe('UTILITY')
    const ps = normalizeTeamPositions([{ teamId: 100, teamPosition: 'BOTTOM', totalMinionsKilled: 30 }, { teamId: 100, teamPosition: 'BOTTOM', totalMinionsKilled: 250 }])
    expect(ps.map((p) => p.teamPosition)).toEqual(['UTILITY', 'BOTTOM'])
  })

  it('players known by Riot ID get the app puuid (the client gives raw ones)', () => {
    const m = lcuGameToMatch(game(), KEYS, new Map([[riotIdKey('3xc', 'aigri'), 'app-puuid-me'], [riotIdKey('P6', 'EUW'), 'app-puuid-mate']]))
    expect(m.info.participants[0].puuid).toBe('app-puuid-me')
    expect(m.info.participants[6].puuid).toBe('app-puuid-mate')
    // Cyber M1: an unknown player never carries the client's raw puuid (it would reach the team's shared copy).
    expect(m.info.participants[1].puuid).toBe('lcu-unknown-2')
    expect(JSON.stringify(m)).not.toMatch(/raw-puuid/)
    expect(m.metadata.participants[0]).toBe('app-puuid-me')
  })

  it('untrusted values: decimals, negatives and huge numbers dropped, markup names dropped, unknown champion refused', () => {
    const g = game()
    g.participants[0].stats = { ...g.participants[0].stats, kills: 2.5, deaths: -1, goldEarned: 99_999_999_999 } as any
    g.participantIdentities[0].player.gameName = '<img src=x>'
    const m = lcuGameToMatch(g, KEYS)
    expect(m.info.participants[0].kills).toBeUndefined()
    expect(m.info.participants[0].deaths).toBeUndefined()
    expect(m.info.participants[0].goldEarned).toBeUndefined()
    expect(m.info.participants[0].riotIdGameName).toBe('')
    expect(() => lcuGameToMatch(game(), { ...KEYS, 2: '../x' })).toThrow(LcuShapeError)
    expect(() => lcuGameToMatch(game({ participants: [] }), KEYS)).toThrow(LcuShapeError)
    expect(() => lcuGameToMatch(game({ gameDuration: 0 }), KEYS)).toThrow(LcuShapeError)
  })
})

describe('client timeline → match-v5 timeline (lcuTimelineToV5)', () => {
  it('frames keyed by participant id with gold, XP, CS, position; known events only; killer team on objectives', () => {
    const m = lcuGameToMatch(game(), KEYS)
    const t = lcuTimelineToV5(timeline, m)
    expect(t.metadata.matchId).toBe('EUW1_8061794095')
    expect(t.info.frames).toHaveLength(3)
    expect(t.info.frames[2].participantFrames['1']).toMatchObject({ totalGold: 1300, xp: 600, level: 3, minionsKilled: 12, position: { x: 1564, y: 11095 } })
    const evs = t.info.frames[2].events
    expect(evs.map((e: any) => e.type)).toEqual(['CHAMPION_KILL', 'ELITE_MONSTER_KILL', 'BUILDING_KILL'])
    expect(evs[0]).toMatchObject({ killerId: 7, victimId: 1, assistingParticipantIds: [8], position: { x: 9000, y: 5000 } })
    expect(evs[1]).toMatchObject({ monsterType: 'DRAGON', monsterSubType: 'EARTH_DRAGON', killerTeamId: 200 })
    expect(evs[2]).toMatchObject({ teamId: 100, buildingType: 'TOWER_BUILDING' })
    expect(() => lcuTimelineToV5({ frames: [] }, m)).toThrow(LcuShapeError)
  })
})

describe('stuck game ↔ client game', () => {
  it('nearest creation time within 5 min', () => {
    const games = [{ gameId: 1, platformId: 'EUW1', gameCreation: 1_000_000 }, { gameId: 2, platformId: 'EUW1', gameCreation: 1_000_000 + 60_000 }]
    expect(pickClientGame(games, 1_000_000 + 50_000)).toEqual({ gameId: 2, platformId: 'EUW1' })
    expect(pickClientGame(games, 1_000_000 + LCU_START_TOLERANCE_MS + 70_000)).toBeNull()
  })
})

describe('install paths (Cyber L4)', () => {
  it('a UNC install path is never used', async () => {
    const { leagueDirsFromInstalls } = await import('../../electron/main/gameLogCore')
    expect(leagueDirsFromInstalls({ associated_client: { 'D:/lol/Riot Games/League of Legends/': 'x', '\\\\evil\\share\\League of Legends\\': 'x', '//evil/share/League of Legends/': 'x' } })).toEqual(['D:/lol/Riot Games/League of Legends'])
  })
})

describe('the client is only ever read, and only these paths', () => {
  it('lcuGet refuses any other path without sending anything', async () => {
    const { lcuGet } = await import('../../electron/main/lcuClient')
    const lock = { port: 61234, password: 'aBcD-efGH_1234567', protocol: 'https' as const }
    expect(await lcuGet('/lol-login/v1/session', lock)).toBeNull()
    expect(await lcuGet('/lol-match-history/v1/games/123; DROP', lock)).toBeNull()
    expect(await lcuGet('/lol-lobby/v2/lobby', lock)).toBeNull()
  })
  it('the client module has no write method', async () => {
    const src = (await import('fs')).readFileSync(require('path').join(__dirname, '../../electron/main/lcuClient.ts'), 'utf8')
    expect(src).toMatch(/method: 'GET'/)
    expect(src).not.toMatch(/method: '(POST|PUT|PATCH|DELETE)'/)
    // Cyber L1: the team copy is only written while still empty, re-checked by the update itself.
    const index = (await import('fs')).readFileSync(require('path').join(__dirname, '../../electron/main/teamMatchUpload.ts'), 'utf8')
    expect(index).toContain(".update({ match_json: match, status: 'fetched' }).eq('id', row.id).is('match_json', null)")
  })
})
