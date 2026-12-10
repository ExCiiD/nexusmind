/**
 * Pools (« les phases de poules », 06/12/2026): the pool / group stages of a page, for the bracket engine
 * (bracketTextCore). Pure. Read on real pages: Toornament (a group's standings « Classement », its rounds « Tours »,
 * the tournament's « Matchs » list with « phase / group / round » labels), Leamateur (Fixtures « Week n », Ranking).
 *  - standings: a header (« # Nom J V N D F SP SC +/- Pts », « # Team Wins Losses ») then rank, name and numbers;
 *  - round-robin matches: « A  0 - 2  B » on one line, « A 2 0 B », two lines with a score each, V / D;
 *  - a pool's name: a « Group 1 » / « Poule A » alone, Leamateur's « 1A » just before its weeks or table; a tab bar
 *    (« Group 1 Group 2 », « Round 1 … Round 4 ») does not say which tab is shown, so it names nothing;
 *  - « BYE », « TBD » are never a team.
 */
import type { ParsedEntry, ParsedMatch, ParsedPool, ParsedRound, ParsedSection, ParsedStanding, SectionKind, TextToken } from './bracketTextCore'

export const GROUP = /^(group|groupe|poule|pool)\s*[A-Za-z0-9]{1,3}$/i
/** Leamateur's pool codes: « 1A », « 2B ». */
export const CODE = /^[0-9]?[A-Z]{1,2}[0-9]?$/
export const WEEK = /^(week|semaine|journ[ée]e|matchday|day)\s*\d{1,2}$/i
const TABWORD = /^(classement|ranking|standings|tours|rounds|fixtures|calendrier|résultats|resultats|prochainement)$/i
const METRIC = /^(j|v|n|d|f|w|l|p|g|mp|gp|sp|sc|\+\/-|pts|points|wins|losses|victoires|défaites|defaites|draws|nuls|played|joués)$/i
const TEAMHEAD = /^(nom|team|équipe|equipe|name|participant|teams)$/i
const BYE = /^(bye|tbd|à définir|a definir|exempt)$/i
const BRACKET_GROUP = /^(wb|lb|gf|winners?|losers?|upper|lower|grand)|bracket|playoff|arbre|tableau/i
const ROUNDLIKE = /^(round|tour|ronde|manche)\s*\d{1,2}$/i

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const isNum = (s: string) => /^-?\d{1,4}$/.test(clean(s))
const pairOf = (t: string): [number, number] | null => { const m = /^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/.exec(clean(t)); return m ? [Number(m[1]), Number(m[2])] : null }
/** A result: 0–99, or V / W (1), D / L / F (0). */
const resultOf = (t: string): number | null => {
  const x = clean(t).toUpperCase()
  if (/^\d{1,2}$/.test(x)) return Number(x)
  if (x === 'V' || x === 'W') return 1
  if (x === 'D' || x === 'L' || x === 'F' || x === 'FF') return 0
  return null
}
const metricKey = (h: string): keyof Pick<ParsedStanding, 'wins' | 'losses' | 'points'> | null => {
  const t = clean(h).toLowerCase()
  if (/^(v|w|wins|victoires)$/.test(t)) return 'wins'
  if (/^(d|l|losses|défaites|defaites)$/.test(t)) return 'losses'
  if (/^(pts|points)$/.test(t)) return 'points'
  return null
}
const isName = (t: string) => { const x = clean(t); return x.length >= 2 && x.length <= 80 && /[\p{L}]/u.test(x) && !BYE.test(x) && !METRIC.test(x) && !TABWORD.test(x) }

/** The pools and bracket sections a pool page holds. */
export interface PoolRead { pools: ParsedPool[]; sections: ParsedSection[] }

