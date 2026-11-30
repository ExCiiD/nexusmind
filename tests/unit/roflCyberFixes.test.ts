import { describe, expect, it, vi } from 'vitest'
import { ROFL_MAX_COUNTER, RoflParseError, parseRoflMetadata } from '../../electron/main/roflCore'

/** 30/11/2026, Cyber review of the .rofl import (docs/AUDIT_SECURITE.md): R1-R4. */
const update = vi.fn(async () => ({}))
const dropDetailed = vi.fn(async () => ({ count: 1 }))
vi.mock('electron', () => ({ app: { getPath: () => '.' } }))
vi.mock('../../electron/main/database', () => ({
  getPrisma: () => ({
    game: {
      findFirst: async () => ({ id: 'g1', matchId: 'SG2_1', queueType: 'soloq', session: { userId: 'u1', objectiveId: 'x' } }),
      update,
    },
    gameDetailedStats: { deleteMany: dropDetailed },
    user: { findUnique: async () => ({ id: 'u1', puuid: 'app-puuid' }) },
    account: { findMany: async () => [] },
  }),
}))
vi.mock('../../electron/main/riotClient', () => ({
  extractPlayerStats: (_m: unknown, puuid: string) => (puuid === 'app-puuid'
    ? { champion: 'XinZhao', role: 'JUNGLE', kills: 9, deaths: 4, assists: 12, cs: 230, visionScore: 34, duration: 1841, win: true, gameEndAt: new Date('2026-08-05T14:00:00Z'), queueType: 'flex', opponentChampion: 'Khazix' }
    : null),
  isQueueSessionEligible: (q: string) => q === 'soloq' || q === 'flex',
}))

const meta = (row: Record<string, string>) => JSON.stringify({ gameLength: 1841000, statsJson: JSON.stringify([{ SKIN: 'XinZhao', TEAM: '100', WIN: 'Win', RIOT_ID_GAME_NAME: 'Me', RIOT_ID_TAG_LINE: 'SG2', ...row }]) })
const code = (fn: () => unknown) => { try { fn(); return 'ok' } catch (e) { return e instanceof RoflParseError ? e.code : 'other' } }

describe('R1: counters are whole numbers from 0 to 10 000 000', () => {
  it('drops negatives and values past the bound (never reaches a Prisma Int)', () => {
    const p = parseRoflMetadata(meta({ CHAMPIONS_KILLED: '-3', GOLD_EARNED: '99999999999', NUM_DEATHS: '4', TOTAL_DAMAGE_DEALT: String(ROFL_MAX_COUNTER) })).players[0]
    expect(p.stats.kills).toBeUndefined()
    expect(p.stats.goldEarned).toBeUndefined()
    expect(p.stats.deaths).toBe(4)
    expect(p.stats.totalDamageDealt).toBe(ROFL_MAX_COUNTER)
  })
  it('drops a decimal counter (a Prisma Int write would throw), from a string or a number', () => {
    const p = parseRoflMetadata(meta({ CHAMPIONS_KILLED: '2.5', ASSISTS: '7' })).players[0]
    expect(p.stats.kills).toBeUndefined()
    expect(p.stats.assists).toBe(7)
    const q = parseRoflMetadata(JSON.stringify({ gameLength: 1841000, statsJson: JSON.stringify([{ SKIN: 'XinZhao', TEAM: 100, WIN: 'Win', NUM_DEATHS: 3.5, ASSISTS: 2 }]) })).players[0]
    expect(q.stats.deaths).toBeUndefined()
    expect(q.stats.assists).toBe(2)
  })
  it('the game length keeps its own bound (4 h)', () => {
    expect(parseRoflMetadata(meta({})).gameLengthMs).toBe(1841000)
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 5 * 3600_000, statsJson: '[]' })))).toBe('bad-metadata')
  })
})

describe('R2: the champion name is Riot\'s internal one, safe in a Data Dragon URL', () => {
  it('accepts MonkeyKing, KSante; refuses dots, quotes, spaces, slashes', () => {
    expect(parseRoflMetadata(meta({ SKIN: 'MonkeyKing' })).players[0].championName).toBe('MonkeyKing')
    expect(parseRoflMetadata(meta({ SKIN: 'KSante' })).players[0].championName).toBe('KSante')
    for (const bad of ["Kai'Sa", '..', 'Xin Zhao', '../../x', 'A&B', 'x'.repeat(31)]) {
      expect(code(() => parseRoflMetadata(meta({ SKIN: bad })))).toBe('bad-metadata')
    }
  })
})

describe('R3: names never carry bidi or zero-width characters', () => {
  it('drops a Riot ID holding U+202E, U+200B or U+2066 (the game still imports)', () => {
    for (const c of [0x202e, 0x200b, 0x2066, 0x2028].map((n) => String.fromCharCode(n))) {
      const p = parseRoflMetadata(meta({ RIOT_ID_GAME_NAME: `Me${c}x`, RIOT_ID_TAG_LINE: 'SG2' })).players[0]
      expect(p.riotIdGameName).toBeNull()
      expect(p.championName).toBe('XinZhao')
    }
    expect(parseRoflMetadata(meta({ RIOT_ID_GAME_NAME: 'Café Crème' })).players[0].riotIdGameName).toBe('Café Crème')
  })
})

describe('R4: Riot\'s body replacing a replay body resyncs the game row', () => {
  it('updates the game from the Riot body (win, queue, exact stats, session eligibility)', async () => {
    const { resyncGameFromMatch } = await import('../../electron/main/roflImport')
    const ok = await resyncGameFromMatch('SG2_1', { info: { participants: [{ puuid: 'someone' }, { puuid: 'app-puuid' }] } })
    expect(ok).toBe(true)
    expect(dropDetailed).toHaveBeenCalledWith({ where: { gameId: 'g1' } })
    expect(update).toHaveBeenCalledWith({
      where: { id: 'g1' },
      data: expect.objectContaining({ champion: 'XinZhao', kills: 9, cs: 230, win: true, queueType: 'flex', isSessionEligible: true, opponentChampion: 'Khazix' }),
    })
  })
  it('does nothing when the player is not in the body', async () => {
    const { resyncGameFromMatch } = await import('../../electron/main/roflImport')
    update.mockClear()
    expect(await resyncGameFromMatch('SG2_1', { info: { participants: [{ puuid: 'someone' }] } })).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })
})
