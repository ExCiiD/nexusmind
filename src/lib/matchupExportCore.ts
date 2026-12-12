/**
 * « Fiches matchup » exports (DECISIONS 10/12/2026): one champion's board for one lane, as CSV (one line per matchup)
 * and as the HTML the main process prints to PDF (webContents.printToPDF in a hidden window without script, as the
 * external replays' sheet does). Pure: no Electron, no file.
 *
 * Everything printed is escaped (esc); the PDF loads no image (rune and champion names are written out), so the print
 * window needs no network.
 */
import {
  VERDICTS, completeness, COMPLETENESS_MAX, skillPriority, type Lane, type MatchupRow, type RunePageRow, type Verdict,
} from './matchupBoardCore'

export type ExportLang = 'fr' | 'en'

interface Labels {
  lanes: Record<Lane, string>
  verdicts: Record<Verdict, string>
  who: Record<'me' | 'them' | 'both', string>
  edge: Record<'me' | 'them' | 'even', string>
  earlyPrio: string; lvl6: string; general: string; skillOrder: string; guides: string
  kind: Record<'level' | 'item' | 'other', string>
  cols: string[]
  title: (champ: string, lane: string) => string
  subtitle: (n: number, date: string) => string
  runes: string; build: string; start: string; firstBack: string; core: string; situational: string; summoners: string
  trades: string; patterns: string; timings: string; spells: string; watch: string; abuse: string; never: string
  recap: string; noVerdict: string; empty: string; footer: string
}

const FR: Labels = {
  lanes: { top: 'Top', jgl: 'Jungle', mid: 'Mid', adc: 'ADC', supp: 'Support' },
  verdicts: { free: 'Free lane', favorable: 'Favorable', skill: 'Skill matchup', hard: 'Difficile', counter: 'Counter' },
  who: { me: 'moi', them: 'lui', both: 'les deux' },
  edge: { me: 'moi', them: 'lui', even: 'égal' },
  earlyPrio: 'Prio early', lvl6: 'Niveau 6', general: 'Phase de lane', skillOrder: 'Ordre des sorts', guides: 'Guides',
  kind: { level: 'niveau', item: 'objet', other: 'autre' },
  cols: ['Champion', 'Lane', 'Adversaire', 'Verdict', 'Récap', 'Prio early', 'Niveau 6', 'Runes', 'Keystone', 'Summoners', 'Build départ', 'Premier retour', 'Build core', 'Build situationnel', 'Trades', 'Patterns', 'Timings clés', 'Spells et cooldowns', 'À surveiller', 'À abuser / punir', 'À ne jamais faire', 'Phase de lane', 'Ordre des sorts', 'Guides', 'Mis à jour'],
  title: (c, l) => `${c} · ${l}`,
  subtitle: (n, d) => `${n} matchup${n > 1 ? 's' : ''} · exporté le ${d}`,
  runes: 'Runes', build: 'Build', start: 'Départ', firstBack: 'Premier retour', core: 'Core', situational: 'Situationnel', summoners: 'Summoners',
  trades: 'Trades', patterns: 'Patterns', timings: 'Timings clés', spells: 'Spells et cooldowns', watch: 'À surveiller',
  abuse: 'À abuser / punir', never: 'À ne jamais faire', recap: 'Récap', noVerdict: 'Sans verdict', empty: 'Rien d’écrit pour ce matchup.',
  footer: 'Ascend · fiches matchup',
}
const EN: Labels = {
  lanes: { top: 'Top', jgl: 'Jungle', mid: 'Mid', adc: 'ADC', supp: 'Support' },
  verdicts: { free: 'Free lane', favorable: 'Favorable', skill: 'Skill matchup', hard: 'Hard', counter: 'Counter' },
  who: { me: 'me', them: 'them', both: 'both' },
  edge: { me: 'me', them: 'them', even: 'even' },
  earlyPrio: 'Early prio', lvl6: 'Level 6', general: 'Laning phase', skillOrder: 'Skill order', guides: 'Guides',
  kind: { level: 'level', item: 'item', other: 'other' },
  cols: ['Champion', 'Lane', 'Opponent', 'Verdict', 'Recap', 'Early prio', 'Level 6', 'Runes', 'Keystone', 'Summoners', 'Starting build', 'First reset', 'Core build', 'Situational build', 'Trades', 'Patterns', 'Key timings', 'Spells and cooldowns', 'Watch for', 'Abuse / punish', 'Never do', 'Laning phase', 'Skill order', 'Guides', 'Updated'],
  title: (c, l) => `${c} · ${l}`,
  subtitle: (n, d) => `${n} matchup${n > 1 ? 's' : ''} · exported on ${d}`,
  runes: 'Runes', build: 'Build', start: 'Start', firstBack: 'First reset', core: 'Core', situational: 'Situational', summoners: 'Summoners',
  trades: 'Trades', patterns: 'Patterns', timings: 'Key timings', spells: 'Spells and cooldowns', watch: 'Watch for',
  abuse: 'Abuse / punish', never: 'Never do', recap: 'Recap', noVerdict: 'No verdict', empty: 'Nothing written for this matchup.',
  footer: 'Ascend · matchup sheets',
}
export const exportLabels = (lang: ExportLang): Labels => (lang === 'en' ? EN : FR)

