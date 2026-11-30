// Showcase site (site/public served by site/serve.mjs with the production headers). node ... [port]
// FR + EN pages × 375 / 1280 / 1920: captures, axe, perf (LCP / CLS), structure, CTAs, links, images.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, '..', 'shots'); mkdirSync(shots, { recursive: true })
const port = process.argv[2] ?? '5202'
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const PAGES = [['fr-accueil', '/'], ['fr-solo', '/entrainement-solo.html'], ['fr-equipe', '/environnement-equipe.html'], ['fr-conditions', '/conditions.html'], ['fr-confidentialite', '/confidentialite.html'], ['fr-404', '/nope'],
  ['en-home', '/en/'], ['en-solo', '/en/solo-training.html'], ['en-team', '/en/team-environment.html'], ['en-terms', '/en/terms.html'], ['en-privacy', '/en/privacy.html']]
const b = await chromium.launch({ channel: 'msedge' })
const PH = /‹[^›]*›/g
const facts = []
const linkStatus = new Map()
for (const [w, h] of [[375, 812], [1280, 800], [1920, 1080]]) {
  const ctx = await b.newContext({ bypassCSP: false, viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
  for (const [name, path] of PAGES) {
    const p = await ctx.newPage(); const msgs = []
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(m.text().slice(0, 160)) })
    p.on('pageerror', (e) => msgs.push('pageerror ' + e.message.slice(0, 120)))
    p.on('requestfailed', (r) => msgs.push('failed ' + r.url().slice(0, 100)))
    p.on('response', (r) => { if (r.status() >= 400 && !/nope/.test(r.url())) msgs.push(r.status() + ' ' + r.url().slice(0, 100)) })
    await p.addInitScript(() => {
      window.__cls = 0; window.__lcp = 0
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true })
      new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) window.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    const t0 = Date.now()
    await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'load' }); await p.waitForTimeout(2000)
    const f = await p.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
      const txt = [...document.body.querySelectorAll('*')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1))
      const fonts = {}; for (const e of txt) { const f = getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, ''); fonts[f] = (fonts[f] || 0) + 1 }
      const caps = txt.filter((e) => getComputedStyle(e).textTransform === 'uppercase').length
      const h = [...document.querySelectorAll('h1,h2,h3')].map((e) => e.tagName + ':' + e.textContent.trim().replace(/\s+/g, ' ').slice(0, 60))
      const ctas = [...document.querySelectorAll('a.btn, button.btn, a[class*="btn"]')].filter(vis).map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), href: (e.getAttribute('href') || '').slice(0, 30), y: Math.round(r.top + scrollY), h: Math.round(r.height) } })
      const fold = ctas.filter((c) => c.y < innerHeight).length
      const imgs = [...document.images].map((i) => ({ src: i.currentSrc.split('/').pop(), alt: i.alt, w: i.naturalWidth, dw: Math.round(i.getBoundingClientRect().width), lazy: i.loading }))
      const videos = [...document.querySelectorAll('video')].map((v) => ({ src: (v.currentSrc || v.querySelector('source')?.src || '').split('/').pop(), autoplay: v.autoplay, muted: v.muted, controls: v.controls, poster: !!v.poster }))
      const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h && !h.startsWith('mailto:') && !h.startsWith('#'))
      const small = [...document.querySelectorAll('a,button')].filter((e) => { const r = e.getBoundingClientRect(); return vis(e) && (r.height < 24 || r.width < 24) }).map((e) => e.textContent.trim().slice(0, 20))
      const meta = { title: document.title, lang: document.documentElement.lang, desc: document.querySelector('meta[name=description]')?.content?.length ?? 0, og: !!document.querySelector('meta[property="og:image"]'), canonical: document.querySelector('link[rel=canonical]')?.href ?? null }
      const nav = [...document.querySelectorAll('header a, header button')].filter(vis).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 24) || e.getAttribute('aria-label'))
      return { meta, h, fonts, caps, ctas, fold, imgs, videos, links: [...new Set(links)], small: small.slice(0, 8), smallN: small.length, nav, scrollH: document.documentElement.scrollHeight, hOverflow: document.documentElement.scrollWidth > innerWidth + 1, todo: (document.body.innerText.match(/‹[^›]*›/g) || []), hero: (document.querySelector('main h1')?.closest('section')?.innerText || document.querySelector('h1')?.parentElement?.innerText || '').replace(/\s+/g, ' ').slice(0, 300), cls: window.__cls, lcp: Math.round(window.__lcp) }
    })
    await p.screenshot({ path: join(shots, `${name}-${w}.png`), fullPage: w !== 1920 })
    let axe = null
    if (w !== 1920) {
      await p.addScriptTag({ content: axeSrc }).catch((e) => msgs.push('axe inject: ' + e.message.slice(0, 80)))
      axe = await p.evaluate(async () => window.axe ? (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.id}/${v.impact}/${v.nodes.length}/${v.nodes[0]?.target.join(' ').slice(0, 60)}`) : ['axe blocked by CSP']).catch((e) => ['axe err ' + e.message.slice(0, 60)])
    }
    for (const l of f.links) if (!linkStatus.has(l) && !/^https?:\/\/(?!localhost)/.test(l)) linkStatus.set(l, null)
    facts.push({ name, path, w, ms: Date.now() - t0, msgs: [...new Set(msgs)], axe, ...f })
    console.log(name, w, 'h1:', f.h[0], '| ctas fold', f.fold, '/', f.ctas.length, '| caps', f.caps, '| lcp', f.lcp, 'cls', f.cls.toFixed(3), f.hOverflow ? 'HOVER' : '', msgs.length ? 'MSGS ' + msgs.length : '')
    await p.close()
  }
  await ctx.close()
}
// internal links
const ctx = await b.newContext(); const rp = await ctx.newPage()
for (const l of linkStatus.keys()) { try { const r = await rp.request.get(new URL(l, `http://localhost:${port}/`).toString()); linkStatus.set(l, r.status()) } catch (e) { linkStatus.set(l, 'ERR') } }
console.log('links', JSON.stringify(Object.fromEntries(linkStatus)))
writeFileSync(join(here, '..', '_facts-site.json'), JSON.stringify(facts, null, 1))
await b.close()
