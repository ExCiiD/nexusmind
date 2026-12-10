/**
 * Import de brackets sans payer (DECISIONS 06/12/2026, docs/notes/IMPORT_BRACKET_05-12.md): the bracket engine. Pure.
 * It rebuilds a bracket from what a page shows, with no API:
 *  - positioned text (the browser extension's generic mode: each text node with its box): columns become rounds,
 *    entries stacked close together in a column become a match, a number on a team's row is its score;
 *  - pasted text (the staff copies the page): round titles split rounds, consecutive teams make a match, a number
 *    after a team (or on the next line) is its score; « A 2-1 B » and « A vs B » lines are a match each.
 * Section titles (winner / loser bracket, grand final) give a double elimination. Names are matched loosely against
 * the teams already known, and the variants of one team across rounds become one name. Nothing here is written:
 * the staff checks and corrects the result on the confirmation screen first.
 */
import type { BestOf, BoByPhase, BoPhase, Stage } from './bracketCore'
import { looksPersonal } from './bracketDeepLinkCore'
import { isPoolText, isPoolTokens, parsePoolText, parsePoolTokens } from './bracketPoolCore'
import type { ImportedBracket, ImportedMatch, ImportedTeam } from './bracketImportCore'
import type { TournamentFormat } from './tournaments'

export interface TextToken { text: string; x: number; y: number; w: number; h: number }
export type SectionKind = 'single' | 'upper' | 'lower' | 'grand_final'
export interface ParsedEntry { name: string; score: number | null }
export interface ParsedMatch { a: ParsedEntry | null; b: ParsedEntry | null }
export interface ParsedRound { title: string | null; matches: ParsedMatch[] }
export interface ParsedSection { kind: SectionKind; title: string | null; rounds: ParsedRound[] }
/** A team's line of a pool's standings (what the page shows; wins / losses / points when given). */
export interface ParsedStanding { name: string; rank: number | null; wins: number | null; losses: number | null; points: number | null }
/** A pool (group): its standings and its round-robin rounds (Round n, Week n…). */
export interface ParsedPool { name: string; standings: ParsedStanding[]; rounds: ParsedRound[] }
export interface ParsedBracket { sections: ParsedSection[]; /** The pool / group stages (« les phases de poules »). */ pools?: ParsedPool[] }

/** Limits of what is read (a page is at most a few hundred texts; more is noise or abuse). */
export const MAX_TOKENS = 3000
export const MAX_NAME = 80

// ── Words ────────────────────────────────────────────────────────────────────────────────────────────────────────

// Control and invisible characters out of what a page or a paste gives.
// eslint-disable-next-line no-control-regex
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()

