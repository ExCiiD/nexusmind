// Does the public demo show Riot art (champion splash / icons)? The site brief (site/DESIGN.md § Brief 3) keeps Riot art out.
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const b = await chromium.launch({ channel: 'msedge' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const imgs = new Set()
p.on('response', (r) => { const u = r.url(); if (/\.(png|jpe?g|webp|avif)(\?|$)/i.test(u)) imgs.add(u.replace('http://localhost:5201', '')) })
await p.goto('http://localhost:5201/demo/?lang=fr'); await p.waitForTimeout(3000)
for (const h of ['#/team-space', '#/record', '#/history', '#/stats', '#/profile']) { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(2500); await p.screenshot({ path: join(here, '..', 'shots', `site-demo-${h.replace(/[#/]/g, '')}.png`) }) }
const list = [...imgs]
console.log('images', list.length, JSON.stringify(list.filter((u) => /champ|splash|loading|ddragon|cdn|tiles|centered|icon/i.test(u)).slice(0, 15)), JSON.stringify(list.slice(0, 10)))
await b.close()
