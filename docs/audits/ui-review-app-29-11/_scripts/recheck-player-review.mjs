// UI/UX review 29/11, record player. node docs/audits/ui-review-29-11/_scripts/player-review.mjs [port]
// Drives the harness (#/record/rec-kaisa), FR/EN, 1280/1920, saves PNGs next to REVUE_UIUX.md and prints JSON facts.
import { chromium } from 'playwright'
import { mkdirSync as __mk } from 'node:fs'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', 'shots', 'recheck')

__mk(join(dirname(fileURLToPath(import.meta.url)),'..','shots','recheck'),{recursive:true})
const port = process.argv[2] ?? '5199'
const only = process.argv[3]
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const b = await chromium.launch({ channel: 'msedge' })
const facts = {}
const log = (k, v) => { facts[k] = v; console.log(k, JSON.stringify(v)) }
const consoleMsgs = []

async function open(lang, w, h, hash, init = '') {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: lang === 'fr' ? 'fr-FR' : 'en-US' })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => consoleMsgs.push(`[pageerror ${hash}] ${e.message}`))
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleMsgs.push(`[${m.type()} ${lang} ${hash}] ${m.text().slice(0, 200)}`) })
  await p.addInitScript(([l, i]) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      for (const k of Object.keys(localStorage)) if (k.startsWith('nm.')) localStorage.removeItem(k)
      localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l)
      eval(i)
    }
  }, [lang, init])
  await p.goto(`http://localhost:${port}/${hash}`)
  await p.waitForTimeout(2500)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"] { display: none !important }' })
  await p.evaluate(async () => { const v = document.querySelector('video'); if (v && !(v.duration > 0)) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true })) })
  return { ctx, p }
}
const shot = (p, name, opts = {}) => p.screenshot({ path: join(out, name + '.png'), ...opts })
const seek = (p, s) => p.evaluate((x) => { const v = document.querySelector('video'); v.pause(); v.currentTime = x }, s)
const key = async (p, k) => { await p.keyboard.press(k); await p.waitForTimeout(250) }
const vis = async (p, sel) => (await p.locator(sel).count()) > 0 && (await p.locator(sel).first().isVisible())
async function axe(p, label) {
  await p.addScriptTag({ content: axeSrc })
  const r = await p.evaluate(async () => {
    const res = await window.axe.run(document, { resultTypes: ['violations'] })
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')) }))
  })
  log('axe ' + label, r)
}
// Tab walk: focusable order, name, visible focus indicator, size.
async function tabWalk(p, label, scope = 'main, [data-testid="record-player-page"]') {
  const r = await p.evaluate((scopeSel) => {
    const root = document.querySelector(scopeSel) || document.body
    const els = [...root.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"]),video[controls]')].filter((e) => !e.disabled && e.offsetParent !== null)
    const rows = []
    for (const e of els) {
      const before = getComputedStyle(e)
      const b0 = { o: before.outlineStyle + ' ' + before.outlineWidth, s: before.boxShadow }
      e.focus({ focusVisible: true })
      const after = getComputedStyle(e)
      const ring = (after.outlineStyle !== 'none' && after.outlineWidth !== '0px') || (after.boxShadow !== 'none' && after.boxShadow !== b0.s)
      const rect = e.getBoundingClientRect()
      const name = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || e.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
      rows.push({ tag: e.tagName.toLowerCase(), name, ring, w: Math.round(rect.width), h: Math.round(rect.height), focused: document.activeElement === e })
    }
    return rows
  }, scope)
  const noRing = r.filter((x) => !x.ring)
  const small = r.filter((x) => x.w < 24 || x.h < 24)
  const unnamed = r.filter((x) => !x.name)
  log('tabwalk ' + label, { total: r.length, noRing: noRing.length, noRingEx: noRing.slice(0, 12).map((x) => x.name || x.tag), small: small.length, smallEx: small.slice(0, 12).map((x) => `${x.name || x.tag} ${x.w}x${x.h}`), unnamed: unnamed.map((x) => x.tag) })
}

// ── 1. Default view, FR/EN × 1280/1920
if (!only || only === '1') for (const lang of ['fr', 'en']) for (const [w, h] of [[1280, 800], [1920, 1080]]) {
  const { ctx, p } = await open(lang, w, h, '#/record/rec-kaisa')
  await seek(p, 14 * 60 + 32); await p.waitForTimeout(400)
  await shot(p, `rp-01-lecture-${lang}-${w}`)
  const m = await p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }
    return { vw: innerWidth, vh: innerHeight, scrollH: document.scrollingElement.scrollHeight, video: r('video'), bar: r('[data-testid="player-bar-v2"]'), panel: r('[data-testid="record-side-panel"]'), bottom: r('[data-testid="record-bottom-panel"]'), header: r('[data-testid="record-player-header"]'),
      hOverflow: [...document.querySelectorAll('[data-testid="player-bar-v2"] *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible').length }
  })
  log(`layout ${lang} ${w}`, m)
  if (w === 1280) { await axe(p, `player ${lang}`); await tabWalk(p, `player ${lang}`) }
  await ctx.close()
}

