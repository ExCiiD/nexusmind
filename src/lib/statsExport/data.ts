/**
 * Export des stats: the raw data for the analysts (DECISIONS 12/12 « extraire les stats et faire leur visuel tout seul »).
 * CSV the way the other exports write it (matchupExportCore: UTF-8 with a BOM, CRLF, `;` in French and `,` in English,
 * every cell protected against formula injection), JSON (numbers as numbers, for scripts and dataviz tools) and TSV for
 * a paste into a spreadsheet. The columns are the person's choice; the filters are written above the CSV as comments.
 * Only what the screen holds (transformative, Riot rules): aggregates and the rows the screen shows, never a match JSON.
 */
import { csvCell } from '../matchupExportCore'
import type { Cell, CellKind, Column, Dataset, ExportLang, ExportSource } from './types'
import { RIOT_NOTICE } from './rules'

export type DataFormat = 'csv' | 'json' | 'tsv'

/** Machine-readable value of a cell: numbers stay numbers (JSON), dates ISO, durations in seconds. */
export function rawValue(kind: CellKind, v: Cell): Cell {
  if (v == null || v === '') return null
  if (kind === 'bool') return typeof v === 'boolean' ? v : v === 'true' || v === 1
  if (kind === 'text' || kind === 'date') return String(v)
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * The value as a spreadsheet reads it in the person's language: a French CSV writes « 3,24 » (Excel FR parses it as a
 * number), an English one « 3.24 ». Percentages stay numbers (54.2, not « 54 % »), so a chart can be made from them.
 */
export function sheetValue(kind: CellKind, v: Cell, lang: ExportLang): string {
  const r = rawValue(kind, v)
  if (r == null) return ''
  if (typeof r === 'boolean') return r ? '1' : '0'
  if (typeof r === 'string') return r
  const digits = kind === 'int' || kind === 'duration' ? 0 : kind === 'num1' || kind === 'pct' ? 1 : 2
  const s = (Math.round(r * 10 ** digits) / 10 ** digits).toString()
  return lang === 'fr' ? s.replace('.', ',') : s
}

export const pickColumns = (d: Dataset, keys?: readonly string[] | null): Column[] =>
  keys && keys.length ? d.columns.filter((c) => keys.includes(c.key)) : d.columns

/** « # Période : 30 j » lines: the filters travel with the data. */
function headerLines(src: ExportSource, d: Dataset, lang: ExportLang): string[] {
  const L = lang === 'fr' ? { period: 'Période', grain: 'Lignes', exported: 'Exporté le' } : { period: 'Period', grain: 'Rows', exported: 'Exported on' }
  const colon = lang === 'fr' ? ' : ' : ': '
  const out = [`# ${src.subject.name} · ${src.title}${src.subtitle ? ` · ${src.subtitle}` : ''}`]
  // The period once: a screen that lists it among its filters already says it.
  if (!src.filters.some((f) => f.value === src.period)) out.push(`# ${L.period}${colon}${src.period}`)
  for (const f of src.filters) out.push(`# ${f.label}${colon}${f.value}`)
  out.push(`# ${L.grain}${colon}${d.grain}`, `# asc3nd.app · ${RIOT_NOTICE}`)
  return out
}

export function datasetCsv(src: ExportSource, d: Dataset, lang: ExportLang, keys?: readonly string[] | null, withHeader = true): string {
  const cols = pickColumns(d, keys)
  const sep = lang === 'fr' ? ';' : ','
  // The comment lines are one cell each, so a spreadsheet keeps them in column A.
  const head = withHeader ? headerLines(src, d, lang).map(csvCell) : []
  const lines = [...head, cols.map((c) => csvCell(c.label)).join(sep)]
  for (const row of d.rows) lines.push(cols.map((c) => csvCell(sheetValue(c.kind, row[c.key] ?? null, lang))).join(sep))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

/** Tab-separated, no comment lines: a paste into Excel / Sheets lands in columns. Tabs and line breaks inside cells are flattened. */
export function datasetTsv(d: Dataset, lang: ExportLang, keys?: readonly string[] | null): string {
  const cols = pickColumns(d, keys)
  const flat = (s: string) => s.replace(/[\t\r\n]+/g, ' ')
  const lines = [cols.map((c) => flat(c.label)).join('\t')]
  for (const row of d.rows) lines.push(cols.map((c) => flat(sheetValue(c.kind, row[c.key] ?? null, lang))).join('\t'))
  return lines.join('\n')
}

/** JSON for scripts and dataviz tools: keys stay the stable column keys, labels and filters ride along in `meta`. */
export function datasetJson(src: ExportSource, d: Dataset, keys?: readonly string[] | null): string {
  const cols = pickColumns(d, keys)
  return JSON.stringify({
    meta: {
      title: src.title, subtitle: src.subtitle ?? null, period: src.period, filters: src.filters, grain: d.grain,
      columns: cols.map((c) => ({ key: c.key, label: c.label, kind: c.kind })), source: 'asc3nd.app', notice: RIOT_NOTICE,
    },
    rows: d.rows.map((r) => Object.fromEntries(cols.map((c) => [c.key, rawValue(c.kind, r[c.key] ?? null)]))),
  }, null, 2)
}

/** File name without extension: the screen, the subject, the dataset (letters, digits, spaces, - and _ only). */
export const exportBaseName = (src: ExportSource, part?: string): string =>
  `${['Ascend', src.subject.name, src.title, part].filter(Boolean).join(' - ')}`.replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 90) || 'ascend-stats'
