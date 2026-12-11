/**
 * Drafter lot 10 (spec 6.7): the Journal's exports of a series, a PDF page set and a CSV. Pure, same method as the
 * matchup exports (matchupExportCore): fully escaped HTML printed by the main process in a hidden window without script
 * (the web prints a dedicated page), champions written in full with no image, and a CSV that is UTF-8 with a BOM, CRLF,
 * `;` in French and `,` in English, every cell protected against formula injection.
 */
import type { DraftOrderView } from './draftOrderCore'
import { csvCell, esc } from './matchupExportCore'

export type ExportLang = 'fr' | 'en'

export interface ExportGame {
  number: number
  matchId: string | null
  playedAt: string
  patch: string | null
  side: 'blue' | 'red'
  win: boolean | null
  view: DraftOrderView
  /** final lanes, top to support (null = not known) */
  lanes: { us: (string | null)[]; them: (string | null)[] }
  notes: string | null
}

export interface SeriesExport {
  lang: ExportLang
  seriesId: string
  usName: string
  opponentName: string
  format: string | null
  fearless: string | null
  games: ExportGame[]
  includeNotes: boolean
  /** epoch ms, printed as the export date */
  at: number
  names: Record<string, string>
}

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

interface Labels {
  title: string; cover: string; format: string; fearless: string; fearlessOpt: Record<string, string>; score: string; dates: string
  game: string; side: string; sides: Record<'blue' | 'red', string>; result: string; won: string; lost: string; unknown: string
  step: string; phase: string; team: string; kind: string; champion: string; us: string; them: string; ban: string; pick: string; auto: string; none: string
  lanes: string; quality: string; qualities: Record<string, string>; events: string; undo: string; penalty: string; notes: string; footer: string; uncertain: string
  cols: string[]
}
const FR: Labels = {
  title: 'Séries de draft', cover: 'Série', format: 'Format', fearless: 'Fearless', fearlessOpt: { complet: 'complet', souple: 'souple', aucun: 'aucun' }, score: 'Score', dates: 'Dates',
  game: 'Game', side: 'Côté', sides: { blue: 'bleu', red: 'rouge' }, result: 'Résultat', won: 'victoire', lost: 'défaite', unknown: 'inconnu',
  step: 'Étape', phase: 'Phase', team: 'Camp', kind: 'Type', champion: 'Champion', us: 'nous', them: 'eux', ban: 'ban', pick: 'pick', auto: 'auto', none: '—',
  lanes: 'Lanes finales', quality: 'Ordre de draft', qualities: { exact: 'exact', rebuilt: 'reconstitué', bansPartial: 'reconstitué, place des bans incertaine', picksUnknown: 'ordre des picks inconnu' },
  events: 'Annulations et pénalités', undo: 'annulation', penalty: 'pénalité', notes: 'Notes', footer: 'Ascend · export de draft · page',
  uncertain: 'place réelle incertaine',
  cols: ['series', 'game', 'match_id', 'played_at', 'patch', 'opponent', 'our_side', 'win', 'step', 'phase', 'action', 'team', 'side', 'champion', 'lane', 'auto', 'order_quality', 'pick_slot'],
}
const EN: Labels = {
  title: 'Draft series', cover: 'Series', format: 'Format', fearless: 'Fearless', fearlessOpt: { complet: 'full', souple: 'soft', aucun: 'none' }, score: 'Score', dates: 'Dates',
  game: 'Game', side: 'Side', sides: { blue: 'blue', red: 'red' }, result: 'Result', won: 'win', lost: 'loss', unknown: 'unknown',
  step: 'Step', phase: 'Phase', team: 'Team', kind: 'Type', champion: 'Champion', us: 'us', them: 'them', ban: 'ban', pick: 'pick', auto: 'auto', none: '—',
  lanes: 'Final lanes', quality: 'Draft order', qualities: { exact: 'exact', rebuilt: 'rebuilt', bansPartial: 'rebuilt, real place of the bans uncertain', picksUnknown: 'pick order unknown' },
  events: 'Undos and penalties', undo: 'undo', penalty: 'penalty', notes: 'Notes', footer: 'Ascend · draft export · page',
  uncertain: 'real place uncertain',
  cols: ['series', 'game', 'match_id', 'played_at', 'patch', 'opponent', 'our_side', 'win', 'step', 'phase', 'action', 'team', 'side', 'champion', 'lane', 'auto', 'order_quality', 'pick_slot'],
}
export const exportLabels = (lang: ExportLang): Labels => (lang === 'en' ? EN : FR)

