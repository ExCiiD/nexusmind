// Sidebar rev 4 shots + the glint frames: node nav-sections-shots.mjs <port> <tag>
import { chromium } from 'playwright'
const [port = '5199', tag = 'after'] = process.argv.slice(2)
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
for (const theme of ['or', 'craie']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })
  const p = await ctx.newPage()
  await p.addInitScript((th) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th) }, theme)
  await p.goto(`http://localhost:${port}/#/history`)
  await p.waitForTimeout(4000)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  await p.mouse.move(700, 400)
  await p.waitForTimeout(300)
  await p.screenshot({ path: `${out}sidebar-rev4-${tag}-${theme}.png`, clip: { x: 0, y: 0, width: 260, height: 900 } })
  if (tag === 'after') {
    // hover the second section, freeze the glint at 5 points of its 360 ms
    const sec = p.locator('.nav-section').nth(1)
    const box = await sec.boundingBox()
    await p.mouse.move(box.x + 100, box.y + box.height / 2)
    const clip = { x: 0, y: Math.max(0, box.y - 30), width: 260, height: 90 }
    for (const [i, t] of [0, 60, 120, 200, 300].entries()) {
      await p.evaluate((ms) => { for (const a of document.getAnimations()) if (a.animationName === 'nav-glint') { a.pause(); a.currentTime = ms } }, t)
      await p.screenshot({ path: `${out}sidebar-glint-${theme}-${i}.png`, clip })
    }
  }
  await ctx.close()
}
await b.close()
