/**
 * The document every page shares: head, the top bar (brand, the three sections of the home page, FR | EN,
 * "request access"), the access section with its form, and the footer with the Riot Games notice.
 * Refonte v2 (DIRECTION.md lot 7). The access form below is the one Cyber approved: restyled only, in layout.css.
 */
import { esc, tx } from '../lib/html.mjs'
import { icon } from '../lib/icons.mjs'
import { brandMark } from '../lib/mark.mjs'
import { megabytes } from '../release.mjs'
import { num } from '../lib/html.mjs'
import { PAGES, PAGE_UI } from '../copy/pages.mjs'

/** JSON that can sit inside a <script> data block: no `<`, no line separators. */
export const jsonBlock = (id, value) =>
  `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}</script>`

/** The beta access form's choices. Region codes and LoL roles read the same in both languages. */
const REGIONS = ['euw', 'eune', 'na', 'kr', 'br', 'lan', 'las', 'oce', 'tr', 'ru', 'jp', 'me', 'sea', 'tw', 'vn']
/** Same shape as RIOT_ID in cloudflare/shared/accessRequest.ts, spaces allowed around the #. */
const RIOT_ID_PATTERN = String.raw`[^#]{3,16}\s*#\s*[^#\s]{2,5}`
const ROLES = [['top', 'Top'], ['jungle', 'Jungle'], ['mid', 'Mid'], ['adc', 'ADC'], ['support', 'Support'], ['fill', 'Fill']]

/**
 * The beta access form (decision 29/11, S-2): posted to the site Worker (site/worker.ts, POST /api/access), which
 * stores it in Supabase. Works without JavaScript (the Worker answers with a short page). With it, client/main.js
 * sends it with fetch and shows the states in place. `website` is the honeypot, hidden from people and screen readers.
 */
