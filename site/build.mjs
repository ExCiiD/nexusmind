/**
 * Builds the showcase site into site/public (the folder Cloudflare serves,
 * see wrangler.toml).
 *
 *   npm run site:build              then        npm run site:preview
 *   npm run site:build -- --draft   (builds even with ‹…› facts still to provide; never deploy a draft)
 *
 * What it does:
 *   1. reads the app's Or theme (src/index.css) to check the site palette against it;
 *   2. renders every page, bundles the browser script and the stylesheet;
 *   3. checks the result (see `verify` below) and fails loudly on any miss.
 *
 * Refonte v2 (29/11, DIRECTION.md lot 7): one home page per language. The old product pages
 * (entraînement solo, environnement d'équipe) and their app previews are gone; their addresses
 * redirect to the home page (_redirects).
 *
 * It only writes the files it owns; fonts and the favicon in site/public
 * are left alone. No dependency beyond the repo's own esbuild.
 */
import { build, transform } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { SITE_URL as CONFIG_URL, CONTACT_EMAIL } from './site.config.mjs'
import fr from './src/copy/fr.mjs'
import en from './src/copy/en.mjs'
import { isNewer } from './src/lib/version.mjs'
import { RELEASE, WEB_APP_URL, releaseUrls } from './src/release.mjs'
import { jsonBlock, shell } from './src/pages/shell.mjs'
import { faqSection, home } from './src/pages/home.mjs'
import { LEGAL, legalPage, notFoundPage } from './src/pages/legal.mjs'
import { invitePage } from './src/pages/invite.mjs'
import { ogCard } from './src/pages/og.mjs'
import { topicPage } from './src/pages/topic.mjs'
import { PAGES, PAGE_UI } from './src/copy/pages.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')
const out = path.join(here, 'public')
const cache = path.join(here, '.cache')
const read = async (file) => (await readFile(file, 'utf8')).replace(/\r\n/g, '\n')
const siteUrl = (process.env.SITE_URL ?? CONFIG_URL).replace(/\/+$/, '')
/** No public address yet: the site is a preview and asks search engines not to index it. */
const preview = !siteUrl
/** A draft may print ‹…› facts still to provide (marked on the page); a build to deploy may not. */
const draft = process.argv.includes('--draft')
const COPY = { fr, en }
const problems = []
const check = (ok, message) => { if (!ok) problems.push(message) }

/* ── 1 · The app's Or theme, the palette the site must share ────────── */

const appCss = await read(path.join(repo, 'src', 'index.css'))
const rootStart = appCss.indexOf(':root {')
if (rootStart < 0) throw new Error('theme block not found in src/index.css: :root')
const rootBody = appCss.slice(appCss.indexOf('{', rootStart) + 1, appCss.indexOf('}', rootStart))
const appTokens = Object.fromEntries([...rootBody.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)].map((m) => [m[1], m[2].toUpperCase()]))

await mkdir(cache, { recursive: true })
for (const lang of ['fr', 'en']) {
  // Source of the link-preview image; `npm run site:og` turns it into a PNG.
  await writeFile(path.join(cache, `og-${lang}.html`), ogCard(COPY[lang], pathToFileURL(path.join(out, 'assets', 'fonts')).href))
}

/* ── 2 · Assets and pages ───────────────────────────────────────────── */

const emitted = []
async function emit(rel, content) {
  const file = path.join(out, rel)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
  emitted.push([rel, Buffer.byteLength(content)])
}
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10)
/** Public address of a page file, as Cloudflare serves it: /index.html is /, /en/terms.html is /en/terms. */
const urlOf = (file) => `/${file}`.replace(/index\.html$/, '').replace(/\.html$/, '')

const cssParts = await Promise.all(['base.css', 'layout.css', 'demo.css', 'vitrine.css'].map((f) => read(path.join(here, 'src', 'styles', f))))
const css = (await transform(cssParts.join('\n'), { loader: 'css', minify: true, legalComments: 'none' })).code

const jsBundle = await build({
  entryPoints: [path.join(here, 'src', 'client', 'main.js')],
  bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2019', minify: true, legalComments: 'none', logLevel: 'warning',
})
const js = jsBundle.outputFiles[0].text

