/**
 * The home page, refonte v2 (docs/design/refonte-ui/v2/31-site-vitrine.png, DIRECTION.md lot 7):
 * the promise and the annotated line of a game, how it works in three steps, what teams get,
 * then the access form (shell.mjs) and the questions every ranked player asks first.
 *
 * The annotated line is drawn here, labelled « Exemple » on the page: it is an invented game, shown the way the
 * app shows one, until a real capture of the redesigned app replaces it (revue S-1, R55).
 */
import { esc, num, tx } from '../lib/html.mjs'
import { demoSection } from './demo.mjs'

/**
 * Text with the publisher's missing facts marked: a ‹…› segment in the copy is something the user or Back must
 * provide before the site goes online (a link, a measure, a confirmation). It prints as a visible « to provide »
 * mark, never as a claim, and build.mjs refuses to build them unless asked for a draft.
 */
export const rich = (s, L) => tx(s, L)
  .replace(/‹([^›]*)›/g, '<mark class="todo">‹$1›</mark>')
  // [[words|https://…]] in the copy: a link to a source that proves the sentence (an https address only).
  .replace(/\[\[([^|\]]+)\|(https:\/\/[^\]\s]+)\]\]/g, '<a href="$2">$1</a>')

/** The example game: one gold-difference curve, three moments. Minutes on x, gold on y. */
const GAME_MIN = 24 + 31 / 60
const CURVE = [[0, 0], [2.5, 160], [5, 330], [7.5, 290], [9.2, 420], [10.4, -260], [12.5, -120], [14.67, -230], [15.6, -1350], [17.5, -1120], [19.08, -1260], [19.9, -1780], [22.2, -1660], [GAME_MIN, -2050]]
const GOLD_MAX = 900
const GOLD_MIN = -2400
/** In the order the app lists them: the costliest first. `sev` is the stored severity (3 fatale ??, 2 grave ?). */
const MOMENTS = [
  { at: '14:40', min: 14 + 40 / 60, sev: 3, cost: 1450 },
  { at: '9:12', min: 9 + 12 / 60, sev: 2, cost: 620 },
  { at: '19:05', min: 19 + 5 / 60, sev: 2, cost: 480 },
]
const GLYPH = { 3: '??', 2: '?' }
const SEV = { 3: 'fatale', 2: 'grave' }

/**
 * A severity glyph quoted in a sentence (« ?? fatale, ? grave, ?! moyenne ») keeps its colour and stays on the
 * line of its word. French typography puts a narrow space before « ? »; the glyph takes a no-break space after it.
 */
const GLYPH_CLASS = { '??': 'fatale', '?': 'grave', '?!': 'moyenne' }
const glyphs = (html) => html.replace(/[\u202F ](\?\?|\?!|\?) /g, (_, g) => ` <b class="g g-${GLYPH_CLASS[g]}">${g}</b>\u00A0`)

const W = 1000
const H = 200
const x = (min) => (min / GAME_MIN) * W
const y = (gold) => ((GOLD_MAX - gold) / (GOLD_MAX - GOLD_MIN)) * H
const pct = (min) => `${((min / GAME_MIN) * 100).toFixed(2)}%`

function example(c) {
  const L = c.lang
  const e = c.example
  const path = CURVE.map(([m, g], i) => `${i ? 'L' : 'M'}${x(m).toFixed(1)} ${y(g).toFixed(1)}`).join(' ')
  const markers = MOMENTS.map((m) => `<line x1="${x(m.min).toFixed(1)}" x2="${x(m.min).toFixed(1)}" y1="0" y2="${H}" class="mk"/>`).join('')
  const chrono = [...MOMENTS].sort((a, b) => a.min - b.min)
  const gold = (n) => `−${num(n, c.locale)}\u00A0g`
  return `<figure class="game" aria-labelledby="game-title">
      <figcaption class="game-head">
        <span id="game-title" class="game-title">${tx(e.game, L)}</span>
        <span class="game-tag">${tx(e.label, L)}</span>
      </figcaption>
      <div class="curve" aria-hidden="true">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false">
          <line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="zero"/>
          ${markers}
          <path d="${path}" class="line"/>
        </svg>
        ${chrono.map((m) => `<span class="pin pin-${SEV[m.sev]}" style="--x:${pct(m.min)}">${GLYPH[m.sev]}</span><span class="pin-at" style="--x:${pct(m.min)}">${m.at}</span>`).join('')}
      </div>
      <p class="vh">${tx(e.curveText, L)}</p>
      <ol class="moments">
        ${MOMENTS.map((m, i) => `<li class="moment">
          <span class="m-at">${m.at}</span>
          <span class="m-glyph m-${SEV[m.sev]}" aria-hidden="true">${GLYPH[m.sev]}</span><span class="vh">${tx(e.words[SEV[m.sev]], L)} :</span>
          <span class="m-fact">${tx(e.moments[i], L)}</span>
          <span class="m-cost">${gold(m.cost)}</span>
          <span class="m-clip" aria-hidden="true">${tx(e.clip, L)}</span>
        </li>`).join('\n        ')}
      </ol>
    </figure>`
}

