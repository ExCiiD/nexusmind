// UI/UX review 29/11, tryouts. node docs/audits/ui-review-29-11/_scripts/tryouts-review.mjs [port] [part]
import { chromium } from 'playwright'
import { mkdirSync as __mk } from 'node:fs'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', 'shots', 'recheck')
__mk(join(dirname(fileURLToPath(import.meta.url)),'..','shots','recheck'),{recursive:true})
const port = process.argv[2] ?? '5199'
const only = process.argv[3]
const axeSrc = readFileSync(join(here, '../../../../node_modules/axe-core/axe.min.js'), 'utf8')
const b = await chromium.launch({ channel: 'msedge' })
const log = (k, v) => console.log(k, JSON.stringify(v))
const msgs = []
async function open(lang, w, h, hash, init = '') {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: lang === 'fr' ? 'fr-FR' : 'en-US' })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => msgs.push(`[pageerror ${hash}] ${e.message}`))
  p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/Future Flag/.test(m.text())) msgs.push(`[${m.type()} ${lang} ${hash}] ${m.text().slice(0, 200)}`) })
  await p.addInitScript(([l, i]) => { localStorage.setItem('nexusmind_lang', l); localStorage.setItem('i18nextLng', l); eval(i) }, [lang, init])
  await p.goto(`http://localhost:${port}/#/${hash}`); await p.waitForTimeout(3000)
  await p.addStyleTag({ content: '[data-testid="auto-session-bubble"] { display: none !important }' })
  return { ctx, p }
}
const shot = (p, name, o = {}) => p.screenshot({ path: join(out, name + '.png'), ...o })
async function axe(p, label, include) {
  await p.addScriptTag({ content: axeSrc })
  const r = await p.evaluate(async (inc) => {
    const res = await window.axe.run(inc ? { include: [inc] } : document, { resultTypes: ['violations'] })
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('').slice(0, 160)) }))
  }, include)
  log('axe ' + label, r)
}
const T = 'management?tab=trials'

if (!only || only === '1') for (const lang of ['fr', 'en']) for (const [w, h] of [[1280, 800], [1920, 1080]]) {
  const { ctx, p } = await open(lang, w, h, T)
  await shot(p, `tr-01-essais-${lang}-${w}`)
  log(`layout ${lang} ${w}`, await p.evaluate(() => {
    const h2 = document.querySelector('main h2'); const cs = h2 && getComputedStyle(h2)
    const over = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 }).slice(0, 5).map((e) => e.tagName + ' ' + (e.textContent || '').trim().slice(0, 30))
    const trunc = [...document.querySelectorAll('main .truncate')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 40))
    return { h2: h2?.textContent, transform: cs?.textTransform, font: cs?.fontFamily.slice(0, 40), overflowRight: over, truncated: trunc }
  }))
  if (w === 1280) await axe(p, `essais ${lang}`, 'main')
  // SoloQ tab
  await p.getByRole('tab', { name: /SoloQ/ }).click(); await p.waitForTimeout(1200)
  await shot(p, `tr-02-soloq-${lang}-${w}`)
  const more = p.getByRole('button', { name: /Chercher plus|Find more/ })
  log(`soloq ${lang} ${w}`, { rows: await p.locator('tbody tr').count(), more: await more.count() })
  if (await more.count()) {
    const y0 = await p.evaluate(() => document.querySelector('main')?.scrollTop ?? scrollY)
    await more.click(); await p.waitForTimeout(150)
    await shot(p, `tr-03-soloq-chargement-${lang}-${w}`)
    await p.waitForTimeout(1500)
    log(`soloq after more ${lang} ${w}`, { rows: await p.locator('tbody tr').count(), focus: await p.evaluate(() => document.activeElement?.tagName + ' ' + document.activeElement?.textContent?.trim().slice(0, 30)), scrollBefore: y0 })
    if (w === 1280) await shot(p, `tr-04-soloq-plus-${lang}-${w}`, { fullPage: true })
  }
  await ctx.close()
}

