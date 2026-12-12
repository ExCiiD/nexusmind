/**
 * The home page, vitrine v3 (DECISIONS 10/12 « Site vitrine refait », mockup
 * docs/design/refonte-v3-mockups/vitrine-ascend-complete.html): the A S C E N D hero, then the real features of the
 * v2.0 app, each shown with a capture of the app itself (the demo build, fictional data): my plan, sessions, the
 * micro-review (Master Yi), tracking, the team and its real cards (Lobby, tournament MVP, first place, all turnable),
 * then the v2.0 demo (Viktor), the access form (shell.mjs) and the questions.
 *
 * Media: site/public/media/v3 (written by .harness/_vitrinemedia.cjs from the captures; sizes in sizes.json). The
 * two champion cut-outs are 1215 × 717 splashes at most: the page never shows them over 1 px per CSS px.
 */
import { readFileSync } from 'node:fs'
import { esc, tx } from '../lib/html.mjs'
import { demoCopy } from '../copy/demo.mjs'
import { PAGES } from '../copy/pages.mjs'

/** Links from a home section to the search-intent pages that tell more (12/12, SEO_SITE.md § 5.3). */
const more = (L, ids) => `<p class="v3-more">${PAGES[L].filter((p) => ids.includes(p.id)).map((p) => `<a href="${esc(p.path)}">${tx(p.link, L)}</a>`).join('')}</p>`

const SIZES = JSON.parse(readFileSync(new URL('../../public/media/v3/sizes.json', import.meta.url), 'utf8'))

/**
 * Text with the publisher's missing facts marked: a ‹…› segment in the copy is something the user or Back must
 * provide before the site goes online. It prints as a visible « to provide » mark, never as a claim, and build.mjs
 * refuses to build them unless asked for a draft.
 */
export const rich = (s, L) => tx(s, L)
  .replace(/‹([^›]*)›/g, '<mark class="todo">‹$1›</mark>')
  // [[words|https://…]] in the copy: a link to a source that proves the sentence (an https address only).
  .replace(/\[\[([^|\]]+)\|(https:\/\/[^\]\s]+)\]\]/g, '<a href="$2">$1</a>')

/** An image of site/public/media/v3 with its intrinsic size (no layout shift); lazy unless said otherwise. */
function img(name, alt, { cls = '', eager = false, lazy = true, sizes = null, small = null } = {}) {
  const [w, h] = SIZES[name] ?? []
  if (!w) throw new Error(`media/v3/${name}.webp is missing (node .harness/_vitrinemedia.cjs)`)
  const srcset = small && SIZES[small] ? ` srcset="/media/v3/${small}.webp ${SIZES[small][0]}w, /media/v3/${name}.webp ${w}w" sizes="${sizes}"` : ''
  return `<img${cls ? ` class="${cls}"` : ''} src="/media/v3/${name}.webp"${srcset} width="${w}" height="${h}" alt="${esc(alt)}" ${eager ? 'fetchpriority="high" ' : lazy ? 'loading="lazy" ' : ''}decoding="async">`
}
/** A capture of the app, in a framed panel. */
const screen = (name, lang, alt, sizes = '(min-width: 64rem) 46rem, 100vw') =>
  `<figure class="v3-shot">${img(`screen-${name}-${lang}`, alt, { sizes, small: `screen-${name}-${lang}-760` })}</figure>`

/** Letters spread over the width of their line (the mockup's lock-up); the readable text is the aria-label. */
const spread = (word) => [...word.toUpperCase()].map((ch) => (ch === ' ' ? '<span class="sp"></span>' : `<span>${esc(ch)}</span>`)).join('')

/**
 * The « A » of the wordmark breaks into the Ascend mark (10/12, the user: « au milieu … faire penser au logo à la fin »).
 * The mark (src/assets/brand, site/src/lib/mark.mjs) is an A cut across at mid-height: the trunk below, two shards
 * leaning out above and a small tip. On hover: two cracks run down the middle from the apex to the counter (110 ms), cutting a narrow tip, two
 * short cracks cross the legs at the mark's split height (90–220 ms), then the four pieces open a few pixels apart and
 * stay (300 ms, decelerating): the mark. Pieces are copies of the same letter cut with clip-path, shown only while
 * apart (at rest the whole letter is drawn, so no seam). No glow. Reduced motion: the mark at once.
 * Coordinates in % of the letter box (Big Shoulders 900: flat apex 25–75 %, counter opens at 15.5 % between 41 and 61 %).
 */
