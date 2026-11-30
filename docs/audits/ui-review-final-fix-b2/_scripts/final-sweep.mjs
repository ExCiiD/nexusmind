// Final review sweep (30/11, themes v3) — from the v2 sweep, from the 29/11 sweep: + themes, + web harness (web.html), + placeholder detector. node docs/audits/ui-review-app-29-11/_scripts/app-sweep.mjs [port] [matrix]
// matrix: desktop (fr/en × 1280/1920) | mobile (fr/en × 375) | one route substring to rerun.
// Saves PNGs in ../shots/ and facts in ../_facts-<matrix>.json.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const shots = join(here, '..', 'shots'); mkdirSync(shots, { recursive: true })
const port = process.argv[2] ?? '5199'
const matrix = process.argv[3] ?? 'desktop'
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')

export const ROUTES = [
  ['dashboard', ''], ['plan', 'plan'], ['session', 'session'], ['record', 'record'], ['player', 'record/rec-kaisa'],
  ['review', 'review'], ['history', 'history'], ['solo-sheet', 'history/session/__PAST__/stats'],
  ['stats', 'stats'], ['stats-progress', 'stats?tab=progress'], ['mistake-lab', 'stats/mistakes'], ['assessment', 'assessment'],
  ['profile', 'profile'], ['settings', 'settings'], ['appearance', 'appearance'], ['help', 'help'],
  ['lobby', 'team-space'], ['team-stats', 'team'], ['team-stats-flex', 'team?tab=stats'], ['team-objectives', 'team?tab=objectives'],
  ['team-sessions', 'team-sessions'], ['team-session', 'team-session/ev-hist-kca'], ['player-sheet', 'team-session/ev-hist-kca/player/u-mid'],
  ['mgmt-overview', 'management?tab=overview'], ['mgmt-planning', 'management?tab=planning'], ['mgmt-wellbeing', 'management?tab=wellbeing'],
  ['mgmt-ops', 'management?tab=teamOps'], ['mgmt-trials', 'management?tab=trials'], ['mgmt-groups', 'management?tab=groups'],
  ['coach-vod', 'coaching?tab=vod'], ['coach-players', 'coaching?tab=players'], ['coach-pool', 'coaching?tab=pool'],
  ['coach-draft', 'coaching?tab=draft'], ['coach-scouting', 'coaching?tab=scouting'], ['coach-reports', 'coaching?tab=reports'],
  ['analyst-dossier', 'analyst/dossier'], ['external-reviews', 'external-reviews'], ['login', 'login'], ['web-team', 'web-team'],
  ['notifications', 'bubbles'], ['onboarding', 'onboarding'], ['login-web', 'login-web'], ['coaching-players-v2', 'coaching-players'],
]
export const WEB = [['w-home', ''], ['w-reviews', 'reviews'], ['w-mgmt', 'management'], ['w-mgmt-planning', 'management?tab=planning'], ['w-coaching', 'coaching'], ['w-team-sessions', 'team-sessions'], ['w-team-session', 'team-session/ev-hist-kca'], ['w-team', 'team'], ['w-team-stats', 'team-stats'], ['w-account', 'account'], ['w-login', 'login']]

const b = await chromium.launch({ channel: 'msedge' })
const facts = []
const T = (l, w, h, th = 'or') => [l, w, h, th]
const combos = matrix === 'web' ? [T('fr', 1440, 900), T('en', 1440, 900), T('fr', 375, 812), T('en', 375, 812)] : matrix === 'themes' ? [T('fr', 1280, 800, 'craie'), T('fr', 1280, 800, 'custom-white'), T('fr', 1280, 800, 'custom-red'), T('en', 1280, 800, 'givre')] : matrix === 'desktop' ? [T('fr', 1280, 800), T('en', 1280, 800), T('fr', 1920, 1080), T('en', 1920, 1080)] : [T('fr', 1280, 800)]
const base = matrix === 'web' ? 'web.html' : ''
const allRoutes = matrix === 'web' ? WEB : ['desktop', 'themes'].includes(matrix) ? ROUTES : ROUTES.filter(([n]) => n.includes(matrix))
// B-2 fix proof (30/11): 4th argument = comma-separated route names to keep (web routes too).
const only = process.argv[4]?.split(',')
const routes = only ? [...ROUTES, ...WEB].filter(([n]) => only.includes(n)) : allRoutes

