/**
 * A search-intent page (12/12, docs/notes/SEO_SITE.md § 5.2): one intent (progression, coaching, team, draft), a visible
 * H1 that says it, then its sections, each with a real capture of the app (demo build, fictional data), the links to the
 * three other pages, and the access form (shell.mjs). Copy: site/src/copy/pages.mjs.
 */
import { readFileSync } from 'node:fs'
import { esc, tx } from '../lib/html.mjs'
import { PAGE_UI } from '../copy/pages.mjs'

const SIZES = {
  v3: JSON.parse(readFileSync(new URL('../../public/media/v3/sizes.json', import.meta.url), 'utf8')),
  pages: JSON.parse(readFileSync(new URL('../../public/media/pages/sizes.json', import.meta.url), 'utf8')),
  champions: JSON.parse(readFileSync(new URL('../../public/media/champions/sizes.json', import.meta.url), 'utf8')),
}

/** `v3:name` is a home page capture (media/v3/screen-name-lang), `name` one of media/pages (name-lang). */
/** The first section's capture is in view at load on wide screens and is the page's LCP (measured 12/12): loaded at once. */
function shot(ref, lang, alt, first = false) {
  const [dir, name] = ref.startsWith('v3:') ? ['v3', `screen-${ref.slice(3)}-${lang}`] : ['pages', `${ref}-${lang}`]
  const [w, h] = SIZES[dir][name] ?? []
  if (!w) throw new Error(`media/${dir}/${name}.webp is missing`)
  const small = SIZES[dir][`${name}-760`] ? ` srcset="/media/${dir}/${name}-760.webp ${SIZES[dir][`${name}-760`][0]}w, /media/${dir}/${name}.webp ${w}w" sizes="(min-width: 64rem) 44rem, 100vw"` : ''
  return `<figure class="v3-shot${w < 600 ? ' tp-narrow' : ''}"><img src="/media/${dir}/${name}.webp"${small} width="${w}" height="${h}" alt="${esc(alt)}" ${first ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></figure>`
}

export function topicPage(c, ctx, page, all) {
  const L = c.lang
  const T = (s) => tx(s, L)
  const ui = PAGE_UI[L]
  const hero = `<section class="tp-hero" aria-labelledby="h-top">
  <div class="v3-in">
    <p class="v3-kicker">${T(page.kicker)}</p>
    <h1 id="h-top">${T(page.h1)}</h1>
    <p class="tp-lead">${T(page.lead)}</p>
    <div class="v3-actions tp-actions">
      <a class="v3-btn v3-btn-gold" data-download href="${esc(ctx.urls.download)}">${T(c.download.cta)}</a>
      <a class="v3-btn v3-btn-ghost" href="${esc(c.home)}#demo">${T(ui.demo)}</a>
    </div>
    <p class="v3-note">${T(c.hero.note)} <a href="#${esc(c.access.id)}">${T(c.navbar.access)}</a></p>
  </div>
</section>`
  // A champion (12/12, the user: « bien détourés, en HD et bien fondus », « dans une vraie section de contenu »): under the
  // text of one section, in the text's own column, so it never covers text nor leaves its frame. Never in the hero (LCP);
  // lazy, decorative, its fades baked into the file (_champfinish1212.cjs).
  const [champName, champAt] = page.champion ?? []
  const champ = () => {
    const [w, h] = SIZES.champions[champName] ?? []
    if (!w) throw new Error(`media/champions/${champName}.webp is missing`)
    return `<div class="tp-champ tp-champ-${champName}" aria-hidden="true"><img src="/media/champions/${champName}.webp" width="${w}" height="${h}" alt="" loading="lazy" decoding="async"></div>`
  }
  const sections = page.sections.map(([h2, text, img, alt], i) => {
    const id = `s-${page.id}-${i + 1}`
    const body = `<div class="v3-text${img ? '' : ' v3-text-wide tp-solo'}"><h2 class="v3-title tp-title" id="${id}">${T(h2)}</h2><p class="v3-sec-lead">${T(text)}</p>${champName && champAt === i ? champ() : ''}</div>`
    return `<section class="v3-sec ${i % 2 ? 'v3-s2' : 'v3-s1'}" aria-labelledby="${id}">
  <div class="v3-in${img ? ` v3-split${i % 2 ? ' v3-flip' : ''}` : ''}">
    ${body}${img ? `\n    ${shot(img, L, alt, i === 0)}` : ''}
  </div>
</section>`
  })
  const others = all.filter((p) => p.id !== page.id)
  const more = `<section class="v3-sec v3-s3 tp-more" aria-labelledby="h-more">
  <div class="v3-in">
    <h2 class="v3-title tp-title" id="h-more">${T(ui.more)}</h2>
    <ul class="tp-links">
      ${others.map((p) => `<li><a href="${esc(p.path)}">${T(p.link)}</a><span>${T(p.description)}</span></li>`).join('\n      ')}
      <li><a href="${esc(c.home)}">${T(ui.homeLink)}</a><span>${T(ui.faqText)} <a href="${esc(c.home)}#${esc(c.faq.id)}">${T(ui.faq)}</a></span></li>
    </ul>
  </div>
</section>`
  return { main: [hero, ...sections, more].join('\n') }
}