const SECTION: Array<[SectionKind, RegExp]> = [
  ['grand_final', /^(the\s+)?grande?s?[\s-]*finale?s?\b/i],
  ['lower', /^(lower|loser'?s?|lb\b|tableau des perdants|perdants|rep[eê]chage|bracket (des )?perdants)/i],
  ['upper', /^(upper|winner'?s?|wb\b|tableau (principal|des vainqueurs)|vainqueurs|gagnants|bracket (des )?(vainqueurs|gagnants))/i],
]
const ROUND = /^(round|tour|ronde|manche|r)\s*\d{1,2}\b|^(quarter|quart|semi|demi|huiti[eè]me|seizi[eè]me|petite finale|third|3rd|match pour la 3)|^(1\/\d{1,2}|\d{1,2}(e|th|ème)?\s*(de\s*)?finale)|^finale?s?$|^(ro|top)\s*\d{1,3}$/i

/** A section title (winner bracket, loser bracket, grand final), or null. */
export function sectionOf(text: string): SectionKind | null {
  const t = clean(text)
  if (t.length > 40) return null
  for (const [k, re] of SECTION) if (re.test(t)) return k
  return null
}
const BRACKET_PREFIX = /^(wb|lb|ub|gf|winners?'?|losers?'?|upper|lower)\s*(bracket)?\s*[-–:·]?\s*/i
export const isRoundTitle = (text: string) => { const t = clean(text); return t.length <= 32 && (ROUND.test(t) || ROUND.test(t.replace(BRACKET_PREFIX, ''))) }
/** The bracket a column title names (« WB Round 1 » → upper), else null. */
export function titleKind(text: string): SectionKind | null {
  const t = clean(text)
  if (sectionOf(t) === 'grand_final') return 'grand_final'
  if (!BRACKET_PREFIX.test(t) || !ROUND.test(t.replace(BRACKET_PREFIX, ''))) return null
  if (/^gf\b/i.test(t)) return 'grand_final'
  return /^(lb|losers?'?|lower)/i.test(t) ? 'lower' : 'upper'
}

/** A score cell: a number 0–99, or W / L / FF (forfeit). null: not a score. */
export function scoreOf(text: string): { score: number | null; forfeit?: boolean } | null {
  const t = clean(text).toUpperCase()
  if (/^\d{1,2}$/.test(t)) return { score: Number(t) }
  // W / L, and V / D (Victoire / Défaite: Toornament in French shows a result without a score).
  if (t === 'W' || t === 'V') return { score: 1 }
  if (t === 'L' || t === 'D') return { score: 0 }
  if (t === 'FF' || t === 'F' || t === 'FORFEIT' || t === 'FORFAIT') return { score: 0, forfeit: true }
  if (t === '-' || t === '–' || t === '—') return { score: null }
  return null
}

// ── Positioned text ──────────────────────────────────────────────────────────────────────────────────────────────

interface Seg { text: string; x0: number; x1: number; yc: number; h: number; /** A result merged at the end of the name, and its right edge. */ tail?: { score: number; x1: number; raw: string } }
interface Entry extends Seg { score: number | null }

/** Not a team: a date, a time, a « vs », a link. */
const NOISE = /^(\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?([ ,-]+\d{1,2}[:h]\d{2})?|\d{1,2}[:h]\d{2}( ?[ap]m)?|vs\.?|v|https?:\/\/\S+)$/i

const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

/** Rows of tokens (same height band), each split into segments at wide gaps. */
function segmentsOf(tokens: readonly TextToken[]): Seg[][] {
  const ts = tokens
    .map((t) => ({ ...t, text: clean(t.text) }))
    // Cyber DL3: an e-mail or a phone number on the page is never read.
    .filter((t) => t.text && !looksPersonal(t.text) && Number.isFinite(t.x + t.y + t.w + t.h) && t.w >= 0 && t.h > 0)
    .slice(0, MAX_TOKENS)
    // The same text drawn twice at the same place (a header repeated by each match group): once.
    .filter((t, i, all) => all.findIndex((u) => u.text === t.text && Math.abs(u.x - t.x) <= 2 && Math.abs(u.y - t.y) <= 2) === i)
    .sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2))
  const rows: Array<{ yc: number; h: number; items: typeof ts }> = []
  for (const t of ts) {
    const yc = t.y + t.h / 2
    const row = rows.find((r) => Math.abs(r.yc - yc) <= Math.min(r.h, t.h) * 0.5)
    if (row) row.items.push(t)
    else rows.push({ yc, h: t.h, items: [t] })
  }
  return rows.map((r) => {
    const items = [...r.items].sort((a, b) => a.x - b.x)
    const segs: Seg[] = []
    for (const t of items) {
      const last = segs[segs.length - 1]
      // Words of one name are a few pixels apart; a score sits at the far edge of its box. A number one space after
      // a word stays in the name (« Expedition 60 »).
      const gap = t.x - (last?.x1 ?? -Infinity)
      // A result-like word right before a word starts a name (« D Team », « 4 Boys 1 Mommy »).
      const lastIsName = last && (!scoreOf(last.text) || (!scoreOf(t.text) && gap <= Math.max(6, t.h * 0.9)))
      if (last && lastIsName && (scoreOf(t.text) ? gap <= t.h * 0.6 : gap <= Math.max(6, t.h * 0.9))) {
        last.text = `${last.text} ${t.text}`
        last.x1 = Math.max(last.x1, t.x + t.w)
        const n = scoreOf(t.text)
        last.tail = n && n.score !== null ? { score: n.score, x1: t.x + t.w, raw: t.text } : undefined
      } else segs.push({ text: t.text, x0: t.x, x1: t.x + t.w, yc: t.y + t.h / 2, h: t.h })
    }
    return segs
  })
}

/**
 * The bracket shown by positioned text: section titles split the page vertically, round titles name the columns,
 * each column of a section is a round, two entries stacked close together are a match.
 */
export function parseTokens(tokens: readonly TextToken[]): ParsedBracket {
  // A pool page (standings, round-robin weeks, « phase / group / round » labels): bracketPoolCore.
  const safe = tokens.filter((t) => t && typeof t.text === 'string' && !looksPersonal(t.text)).slice(0, MAX_TOKENS)
  if (isPoolTokens(safe)) { const pr = parsePoolTokens(safe); return { sections: mergeSections(pr.sections), ...(pr.pools.length ? { pools: pr.pools } : {}) } }
  const rows = segmentsOf(tokens)
  const entries: Entry[] = []
  const sections: Array<{ kind: SectionKind; title: string; y: number }> = []
  const titles: Seg[] = []
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const s = row[i]
      const sec = sectionOf(s.text)
      // A « Grand final » or « WB Round 1 » title names a column (its section is set below); « Winner bracket » alone
      // splits the page.
      if ((sec === 'grand_final' || titleKind(s.text)) && !scoreOf(row[i + 1]?.text ?? '')) { titles.push(s); continue }
      if (sec && !scoreOf(row[i + 1]?.text ?? '')) { sections.push({ kind: sec, title: s.text, y: s.yc }); continue }
      if (isRoundTitle(s.text) && !scoreOf(row[i + 1]?.text ?? '')) { titles.push(s); continue }
      const sc = scoreOf(s.text)
      if (sc) {
        // The score of the nearest name to its left on that row.
        const owner = [...entries].reverse().find((e) => Math.abs(e.yc - s.yc) <= Math.min(e.h, s.h) * 0.6 && e.x1 <= s.x0 + 1)
        if (owner && owner.score === null && !row.slice(0, i).some((o) => o.x0 > owner.x1 && !scoreOf(o.text))) owner.score = sc.score
        continue
      }
      if (s.text.length >= 2 && /[\p{L}\p{N}]/u.test(s.text) && !NOISE.test(s.text)) entries.push({ ...s, text: s.text.slice(0, MAX_NAME), score: null })
    }
  }
  if (!entries.length) return { sections: [] }
  // A number at the end of a long name, right-aligned with the scores of the other rows, is a score.
  const scoreEdges = rows.flat().filter((x) => scoreOf(x.text)?.score != null).map((x) => x.x1)
  for (const e of entries) {
    if (e.tail && e.score === null && scoreEdges.some((x1) => Math.abs(x1 - e.tail!.x1) <= 3)) {
      e.text = e.text.slice(0, e.text.length - e.tail.raw.length).trim()
      e.score = e.tail.score
    }
  }
  // Above the first round title: the page's own header and pickers, not the bracket.
  if (titles.length) {
    const top = Math.min(...titles.map((t) => t.yc))
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i].yc < top) entries.splice(i, 1)
  }
  if (!entries.length) return { sections: [] }
  const h0 = median(entries.map((e) => e.h)) || 12
  // A minimap or a footnote: text much smaller than the bracket's.
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].h < h0 * 0.6) entries.splice(i, 1)
  if (!entries.length) return { sections: [] }
  const h = median(entries.map((e) => e.h)) || 12
  sections.sort((a, b) => a.y - b.y)
  const sectionOfEntry = (e: Entry) => {
    const above = sections.filter((s) => s.y < e.yc - h * 0.3)
    return above.length ? above[above.length - 1] : null
  }
  // Entries above the first section title belong to the upper bracket when a lower one exists.
  const defaultKind: SectionKind = sections.some((s) => s.kind === 'lower') ? 'upper' : 'single'
  const groups = new Map<string, { kind: SectionKind; title: string | null; entries: Entry[] }>()
  for (const e of entries) {
    const s = sectionOfEntry(e)
    const key = s ? `${s.kind}@${s.y}` : 'default'
    if (!groups.has(key)) groups.set(key, { kind: s?.kind ?? defaultKind, title: s?.title ?? null, entries: [] })
    groups.get(key)!.entries.push(e)
  }
  const out: ParsedSection[] = []
  for (const g of groups.values()) {
    // Columns: entries whose left edges are close.
    const colTol = Math.max(24, h * 2.5)
    const cols: Entry[][] = []
    for (const e of [...g.entries].sort((a, b) => a.x0 - b.x0)) {
      const col = cols.find((c) => Math.abs(c[0].x0 - e.x0) <= colTol)
      if (col) col.push(e)
      else cols.push([e])
    }
    cols.sort((a, b) => a[0].x0 - b[0].x0)
    // The gap inside a match: the smallest vertical step between two entries of a column.
    const gaps = cols.flatMap((c) => { const s = [...c].sort((a, b) => a.yc - b.yc); return s.slice(1).map((e, i) => e.yc - s[i].yc) }).filter((d) => d > h * 0.5)
    const inner = gaps.length ? Math.min(...gaps) : h * 2
    const rounds: ParsedRound[] = []
    const gf: ParsedRound[] = []
    const lowerCols: ParsedRound[] = []
    const upperCols: ParsedRound[] = []
    const secY = g.title ? sections.find((x) => x.title === g.title)!.y : -Infinity
    // A column may hold several titled blocks (Toornament draws the loser bracket under the winner bracket, at the same
    // horizontal positions): each entry belongs to the nearest aligned title above it.
    const blocks: Array<{ title: string | null; entries: Entry[] }> = []
    for (const col of cols) {
      const x0 = col[0].x0
      const aligned = titles.filter((t) => Math.abs(t.x0 - x0) <= colTol * 1.5 && t.yc > secY).sort((a, b) => a.yc - b.yc)
      const byTitle = new Map<Seg | null, Entry[]>()
      for (const e of col) {
        const above = aligned.filter((t) => t.yc < e.yc)
        const t = above.length ? above[above.length - 1] : null
        if (!byTitle.has(t)) byTitle.set(t, [])
        byTitle.get(t)!.push(e)
      }
      for (const [t, list] of byTitle) blocks.push({ title: t?.text ?? null, entries: list })
    }
    for (const block of blocks) {
      const s = [...block.entries].sort((a, b) => a.yc - b.yc)
      const matches: ParsedMatch[] = []
      for (let i = 0; i < s.length; i++) {
        const a = s[i], b = s[i + 1]
        if (b && b.yc - a.yc <= inner * 1.35) { matches.push({ a: { name: a.text, score: a.score }, b: { name: b.text, score: b.score } }); i++ }
        else matches.push({ a: { name: a.text, score: a.score }, b: null })
      }
      const title = block.title
      // A text alone with no score is not a match (a menu, a footer, an empty slot).
      const kept = matches.filter((m) => m.b || m.a?.score != null)
      if (!kept.length) continue
      const round = { title, matches: kept }
      // A column titled « Grand final » is the grand final; « LB Round 2 » belongs to the loser bracket.
      const tk = title ? titleKind(title) : null
      if (tk === 'grand_final' && g.kind !== 'grand_final') gf.push(round)
      else if (tk === 'lower' && g.kind !== 'lower') lowerCols.push(round)
      else if (tk === 'upper' && g.kind === 'single') upperCols.push(round)
      else rounds.push(round)
    }
    if (rounds.length) out.push({ kind: g.kind === 'single' && lowerCols.length ? 'upper' : g.kind, title: g.title, rounds })
    if (upperCols.length) out.push({ kind: 'upper', title: null, rounds: upperCols })
    if (lowerCols.length) out.push({ kind: 'lower', title: null, rounds: lowerCols })
    if (gf.length) out.push({ kind: 'grand_final', title: gf[0].title, rounds: gf })
  }
  // Beside a winner / loser bracket, texts with no score at all outside it are the page's footer, not a bracket.
  const double = out.some((x) => x.kind === 'upper' || x.kind === 'lower')
  const scored = (x: ParsedSection) => x.rounds.some((rd) => rd.matches.some((m) => m.a?.score != null || m.b?.score != null))
  return { sections: mergeSections(out.filter((x) => !(double && x.kind === 'single' && !scored(x)))) }
}