function accessForm(c) {
  const L = c.lang
  const f = c.access.form
  const T = (s) => tx(s, L)
  const err = (name) => `<p class="field-error" id="af-${name}-error" data-error-for="${name}" hidden>${T(f.errors[name])}</p>`
  const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`
  return `<form class="access-form" action="/api/access" method="post" data-access-form>
      <input type="hidden" name="lang" value="${esc(L)}">
      <div class="hp" aria-hidden="true"><label for="af-website">Website</label><input id="af-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
      <div class="field">
        <label for="af-riot_id">${T(f.riotId)}</label>
        <input id="af-riot_id" name="riot_id" type="text" required maxlength="24" autocomplete="off" spellcheck="false" pattern="${RIOT_ID_PATTERN}" aria-describedby="af-riot_id-hint af-riot_id-error">
        <p class="field-hint" id="af-riot_id-hint">${T(f.riotIdHint)}</p>
        ${err('riot_id')}
      </div>
      <div class="field-row">
        <div class="field">
          <label for="af-region">${T(f.region)}</label>
          <select id="af-region" name="region" required aria-describedby="af-region-error"><option value="">${T(f.regionPick)}</option>${REGIONS.map((r) => option(r, r.toUpperCase())).join('')}</select>
          ${err('region')}
        </div>
        <div class="field">
          <label for="af-main_role">${T(f.role)}</label>
          <select id="af-main_role" name="main_role" required aria-describedby="af-main_role-error"><option value="">${T(f.rolePick)}</option>${ROLES.map(([v, l]) => option(v, l)).join('')}</select>
          ${err('main_role')}
        </div>
      </div>
      <fieldset class="field">
        <legend>${T(f.contactKind)}</legend>
        <div class="choice-row">
          <label class="choice"><input type="radio" name="contact_kind" value="discord" checked> ${T(f.discord)}</label>
          <label class="choice"><input type="radio" name="contact_kind" value="email"> ${T(f.email)}</label>
        </div>
        <label for="af-contact" class="sub-label">${T(f.contact)}</label>
        <input id="af-contact" name="contact" type="text" required maxlength="254" autocomplete="off" spellcheck="false" aria-describedby="af-contact-hint af-contact-error">
        <p class="field-hint" id="af-contact-hint" data-hint-discord="${T(f.contactHintDiscord)}" data-hint-email="${T(f.contactHintEmail)}">${T(f.contactHintDiscord)}</p>
        ${err('contact')}
      </fieldset>
      <div class="field">
        <label for="af-message">${T(f.message)}</label>
        <textarea id="af-message" name="message" rows="3" maxlength="1000" aria-describedby="af-message-hint af-message-error"></textarea>
        <p class="field-hint" id="af-message-hint">${T(f.messageHint)}</p>
        ${err('message')}
      </div>
      <div class="field">
        <label class="choice consent"><input type="checkbox" name="consent" value="on" required aria-describedby="af-consent-error"> <span>${T(f.consent)} <a href="${esc(c.footer.privacyHref)}">${T(f.consentLink)}</a></span></label>
        ${err('consent')}
      </div>
      <p class="form-status" role="status" aria-live="polite" data-form-status></p>
      <div class="cta-row">
        <button class="btn btn-primary" type="submit" data-label="${T(f.submit)}" data-sending="${T(f.sending)}">${T(f.submit)}</button>
        <span class="cta-note mono">${T(c.access.note)}</span>
      </div>
      <div class="form-done" data-form-done hidden tabindex="-1"><h3>${T(f.okTitle)}</h3><p>${T(f.okBody)}</p></div>
      ${jsonBlock('data-access', { invalid: T(f.invalid), rate_limited: T(f.rateLimited), unavailable: T(f.unavailable) })}
    </form>`
}

/** A section of the home page, from this page or from another one (legal pages, 404). */
const homeAnchor = (c, page, id) => (page.isHome ? `#${id}` : `${c.home}#${id}`)

function head(c, ctx, page) {
  const L = c.lang
  const abs = (p) => (ctx.siteUrl ? ctx.siteUrl + p : p)
  const links = [
    ctx.siteUrl && !page.noindex ? `<link rel="canonical" href="${esc(abs(page.path))}">` : '',
    ...Object.entries(page.alternates ?? {}).map(([hl, p]) => `<link rel="alternate" hreflang="${hl}" href="${esc(abs(p))}">`),
  ].filter(Boolean).join('\n')
  const og = page.og ? `<meta property="og:type" content="website">
<meta property="og:site_name" content="Ascend">
<meta property="og:title" content="${tx(page.og.title, L)}">
<meta property="og:description" content="${tx(page.og.description, L)}">
<meta property="og:locale" content="${L === 'fr' ? 'fr_FR' : 'en_US'}">
${ctx.siteUrl ? `<meta property="og:url" content="${esc(abs(page.path))}">\n` : ''}${ctx.assets.og ? `<meta property="og:image" content="${esc(abs(ctx.assets.og))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(abs(ctx.assets.og))}">` : ''}` : ''
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${tx(page.title, L)}</title>
<meta name="description" content="${tx(page.description, L)}">
${page.noindex || ctx.preview ? '<meta name="robots" content="noindex">' : ''}
${links}
<meta name="theme-color" content="#06080E">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${og}
<link rel="preload" href="/assets/fonts/big-shoulders-display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/sofia-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${esc(ctx.assets.css)}">
${page.jsonLd ? `<script type="application/ld+json">${JSON.stringify(page.jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
<script src="${esc(ctx.assets.js)}" defer></script>`.replace(/\n{2,}/g, '\n')
}

/** FR | EN: the current language as plain text, the other one as a link to the same page in that language. */
function langSwitch(c, page) {
  const L = c.lang
  const s = page.langSwitch
  const here = `<span class="lang-on" aria-current="true">${L.toUpperCase()}</span>`
  const there = `<a href="${esc(s.href)}" hreflang="${s.hreflang}" lang="${s.hreflang}" aria-label="${esc(s.code)}, ${tx(s.label, s.hreflang)}">${s.code}</a>`
  return `<div class="lang">${L === 'fr' ? here + there : there + here}</div>`
}

/**
 * The top bar (vitrine v3, 10/12 « bonne navbar remise »): the brand, the features, the demo, the legal texts, FR | EN,
 * « Connexion » (the web app) and the download of the current release. Folds into a menu on small screens (main.js).
 */
function topBar(c, ctx, page) {
  const L = c.lang
  const item = (href, label) => `<a href="${esc(href)}">${tx(label, L)}</a>`
  return `<header class="top" data-top>
  <div class="top-in">
    <a class="brand" href="${esc(c.home)}" aria-label="Ascend">${brandMark()}<span>Ascend</span></a>
    <nav class="top-nav" id="top-nav" aria-label="${tx(c.navbar.label, L)}">
      ${item(homeAnchor(c, page, c.features.id), c.navbar.features)}
      ${item(homeAnchor(c, page, 'demo'), c.navbar.demo)}
      ${item(homeAnchor(c, page, c.access.id), c.navbar.access)}
      ${item(c.footer.privacyHref, c.navbar.legal)}
      <a class="top-login-m" href="${esc(ctx.webApp)}">${tx(c.navbar.login, L)}</a>
    </nav>
    <div class="top-tools">
      ${langSwitch(c, page)}
      <a class="top-login" href="${esc(ctx.webApp)}">${tx(c.navbar.login, L)}</a>
      <a class="v3-btn v3-btn-gold v3-btn-sm top-cta" data-download href="${esc(ctx.urls.download)}">${tx(c.navbar.download, L)}</a>
      <button type="button" class="top-toggle" aria-controls="top-nav" aria-expanded="false" hidden>${icon.menu(18)}<span class="vh">${tx(c.navbar.menu, L)}</span></button>
    </div>
  </div>
</header>`
}

/** The access section of the home page: the beta in two sentences, the form, and the download for those who have a code. */
export function accessSection(c, ctx) {
  const L = c.lang
  const size = `${num(megabytes(ctx.release.bytes), c.locale)} ${c.download.sizeUnit}`
  return `<section class="sec access" id="${esc(c.access.id)}" aria-labelledby="h-${esc(c.access.id)}">
  <div class="wrap access-grid">
    <div class="access-text">
      <h2 id="h-${esc(c.access.id)}">${tx(c.access.title, L)}</h2>
      <p class="sec-lead">${tx(c.access.lead, L)}</p>
      <p class="cta-code">${tx(c.access.haveCode, L)} <a data-download href="${esc(ctx.urls.download)}">${tx(c.download.cta, L)}</a> <span class="ver">v<span data-version>${esc(ctx.release.version)}</span> · <span data-size>${tx(size, L)}</span></span></p>
    </div>
    ${accessForm(c)}
  </div>
</section>`
}

/** The footer (vitrine v3): brand and tagline, three columns of links, the Riot Games notice. */
function footer(c, ctx, page) {
  const L = c.lang
  const li = (href, label, attrs = '') => `<li><a href="${esc(href)}"${attrs}>${tx(label, L)}</a></li>`
  const col = (head, items) => `<div class="foot-col"><p class="foot-head">${tx(head, L)}</p><ul>${items.join('')}</ul></div>`
  return `<footer class="foot v3-foot">
  <div class="wrap">
    <div class="foot-top">
      <div class="foot-brand">
        <p class="brand" aria-hidden="true">${brandMark()}<span>Ascend</span></p>
        <p class="foot-tag">${tx(c.footer.tagline, L)} · v${esc(ctx.release.version)}</p>
      </div>
      <nav class="foot-cols" aria-label="${tx(c.footer.label, L)}">
        ${col(c.footer.product, [li(homeAnchor(c, page, c.features.id), c.navbar.features), li(homeAnchor(c, page, 'demo'), c.navbar.demo), li(ctx.urls.download, c.navbar.download, ' data-download'), li(ctx.urls.all, c.footer.releaseNotes)])}
        ${col(PAGE_UI[L].forWho, PAGES[L].map((p) => li(p.path, p.link)))}
        ${col(c.footer.help, [li(homeAnchor(c, page, c.faq.id), c.footer.questions), li(homeAnchor(c, page, c.access.id), c.navbar.access), li(ctx.webApp, c.download.webApp), li(`mailto:${ctx.contact}`, c.footer.contact)])}
        ${col(c.footer.legal, [li(c.footer.termsHref, c.footer.terms), li(c.footer.privacyHref, c.footer.privacy)])}
      </nav>
    </div>
    <p class="riot-notice" lang="en">${tx(c.footer.riot, 'en')}</p>
    ${c.footer.riotFr ? `<p class="riot-notice">${tx(c.footer.riotFr, L)}</p>` : ''}
  </div>
</footer>`
}

export function shell(c, ctx, page) {
  return `<!doctype html>
<html lang="${c.lang}">
<head>
${head(c, ctx, page)}
</head>
<body class="v3${page.bodyClass ? ` ${page.bodyClass}` : ''}">
<a class="skip" href="#main">${tx(c.skip, c.lang)}</a>
${topBar(c, ctx, page)}
<main id="main" tabindex="-1">
${page.main}
${page.hasAccess ? accessSection(c, ctx) : ''}
${page.after ?? ''}
</main>
${footer(c, ctx, page)}
${(page.data ?? []).join('\n')}
</body>
</html>
`
}
