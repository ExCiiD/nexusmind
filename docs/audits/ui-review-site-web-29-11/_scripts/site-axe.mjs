// axe on the showcase site with CSP bypassed for the test only (the real CSP blocks injected scripts, as it should).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const b = await chromium.launch({ channel: 'msedge' })
for (const w of [375, 1280]) {
  const ctx = await b.newContext({ bypassCSP: true, viewport: { width: w, height: 800 } })
  for (const path of ['/', '/entrainement-solo.html', '/environnement-equipe.html', '/conditions.html', '/en/', '/en/team-environment.html']) {
    const p = await ctx.newPage(); await p.goto('http://localhost:5202' + path); await p.waitForTimeout(1200)
    await p.addScriptTag({ content: axeSrc })
    const r = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.id}/${v.impact}/${v.nodes.length}: ${v.nodes[0]?.target.join(' ').slice(0, 70)}`))
    console.log(w, path, JSON.stringify(r))
    await p.close()
  }
  await ctx.close()
}
await b.close()
