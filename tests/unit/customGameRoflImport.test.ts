import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { RoflParseError, buildMatchFromRofl } from '../../electron/main/roflCore'
import {
  ROFL_TAIL_BYTES, findDuplicateCustomGame, gameEndFromFileTime, parseRoflSlices, participantsFromRofl, roflDurationSec,
} from '../../electron/main/customGameImportCore'
import { riotIdKey } from '../../electron/main/lcuCore'
import { replaybookCsvToMetadata } from '../../electron/main/replaybookCsvCore'
import * as rendererSlices from '../../src/lib/roflSlices'

/** 01/12/2026: Team › Scrim stats imports a .rofl as well as a ReplayBook CSV (customGameImportCore.ts). */
function player(over: Record<string, string> = {}) {
  return {
    PUUID: 'raw-puuid-me-000000000000000000000', RIOT_ID_GAME_NAME: '3XC', RIOT_ID_TAG_LINE: 'AIGRI', SKIN: 'Jayce', TEAM: '100',
    WIN: 'Win', CHAMPIONS_KILLED: '6', NUM_DEATHS: '7', ASSISTS: '3', MINIONS_KILLED: '200', NEUTRAL_MINIONS_KILLED: '14',
    GOLD_EARNED: '12345', VISION_SCORE: '19', TEAM_POSITION: 'TOP', INDIVIDUAL_POSITION: 'TOP', EXP: '15000',
    TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: '23456', TOTAL_DAMAGE_TAKEN: '30000', WARD_PLACED: '9', WARD_KILLED: '4',
    VISION_WARDS_BOUGHT_IN_GAME: '5', TIME_CCING_OTHERS: '21', TIME_PLAYED: '1657', ...over,
  }
}
const PLAYERS = [player(), ...Array.from({ length: 9 }, (_, i) => player({
  PUUID: `raw-puuid-${i}-0000000000000000000000`, RIOT_ID_GAME_NAME: `p${i}`, RIOT_ID_TAG_LINE: 'EUW', SKIN: `Champ${i}`,
  TEAM: i < 4 ? '100' : '200', WIN: i < 4 ? 'Win' : 'Fail', CHAMPIONS_KILLED: String(i),
}))]

function rofl(opts: { players?: unknown[]; padding?: number; metaLenOverride?: number } = {}): Buffer {
  const version = '16.23.841.8428'
  const head = Buffer.alloc(64)
  head.write('RIOT', 0, 'latin1')
  head.writeUInt16LE(2, 4)
  head[14] = version.length
  head.write(version, 15, 'latin1')
  const chunks = Buffer.alloc(opts.padding ?? 4096, 0x5a)
  const meta = Buffer.from(JSON.stringify({ gameLength: 1657000, lastGameChunkId: 60, lastKeyFrameId: 29, statsJson: JSON.stringify(opts.players ?? PLAYERS) }), 'utf8')
  const len = Buffer.alloc(4)
  len.writeUInt32LE(opts.metaLenOverride ?? meta.length, 0)
  return Buffer.concat([head, chunks, meta, len])
}
/** What the renderer sends (src/lib/roflSlices.ts). */
const slicesOf = (b: Buffer) => ({ head: new Uint8Array(b.subarray(0, 64)), tail: new Uint8Array(b.subarray(Math.max(0, b.length - ROFL_TAIL_BYTES))), size: b.length })
const code = (fn: () => unknown) => { try { fn(); return 'ok' } catch (e) { return e instanceof RoflParseError ? e.code : 'other' } }