const A_CUT = {
  // The tip: a narrow shard from the apex's middle down to the counter (the mark's top fragment); its two sides are
  // the two middle cracks.
  v: [[42.5, 0], [46.4, 7.6], [50, 16.2], [53.8, 7.2], [57.5, 0]],
  // Where they meet the counter (the polygons below go on from there).
  mid: [[50, 16.2], [50, 16.2]],
  // Across the legs, a little higher on the inside (the mark's shards end in a slope).
  left: [[41.5, 40], [30, 41.6], [16.5, 43.6]],
  right: [[58.5, 40], [70, 41.6], [83.5, 43.6]],
}
const poly = (pts) => `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`
const A_PIECES = {
  tip: poly([[40, -6], [60, -6], ...A_CUT.v.slice().reverse()]),
  l: poly([[-12, -6], [40, -6], ...A_CUT.v.slice(1, 3), ...A_CUT.mid.slice(1), [50.4, 40], ...A_CUT.left, [-12, 43.6]]),
  r: poly([[112, -6], [60, -6], ...A_CUT.v.slice(2, 4).reverse(), ...A_CUT.mid.slice(1), [50.4, 40], ...A_CUT.right, [112, 43.6]]),
  trunk: poly([[-12, 43.6], ...A_CUT.left.slice().reverse(), [50, 40], ...A_CUT.right, [112, 43.6], [112, 112], [-12, 112]]),
}
function crackedA() {
  const Y = 1.715 // the SVG keeps the letter box's proportions (100 × 171.5), so strokes and dashes are not distorted
  const line = (cls, pts) => `<polyline class="${cls}" points="${pts.map(([x, y]) => `${x},${(y * Y).toFixed(1)}`).join(' ')}" pathLength="1"/>`
  const pieces = Object.entries(A_PIECES).map(([k, clip]) => `<span class="a-piece a-${k}" style="clip-path:${clip}" aria-hidden="true">A</span>`).join('')
  return `<span class="a-wrap"><span class="a-letter">A</span>${pieces}<svg class="a-crack" viewBox="0 0 100 171.5" preserveAspectRatio="none" focusable="false" aria-hidden="true">
      ${line('k-mid', A_CUT.v.slice(0, 3))}${line('k-v2', A_CUT.v.slice(2).reverse())}${line('k-l', A_CUT.left.slice().reverse())}${line('k-r', A_CUT.right.slice().reverse())}
    </svg></span>`
}

function hero(c, ctx) {
  const L = c.lang
  const T = (s) => tx(s, L)
  const h = c.hero
  return `<section class="v3-hero" id="top" aria-labelledby="h-hero" data-hero>
  <div class="v3-hero-in">
    <div class="v3-lockup">
      <p class="v3-mantra" aria-hidden="true"><span class="m-left" data-aura="left">${spread(h.left)}</span><span class="m-right" data-aura="right">${spread(h.right)}</span></p>
      <p class="v3-word" data-aura="center"><span class="vh">${T(h.name)}</span><span class="v3-letters" aria-hidden="true">${crackedA()}<span>S</span><span>C</span><span>E</span><span>N</span><span>D</span></span></p>
      <p class="v3-repeat" aria-hidden="true" data-aura="center">${spread(h.repeat)}</p>
      <p class="vh">${T(h.left)}, ${T(h.right)}, ${T(h.repeat)}.</p>
    </div>
    <!-- SEO (12/12, DECISIONS « H1 option B »): the H1 is the visible line under the wordmark; the wordmark (and the
         cracked A) is a paragraph, drawn exactly as before. -->
    <h1 id="h-hero" class="v3-lead">${T(h.lead)}</h1>
    <div class="v3-actions">
      <a class="v3-btn v3-btn-gold" data-download href="${esc(ctx.urls.download)}">${T(c.download.cta)}</a>
      <a class="v3-btn v3-btn-ghost" href="#${esc(demoCopy[L].id)}">${T(h.demo)}</a>
    </div>
    <p class="v3-note"><span>v<span data-version>${esc(ctx.release.version)}</span></span> · ${T(h.note)} <a href="#${esc(c.access.id)}">${T(c.navbar.access)}</a></p>
  </div>
  <div class="v3-hero-foot" aria-hidden="true"><span>${T(h.foot[0])}</span><span>${T(h.foot[1])}</span></div>
</section>`
}

