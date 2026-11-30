// The access form on the draft site: empty submit, invalid Riot ID, valid submit (local server has no worker: we watch the request and the message).
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const b = await chromium.launch({ channel: 'msedge' })
for (const w of [1280, 375]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) })
  const p = await ctx.newPage(); const reqs = []
  p.on('request', (r) => { if (r.method() !== 'GET') reqs.push(r.method() + ' ' + r.url()) })
  await p.goto('http://localhost:5202/#acces'); await p.waitForTimeout(1000)
  const form = p.locator('[data-access-form]')
  await form.locator('button[type=submit]').click(); await p.waitForTimeout(500)
  const s1 = await p.evaluate(() => ({ active: document.activeElement?.name || document.activeElement?.id, invalid: [...document.querySelectorAll('form [aria-invalid=true], form :invalid')].map((e) => e.name || e.id).slice(0, 6), msgs: [...document.querySelectorAll('form [role=alert], form .error, form [id$=-error]')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 5) }))
  await p.screenshot({ path: join(here, '..', 'shots', `site-form-vide-${w}.png`), fullPage: false })
  const riot = form.locator('[name=riot_id]'); await riot.fill('Kestrel')
  await form.locator('button[type=submit]').click(); await p.waitForTimeout(400)
  const s2 = await p.evaluate(() => [...document.querySelectorAll('form [role=alert], form [aria-live], form [id$=-error]')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 4))
  await riot.fill('Kestrel#EUW')
  for (const sel of await form.locator('select').all()) { const opts = await sel.locator('option').all(); if (opts.length > 1) await sel.selectOption({ index: 1 }) }
  const contact = form.locator('#af-contact'); await contact.fill('kestrel_lol')
  const cb = form.locator('[name=consent]'); if (await cb.count()) await cb.check()
  await form.locator('button[type=submit]').click(); await p.waitForTimeout(1500)
  const s3 = await p.evaluate(() => ({ status: [...document.querySelectorAll('[role=status], [aria-live]')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 4), h3: [...document.querySelectorAll('#acces h3, #access h3')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()) }))
  await p.screenshot({ path: join(here, '..', 'shots', `site-form-envoi-${w}.png`), fullPage: false })
  console.log(w, JSON.stringify({ s1, s2, s3, reqs }))
  await ctx.close()
}
await b.close()
