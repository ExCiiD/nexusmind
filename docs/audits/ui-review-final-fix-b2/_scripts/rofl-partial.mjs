// The .rofl / CSV import card and the « partiel (replay) » badge, forced at runtime through the harness' window.api:
// (a) every game object gets partialReplay: true; (b) every game object gets a live_ matchId that ended 2 h ago (Riot never
// returned it), which is the card's trigger (src/lib/roflImportView.ts:7). FR/EN, Or and Craie. No file is changed.
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
function install(mode) {
  const walk = (v, depth = 0) => {
    if (depth > 5 || v == null || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1))
    const o = { ...v }
    if ('matchId' in o && ('gameEndAt' in o || 'kills' in o)) {
      if (mode === 'partial') o.partialReplay = true
      if (mode === 'rofl') { o.matchId = 'live_' + String(o.matchId).slice(-6); o.gameEndAt = new Date(Date.now() - 2 * 3600e3).toISOString() }
    }
    for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') o[k] = walk(o[k], depth + 1)
    return o
  }
  let real
  Object.defineProperty(window, 'api', { configurable: true, get() { return real }, set(v) {
    real = new Proxy(v, { get(t, n) { const f = t[n]; if (typeof f !== 'function' || /^on[A-Z]/.test(String(n))) return f; if (n === 'importRofl') return f || (async () => ({ ok: false, reason: 'canceled' })); return async (...a) => walk(await f(...a)) } })
  } })
}
const b = await chromium.launch({ channel: 'msedge' })
for (const [mode, hash] of [['partial', 'history'], ['partial', ''], ['rofl', 'review']]) for (const [lang, theme] of [['fr', 'or'], ['en', 'craie']]) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); const errs = []
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
  await p.addInitScript(([l, th, m, src]) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('ascend_color_theme', th); (0, eval)('(' + src + ')')(m) }, [lang, theme, mode, install.toString()])
  await p.goto(`http://localhost:5199/#/${hash}`); await p.waitForTimeout(3200)
  const f = await p.evaluate(() => ({ badges: [...document.querySelectorAll('span[title]')].filter((e) => /partiel|partial|replay/i.test(e.textContent)).map((e) => e.textContent.trim()).slice(0, 3), card: !!document.querySelector('[data-testid="rofl-import"]'), cardText: document.querySelector('[data-testid="rofl-import"]')?.innerText.replace(/\s+/g, ' ').slice(0, 200) ?? null }))
  if (f.card) { await p.locator('[data-testid="rofl-import"] button[aria-expanded]').click().catch(() => {}); await p.waitForTimeout(300) }
  await p.screenshot({ path: join(here, '..', 'shots', `${mode}-${hash || 'dashboard'}-${lang}-${theme}.png`) })
  console.log(mode, hash || 'dashboard', lang, theme, JSON.stringify({ ...f, errs }))
  await p.close()
}
await b.close()
