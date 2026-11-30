// The site's demo (/demo/?lang=fr|en) at 1280 and 375: errors, placeholders, overflow, what it shows.
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const b = await chromium.launch({ channel: 'msedge' })
for (const lang of ['fr', 'en']) for (const [w, h] of [[1280, 800], [375, 812]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) })
  const p = await ctx.newPage(); const errs = []
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)) })
  const t0 = Date.now(); await p.goto(`http://localhost:5201/demo/?lang=${lang}`); await p.waitForTimeout(3500)
  const f = await p.evaluate(() => { const t = document.body.innerText.replace(/\s+/g, ' '); return { title: document.title, h1: document.querySelector('h1')?.textContent?.trim(), ph: (t.match(/‹[^›]*›|\bundefined\b|\bNaN\b|\{\{[^}]*\}\}|Invalid Date/g) || []), overflow: document.documentElement.scrollWidth > innerWidth + 1, demoLabel: /démo|demo|exemple|example/i.test(t.slice(0, 600)), text: t.slice(0, 260), links: [...document.querySelectorAll('a,button')].length } })
  await p.screenshot({ path: join(here, '..', 'shots', `site-demo-${lang}-${w}.png`) })
  console.log(lang, w, Date.now() - t0, 'ms', JSON.stringify({ ...f, errs }))
  await ctx.close()
}
await b.close()