/** One section per kind, in the order upper / single, lower, grand final. */
function mergeSections(list: ParsedSection[]): ParsedSection[] {
  const order: SectionKind[] = ['single', 'upper', 'lower', 'grand_final']
  const out: ParsedSection[] = []
  for (const k of order) {
    const of = list.filter((s) => s.kind === k)
    if (of.length) out.push({ kind: k, title: of[0].title, rounds: of.flatMap((s) => s.rounds) })
  }
  return out
}

// ── Pasted text ──────────────────────────────────────────────────────────────────────────────────────────────────

const VERSUS = /^(.+?)\s+(?:vs\.?|v\.?|contre|against|-)\s+(.+)$/i
const SCORED = /^(.+?)\s+(\d{1,2})\s*[-–:]\s*(\d{1,2})\s+(.+)$/

/**
 * A team line: « Name », « Name<tab>2 », « Name  2 », « 2 Name » (the score first), or « Name 2 » when the number
 * alone is not part of a known team's name.
 */
function entryOfLine(line: string, known: readonly string[] | null): ParsedEntry {
  const tab = /^(.+?)(?:\t+|\s{2,})(\d{1,2}|W|L|FF)$/i.exec(line)
  if (tab) return { name: clean(tab[1]), score: scoreOf(tab[2])?.score ?? null }
  const first = /^(\d{1,2})(?:\t+|\s{2,})(.+)$/.exec(line)
  if (first) return { name: clean(first[2]), score: Number(first[1]) }
  const tail = known === null ? null : /^(.+?)\s(\d)$/.exec(line)
  if (tail && !known!.some((k) => similarity(k, line) >= 0.9)) return { name: clean(tail[1]), score: Number(tail[2]) }
  return { name: clean(line), score: null }
}