/** Title in two parts: the second one in gold (the mockup's <em>). */
const title = (id, [a, b], L) => `<h2 class="v3-title" id="${id}">${tx(a, L)} <em>${tx(b, L)}</em></h2>`

/** The three real cards (.harness/_sitecards.mjs captures). Not lazy: Chromium never starts a lazy image inside a 3D-turned face. */
function cards(t, L) {
  return `<div class="v3-cards" role="group" aria-labelledby="h-cards">
        <p class="v3-cards-title" id="h-cards">${tx(t.cardsTitle, L)} <span>${tx(t.cardsHint, L)}</span></p>
        <ul class="v3-card-row">
          ${t.cards.map(([id, label, front, back], i) => {
            const [w, h] = SIZES[`card-${id}-front-${L}`]
            return `<li class="v3-card-cell" style="--i:${i}; --r:${[-14, 10, 17][i]}deg">
            <button type="button" class="v3-card" data-flip aria-pressed="false" style="--ar:${w} / ${h}">
              <span class="vh">${tx(label, L)} · ${tx(t.flip, L)}</span>
              <span class="v3-card-in">
                <span class="v3-face v3-front">${img(`card-${id}-front-${L}`, front, { lazy: false })}</span>
                <span class="v3-face v3-back">${img(`card-${id}-back-${L}`, back, { lazy: false })}</span>
              </span>
            </button>
            <span class="v3-card-label" aria-hidden="true">${tx(label, L)}</span>
          </li>`
          }).join('\n          ')}
        </ul>
      </div>`
}

