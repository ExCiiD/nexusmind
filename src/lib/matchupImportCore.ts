/**
 * « Fiches matchup » · import (user 10/12: « remplissage de plusieurs fiches à la fois par import d'un fichier ou lien
 * url »). Reads a table — a CSV / TSV file (Ascend's own export, the player's spreadsheet saved as CSV) or a Google Sheet
 * the player shared by link (fetched as CSV by the main process) — and turns its rows into matchup cards for one
 * champion and lane, with a preview before anything is written.
 *
 * Legal line (DECISIONS 10/12): only content the player brings (their file, their sheet). No scraping of guide sites
 * (Mobafire, u.gg… : their terms forbid copying, the guides belong to their authors); a guide can be linked from a card.
 *
 * Pure: no React, no Electron, no network.
 */
import {
  EDGES, LANES, MATCHUP_LIMITS, SPELL_SLOTS, emptyContent, isContentEmpty, laneFromPosition, normalizeContent, normalizeTiming,
  type Edge, type Lane, type MatchupContent, type MatchupRow, type MatchupSpell, type MatchupTiming, type Verdict,
} from './matchupBoardCore'

// ── CSV ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const IMPORT_LIMITS = { bytes: 2_000_000, rows: 400, cols: 60 } as const

/** RFC 4180 CSV (quotes, doubled quotes, newlines in quotes), separator guessed among ; , and tab. BOM dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').slice(0, IMPORT_LIMITS.bytes)
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ''
  const count = (c: string) => firstLine.split(c).length - 1
  const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += ch
    } else if (ch === '"' && cell === '') q = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row.slice(0, IMPORT_LIMITS.cols)); row = []; cell = ''
      if (rows.length > IMPORT_LIMITS.rows + 40) break
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row.slice(0, IMPORT_LIMITS.cols)) }
  // Our own CSV neutralises a leading = + - @ with a quote (CSV injection): undo it on the way back.
  return rows.map((r) => r.map((c) => c.replace(/^'(?=[=+\-@])/, '').trim()))
}

// ── Columns ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type ImportField =
  | 'mine' | 'opponent' | 'lane' | 'verdict' | 'recap' | 'earlyPrio' | 'lvl6' | 'runes' | 'summoners'
  | 'buildStart' | 'buildFirstBack' | 'buildCore' | 'buildSituational' | 'trades' | 'patterns' | 'timings' | 'spells'
  | 'watch' | 'abuse' | 'never' | 'general' | 'skillOrder' | 'guides' | 'ignore'

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Header → field, most specific first (« Build départ » before « Build », « Trading pattern » before « Pattern »). */
const HEADERS: Array<[ImportField, RegExp]> = [
  ['ignore', /^(mis a jour|updated|date|keystone)$/],
  ['skillOrder', /(ordre des sorts|skill order|ordre des competences|skills?|max order|level order)/],
  ['guides', /^(guides?|liens?|links?|sources?|url)$/],
  ['opponent', /^(adversaire|opponent|matchup|match up|vs|versus|enemy|ennemi|contre|champion adverse|enemy champion)$/],
  ['mine', /^(champion|mon champion|my champion|champ)$/],
  ['lane', /^(lane|role|poste|position)$/],
  ['verdict', /^(verdict|difficulte|difficulty|result|resultat|matchup difficulty|rating)$/],
  ['recap', /^(recap|resume|summary|tl ?dr|key|cle|en bref)$/],
  ['earlyPrio', /(early prio|prio early|lane prio|^prio)/],
  ['lvl6', /(lvl ?6|niveau ?6|level ?6|^6$)/],
  ['buildFirstBack', /(premier retour|first reset|first back|1st back|1er retour|reset|retour)/],
  ['buildStart', /(depart|start|starter|starting)/],
  ['buildSituational', /(situationnel|situational)/],
  ['buildCore', /(core|^build$|^items?$|^objets?$)/],
  ['trades', /(trad)/],
  ['patterns', /(pattern|patern)/],
  ['timings', /(timing|power ?spike)/],
  ['spells', /(spell|cooldown|sorts? cles|^cd$)/],
  ['summoners', /(summoner|^sorts?$|^sums?$)/],
  ['runes', /(rune)/],
  ['watch', /(surveiller|watch|careful|attention|danger)/],
  ['abuse', /(abus|punir|punish|exploit)/],
  ['never', /(jamais|never|don ?t|a eviter|avoid)/],
  ['general', /(general|pensee|thought|notes?|laning|phase de lane|comment|tips?|conseils?)/],
]

