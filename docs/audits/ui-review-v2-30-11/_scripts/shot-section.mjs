// Screenshot of one section by its heading id or text: node shot-section.mjs <port> <route> <selector> <out.png> [lang]
import { chromium } from 'playwright'
const [port = '5199', route = 'stats', sel = '#ss-pool', out = 'section.png', lang = 'fr'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'msedge' })
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === 'fr' ? 'fr-FR' : 'en-US' })).newPage()
await p.addInitScript((l) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l) }, lang)
await p.goto(`http://localhost:${port}/#/${route}`)
await p.waitForTimeout(3500)
const el = p.locator(sel).first()
await el.scrollIntoViewIfNeeded()
await p.evaluate((s) => { const e = document.querySelector(s); e?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -10) }, sel)
await p.waitForTimeout(500)
await p.screenshot({ path: out })
await b.close()
