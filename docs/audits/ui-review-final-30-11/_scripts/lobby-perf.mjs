// Lobby cards (frames, Addicted, names above frames, Mix flame): frame times with every card burning, with and without
// a 4× CPU slowdown, plus overlaps and click-through. Uses the harness' showcase page (.harness/cadres.html).
// node docs/audits/ui-review-final-30-11/_scripts/lobby-perf.mjs [port]
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const port = process.argv[2] ?? '5199'
const b = await chromium.launch({ channel: 'msedge' })
for (const [w, h, throttle, theme] of [[1440, 900, 1, 'or'], [1440, 900, 4, 'or'], [1920, 1080, 1, 'or'], [1280, 800, 4, 'craie']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } })
  const p = await ctx.newPage(); const errs = []
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 120))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)) })
  await p.addInitScript((th) => { localStorage.setItem('ascend_color_theme', th); localStorage.setItem('nexusmind_lang', 'fr') }, theme)
  const cdp = await ctx.newCDPSession(p)
  await p.goto(`http://localhost:${port}/cadres.html`); await p.waitForTimeout(2500)
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
  const perf = await p.evaluate(() => new Promise((res) => {
    const ft = []; let last = performance.now(); let long = 0
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) long += e.duration }).observe({ type: 'longtask', buffered: false }) } catch {}
    const t0 = last
    const tick = (t) => { ft.push(t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(tick); else { ft.sort((a, b) => a - b); const avg = ft.reduce((a, b) => a + b, 0) / ft.length; res({ frames: ft.length, fps: Math.round(1000 / avg), p95: Math.round(ft[Math.floor(ft.length * 0.95)]), max: Math.round(ft.at(-1)), longTaskMs: Math.round(long) }) } }
    requestAnimationFrame(tick)
  }))
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  const layout = await p.evaluate(() => {
    const canv = [...document.querySelectorAll('canvas')].map((c) => { const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), pe: getComputedStyle(c).pointerEvents, z: getComputedStyle(c).zIndex } })
    const btns = [...document.querySelectorAll('main button, main a, main [role=button]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight })
    const blocked = btns.filter((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit && !e.contains(hit) && !hit.contains(e) }).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)).slice(0, 6)
    // names above the frames: do two name boxes overlap?
    const names = [...document.querySelectorAll('[data-testid*="card-name"], [class*="card-name"], h3')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
    let overlaps = 0; for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = names[i], c = names[j]; if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) overlaps++ }
    const tags = (document.body.innerText.match(/Addicted|Mix|Grinder|MVP/g) || []).length
    return { canvases: canv, buttons: btns.length, blocked, nameBoxes: names.length, overlaps, tags, docOverflow: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  await p.screenshot({ path: join(here, '..', 'shots', `lobby-cadres-${w}-${theme}-x${throttle}.png`) })
  console.log(`${w}x${h} ${theme} cpu×${throttle}`, JSON.stringify({ perf, layout, errs: [...new Set(errs)].slice(0, 3) }))
  await ctx.close()
}
await b.close()