await emit('assets/site.css', css)
await emit('assets/site.js', js)

const ctxFor = (c) => ({
  siteUrl,
  preview,
  release: RELEASE,
  urls: releaseUrls(),
  webApp: WEB_APP_URL,
  contact: CONTACT_EMAIL,
  assets: {
    css: `/assets/site.css?v=${hash(css)}`,
    js: `/assets/site.js?v=${hash(js)}`,
    og: existsSync(path.join(out, 'assets', `og-${c.lang}.png`)) ? `/assets/og-${c.lang}.png` : null,
  },
})

/** Public address → file Cloudflare serves it from (/en/ is en/index.html). */
const fileOf = (p) => (p.endsWith('/') ? `${p.slice(1)}index.html` : `${p.slice(1)}.html`)
const other = (lang) => (lang === 'fr' ? en : fr)

const pages = []
for (const lang of ['fr', 'en']) {
  const c = COPY[lang]
  const ctx = ctxFor(c)
  const release = jsonBlock('data-release', { version: ctx.release.version, api: ctx.urls.api, sizeUnit: c.download.sizeUnit, locale: c.locale })
  const alt = other(lang).home
  pages.push({
    file: fileOf(c.home),
    kind: 'marketing',
    lang,
    html: shell(c, ctx, {
      path: c.home,
      title: c.meta.title,
      description: c.meta.description,
      alternates: lang === 'fr' ? { fr: c.home, en: alt, 'x-default': c.home } : { fr: alt, en: c.home, 'x-default': alt },
      og: { title: c.meta.ogTitle, description: c.meta.ogDescription },
      // SEO (12/12, docs/notes/SEO_SITE.md): the publisher, the site and the app, then the questions of the page as they
      // are printed. Facts only: no rating, no review, no user count (nothing of the kind exists yet).
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          ...(siteUrl ? [
            { '@type': 'Organization', '@id': `${siteUrl}/#org`, name: 'Ascend', url: `${siteUrl}/`, sameAs: ['https://github.com/ExCiiD/ascend'] },
            { '@type': 'WebSite', '@id': `${siteUrl}/#website`, name: 'Ascend', url: `${siteUrl}/`, inLanguage: ['fr', 'en'], publisher: { '@id': `${siteUrl}/#org` } },
          ] : []),
          {
            '@type': 'SoftwareApplication', name: 'Ascend', applicationCategory: 'GameApplication', applicationSubCategory: 'League of Legends',
            operatingSystem: 'Windows 10, Windows 11', softwareVersion: RELEASE.version, downloadUrl: ctx.urls.download, inLanguage: lang,
            ...(siteUrl ? { url: `${siteUrl}${c.home}`, publisher: { '@id': `${siteUrl}/#org` } } : {}),
            ...(siteUrl && ctx.assets.og ? { image: `${siteUrl}${ctx.assets.og}` } : {}),
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, description: c.meta.jsonLd,
          },
          {
            '@type': 'FAQPage', inLanguage: lang,
            mainEntity: c.faq.items.map(([q, a]) => ({
              '@type': 'Question', name: q,
              // The answer as the page prints it, with [[words|link]] reduced to its words.
              acceptedAnswer: { '@type': 'Answer', text: a.replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1') },
            })),
          },
        ],
      },
      isHome: true,
      hasAccess: true,
      langSwitch: { ...c.langSwitch, href: alt },
      main: home(c, ctx).main,
      after: faqSection(c),
      data: [release],
    }),
  })
}
// The four search-intent pages (12/12, docs/notes/SEO_SITE.md § 5.2), each with its pair in the other language.
for (const lang of ['fr', 'en']) {
  const c = COPY[lang]
  const ctx = ctxFor(c)
  const release = jsonBlock('data-release', { version: ctx.release.version, api: ctx.urls.api, sizeUnit: c.download.sizeUnit, locale: c.locale })
  for (const page of PAGES[lang]) {
    const twin = PAGES[lang === 'fr' ? 'en' : 'fr'].find((p) => p.id === page.id)
    const [fr, en] = lang === 'fr' ? [page.path, twin.path] : [twin.path, page.path]
    pages.push({
      file: fileOf(page.path),
      kind: 'marketing',
      lang,
      html: shell(c, ctx, {
        path: page.path,
        title: page.title,
        description: page.description,
        alternates: { fr, en, 'x-default': fr },
        og: { title: page.title, description: page.description },
        jsonLd: {
          '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, description: page.description, inLanguage: lang,
          ...(siteUrl ? { url: `${siteUrl}${page.path}`, isPartOf: { '@id': `${siteUrl}/#website` }, about: { '@type': 'SoftwareApplication', name: 'Ascend', url: `${siteUrl}${c.home}` } } : {}),
        },
        hasAccess: true,
        langSwitch: { ...c.langSwitch, href: twin.path },
        main: topicPage(c, ctx, page, PAGES[lang]).main,
        data: [release],
      }),
    })
  }
}
for (const doc of LEGAL) {
  const c = COPY[doc.lang]
  const text = await read(path.join(here, 'src', 'legal', `${doc.source}.html`))
  pages.push({ file: `${doc.path.slice(1)}.html`, kind: 'legal', lang: doc.lang, html: shell(c, ctxFor(c), legalPage(c, doc, text)) })
}
pages.push({ file: '404.html', kind: 'notfound', lang: 'fr', html: shell(fr, ctxFor(fr), notFoundPage(fr, en)) })
// 02/12/2026: the single-use invite link page (docs/prod/LIEN_INVITATION.md). Not in the sitemap (kind 'notfound'
// keeps it out), noindex; the release data lets the script point the button at the latest installer.
{
  const ctx = ctxFor(fr)
  const release = jsonBlock('data-release', { version: ctx.release.version, api: ctx.urls.api, sizeUnit: fr.download.sizeUnit, locale: fr.locale })
  pages.push({ file: 'invite.html', kind: 'notfound', lang: 'fr', html: shell(fr, ctx, { ...invitePage(fr, ctx), data: [release] }) })
}
for (const p of pages) await emit(p.file, p.html)