export interface BoardExport {
  champion: string
  /** Display names (champion key → name); falls back to the key. */
  names?: Record<string, string>
  lane: Lane
  rows: MatchupRow[]
  pages: RunePageRow[]
  /** Rune id → name (runes, styles and shards). */
  perkNames: Record<number, string>
  lang: ExportLang
  /** Epoch ms, printed as the export date. */
  at: number
}

/** The export's matchups: this champion and lane only, by verdict (counter first) then opponent. */
export function exportRows(b: BoardExport): MatchupRow[] {
  const nameOf = (k: string) => b.names?.[k] ?? k
  const order = (v: Verdict | null) => (v ? VERDICTS.indexOf(v) + 1 : 0)
  return b.rows
    .filter((r) => r.champion === b.champion && r.lane === b.lane)
    .sort((x, y) => order(y.verdict) - order(x.verdict) || nameOf(x.opponent).localeCompare(nameOf(y.opponent)))
}

/** « Conqueror · Triumph · Legend: Alacrity · Last Stand / Second Wind · Revitalize / Adaptive… » */
/** A variant (Chief 10/12) reads « Conq vs Darius [variante de Conq] — … » so an export shows which build a matchup changes. */
export function runeLine(page: RunePageRow | undefined, perkNames: Record<number, string>, pages: readonly RunePageRow[] = [], lang: ExportLang = 'fr'): string {
  if (!page) return ''
  const base = page.baseId ? pages.find((p) => p.id === page.baseId) : undefined
  const name = page.baseId ? `${page.name} [${lang === 'en' ? 'variant' : 'variante'}${base ? ` ${lang === 'en' ? 'of' : 'de'} ${base.name}` : ''}]` : page.name
  const n = (id: number) => perkNames[id] ?? String(id)
  const [k, a, b, c, s1, s2, ...sh] = page.perkIds
  if (k == null) return name
  return `${name} — ${[k, a, b, c].map(n).join(' · ')} / ${[s1, s2].map(n).join(' · ')} / ${sh.map(n).join(' · ')}`
}

/** « Q > E > W · Q E W Q Q R … » (priority, then the order level by level). */
export const skillLine = (order: readonly string[]): string => (order.length ? `${skillPriority(order as never).join(' > ')} · ${order.join(' ')}` : '')

const timingsLine = (r: MatchupRow, L: Labels) =>
  r.content.timings.map((t) => `${t.at} (${L.kind[t.kind]}, ${L.who[t.who]})${t.note ? ` : ${t.note}` : ''}`).join(' | ')
const spellsLine = (r: MatchupRow) => r.content.spells.map((s) => `${s.slot}${s.cd ? ` ${s.cd}` : ''}${s.note ? ` : ${s.note}` : ''}`).join(' | ')

/**
 * A CSV cell: quoted, inner quotes doubled, and a leading = + - @ (or tab / CR) neutralised with a quote so a
 * spreadsheet never reads a cell as a formula (CSV injection).
 */