if (!only || only === '2') for (const lang of ['fr', 'en']) {
  const { ctx, p } = await open(lang, 1280, 800, T)
  await p.getByRole('button', { name: /Ajouter un candidat|Add a candidate/ }).first().click(); await p.waitForTimeout(500)
  await shot(p, `tr-05-ajout-vide-${lang}-1280`)
  const box = p.getByRole('textbox').first()
  const cases = { opgg: 'https://op.gg/lol/summoners/kr/Hide%20on%20bush-KR1', riot: 'Kestrel#EUW', notag: 'Kestrel', multi: 'https://op.gg/multisearch/euw?summoners=A%23EUW,B%23EUW', junk: 'https://example.com/x', accents: "Zoë l'Étoile#ÉUW", spaces: '  Kestrel  #  EUW  ' }
  for (const [k, v] of Object.entries(cases)) {
    await box.fill(v); await p.waitForTimeout(250)
    const msg = await p.evaluate(() => document.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? '')
    const region = await p.getByRole('combobox', { name: /Région|Region/ }).textContent().catch(() => null)
    const submitDisabled = await p.getByRole('button', { name: /^(Ajouter|Add)( le candidat| candidate)?$/ }).first().isDisabled().catch(() => 'n/a')
    log(`add ${lang} ${k}`, { msg, region, submitDisabled })
    if (['opgg', 'notag', 'multi'].includes(k)) await shot(p, `tr-06-ajout-${k}-${lang}-1280`)
  }
  // Enter key in the input submits?
  await box.fill('Kestrel#EUW'); await box.press('Enter'); await p.waitForTimeout(800)
  log(`enter submits ${lang}`, { stillAdd: await p.getByRole('textbox').first().isVisible().catch(() => false), title: await p.locator('main h2').first().textContent() })
  // Submit with the button
  const submit = p.locator('main button', { hasText: /^(Ajouter|Add)/ }).last()
  log('submit label', await submit.textContent())
  await submit.click().catch((e) => log('submit click err', e.message)); await p.waitForTimeout(1500)
  await shot(p, `tr-07-ajout-resultat-${lang}-1280`)
  log(`after submit ${lang}`, await p.evaluate(() => ({ h2: document.querySelector('main h2')?.textContent, status: document.querySelector('[role="status"]')?.textContent?.slice(0, 120), focus: document.activeElement?.tagName + ' ' + document.activeElement?.textContent?.trim().slice(0, 30) })))
  if (lang === 'fr') await axe(p, 'ajout fr', 'main')
  await ctx.close()
}

if (!only || only === '3') for (const lang of ['fr', 'en']) {
  const { ctx, p } = await open(lang, 1280, 800, T)
  // Orion: kept, open grid
  await p.getByRole('button', { name: /Orion/ }).first().click(); await p.waitForTimeout(500)
  await shot(p, `tr-08-fiche-retenu-${lang}-1280`)
  await p.getByRole('button', { name: /Voir la grille|See the grid|Évaluer|Evaluate/ }).first().click(); await p.waitForTimeout(600)
  await shot(p, `tr-09-grille-${lang}-1280`, { fullPage: true })
  // Keyboard: count tab stops inside the grid until Save
  const stops = await p.evaluate(() => {
    const root = document.querySelector('main'); const els = [...root.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && e.offsetParent)
    return { total: els.length, radios: els.filter((e) => e.getAttribute('role') === 'radio').length, radioSize: (() => { const r = els.find((e) => e.getAttribute('role') === 'radio')?.getBoundingClientRect(); return r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null })() }
  })
  log(`grid stops ${lang}`, stops)
  // Arrow keys in a radiogroup
  const firstRadio = p.locator('[role="radiogroup"] [role="radio"]').first()
  await firstRadio.focus(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150)
  log(`grid arrow ${lang}`, await p.evaluate(() => ({ active: document.activeElement?.textContent, checked: document.activeElement?.getAttribute('aria-checked') })))
  // rate a few, then leave by clicking another candidate (unsaved?)
  const groups = p.locator('[role="radiogroup"]')
  for (let i = 0; i < 3; i++) await groups.nth(i).locator('[role="radio"]').nth(3).click()
  await shot(p, `tr-10-grille-notee-${lang}-1280`)
  await p.getByRole('button', { name: /Talon/ }).first().click(); await p.waitForTimeout(400)
  log(`grid left without saving ${lang}`, { dialog: await p.locator('[role="alertdialog"],[role="dialog"]').count(), h2: await p.locator('main h2').first().textContent() })
  // Status to Rejected on Talon: confirmation?
  const rej = p.getByRole('radio', { name: /Refusé|Rejected/ }).or(p.getByRole('button', { name: /^(Refusé|Rejected)$/ }))
  log('status control', await p.evaluate(() => [...document.querySelectorAll('main [role="radiogroup"], main [role="tablist"]')].map((e) => e.getAttribute('role') + ':' + e.getAttribute('aria-label') + ':' + [...e.children].map((c) => c.getAttribute('role') + '/' + (c.getAttribute('aria-checked') ?? c.getAttribute('aria-selected') ?? c.getAttribute('aria-pressed'))).join(','))))
  if (await rej.count()) {
    await rej.first().click(); await p.waitForTimeout(800)
    await shot(p, `tr-11-statut-refuse-${lang}-1280`)
    log(`after reject ${lang}`, await p.evaluate(() => ({ dialog: !!document.querySelector('[role="alertdialog"],[role="dialog"]'), toast: document.querySelector('[role="status"], [data-sonner-toast], li[role="status"]')?.textContent?.slice(0, 80) ?? null, h2: document.querySelector('main h2')?.textContent })))
  }
  // Remove confirm dialog
  const rm = p.getByRole('button', { name: /Retirer le candidat|Remove the candidate/ })
  if (await rm.count()) { await rm.first().click(); await p.waitForTimeout(400); await shot(p, `tr-12-retirer-confirm-${lang}-1280`); await p.keyboard.press('Escape') }
  await ctx.close()
}