/* The product pages of the first site, merged into the home page by the refonte v2: their addresses (shared on
 * Discord and indexed) answer a permanent redirect to the home page of their language. Cloudflare's static assets
 * read this file; serve.mjs follows it too. Their old files are removed so nothing serves them any more. */
// 12/12 (SEO): each old address now leads to the page that took its subject over.
const GONE = [['/entrainement-solo', '/review-progression-lol'], ['/environnement-equipe', '/gestion-equipe-lol'], ['/en/solo-training', '/en/lol-review-progress-tracker'], ['/en/team-environment', '/en/lol-team-management']]
for (const [from] of GONE) await rm(path.join(out, fileOf(from)), { force: true })
await emit('_redirects', `${GONE.flatMap(([from, to]) => [`${from} ${to} 301`, `${from}.html ${to} 301`]).join('\n')}\n`)

/* Headers: a strict policy, the same as before the rebuild. The exhibits need
 * inline style attributes (bar widths, theme variables), nothing else inline.
 * A preview adds X-Robots-Tag, and robots.txt keeps allowing the crawl on
 * purpose: a crawler that may not fetch a page never reads its "noindex".
 * form-action 'self' (29/11, S-2): the beta access form posts to this site's own /api/access (site/worker.ts);
 * the script sends it there with fetch, already allowed by connect-src 'self'. */
await emit('_headers', `/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
${preview ? '  X-Robots-Tag: noindex\n' : ''}
/assets/*
  Cache-Control: public, max-age=604800

/invite
  ! Referrer-Policy
  Referrer-Policy: no-referrer
  Cache-Control: no-store
  X-Robots-Tag: noindex

/demo/*
  ! Content-Security-Policy
  ! X-Frame-Options
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  X-Frame-Options: SAMEORIGIN
  X-Robots-Tag: noindex

/demo/assets/*
  Cache-Control: public, max-age=31536000, immutable
`)
await emit('robots.txt', `User-agent: *\nAllow: /\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`)
if (siteUrl) {
  const urls = pages.filter((p) => p.kind !== 'notfound').map((p) => `  <url><loc>${siteUrl}${urlOf(p.file)}</loc></url>`)
  await emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
} else {
  await rm(path.join(out, 'sitemap.xml'), { force: true })
}

