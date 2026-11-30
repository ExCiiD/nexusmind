// Is the MVP flame the WebGL shader (canvas) on the cards? node flame-check.mjs [port] [route]
import { chromium } from 'playwright'
const [port = '5199', route = 'team-space'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'msedge' })
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
await p.goto(`http://localhost:${port}/#/${route}`)
await p.waitForTimeout(4000)
console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('[data-flame]')].map((e) => ({ tier: e.dataset.flame, canvas: e.querySelectorAll('canvas').length, divs: e.children.length })))))
await b.close()
