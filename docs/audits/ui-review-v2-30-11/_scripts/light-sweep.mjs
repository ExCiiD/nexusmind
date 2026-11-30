// Every key screen in a LIGHT theme: axe color-contrast per page + a screenshot. Nothing may assume a dark background.
// node light-sweep.mjs [port] [theme=givre|craie|white|red] [routeFilter]
import { chromium } from 'playwright'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, '..', 'shots'); mkdirSync(shots, { recursive: true })
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const [port = '5199', which = 'givre', only = ''] = process.argv.slice(2)
const THEMES = {
  givre: ['givre', null], craie: ['craie', null],
  white: ['custom', { base: '#FFFFFF', accent: '#1F6FEB', secondary: '#6E40C9' }],
  red: ['custom', { base: '#B3122E', accent: '#FFE08A', secondary: '#FFFFFF' }],
}
const [theme, palette] = THEMES[which]
const ROUTES = [['dashboard', ''], ['plan', 'plan'], ['session', 'session'], ['record', 'record'], ['review', 'review'], ['history', 'history'], ['stats', 'stats'], ['stats-progress', 'stats?tab=progress'], ['mistake-lab', 'stats/mistakes'],
  ['settings', 'settings'], ['lobby', 'team-space'], ['mgmt-planning', 'management?tab=planning'], ['mgmt-trials', 'management?tab=trials'], ['coach-players', 'coaching?tab=players'], ['coach-draft', 'coaching?tab=draft'], ['team-sessions', 'team-sessions'], ['profile', 'profile'], ['login', 'login']]
const b = await chromium.launch({ channel: 'msedge' })
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })
for (const [name, hash] of ROUTES.filter(([n]) => n.includes(only))) {
  const p = await ctx.newPage()
  await p.addInitScript(([th, pal]) => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr'); localStorage.setItem('ascend_color_theme', th); if (pal) localStorage.setItem('ascend_custom_theme', JSON.stringify(pal)) }, [theme, palette])
  await p.goto(`http://localhost:${port}/#/${hash}`)
  await p.waitForTimeout(3000)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"],[data-testid="auto-session-pill"]{display:none!important}' })
  await p.screenshot({ path: join(shots, `light-${which}-${name}.png`) })
  await p.addScriptTag({ content: axeSrc })
  const r = await p.evaluate(async () => {
    const res = await window.axe.run(document.body, { runOnly: ['color-contrast'], resultTypes: ['violations'] })
    const v = res.violations[0]
    return { n: v ? v.nodes.length : 0, ex: v ? v.nodes.slice(0, 4).map((n) => `${n.target.join(' ').slice(0, 60)} | ${(n.any[0]?.data?.fgColor ?? '')}/${n.any[0]?.data?.bgColor ?? ''} ${n.any[0]?.data?.contrastRatio ?? ''}`) : [] }
  }).catch(() => ({ n: -1, ex: [] }))
  console.log(`${name.padEnd(14)} ${r.n}`, r.ex.length ? '\n   ' + r.ex.join('\n   ') : '')
  await p.close()
}
await b.close()
