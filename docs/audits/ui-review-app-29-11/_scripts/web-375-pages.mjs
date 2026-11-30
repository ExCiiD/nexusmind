// The web app's shared pages at 375 px: the harness with the desktop sidebar hidden, which approximates web/src/WebLayout.tsx
// on a phone (no sidebar, px-[4vw]). Real signed-in web app not reachable without a production account.
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const port = process.argv[2] ?? '5199'
const PAGES = [['web-home-reviews', 'review'], ['web-mgmt-overview', 'management?tab=overview'], ['web-mgmt-planning', 'management?tab=planning'], ['web-mgmt-trials', 'management?tab=trials'],
  ['web-coach-players', 'coaching?tab=players'], ['web-coach-vod', 'coaching?tab=vod'], ['web-coach-scouting', 'coaching?tab=scouting'], ['web-team-sessions', 'team-sessions'],
  ['web-team-session', 'team-session/ev-hist-kca'], ['web-team-stats', 'team'], ['web-team', 'web-team'], ['web-lobby', 'team-space']]
const b = await chromium.launch({ channel: 'msedge' })
for (const lang of ['fr', 'en']) {
  const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, locale: lang === 'fr' ? 'fr-FR' : 'en-US', isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  for (const [name, hash] of PAGES) {
    const p = await ctx.newPage()
    await p.addInitScript((l) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l) }, lang)
    await p.goto(`http://localhost:${port}/#/${hash}`); await p.waitForTimeout(3000)
    await p.addStyleTag({ content: 'aside, nav[aria-label], [data-testid="app-sidebar"]{display:none!important} main{margin-left:0!important;padding-left:4vw!important;padding-right:4vw!important;width:100vw!important;max-width:100vw!important} [data-testid="auto-session-bubble"]{display:none!important}' })
    await p.waitForTimeout(400)
    const f = await p.evaluate(() => {
      const m = document.querySelector('main') || document.body
      const mr = m.getBoundingClientRect()
      const wide = [...m.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 2 }).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ').slice(0, 2).join('.')).slice(0, 4)
      const small = [...m.querySelectorAll('button,a,[role=tab],input,select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 32 || r.width < 32) }).length
      const total = m.querySelectorAll('button,a,[role=tab],input,select').length
      return { mainLeft: Math.round(mr.left), mainW: Math.round(mr.width), docW: document.documentElement.scrollWidth, overflowing: wide, smallTargets: `${small}/${total}` }
    })
    await p.screenshot({ path: join(here, '..', 'shots', `${name}-${lang}-375.png`), fullPage: true })
    console.log(name, lang, JSON.stringify(f))
    await p.close()
  }
  await ctx.close()
}
await b.close()
