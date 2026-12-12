/**
 * Export des stats: the analyst's report (maquette validated 12/12, notes/export-stats/maquette/pdf-page1.png). One A4
 * HTML document, fully escaped and without script, printed by the main process in a hidden window (app) or by the
 * browser on a dedicated page (web), like the draft and matchup exports. White page, one gold accent, sober bars.
 */
import { esc } from '../matchupExportCore'
import { sheetValue } from './data'
import { RIOT_NOTICE } from './rules'
import type { BarSeries, Cell, CellKind, Dataset, ExportLang, ExportSource } from './types'

export interface PdfOptions {
  /** Datasets printed, in order (ids); default: all. */
  datasets?: readonly string[]
  charts?: boolean
  /** « Noir et blanc »: the accent in dark grey (as the scouting PDF). */
  mono?: boolean
  /** Rows printed per table; the CSV has them all. */
  maxRows?: number
  /** epoch ms, printed as the export date. */
  at: number
}

const L = {
  fr: { period: 'Période', exported: 'Exporté le', by: 'par', key: 'Chiffres clés', more: (n: number) => `… et ${n} lignes de plus dans le CSV`, page: 'page', calc: 'Stats calculées par Ascend', none: 'Aucune donnée' },
  en: { period: 'Period', exported: 'Exported on', by: 'by', key: 'Key figures', more: (n: number) => `… and ${n} more rows in the CSV`, page: 'page', calc: 'Stats computed by Ascend', none: 'No data' },
}

/** A cell as printed: the language's decimals, % and durations as m:ss. */
export function printCell(kind: CellKind, v: Cell, lang: ExportLang): string {
  if (v == null || v === '') return '—'
  if (kind === 'bool') return v === true || v === 1 || v === 'true' ? (lang === 'fr' ? 'oui' : 'yes') : (lang === 'fr' ? 'non' : 'no')
  if (kind === 'duration' && typeof v === 'number') return `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`
  if (kind === 'date' && typeof v === 'string') {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short', year: '2-digit' })
  }
  const s = sheetValue(kind, v, lang)
  if (kind === 'int' && typeof v === 'number' && Math.abs(v) >= 1000) return v.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: 0 })
  return kind === 'pct' ? `${s} %` : s
}

function chartHtml(b: BarSeries, accent: string): string {
  const vals = b.points.map((p) => p.value).filter((v): v is number => v != null)
  const min = b.min ?? 0
  const max = b.max ?? Math.max(min + 1, ...vals) * 1.05
  const bars = b.points.map((p, i) => {
    const last = i === b.points.length - 1 && b.highlightLast !== false
    const hPct = p.value == null ? 0 : Math.max(1, ((p.value - min) / (max - min)) * 100)
    return `<div class="bc"><b>${esc(p.value == null ? '—' : p.text ?? String(p.value))}</b><i style="height:${hPct.toFixed(1)}%;background:${last ? accent : '#B9C0CF'}"></i></div>`
  }).join('')
  const labels = b.points.map((p) => `<span>${esc(p.label)}${p.note ? ` <small>${esc(p.note)}</small>` : ''}</span>`).join('')
  return `<div class="box chart"><h2>${esc(b.title)}</h2><div class="vb">${bars}</div><div class="vl">${labels}</div>${b.caption ? `<p class="cap">${esc(b.caption)}</p>` : ''}</div>`
}

/** Columns per printed table: a wider dataset is cut into groups that each repeat its first column (the A4 width). */
export const PDF_COLS = 12

function oneTable(cols: Dataset['columns'], d: Dataset, lang: ExportLang, maxRows: number): string {
  const small = cols.length > 9 ? ' small' : ''
  const head = cols.map((c, i) => `<th${i === 0 ? ' class="l"' : ''}>${esc(c.label)}</th>`).join('')
  const rows = d.rows.slice(0, maxRows).map((r) => `<tr>${cols.map((c, i) => `<td${i === 0 || c.kind === 'text' ? ' class="l"' : ''}>${esc(printCell(c.kind, r[c.key] ?? null, lang))}</td>`).join('')}</tr>`).join('')
  return `<table class="t${small}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`
}

function tableHtml(d: Dataset, lang: ExportLang, maxRows: number): string {
  const [first, ...rest] = d.columns
  const groups: Dataset['columns'][] = []
  for (let i = 0; i < rest.length; i += PDF_COLS - 1) groups.push([first, ...rest.slice(i, i + PDF_COLS - 1)])
  if (!groups.length && first) groups.push([first])
  const tables = groups.map((g) => oneTable(g, d, lang, maxRows)).join('<div class="gap"></div>')
  const more = d.rows.length > maxRows ? `<p class="cap">${esc(L[lang].more(d.rows.length - maxRows))}</p>` : ''
  const empty = d.rows.length === 0 ? `<p class="cap">${esc(L[lang].none)}</p>` : ''
  return `<section><h2>${esc(d.label)} <small>${esc(d.grain)}</small></h2>${tables}${more}${empty}</section>`
}