/* ── 3 · Verify ─────────────────────────────────────────────────────── */

// Both languages say the same things: same keys, same list lengths.
const shape = (v, at = '') => (Array.isArray(v) ? [`${at}[${v.length}]`, ...v.flatMap((x, i) => shape(x, `${at}.${i}`))]
  : v && typeof v === 'object' ? Object.keys(v).flatMap((k) => shape(v[k], `${at}.${k}`)) : [at])
// The search-intent pages too: same pages, same sections, in the same order.
for (const [k, v] of [['PAGES', PAGES], ['PAGE_UI', PAGE_UI]]) {
  const a = new Set(shape(v.fr)); const b = new Set(shape(v.en))
  for (const x of a) check(b.has(x), `${k}: ${x} exists in French only`)
  for (const x of b) check(a.has(x), `${k}: ${x} exists in English only`)
}
PAGES.fr.forEach((p, i) => check(PAGES.en[i].id === p.id, `PAGES: page ${i} is ${p.id} in French and ${PAGES.en[i].id} in English`))
for (const p of [...PAGES.fr, ...PAGES.en]) {
  check(p.title.length <= 62, `PAGES: ${p.path} title is ${p.title.length} characters (62 at most)`)
  check(p.description.length <= 160, `PAGES: ${p.path} description is ${p.description.length} characters (160 at most)`)
}
const frShape = new Set(shape(fr))
const enShape = new Set(shape(en))
for (const k of frShape) check(enShape.has(k), `copy: ${k} exists in French only`)
for (const k of enShape) check(frShape.has(k), `copy: ${k} exists in English only`)

// Release metadata: the numbers on the page are the ones published with the installer.
const latest = path.join(repo, 'release', 'latest.yml')
if (existsSync(latest)) {
  const yml = await read(latest)
  const field = (name) => (yml.match(new RegExp(`^${name}:\\s*(.+)$`, 'm')) ?? [])[1]?.trim()
  if (field('version') === RELEASE.version) {
    check(yml.includes(RELEASE.sha512), 'release.mjs: sha512 differs from release/latest.yml')
    check(yml.includes(`size: ${RELEASE.bytes}`), 'release.mjs: size differs from release/latest.yml')
    check(yml.includes(RELEASE.file), 'release.mjs: file name differs from release/latest.yml')
  }
}
const appVersion = JSON.parse(await read(path.join(repo, 'package.json'))).version
const versionNote = appVersion === RELEASE.version ? '' : `note: package.json is at ${appVersion}, the download button points at ${RELEASE.version} (site/src/release.mjs)`
check(isNewer('1.0.0-beta.2', '1.0.0-beta.1') && isNewer('1.0.0', '1.0.0-beta.9') && isNewer('1.0.0-beta.10', '1.0.0-beta.9') && isNewer('1.1.0-beta.1', '1.0.0')
  && !isNewer('1.0.0-beta.1', '1.0.0-beta.1') && !isNewer('0.2.0-beta.112', '1.0.0-beta.1') && !isNewer('1.0.0-beta.1', '1.0.0'), 'isNewer: version comparison is wrong')

// Contrast (WCAG 2.1) of every text/background pair the stylesheet uses.
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const siteTokens = Object.fromEntries([...cssParts[0].matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)].map((m) => [m[1], m[2].toUpperCase()]))
const texts = ['--text-hi', '--text', '--text-low', '--accent', '--fatale', '--grave', '--win']
for (const bg of ['--ground', '--surface', '--raised']) {
  for (const fg of texts) {
    check(siteTokens[fg] && siteTokens[bg], `contrast: unknown token in ${fg} / ${bg}`)
    if (siteTokens[fg] && siteTokens[bg]) check(contrast(siteTokens[fg], siteTokens[bg]) >= 4.5, `contrast: ${fg} on ${bg} is ${contrast(siteTokens[fg], siteTokens[bg]).toFixed(2)}:1 (needs 4.5:1)`)
  }
}
check(contrast(siteTokens['--on-accent'], siteTokens['--accent']) >= 4.5, 'contrast: --on-accent on --accent is under 4.5:1')
// The site wears the app's Or theme (decision 29/11, « aligne »): the same values, token for token.
const SHARED = ['--ground', '--surface', '--raised', '--rule', '--rule-strong', '--field', '--text-low', '--text', '--text-hi', '--accent', '--on-accent', '--fatale', '--grave', '--win']
for (const t of SHARED) check(appTokens[t] && siteTokens[t] === appTokens[t], `tokens: ${t} is ${siteTokens[t]} on the site and ${appTokens[t]} in the app's Or theme (src/index.css)`)
check(siteTokens['--accent'] === '#F3DE8C', 'tokens: the accent is no longer the v2 Or #F3DE8C')