export function fieldOfHeader(h: string): ImportField | null {
  const f = fold(h)
  if (!f) return null
  for (const [field, re] of HEADERS) if (re.test(f)) return field
  return null
}

const VERDICT_WORDS: Array<[Verdict, RegExp]> = [
  ['free', /^(free|free lane|tres facile|very easy|easy|facile)$/],
  ['favorable', /^(win|winning|favorable|favourable|advantage|avantage|good)$/],
  ['skill', /^(skill|skill matchup|even|equal|egal|equilibre|neutral|neutre|50 50)$/],
  ['hard', /^(hard|difficile|tough|lose|losing|bad)$/],
  ['counter', /^(counter|countered|very hard|tres difficile|hard counter|lost)$/],
]
export function parseVerdict(v: string): Verdict | null {
  const f = fold(v)
  for (const [verdict, re] of VERDICT_WORDS) if (re.test(f)) return verdict
  return null
}

/** « yes / oui / moi » → me, « no / non / lui » → them, « even / égal » → even; the rest of the text is the note. */
export function parseEdge(v: string, champion: string | null, opponent: string | null): { edge: Edge | null; note: string } {
  const f = fold(v)
  if (!f) return { edge: null, note: '' }
  const first = f.split(' ')[0]
  const has = (name: string | null) => !!name && f.includes(fold(name))
  let edge: Edge | null = null
  if (/^(yes|oui|y|me|moi|mine|ok)$/.test(first)) edge = 'me'
  else if (/^(no|non|n|them|lui|him|her|elle)$/.test(first)) edge = 'them'
  else if (/^(even|egal|equal|both|les)$/.test(first) || f.includes('even') || f.includes('egal')) edge = 'even'
  else if (/(advantage|avantage|ahead)/.test(f)) edge = has(champion) && !has(opponent) ? 'me' : has(opponent) && !has(champion) ? 'them' : null
  const note = v.replace(/^\s*(yes|oui|no|non|even|égal|egal|moi|lui|me|them)(?![\p{L}\d])[\s,.:—–-]*/iu, '').trim()
  return { edge, note: note.slice(0, MATCHUP_LIMITS.lvl6Note) }
}

/** Champion name or key → Data Dragon key: exact (key or name, accents/case/punctuation ignored), else a unique prefix / suffix (« Mundo », « Nunu »). */
export function resolveChampion(raw: string, champions: ReadonlyArray<{ key: string; name: string }>): string | null {
  const f = fold(raw).replace(/ /g, '')
  if (f.length < 2) return null
  const flat = (s: string) => fold(s).replace(/ /g, '')
  const exact = champions.find((c) => flat(c.key) === f || flat(c.name) === f)
  if (exact) return exact.key
  if (f.length < 4) return null
  const near = champions.filter((c) => flat(c.name).startsWith(f) || flat(c.name).endsWith(f) || flat(c.key).startsWith(f))
  if (near.length === 1) return near[0].key
  // One typo (« Gwenn », « Dariuss »): a unique champion one letter away.
  const typo = champions.filter((c) => oneEditAway(f, flat(c.name)) || oneEditAway(f, flat(c.key)))
  return near.length === 0 && typo.length === 1 ? typo[0].key : null
}

/** True when a and b differ by one insertion, deletion or substitution. */
export function oneEditAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (a.length < b.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) === 1
}