// ── 2. Fullscreen, bar, clean player, panel (FR 1280)
if (!only || only === '2') {
  const { ctx, p } = await open('fr', 1280, 800, '#/record/rec-kaisa')
  await seek(p, 600)
  await key(p, 'f'); await p.waitForTimeout(500)
  log('fs entered', await p.evaluate(() => !!document.fullscreenElement))
  await shot(p, 'rp-02-plein-ecran-fr-1280')
  const g = async () => p.evaluate(() => { const v = document.querySelector('video').getBoundingClientRect(); const bar = document.querySelector('[data-testid="player-bar-v2"]'); const bb = bar?.getBoundingClientRect(); return { vidTop: Math.round(v.y), vidH: Math.round(v.height), barVisible: !!bar && bar.offsetParent !== null && bb.height > 0, barTop: bb ? Math.round(bb.y) : null } })
  log('fs geometry', await g())
  await key(p, 'h'); await p.waitForTimeout(300)
  log('fs after H', await g())
  await shot(p, 'rp-03-plein-ecran-barre-masquee-fr-1280')
  // arrow visibility before / after mouse move, then after idle
  const arrowOp = () => p.locator('[data-testid="bar-show"]').evaluate((e) => ({ op: getComputedStyle(e).opacity, pe: getComputedStyle(e).pointerEvents, label: e.getAttribute('aria-label') || e.textContent.trim(), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height, y: Math.round(e.getBoundingClientRect().y) })).catch(() => null)
  log('arrow idle', await arrowOp())
  await p.mouse.move(500, 300); await p.mouse.move(520, 320); await p.waitForTimeout(300)
  log('arrow after move', await arrowOp())
  await shot(p, 'rp-04-fleche-reafficher-fr-1280')
  await p.waitForTimeout(3500)
  log('arrow 3.5s after move', await arrowOp())
  // keyboard: can H bring it back?
  await key(p, 'h'); await p.waitForTimeout(300)
  log('fs after 2nd H', await g())
  // P cycles in fullscreen
  for (let i = 0; i < 3; i++) { await key(p, 'p'); log('fs P#' + (i + 1), await p.evaluate(() => { const s = document.querySelector('[data-testid="record-side-panel"]'); return s ? Math.round(s.getBoundingClientRect().x) : 'hidden' })) }
  // clean player: H + P (panel hidden after 3rd P)
  await key(p, 'h'); await p.waitForTimeout(300)
  await p.mouse.move(10, 10); await p.waitForTimeout(100)
  await shot(p, 'rp-05-lecteur-epure-plein-ecran-fr-1280')
  log('clean fs', { ...(await g()), panel: await vis(p, '[data-testid="record-side-panel"]'), reopenTab: await vis(p, '[data-testid="panel-reopen-tab"]'), corner: await vis(p, '[data-testid="video-corner"]') })
  await key(p, 'Escape'); await p.waitForTimeout(500)
  log('esc exits fs', await p.evaluate(() => !document.fullscreenElement))
  log('after esc bar still hidden?', await g())
  await shot(p, 'rp-06-apres-echap-fr-1280')
  await ctx.close()
}