describe('.rofl slices (bounded, parsed like the app import)', () => {
  it('reads the header and the scoreboard from the two slices', () => {
    const s = slicesOf(rofl())
    const { header, meta } = parseRoflSlices(s.head, s.tail, s.size)
    expect(header.gameVersion).toBe('16.23.841.8428')
    expect(meta.players).toHaveLength(10)
    expect(roflDurationSec(meta)).toBe(1657)
  })

  it('works on a real-sized replay, where the tail is only the end of the file', () => {
    const b = rofl({ padding: ROFL_TAIL_BYTES + 1000 })
    const s = slicesOf(b)
    expect(s.tail.length).toBe(ROFL_TAIL_BYTES)
    expect(parseRoflSlices(s.head, s.tail, s.size).meta.players).toHaveLength(10)
  })

  it('refuses slices that do not match the announced size, or a metadata block outside the tail', () => {
    const b = rofl()
    const s = slicesOf(b)
    expect(code(() => parseRoflSlices(s.head, s.tail.subarray(1), s.size))).toBe('bad-metadata-length')
    expect(code(() => parseRoflSlices(s.head.subarray(0, 32), s.tail, s.size))).toBe('bad-magic')
    expect(code(() => parseRoflSlices(s.head, s.tail, 10))).toBe('too-small')
    expect(code(() => parseRoflSlices(s.head, s.tail, 400 * 1024 * 1024))).toBe('too-large')
    const big = rofl({ padding: ROFL_TAIL_BYTES + 1000, metaLenOverride: 4 * 1024 * 1024 })
    const bs = slicesOf(big)
    expect(code(() => parseRoflSlices(bs.head, bs.tail, bs.size))).not.toBe('ok')
    const notRofl = Buffer.from(b)
    notRofl.write('MZxx', 0, 'latin1')
    const ns = slicesOf(notRofl)
    expect(code(() => parseRoflSlices(ns.head, ns.tail, ns.size))).toBe('bad-magic')
  })

  it('the renderer reads the same slice sizes as the main process expects', async () => {
    expect(rendererSlices.ROFL_TAIL_BYTES).toBe(ROFL_TAIL_BYTES)
    expect(rendererSlices.ROFL_HEAD_BYTES).toBe(64)
    expect(rendererSlices.isRoflFileName('EUW1-8061794095 (1).ROFL')).toBe(true)
    expect(rendererSlices.isRoflFileName('scrim.csv')).toBe(false)
    const b = rofl()
    const s = await rendererSlices.roflSlices(Object.assign(new Blob([new Uint8Array(b)]), { lastModified: 1796068269725 }))
    expect(s.size).toBe(b.length)
    expect(s.lastModified).toBe(1796068269725)
    expect(parseRoflSlices(s.head, s.tail, s.size).meta.players).toHaveLength(10)
  })
})

describe('.rofl → custom game participants (same rows as the CSV import)', () => {
  it('maps the replay columns the CSV import reads', () => {
    const s = slicesOf(rofl())
    const ps = participantsFromRofl(parseRoflSlices(s.head, s.tail, s.size).meta)
    expect(ps).toHaveLength(10)
    expect(ps[0]).toEqual({
      playerName: '3XC', riotTagLine: 'AIGRI', championName: 'Jayce', teamId: 100, teamPosition: 'TOP', win: true,
      kills: 6, deaths: 7, assists: 3, totalDamageDealtToChampions: 23456, totalDamageTaken: 30000, goldEarned: 12345,
      totalMinionsKilled: 200, neutralMinionsKilled: 14, visionScore: 19, wardsPlaced: 9, wardsKilled: 4,
      detectorWardsPurchased: 5, timeCCingOthers: 21, champExperience: 15000,
    })
    expect(ps[9]).toMatchObject({ teamId: 200, win: false, championName: 'Champ8', kills: 8 })
    // Never the replay's raw puuid in the stored rows.
    expect(JSON.stringify(ps)).not.toMatch(/raw-puuid/)
  })

  it('a ReplayBook CSV of the same game gives the same participants', () => {
    const keys = Object.keys(PLAYERS[0])
    const csv = [keys.join(','), ...PLAYERS.map((p: any) => keys.map((k) => p[k]).join(','))].join('\n')
    const fromCsv = participantsFromRofl(replaybookCsvToMetadata(csv))
    const s = slicesOf(rofl())
    expect(fromCsv).toEqual(participantsFromRofl(parseRoflSlices(s.head, s.tail, s.size).meta))
  })
})