// ── Rows → cards ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ImportedCard {
  /** Data Dragon key, null when the name was not recognised (the preview lets the player see it, nothing is written). */
  opponent: string | null
  rawName: string
  /** The row's own champion / lane when the table has them (Ascend's export), else null. */
  champion: string | null
  lane: Lane | null
  verdict: Verdict | null
  content: MatchupContent
}

export interface ImportTable {
  columns: Array<{ header: string; field: ImportField | null }>
  cards: ImportedCard[]
  /** Rows dropped: repeated header rows, blank rows. */
  skipped: number
}

const parseTimings = (v: string): MatchupTiming[] => v.split(/\s*[|\n]\s*/).filter(Boolean).slice(0, MATCHUP_LIMITS.timings).map((part) => {
  // Ascend's export: « lvl 6 (niveau, lui) : note » / « 6 (level, them) : note ».
  const m = /^(.+?)\s*\(([^,()]+),\s*([^()]+)\)\s*(?::\s*(.*))?$/.exec(part)
  const whoOf = (w: string) => (/^(lui|them|him)/i.test(w) ? 'them' : /^(les deux|both)/i.test(w) ? 'both' : 'me')
  const kindOf = (k: string) => (/^(objet|item)/i.test(k) ? 'item' : /^(autre|other)/i.test(k) ? 'other' : 'level')
  if (m) return normalizeTiming({ at: m[1], kind: kindOf(m[2].trim()), who: whoOf(m[3].trim()), note: m[4] ?? '' })
  const lvl = /^(?:lvl|niv(?:eau)?|level)?\.?\s*(\d{1,2})\b\s*[:\-–]?\s*(.*)$/i.exec(part)
  return lvl ? normalizeTiming({ at: `lvl ${lvl[1]}`, kind: 'level', who: 'me', note: lvl[2] }) : normalizeTiming({ at: part.slice(0, MATCHUP_LIMITS.timingAt), kind: 'other', note: part })
})

const parseSpells = (v: string): MatchupSpell[] => v.split(/\s*[|\n]\s*/).filter(Boolean).slice(0, MATCHUP_LIMITS.spells).map((part) => {
  const m = /^([PQWERS])\b\s*([^:]*?)\s*(?::\s*(.*))?$/i.exec(part)
  const slot = (m ? m[1].toUpperCase() : 'Q') as MatchupSpell['slot']
  return { slot: (SPELL_SLOTS as readonly string[]).includes(slot) ? slot : 'Q', cd: (m ? m[2] : '').slice(0, MATCHUP_LIMITS.spellCd), note: (m ? m[3] ?? '' : part).slice(0, MATCHUP_LIMITS.spellNote) }
})

/**
 * A parsed table → cards. The header row is the first row with at least two known headers (title rows above it are
 * skipped); copies of it further down (a sheet repeating its header every few rows) are skipped too. A column with no
 * known header whose cells are verdict words (WIN / SKILL / LOSE…) is read as the verdict. `champion` / `lane`: the
 * board the import goes to, used to read « Jax advantage » in a level-6 cell.
 */
