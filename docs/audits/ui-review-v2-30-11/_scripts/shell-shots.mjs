// Sidebar (and Lobby) before/after shots: node shell-shots.mjs <port> <tag> (tag = before|after)
import { chromium } from 'playwright'
const [port = '5199', tag = 'after'] = process.argv.slice(2)
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
for (const theme of ['or', 'craie']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })
  for (const [name, hash, clip] of [['sidebar', 'history', { x: 0, y: 0, width: 260, height: 900 }], ['lobby', 'team-space', { x: 232, y: 0, width: 1208, height: 900 }]]) {
    const p = await ctx.newPage()
    await p.addInitScript((th) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th) }, theme)
    await p.goto(`http://localhost:${port}/#/${hash}`)
    await p.waitForTimeout(4000)
    await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
    if (name === 'lobby') await p.evaluate(() => document.querySelector('[data-scroll-root]')?.scrollTo(0, 420))
    await p.waitForTimeout(400)
    await p.screenshot({ path: `${out}${name}-${tag}-${theme}.png`, clip })
    await p.close()
  }
  await ctx.close()
}
await b.close()