export function csvCell(v: unknown): string {
  let s = String(v ?? '').replace(/\r\n?/g, '\n')
  // Cyber B5-2: a plain negative number stays a number for the spreadsheet; anything else starting like a formula is text.
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

/** UTF-8 with BOM (Excel opens accents right), CRLF, ; separated (French Excel) or , (en). */
export function boardCsv(b: BoardExport): string {
  const L = exportLabels(b.lang)
  const sep = b.lang === 'fr' ? ';' : ','
  const nameOf = (k: string) => b.names?.[k] ?? k
  const pages = new Map(b.pages.map((p) => [p.id, p]))
  const lines = [L.cols.map(csvCell).join(sep)]
  for (const r of exportRows(b)) {
    const page = r.runePageId ? pages.get(r.runePageId) : undefined
    const c = r.content
    lines.push([
      nameOf(r.champion), L.lanes[r.lane], nameOf(r.opponent), r.verdict ? L.verdicts[r.verdict] : '', c.recap,
      c.earlyPrio ? L.edge[c.earlyPrio] : '', [c.lvl6 ? L.edge[c.lvl6] : '', c.lvl6Note].filter(Boolean).join(' — '),
      runeLine(page, b.perkNames, b.pages, b.lang), page ? b.perkNames[page.keystoneId] ?? '' : '', c.summoners,
      c.build.start, c.build.firstBack ?? '', c.build.core, c.build.situational, c.trades, c.patterns, timingsLine(r, L), spellsLine(r),
      c.watch, c.abuse, c.never, c.general, skillLine(c.skillOrder), c.guides.join(' | '), r.updatedAt.slice(0, 10),
    ].map(csvCell).join(sep))
  }
  return '﻿' + lines.join('\r\n') + '\r\n'
}

// ── PDF (HTML printed by the main process) ──────────────────────────────────────────────────────────────────────

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
const para = (s: string) => esc(s).replace(/\n/g, '<br>')

const VERDICT_COLOR: Record<Verdict, string> = { free: '#2f8f5b', favorable: '#5f9e3a', skill: '#b08a2e', hard: '#c0662b', counter: '#b33a3a' }

export function pdfFooter(lang: ExportLang): string {
  const L = exportLabels(lang)
  return `<div style="width:100%;font:8px Segoe UI,Arial,sans-serif;color:#7a6f62;padding:0 12mm;display:flex;justify-content:space-between"><span>${esc(L.footer)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`
}

/** One A4 document: a header (champion, lane, verdict spread), then one card per matchup that never splits a page. */
export function boardHtml(b: BoardExport): string {
  const L = exportLabels(b.lang)
  const nameOf = (k: string) => b.names?.[k] ?? k
  const rows = exportRows(b)
  const pages = new Map(b.pages.map((p) => [p.id, p]))
  const date = new Date(b.at).toLocaleDateString(b.lang === 'en' ? 'en-GB' : 'fr-FR')
  const spread = VERDICTS.map((v) => ({ v, n: rows.filter((r) => r.verdict === v).length })).filter((x) => x.n > 0)
  const block = (title: string, body: string) => (body.trim() ? `<div class="blk"><h4>${esc(title)}</h4><p>${para(body)}</p></div>` : '')
  const cards = rows.map((r) => {
    const c = r.content
    const page = r.runePageId ? pages.get(r.runePageId) : undefined
    const color = r.verdict ? VERDICT_COLOR[r.verdict] : '#8a8178'
    const build = [c.build.start && `<b>${esc(L.start)}</b> ${esc(c.build.start)}`, c.build.firstBack && `<b>${esc(L.firstBack)}</b> ${esc(c.build.firstBack)}`, c.build.core && `<b>${esc(L.core)}</b> ${esc(c.build.core)}`, c.build.situational && `<b>${esc(L.situational)}</b> ${esc(c.build.situational)}`].filter(Boolean).join('<br>')
    const timings = c.timings.map((t) => `<li><span class="pill ${t.who}">${esc(t.at)}</span> ${esc(L.kind[t.kind])} · ${esc(L.who[t.who])}${t.note ? ` — ${esc(t.note)}` : ''}</li>`).join('')
    const spells = c.spells.map((s) => `<li><span class="slot">${esc(s.slot)}</span>${s.cd ? ` <b>${esc(s.cd)}</b>` : ''}${s.note ? ` — ${esc(s.note)}` : ''}</li>`).join('')
    const body = [
      page ? `<div class="blk"><h4>${esc(L.runes)}</h4><p>${esc(runeLine(page, b.perkNames, b.pages, b.lang))}</p></div>` : '',
      c.summoners ? `<div class="blk"><h4>${esc(L.summoners)}</h4><p>${esc(c.summoners)}</p></div>` : '',
      build ? `<div class="blk"><h4>${esc(L.build)}</h4><p>${build}</p></div>` : '',
      block(L.trades, c.trades), block(L.patterns, c.patterns),
      timings ? `<div class="blk"><h4>${esc(L.timings)}</h4><ul>${timings}</ul></div>` : '',
      spells ? `<div class="blk"><h4>${esc(L.spells)}</h4><ul>${spells}</ul></div>` : '',
      block(L.watch, c.watch), block(L.abuse, c.abuse), block(L.never, c.never), block(L.general, c.general), block(L.skillOrder, skillLine(c.skillOrder)), block(L.guides, c.guides.join('\n')),
    ].join('')
    const edges = [c.earlyPrio && `${esc(L.earlyPrio)} : <b>${esc(L.edge[c.earlyPrio])}</b>`, (c.lvl6 || c.lvl6Note) && `${esc(L.lvl6)} : <b>${esc(c.lvl6 ? L.edge[c.lvl6] : '')}</b>${c.lvl6Note ? ` ${esc(c.lvl6Note)}` : ''}`].filter(Boolean).join(' · ')
    return `<section class="card" style="border-left-color:${color}">
  <header><h3>${esc(nameOf(r.opponent))}</h3><span class="verdict" style="background:${color}">${esc(r.verdict ? L.verdicts[r.verdict] : L.noVerdict)}</span><span class="fill">${completeness(r)}/${COMPLETENESS_MAX}</span></header>
  ${c.recap ? `<p class="recap">${esc(c.recap)}</p>` : ''}
  ${edges ? `<p class="edges">${edges}</p>` : ''}
  <div class="grid">${body || `<p class="muted">${esc(L.empty)}</p>`}</div>
</section>`
  }).join('\n')
  return `<!doctype html><html lang="${b.lang}"><head><meta charset="utf-8"><title>${esc(L.title(nameOf(b.champion), L.lanes[b.lane]))}</title>
<style>
@page { size: A4; margin: 12mm 12mm 14mm }
* { box-sizing: border-box }
body { font: 10px/1.4 "Segoe UI", Arial, sans-serif; color: #1d1a17; margin: 0 }
.top { display: flex; align-items: baseline; gap: 10px; border-bottom: 2px solid #1d1a17; padding-bottom: 6px; margin-bottom: 10px }
.top h1 { font-size: 20px; margin: 0; letter-spacing: .02em }
.top .sub { color: #6d655d }
.spread { margin-left: auto; display: flex; gap: 4px }
.spread span { color: #fff; border-radius: 3px; padding: 1px 6px; font-weight: 600 }
.card { border: 1px solid #d9d2c8; border-left: 5px solid; border-radius: 4px; padding: 7px 9px; margin-bottom: 8px; break-inside: avoid }
.card header { display: flex; align-items: center; gap: 8px }
.card h3 { margin: 0; font-size: 13px }
.verdict { color: #fff; border-radius: 3px; padding: 1px 6px; font-weight: 600; font-size: 9px }
.fill { margin-left: auto; color: #8a8178; font-size: 9px }
.recap { margin: 4px 0 6px; font-weight: 600 }
.edges { margin: -3px 0 6px; color: #4a433c }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px }
.blk h4 { margin: 0; font-size: 8.5px; text-transform: uppercase; letter-spacing: .06em; color: #7a6f62 }
.blk p, .blk ul { margin: 1px 0 0; padding: 0; list-style: none }
.pill { border: 1px solid #c9bfb2; border-radius: 8px; padding: 0 5px; font-weight: 600 }
.pill.them { border-color: #b33a3a; color: #b33a3a } .pill.me { border-color: #2f8f5b; color: #2f8f5b }
.slot { display: inline-block; min-width: 14px; text-align: center; background: #1d1a17; color: #fff; border-radius: 2px; font-weight: 700 }
.muted { color: #8a8178 }
</style></head><body>
<div class="top"><h1>${esc(L.title(nameOf(b.champion), L.lanes[b.lane]))}</h1><span class="sub">${esc(L.subtitle(rows.length, date))}</span>
<div class="spread">${spread.map((s) => `<span style="background:${VERDICT_COLOR[s.v]}">${esc(L.verdicts[s.v])} ${s.n}</span>`).join('')}</div></div>
${cards}
</body></html>`
}