export function home(c, ctx) {
  const L = c.lang
  const T = (s) => tx(s, L)
  const F = c.features
  const d = demoCopy[L]
  const href = `/demo/?lang=${L}`

  const plan = `<section class="v3-sec v3-s1" id="${esc(F.id)}" aria-labelledby="h-plan">
  <div class="v3-in v3-split">
    <div class="v3-text">
      <p class="v3-kicker">${T(F.plan.kicker)}</p>
      ${title('h-plan', F.plan.title, L)}
      <p class="v3-sec-lead">${T(F.plan.lead)}</p>
      ${more(L, ['progression'])}
    </div>
    ${screen('bilan', L, F.plan.alt)}
  </div>
</section>`

  const session = `<section class="v3-sec v3-s2" aria-labelledby="h-session">
  <div class="v3-in v3-split v3-flip">
    <div class="v3-text">
      <p class="v3-kicker">${T(F.session.kicker)}</p>
      ${title('h-session', F.session.title, L)}
      <p class="v3-sec-lead">${T(F.session.lead)}</p>
    </div>
    ${screen('session', L, F.session.alt)}
  </div>
</section>`

  // Master Yi: anchored to the section's left and bottom edges, which hide his two cut edges (the rope, the blade).
  const [yw, yh] = SIZES.yi
  const review = `<section class="v3-sec v3-s22" aria-labelledby="h-review">
  <div class="v3-champ v3-yi" aria-hidden="true">${img('yi', '', { cls: 'v3-champ-img' })}</div>
  <div class="v3-in v3-review">
    <div class="v3-text">
      <p class="v3-kicker">${T(F.review.kicker)}</p>
      ${title('h-review', F.review.title, L)}
      <p class="v3-sec-lead">${T(F.review.lead)}</p>
    </div>
    <figure class="v3-shot v3-shot-panel">${img(`screen-review-${L}`, F.review.alt)}</figure>
  </div>
</section>`.replace('<div class="v3-champ v3-yi"', `<div class="v3-champ v3-yi" style="--cw:${yw}px; --ch:${yh}px"`)

  const track = `<section class="v3-sec v3-s3" aria-labelledby="h-track">
  <div class="v3-in">
    <div class="v3-text v3-text-wide">
      <p class="v3-kicker">${T(F.track.kicker)}</p>
      ${title('h-track', F.track.title, L)}
      <p class="v3-sec-lead">${T(F.track.lead)}</p>
      ${more(L, ['progression'])}
    </div>
    <div class="v3-pair">
      <figure class="v3-shot">${img(`screen-mistakes-${L}`, F.track.labAlt, { sizes: '(min-width: 64rem) 38rem, 100vw', small: `screen-mistakes-${L}-760` })}<figcaption>${T(F.track.lab)}</figcaption></figure>
      <figure class="v3-shot">${img(`screen-habits-${L}`, F.track.habitsAlt, { sizes: '(min-width: 64rem) 38rem, 100vw', small: `screen-habits-${L}-760` })}<figcaption>${T(F.track.habits)}</figcaption></figure>
    </div>
  </div>
</section>`

  const team = `<section class="v3-sec v3-s4" aria-labelledby="h-team">
  <div class="v3-in v3-team">
    <div class="v3-split">
      <div class="v3-text">
        <p class="v3-kicker">${T(F.team.kicker)}</p>
        ${title('h-team', F.team.title, L)}
        <p class="v3-sec-lead">${T(F.team.lead)}</p>
        ${more(L, ['coaching', 'team', 'draft'])}
      </div>
      ${screen('teamfollow', L, F.team.shotAlt)}
    </div>
    ${cards(F.team, L)}
  </div>
</section>`

  // Viktor (Viktor_14, the user's pick 10/12) under the demo screen: the splash's crowd is cut away at his waist, and that
  // straight cut stands on the section's bottom edge. Text left; screen and Viktor right; one column on phones.
  const demo = `<section class="v3-sec v3-s5" id="${esc(d.id)}" aria-labelledby="h-demo">
  <div class="v3-in v3-demo">
    <div class="v3-demo-text">
      <p class="v3-kicker">${T(d.kicker)}</p>
      <h2 class="v3-title" id="h-demo">${T(d.title)}</h2>
      <p class="v3-sec-lead">${T(d.lead)}</p>
      <p class="v3-demo-foot"><a href="${esc(href)}" target="_blank" rel="noopener">${T(d.full)}</a> · ${T(d.note)}</p>
    </div>
    <div class="v3-demo-side">
      <div class="demo-stage v3-demo-stage" data-demo data-src="${esc(href)}" data-title="${esc(T(d.frameTitle))}" data-close="${esc(T(d.close))}">
        <div class="demo-face">${img(`screen-dashfull-${L}`, d.preview, { cls: 'v3-demo-preview', sizes: '(min-width: 64rem) 40rem, 100vw', small: `screen-dashfull-${L}-760` })}
          <a class="v3-btn v3-btn-gold v3-demo-go" href="${esc(href)}" data-demo-launch>${T(d.launch)}</a>
        </div>
      </div>
      <div class="v3-champ v3-viktor" aria-hidden="true" style="--cw:${SIZES.viktor[0]}px">${img('viktor', '', { cls: 'v3-champ-img' })}</div>
    </div>
  </div>
</section>`

  return { main: [hero(c, ctx), plan, session, review, track, team, demo].join('\n') }
}

/** The questions, after the access form. Answers stay visible: they are the reassurance (R57). */
export function faqSection(c) {
  const L = c.lang
  return `<section class="sec v3-faq" id="${esc(c.faq.id)}" aria-labelledby="h-faq">
  <div class="wrap">
    <h2 id="h-faq">${tx(c.faq.title, L)}</h2>
    <dl class="faq">
      ${c.faq.items.map(([q, a]) => `<div><dt>${tx(q, L)}</dt><dd>${rich(a, L)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>`
}