/**
 * The matches of a run of round titles listed before their matches (a page copied whole: Toornament gives « WB Round 1,
 * WB Round 2, GF Round 1 » then every match), shared out as a bracket's rounds go: the winner bracket halves each round
 * (m, m/2 …), the loser bracket halves every two rounds (c, c, c/2, c/2 …, c = m/2), a grand final is one match. null
 * when no bracket shape fits the count (the staff then shares them out on the confirmation screen).
 */
export function shareOut(kinds: readonly SectionKind[], n: number): number[] | null {
  const counts = (m: number) => {
    let up = 0, low = 0
    return kinds.map((k) => {
      if (k === 'grand_final') return 1
      if (k === 'lower') { const c = Math.max(1, Math.floor((m / 2) / 2 ** Math.floor(low / 2))); low++; return c }
      const c = Math.max(1, Math.floor(m / 2 ** up)); up++; return c
    })
  }
  for (let m = 1; m <= 128; m *= 2) {
    const c = counts(m)
    if (c.reduce((x, y) => x + y, 0) === n) return c
  }
  return null
}

export function parseText(text: string, known: readonly string[] = []): ParsedBracket {
  let lines = text.split(/\r?\n/).map((l) => l.replace(/\u00a0/g, ' ').replace(/[ ]+$/, '')).slice(0, MAX_TOKENS)
  // A pool page (standings, weeks, a group's view, the « Matchs » list): bracketPoolCore.
  if (isPoolText(lines)) {
    const pr = parsePoolText(lines.filter((l) => !looksPersonal(l)))
    return { sections: mergeSections(pr.sections), ...(pr.pools.length ? { pools: pr.pools } : {}) }
  }
  // A page copied whole: its header before the first round title, its footer from « © » on.
  const firstTitle = lines.findIndex((l) => isRoundTitle(l) || !!sectionOf(l))
  if (firstTitle > 0) lines = lines.slice(firstTitle)
  const foot = lines.findIndex((l) => /^\s*(©|\(c\)\s*\d{4}|copyright\b)/i.test(l))
  if (foot >= 0) lines = lines.slice(0, foot)
  // Scores on their own lines: then a number at the end of a name is part of it (« Ligue 2 »).
  const scoreLines = lines.filter((l) => scoreOf(l) && scoreOf(l)!.score !== null).length
  const tailScores = scoreLines === 0
  const sections: ParsedSection[] = []
  let current: SectionKind = 'single'
  let block: Array<{ kind: SectionKind; title: string }> = []
  let matches: ParsedMatch[] = []
  let pending: ParsedEntry | null = null
  const sectionFor = (k: SectionKind) => {
    let x = sections.find((y) => y.kind === k)
    if (!x) { x = { kind: k, title: null, rounds: [] }; sections.push(x) }
    return x
  }
  const flushEntry = () => { if (pending) { matches.push({ a: pending, b: null }); pending = null } }
  const finishBlock = () => {
    flushEntry()
    if (!matches.length) return
    if (block.length <= 1) {
      const k = block[0]?.kind ?? current
      sectionFor(k).rounds.push({ title: block[0]?.title ?? null, matches })
    } else {
      const counts = shareOut(block.map((x) => x.kind), matches.length)
      if (!counts) sectionFor(block[0].kind).rounds.push({ title: block[0].title, matches })
      else {
        let at = 0
        block.forEach((x, i) => { sectionFor(x.kind).rounds.push({ title: x.title, matches: matches.slice(at, at + counts[i]) }); at += counts[i] })
      }
    }
    matches = []
    block = []
  }
  const title = (kind: SectionKind, line: string) => {
    if (matches.length || pending) finishBlock()
    block.push({ kind, title: line })
  }
  for (const raw of lines) {
    const line = clean(raw)
    if (!line) continue
    const tk = titleKind(line)
    if (tk) { title(tk, line); continue }
    const sec = sectionOf(line)
    if (sec) {
      if (matches.length || pending) finishBlock()
      current = sec
      if (sec === 'grand_final') block.push({ kind: 'grand_final', title: line })
      continue
    }
    if (isRoundTitle(line)) { title(current === 'grand_final' ? 'single' : current, line); continue }
    const sc = scoreOf(line)
    if (sc) {
      // A score on its own line: the last team read.
      const last = pending ?? matches[matches.length - 1]?.b ?? null
      if (last && last.score === null) last.score = sc.score
      continue
    }
    const sm = SCORED.exec(line)
    if (sm && !known.some((k) => similarity(k, line) >= 0.9)) { flushEntry(); matches.push({ a: { name: clean(sm[1]), score: Number(sm[2]) }, b: { name: clean(sm[4]), score: Number(sm[3]) } }); continue }
    const v = VERSUS.exec(line)
    if (v && /\s(vs\.?|v\.?|contre|against)\s/i.test(line)) { flushEntry(); matches.push({ a: { name: clean(v[1]), score: null }, b: { name: clean(v[2]), score: null } }); continue }
    if (line.length < 2 || line.length > MAX_NAME || !/[\p{L}\p{N}]/u.test(line) || NOISE.test(line) || looksPersonal(line)) continue
    const e = entryOfLine(raw.trim(), tailScores ? known : null)
    if (!pending) pending = e
    else { matches.push({ a: pending, b: e }); pending = null }
  }
  finishBlock()
  return { sections: mergeSections(sections.map((x) => ({ ...x, rounds: x.rounds.filter((rd) => rd.matches.length) })).filter((x) => x.rounds.length)) }
}