describe('the same game is never imported twice', () => {
  const s = slicesOf(rofl())
  const meta = parseRoflSlices(s.head, s.tail, s.size).meta
  const candidate = { durationSec: roflDurationSec(meta), participantsJson: participantsFromRofl(meta) }
  // A CSV import of the same game, as stored (JSON text, CSV field names, TIME_PLAYED rounding).
  const csvRows = participantsFromRofl(meta).map((p) => ({ ...p, championName: p.championName, riotTagLine: undefined }))
  const stored = { id: 'cg1', durationSec: 1658, participantsJson: JSON.stringify(csvRows) }

  it('finds the stored game, whether it came from a CSV, a .rofl or a teammate', () => {
    expect(findDuplicateCustomGame(candidate, [stored])?.id).toBe('cg1')
    expect(findDuplicateCustomGame(candidate, [{ id: 'g2', durationSec: 1657, participantsJson: candidate.participantsJson }])?.id).toBe('g2')
  })

  it('a different game is not a duplicate', () => {
    expect(findDuplicateCustomGame(candidate, [{ ...stored, durationSec: 1700 }])).toBeNull()
    const otherKda = csvRows.map((p, i) => (i === 3 ? { ...p, deaths: p.deaths + 1 } : p))
    expect(findDuplicateCustomGame(candidate, [{ ...stored, participantsJson: JSON.stringify(otherKda) }])).toBeNull()
    const otherChamp = csvRows.map((p, i) => (i === 0 ? { ...p, championName: 'Aatrox' } : p))
    expect(findDuplicateCustomGame(candidate, [{ ...stored, participantsJson: JSON.stringify(otherChamp) }])).toBeNull()
  })

  it('ignores unreadable stored rows and empty candidates', () => {
    expect(findDuplicateCustomGame(candidate, [{ id: 'bad', durationSec: 1657, participantsJson: '{not json' }])).toBeNull()
    expect(findDuplicateCustomGame({ durationSec: 1657, participantsJson: [] }, [stored])).toBeNull()
  })

  it('the import handler checks it before creating the game, for CSV and .rofl alike', () => {
    const src = readFileSync(join(__dirname, '../../electron/main/ipc/team.ipc.ts'), 'utf8')
    const handler = src.slice(src.indexOf("'team:import-custom-game-csv'"), src.indexOf("'team:list-custom-games'"))
    expect(handler.indexOf('findDuplicateCustomGame(')).toBeGreaterThan(0)
    expect(handler.indexOf('findDuplicateCustomGame(')).toBeLessThan(handler.indexOf('prisma.customGame.create('))
  })
})

describe('the team session copy of a .rofl (Cyber M1 / L1)', () => {
  it('known players get their app puuid, every other one a placeholder, never the raw puuid', () => {
    const s = slicesOf(rofl())
    const { header, meta } = parseRoflSlices(s.head, s.tail, s.size)
    const appPuuids = new Map([[riotIdKey('p2', 'EUW'), 'app-puuid-p2']])
    const m = buildMatchFromRofl({
      matchId: 'EUW1_8061794095', gameVersion: header.gameVersion, meta, queueType: 'custom', gameEndAt: new Date(1796068269725),
      self: { index: 0, puuid: 'app-puuid-me' }, shared: { appPuuids, riotIdKey },
    })
    expect(m.info.participants[0].puuid).toBe('app-puuid-me')
    expect(m.info.participants[3].puuid).toBe('app-puuid-p2')
    expect(m.info.participants[1].puuid).toBe('rofl-unknown-2')
    expect(m.info.queueId).toBe(0)
    expect(JSON.stringify(m)).not.toMatch(/raw-puuid/)
  })

  it('the upload only fills a row still empty, re-checked by the update itself', () => {
    const src = readFileSync(join(__dirname, '../../electron/main/teamMatchUpload.ts'), 'utf8')
    expect(src).toContain(".update({ match_json: match, status: 'fetched' }).eq('id', row.id).is('match_json', null)")
  })

  it('the file time is the game end only when plausible', () => {
    const now = 1796100000000
    expect(gameEndFromFileTime(1796068269725, now).getTime()).toBe(1796068269725)
    expect(gameEndFromFileTime(now + 86_400_000, now).getTime()).toBe(now)
    expect(gameEndFromFileTime(0, now).getTime()).toBe(now)
    expect(gameEndFromFileTime('x', now).getTime()).toBe(now)
  })
})