const nameOf = (s: SeriesExport, k: string | null): string => (k ? s.names[k] ?? k : '')
const day = (iso: string) => iso.slice(0, 10)

export function seriesScore(games: ExportGame[]): { us: number; them: number } {
  return { us: games.filter((g) => g.win === true).length, them: games.filter((g) => g.win === false).length }
}

/** One line per action (ban, pick), then 5 `lane` lines a team, then the undos and penalties (spec 6.7). */
/** B1…B5 for the blue side picks, R1…R5 for the red side, along the pick order of the game (not the team: a team changes side). */
export function pickSlots(steps: ReadonlyArray<{ kind: string; side: string }>): Array<string | null> {
  const n = { blue: 0, red: 0 } as Record<string, number>
  return steps.map((st) => (st.kind === 'pick' ? (st.side === 'blue' ? 'B' : 'R') + (n[st.side] = (n[st.side] ?? 0) + 1) : null))
}

export function seriesCsv(s: SeriesExport): string {
  const L = exportLabels(s.lang)
  const sep = s.lang === 'fr' ? ';' : ','
  const lines = [L.cols.map(csvCell).join(sep)]
  for (const g of s.games) {
    const base = (): (string | number)[] => [s.seriesId, g.number, g.matchId ?? '', g.playedAt, g.patch ?? '', s.opponentName, g.side, g.win === null ? '' : g.win ? 'win' : 'loss']
    const add = (cells: (string | number)[]) => lines.push(cells.map(csvCell).join(sep))
    const slots = pickSlots(g.view.steps)
    for (const [si, st] of g.view.steps.entries()) {
      if (st.kind === 'pick' && !st.champion) continue // an unknown pick order: the picks come as lanes below
      add([...base(), st.n, st.phase, st.kind, st.team, st.side, nameOf(s, st.champion), '', st.auto ? 'auto' : '', g.view.quality, slots[si] ?? ''])
    }
    for (const team of ['us', 'them'] as const) {
      const sideOfTeam = team === 'us' ? g.side : g.side === 'blue' ? 'red' : 'blue'
      g.lanes[team].forEach((c, i) => { if (c) add([...base(), '', '', 'lane', team, sideOfTeam, nameOf(s, c), LANES[i], '', g.view.quality, ''])  })
    }
    for (const e of g.view.events) add([...base(), e.afterStep, '', e.type, e.team, '', nameOf(s, e.champion), '', '', g.view.quality, ''])
  }
  return '﻿' + lines.join('\r\n') + '\r\n'
}

const CSS = `
@page { size: A4; margin: 14mm 12mm 16mm }
* { box-sizing: border-box }
body { font: 11px/1.4 'Segoe UI', Arial, sans-serif; color: #1c1a17; margin: 0 }
h1 { font: 700 26px 'Segoe UI', Arial, sans-serif; margin: 0 0 4px }
h2 { font: 700 17px 'Segoe UI', Arial, sans-serif; margin: 0 0 6px }
h3 { font: 700 10px 'Segoe UI', Arial, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: #6b6256; margin: 14px 0 4px }
.page { page-break-after: always } .page:last-child { page-break-after: auto }
table { width: 100%; border-collapse: collapse } th, td { border-bottom: 1px solid #ddd5c8; padding: 3px 6px; text-align: left } th { font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; color: #6b6256 }
.meta { display: flex; flex-wrap: wrap; gap: 4px 22px; color: #3d372f; margin: 6px 0 } .meta b { color: #1c1a17 }
.big { font: 700 44px 'Segoe UI', Arial, sans-serif; margin: 18px 0 }
.us { color: #1f5fa8 } .them { color: #a23a32 } .note { white-space: pre-wrap; border: 1px solid #ddd5c8; padding: 6px 8px; margin-top: 4px }
.q { display: inline-block; border: 1px solid #b9ae9d; padding: 1px 6px; font-size: 10px }
`

