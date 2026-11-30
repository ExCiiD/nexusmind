import { describe, expect, it } from 'vitest'
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import { CSV_MAX_BYTES, matchIdFromCsvName, parseCsvRows, replaybookCsvToMetadata } from '../../electron/main/replaybookCsvCore'
import { RoflParseError, parseRoflMetadata, roflMetadataSpan } from '../../electron/main/roflCore'

/** 30/11/2026: the ReplayBook CSV route of the « ? » (docs/notes/rofl-timeline-feasibility-30-11.md). */
const COLS = ['RIOT_ID_GAME_NAME', 'RIOT_ID_TAG_LINE', 'SKIN', 'TEAM', 'WIN', 'CHAMPIONS_KILLED', 'NUM_DEATHS', 'ASSISTS', 'MINIONS_KILLED', 'GOLD_EARNED', 'VISION_SCORE', 'TIME_PLAYED', 'TEAM_POSITION']
const ROWS = [
  ['3XC AIGRI', 'EUW', 'Jayce', '100', 'Win', '6', '7', '3', '200', '12345', '19', '1657', 'TOP'],
  ['Other, Name', 'EUW', 'Locke', '200', 'Fail', '7', '6', '2', '190', '11000', '15', '1657', 'TOP'],
]
const csv = (sep = ',', rows = ROWS, cols = COLS) => [cols, ...rows].map((r) => r.map((c) => (c.includes(sep) || c.includes('"') || c.includes('\n') ? `"${c.replace(/"/g, '""')}"` : c)).join(sep)).join('\r\n')
const code = (fn: () => unknown) => { try { fn(); return 'ok' } catch (e) { return e instanceof RoflParseError ? e.code : 'other' } }

describe('ReplayBook CSV (replaybookCsvCore)', () => {
  it('reads one row per player, comma or semicolon, quoted cells with commas', () => {
    for (const sep of [',', ';']) {
      const m = replaybookCsvToMetadata(csv(sep))
      expect(m.gameLengthMs).toBe(1657_000)
      expect(m.players).toHaveLength(2)
      expect(m.players[0]).toMatchObject({ championName: 'Jayce', teamId: 100, win: true, riotIdGameName: '3XC AIGRI' })
      expect(m.players[0].stats).toMatchObject({ kills: 6, deaths: 7, assists: 3, totalMinionsKilled: 200, goldEarned: 12345, visionScore: 19 })
      expect(m.players[1]).toMatchObject({ championName: 'Locke', win: false, riotIdGameName: 'Other, Name' })
    }
  })

  it('reads the transposed layout (one row per attribute)', () => {
    const t = COLS.map((c, i) => [c, ...ROWS.map((r) => r[i])].join(',')).join('\n')
    const m = replaybookCsvToMetadata(t)
    expect(m.players.map((p) => p.championName)).toEqual(['Jayce', 'Locke'])
  })

  it('accepts other win spellings, a BOM, and quoted line breaks', () => {
    const m = replaybookCsvToMetadata('\uFEFF' + csv(',', [[...ROWS[0].slice(0, 4), 'TRUE', ...ROWS[0].slice(5)], [...ROWS[1].slice(0, 4), 'false', ...ROWS[1].slice(5)]]))
    expect(m.players.map((p) => p.win)).toEqual([true, false])
    expect(parseCsvRows('a,"b\nc",d\r\n1,2,3')).toEqual([['a', 'b\nc', 'd'], ['1', '2', '3']])
  })

  it('never evaluates a cell: a formula is only text, and text never becomes a stat', () => {
    const m = replaybookCsvToMetadata(csv(',', [[...ROWS[0].slice(0, 9), '=HYPERLINK("http://x")', ...ROWS[0].slice(10)]]))
    expect(m.players[0].stats.goldEarned).toBeUndefined()
    const bad = replaybookCsvToMetadata(csv(',', [[...ROWS[0].slice(0, 2), '=1+1', ...ROWS[0].slice(3)]]).replace('=1+1', 'Jayce'))
    expect(bad.players[0].championName).toBe('Jayce')
    expect(code(() => replaybookCsvToMetadata(csv(',', [[...ROWS[0].slice(0, 2), '=cmd|calc', ...ROWS[0].slice(3)]])))).toBe('bad-metadata')
  })

  it('refuses what is not a ReplayBook player export', () => {
    expect(code(() => replaybookCsvToMetadata('a,b\n1,2'))).toBe('bad-metadata')
    expect(code(() => replaybookCsvToMetadata(csv(',', [], COLS)))).toBe('no-players')
    expect(code(() => replaybookCsvToMetadata(csv(',', ROWS, COLS.map((c) => (c === 'TIME_PLAYED' ? 'X' : c)))))).toBe('bad-metadata')
    expect(code(() => replaybookCsvToMetadata('x'.repeat(CSV_MAX_BYTES + 1)))).toBe('too-large')
    // Cyber CSV2: a huge transposed file stops early with a clear code, never a RangeError.
    const huge = ['SKIN,Jayce', 'TEAM,100', ...Array.from({ length: 5000 }, (_, i) => `K${i},1`)].join('\n')
    expect(code(() => replaybookCsvToMetadata(huge))).toBe('too-large')
    const wide = ['SKIN', 'TEAM'].map((k) => [k, ...Array.from({ length: 40 }, () => (k === 'SKIN' ? 'Jayce' : '100'))].join(',')).join('\n')
    expect(code(() => replaybookCsvToMetadata(wide))).toBe('bad-metadata')
    expect(code(() => replaybookCsvToMetadata(csv(',', Array.from({ length: 30 }, () => ROWS[0]))))).toBe('bad-metadata')
  })

  it('takes the match id from the CSV file name (the replay name kept)', () => {
    expect(matchIdFromCsvName('C:\\x\\EUW1-7942041499.csv')).toBe('EUW1_7942041499')
    expect(matchIdFromCsvName('SG2-167857356 (1).csv')).toBe('SG2_167857356')
    expect(matchIdFromCsvName('EUW1-7942041499_export.csv')).toBe('EUW1_7942041499')
    expect(matchIdFromCsvName('export.csv')).toBeNull()
    expect(matchIdFromCsvName('EUW1-7942041499.csv.exe')).toBeNull()
  })

  // A CSV made from each real replay of this PC (its own attribute names, one row per player) gives the same
  // players as the in-app .rofl import: the two routes map identically.
  const dir = join(homedir(), 'Documents', 'League of Legends', 'Replays')
  const real = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.rofl')).slice(0, 7) : []
  it.skipIf(real.length === 0)(`gives the same players as the .rofl import on the real replays (${real.length})`, () => {
    for (const name of real) {
      const fd = openSync(join(dir, name), 'r')
      let text: string
      try {
        const size = fstatSync(fd).size
        const tail = Buffer.alloc(4)
        readSync(fd, tail, 0, 4, size - 4)
        const span = roflMetadataSpan(size, tail.readUInt32LE(0))
        const block = Buffer.alloc(span.length)
        readSync(fd, block, 0, span.length, span.offset)
        text = block.toString('utf8')
      } finally { closeSync(fd) }
      const fromRofl = parseRoflMetadata(text)
      const rows: Array<Record<string, string>> = JSON.parse(JSON.parse(text).statsJson)
      const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
      const fromCsv = replaybookCsvToMetadata(csv(',', rows.map((r) => cols.map((c) => String(r[c] ?? ''))), cols))
      expect(fromCsv.players).toEqual(fromRofl.players)
    }
  })
})