// Vitrine v3 (DECISIONS 10/12, « refait d'après vitrine-ascend-complete.html »): the mockup's obsidian and gold, with its
// gradients and shadows, replaces the flat v2 rule. The v3 palette (body.v3 in vitrine.css) must keep its text readable.
const v3Body = cssParts[3].slice(cssParts[3].indexOf('body.v3 {'), cssParts[3].indexOf('}', cssParts[3].indexOf('body.v3 {')))
const v3 = Object.fromEntries([...v3Body.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)].map((m) => [m[1], m[2].toUpperCase()]))
for (const bg of ['--ground', '--surface', '--raised']) for (const fg of ['--text-hi', '--text', '--text-low', '--accent', '--gold']) {
  check(v3[fg] && v3[bg], `v3 contrast: unknown token in ${fg} / ${bg}`)
  if (v3[fg] && v3[bg]) check(contrast(v3[fg], v3[bg]) >= 4.5, `v3 contrast: ${fg} on ${bg} is ${contrast(v3[fg], v3[bg]).toFixed(2)}:1 (needs 4.5:1)`)
}
check(v3['--on-accent'] && contrast(v3['--on-accent'], v3['--accent']) >= 4.5, 'v3 contrast: --on-accent on --accent is under 4.5:1')

const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
/** What a visitor reads on arrival: markup and data blocks removed. */
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')
/** Everything a visitor can end up reading, including what the script prints after an interaction. */
const everything = (html) => html.replace(/<[^>]+>/g, ' ')
/** Bracketed placeholders a visitor would read, such as "[PUBLISHER NAME]". */
const bracketed = (html) => text(html).match(/\[[^\]]{2,}\]/g) ?? []
/** Facts still to provide (‹…› in the copy), marked on the page. */
const todos = (html) => [...html.matchAll(/<mark class="todo">([^<]*)<\/mark>/g)].map((m) => m[1])
const known = new Set(pages.map((p) => urlOf(p.file)))
for (const p of pages) {
  const where = p.file
  const all = ids(p.html)
  for (const id of new Set(all)) check(all.filter((x) => x === id).length === 1, `${where}: duplicate id "${id}"`)
  for (const m of p.html.matchAll(/\shref="#([^"]+)"/g)) check(all.includes(m[1]), `${where}: link to #${m[1]} leads nowhere`)
  for (const m of p.html.matchAll(/\s(?:href|src|poster)="(\/[^"#?]*)(?:\?[^"#]*)?(#[^"]*)?"/g)) {
    const target = m[1]
    check(known.has(target) || existsSync(path.join(out, target)), `${where}: ${target} does not exist`)
    check(!target.endsWith('.html'), `${where}: ${target} is served through a redirect, link to ${urlOf(target.slice(1))} instead`)
    if (m[2] && known.has(target)) {
      const dest = pages.find((q) => urlOf(q.file) === target)
      check(ids(dest.html).includes(m[2].slice(1)), `${where}: ${target}${m[2]} leads nowhere`)
    }
  }
  const noindex = p.html.includes('<meta name="robots" content="noindex">')
  check(noindex === (preview || p.kind === 'notfound'), `${where}: ${noindex ? 'is marked noindex although the site has a public address' : 'is not marked noindex although no public address is set'}`)
  check((p.html.match(/<h1[\s>]/g) ?? []).length === 1, `${where}: expected exactly one h1`)
  check(/Ascend isn[’']t endorsed by Riot Games/.test(p.html), `${where}: the Riot Games notice is missing`)
  check(!/\p{Extended_Pictographic}/u.test(everything(p.html)), `${where}: contains an emoji or pictograph`)
  check(!/[dl]['’]trade/i.test(p.html), `${where}: French elision glitch (d'trade / l'trade)`)
  check(!/\{\{|\}\}|undefined|\bNaN\b|\[object /.test(text(p.html)), `${where}: an unfilled slot or a stray value is printed`)
  check((text(p.html).match(/‹/g) ?? []).length === todos(p.html).length, `${where}: a ‹…› fact is printed without its « to provide » mark`)
  // A legal page may wait for the publisher's details while the site is a preview, never once it is public.
  if (p.kind === 'legal' && !preview) {
    const left = bracketed(p.html)
    check(!left.length, `${where}: ${left.length} bracketed placeholder${left.length > 1 ? 's' : ''} left (${left.join(', ')}); complete the legal pages before giving the site a public address`)
  }
  if (p.kind === 'marketing') {
    check(!bracketed(p.html).length, `${where}: a bracketed placeholder is printed on a marketing page`)
    // Riot policy: no official rank names, no place names from the game's universe.
    const prose = everything(p.html)
    const rank = prose.match(/\b(iron|bronze|silver|platinum|emerald|diamond|grandmaster|challenger|argent|platine|émeraude|diamant)\b/i) ?? prose.match(/\b(Gold|Master|Maître|Fer)\b/)
    check(!rank, `${where}: official rank name printed: "${rank?.[0]}"`)
    // Claims the Chief ruled out (30/11): never an approval by Riot, never « Vanguard-safe », never « zéro impact ».
    const banned = prose.replace(/n[’']est pas approuvé par Riot/g, '').match(/approuvé par Riot|approved by Riot|endorsed by Riot Games(?! and)|vanguard[- ]safe|z[ée]ro impact/i)
    check(!banned, `${where}: claim not allowed: "${banned?.[0]}"`)
    const place = p.html.match(/\b(hextech|piltover|noxus|ionia|shurima|freljord|zaun|demacia|runeterra)\b/i)
    check(!place, `${where}: universe name in the page source: "${place?.[0]}"`)
  }
}
const placeholders = pages.filter((p) => p.kind === 'legal').map((p) => [p.file, bracketed(p.html).length]).filter(([, n]) => n)
const toProvide = pages.flatMap((p) => todos(p.html).map((t) => `${p.file}: ${t}`))
check(draft || !toProvide.length, `${toProvide.length} fact${toProvide.length > 1 ? 's' : ''} still to provide before the site can go online (or build with --draft for a preview):\n${toProvide.map((t) => `      ${t}`).join('\n')}`)

if (problems.length) {
  console.error(`\nSite build failed, ${problems.length} problem${problems.length > 1 ? 's' : ''}:\n${problems.map((x) => `  - ${x}`).join('\n')}\n`)
  process.exit(1)
}

const kb = (n) => `${(n / 1024).toFixed(1)} kB`
console.log(`Ascend site built in ${path.relative(repo, out)}${siteUrl ? ` for ${siteUrl}` : ' (preview: no public address set, so no canonical link, no sitemap, and every page asks not to be indexed)'}`)
for (const [rel, bytes] of emitted) console.log(`  ${rel.padEnd(26)} ${kb(bytes).padStart(9)}`)
console.log(`  download → ${releaseUrls().download}`)
console.log(placeholders.length
  ? `  legal placeholders still to fill by the publisher → ${placeholders.map(([file, n]) => `${file}: ${n}`).join(', ')}`
  : '  legal pages → no placeholder left')
if (toProvide.length) console.log(`  DRAFT: ${toProvide.length} fact(s) still to provide, marked on the page; do not deploy this build:\n${toProvide.map((t) => `    ${t}`).join('\n')}`)
if (versionNote) console.log(`  ${versionNote}`)
for (const f of ['assets/fonts/big-shoulders-display.woff2', 'assets/fonts/sofia-sans-latin.woff2', 'assets/fonts/sofia-sans-latin-ext.woff2', 'assets/fonts/sofia-sans-condensed-latin.woff2', 'assets/fonts/sofia-sans-condensed-latin-ext.woff2', 'favicon.svg']) {
  if (!(await stat(path.join(out, f)).catch(() => null))) { console.error(`missing static file: ${f}`); process.exit(1) }
}
