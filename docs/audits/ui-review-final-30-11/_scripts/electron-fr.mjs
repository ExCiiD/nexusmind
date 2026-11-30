// Real app, FR, on the same isolated data copy: startup time over 2 launches (nothing else running) and the key screens.
// node docs/audits/ui-review-final-30-11/_scripts/electron-fr.mjs <userDataDir>
import { _electron as electron } from 'playwright'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../../..')
const ud = process.argv[2]
for (let run = 1; run <= 2; run++) {
  const t0 = Date.now()
  const app = await electron.launch({ args: [join(root, 'out/main/index.js')], cwd: root, env: { ...process.env, NEXUSMIND_USER_DATA: ud, NEXUSMIND_CLOUD_DISABLED: '1', NEXUSMIND_DB_PATH: ud + '/data/nexusmind.db' } })
  const win = await app.firstWindow(); const tWin = Date.now() - t0
  await win.waitForSelector('main h1', { timeout: 30000 }).catch(() => {}); const tH1 = Date.now() - t0
  const msgs = []; win.on('console', (m) => { if (m.type() === 'error') msgs.push(m.text().slice(0, 160)) }); win.on('pageerror', (e) => msgs.push('pageerror ' + e.message.slice(0, 160)))
  console.log(`run ${run}: window ${tWin} ms, first h1 ${tH1} ms`)
  if (run === 2) {
    await win.evaluate(() => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', 'or') })
    await win.reload(); await win.waitForTimeout(2500)
    await win.setViewportSize({ width: 1280, height: 800 }).catch(() => {})
    for (const [name, path] of [['dashboard', '/'], ['plan', '/plan'], ['history', '/history'], ['stats', '/stats'], ['mistake-lab', '/stats/mistakes'], ['profile', '/profile'], ['settings', '/settings'], ['review', '/review']]) {
      const before = msgs.length
      await win.evaluate((p) => { location.hash = '#' + p }, path); await win.waitForTimeout(1800)
      const f = await win.evaluate(() => { const t = (document.querySelector('main') || document.body).innerText.replace(/\s+/g, ' '); return { h1: document.querySelector('main h1')?.textContent?.trim(), en: (t.match(/\b(Not available yet|No number is made up|Sessions?|Reviews|Unreviewed|games?|Welcome)\b/g) || []).slice(0, 6), dates: (t.match(/\b\d{1,2}\/\d{1,2}\b|\b(Nov|Dec) \d{1,2}\b/g) || []).slice(0, 4), wl: (t.match(/\d+ ?[VW] ?· ?\d+ ?[DL]\b/g) || []).slice(0, 3), dev: (t.match(/[^.]*(pas encore fourni|n’a pas ces mesures|aucun chiffre n’est inventé|not yet provided|made up)[^.]*\./gi) || []).slice(0, 3) } })
      await win.screenshot({ path: join(here, '..', 'electron', `fr-${name}.png`) })
      console.log(name, JSON.stringify({ ...f, errs: msgs.slice(before) }))
    }
  }
  await app.close()
}
