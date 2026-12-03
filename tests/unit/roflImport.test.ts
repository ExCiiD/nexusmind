import { afterAll, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir, homedir } from 'os'
import { join } from 'path'
import {
  ROFL_MAX_META_BYTES, RoflParseError, buildMatchFromRofl, findRoflPlayer, isRoflMatch, ownPuuidFor, matchIdFromRoflName,
  parseRoflHeader, parseRoflMetadata, roflMetadataSpan, type RoflMetadata,
} from '../../electron/main/roflCore'
import { isRiotNotFound } from '../../src/lib/roflImportView'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
vi.mock('../../electron/main/database', () => ({ getPrisma: () => { throw new Error('no db in this test') } }))
vi.mock('../../electron/main/riotClient', () => ({ extractPlayerStats: () => null, isQueueSessionEligible: () => false }))

/** 30/11/2026: .rofl import (DECISIONS). A synthetic replay with the current-season layout (roflCore.ts header doc). */
function player(over: Record<string, string> = {}) {
  return {
    PUUID: 'puuid-me-0000000000000000000000', RIOT_ID_GAME_NAME: '3XC AIGRI', RIOT_ID_TAG_LINE: 'EUW', SKIN: 'Jayce', TEAM: '100',
    WIN: 'Win', CHAMPIONS_KILLED: '6', NUM_DEATHS: '7', ASSISTS: '3', MINIONS_KILLED: '200', NEUTRAL_MINIONS_KILLED: '14',
    GOLD_EARNED: '12345', ITEM0: '3071', VISION_SCORE: '19', TEAM_POSITION: 'TOP', INDIVIDUAL_POSITION: 'TOP', LEVEL: '16',
    TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: '23456', HoL_SoloKills: '1', ...over,
  }
}
function rofl(opts: { magic?: string; format?: number; version?: string; players?: unknown[]; meta?: string; metaLenOverride?: number } = {}): Buffer {
  const version = opts.version ?? '16.15.802.4387'
  const head = Buffer.alloc(64)
  head.write(opts.magic ?? 'RIOT', 0, 'latin1')
  head.writeUInt16LE(opts.format ?? 2, 4)
  head[14] = version.length
  head.write(version, 15, 'latin1')
  const chunks = Buffer.alloc(4096, 0x5a) // stands for the zstd chunks, never read
  const players = opts.players ?? [player(), ...Array.from({ length: 9 }, (_, i) => player({ PUUID: `puuid-other-${i}-00000000000000000000`, RIOT_ID_GAME_NAME: `p${i}`, SKIN: `Champ${i}`, TEAM: i < 4 ? '100' : '200', WIN: i < 4 ? 'Win' : 'Fail' }))]
  const meta = Buffer.from(opts.meta ?? JSON.stringify({ gameLength: 1657000, lastGameChunkId: 60, lastKeyFrameId: 29, statsJson: JSON.stringify(players) }), 'utf8')
  const len = Buffer.alloc(4)
  len.writeUInt32LE(opts.metaLenOverride ?? meta.length, 0)
  return Buffer.concat([head, chunks, meta, len])
}
const parseBuffer = (b: Buffer): { version: string; meta: RoflMetadata } => {
  const h = parseRoflHeader(b.subarray(0, 64))
  const span = roflMetadataSpan(b.length, b.readUInt32LE(b.length - 4))
  return { version: h.gameVersion, meta: parseRoflMetadata(b.subarray(span.offset, span.offset + span.length).toString('utf8')) }
}
const code = (fn: () => unknown) => { try { fn(); return 'ok' } catch (e) { return e instanceof RoflParseError ? e.code : 'other' } }