export function readImportTable(rows: string[][], champions: ReadonlyArray<{ key: string; name: string }>, champion: string | null, overrides: Partial<Record<number, ImportField | null>> = {}): ImportTable | null {
  const headerAt = rows.slice(0, 30).findIndex((r) => r.filter((c) => fieldOfHeader(c)).length >= 2)
  if (headerAt < 0) return null
  const header = rows[headerAt]
  let fields = header.map((h, i) => (i in overrides ? overrides[i] ?? null : fieldOfHeader(h)))
  // « champion » alone is the opponent (a sheet listing matchups); with an opponent column it is the player's own.
  if (!fields.includes('opponent')) fields = fields.map((f) => (f === 'mine' ? 'opponent' : f))
  const body = rows.slice(headerAt + 1).filter((r) => r.some((c) => c.trim()))
  const same = (r: string[]) => r.length >= 2 && r.slice(0, header.length).every((c, i) => fold(c) === fold(header[i] ?? ''))
  // Unlabelled columns holding verdict words.
  fields = fields.map((f, i) => {
    if (f || i in overrides) return f
    const vals = body.map((r) => r[i] ?? '').filter((v) => v.trim())
    return vals.length > 0 && vals.filter((v) => parseVerdict(v)).length / vals.length >= 0.6 ? 'verdict' : null
  })
  const cols = header.map((h, i) => ({ header: h, field: fields[i] }))
  const oppCol = fields.indexOf('opponent')
  if (oppCol < 0) return { columns: cols, cards: [], skipped: body.length }
  const cards: ImportedCard[] = []
  let skipped = 0
  for (const r of body.slice(0, IMPORT_LIMITS.rows)) {
    if (same(r)) { skipped++; continue }
    const get = (f: ImportField) => fields.map((x, i) => (x === f ? (r[i] ?? '').trim() : '')).filter(Boolean).join('\n')
    // A matchup cell may hold the name and the verdict (« Aatrox SKILL »).
    const nameCell = r[oppCol] ?? ''
    if (!nameCell.trim()) { skipped++; continue }
    let rawName = nameCell.split(/\n/)[0].trim()
    let verdict = parseVerdict(get('verdict'))
    if (!verdict) {
      const words = rawName.split(/\s+/)
      const tail = parseVerdict(words[words.length - 1] ?? '')
      if (tail && words.length > 1) { verdict = tail; rawName = words.slice(0, -1).join(' ') }
    }
    const opponent = resolveChampion(rawName, champions)
    const own = get('mine') ? resolveChampion(get('mine'), champions) : null
    const laneCell = get('lane')
    const lane = (LANES as readonly string[]).includes(fold(laneCell)) ? (fold(laneCell) as Lane) : laneFromPosition(laneCell) ?? (fold(laneCell) === 'jungle' ? 'jgl' : fold(laneCell) === 'support' ? 'supp' : null)
    const prio = parseEdge(get('earlyPrio'), champion, opponent)
    const six = parseEdge(get('lvl6'), champion, opponent)
    const runesText = get('runes')
    const general = [get('general'), runesText ? `Runes : ${runesText}` : '', prio.edge == null && prio.note ? `Prio early : ${prio.note}` : ''].filter(Boolean).join('\n')
    const c = normalizeContent({
      ...emptyContent(),
      recap: get('recap'),
      earlyPrio: prio.edge, lvl6: six.edge, lvl6Note: six.note,
      summoners: get('summoners'),
      build: { start: get('buildStart'), firstBack: get('buildFirstBack'), core: get('buildCore'), situational: get('buildSituational') },
      trades: get('trades'), patterns: get('patterns'),
      timings: parseTimings(get('timings')), spells: parseSpells(get('spells')),
      watch: get('watch'), abuse: get('abuse'), never: get('never'), general,
      // « Q > E > W · Q E W Q … » (our export) or « Q E W Q Q R … »: the level-by-level part.
      skillOrder: get('skillOrder').split('·').pop() ?? '',
      guides: get('guides').split(/[\s|]+/).filter(Boolean),
    })
    cards.push({ opponent, rawName: rawName.slice(0, 40), champion: own, lane, verdict, content: c })
  }
  return { columns: cols, cards, skipped }
}

// ── Merging into the board ───────────────────────────────────────────────────────────────────────────────────────

/** fill: only opponents without a card (or with an empty one); merge: also fill the empty fields of existing cards; replace: overwrite. */
export type ImportMode = 'fill' | 'merge' | 'replace'

export interface ImportPlanItem {
  opponent: string
  action: 'create' | 'update' | 'skip'
  verdict: Verdict | null
  runePageId: string | null
  content: MatchupContent
}

