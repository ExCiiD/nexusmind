// Final review (30/11): the REAL app (out/, rebuilt from the working folder) on an isolated COPY of the user's data.
// NEXUSMIND_USER_DATA = a scratch folder holding an online SQLite backup of %APPDATA%/nexusmind/data/nexusmind.db and
// cloud-state.json (the real folder is only read, once, by the backup). Local mode, no sign-in (keychain not copied).
// node docs/audits/ui-review-final-30-11/_scripts/electron-run.mjs <userDataDir>
import { _electron as electron } from 'playwright'
import { writeFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, '..', 'electron');
const ud = process.argv[2]
const root = resolve(here, '../../../..')
const ROUTES = [['dashboard', '/'], ['plan', '/plan'], ['session', '/session'], ['record', '/record'], ['review', '/review'], ['history', '/history'],
  ['stats', '/stats'], ['stats-progress', '/stats?tab=progress'], ['mistake-lab', '/stats/mistakes'], ['profile', '/profile'], ['settings', '/settings'],
  ['help', '/help'], ['lobby', '/team-space'], ['team', '/team'], ['management', '/management'], ['coaching', '/coaching'], ['team-sessions', '/team-sessions'], ['assessment', '/assessment']]
const THEMES = [['or', null], ['craie', null], ['custom-white', { base: '#FFFFFF', accent: '#FFE600', secondary: '#00B7FF' }], ['custom-red', { base: '#7A0010', accent: '#FF2D2D', secondary: '#FFD60A' }]]
const report = []
const t0 = Date.now()
const app = await electron.launch({ args: [join(root, 'out/main/index.js')], cwd: root, env: { ...process.env, NEXUSMIND_USER_DATA: ud, NEXUSMIND_CLOUD_DISABLED: '1', NEXUSMIND_DB_PATH: ud + '/data/nexusmind.db', NODE_ENV: 'production' } })
const mainLog = []
app.process().stderr?.on('data', (d) => mainLog.push(String(d).slice(0, 300)))
const win = await app.firstWindow()
const tWin = Date.now() - t0
const msgs = []
win.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(`${m.type()}: ${m.text().slice(0, 200)}`) })
win.on('pageerror', (e) => msgs.push('pageerror: ' + e.message.slice(0, 200)))
await win.waitForLoadState('domcontentloaded'); await win.waitForTimeout(2500)
const tReady = Date.now() - t0
await win.setViewportSize({ width: 1280, height: 800 }).catch(() => {})
for (const [theme, custom] of THEMES) {
  await win.evaluate(([th, c]) => { if (c) { localStorage.setItem('ascend_custom_theme', JSON.stringify(c)); localStorage.setItem('ascend_color_theme', 'custom') } else localStorage.setItem('ascend_color_theme', th) }, [theme, custom])
  await win.reload(); await win.waitForTimeout(2000)
  for (const [name, path] of (theme === 'or' ? ROUTES : ROUTES.filter(([n]) => ['dashboard', 'history', 'stats', 'mistake-lab', 'settings', 'review', 'profile'].includes(n)))) {
    const before = msgs.length
    const s = Date.now()
    await win.evaluate((p) => { window.location.hash = '#' + p }, path); await win.waitForTimeout(1800)
    const f = await win.evaluate(() => {
      const m = document.querySelector('main') || document.body
      const t = m.innerText.replace(/\s+/g, ' ')
      return { h1: m.querySelector('h1')?.textContent?.trim().slice(0, 50) ?? null, text: t.slice(0, 220), ph: (t.match(/‹[^›]*›|\bundefined\b|\bNaN\b|Infinity|\{\{[^}]*\}\}|Invalid Date|\b[a-z][a-zA-Z]+\.[a-z][a-zA-Z]+\.[a-zA-Z_.]+\b/g) || []).slice(0, 6),
        errBoundary: /Something went wrong|Une erreur est survenue/i.test(t), overflow: document.documentElement.scrollWidth > innerWidth + 1, theme: document.documentElement.dataset.theme,
        sideBg: getComputedStyle(document.querySelector('aside, nav') || document.body).backgroundColor, bodyBg: getComputedStyle(document.body).backgroundColor }
    })
    await win.screenshot({ path: join(shots, `${name}-${theme}.png`) })
    report.push({ theme, name, ms: Date.now() - s, msgs: msgs.slice(before), ...f })
    console.log(theme, name, JSON.stringify({ h1: f.h1, ph: f.ph, eb: f.errBoundary, of: f.overflow, msgs: msgs.slice(before).length, text: f.text.slice(0, 90) }))
  }
}
writeFileSync(join(shots, 'report.json'), JSON.stringify({ tWin, tReady, report, mainLog: mainLog.slice(0, 60) }, null, 1))
console.log('startup window', tWin, 'ms, settled', tReady, 'ms; main stderr lines', mainLog.length)
await app.close()