describe('.rofl format (roflCore)', () => {
  it('reads the header and the end-of-game scoreboard', () => {
    const { version, meta } = parseBuffer(rofl())
    expect(version).toBe('16.15.802.4387')
    expect(meta.gameLengthMs).toBe(1657000)
    expect(meta.players).toHaveLength(10)
    expect(meta.players[0]).toMatchObject({ championName: 'Jayce', teamId: 100, win: true, teamPosition: 'TOP', riotIdGameName: '3XC AIGRI' })
    expect(meta.players[0].stats).toMatchObject({ kills: 6, deaths: 7, assists: 3, totalMinionsKilled: 200, neutralMinionsKilled: 14, goldEarned: 12345, item0: 3071, visionScore: 19, totalDamageDealtToChampions: 23456 })
    // Only whitelisted fields are kept.
    expect(Object.keys(meta.players[0].stats)).not.toContain('HoL_SoloKills')
  })

  it('refuses what is not a current-season replay', () => {
    expect(code(() => parseRoflHeader(rofl({ magic: 'MZ\u0090\u0000' }).subarray(0, 64)))).toBe('bad-magic')
    expect(code(() => parseRoflHeader(rofl({ format: 1 }).subarray(0, 64)))).toBe('unsupported-format')
    expect(code(() => parseRoflHeader(rofl({ version: '<script>x' }).subarray(0, 64)))).toBe('bad-version')
    expect(code(() => parseRoflHeader(Buffer.alloc(8)))).toBe('too-small')
  })

  it('bounds the metadata block (no huge or out-of-file length)', () => {
    expect(code(() => roflMetadataSpan(10_000_000, ROFL_MAX_META_BYTES + 1))).toBe('bad-metadata-length')
    expect(code(() => roflMetadataSpan(1000, 990))).toBe('bad-metadata-length')
    expect(code(() => roflMetadataSpan(1000, 0))).toBe('bad-metadata-length')
    expect(code(() => parseBuffer(rofl({ metaLenOverride: 0xffffffff })))).toBe('bad-metadata-length')
  })

  it('rejects broken or hostile metadata', () => {
    expect(code(() => parseRoflMetadata('{not json'))).toBe('bad-metadata')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: '{"a":' })))).toBe('bad-metadata')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: '[]' })))).toBe('no-players')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: JSON.stringify(Array.from({ length: 40 }, () => player())) })))).toBe('bad-metadata')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: -5, statsJson: JSON.stringify([player()]) })))).toBe('bad-metadata')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: JSON.stringify([player({ SKIN: '<img src=x>' })]) })))).toBe('bad-metadata')
    expect(code(() => parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: JSON.stringify([player({ TEAM: '300' })]) })))).toBe('bad-metadata')
    // A name with markup or control characters is dropped, the game still imports.
    const m = parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: JSON.stringify([player({ RIOT_ID_GAME_NAME: '<b>x</b>', PUUID: 'short' })]) }))
    expect(m.players[0].riotIdGameName).toBeNull()
    expect(m.players[0].puuid).toBeNull()
    // Non-numeric counters are ignored, not NaN.
    const n = parseRoflMetadata(JSON.stringify({ gameLength: 1000, statsJson: JSON.stringify([player({ GOLD_EARNED: '1e400', NUM_DEATHS: 'x' })]) }))
    expect(n.players[0].stats.goldEarned).toBeUndefined()
    expect(n.players[0].stats.deaths).toBeUndefined()
  })

  it('takes the match id from the original file name only', () => {
    expect(matchIdFromRoflName('C:\\Users\\x\\Documents\\League of Legends\\Replays\\EUW1-7942041499.rofl')).toBe('EUW1_7942041499')
    expect(matchIdFromRoflName('SG2-167857356 (1).rofl')).toBe('SG2_167857356')
    expect(matchIdFromRoflName('kr-1234567890.ROFL')).toBe('KR_1234567890')
    expect(matchIdFromRoflName('my best game.rofl')).toBeNull()
    expect(matchIdFromRoflName('XX9-1234567890.rofl')).toBeNull()
    expect(matchIdFromRoflName('EUW1-7942041499.rofl.exe')).toBeNull()
  })

  it('finds the player of this PC: puuid, then Riot ID, then a unique champion', () => {
    const { meta } = parseBuffer(rofl())
    expect(findRoflPlayer(meta.players, { puuids: ['puuid-me-0000000000000000000000'], riotIds: [] })).toBe(0)
    expect(findRoflPlayer(meta.players, { puuids: [], riotIds: [{ gameName: '3xcaigri', tagLine: 'euw' }] })).toBe(0)
    expect(findRoflPlayer(meta.players, { puuids: [], riotIds: [], champion: 'Champ3' })).toBe(4)
    expect(findRoflPlayer(meta.players, { puuids: ['nope'], riotIds: [{ gameName: 'x', tagLine: 'y' }], champion: 'Teemo' })).toBe(-1)
  })

  it('builds a match-v5 shaped body flagged rofl (no timeline)', () => {
    const { version, meta } = parseBuffer(rofl())
    const m = buildMatchFromRofl({ matchId: 'EUW1_7942041499', gameVersion: version, meta, gameEndAt: new Date('2026-11-25T12:21:51Z'), queueType: 'soloq' })
    expect(m.metadata).toMatchObject({ matchId: 'EUW1_7942041499', source: 'rofl', dataVersion: 'rofl' })
    expect(m.info).toMatchObject({ queueId: 420, gameDuration: 1657, gameVersion: '16.15.802.4387', platformId: 'EUW1', mapId: 11 })
    expect(m.info.gameStartTimestamp).toBe(m.info.gameEndTimestamp - 1657_000)
    expect(m.info.participants[0]).toMatchObject({ participantId: 1, championName: 'Jayce', kills: 6, totalMinionsKilled: 200, win: true, teamId: 100 })
    // 03/12: each team also carries its objectives, summed from its players (roflCore.teamObjectives).
    expect(m.info.teams).toMatchObject([{ teamId: 100, win: true }, { teamId: 200, win: false }])
    expect(Object.keys(m.info.teams[0].objectives).sort()).toEqual(['baron', 'champion', 'dragon', 'inhibitor', 'tower'])
    expect(isRoflMatch(m)).toBe(true)
    expect(isRoflMatch(JSON.stringify(m))).toBe(true)
    expect(isRoflMatch({ metadata: { matchId: 'EUW1_1', dataVersion: '2' } })).toBe(false)
  })
})