// ── 3. Panel persistence, clip flow, pop-overs, typing guard (FR 1280)
if (!only || only === '3') {
  const { ctx, p } = await open('fr', 1280, 800, '#/record/rec-kaisa')
  await seek(p, 600)
  await key(p, 'p')
  const sideX = () => p.evaluate(() => { const s = document.querySelector('[data-testid="record-side-panel"]'); return s ? Math.round(s.getBoundingClientRect().x) : 'hidden' })
  log('P once (left?)', await sideX())
  await shot(p, 'rp-07-panneau-gauche-fr-1280')
  await p.reload(); await p.waitForTimeout(2500)
  log('panel after reload', await sideX())
  await key(p, 'p'); log('P twice (hidden)', await sideX())
  await shot(p, 'rp-08-panneau-masque-fr-1280')
  await key(p, 'p'); log('P thrice (right)', await sideX())

  // speed + volume
  await p.evaluate(() => { const v = document.querySelector('video'); v.pause() })
  await key(p, '.'); await key(p, '.')
  await key(p, 'm')
  log('speed/mute set', await p.evaluate(() => { const v = document.querySelector('video'); return { rate: v.playbackRate, muted: v.muted, vol: v.volume } }))

  // Clip mode
  await seek(p, 600); await p.waitForTimeout(200)
  await key(p, 'c'); await p.waitForTimeout(400)
  await shot(p, 'rp-09-clip-mode-fr-1280')
  log('clip mode', { block: await vis(p, '[data-testid="clip-block"]'), win: await vis(p, '[data-testid="clip-window"]'), dur: await p.locator('[data-testid="clip-duration"]').first().textContent().catch(() => null), rateInClip: await p.evaluate(() => document.querySelector('video').playbackRate), paused: await p.evaluate(() => document.querySelector('video').paused) })
  // handles: try keyboard on the handles
  const handles = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="clip-handle"]')].map((e) => ({ tag: e.tagName, role: e.getAttribute('role'), label: e.getAttribute('aria-label'), tab: e.tabIndex, w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })))
  log('clip handles', handles)
  // drag the end handle right by 60px
  const win = await p.locator('[data-testid="clip-handle-end"]').first().boundingBox()
  if (win) {
    await p.mouse.move(win.x + 4, win.y + win.height / 2); await p.mouse.down(); await p.mouse.move(win.x + 64, win.y + win.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300)
    log('clip after drag', await p.locator('[data-testid="clip-duration"]').first().textContent().catch(() => null))
  }
  // loop preview: play, wait and see time stays in window
  await p.locator('[data-testid="clip-preview"]').click().catch(() => {}); await p.waitForTimeout(1500)
  log('preview playing', await p.evaluate(() => ({ t: document.querySelector('video').currentTime, paused: document.querySelector('video').paused })))
  await key(p, 'Enter'); await p.waitForTimeout(500)
  await shot(p, 'rp-10-clip-dialog-fr-1280')
  const dlg = await p.evaluate(() => { const d = document.querySelector('[data-testid="clip-save-dialog"]'); if (!d) return null; return { role: d.getAttribute('role') || d.closest('[role=dialog]')?.getAttribute('role'), ariaModal: d.getAttribute('aria-modal') || d.closest('[role=dialog]')?.getAttribute('aria-modal'), focusInside: d.contains(document.activeElement), focused: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 30)), labelled: !!(d.getAttribute('aria-labelledby') || d.closest('[role=dialog]')?.getAttribute('aria-labelledby')) } })
  log('clip dialog', dlg)
  // shortcuts inside dialog title input
  const title = p.locator('[data-testid="clip-save-dialog"] input').first()
  if (await title.count()) { await title.click(); await title.fill(''); await p.keyboard.type('fight pec', { delay: 30 }); log('typed in clip title', { value: await title.inputValue(), fs: await p.evaluate(() => !!document.fullscreenElement), panel: await sideX() }) }
  // Tab cycle inside dialog
  const tabs = []
  for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); tabs.push(await p.evaluate(() => { const a = document.activeElement; return (a.closest('[data-testid="clip-save-dialog"]') ? 'IN ' : 'OUT ') + a.tagName + ' ' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 25) })) }
  log('clip dialog tab order', tabs)
  await key(p, 'Escape'); await p.waitForTimeout(300)
  log('dialog closed by esc', !(await vis(p, '[data-testid="clip-save-dialog"]')))
  log('after clip, speed/mute kept', await p.evaluate(() => { const v = document.querySelector('video'); return { rate: v.playbackRate, muted: v.muted } }))
  await shot(p, 'rp-11-apres-clip-fr-1280')

  // Mistake popover (E)
  await seek(p, 700)
  await key(p, 'e'); await p.waitForTimeout(300)
  await shot(p, 'rp-12-popover-erreur-fr-1280')
  const pop = async (sel) => p.evaluate((s) => { const d = document.querySelector(s); if (!d) return null; const r = d.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), inViewport: r.bottom <= innerHeight && r.top >= 0 && r.right <= innerWidth, role: d.getAttribute('role'), label: d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'), focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('placeholder') || ''), paused: document.querySelector('video').paused } }, sel)
  log('mistake popover', await pop('[data-testid="mistake-popover"]'))
  await p.keyboard.type('hpcfn', { delay: 40 })
  log('typing hpcfn in mistake search', { fs: await p.evaluate(() => !!document.fullscreenElement), panel: await sideX(), bar: await vis(p, '[data-testid="player-bar-v2"]'), clip: await vis(p, '[data-testid="clip-block"]'), stillOpen: await vis(p, '[data-testid="mistake-popover"]') })
  await shot(p, 'rp-13-popover-erreur-saisie-fr-1280')
  // severity controls semantics
  log('mistake popover controls', await p.evaluate(() => [...document.querySelectorAll('[data-testid="mistake-popover"] button, [data-testid="mistake-popover"] input, [data-testid="mistake-popover"] textarea')].map((e) => `${e.tagName}|${e.getAttribute('role') || ''}|${e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') ?? ''}|${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').trim().slice(0, 24)}|${Math.round(e.getBoundingClientRect().height)}`)))
  await key(p, 'Escape')
  log('esc closes mistake', !(await vis(p, '[data-testid="mistake-popover"]')))
  // Note popover (N)
  await key(p, 'n'); await p.waitForTimeout(300)
  log('note popover', await pop('[data-testid="note-popover"]'))
  await p.keyboard.type('Je dois ward avant le drake', { delay: 15 })
  await shot(p, 'rp-14-popover-note-fr-1280')
  await p.keyboard.press('Shift+Enter'); await p.keyboard.type('ligne 2')
  log('note multiline', await p.evaluate(() => document.activeElement?.value))
  await key(p, 'Enter'); await p.waitForTimeout(400)
  log('note saved/closed', !(await vis(p, '[data-testid="note-popover"]')))
  await shot(p, 'rp-15-apres-note-fr-1280')
  // Bookmark (B)
  await key(p, 'b'); await p.waitForTimeout(300)
  log('bookmark popover', await pop('[data-testid="bookmark-popover"]'))
  await shot(p, 'rp-16-popover-repere-fr-1280')
  await key(p, 'Escape')
  log('esc closes bookmark', !(await vis(p, '[data-testid="bookmark-popover"]')))
  // Shortcut sheet
  await p.locator('[data-testid="bar-shortcuts"]').click().catch(() => {}); await p.waitForTimeout(300)
  await shot(p, 'rp-17-raccourcis-fr-1280')
  log('shortcut sheet', await pop('[data-testid="shortcut-sheet"]'))
  await key(p, 'Escape')
  log('esc closes sheet', !(await vis(p, '[data-testid="shortcut-sheet"]')))
  await ctx.close()
}

