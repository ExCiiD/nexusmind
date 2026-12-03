// The 3 default frames in a Lobby row at 1440, Or and Craie, 0 award frames: node default-frames-shots.mjs <port>
import { chromium } from 'playwright'
const [port = '5199'] = process.argv.slice(2)
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
for (const theme of ['or']) {
  for (const frame of ['ancien', 'asiatique', 'hextech']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })
    const p = await ctx.newPage()
    await p.addInitScript(([th, fr]) => {
      window.__awards = 5
      localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th)
      localStorage.setItem('ascend_card_look', JSON.stringify({ defaultFrame: fr, background: 'topo', tintColor: '#3EC2D4', tintStrength: 0, blur: 0, light: 0 }))
    }, [theme, frame])
    await p.goto(`http://localhost:${port}/#/team-space`)
    await p.waitForTimeout(4500)
    await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
    await p.evaluate(() => document.querySelector('[data-scroll-root]')?.scrollTo(0, 300))
    await p.waitForTimeout(500)
    const n = await p.evaluate(() => document.querySelectorAll('[data-default-frame]').length)
    const vis = await p.evaluate(() => [...document.querySelectorAll('[data-award-frame]')].map((f) => { const card = f.closest('[class*="group/card"]'); const img = card.querySelector('[data-default-frame]'); const bx = f.firstElementChild.firstElementChild; const cs = getComputedStyle(bx); const c = card.getBoundingClientRect(); const i = img.getBoundingClientRect(); return [f.dataset.awardFrame, 'inside opening (px, >=0)', Math.round((i.left - (c.left + parseFloat(cs.borderLeftWidth))) * 10) / 10, Math.round((c.right - parseFloat(cs.borderRightWidth) - i.right) * 10) / 10, Math.round((c.bottom - parseFloat(cs.borderBottomWidth) - i.bottom) * 10) / 10, Math.round(i.width)] }))
    console.log(JSON.stringify(vis))
    console.log(theme, frame, 'default frames drawn:', n)
    await p.screenshot({ path: `${out}default-frame-mixed-${frame}-${theme}.png`, clip: { x: 232, y: 0, width: 1208, height: 440 } })
    await ctx.close()
  }
}
await b.close()