class Collector {
  pools: ParsedPool[] = []
  sections: ParsedSection[] = []
  pool(name: string): ParsedPool {
    let p = this.pools.find((x) => x.name === name)
    if (!p) { p = { name, standings: [], rounds: [] }; this.pools.push(p) }
    return p
  }
  round(pool: string, title: string | null): ParsedRound {
    const p = this.pool(pool)
    let r = p.rounds.find((x) => x.title === title)
    if (!r) { r = { title, matches: [] }; p.rounds.push(r) }
    return r
  }
  section(kind: SectionKind, title: string | null): ParsedRound {
    let s = this.sections.find((x) => x.kind === kind)
    if (!s) { s = { kind, title: null, rounds: [] }; this.sections.push(s) }
    let r = s.rounds.find((x) => x.title === title)
    if (!r) { r = { title, matches: [] }; s.rounds.push(r) }
    return r
  }
  /** A match under a « phase / group / round » label (a bracket group goes to its section), else in the pool. */
  place(m: ParsedMatch, pool: string, round: string | null, label: { stage: string; group: string | null; round: string } | null, labels: { pools: Set<string>; brackets: Set<string> }) {
    if (label?.group && BRACKET_GROUP.test(label.group)) {
      const t = `${/^(wb|lb|gf)$/i.test(label.group) ? `${label.group} ` : ''}${label.round}`
      const kind: SectionKind = /^gf\b|grand/i.test(t) ? 'grand_final' : /^(lb|loser|lower)/i.test(t) ? 'lower' : /^(wb|winner|upper)/i.test(t) ? 'upper' : 'single'
      this.section(kind, (labels.brackets.size > 1 ? `${label.stage} · ${label.round}` : label.round).slice(0, 40)).matches.push(m)
      return
    }
    if (label) {
      const name = label.group ? (labels.pools.size > 1 ? `${label.stage} · ${label.group}` : label.group) : label.stage
      this.round(name.slice(0, 40), label.round.slice(0, 40)).matches.push(m)
      return
    }
    this.round(pool, round).matches.push(m)
  }
  result(): PoolRead {
    const byRound = (a: ParsedRound, b: ParsedRound) => String(a.title ?? '').localeCompare(String(b.title ?? ''), undefined, { numeric: true })
    for (const p of this.pools) p.rounds = p.rounds.filter((r) => r.matches.length).sort(byRound)
    for (const s of this.sections) s.rounds = s.rounds.filter((r) => r.matches.length).sort(byRound)
    return { pools: this.pools.filter((p) => p.standings.length || p.rounds.length), sections: this.sections.filter((s) => s.rounds.length) }
  }
}

/**
 * Whether pasted text is a pool page: « Week n », a group's name alone, a standings header, a group view's tabs
 * (« Classement » then « Tours »), or a « phase / group / round » label of a group that is not a bracket. A site's menu
 * (« Fixtures », « Ranking » links on a bracket page) is not enough.
 */
export function isPoolText(lines: readonly string[]): boolean {
  const l = lines.map(clean).filter(Boolean)
  const lone = (i: number) => !GROUP.test(l[i - 1] ?? '') && !GROUP.test(l[i + 1] ?? '')
  return l.some((x) => WEEK.test(x))
    || l.some((x, i) => GROUP.test(x) && lone(i))
    || l.some((x, i) => /^(classement|ranking|standings)$/i.test(x) && /^(tours|rounds)$/i.test(l[i + 1] ?? ''))
    || l.some((x, i) => TEAMHEAD.test(x) && l.slice(i + 1, i + 4).some((y) => METRIC.test(y)))
    || lines.some((x) => /\t/.test(x) && x.split('\t').some((c) => TEAMHEAD.test(clean(c))))
    || l.some((x, i) => l[i + 1] === '/' && !!l[i + 2] && l[i + 3] === '/')
}

