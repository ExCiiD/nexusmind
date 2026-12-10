import { describe, expect, it } from 'vitest'
import {
  availabilityOf, checkRoflForUpload, comparePatch, downloadBudget, downloadedFileProblem, gamesToDownload, patchOf, playStateOf,
  replayOfMatchId, roflMatchesMatchJson, sha256Hex, shouldPurge, storagePathOf, TeamRoflError, MAX_AGE_MS,
  type CandidateGame, type StoredRofl,
} from '../../electron/main/teamRoflCore'
import { parseRoflHeader, type RoflMetadata } from '../../electron/main/roflCore'

/** A replay built like the real ones: header, filler standing for the zstd chunks, metadata JSON, its u32 length. */
function fakeRofl(version = '16.24.812.3456', players = 10, body = 300 * 1024): Buffer {
  const head = Buffer.alloc(64)
  head.write('RIOT', 0, 'ascii')
  head.writeUInt16LE(2, 4)
  head.writeUInt8(version.length, 14)
  head.write(version, 15, 'ascii')
  const stats = Array.from({ length: players }, (_, i) => ({
    PUUID: `a1b2c3d4-e5f6-4a7b-8c9d-${String(100000000000 + i)}`,
    SUMMONER_ID: String(9876543210 + i),
    RIOT_ID_GAME_NAME: `Player${i}`, RIOT_ID_TAG_LINE: 'EUW', SKIN: i % 2 ? 'Ahri' : 'Garen', TEAM: i < 5 ? '100' : '200', WIN: i < 5 ? 'Win' : 'Fail',
  }))
  const meta = Buffer.from(JSON.stringify({ gameLength: 1_800_000, lastGameChunkId: 30, lastKeyFrameId: 15, statsJson: JSON.stringify(stats) }), 'utf8')
  const filler = Buffer.alloc(body, 0x28)
  const len = Buffer.alloc(4)
  len.writeUInt32LE(meta.length, 0)
  return Buffer.concat([head, filler, meta, len])
}

describe('patches', () => {
  it('reads major.minor and compares', () => {
    expect(patchOf('16.24.812.3456')).toBe('16.24')
    expect(patchOf('16.3')).toBe('16.3')
    expect(patchOf('garbage')).toBeNull()
    expect(comparePatch('16.23', '16.24.1.2')).toBeLessThan(0)
    expect(comparePatch('16.24', '16.24.9.9')).toBe(0)
    expect(comparePatch('17.1', '16.24')).toBeGreaterThan(0)
    expect(comparePatch(null, '16.24')).toBeNull()
  })

  it('a replay plays on its own patch only', () => {
    expect(playStateOf('16.24', '16.24.900.1')).toBe('playable')
    expect(playStateOf('16.23', '16.24.900.1')).toBe('old-patch')
    expect(playStateOf('16.24', null)).toBe('unknown-client')
  })

  it('is purged once a newer client is seen, or after 30 days', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    const fresh = new Date(now - 3600_000).toISOString()
    expect(shouldPurge({ patch: '16.23', createdAt: fresh }, '16.24.1.1', now)).toBe(true)
    expect(shouldPurge({ patch: '16.24', createdAt: fresh }, '16.24.1.1', now)).toBe(false)
    // A client still on an OLDER patch (not updated yet) never purges a newer replay.
    expect(shouldPurge({ patch: '16.24', createdAt: fresh }, '16.23.1.1', now)).toBe(false)
    expect(shouldPurge({ patch: '16.24', createdAt: fresh }, null, now)).toBe(false)
    expect(shouldPurge({ patch: '16.24', createdAt: new Date(now - MAX_AGE_MS - 1).toISOString() }, null, now)).toBe(true)
  })
})

describe('file names and paths', () => {
  it('rebuilds the client file name from the match id, never from elsewhere', () => {
    expect(replayOfMatchId('EUW1_7920335665')).toEqual({ platform: 'EUW1', gameId: 7920335665, fileName: 'EUW1-7920335665.rofl' })
    expect(replayOfMatchId('../EUW1_1')).toBeNull()
    expect(replayOfMatchId('EUW1_12')).toBeNull()
    expect(replayOfMatchId('live_123456')).toBeNull()
  })
  it('stores under <group>/<session game>.rofl, lowercase', () => {
    expect(storagePathOf('AAAAAAAA-0000-0000-0000-000000000001', 'BBBBBBBB-0000-0000-0000-000000000002'))
      .toBe('aaaaaaaa-0000-0000-0000-000000000001/bbbbbbbb-0000-0000-0000-000000000002.rofl')
  })
})

