// Web app (web/), signed out: the only state reachable without a real account. node ... [port]
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const port = process.argv[2] ?? '5180'
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const b = await chromium.launch({ channel: 'msedge' })
for (const lang of ['fr', 'en']) for (const [w, h] of [[375, 812], [1280, 800]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: lang === 'fr' ? 'fr-FR' : 'en-US', ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
  const p = await ctx.newPage(); const msgs = []
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(m.text().slice(0, 140)) })
  await p.addInitScript((l) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l) }, lang)
  await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(3000)
  await p.screenshot({ path: join(here, '..', 'shots', `web-login-${lang}-${w}.png`), fullPage: true })
  const f = await p.evaluate(() => ({ lang: document.documentElement.lang, h: [...document.querySelectorAll('h1,h2')].map((e) => e.textContent.trim() + ' [' + getComputedStyle(e).textTransform + ']'), hOverflow: document.documentElement.scrollWidth > innerWidth + 1, langSwitch: !![...document.querySelectorAll('button')].find((x) => /^(FR|EN)$/.test(x.textContent.trim())), inputType: document.querySelector('input')?.type, autocomplete: document.querySelector('input')?.autocomplete }))
  // try the « invite code » and « password » switches
  await p.getByText(/invite code|code d.invitation/i).first().click().catch(() => {}); await p.waitForTimeout(300)
  await p.screenshot({ path: join(here, '..', 'shots', `web-login-invite-${lang}-${w}.png`), fullPage: true })
  await p.addScriptTag({ content: axeSrc })
  const axe = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.id}/${v.impact}/${v.nodes.length}`))
  console.log(lang, w, JSON.stringify(f), JSON.stringify(axe), JSON.stringify([...new Set(msgs)].slice(0, 4)))
  await ctx.close()
}
await b.close()