/** Pasted text of a pool page. */
export function parsePoolText(input: readonly string[]): PoolRead {
  let lines = input.map((l) => l.replace(/\u00a0/g, ' ').replace(/[ ]+$/, ''))
  const foot = lines.findIndex((l) => /^\s*(©|\(c\)\s*\d{4}|copyright\b)/i.test(l))
  if (foot >= 0) lines = lines.slice(0, foot)
  // Toornament's footer card: the tournament's name (already in the header) then « Par <organiser> ».
  const by = lines.findIndex((l, i) => i > 0 && /^(par|by)\s+\S/i.test(clean(l)) && lines.slice(0, i - 1).some((x) => clean(x) === clean(lines[i - 1])))
  if (by > 0) lines = lines.slice(0, by - 1)
  // « Stage / Group / Round » labels (the « Matchs » list): one line each.
  const merged: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (clean(lines[i + 1] ?? '') === '/' && clean(lines[i + 3] ?? '') === '/') { merged.push(`${clean(lines[i])} / ${clean(lines[i + 2])} / ${clean(lines[i + 4] ?? '')}`); i += 4; continue }
    if (clean(lines[i + 1] ?? '') === '/') { merged.push(`${clean(lines[i])} / ${clean(lines[i + 2] ?? '')}`); i += 2; continue }
    merged.push(lines[i])
  }
  const labelOf = (x: string) => { const p = x.split(' / ').map(clean); return p.length >= 2 && p.every(Boolean) ? { stage: p[0], group: p.length === 3 ? p[1] : null, round: p[p.length - 1] } : null }
  const labels = { pools: new Set<string>(), brackets: new Set<string>() }
  for (const x of merged) { const lb = labelOf(clean(x)); if (lb?.group) (BRACKET_GROUP.test(lb.group) ? labels.brackets : labels.pools).add(lb.stage) }

  const out = new Collector()
  let pool: string | null = null
  let round: string | null = null
  let started = false
  let titleRun = 0
  let label: ReturnType<typeof labelOf> = null
  let pending: ParsedEntry | null = null
  let next: number | null = null
  // Assigned in push (a closure): typed here so the checks below are not narrowed away.
  let lastMatch = null as ParsedMatch | null
  const poolName = () => pool ?? 'Poule'
  const push = (a: ParsedEntry, b: ParsedEntry | null) => {
    const m = { a, b }
    out.place(m, poolName(), round, label, labels)
    lastMatch = m
    label = null
  }
  for (let i = 0; i < merged.length; i++) {
    const raw = merged[i]
    const line = clean(raw)
    if (!line) continue
    const lb = labelOf(line)
    if (lb) { started = true; label = lb; pending = null; next = null; continue }
    // A pool's name: « Group 1 » alone (two in a row are a tab bar), Leamateur's « 1A » just before its weeks / table.
    if (GROUP.test(line)) { if (!GROUP.test(clean(merged[i + 1] ?? '')) && !GROUP.test(clean(merged[i - 1] ?? ''))) pool = line.slice(0, 40); continue }
    if (CODE.test(line) && merged.slice(i + 1, i + 3).some((x) => WEEK.test(clean(x)) || clean(x) === '#' || /^#\t/.test(x))) { pool = line; continue }
    if (TABWORD.test(line)) continue
    if (WEEK.test(line) || ROUNDLIKE.test(line)) {
      // A run of titles before any match is a tab bar: which round is shown is not said.
      const prevTitle = WEEK.test(clean(merged[i - 1] ?? '')) || ROUNDLIKE.test(clean(merged[i - 1] ?? ''))
      const nextTitle = WEEK.test(clean(merged[i + 1] ?? '')) || ROUNDLIKE.test(clean(merged[i + 1] ?? ''))
      titleRun = prevTitle ? titleRun + 1 : 1
      round = prevTitle || nextTitle ? null : line.slice(0, 40)
      started = true
      pending = null
      continue
    }
    // Standings: « # / Nom / J / V … » or « #\tTeam\tWins\tLosses ».
    const tabHead = /\t/.test(raw) ? raw.split('\t').map(clean) : null
    const headHere = (tabHead && tabHead.some((c) => TEAMHEAD.test(c))) || (line === '#' && merged.slice(i + 1, i + 4).some((x) => TEAMHEAD.test(clean(x))))
    if (headHere) {
      let cols: string[]
      let j = i + 1
      if (tabHead && tabHead.some((c) => TEAMHEAD.test(c))) cols = tabHead.slice(tabHead.findIndex((c) => TEAMHEAD.test(c)) + 1).filter(Boolean)
      else {
        while (j < merged.length && !TEAMHEAD.test(clean(merged[j]))) j++
        j++
        cols = []
        while (j < merged.length && METRIC.test(clean(merged[j]))) cols.push(clean(merged[j++]))
        j--
      }
      const rows: ParsedStanding[] = []
      let k = tabHead ? i + 1 : j + 1
      while (k < merged.length) {
        if (!clean(merged[k])) { k++; continue }
        let rank: number | null = null
        const first = clean(merged[k])
        if (isNum(first)) { rank = Number(first); k++ }
        const name = clean(merged[k] ?? '')
        if (!isName(name) || GROUP.test(name) || WEEK.test(name)) break
        k++
        const nums: number[] = []
        while (k < merged.length && nums.length < cols.length) {
          const parts = clean(merged[k]).split(/\s+/).filter(Boolean)
          if (!parts.length || !parts.every((x) => isNum(x) || /^[+-]\d+$/.test(x))) break
          nums.push(...parts.map(Number))
          k++
        }
        // A row has a rank or numbers: a lone name is the page's next part (« Partners »…).
        if (rank === null && !nums.length) { k--; break }
        const row: ParsedStanding = { name, rank, wins: null, losses: null, points: null }
        cols.forEach((c, ci) => { const key = metricKey(c); if (key && nums[ci] !== undefined) row[key] = nums[ci] })
        rows.push(row)
      }
      if (rows.length) out.pool(poolName()).standings = rows.slice(0, 64)
      i = k - 1
      // A standings view holds no matches after its table (the rest is the site's footer).
      started = false
      continue
    }
    // A sentence is the site's footer, not a team: the page's matches are over.
    if (/[.!?]$/.test(line) && line.split(' ').length >= 5) { started = false; pending = null; next = null; continue }
    if (!started) continue
    // « 0 - 2 » between two teams.
    const pair = pairOf(line)
    if (pair && pending) { pending.score = pair[0]; next = pair[1]; continue }
    const sc = resultOf(line)
    if (sc !== null && (isNum(line) || line.length <= 2)) {
      if (pending && pending.score === null) pending.score = sc
      else if (pending) next = sc
      else if (lastMatch?.b && lastMatch.b.score === null) lastMatch.b.score = sc
      continue
    }
    if (BYE.test(line)) { if (pending) { push(pending, null); pending = null } else if (lastMatch && !lastMatch.b) lastMatch = null; continue }
    if (!isName(line)) continue
    const e: ParsedEntry = { name: line.slice(0, 80), score: null }
    if (!pending) { pending = e; continue }
    if (next !== null) { e.score = next; next = null }
    push(pending, e)
    pending = null
  }
  void titleRun
  return out.result()
}

// ── Positioned text (the extension's generic mode) ──────────────────────────────────────────────────────────────

interface Cell { text: string; x0: number; x1: number; yc: number; h: number }

/** Rows of a page (same height band), each sorted left to right. */
function rowsOf(tokens: readonly TextToken[]): Cell[][] {
  const ts = tokens.map((t) => ({ text: clean(t.text), x0: t.x, x1: t.x + t.w, yc: t.y + t.h / 2, h: t.h })).filter((t) => t.text && t.h > 0 && Number.isFinite(t.x0 + t.yc))
    .filter((t, i, all) => all.findIndex((u) => u.text === t.text && Math.abs(u.x0 - t.x0) <= 2 && Math.abs(u.yc - t.yc) <= 2) === i)
    .sort((a, b) => a.yc - b.yc)
  const rows: Cell[][] = []
  for (const t of ts) {
    const row = rows.find((r) => Math.abs(r[0].yc - t.yc) <= Math.min(r[0].h, t.h) * 0.5)
    if (row) row.push(t); else rows.push([t])
  }
  for (const r of rows) r.sort((a, b) => a.x0 - b.x0)
  return rows
}
/** Words of a row joined when close (one name in several text nodes). */
function cellsOf(row: Cell[]): Cell[] {
  const out: Cell[] = []
  for (const c of row) {
    const last = out[out.length - 1]
    if (last && c.x0 - last.x1 <= Math.max(6, c.h * 0.9) && (isName(last.text) || /^[A-Za-z]$/.test(last.text)) && !isNum(c.text) && resultOf(c.text) === null && !pairOf(c.text)) { last.text = `${last.text} ${c.text}`; last.x1 = c.x1 }
    else out.push({ ...c })
  }
  return out
}

/** Whether positioned text is a pool page. */
export function isPoolTokens(tokens: readonly TextToken[]): boolean {
  const rows = rowsOf(tokens).map(cellsOf)
  const texts = rows.map((r) => r.map((c) => c.text))
  return texts.some((t) => t.length <= 2 && (WEEK.test(t.join(' ')) || GROUP.test(t.join(' '))))
    || texts.some((t) => t.some((x) => TEAMHEAD.test(x)) && t.filter((x) => METRIC.test(x)).length >= 2 && t.every((x) => TEAMHEAD.test(x) || METRIC.test(x) || /^(#|rang|rank|pos)$/i.test(x)))
    || texts.some((t) => t.some((x) => /^(classement|ranking|standings)$/i.test(x)) && t.some((x) => /^(tours|rounds)$/i.test(x)))
    || texts.some((t) => t.join(' ').split(' / ').length === 3)
}

/** Positioned text of a pool page. */
export function parsePoolTokens(tokens: readonly TextToken[]): PoolRead {
  const labelOf = (x: string) => { const p = x.split(' / ').map(clean); return p.length >= 2 && p.every(Boolean) && p.length <= 3 ? { stage: p[0], group: p.length === 3 ? p[1] : null, round: p[p.length - 1] } : null }
  // The footer card « <tournament> / Par <organiser> » ends the page.
  const raw = rowsOf(tokens).map(cellsOf)
  const by = raw.findIndex((r, i) => i > 0 && r.length === 1 && /^(par|by)\s+\S/i.test(r[0].text) && raw.slice(0, i - 1).some((x) => x.map((c) => c.text).join(' ') === raw[i - 1].map((c) => c.text).join(' ')))
  if (by > 0) raw.length = by - 1
  // Under a « phase / group / round » label (the « Matchs » list), a match's scores sit a few pixels off its names'
  // row: the close rows after a label are one match.
  const rows: Cell[][] = []
  let inLabel = false
  for (const row of raw) {
    const isLabel = !!labelOf(row.map((c) => c.text).join(' '))
    const prev = rows[rows.length - 1]
    if (inLabel && !isLabel && prev && !labelOf(prev.map((c) => c.text).join(' ')) && Math.abs(row[0].yc - prev[0].yc) <= Math.max(30, row[0].h * 2)) { prev.push(...row); prev.sort((a, b) => a.x0 - b.x0); continue }
    inLabel = isLabel || inLabel
    rows.push(row)
  }
  for (const r of rows) if (r.length === 2 && WEEK.test(`${r[0].text} ${r[1].text}`) || r.length === 2 && ROUNDLIKE.test(`${r[0].text} ${r[1].text}`)) r.splice(0, 2, { ...r[0], text: `${r[0].text} ${r[1].text}`, x1: r[1].x1 })
  const joined = rows.map((r) => r.map((c) => c.text).join(' '))
  const labels = { pools: new Set<string>(), brackets: new Set<string>() }
  for (const x of joined) { const lb = labelOf(x); if (lb?.group) (BRACKET_GROUP.test(lb.group) ? labels.brackets : labels.pools).add(lb.stage) }
  const out = new Collector()
  let pool: string | null = null
  let round: string | null = null
  let label: ReturnType<typeof labelOf> = null
  let head: Array<{ key: ReturnType<typeof metricKey>; xc: number }> | null = null
  let started = false
  const single: Array<{ cell: Cell; score: number | null; bye?: boolean }> = []
  const flushSingles = () => {
    // Stacked pairs (a group's round view: a name and its V / D per row): two by two, in reading order.
    const cols: number[] = []
    for (const x of single) if (!cols.some((c) => Math.abs(c - x.cell.x0) <= 80)) cols.push(x.cell.x0)
    const colOf = (x: number) => cols.findIndex((c) => Math.abs(c - x) <= 80)
    single.sort((a, b) => colOf(a.cell.x0) - colOf(b.cell.x0) || a.cell.yc - b.cell.yc)
    for (let i = 0; i + 1 < single.length; i += 2) {
      const [p, q] = [single[i], single[i + 1]]
      if (p.bye && q.bye) continue
      const one = p.bye ? q : p
      const other = p.bye ? null : q.bye ? null : q
      out.place({ a: { name: one.cell.text, score: one.score }, b: other ? { name: other.cell.text, score: other.score } : null }, pool ?? 'Poule', round, null, labels)
    }
    single.length = 0
  }
  rows.forEach((row, ri) => {
    const texts = row.map((c) => c.text)
    const lb = labelOf(joined[ri])
    if (lb) { label = lb; started = true; return }
    // Tab bars: several group / round / tab words on one row name nothing.
    if (row.length > 1 && texts.every((t) => GROUP.test(t) || ROUNDLIKE.test(t) || WEEK.test(t) || TABWORD.test(t))) { started = started || texts.some((t) => ROUNDLIKE.test(t)); return }
    if (row.length === 1 && GROUP.test(texts[0])) { pool = texts[0].slice(0, 40); return }
    const code = texts[texts.length - 1]
    if (row.length <= 4 && CODE.test(code) && rows.slice(ri + 1, ri + 3).some((r) => r.some((c) => WEEK.test(c.text) || TEAMHEAD.test(c.text)))) { pool = code; return }
    if (row.length === 1 && (WEEK.test(texts[0]) || ROUNDLIKE.test(texts[0]))) { flushSingles(); round = texts[0].slice(0, 40); started = true; return }
    // A standings header: a team column and two metrics or more.
    if (texts.some((t) => TEAMHEAD.test(t)) && texts.filter((t) => METRIC.test(t)).length >= 2) {
      head = row.filter((c) => METRIC.test(c.text)).map((c) => ({ key: metricKey(c.text), xc: (c.x0 + c.x1) / 2 }))
      started = true
      return
    }
    if (!started) return
    const names = row.filter((c) => isName(c.text))
    const nums = row.filter((c) => isNum(c.text) || /^[+-]\d+$/.test(c.text))
    // A standings row: one name, numbers in the header's columns.
    if (head && names.length === 1 && nums.length >= 2) {
      const name = names[0]
      const st: ParsedStanding = { name: name.text, rank: null, wins: null, losses: null, points: null }
      const left = nums.filter((n) => n.x1 <= name.x0)
      if (left.length) st.rank = Number(left[left.length - 1].text)
      for (const n of nums.filter((x) => x.x0 >= name.x1)) {
        const xc = (n.x0 + n.x1) / 2
        const col = head.reduce((best, h) => (Math.abs(h.xc - xc) < Math.abs(best.xc - xc) ? h : best), head[0])
        if (col.key && Math.abs(col.xc - xc) <= 30) st[col.key] = Number(n.text)
      }
      out.pool(pool ?? 'Poule').standings.push(st)
      return
    }
    if (head && names.length === 0) return
    head = names.length === 1 && nums.length >= 2 ? head : null
    // One row, two teams, the scores between them: « A  0 - 2  B », « A 2 0 B ».
    if (names.length === 2) {
      const [a, b] = names
      const between = row.filter((c) => c.x0 >= a.x1 && c.x1 <= b.x0)
      const pair = between.map((c) => pairOf(c.text)).find(Boolean)
      const scores = between.map((c) => resultOf(c.text)).filter((x): x is number => x !== null)
      const sa = pair ? pair[0] : scores.length >= 2 ? scores[0] : null
      const sb = pair ? pair[1] : scores.length >= 2 ? scores[1] : null
      out.place({ a: { name: a.text, score: sa }, b: { name: b.text, score: sb } }, pool ?? 'Poule', round, label, labels)
      label = null
      return
    }
    const bye = row.find((c) => BYE.test(c.text))
    if (bye && names.length === 0) { single.push({ cell: bye, score: null, bye: true }); return }
    if (names.length === 1) {
      const after = row.filter((c) => c.x0 >= names[0].x1).map((c) => resultOf(c.text)).find((x) => x !== null)
      single.push({ cell: names[0], score: after ?? null })
    }
  })
  flushSingles()
  return out.result()
}