for (const [lang, w, h, theme] of combos) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: lang === 'fr' ? 'fr-FR' : 'en-US', ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
  for (const [name, hash] of routes) {
    const p = await ctx.newPage()
    const msgs = []
    p.on('pageerror', (e) => msgs.push('pageerror: ' + e.message.slice(0, 160)))
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/Future Flag|Download the React DevTools/.test(m.text())) msgs.push(m.type() + ': ' + m.text().slice(0, 160)) })
    await p.addInitScript(([l, th]) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l); const CUSTOM = { 'custom-white': { base: '#FFFFFF', accent: '#FFE600', secondary: '#00B7FF' }, 'custom-red': { base: '#7A0010', accent: '#FF2D2D', secondary: '#FFD60A' } }; if (CUSTOM[th]) { localStorage.setItem('ascend_custom_theme', JSON.stringify(CUSTOM[th])); localStorage.setItem('ascend_color_theme', 'custom') } else localStorage.setItem('ascend_color_theme', th) }, [lang, theme])
    const t0 = Date.now()
    try { await p.goto(`http://localhost:${port}/${base}#/${hash}`, { timeout: 30000 }) } catch (e) { msgs.push('goto: ' + e.message.slice(0, 80)) }
    await p.waitForTimeout(3200)
    await p.addStyleTag({ content: '[data-testid="auto-session-bubble"]{display:none!important}' }).catch(() => {})
    const f = await p.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' }
      const main = document.querySelector('main') || document.body
      const all = [...main.querySelectorAll('*')].filter(vis)
      const txt = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1))
      const fonts = {}
      let caps = 0, capsEx = []
      for (const e of txt) {
        const s = getComputedStyle(e); const fam = s.fontFamily.split(',')[0].replace(/"/g, '').trim(); fonts[fam] = (fonts[fam] || 0) + 1
        const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ')
        if (s.textTransform === 'uppercase' && own.length > 3) { caps++; if (capsEx.length < 6) capsEx.push(own.slice(0, 28)) }
      }
      const h1 = main.querySelector('h1'); const hs = h1 && getComputedStyle(h1)
      const heads = [...main.querySelectorAll('h1,h2,h3')].filter(vis)
      const headCaps = heads.filter((e) => getComputedStyle(e).textTransform === 'uppercase').length
      const btns = [...main.querySelectorAll('button')].filter(vis)
      const btnStyles = new Set(btns.map((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return `${Math.round(r.height)}|${s.borderRadius}|${s.backgroundColor}|${s.textTransform}` }))
      const radii = new Set(btns.map((e) => getComputedStyle(e).borderRadius))
      const heights = new Set(btns.map((e) => Math.round(e.getBoundingClientRect().height)))
      const cards = all.filter((e) => { const s = getComputedStyle(e); return s.borderStyle === 'solid' && parseFloat(s.borderTopWidth) >= 1 && parseFloat(s.borderRadius) >= 6 && e.getBoundingClientRect().width > 200 && e.getBoundingClientRect().height > 80 })
      const nested = cards.filter((c) => cards.some((o) => o !== c && o.contains(c))).length
      const grads = all.filter((e) => /gradient/.test(getComputedStyle(e).backgroundImage)).length
      const glows = all.filter((e) => { const s = getComputedStyle(e).boxShadow; return s !== 'none' && /rgba?\((2[0-9]{2}|1[5-9][0-9]),\s*(1[0-9]{2}|[5-9][0-9]),/.test(s) && /0px 0px/.test(s) }).length
      const sideBorder = all.filter((e) => { const s = getComputedStyle(e); return parseFloat(s.borderLeftWidth) >= 2 && parseFloat(s.borderRightWidth) === 0 && parseFloat(s.borderTopWidth) === 0 && e.getBoundingClientRect().height > 30 }).length
      const pills = all.filter((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return r.height <= 26 && r.height >= 14 && parseFloat(s.borderRadius) >= r.height / 2 - 1 && r.width > 24 && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.borderStyle === 'solid') }).length
      const mono = txt.filter((e) => /mono/i.test(getComputedStyle(e).fontFamily)).length
      const tiny = txt.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 11).length
      const empties = [...main.querySelectorAll('[data-testid*="empty"], .empty-state')].length
      const ph = (main.innerText.match(/‹[^›]*›|\bundefined\b|\bNaN\b|\bnull\b|\{\{[^}]*\}\}|\[object Object\]|\blorem\b|\bTODO\b|Invalid Date|\b[a-z][a-zA-Z]+\.[a-z][a-zA-Z]+\.[a-zA-Z_.]+\b/g) || []).filter((x) => !/^(asc3nd\.app|op\.gg)/.test(x)).slice(0, 8)
      const theme = document.documentElement.dataset.theme
      // Final review (30/11): text with poor contrast against its real background (catches hard-coded colours on light/custom themes).
      const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
      const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return cx.getImageData(0, 0, 1, 1).data }
      const lum = (c) => { const d = rgba(c); const [r, g, b] = [d[0], d[1], d[2]].map((v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const alpha = (c) => rgba(c)[3] / 255
      const bgOf = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' && n !== e) return null; if (alpha(s.backgroundColor) > 0.5) return s.backgroundColor } return getComputedStyle(document.body).backgroundColor }
      const lowC = []
      for (const e of txt) { const s = getComputedStyle(e); if (alpha(s.color) < 0.4) continue; const bg = bgOf(e); if (!bg) continue; const a = lum(s.color), c = lum(bg); if (a == null || c == null) continue; const ratio = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); if (ratio < 3) lowC.push(`${ratio.toFixed(1)}:${e.textContent.trim().slice(0, 24)}`) }
      const side = document.querySelector('aside, nav[aria-label]'); const sideBg = side ? getComputedStyle(side).backgroundColor : null
      const contrast = { low: lowC.length, ex: lowC.slice(0, 8), sideBg, bodyBg: getComputedStyle(document.body).backgroundColor, mainBg: getComputedStyle(main).backgroundColor }
      const errBoundary = /Something went wrong|Une erreur est survenue|PanelErrorBoundary|crashed/i.test(main.innerText)
      return {
        h1: h1?.textContent?.trim().slice(0, 50) ?? null, h1Transform: hs?.textTransform ?? null, h1Font: hs?.fontFamily.split(',')[0].replace(/"/g, '') ?? null, h1Size: hs?.fontSize ?? null,
        heads: heads.length, headCaps, caps, capsEx, fonts, mono, tiny,
        btns: btns.length, btnStyles: btnStyles.size, btnRadii: [...radii], btnHeights: [...heights].sort((a, b) => a - b),
        cards: cards.length, nested, grads, glows, sideBorder, pills, empties, errBoundary,
        ph, theme, contrast, hOverflow: document.documentElement.scrollWidth > innerWidth + 1, scrollH: document.documentElement.scrollHeight,
        text: main.innerText.replace(/\s+/g, ' ').slice(0, 160),
      }
    }).catch((e) => ({ evalError: e.message.slice(0, 100) }))
    const file = `${name}-${lang}-${w}${theme !== 'or' ? '-' + theme : ''}.png`
    await p.screenshot({ path: join(shots, file), fullPage: w !== 1920 }).catch(() => {})
    let axe = null
    if ((lang === 'fr' && (w === 1280 || w === 1440) && theme === 'or') || w < 500 || theme === 'craie') {
      await p.addScriptTag({ content: axeSrc }).catch(() => {})
      axe = await p.evaluate(async () => {
        const r = await window.axe.run(document.querySelector('main') ? { include: [['main']] } : document, { resultTypes: ['violations'] })
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes[0]?.target.join(' ').slice(0, 90) }))
      }).catch((e) => [{ id: 'axe-failed', impact: e.message.slice(0, 60) }])
    }
    facts.push({ name, hash, lang, w, file, ms: Date.now() - t0, msgs: [...new Set(msgs)].slice(0, 6), ...f, axe })
    console.log(name, lang, w, theme, f.h1, '| ph', JSON.stringify(f.ph), '| lowC', f.contrast?.low, '| caps', f.caps, '| fonts', JSON.stringify(f.fonts), '| err', msgs.length, f.hOverflow ? 'H-OVERFLOW' : '')
    await p.close()
  }
  await ctx.close()
}
writeFileSync(join(here, '..', `_facts-${matrix}.json`), JSON.stringify(facts, null, 1))
await b.close()
