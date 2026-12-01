// Lot 17 shots: dashboard on 4 palettes, Apparence gallery, editor with a warning. node themes-v4-shots.mjs <port>
import { chromium } from 'playwright'
const [port = '5199'] = process.argv.slice(2)
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
const open = async (theme, hash, extra = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: hash === 'settings' ? 1500 : 900 }, locale: 'fr-FR' })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.addInitScript(([th, ex]) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th); for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v) }, [theme, extra])
  await p.goto(`http://localhost:${port}/#/${hash}`)
  await p.waitForTimeout(3500)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  return [ctx, p]
}
for (const th of ['cendre-or', 'mocha', 'latte', 'solar-light']) {
  const [ctx, p] = await open(th, '')
  await p.screenshot({ path: `${out}theme-v4-dashboard-${th}.png` })
  await ctx.close()
}
// Apparence, a palette applied, then the custom editor with a warning (a mid-grey card)
{
  const [ctx, p] = await open('mocha', 'settings')
  const tab = p.getByText('Apparence', { exact: true }).first()
  if (await tab.count()) await tab.click()
  await p.waitForTimeout(800)
  await p.screenshot({ path: `${out}theme-v4-apparence-gallery.png` })
  await ctx.close()
}
{
  const bad = JSON.stringify({ sidebar: '#2A2A2A', ground: '#B3A8A8', text: '#808080', surface: '#B3A8A8', accent: '#C0C0C0' })
  const [ctx, p] = await open('mocha', 'settings', { ascend_custom_draft_v4: bad })
  const tab = p.getByText('Apparence', { exact: true }).first()
  if (await tab.count()) await tab.click()
  await p.waitForTimeout(500)
  await p.getByRole('radio', { name: /Le tien/ }).click()
  await p.waitForTimeout(800)
  await p.screenshot({ path: `${out}theme-v4-editor-warning.png`, fullPage: false })
  await ctx.close()
}
await b.close()
