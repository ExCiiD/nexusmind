// Lobby slots, 0 / 1 / 2 / 5 framed cards at 1440 and 1024: node lobby-slots-shots.mjs <port> <tag> (tag = before|after)
import { chromium } from 'playwright'
const [port = '5199', tag = 'after'] = process.argv.slice(2)
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
for (const width of [1440, 1024]) {
  for (const n of [0, 1, 2, 5]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 }, locale: 'fr-FR' })
    const p = await ctx.newPage()
    await p.addInitScript((k) => { window.__awards = k; localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', 'or') }, n)
    await p.goto(`http://localhost:${port}/#/team-space`)
    await p.waitForTimeout(4500)
    await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
    await p.evaluate(() => document.querySelector('[data-scroll-root]')?.scrollTo(0, 420))
    await p.waitForTimeout(500)
    // the slots' boxes, to check they are identical and equally spaced
    const geo = await p.evaluate(() => [...document.querySelectorAll('[data-slot]')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)] }))
    const cards = await p.evaluate(() => [...document.querySelectorAll('[data-slot] [class*="group/card"]')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }))
    console.log(width, n, 'slots', JSON.stringify(geo.map((g) => g.slice(1))), 'cards', JSON.stringify([...new Set(cards.map((c) => c.join('x')))]))
    const gaps = await p.evaluate(() => [...document.querySelectorAll('[data-award-frame]')].map((f) => { const card = f.closest('[class*="group/card"]'); const c = card.getBoundingClientRect(); const art = card.querySelector('button').getBoundingClientRect(); const bx = f.firstElementChild.firstElementChild; const cs = getComputedStyle(bx); const o = { l: c.left + parseFloat(cs.borderLeftWidth), r: c.right - parseFloat(cs.borderRightWidth), t: c.top + parseFloat(cs.borderTopWidth) - (c.top - bx.getBoundingClientRect().top) * 0, b: c.bottom - parseFloat(cs.borderBottomWidth) }; return [f.dataset.awardFrame, 'gap(px, <=0 = covered)', Math.round((art.left - o.l) * 10) / 10, Math.round((o.r - art.right) * 10) / 10, Math.round((art.top - o.t) * 10) / 10, Math.round((o.b - art.bottom) * 10) / 10] }))
    if (n === 5 && width === 1440) console.log(JSON.stringify(gaps))
    await p.screenshot({ path: `${out}lobby-slots-${tag}-${n}-${width}.png` })
    await ctx.close()
  }
}
await b.close()