/** One A4 document: a cover, then a page per game. Everything the file holds goes through `esc`. */
export function seriesHtml(s: SeriesExport): string {
  const L = exportLabels(s.lang)
  const sc = seriesScore(s.games)
  const dates = [...new Set(s.games.map((g) => day(g.playedAt)))].join(' · ')
  const label = (k: string | null) => esc(k ? nameOf(s, k) : L.none)
  const cover = `<section class="page"><h3>${esc(L.title)}</h3><h1>${esc(s.usName)} — ${esc(s.opponentName)}</h1>
<div class="meta"><span>${esc(L.format)} <b>${esc((s.format ?? L.none).toUpperCase())}</b></span><span>${esc(L.fearless)} <b>${esc(s.fearless ? L.fearlessOpt[s.fearless] ?? s.fearless : L.none)}</b></span><span>${esc(L.dates)} <b>${esc(dates)}</b></span></div>
<div class="big"><span class="us">${sc.us}</span> – <span class="them">${sc.them}</span></div>
<table><tr><th>${esc(L.game)}</th><th>${esc(L.side)}</th><th>${esc(L.result)}</th><th>${esc(L.quality)}</th></tr>
${s.games.map((g) => `<tr><td>${g.number}</td><td>${esc(L.sides[g.side])}</td><td>${esc(g.win === null ? L.unknown : g.win ? L.won : L.lost)}</td><td>${esc(L.qualities[g.view.quality])}</td></tr>`).join('')}</table></section>`
  const pages = s.games.map((g) => {
    const steps = g.view.steps.filter((st) => st.kind === 'ban' || st.champion)
    const slots = pickSlots(g.view.steps)
    const rows = steps.map((st) => `<tr><td>${st.n}</td><td>${st.phase}</td><td class="${st.team}">${esc(L[st.team])}</td><td>${esc(st.kind === 'pick' ? slots[g.view.steps.indexOf(st)] ?? L.pick : L[st.kind])}</td><td>${label(st.champion)}${st.auto ? ` <i>(${esc(L.auto)})</i>` : ''}</td></tr>`).join('')
    const unknownPicks = g.view.quality === 'picksUnknown'
      ? `<h3>${esc(L.pick)}</h3><table>${(['us', 'them'] as const).map((tm) => `<tr><td class="${tm}">${esc(L[tm])}</td><td>${g.view.picks[tm].map(label).join(', ')}</td></tr>`).join('')}</table>` : ''
    const lanes = `<h3>${esc(L.lanes)}</h3><table><tr><th></th>${LANES.map((l) => `<th>${l}</th>`).join('')}</tr>${(['us', 'them'] as const).map((tm) => `<tr><td class="${tm}">${esc(L[tm])}</td>${g.lanes[tm].map((c) => `<td>${label(c)}</td>`).join('')}</tr>`).join('')}</table>`
    const events = g.view.events.length ? `<h3>${esc(L.events)}</h3><table>${g.view.events.map((e) => `<tr><td>${e.afterStep}</td><td class="${e.team}">${esc(L[e.team])}</td><td>${esc(e.type === 'undo' ? L.undo : L.penalty)}</td><td>${label(e.champion)}</td></tr>`).join('')}</table>` : ''
    const notes = s.includeNotes && g.notes ? `<h3>${esc(L.notes)}</h3><div class="note">${esc(g.notes)}</div>` : ''
    return `<section class="page"><h2>${esc(L.game)} ${g.number} · ${esc(L.sides[g.side])} · ${esc(g.win === null ? L.unknown : g.win ? L.won : L.lost)}</h2>
<div class="meta"><span>${esc(day(g.playedAt))}</span>${g.patch ? `<span>patch <b>${esc(g.patch)}</b></span>` : ''}<span class="q">${esc(L.qualities[g.view.quality])}${g.view.bansUncertain ? ` · ${esc(L.uncertain)}` : ''}</span></div>
<table><tr><th>${esc(L.step)}</th><th>${esc(L.phase)}</th><th>${esc(L.team)}</th><th>${esc(L.kind)}</th><th>${esc(L.champion)}</th></tr>${rows}</table>${unknownPicks}${lanes}${events}${notes}</section>`
  }).join('')
  return `<!doctype html><html lang="${s.lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(s.usName)} — ${esc(s.opponentName)}</title><style>${CSS}</style></head><body>${cover}${pages}</body></html>`
}

export function pdfFooter(lang: ExportLang): string {
  return `<div style="width:100%;font:8px Segoe UI,Arial,sans-serif;color:#7a6f62;padding:0 12mm;display:flex;justify-content:space-between"><span>${esc(exportLabels(lang).footer)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`
}

export const exportFileName = (s: SeriesExport, ext: 'pdf' | 'csv'): string =>
  `${(s.usName + ' vs ' + s.opponentName).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'draft'}.${ext}`