describe('what the responsible downloads', () => {
  const now = Date.parse('2026-12-10T20:00:00Z')
  const game = (id: string, minutesAgo: number, matchId = `EUW1_80000000${id.padStart(2, '0')}`): CandidateGame =>
    ({ sessionGameId: id, sessionId: 's', groupId: 'g', matchId, createdAt: new Date(now - minutesAgo * 60_000).toISOString() })

  it('keeps under Riot cap (8 an hour here, 40 a day)', () => {
    expect(downloadBudget([], now)).toBe(8)
    expect(downloadBudget(Array.from({ length: 6 }, (_, i) => now - i * 60_000), now)).toBe(2)
    expect(downloadBudget(Array.from({ length: 8 }, () => now - 1000), now)).toBe(0)
    expect(downloadBudget(Array.from({ length: 40 }, (_, i) => now - 2 * 3600_000 - i * 1000), now)).toBe(0)
    expect(downloadBudget(Array.from({ length: 8 }, () => now - 2 * 3600_000), now)).toBe(8)
  })

  it('picks recent games without a replay, oldest first, within the budget', () => {
    const games = [game('3', 10), game('1', 50), game('2', 30), game('4', 5 * 24 * 60), game('5', 20, 'bad')]
    const picked = gamesToDownload(games, new Set(['2']), [], 8, now).map((g) => g.sessionGameId)
    expect(picked).toEqual(['1', '3'])
    expect(gamesToDownload(games, new Set(), [], 1, now).map((g) => g.sessionGameId)).toEqual(['1'])
  })

  it('tries a game 3 times at most, 10 minutes apart', () => {
    const g = [game('1', 60)]
    expect(gamesToDownload(g, new Set(), [{ sessionGameId: '1', at: now - 5 * 60_000 }], 8, now)).toHaveLength(0)
    expect(gamesToDownload(g, new Set(), [{ sessionGameId: '1', at: now - 15 * 60_000 }], 8, now)).toHaveLength(1)
    const three = [1, 2, 3].map((i) => ({ sessionGameId: '1', at: now - i * 3600_000 }))
    expect(gamesToDownload(g, new Set(), three, 8, now)).toHaveLength(0)
  })

  it('reads the client replay state', () => {
    expect(availabilityOf({ state: 'watch' })).toBe('on-disk')
    expect(availabilityOf({ state: 'download' })).toBe('downloadable')
    expect(availabilityOf({ state: 'downloading' })).toBe('downloading')
    expect(availabilityOf({ state: 'incompatible' })).toBe('gone')
    expect(availabilityOf({ state: 'missingOrExpired' })).toBe('gone')
    expect(availabilityOf(null)).toBe('unknown')
  })
})

describe('checkRoflForUpload (Cyber RF2: the file is never modified)', () => {
  it('accepts a replay and reads its version, without changing a byte', () => {
    const file = fakeRofl()
    const copy = Buffer.from(file)
    expect(checkRoflForUpload(file)).toEqual({ gameVersion: '16.24.812.3456' })
    expect(file.equals(copy)).toBe(true)
    expect(parseRoflHeader(file.subarray(0, 64)).gameVersion).toBe('16.24.812.3456')
  })

  it('refuses what is not a replay', () => {
    expect(() => checkRoflForUpload(Buffer.alloc(1000))).toThrowError(TeamRoflError)
    const bad = fakeRofl()
    bad.write('XXXX', 0, 'ascii')
    expect(() => checkRoflForUpload(bad)).toThrowError('bad-file')
    const cut = fakeRofl()
    cut.writeUInt32LE(0xffffff, cut.length - 4)
    expect(() => checkRoflForUpload(cut)).toThrowError('bad-file')
  })
})

describe('the coach downloads it (upload → download checks)', () => {
  const bytes = fakeRofl()
  const row: StoredRofl = { sessionGameId: 'g1', matchId: 'EUW1_8061794095', patch: '16.24', gameVersion: '16.24.812.3456', sizeBytes: bytes.length, sha256: sha256Hex(bytes), createdAt: '', uploadedBy: 'u' }

  it('accepts the very file that was stored', () => {
    expect(downloadedFileProblem(bytes, row)).toBe('ok')
  })
  it('refuses a changed, cut or other file', () => {
    const changed = Buffer.from(bytes)
    changed[1000] ^= 0xff
    expect(downloadedFileProblem(changed, row)).toBe('hash')
    expect(downloadedFileProblem(bytes.subarray(0, bytes.length - 10), row)).toBe('size')
    expect(downloadedFileProblem(bytes, { ...row, gameVersion: '16.23.1.1' })).toBe('version')
  })

  it('is the session game: same champions, same length within 3 s', () => {
    const meta: RoflMetadata = { gameLengthMs: 1_800_000, players: ['Ahri', 'Garen'].map((c, i) => ({ puuid: null, riotIdGameName: null, riotIdTagline: null, championName: c, teamId: i ? 200 : 100, win: !i, teamPosition: '', individualPosition: '', stats: {} })) }
    const match = (champs: string[], dur: number) => ({ info: { gameDuration: dur, participants: champs.map((championName) => ({ championName })) } })
    expect(roflMatchesMatchJson(meta, match(['Garen', 'Ahri'], 1801))).toBe(true)
    expect(roflMatchesMatchJson(meta, match(['Garen', 'Lux'], 1800))).toBe(false)
    expect(roflMatchesMatchJson(meta, match(['Garen', 'Ahri'], 1900))).toBe(false)
    // A custom game whose team copy is not there yet: the hash and the path tie the file to the game.
    expect(roflMatchesMatchJson(meta, null)).toBe(true)
  })
})
