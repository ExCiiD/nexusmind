// Site at 375: first screen, the menu, the access section; FR and EN.
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const b = await chromium.launch({ channel: 'msedge' })
for (const [lang, path] of [['fr', '/'], ['en', '/en/'], ['fr-solo', '/entrainement-solo.html']]) {
  const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const p = await ctx.newPage(); await p.goto('http://localhost:5202' + path); await p.waitForTimeout(1200)
  await p.screenshot({ path: join(here, '..', 'shots', `m-${lang}-1-premier-ecran.png`) })
  const menu = p.locator('header button').last()
  const info = { menuLabel: await menu.getAttribute('aria-label'), expanded: await menu.getAttribute('aria-expanded') }
  await menu.click(); await p.waitForTimeout(400)
  info.after = await menu.getAttribute('aria-expanded'); info.focus = await p.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30))
  await p.screenshot({ path: join(here, '..', 'shots', `m-${lang}-2-menu.png`) })
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); info.escClosed = (await menu.getAttribute('aria-expanded')) === 'false'
  const acc = p.locator('#acces, #access'); if (await acc.count()) { await acc.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: join(here, '..', 'shots', `m-${lang}-3-acces.png`) }) }
  info.heroCtaY = await p.evaluate(() => { const a = [...document.querySelectorAll('main a.btn')][0]; return a ? Math.round(a.getBoundingClientRect().top + scrollY) : null })
  console.log(lang, JSON.stringify(info))
  await ctx.close()
}
await b.close()
