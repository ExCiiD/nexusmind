// The 14 predefined themes on the shell and the Dashboard, in one sheet: node themes-grid.mjs [port] [out.png]
import { chromium } from 'playwright'
const [port = '5199', out = 'themes-grid.png'] = process.argv.slice(2)
const IDS = ['or', 'noir', 'graphite', 'abysse', 'marine', 'acier', 'givre', 'cuir', 'cafe', 'bronze', 'cramoisi', 'bordeaux', 'foret', 'craie']
const b = await chromium.launch({ channel: 'msedge' })
const shots = []
for (const id of IDS) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })).newPage()
  await p.addInitScript((th) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th) }, id)
  await p.goto(`http://localhost:${port}/#/`)
  await p.waitForTimeout(2800)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  shots.push({ id, data: (await p.screenshot()).toString('base64') })
  await p.close()
}
const page = await (await b.newContext({ viewport: { width: 1920, height: 1500 } })).newPage()
await page.setContent(`<body style="margin:0;background:#777;display:grid;grid-template-columns:repeat(3,640px);gap:4px">${shots.map((s) => `<figure style="margin:0;position:relative"><img src="data:image/png;base64,${s.data}" width="640"><figcaption style="position:absolute;right:8px;top:6px;color:#fff;font:700 14px sans-serif;background:#000a;padding:2px 8px">${s.id}</figcaption></figure>`).join('')}</body>`)
await page.setViewportSize({ width: 1932, height: 1700 })
await page.screenshot({ path: out, fullPage: true })
await b.close()
