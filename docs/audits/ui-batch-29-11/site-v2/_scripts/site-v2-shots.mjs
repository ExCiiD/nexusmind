// Site vitrine v2: captures FR / EN × 375 / 1280 / 1920, the mockup next to the 1440 capture, and the checks
// that prove the site kept its strengths (LCP, CLS, console, CSP, axe, fonts, redirects).
// Serves site/public with site/serve.mjs (production headers) on a free port, then stops it.
//   node docs/audits/ui-batch-29-11/site-v2/_scripts/site-v2-shots.mjs
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(here, '..')
const repo = resolve(here, '../../../../..')
mkdirSync(outDir, { recursive: true })
const port = 5298
const base = `http://localhost:${port}`
const server = spawn(process.execPath, [join(repo, 'site', 'serve.mjs'), String(port)], { stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 800))

const axeSrc = readFileSync(join(repo, 'node_modules/axe-core/axe.min.js'), 'utf8')
const report = { pages: [], redirects: [], axe: [] }
const b = await chromium.launch({ channel: 'msedge' })
try {
  for (const [w, h] of [[375, 812], [1280, 800], [1920, 1080], [1440, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
    for (const [lang, path] of [['fr', '/'], ['en', '/en/']]) {
      const p = await ctx.newPage()
      const msgs = []
      p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(m.text().slice(0, 200)) })
      p.on('pageerror', (e) => msgs.push('pageerror ' + e.message.slice(0, 160)))
      p.on('response', (r) => { if (r.status() >= 400) msgs.push(r.status() + ' ' + r.url()) })
      await p.addInitScript(() => {
        window.__cls = 0; window.__lcp = 0
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true })
        new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) window.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
      })
      const res = await p.goto(base + path, { waitUntil: 'load' })
      await p.waitForTimeout(1200)
      const f = await p.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
        const txt = [...document.body.querySelectorAll('*')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1))
        const fonts = {}
        for (const e of txt) { const f = getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, ''); fonts[f] = (fonts[f] || 0) + 1 }
        const display = txt.filter((e) => /Big Shoulders/.test(getComputedStyle(e).fontFamily)).map((e) => e.tagName + '.' + e.className)
        return {
          lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(4), height: document.documentElement.scrollHeight,
          overflowX: document.documentElement.scrollWidth > innerWidth, fonts, display,
          caps: txt.filter((e) => getComputedStyle(e).textTransform === 'uppercase').length,
          todos: document.querySelectorAll('mark.todo').length,
          version: [...document.querySelectorAll('[data-version]')].map((e) => e.textContent),
          ctaY: Math.round(document.querySelector('.hero .btn-primary').getBoundingClientRect().top + scrollY),
          exampleY: Math.round(document.querySelector('.game').getBoundingClientRect().top + scrollY),
        }
      })
      report.pages.push({ lang, width: w, csp: (res.headers()['content-security-policy'] || '').slice(0, 60) + '…', ...f, console: msgs })
      if (w !== 1440) await p.screenshot({ path: join(outDir, `${lang}-${w}.png`), fullPage: true })
      else await p.screenshot({ path: join(outDir, `_${lang}-1440.png`), fullPage: true })
      if (w === 375 || w === 1280) {
        await p.addScriptTag({ content: axeSrc }).catch(() => null) // blocked by the CSP, on purpose: see below
        const hasAxe = await p.evaluate(() => typeof window.axe !== 'undefined')
        if (!hasAxe) {
          // The real CSP blocks injected scripts; axe runs in a context that bypasses it, for the test only.
          const c2 = await b.newContext({ viewport: { width: w, height: h }, bypassCSP: true })
          const p2 = await c2.newPage()
          await p2.goto(base + path, { waitUntil: 'load' })
          await p2.addScriptTag({ content: axeSrc })
          const r = await p2.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.impact} ${v.id} ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`))
          report.axe.push({ lang, width: w, violations: r })
          await c2.close()
        }
      }
      await p.close()
    }
    await ctx.close()
  }

  // Mockup next to the 1440 capture (FR), at the same scale.
  copyFileSync(join(repo, 'docs/design/refonte-ui/v2/31-site-vitrine.png'), join(outDir, '_maquette-31.png'))
  const cmp = await b.newContext({ viewport: { width: 2960, height: 900 } })
  const cp = await cmp.newPage()
  const img = (f) => `data:image/png;base64,${readFileSync(join(outDir, f)).toString('base64')}`
  await cp.setContent(`<body style="margin:0;background:#000;display:flex;gap:80px;align-items:flex-start;font:600 28px sans-serif;color:#ddd">
    <figure style="margin:0;width:1440px"><figcaption style="padding:16px">Maquette validée (v2/31)</figcaption><img src="${img('_maquette-31.png')}" style="width:1440px;display:block"></figure>
    <figure style="margin:0;width:1440px"><figcaption style="padding:16px">Site codé, FR, 1440</figcaption><img src="${img('_fr-1440.png')}" style="width:1440px;display:block"></figure></body>`, { waitUntil: 'load' })
  await cp.screenshot({ path: join(outDir, 'compare-maquette-fr-1440.png'), fullPage: true })
  await cmp.close()

  // Old product page addresses answer a permanent redirect to the home page of their language.
  for (const from of ['/entrainement-solo', '/environnement-equipe', '/en/solo-training', '/en/team-environment', '/entrainement-solo.html']) {
    const r = await fetch(base + from, { redirect: 'manual' })
    report.redirects.push({ from, status: r.status, to: r.headers.get('location') })
  }
} finally {
  await b.close()
  server.kill()
}
writeFileSync(join(outDir, 'checks.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 1))