export function home(c, ctx) {
  const L = c.lang
  const T = (s) => tx(s, L)
  const R = (s) => rich(s, L)
  const h = c.hero

  const hero = `<section class="hero" aria-labelledby="h-hero">
  <div class="wrap">
    <h1 id="h-hero">${h.title.map((s) => `<span class="ln">${T(s).replace(/(\S+-\S+)/g, '<span class="nw">$1</span>')}</span>`).join(' ')}</h1>
    <p class="hero-lead">${T(h.lead)}</p>
    <div class="hero-cta">
      <a class="btn btn-primary" href="#${esc(c.access.id)}">${T(c.navbar.access)}</a>
      <a class="hero-link" href="#${esc(c.example.id)}">${T(h.secondary)}</a>
    </div>
    <p class="hero-facts">${h.facts.map((f) => `<span>${R(f)}</span>`).join('<span aria-hidden="true"> · </span>')} <a href="#${esc(c.faq.id)}">${T(h.factsLink)}</a></p>
  </div>
</section>`

  const how = `<section class="sec sec-art sec-art--planning" id="${esc(c.how.id)}" aria-labelledby="h-how">
  <div class="wrap">
    <h2 id="h-how">${T(c.how.title)}</h2>
    <ol class="steps">
      ${c.how.steps.map(([title, text], i) => `<li><span class="step-n" aria-hidden="true">${i + 1}</span><h3>${T(title)}</h3><p>${glyphs(T(text))}</p></li>`).join('\n      ')}
    </ol>
  </div>
</section>`

  // The annotated line: one feature of the review (DECISIONS 30/11), shown on an invented game until a real capture.
  const review = `<section class="sec sec-art sec-art--revue" id="${esc(c.example.id)}" aria-labelledby="h-example">
  <div class="wrap">
    <h2 id="h-example">${T(c.example.title)}</h2>
    <p class="sec-lead">${T(c.example.lead)}</p>
    ${example(c)}
  </div>
</section>`

  // The framework for players who have never reviewed (DECISIONS 30/11).
  const method = `<section class="sec sec-art sec-art--stats" id="${esc(c.method.id)}" aria-labelledby="h-method">
  <div class="wrap narrow">
    <h2 id="h-method">${T(c.method.title)}</h2>
    <p class="sec-lead">${T(c.method.lead)}</p>
    <dl class="ledger ledger-wide">
      ${c.method.rows.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${T(v)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>`

  const teams = `<section class="sec sec-art sec-art--equipe" id="${esc(c.teams.id)}" aria-labelledby="h-teams">
  <div class="wrap narrow">
    <h2 id="h-teams">${T(c.teams.title)}</h2>
    <p class="sec-lead">${T(c.teams.lead)}</p>
    <dl class="ledger">
      ${c.teams.rows.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${T(v)}</dd></div>`).join('\n      ')}
    </dl>
    <p class="sec-more"><a href="${esc(ctx.webApp)}">${T(c.teams.webApp)}</a></p>
  </div>
</section>`

  // The real app on fictional data, opened on demand (docs/contracts/site-demo.md, DECISIONS 30/11).
  return { main: [hero, how, review, demoSection(c.lang), method, teams].join('\n') }
}

/** The questions, after the access form (mockup order). Answers stay visible: they are the reassurance (R57). */
export function faqSection(c) {
  const L = c.lang
  return `<section class="sec" id="${esc(c.faq.id)}" aria-labelledby="h-faq">
  <div class="wrap">
    <h2 id="h-faq">${tx(c.faq.title, L)}</h2>
    <dl class="faq">
      ${c.faq.items.map(([q, a]) => `<div><dt>${tx(q, L)}</dt><dd>${rich(a, L)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>`
}