function mergeContent(old: MatchupContent, add: MatchupContent): MatchupContent {
  const pickS = (a: string, b: string) => (a.trim() ? a : b)
  const pickE = <T>(a: T | null, b: T | null) => (a ?? b)
  return normalizeContent({
    recap: pickS(old.recap, add.recap), earlyPrio: pickE(old.earlyPrio, add.earlyPrio), lvl6: pickE(old.lvl6, add.lvl6), lvl6Note: pickS(old.lvl6Note, add.lvl6Note),
    summoners: pickS(old.summoners, add.summoners),
    build: { start: pickS(old.build.start, add.build.start), firstBack: pickS(old.build.firstBack, add.build.firstBack), core: pickS(old.build.core, add.build.core), situational: pickS(old.build.situational, add.build.situational) },
    trades: pickS(old.trades, add.trades), patterns: pickS(old.patterns, add.patterns),
    timings: old.timings.length ? old.timings : add.timings, spells: old.spells.length ? old.spells : add.spells,
    watch: pickS(old.watch, add.watch), abuse: pickS(old.abuse, add.abuse), never: pickS(old.never, add.never), general: pickS(old.general, add.general),
    buildItems: old.buildItems.start.length + old.buildItems.firstBack.length + old.buildItems.core.length ? old.buildItems : add.buildItems,
    skillOrder: old.skillOrder.length ? old.skillOrder : add.skillOrder, guides: old.guides.length ? old.guides : add.guides,
  })
}

/**
 * What the import does on the board `champion` / `lane`: one item per recognised opponent (the last row wins when a
 * table lists one twice; rows of another champion or lane in Ascend's own export are left out). Unrecognised names are
 * never written.
 */
export function planImport(cards: readonly ImportedCard[], existing: readonly MatchupRow[], champion: string, lane: Lane, mode: ImportMode): ImportPlanItem[] {
  const byOpp = new Map<string, ImportedCard>()
  for (const c of cards) {
    if (!c.opponent || c.opponent === champion) continue
    if (c.champion && c.champion !== champion) continue
    if (c.lane && c.lane !== lane) continue
    byOpp.set(c.opponent, c)
  }
  const out: ImportPlanItem[] = []
  for (const [opponent, c] of byOpp) {
    const old = existing.find((r) => r.champion === champion && r.lane === lane && r.opponent === opponent)
    const oldEmpty = !old || (isContentEmpty(old.content) && !old.verdict && !old.runePageId)
    if (isContentEmpty(c.content) && !c.verdict) { out.push({ opponent, action: 'skip', verdict: old?.verdict ?? null, runePageId: old?.runePageId ?? null, content: old?.content ?? c.content }); continue }
    if (!old) { out.push({ opponent, action: 'create', verdict: c.verdict, runePageId: null, content: c.content }); continue }
    if (mode === 'fill' && !oldEmpty) { out.push({ opponent, action: 'skip', verdict: old.verdict, runePageId: old.runePageId, content: old.content }); continue }
    const content = mode === 'replace' || oldEmpty ? c.content : mergeContent(old.content, c.content)
    const verdict = mode === 'replace' ? c.verdict ?? old.verdict : old.verdict ?? c.verdict
    out.push({ opponent, action: 'update', verdict, runePageId: old.runePageId, content })
  }
  return out.sort((a, b) => a.opponent.localeCompare(b.opponent))
}

/** Google Sheets « share » link → its CSV export URL (one tab: gid), or null when it is not a Google Sheets link. */
export function googleSheetCsvUrl(url: string): string | null {
  let u: URL
  try { u = new URL(url.trim()) } catch { return null }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null
  const m = /^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})(?:\/|$)/.exec(u.pathname)
  if (!m) return null
  const gidRaw = u.searchParams.get('gid') ?? /(?:^|[#&])gid=(\d{1,12})/.exec(u.hash)?.[1] ?? '0'
  const gid = /^\d{1,12}$/.test(gidRaw) ? gidRaw : '0'
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`
}

export { EDGES }
