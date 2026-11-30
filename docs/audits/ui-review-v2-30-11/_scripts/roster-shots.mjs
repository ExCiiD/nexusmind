// Roles picker (owner and coach views) + Management rows: node roster-shots.mjs [port]
import { chromium } from 'playwright'
const port = process.argv[2] ?? '5199'
const out = 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/'
const b = await chromium.launch({ channel: 'msedge' })
async function page(lang, role) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === 'fr' ? 'fr-FR' : 'en-US' })).newPage()
  await p.addInitScript(([l, r]) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l); if (r) localStorage.setItem('harness:role', r) }, [lang, role])
  return p
}
for (const [lang, role, name, target] of [['fr', null, 'owner', 'Theo'], ['fr', 'manager', 'coach', 'Theo'], ['en', null, 'owner-en', 'Theo']]) {
  const p = await page(lang, role)
  await p.goto(`http://localhost:${port}/#/team-space`)
  await p.waitForTimeout(3500)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  const row = p.locator('li', { hasText: target }).first()
  await row.scrollIntoViewIfNeeded()
  await row.locator('summary').click()
  await row.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await p.waitForTimeout(400)
  await p.screenshot({ path: out + `roster-picker-${name}.png` })
  await p.close()
}
for (const lang of ['fr', 'en']) {
  const p = await page(lang, null)
  await p.goto(`http://localhost:${port}/#/management?tab=overview`)
  await p.waitForTimeout(3500)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  const el = p.locator('table').first()
  await el.scrollIntoViewIfNeeded().catch(() => {})
  await p.screenshot({ path: out + `roster-management-${lang}.png` })
  await p.close()
}
await b.close()
