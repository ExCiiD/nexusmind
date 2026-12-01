// Team session: open « Morts », click a count, the deaths behind it show. node deaths-list.mjs [port]
import { chromium } from 'playwright'
const port = process.argv[2] ?? '5199'
const b = await chromium.launch({ channel: 'msedge' })
const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fr-FR' })).newPage()
await p.addInitScript(() => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr') })
await p.goto(`http://localhost:${port}/#/team-session/ev-hist-kca`)
await p.waitForTimeout(4000)
await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
const acc = p.getByRole('button', { name: /Morts/ }).first()
console.log('accordion found:', await acc.count())
await acc.click().catch(() => {})
await p.waitForTimeout(800)
const cells = p.locator('button[title*="morts"], button[title*="Voir ces morts"]')
console.log('clickable counts:', await cells.count(), 'enabled:', await p.locator('button[title*="Voir ces morts"]:not([disabled])').count())
const first = p.locator('button[title*="Voir ces morts"]:not([disabled])').first()
if (await first.count()) { await first.scrollIntoViewIfNeeded(); await first.click(); await p.waitForTimeout(500); console.log('list rows:', await p.locator('[role=region] li').count()) }
await p.screenshot({ path: 'D:/DEV/NexusMind/NexusMind/docs/audits/ui-review-v2-30-11/shots/deaths-list.png' })
await b.close()