// ── Names ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lower case, no accents, letters and digits only. */
export const normName = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** 0 … 1: the same team written two ways (accents, case, a typo, a tag added) scores high. */
export function similarity(x: string, y: string): number {
  const a = normName(x), b = normName(y)
  if (!a || !b) return 0
  if (a === b) return 1
  const lev = 1 - levenshtein(a, b) / Math.max(a.length, b.length)
  // « Ascend » for « Ascend Esport »: a whole prefix of 4 letters or more.
  const prefix = (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b)) ? 0.85 : 0
  return Math.max(lev, prefix)
}

/** The known team a name stands for (≥ 0.8), else null. */
export function matchKnown(name: string, known: readonly string[]): string | null {
  let best: string | null = null, score = 0
  for (const k of known) { const s = similarity(name, k); if (s > score) { score = s; best = k } }
  return score >= 0.8 ? best : null
}

/**
 * Every name of a bracket, unified: a name close to a known team takes its spelling; the variants of one new team
 * (≥ 0.88) take their most frequent spelling.
 */
export function canonicalNames(p: ParsedBracket, known: readonly string[]): Map<string, string> {
  const all = [
    ...p.sections.flatMap((s) => s.rounds.flatMap((r) => r.matches.flatMap((m) => [m.a?.name, m.b?.name]))),
    ...(p.pools ?? []).flatMap((x) => [...x.standings.map((st) => st.name), ...x.rounds.flatMap((r) => r.matches.flatMap((m) => [m.a?.name, m.b?.name]))]),
  ].filter((n): n is string => !!n)
  const count = new Map<string, number>()
  for (const n of all) count.set(n, (count.get(n) ?? 0) + 1)
  const out = new Map<string, string>()
  const groups: string[][] = []
  for (const n of [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!)) {
    const k = matchKnown(n, known)
    if (k) { out.set(n, k); continue }
    const g = groups.find((x) => similarity(x[0], n) >= 0.88)
    if (g) g.push(n); else groups.push([n])
  }
  for (const g of groups) for (const n of g) out.set(n, g[0])
  return out
}

