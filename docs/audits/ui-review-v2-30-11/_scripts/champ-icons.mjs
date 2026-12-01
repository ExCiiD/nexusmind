// Champion icons instead of names, in Or and Craie, at 1440 and 375: node champ-icons.mjs [port]
import { chromium } from 'playwright'
const port = process.argv[2] ?? '5199'
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
const ROUTES = [['history', 'history'], ['dashboard', ''], ['stats', 'stats'], ['session', 'session']]
for (const [theme, w, h] of [['or', 1440, 900], ['craie', 1440, 900], ['or', 375, 812], ['craie', 375, 812]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR', ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) })
  for (const [name, hash] of ROUTES) {
    const p = await ctx.newPage()
    await p.addInitScript((th) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th) }, theme)
    await p.goto(`http://localhost:${port}/#/${hash}`)
    await p.waitForTimeout(3500)
    await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
    const imgs = await p.evaluate(() => [...document.querySelectorAll('main img[title]')].filter((i) => i.src.includes('/img/champion/')).length)
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
    console.log(`${theme} ${w} ${name}: ${imgs} champion icons${overflow ? ' H-OVERFLOW' : ''}`)
    await p.screenshot({ path: `${out}champ-${theme}-${w}-${name}.png` })
    await p.close()
  }
  await ctx.close()
}
await b.close()
