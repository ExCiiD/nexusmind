/**
 * 30/11/2026: import a ReplayBook CSV export (the manual route of the « ? », docs/notes/rofl-timeline-feasibility-30-11.md).
 * ReplayBook exports, per player, the replay's own end-of-game attributes (SKIN, TEAM, WIN, CHAMPIONS_KILLED, …), the
 * same data the in-app .rofl import reads: it is mapped the same way (roflCore.playerFromStatsRow). Pure, no IO.
 * Untrusted text: size-bounded, parsed as plain CSV (no formula is evaluated: a cell is only ever text or a number).
 *
 * Accepted layouts: one row per player with the attribute names as header, or the transposed one (one row per
 * attribute, one column per player). Separator: ',' or ';' (Excel in French). Quoted cells with "" escapes.
 * The CSV has no match id and no game length field of its own: the id comes from the CSV file name (keep the replay's
 * name, EUW1-1234567890.csv), the length from TIME_PLAYED.
 */
import { RoflParseError, playerFromStatsRow, ROFL_MAX_PLAYERS, type RoflMetadata } from './roflCore'

export const CSV_MAX_BYTES = 2 * 1024 * 1024
/** A ReplayBook export has ~300 attribute rows (transposed) or ≤ 16 player rows: far more is not one. */
export const CSV_MAX_ROWS = 2000
const MAX_COLS = 600

/** RFC 4180-style rows; `sep` auto-detected from the first line. */
export function parseCsvRows(text: string): string[][] {
  if (text.length > CSV_MAX_BYTES) throw new RoflParseError('too-large')
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const firstLine = body.slice(0, body.indexOf('\n') >= 0 ? body.indexOf('\n') : body.length)
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c === '"') {
        if (body[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
      continue
    }
    if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((x) => x !== '')) rows.push(row)
      if (rows.length > CSV_MAX_ROWS) throw new RoflParseError('too-large')
      row = []
    } else cell += c
    if (row.length > MAX_COLS) throw new RoflParseError('bad-metadata')
  }
  row.push(cell)
  if (row.some((x) => x !== '')) rows.push(row)
  return rows
}

const KEY = /^[A-Za-z0-9_]{1,80}$/

/** The CSV text → the same metadata a .rofl gives (players; game length from TIME_PLAYED). */
export function replaybookCsvToMetadata(text: string): RoflMetadata {
  const rows = parseCsvRows(text)
  if (rows.length < 2) throw new RoflParseError('no-players')
  const header = rows[0].map((h) => h.trim())
  let objects: Array<Record<string, string>>
  if (header.includes('SKIN') && header.includes('TEAM')) {
    // One row per player.
    objects = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()]).filter(([h]) => KEY.test(h))))
  } else {
    // Transposed: first column = attribute name, then one column per player.
    const byKey = new Map(rows.map((r) => [r[0]?.trim() ?? '', r.slice(1).map((v) => v.trim())]))
    if (!byKey.has('SKIN') || !byKey.has('TEAM')) throw new RoflParseError('bad-metadata')
    // Cyber CSV2: no spread into Math.max (a huge file would throw a RangeError).
    const n = [...byKey.values()].reduce((m, v) => Math.max(m, v.length), 0)
    if (n > ROFL_MAX_PLAYERS) throw new RoflParseError('bad-metadata')
    objects = Array.from({ length: n }, (_, i) => Object.fromEntries([...byKey].filter(([k]) => KEY.test(k)).map(([k, v]) => [k, v[i] ?? ''])))
  }
  objects = objects.filter((o) => o.SKIN)
  if (objects.length === 0) throw new RoflParseError('no-players')
  if (objects.length > ROFL_MAX_PLAYERS) throw new RoflParseError('bad-metadata')
  // ReplayBook may write booleans/results in other casings: the replay's own value is "Win" / "Fail".
  const players = objects.map((o) => playerFromStatsRow({ ...o, WIN: /^(win|true|1|victory)$/i.test(o.WIN ?? '') ? 'Win' : 'Fail' }))
  const seconds = players.reduce((m, p) => Math.max(m, p.stats.timePlayed ?? 0), 0)
  if (!seconds) throw new RoflParseError('bad-metadata')
  return { gameLengthMs: seconds * 1000, players }
}

/** "EUW1-7942041499.csv" / "EUW1-7942041499 (1).csv" / "…_export.csv" → "EUW1_7942041499"; null otherwise. */
export function matchIdFromCsvName(fileName: string): string | null {
  const base = fileName.replace(/^.*[\\/]/, '')
  const m = /^([A-Z]{2,4}\d?)[-_](\d{6,13})(?!\d)[^\\/]*\.csv$/i.exec(base)
  if (!m) return null
  const id = `${m[1].toUpperCase()}_${m[2]}`
  return ['BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2'].includes(m[1].toUpperCase()) ? id : null
}
