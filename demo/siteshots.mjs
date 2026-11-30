/**
 * Site demo proof, site side (docs/contracts/site-demo.md § 6-7), on the `site-demo` preview (node demo/serve.mjs):
 *  - the home page loads nothing under /demo/ before the click (LCP unchanged), and its LCP;
 *  - the section before and after « Lancer la démo » at 1440, the frame scaled, the app inside it;
 *  - at 375 the launch control stays a link (no frame);
 *  - the weight of the demo's first load (bytes over the wire).
 *
 *   node demo/siteshots.mjs [outDir] [port]
 */
import { chromium } from 'playwright'
import path from 'node:path'

const out = process.argv[2] ?? 'docs/audits/ui-batch-29-11/site-demo'
// A port (the site-demo preview) or a full origin, such as https://localhost:5206 for Cloudflare's emulator.
const arg = process.argv[3] ?? '5204'
const origin = /^https?:/.test(arg) ? arg : `http://localhost:${arg}`
const b = await (await chromium.launch({ channel: 'msedge' })).newContext({ ignoreHTTPSErrors: true })

for (const lang of ['fr', 'en']) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  const demoBytes = { before: 0, after: 0, files: 0 }
  let clicked = false
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
  p.on('response', async (r) => {
    if (!r.url().includes('/demo/')) return
    const len = Number((await r.allHeaders())['content-length'] ?? (await r.body().catch(() => Buffer.alloc(0))).length)
    demoBytes[clicked ? 'after' : 'before'] += len
    demoBytes.files++
  })
  await p.goto(`${origin}${lang === 'en' ? '/en/' : '/'}`)
  const lcp = await p.evaluate(() => new Promise((res) => {
    new PerformanceObserver((l) => { const e = l.getEntries().at(-1); res(Math.round(e.startTime)) }).observe({ type: 'largest-contentful-paint', buffered: true })
    setTimeout(() => res(null), 3000)
  }))
  await p.locator('#demo').scrollIntoViewIfNeeded()
  await p.waitForTimeout(400)
  await p.locator('#demo').screenshot({ path: path.join(out, `site-${lang}-1440-avant.png`) })
  clicked = true
  await p.locator('[data-demo-launch]').click()
  await p.waitForTimeout(4500)
  await p.locator('#demo').screenshot({ path: path.join(out, `site-${lang}-1440-apres.png`) })
  const inFrame = await p.frameLocator('iframe.demo-frame').locator('text=/Tableau de bord|Dashboard/').first().isVisible().catch(() => false)
  console.log(JSON.stringify({ lang, lcpMs: lcp, demoBytesBeforeClick: demoBytes.before, demoKbAfterClick: Math.round(demoBytes.after / 1024), demoFiles: demoBytes.files, appInFrame: inFrame, errors: errors.slice(0, 3) }))
  await p.close()
}

// Its own context: a page opened in the 1440 context keeps that width for matchMedia.
const m = await (await b.browser().newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 } })).newPage()
await m.goto(`${origin}/`)
await m.locator('#demo').scrollIntoViewIfNeeded()
await m.locator('#demo').screenshot({ path: path.join(out, 'site-fr-375.png') })
await m.locator('[data-demo-launch]').click()
await m.waitForTimeout(2500)
console.log(JSON.stringify({ phone: true, url: m.url(), frames: await m.locator('iframe').count() }))
await b.browser().close()