// ── 4. Progressive loading (FR + EN 1280), layout jump measurement
if (!only || only === '4') for (const lang of ['fr', 'en']) {
  const { ctx, p } = await open(lang, 1280, 800, '#/record/rec-kaisa?stage=progressive')
  await p.waitForTimeout(500)
  const pos = () => p.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().y) + '/' + Math.round(e.getBoundingClientRect().height) : null }; return { video: r('video'), bar: r('[data-testid="player-bar-v2"]'), status: r('[data-testid="bar-status"]'), panel: r('[data-testid="record-side-panel"]'), bottom: r('[data-testid="record-bottom-panel"]'), statusText: document.querySelector('[data-testid="bar-status"]')?.textContent?.trim() } })
  const before = await pos()
  await shot(p, `rp-18-chargement-progressif-${lang}-1280`)
  await p.evaluate(() => { window.__releaseMistakes?.(); window.__push?.('onGameAnalysisReady', { gameId: 'g-kaisa', stage: 'mistakes' }) })
  await p.waitForTimeout(1200)
  const after = await pos()
  log(`progressive ${lang}`, { before, after })
  await shot(p, `rp-19-erreurs-arrivees-${lang}-1280`)
  await ctx.close()
}

// ── 5. States (FR 1280)
if (!only || only === '5') for (const id of ['rec-novideo', 'rec-orphan', 'rec-yt', 'rec-moved', 'rec-missing']) {
  const { ctx, p } = await open('fr', 1280, 800, '#/record/' + id)
  await shot(p, `rp-20-etat-${id}-fr-1280`)
  await ctx.close()
}

log('console', [...new Set(consoleMsgs)].slice(0, 40))
await b.close()