// ── To the import's shape ────────────────────────────────────────────────────────────────────────────────────────

/** The stage of round i (0 = first) of n in a section. */
export function stageOfRound(kind: SectionKind, i: number, n: number): Stage {
  if (kind === 'grand_final') return { phase: 'grand_final', fromLower: false, reset: i > 0 }
  return { phase: kind === 'single' ? 'single' : kind, roundFromEnd: Math.max(0, n - 1 - i) }
}

/**
 * The confirmed bracket as an ImportedBracket (provider « manual »), ready for planImport: teams by their unified
 * names, matches with both teams (a bye or a slot still empty is left out), scores, done when both scores differ.
 */
export function bracketToImport(p: ParsedBracket, opts: { name?: string; bo?: BestOf | null } = {}): ImportedBracket {
  const teams = new Map<string, ImportedTeam>()
  const team = (name: string, pool: string | null = null) => {
    const key = normName(name)
    if (!teams.has(key)) teams.set(key, { key, name: name.slice(0, MAX_NAME), players: [], pool })
    else if (pool && !teams.get(key)!.pool) teams.get(key)!.pool = pool
    return key
  }
  const matches: ImportedMatch[] = []
  // Pools first: their teams carry the pool's name; their matches are « pool » matches of that pool.
  for (const [pi, pool] of (p.pools ?? []).entries()) {
    const name = pool.name.slice(0, 40) || null
    for (const st of pool.standings) if (st.name) team(st.name, name)
    pool.rounds.forEach((rd, i) => {
      rd.matches.forEach((m, j) => {
        if (!m.a?.name || !m.b?.name || normName(m.a.name) === normName(m.b.name)) return
        const a = team(m.a.name, name), b = team(m.b.name, name)
        const done = m.a.score !== null && m.b.score !== null && m.a.score !== m.b.score
        matches.push({
          key: `manual:pool:${pi}:${i}:${j}`, stage: { phase: 'pool', pool: name }, teamA: a, teamB: b,
          scoreA: m.a.score === null ? null : Math.min(3, m.a.score), scoreB: m.b.score === null ? null : Math.min(3, m.b.score),
          playedAt: null, bo: opts.bo ?? null, done,
        })
      })
    })
  }
  const double = p.sections.some((s) => s.kind === 'upper' || s.kind === 'lower')
  for (const s of p.sections) {
    const kind: SectionKind = s.kind === 'single' && double ? 'upper' : s.kind
    s.rounds.forEach((r, i) => {
      r.matches.forEach((m, j) => {
        if (!m.a?.name || !m.b?.name || normName(m.a.name) === normName(m.b.name)) return
        const a = team(m.a.name), b = team(m.b.name)
        const done = m.a.score !== null && m.b.score !== null && m.a.score !== m.b.score
        matches.push({
          key: `manual:${kind}:${i}:${j}`, stage: stageOfRound(kind, i, s.rounds.length), teamA: a, teamB: b,
          scoreA: m.a.score === null ? null : Math.min(3, m.a.score), scoreB: m.b.score === null ? null : Math.min(3, m.b.score),
          playedAt: null, bo: opts.bo ?? null, done,
        })
      })
    })
  }
  const pools = (p.pools ?? []).some((x) => x.rounds.some((rd) => rd.matches.length) || x.standings.length)
  const bracket = p.sections.some((x) => x.rounds.some((rd) => rd.matches.length))
  const format: TournamentFormat = pools && bracket ? (double ? 'pools_double' : 'pools_single') : pools ? 'league' : double ? 'double_elim' : 'single_elim'
  const first = p.sections.find((s) => s.kind !== 'lower' && s.kind !== 'grand_final')?.rounds[0]
  const firstTeams = first ? first.matches.flatMap((m) => [m.a, m.b]).filter(Boolean).length : 0
  return {
    provider: 'manual', tournamentId: '', url: '', divisions: [], divisionId: null,
    name: opts.name ?? '', startsOn: '', endsOn: '', format,
    teamCount: Math.max(2, Math.min(128, Math.max(firstTeams, teams.size))) || null,
    boByPhase: inferBo(matches), teams: [...teams.values()], matches, rostersMissing: 0,
  }
}

