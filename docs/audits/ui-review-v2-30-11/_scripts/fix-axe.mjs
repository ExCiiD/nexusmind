// Targeted axe pass (V-6, V-8): lists the nodes of button-name / label / aria-allowed-attr / nested-interactive. node fix-axe.mjs [port] [routeFilter]
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const port = process.argv[2] ?? '5199'
const only = process.argv[3] ?? ''
const ROUTES = [['lobby','team-space'],['profile','profile'],['mgmt-planning','management?tab=planning'],['coach-draft','coaching?tab=draft'],['coach-scouting','coaching?tab=scouting'],['team-stats','team']]
const b = await chromium.launch({ channel: 'msedge' })
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })
for (const [name, hash] of ROUTES.filter(([n]) => n.includes(only))) {
  const p = await ctx.newPage()
  const errs = []
  p.on('console', (m) => { if (m.type() === 'error' && /validateDOMNesting|same key/.test(m.text())) errs.push(m.text().slice(0, 140)) })
  await p.addInitScript(() => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr') })
  await p.goto(`http://localhost:${port}/#/${hash}`)
  await p.waitForTimeout(2500)
  await p.addScriptTag({ content: axeSrc })
  const res = await p.evaluate(async () => {
    const r = await window.axe.run(document.querySelector('main') ? { include: [['main']] } : document, { runOnly: ['label-content-name-mismatch','aria-prohibited-attr','color-contrast','scrollable-region-focusable','svg-img-alt','nested-interactive','label-title-only'], resultTypes: ['violations'] })
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => { let el = null; try { el = document.querySelector(n.target[n.target.length - 1]) } catch {} ; return el ? `${el.outerHTML.slice(0, 260)} ‖ in: ${(el.parentElement?.parentElement?.innerText || '').replace(/s+/g, ' ').slice(0, 70)} ‖ svg:${el.querySelector('svg')?.getAttribute('class') ?? ''}` : n.html.slice(0, 200) }) }))
  })
  console.log(`\n## ${name}: ${res.reduce((a, v) => a + v.nodes.length, 0)} nodes`, errs.length ? errs : '')
  for (const v of res) { console.log(' ', v.id, v.impact, v.nodes.length); v.nodes.slice(0, 8).forEach((n) => console.log('     ', n)) }
  await p.close()
}
await b.close()