if (!only || only === '4') {
  // analyst read-only + saphir merge
  const { ctx, p } = await open('fr', 1280, 800, T, "localStorage.setItem('harness:role','analyst')")
  await shot(p, 'tr-13-analyste-fr-1280')
  log('analyst', { add: await p.getByRole('button', { name: /Ajouter un candidat/ }).count(), segmented: await p.locator('main [role="radiogroup"]').count() })
  await ctx.close()
  for (const lang of ['fr', 'en']) for (const [w, h] of [[1280, 800], [1920, 1080]]) {
    const { ctx, p } = await open(lang, w, h, 'team-space')
    await p.waitForTimeout(1500)
    await shot(p, `tr-14-lobby-${lang}-${w}`, { fullPage: w === 1280 })
    if (w === 1280) {
      await axe(p, `lobby ${lang}`, 'main')
      // staff role change on hover: is it reachable by keyboard?
      log(`lobby controls ${lang}`, await p.evaluate(() => [...document.querySelectorAll('main button, main [role="menuitem"], main select')].filter((e) => /Titulaire|Sub|Sans rôle|Starter|No role|rôle|role/i.test(e.textContent + (e.getAttribute('aria-label') || ''))).slice(0, 12).map((e) => `${e.tagName}|${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)}|op=${getComputedStyle(e).opacity}|vis=${getComputedStyle(e).visibility}`)))
    }
    await ctx.close()
  }
  for (const lang of ['fr', 'en']) {
    const { ctx, p } = await open(lang, 1280, 800, 'team')
    await p.getByRole('button', { name: /Compute|Calculer|Refresh|Actualiser/ }).first().click().catch(() => {}); await p.waitForTimeout(2500)
    const picker = p.getByRole('button', { name: /Joueurs affichés|Players shown/ })
    log(`picker ${lang}`, await picker.count())
    if (await picker.count()) {
      await picker.click(); await p.waitForTimeout(400)
      await shot(p, `tr-15-stats-selecteur-${lang}-1280`)
      // keyboard: tab into the checkboxes, space toggles
      await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await p.waitForTimeout(400)
      log(`picker kbd ${lang}`, { label: await picker.textContent(), focus: await p.evaluate(() => document.activeElement?.tagName + ' ' + document.activeElement?.closest('label')?.textContent?.trim().slice(0, 30)) })
      await p.keyboard.press('Escape'); await p.waitForTimeout(200)
      log(`picker esc ${lang}`, { open: await p.locator('[role="group"]').count(), focus: await p.evaluate(() => document.activeElement?.tagName + ' ' + document.activeElement?.textContent?.trim().slice(0, 30)) })
      await axe(p, `stats ${lang}`, 'main')
    }
    await ctx.close()
  }
}
log('console', [...new Set(msgs)].slice(0, 30))
await b.close()