/** The phase a stage's format belongs to (as bracketCore.boForStage reads it). */
function phaseOf(stage: Stage): BoPhase {
  if (stage.phase === 'pool') return 'pool'
  if (stage.phase === 'grand_final') return 'grand_final'
  if (stage.phase === 'third_place') return 'third_place'
  if (stage.phase === 'lower') return 'bracket'
  return stage.roundFromEnd === 0 ? 'final' : stage.roundFromEnd === 1 ? 'semi' : 'bracket'
}

/**
 * The format of each phase, from the scores: a winner on 2 is a BO3, on 3 a BO5. A result given as V / D (or W / L)
 * says nothing about the format and is not counted. A phase with no telling score follows « bracket »; null when no
 * score tells anything.
 */
export function inferBo(matches: readonly ImportedMatch[]): BoByPhase | null {
  const seen = new Map<BoPhase, Map<BestOf, number>>()
  for (const m of matches) {
    if (!m.done || m.scoreA === null || m.scoreB === null) continue
    const w = Math.max(m.scoreA, m.scoreB)
    const bo: BestOf | null = w === 2 ? 'bo3' : w === 3 ? 'bo5' : null
    if (!bo) continue
    const k = phaseOf(m.stage)
    if (!seen.has(k)) seen.set(k, new Map())
    seen.get(k)!.set(bo, (seen.get(k)!.get(bo) ?? 0) + 1)
  }
  if (!seen.size) return null
  const out: BoByPhase = {}
  for (const [k, n] of seen) out[k] = [...n.entries()].sort((a, b) => b[1] - a[1])[0][0]
  // The bracket's own format: the most common one seen anywhere when its rounds told nothing.
  if (!out.bracket) {
    const all = new Map<BestOf, number>()
    for (const n of seen.values()) for (const [b, c] of n) all.set(b, (all.get(b) ?? 0) + c)
    out.bracket = [...all.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }
  return out
}

/** The parsed bracket with every name replaced by its unified spelling (what the confirmation screen starts from). */
export function withCanonicalNames(p: ParsedBracket, known: readonly string[]): ParsedBracket {
  const names = canonicalNames(p, known)
  const fix = (e: ParsedEntry | null) => (e ? { ...e, name: names.get(e.name) ?? e.name } : null)
  const rounds = (rs: ParsedRound[]) => rs.map((r) => ({ ...r, matches: r.matches.map((m) => ({ a: fix(m.a), b: fix(m.b) })) }))
  return {
    sections: p.sections.map((s) => ({ ...s, rounds: rounds(s.rounds) })),
    ...(p.pools ? { pools: p.pools.map((x) => ({ ...x, standings: x.standings.map((st) => ({ ...st, name: names.get(st.name) ?? st.name })), rounds: rounds(x.rounds) })) } : {}),
  }
}

/**
 * Several pages of one tournament read one after another (Toornament shows a group, a view, a round at a time): one
 * bracket. Sections of the same kind join, rounds of the same title join, pools of the same name join (standings by
 * team, the last page read wins); a match already there (same two teams in that round) is not added twice.
 */
export function mergeParsed(list: readonly ParsedBracket[]): ParsedBracket {
  const key = (m: ParsedMatch) => [normName(m.a?.name ?? ''), normName(m.b?.name ?? '')].sort().join('|')
  const joinRounds = (into: ParsedRound[], from: readonly ParsedRound[]) => {
    for (const rd of from) {
      const same = rd.title ? into.find((x) => x.title && normName(x.title) === normName(rd.title!)) : null
      if (!same) { into.push({ title: rd.title, matches: [...rd.matches] }); continue }
      for (const m of rd.matches) {
        const at = same.matches.findIndex((x) => key(x) === key(m))
        if (at < 0) same.matches.push(m)
        else if ((m.a?.score ?? null) !== null || (m.b?.score ?? null) !== null) same.matches[at] = m
      }
    }
  }
  const sections: ParsedSection[] = []
  const pools: ParsedPool[] = []
  for (const p of list) {
    for (const sct of p.sections) {
      const into = sections.find((x) => x.kind === sct.kind)
      if (into) joinRounds(into.rounds, sct.rounds)
      else { const x: ParsedSection = { kind: sct.kind, title: sct.title, rounds: [] }; joinRounds(x.rounds, sct.rounds); sections.push(x) }
    }
    for (const pl of p.pools ?? []) {
      let into = pools.find((x) => normName(x.name) === normName(pl.name))
      if (!into) { into = { name: pl.name, standings: [], rounds: [] }; pools.push(into) }
      for (const st of pl.standings) {
        const at = into.standings.findIndex((x) => normName(x.name) === normName(st.name))
        if (at < 0) into.standings.push(st); else into.standings[at] = st
      }
      joinRounds(into.rounds, pl.rounds)
    }
  }
  return { sections: mergeSections(sections), ...(pools.length ? { pools } : {}) }
}

/**
 * Audit v2 (07/12): the usual English round names a site shows, in the app's language. Labels only: the engine places
 * each round by its column, never by its name.
 */
export function localizeRoundTitle(title: string | null, t: (k: string, o?: Record<string, unknown>) => string): string | null {
  if (!title) return title
  const x = title.trim()
  const prefix = /^(WB|LB|UB)\s+/i.exec(x)?.[0] ?? ''
  const rest = x.slice(prefix.length)
  let m: RegExpExecArray | null
  let out: string | null = null
  if (/^(GF|grand[- ]?finals?)(\s+round\s*1)?$/i.test(x)) return t('tournament.stage.grandFinal')
  if (/^quarter[- ]?finals?$/i.test(rest)) out = t('tournament.round.quarter')
  else if (/^semi[- ]?finals?$/i.test(rest)) out = t('tournament.round.semi')
  else if (/^finals?$/i.test(rest)) out = t('tournament.round.final')
  else if ((m = /^round\s*(\d{1,2})$/i.exec(rest))) out = t('tournament.round.tour', { n: Number(m[1]) })
  else if ((m = /^week\s*(\d{1,2})$/i.exec(rest))) out = t('tournament.review.weekN', { n: Number(m[1]) })
  return out ? `${prefix}${out}`.slice(0, 40) : title
}
