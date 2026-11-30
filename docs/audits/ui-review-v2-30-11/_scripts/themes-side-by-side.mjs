// The 4 themes side by side (sidebar + top of the page): node themes-side-by-side.mjs [port] [route] [out.png]
import { chromium } from 'playwright'
const [port = '5199', route = 'history', out = 'themes-side-by-side.png'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'msedge' })
const shots = []
for (const theme of ['or', 'noir', 'marine', 'foret']) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })).newPage()
  await p.addInitScript((th) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th) }, theme)
  await p.goto(`http://localhost:${port}/#/${route}`)
  await p.waitForTimeout(3000)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  shots.push({ theme, data: (await p.screenshot({ clip: { x: 0, y: 0, width: 640, height: 800 } })).toString('base64') })
  await p.close()
}
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await page.setContent(`<body style="margin:0;background:#444;display:grid;grid-template-columns:repeat(2,640px)">${shots.map((s) => `<figure style="margin:0;position:relative"><img src="data:image/png;base64,${s.data}" width="640"><figcaption style="position:absolute;left:250px;top:8px;color:#fff;font:600 13px sans-serif;background:#0008;padding:2px 6px">${s.theme}</figcaption></figure>`).join('')}</body>`)
await page.setViewportSize({ width: 1280, height: 1600 })
await page.screenshot({ path: out })
await b.close()
