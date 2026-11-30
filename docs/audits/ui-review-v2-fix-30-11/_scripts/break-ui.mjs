// break-ui (30/11): worst-case and empty data on the key screens, through the same boundary as the demo data
// (the harness' window.api), wrapped at runtime by an init script. No app or harness file is changed.
// node docs/audits/ui-review-v2-30-11/_scripts/break-ui.mjs [port]
import { chromium } from 'playwright'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const port = process.argv[2] ?? '5199'
const ROUTES = [['dashboard', ''], ['history', 'history'], ['session', 'session'], ['record', 'record'], ['mistake-lab', 'stats/mistakes'], ['stats', 'stats'],
  ['profile', 'profile'], ['lobby', 'team-space'], ['trials', 'management?tab=trials'], ['team-stats', 'team'], ['coach-players', 'coaching?tab=players'], ['team-sessions', 'team-sessions']]

// Runs in the page. Plausible worst case only (Riot ID: game name ≤ 16, tag ≤ 5; real champion keys from match-v5).
function install(mode) {
  const KEYS = ['MonkeyKing', 'KogMaw', 'Nunu', 'RenataGlasc', 'AurelionSol', 'TwistedFate', 'FiddleSticks', 'Belveth', 'KSante', 'Chogath']
  const LONG_TAG = 'Mort isolée en side lane sans vision alors que le jungler adverse était montré bot 20 s avant'
  const worst = {
    getMatchHistoryWithStatus: (v) => (Array.isArray(v) ? v.map((g, i) => ({ ...g, champion: KEYS[i % KEYS.length], opponentChampion: i % 4 === 0 ? null : g.opponentChampion,
      kills: i === 1 ? 31 : g.kills, deaths: i === 1 ? 0 : g.deaths, assists: i === 1 ? 47 : g.assists, cs: i === 2 ? 0 : g.cs, duration: i === 2 ? 191 : i === 3 ? 3599 : g.duration,
      accountName: i % 2 ? 'Wiśniewska­Kowal' : 'ŁukaszŻółćGęśl', role: i % 5 === 0 ? 'UTILITY' : g.role })) : v),
    getSessionStats: (v) => (v ? { ...v, totalGames: 12847, wins: 6423, losses: 6424, avgKDA: 147.33 } : v),
    getNavBadges: (v) => ({ ...(v || {}), toReview: 1284, mistakes30d: 99999 }),
    getUser: (v) => (v ? { ...v, summonerName: 'ŁukaszŻółćGęśl', gameName: 'ŁukaszŻółćGęśl', tagLine: 'EUW99', displayName: 'Aleksandra Wiśniewska-Kowalczyk' } : v),
    getMistakeTopTags: (v) => (Array.isArray(v) ? v.map((t, i) => (i === 0 ? { ...t, label: LONG_TAG, count: 1284 } : t)) : v),
    getMistakeOccurrences: (v) => (Array.isArray(v) ? v.map((o, i) => (i % 3 === 0 ? { ...o, tagLabel: LONG_TAG, label: LONG_TAG } : o)) : v),
    trialsList: (v) => (Array.isArray(v) ? v.map((c, i) => ({ ...c, displayName: i === 0 ? 'Aleksandra Wiśniewska-Kowalczyk' : c.displayName,
      guest: c.guest ? { ...c.guest, gameName: ['ŁukaszŻółćGęśl', '페이커는신이다', 'xX_Dark_Lord_Xx', 'A'][i % 4], tagLine: ['EUW99', 'KR1', '00000', 'EUW'][i % 4] } : c.guest,
      notes: i === 0 ? 'Très bon laning, trade bien niveau 2 et 3, mais disparaît en mid game : 4 morts sur 6 games entre 18 et 25 min, toujours en side sans vision. À revoir avec le coach avant de décider.' : c.notes })) : v),
    teamGetShared: (v) => (v && v.roster ? { ...v, roster: v.roster.map((m, i) => ({ ...m, displayName: ['Aleksandra Wiśniewska-Kowalczyk', 'A', '페이커는신이다', 'xX_Dark_Lord_Xx', 'Jean-Baptiste de La Rochefoucauld'][i % 5] })) } : v),
  }
  const empty = {
    getMatchHistoryWithStatus: () => [], getMistakeOccurrences: () => [], getMistakeTopTags: () => [], trialsList: () => [], getSessionStats: () => ({ totalGames: 0, wins: 0, losses: 0, avgKDA: 0, avgCS: 0, avgVision: 0 }),
    getActiveSession: () => null, getProgressData: () => [], getStatsSnapshots: () => [], getNavBadges: () => ({ toReview: 0, mistakes30d: 0 }), collabPlayerSessions: () => [], calendarListEvents: () => [],
  }
  const table = mode === 'worst' ? worst : empty
  let real
  Object.defineProperty(window, 'api', {
    configurable: true,
    get() { return real },
    set(v) {
      real = new Proxy(v, { get(t, name) {
        const f = t[name]
        if (typeof name !== 'string' || !(name in table) || typeof f !== 'function') return f
        return async (...a) => { const r = await f(...a); return table[name](r) }
      } })
    },
  })
}

const b = await chromium.launch({ channel: 'msedge' })
for (const mode of ['worst', 'empty']) for (const lang of ['fr', 'en']) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } })
  for (const [name, hash] of ROUTES) {
    const p = await ctx.newPage(); const msgs = []
    p.on('pageerror', (e) => msgs.push('pageerror ' + e.message.slice(0, 140)))
    p.on('console', (m) => { if (m.type() === 'error' && !/404|Future Flag/.test(m.text())) msgs.push(m.text().slice(0, 140)) })
    await p.addInitScript(([l, m, src]) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('ascend_color_theme', 'or'); (0, eval)('(' + src + ')')(m) }, [lang, mode, install.toString()])
    await p.goto(`http://localhost:${port}/#/${hash}`); await p.waitForTimeout(3200)
    const f = await p.evaluate(() => {
      const m = document.querySelector('main') || document.body
      const clipped = [...m.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return r.width > 0 && e.children.length === 0 && e.textContent.trim().length > 3 && (e.scrollWidth > e.clientWidth + 2) && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' }).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 6)
      const overflowRight = [...m.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 2 }).map((e) => e.tagName.toLowerCase() + ':' + e.textContent.trim().slice(0, 30)).slice(0, 5)
      const raw = (m.innerText.match(/\b(MonkeyKing|KogMaw|RenataGlasc|AurelionSol|TwistedFate|FiddleSticks|Belveth|KSante|Chogath|UTILITY|MIDDLE|BOTTOM)\b|NaN|Infinity|undefined|null|Invalid Date|\{\{[^}]*\}\}/g) || [])
      const plural = (m.innerText.match(/\b(1|0) (parties|games|erreurs|membres|joueurs|reviews|mistakes|players)\b/g) || [])
      const bigNum = (m.innerText.match(/\b\d{5,}\b/g) || []).slice(0, 4)
      return { clipped, overflowRight, raw: [...new Set(raw)], plural: [...new Set(plural)], bigNum, docOverflow: document.documentElement.scrollWidth > innerWidth + 1, text: m.innerText.replace(/\s+/g, ' ').slice(0, 140) }
    })
    await p.screenshot({ path: join(here, '..', 'shots', `break-${mode}-${name}-${lang}.png`), fullPage: true })
    console.log(mode, lang, name, JSON.stringify({ ...f, msgs }))
    await p.close()
  }
  await ctx.close()
}
await b.close()
