/* global document, location, NodeFilter, getComputedStyle, scrollX, scrollY, CompressionStream, Blob, Response, TextEncoder, btoa */
/**
 * Ascend — import de bracket: the reader, injected in the clicked tab only (background.js). It reads the bracket the
 * page shows and returns { ok, link } — an ascend://bracket-import?d=… link (JSON, deflate-raw, base64url), the same
 * contract as src/lib/bracketDeepLinkCore.ts — or { ok: false, reason }.
 *  - lol.leamateur.pro: the playoff bracket (one <foreignObject> a match: two rows, name and score; round titles);
 *  - play.toornament.com / organizer.toornament.com: .bracket-container (.node > .opponent > .name / .result, the
 *    column titles in .structure-round: « WB Round 1 », « LB Round 2 », « Grand Final »);
 *  - any other page: every visible text with its box (the app rebuilds the bracket: columns, pairs, scores).
 * It reads names and scores only; nothing leaves the browser but the link the staff opens.
 */
(async () => {
  const MAX_LINK = 30000
  // Cyber DL3: e-mails and phone numbers are never read (same patterns as src/lib/bracketDeepLinkCore.ts).
  const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
  const PHONE_PATTERN = /(?:\+|00)?\(?\d(?:[\s.()-]{0,2}\d){8,}/
  const looksPersonal = (t) => EMAIL_PATTERN.test(t) || PHONE_PATTERN.test(t)
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const cut = (s, n) => clean(s).slice(0, n)
  const score = (s) => {
    const t = clean(s).toUpperCase()
    if (/^\d{1,2}$/.test(t)) return Number(t)
    // W / L, and V / D (Victoire / Défaite: Toornament in French shows a result without a score).
    if (t === 'W' || t === 'V') return 1
    if (t === 'L' || t === 'D' || t === 'F' || t === 'FF') return 0
    return null
  }
  const entry = (name, s) => {
    const n = cut(name, 80)
    return n && !/^(tbd|à définir|a definir|bye|-)$/i.test(n) ? { name: n, score: score(s) } : null
  }
  const rect = (el) => el.getBoundingClientRect()
  /** Groups items by their left edge (columns), left to right. */
  const columns = (items, left, tol) => {
    const cols = []
    for (const it of [...items].sort((a, b) => left(a) - left(b))) {
      const col = cols.find((c) => Math.abs(left(c[0]) - left(it)) <= tol)
      if (col) col.push(it); else cols.push([it])
    }
    return cols
  }
  const kindOf = (title) => {
    const t = clean(title)
    if (/grand(e)?\s*final|^gf\b/i.test(t)) return 'grand_final'
    if (/^(lb|loser|lower|perdant)/i.test(t)) return 'lower'
    if (/^(wb|winner|upper|vainqueur|gagnant)/i.test(t)) return 'upper'
    return 'single'
  }

  // ── Pools (« les phases de poules ») ──────────────────────────────────────────────────────────────────────────
  const num = (t) => { const x = clean(t); return /^-?\d{1,4}$/.test(x) ? Number(x) : null }
  /** « 0 - 2 », « 2 : 1 »: two scores, else null. */
  const pairOf = (t) => { const m = /^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/.exec(clean(t)); return m ? [Number(m[1]), Number(m[2])] : null }
  const poolsOut = []
  /** The pool of that name (created once), its round of that title (created once). */
  const poolRound = (pool, round) => {
    let p = poolsOut.find((x) => x.name === pool)
    if (!p) { p = { name: pool, standings: [], rounds: [] }; poolsOut.push(p) }
    let rd = p.rounds.find((x) => x.title === round)
    if (!rd) { rd = { title: round, matches: [] }; p.rounds.push(rd) }
    return { p, rd }
  }
  const standingsOf = (pool, rows) => {
    let p = poolsOut.find((x) => x.name === pool)
    if (!p) { p = { name: pool, standings: [], rounds: [] }; poolsOut.push(p) }
    p.standings = rows.filter((x) => x.name).slice(0, 64)
  }

  function leamateurPools() {
    // The pickers: tournament, division, pool (react-select).
    const picked = [...document.querySelectorAll('[class*="singleValue"]')].map((e) => clean(e.textContent))
    const pool = cut(picked[2] || picked[1] || 'Poule', 40)
    if (/\/ranking/.test(location.pathname)) {
      const rows = [...document.querySelectorAll('table tbody tr')].map((tr) => {
        const td = [...tr.querySelectorAll('td')]
        return { name: cut(td[1] ? td[1].textContent : '', 80), rank: num(td[0] ? td[0].textContent : ''), wins: num(td[2] ? td[2].textContent : ''), losses: num(td[3] ? td[3].textContent : ''), points: null }
      })
      if (rows.length) standingsOf(pool, rows)
      return
    }
    if (/\/calendar/.test(location.pathname)) {
      let round = null
      for (const el of document.querySelectorAll('main h2, main div.grid.grid-cols-3')) {
        if (el.tagName === 'H2') { round = cut(el.textContent, 40); continue }
        const links = el.querySelectorAll('a')
        const names = [...links].map((a) => cut(a.textContent, 80))
        if (names.length < 2) continue
        const mid = el.children[1] ? el.children[1].textContent : ''
        const sc = pairOf(mid)
        poolRound(pool, round).rd.matches.push({ a: entry(names[0], sc ? String(sc[0]) : ''), b: entry(names[names.length - 1], sc ? String(sc[1]) : '') })
      }
    }
  }

  /** Toornament's active tab of a kind (its parent carries « current »). */
  const currentTab = (re) => {
    const a = [...document.querySelectorAll('.current > a, a.current, .current > button')].find((x) => re.test(clean(x.textContent)))
    return a ? cut(a.textContent, 40) : null
  }
  /** Toornament's match card: its two sides (a result with no number: the cell's win / loss class). */
  const sidesOf = (card) => {
    const opp = [...card.querySelectorAll('.opponent')]
    const resultOf = (cell) => {
      if (!cell) return ''
      const n = score(cell.textContent)
      if (n !== null) return String(n)
      return cell.classList.contains('win') ? 'W' : cell.classList.contains('loss') ? 'L' : ''
    }
    if (opp.length >= 2) {
      // The result inside the side, else the card's result-1 / result-2 (the match list's layout).
      const side = (o, i) => entry(o.querySelector('.name') ? o.querySelector('.name').textContent : '', resultOf(o.querySelector('.result') || card.querySelector(`.result-${i}`)))
      return { a: side(opp[0], 1), b: side(opp[1], 2) }
    }
    // The match list's header format: names and results-1 / -2 inside the card.
    const names = [...card.querySelectorAll('.name')]
    if (names.length < 2) return null
    return { a: entry(names[0].textContent, resultOf(card.querySelector('.result-1'))), b: entry(names[names.length - 1].textContent, resultOf(card.querySelector('.result-2'))) }
  }
  const BRACKET_GROUP = /^(wb|lb|gf|winners?|losers?|upper|lower|grand)|bracket|playoff|arbre|tableau/i

  function toornamentPools() {
    const stage = currentTab(/./) // the stage tab is the first « current » one
    const group = currentTab(/^(group|groupe|poule|pool)\b/i)
    const pool = cut(group || stage || 'Poule', 40)
    // Standings (« Classement »): the metrics by their header titles.
    const items = [...document.querySelectorAll('.ranking .ranking-item')]
    if (items.length) {
      const heads = [...document.querySelectorAll('.ranking .ranking-title .metric')].map((m) => {
        const t = clean((m.querySelector('abbr') && m.querySelector('abbr').getAttribute('title')) || m.textContent).toLowerCase()
        return /victoire|win/.test(t) ? 'wins' : /défaite|defaite|loss/.test(t) ? 'losses' : /point/.test(t) || m.classList.contains('points') ? 'points' : null
      })
      standingsOf(pool, items.map((it) => {
        const row = { name: cut(it.querySelector('.name') ? it.querySelector('.name').textContent : '', 80), rank: num(it.querySelector('.rank') ? it.querySelector('.rank').textContent : ''), wins: null, losses: null, points: null }
        ;[...it.querySelectorAll('.metric')].forEach((m, i) => { if (heads[i]) row[heads[i]] = num(m.textContent) })
        return row
      }))
      return
    }
    // A group's round (« Tours »): the matches shown, in the active round.
    const round = currentTab(/^(round|tour|journée|week)\b/i)
    for (const card of document.querySelectorAll('.match')) {
      if (card.closest('.bracket-container')) continue
      const m = sidesOf(card)
      if (m && (m.a || m.b)) poolRound(pool, round).rd.matches.push(m)
    }
  }

  /** The tournament's « Matchs » page: every match with its « phase / group / round » label (pools and brackets). */
  function toornamentMatches(byKind) {
    const cards = [...document.querySelectorAll('.match.format-header')]
    if (!cards.length) return false
    const rows = []
    for (const card of cards) {
      const m = sidesOf(card)
      if (!m) continue
      // The label sits in a block just above the card: the smallest ancestor whose text has « … / … » before the names.
      let label = null
      for (let el = card.parentElement, i = 0; el && i < 14 && !label; el = el.parentElement, i++) {
        const lines = String(el.innerText || '').split('\n').map(clean).filter(Boolean)
        const first = lines.findIndex((l) => m.a && l === m.a.name)
        const before = first > 0 ? lines.slice(0, first) : []
        if (before.includes('/')) label = before.join(' ').split('/').map(clean).filter(Boolean).slice(-3)
      }
      if (!label) continue
      rows.push({ stage: label[0], group: label.length === 3 ? label[1] : null, round: label[label.length - 1], m })
    }
    const poolStages = new Set(rows.filter((x) => x.group && !BRACKET_GROUP.test(x.group)).map((x) => x.stage))
    const bracketStages = new Set(rows.filter((x) => x.group && BRACKET_GROUP.test(x.group)).map((x) => x.stage))
    for (const x of rows) {
      if (x.group && BRACKET_GROUP.test(x.group)) {
        const kind = kindOf(/^(wb|lb|gf)$/i.test(x.group) ? `${x.group} ${x.round}` : x.round || x.group)
        // Several bracket phases on one list: each round says its phase (the staff keeps the one of this tournament).
        const title = cut(bracketStages.size > 1 ? `${x.stage} · ${x.round}` : x.round, 40)
        let rd = byKind[kind].find((y) => y.title === title)
        if (!rd) { rd = { title, left: byKind[kind].length, matches: [] }; byKind[kind].push(rd) }
        rd.matches.push(x.m)
      } else {
        const name = x.group ? (poolStages.size > 1 ? `${x.stage} · ${x.group}` : x.group) : x.stage
        poolRound(cut(name, 40), x.round).rd.matches.push(x.m)
      }
    }
    // The list shows the latest matches first: rounds read in their natural order.
    for (const k of Object.keys(byKind)) byKind[k].sort((p, q) => String(p.title).localeCompare(String(q.title), undefined, { numeric: true })).forEach((rd, i) => { rd.left = i })
    for (const p of poolsOut) p.rounds.sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { numeric: true }))
    return true
  }

  function leamateur() {
    // The page also draws a small minimap of the bracket (pan-zoom): only the full-size match cards count.
    const fos = [...document.querySelectorAll('svg foreignObject')].filter((fo) => rect(fo).width >= 120)
    const matches = fos.map((fo) => {
      // The two team rows (the card itself is a flex-col justify-between too).
      const rows = [...fo.querySelectorAll('div.justify-between:not(.flex-col)')].slice(0, 2)
      const side = (row) => row ? entry(row.querySelector('span') ? row.querySelector('span').textContent : '', row.lastElementChild ? row.lastElementChild.textContent : '') : null
      return { el: fo, a: side(rows[0]), b: side(rows[1]) }
    }).filter((m) => m.a || m.b)
    if (!matches.length) return null
    const titles = [...document.querySelectorAll('svg text')].filter((t) => rect(t).width >= 20 && /round|ronda|tour|final|semi|quarter|cuartos/i.test(t.textContent || ''))
    const cols = columns(matches, (m) => rect(m.el).left, 40)
    const rounds = cols.map((col) => {
      const x = rect(col[0].el).left + rect(col[0].el).width / 2
      const near = titles.map((t) => ({ t, d: Math.abs(rect(t).left + rect(t).width / 2 - x) })).sort((p, q) => p.d - q.d)[0]
      return { title: near && near.d < 200 ? cut(near.t.textContent, 40) : null, matches: col.sort((p, q) => rect(p.el).top - rect(q.el).top).map((m) => ({ a: m.a, b: m.b })) }
    })
    return [{ kind: 'single', title: null, rounds: rounds.slice(0, 16) }]
  }

  function toornament() {
    const listed = { single: [], upper: [], lower: [], grand_final: [] }
    if (/\/matches\/?$/.test(location.pathname) && toornamentMatches(listed)) {
      const sections = []
      for (const k of ['single', 'upper', 'lower', 'grand_final']) if (listed[k].length) sections.push({ kind: k, title: null, rounds: listed[k].map((x) => ({ title: x.title, matches: x.matches.slice(0, 256) })).slice(0, 16) })
      return sections
    }
    if (!document.querySelector('.bracket-container .node')) { toornamentPools(); return [] }
    // One .bracket-group per bracket (winner bracket with its grand final, loser bracket): the loser bracket is drawn
    // under the winner bracket at the same horizontal positions, so columns are read group by group.
    const groups = [...document.querySelectorAll('.bracket-container .bracket-group')]
    const byKind = { single: [], upper: [], lower: [], grand_final: [] }
    // A result with no number (« V » / « D », « W » / « L »): the cell's win / loss class says it.
    const resultOf = (o) => {
      const cell = o.querySelector('.result')
      if (!cell) return ''
      const n = score(cell.textContent)
      if (n !== null) return String(n)
      return cell.classList.contains('win') ? 'W' : cell.classList.contains('loss') ? 'L' : ''
    }
    for (const g of groups) {
      const nodes = [...g.querySelectorAll('.node')]
      if (!nodes.length) continue
      const heads = [...g.querySelectorAll('.structure-round')].map((h) => ({ title: cut(h.textContent, 40), left: rect(h).left }))
      for (const col of columns(nodes, (n) => rect(n).left, 30)) {
        const left = rect(col[0]).left
        const head = heads.map((h) => ({ h, d: Math.abs(h.left - left) })).sort((p, q) => p.d - q.d)[0]
        const title = head && head.d <= 60 ? head.h.title : null
        const matches = col.sort((p, q) => rect(p).top - rect(q).top).map((n) => {
          const opp = [...n.querySelectorAll('.opponent')].slice(0, 2)
          const side = (o) => (o ? entry(o.querySelector('.name') ? o.querySelector('.name').textContent : '', resultOf(o)) : null)
          return { a: side(opp[0]), b: side(opp[1]) }
        })
        byKind[kindOf(title || '')].push({ title, left, matches: matches.slice(0, 256) })
      }
    }
    const sections = []
    for (const k of ['single', 'upper', 'lower', 'grand_final']) {
      const rounds = byKind[k].sort((p, q) => p.left - q.left).map((x) => ({ title: x.title, matches: x.matches }))
      if (rounds.length) sections.push({ kind: k, title: null, rounds: rounds.slice(0, 16) })
    }
    return sections
  }


  function generic() {
    const out = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const p = n.parentElement
        if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|INPUT|SELECT|OPTION)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT
        // The site's own menus and footers are not the bracket.
        if (p.closest('nav, header, footer, [role=navigation], [role=banner], [role=contentinfo], button, select')) return NodeFilter.FILTER_REJECT
        return clean(n.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
      },
    })
    const range = document.createRange()
    for (let n = walker.nextNode(); n && out.length < 2500; n = walker.nextNode()) {
      const text = clean(n.textContent)
      if (text.length > 120 || looksPersonal(text)) continue
      range.selectNodeContents(n)
      const r = range.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      const style = getComputedStyle(n.parentElement)
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue
      out.push({ text, x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) })
    }
    return out.length ? out : null
  }

  if (location.protocol !== 'https:') return { ok: false, reason: 'not_https' }
  const host = location.hostname
  let site = 'generic'
  let sections = null
  if (host === 'lol.leamateur.pro') { if (/\/(calendar|ranking)/.test(location.pathname)) { leamateurPools(); sections = [] } else sections = leamateur() }
  else if (host === 'play.toornament.com' || host === 'organizer.toornament.com' || host === 'www.toornament.com') sections = toornament()
  const pools = poolsOut.filter((p) => p.standings.length || p.rounds.some((r) => r.matches.length)).slice(0, 32)
    .map((p) => ({ ...p, rounds: p.rounds.filter((r) => r.matches.length).slice(0, 40).map((r) => ({ title: r.title ? cut(r.title, 40) : null, matches: r.matches.slice(0, 256) })) }))
  const hasBracket = !!sections && sections.some((s) => s.rounds.some((r) => r.matches.length))
  if (hasBracket || pools.length) site = host.endsWith('leamateur.pro') ? 'leamateur' : 'toornament'
  else sections = null
  const payload = { v: 1, site, url: location.href.slice(0, 500), title: cut(document.title, 120) }
  if (hasBracket) payload.sections = sections
  if (pools.length) payload.pools = pools
  if (!hasBracket && !pools.length) {
    const tokens = generic()
    if (!tokens) return { ok: false, reason: 'empty' }
    payload.tokens = tokens
  }
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const packed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  let bin = ''
  for (let i = 0; i < packed.length; i++) bin += String.fromCharCode(packed[i])
  const d = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  if (d.length > MAX_LINK) return { ok: false, reason: 'too_large' }
  return { ok: true, link: `ascend://bracket-import?d=${d}` }
})()
