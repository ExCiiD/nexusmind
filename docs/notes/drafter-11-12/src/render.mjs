// node src/render.mjs <name> [w h]  -> PNG in docs/notes/drafter-11-12/
import { chromium } from 'playwright'
import { pathToFileURL } from 'url'
import path from 'path'
const [name, w = '1440', h = '900'] = process.argv.slice(2)
const root = path.resolve(import.meta.dirname, '..')
const b = await chromium.launch({ channel: 'msedge' })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
await p.goto(pathToFileURL(path.join(root, 'src', ((/^(5|10|12b?|13[a-j]?)-/.test(name)) ? name + '-' + w : name) + '.html')).href); await p.waitForTimeout(700)
const o = await p.evaluate(() => { const r = (s) => document.querySelector(s); const bubs = [...document.querySelectorAll('.bub')].map((b) => { const br = b.getBoundingClientRect(); const over = b.scrollHeight > b.clientHeight + 1; const hit = [...document.querySelectorAll('.pick, .gridwrap, .turn, .foot')].filter((e) => { const x = e.getBoundingClientRect(); return x.left < br.right - 1 && x.right > br.left + 1 && x.top < br.bottom - 1 && x.bottom > br.top + 1 }).length; return { over, hit } }); return { bubs: JSON.stringify(bubs), scroll: document.documentElement.scrollHeight - innerHeight, sw: document.documentElement.scrollWidth - innerWidth } })
await p.screenshot({ path: path.join(root, `${name}-${w}.png`) })
console.log(name, w, JSON.stringify(o))
await b.close()