export function reportHtml(src: ExportSource, lang: ExportLang, o: PdfOptions): string {
  const T = L[lang]
  const accent = o.mono ? '#3A4152' : '#B97E12'
  const date = new Date(o.at).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US')
  const tagText = src.subject.tag?.slice(0, 3) ?? ''
  // A 3-letter tag in a smaller size, so it never touches its frame.
  const tag = tagText ? `<div class="tag"${tagText.length > 2 ? ' style="font-size:14px"' : ''}>${esc(tagText)}</div>` : ''
  const filters = src.filters.map((f) => `<span>${esc(f.label)} : <b>${esc(f.value)}</b></span>`).join('')
  const kpis = src.kpis.length ? `<h2>${esc(T.key)}</h2><div class="kpis" style="grid-template-columns:repeat(${Math.min(5, src.kpis.length)},1fr)">${src.kpis.slice(0, 10).map((k) => `<div><div class="l">${esc(k.label)}</div><div class="v">${esc(k.value)}</div>${k.sub || k.delta ? `<div class="s">${esc(k.delta ? `${k.delta.up ? '▲' : '▼'} ${k.delta.text}` : k.sub ?? '')}</div>` : ''}</div>`).join('')}</div>` : ''
  const sets = src.datasets.filter((d) => !o.datasets || o.datasets.includes(d.id))
  const tables = sets.map((d) => tableHtml(d, lang, o.maxRows ?? 80)).join('')
  const charts = o.charts !== false && src.charts.length ? `<div class="two">${src.charts.map((c) => chartHtml(c, accent)).join('')}</div>` : ''
  const by = src.exportedBy ? ` ${esc(T.by)} <b>${esc(src.exportedBy)}</b>` : ''
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${esc(src.title)}</title><style>
@page { size: A4; margin: 14mm 12mm 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font: 10.5px/1.35 'Segoe UI', Arial, sans-serif; color: #1D2230; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 12px; border-bottom: 2px solid #1D2230; }
.id { display: flex; gap: 12px; align-items: center; }
.tag { width: 44px; height: 44px; border: 2px solid ${accent}; border-radius: 6px; display: flex; align-items: center; justify-content: center; font: 800 18px 'Arial Narrow', Arial, sans-serif; color: ${accent}; }
h1 { font: 800 24px/1.05 'Arial Narrow', Arial, sans-serif; }
h1 + p { color: #5A6275; margin-top: 4px; }
.meta { text-align: right; color: #5A6275; line-height: 1.6; font-size: 10px; }
.meta b { color: #1D2230; }
.brand { font: 800 12px 'Arial Narrow', Arial, sans-serif; letter-spacing: .14em; color: ${accent}; }
.filters { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0 16px; }
.filters span { border: 1px solid #C9CEDA; border-radius: 4px; padding: 3px 8px; font-size: 9.5px; color: #3A4152; }
h2 { font: 800 12.5px 'Arial Narrow', Arial, sans-serif; letter-spacing: .08em; text-transform: uppercase; margin: 0 0 7px; }
h2 small { font: 400 9.5px 'Segoe UI', Arial, sans-serif; letter-spacing: 0; text-transform: none; color: #5A6275; margin-left: 6px; }
section { margin-bottom: 18px; }
.kpis { display: grid; border: 1px solid #C9CEDA; border-radius: 4px; margin-bottom: 20px; break-inside: avoid; }
.kpis > div { padding: 10px 12px; border-left: 1px solid #C9CEDA; }
.kpis > div:nth-child(5n+1) { border-left: 0; }
.kpis .l { font: 700 9px 'Arial Narrow', Arial, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: #5A6275; }
.kpis .v { font: 800 22px/1.15 'Arial Narrow', Arial, sans-serif; margin-top: 3px; }
.kpis .s { font-size: 9px; color: #5A6275; margin-top: 2px; }
table.t { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
table.t th { font: 700 9px 'Arial Narrow', Arial, sans-serif; letter-spacing: .05em; text-transform: uppercase; color: #5A6275; text-align: right; padding: 0 4px 5px; border-bottom: 1.5px solid #1D2230; }
table.t td { text-align: right; padding: 5px 4px; border-bottom: 1px solid #E2E5EC; }
table.t .l { text-align: left; }
table.t tr { break-inside: avoid; }
table.small { font-size: 8.5px; }
table.small th { font-size: 8px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
.box { border: 1px solid #C9CEDA; border-radius: 4px; padding: 12px 14px; break-inside: avoid; }
.vb { display: flex; align-items: flex-end; gap: 8px; height: 110px; border-bottom: 1px solid #1D2230; margin-top: 6px; }
.bc { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; }
.bc i { display: block; width: 70%; }
.bc b { font: 700 10.5px 'Arial Narrow', Arial, sans-serif; margin-bottom: 3px; }
.vl { display: flex; gap: 8px; margin-top: 4px; }
.vl span { flex: 1; text-align: center; font-size: 8.5px; color: #5A6275; }
.gap { height: 10px; }
.cap { font-size: 9px; color: #5A6275; margin-top: 7px; }
.notice { margin-top: 16px; font-size: 8px; color: #5A6275; border-top: 1px solid #C9CEDA; padding-top: 6px; }
</style></head><body>
<header><div class="id">${tag}<div><h1>${esc(src.subject.name)} — ${esc(src.title)}</h1>${src.subtitle ? `<p>${esc(src.subtitle)}</p>` : ''}</div></div>
<div class="meta"><div class="brand">ASCEND</div>${esc(T.period)} <b>${esc(src.period)}</b><br>${esc(T.exported)} <b>${esc(date)}</b>${by}</div></header>
<div class="filters">${filters}</div>
${kpis}${tables}${charts}
<p class="notice"><b>asc3nd.app</b> · ${esc(T.calc)}. ${esc(RIOT_NOTICE)}</p>
</body></html>`
}

export function reportFooter(lang: ExportLang): string {
  return `<div style="width:100%;font:8px Segoe UI,Arial,sans-serif;color:#5A6275;padding:0 12mm;display:flex;justify-content:space-between"><span>asc3nd.app · ${esc(L[lang].calc)}</span><span>${esc(L[lang].page)} <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`
}