describe('the player keeps the puuid the app knows them by', () => {
  // A replay holds Riot's raw puuid; the app knows its accounts by app-encrypted ones (seen on the user's real replay).
  it('matches the account by Riot ID and stamps its puuid on the replay player', () => {
    const { version, meta } = parseBuffer(rofl())
    const accounts = [{ puuid: 'app-puuid-main', gameName: 'Other', tagLine: 'SG2' }, { puuid: 'app-puuid-euw', gameName: '3XC AIGRI', tagLine: 'EUW' }]
    expect(ownPuuidFor(meta.players[0], accounts)).toBe('app-puuid-euw')
    expect(ownPuuidFor(meta.players[1], accounts)).toBeNull()
    const m = buildMatchFromRofl({ matchId: 'EUW1_1', gameVersion: version, meta, gameEndAt: new Date(), queueType: 'flex', self: { index: 0, puuid: 'app-puuid-euw' } })
    expect(m.info.participants[0].puuid).toBe('app-puuid-euw')
    expect(m.metadata.participants[0]).toBe('app-puuid-euw')
    expect(m.info.participants[1].puuid).toBe(meta.players[1].puuid)
    expect(m.info.queueId).toBe(440)
  })
})

describe('readRoflFile (bounded reads)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rofl-'))
  afterAll(() => { try { rmSync(dir, { recursive: true, force: true }) } catch { /* windows lock */ } })

  it('reads a synthetic replay from disk, refuses other extensions and tiny files', async () => {
    const { readRoflFile } = await import('../../electron/main/roflImport')
    const f = join(dir, 'EUW1-7942041499.rofl')
    writeFileSync(f, rofl())
    const r = readRoflFile(f)
    expect(r.header.gameVersion).toBe('16.15.802.4387')
    expect(r.meta.players).toHaveLength(10)
    const notRofl = join(dir, 'EUW1-1.txt')
    writeFileSync(notRofl, rofl())
    expect(code(() => readRoflFile(notRofl))).toBe('bad-magic')
    const tiny = join(dir, 'EUW1-7942041498.rofl')
    writeFileSync(tiny, Buffer.from('RIOT'))
    expect(code(() => readRoflFile(tiny))).toBe('too-small')
  })

  it('reads a ReplayBook CSV from disk with one bounded read (Cyber CSV1)', async () => {
    const { readCsvFile } = await import('../../electron/main/roflImport')
    const f = join(dir, 'EUW1-7942041499.csv')
    writeFileSync(f, 'SKIN;TEAM;WIN;CHAMPIONS_KILLED;TIME_PLAYED\r\nJayce;100;Win;6;1657\r\n')
    const r = readCsvFile(f)
    expect(r.header.gameVersion).toBe('replaybook-csv')
    expect(r.meta.players[0]).toMatchObject({ championName: 'Jayce', win: true })
    expect(r.meta.gameLengthMs).toBe(1657_000)
    const big = join(dir, 'EUW1-7942041498.csv')
    writeFileSync(big, Buffer.alloc(2 * 1024 * 1024 + 1, 0x41))
    expect(code(() => readCsvFile(big))).toBe('too-large')
  })

  // The user's own replays (read-only), when this PC has them: the real current-season files must all parse.
  const realDir = join(homedir(), 'Documents', 'League of Legends', 'Replays')
  const real = existsSync(realDir) ? readdirSync(realDir).filter((f) => f.endsWith('.rofl')).slice(0, 10) : []
  it.skipIf(real.length === 0)(`parses the real replays of this PC (${real.length})`, async () => {
    const { readRoflFile } = await import('../../electron/main/roflImport')
    for (const name of real) {
      const r = readRoflFile(join(realDir, name))
      expect(r.header.gameVersion).toMatch(/^16\./)
      expect(r.meta.players.length).toBeGreaterThanOrEqual(10)
      expect(r.meta.players.every((p) => p.championName && (p.teamId === 100 || p.teamId === 200))).toBe(true)
      expect(matchIdFromRoflName(name)).toMatch(/^[A-Z0-9]+_\d+$/)
    }
  })
})

describe('when the review offers the import', () => {
  const end = new Date('2026-11-30T10:00:00Z')
  it('only for a provisional game the Riot lookup gave up on (6 min)', () => {
    expect(isRiotNotFound({ matchId: 'live_1764', gameEndAt: end }, end.getTime() + 7 * 60_000)).toBe(true)
    expect(isRiotNotFound({ matchId: 'live_1764', gameEndAt: end }, end.getTime() + 60_000)).toBe(false)
    expect(isRiotNotFound({ matchId: 'EUW1_1', gameEndAt: end }, end.getTime() + 7 * 60_000)).toBe(false)
  })
})
