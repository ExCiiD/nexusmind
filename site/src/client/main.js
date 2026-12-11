/**
 * Browser script of the showcase site. Everything on the page is already
 * rendered and readable without it; this file adds what needs a browser:
 *
 *   - the top bar's menu on small screens;
 *   - the download link, moved to a newer release if GitHub knows one;
 *   - the beta access form, sent in place (it also works without this file).
 *
 * No framework. Network calls: the release lookup, and the access form to this site's own /api/access.
 */
import { isNewer } from '../lib/version.mjs'
import './demo.js'
import { initInvite } from './invite.js'

const root = document.documentElement
root.classList.add('js')

const read = (id) => {
  const el = document.getElementById(id)
  return el ? JSON.parse(el.textContent) : null
}

/* ── Top bar: the three sections fold into a menu on small screens ───── */

const top = document.querySelector('[data-top]')
const toggle = top && top.querySelector('.top-toggle')
if (toggle) {
  toggle.hidden = false
  const set = (open) => {
    top.classList.toggle('is-open', open)
    toggle.setAttribute('aria-expanded', String(open))
  }
  toggle.addEventListener('click', () => set(!top.classList.contains('is-open')))
  top.querySelector('.top-nav').addEventListener('click', (e) => { if (e.target.closest('a')) set(false) })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !top.classList.contains('is-open')) return
    set(false)
    toggle.focus()
  })
}

/* ── Download: follow a newer release if GitHub knows one ─────────────── */

const release = read('data-release')
if (release && 'fetch' in window) {
  fetch(release.api, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      const isInstaller = (a) => /Setup.*\.exe$/i.test(a.name)
      const found = list.find((r) => !r.draft && r.assets.some(isInstaller))
      if (!found) return
      const version = found.tag_name.replace(/^v/, '')
      if (!isNewer(version, release.version)) return
      const asset = found.assets.find(isInstaller)
      const size = `${new Intl.NumberFormat(release.locale).format(Math.round(asset.size / 1048576))} ${release.sizeUnit}`
      document.querySelectorAll('[data-download]').forEach((a) => { a.href = asset.browser_download_url })
      document.querySelectorAll('[data-version]').forEach((el) => { el.textContent = version })
      document.querySelectorAll('[data-size]').forEach((el) => { el.textContent = size })
    })
    .catch(() => { /* the built-in link stays */ })
}

/* ── Beta access form: sent with fetch, states shown in place ──────────── */
// Without this script the browser posts the form and the Worker answers with a short page (site/worker.ts).

const accessForm = document.querySelector('[data-access-form]')
if (accessForm && 'fetch' in window) {
  const texts = read('data-access') || {}
  const status = accessForm.querySelector('[data-form-status]')
  const done = accessForm.querySelector('[data-form-done]')
  const button = accessForm.querySelector('button[type="submit"]')
  const contact = accessForm.querySelector('#af-contact')
  const hint = accessForm.querySelector('#af-contact-hint')
  accessForm.noValidate = true

  const setKind = (kind) => {
    contact.type = kind === 'email' ? 'email' : 'text'
    contact.autocomplete = kind === 'email' ? 'email' : 'off'
    hint.textContent = hint.dataset[kind === 'email' ? 'hintEmail' : 'hintDiscord']
  }
  accessForm.querySelectorAll('input[name="contact_kind"]').forEach((r) => r.addEventListener('change', () => setKind(r.value)))

  const control = (name) => accessForm.elements[name] instanceof RadioNodeList ? accessForm.elements[name][0] : accessForm.elements[name]
  const showErrors = (names) => {
    accessForm.querySelectorAll('[data-error-for]').forEach((el) => {
      const on = names.includes(el.dataset.errorFor)
      el.hidden = !on
      const c = control(el.dataset.errorFor)
      if (c) c.toggleAttribute('aria-invalid', on)
    })
    const first = names.map(control).find(Boolean)
    if (first) first.focus()
  }
  const localErrors = () => {
    const names = []
    for (const name of ['riot_id', 'region', 'main_role', 'contact', 'message', 'consent']) {
      const c = control(name)
      if (c && !c.checkValidity()) names.push(name)
    }
    return names
  }
  const setBusy = (busy) => {
    button.disabled = busy
    button.textContent = busy ? button.dataset.sending : button.dataset.label
    accessForm.setAttribute('aria-busy', String(busy))
  }

  accessForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    status.textContent = ''
    const bad = localErrors()
    showErrors(bad)
    if (bad.length) { status.textContent = texts.invalid || ''; return }
    setBusy(true)
    let result = 'unavailable'
    let fields = []
    try {
      const res = await fetch(accessForm.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(accessForm))),
      })
      const body = await res.json().catch(() => ({}))
      result = body.result || (res.ok ? 'ok' : 'unavailable')
      fields = Array.isArray(body.fields) ? body.fields : []
    } catch { /* network: unavailable */ }
    setBusy(false)
    if (result === 'ok') {
      Array.from(accessForm.children).forEach((el) => { if (el !== done && el.tagName !== 'SCRIPT') el.hidden = true })
      done.hidden = false
      done.focus()
      return
    }
    if (result === 'invalid') showErrors(fields)
    status.textContent = texts[result] || texts.unavailable || ''
  })
}

/* ── /invite: the single-use invite link page (02/12/2026) ─────────────── */
initInvite()

/* ── Vitrine v3 (10/12): the cards turn (a button each: click, Enter or Space), the hero's words light their side ── */
for (const card of document.querySelectorAll('[data-flip]')) {
  card.addEventListener('click', () => card.setAttribute('aria-pressed', String(card.getAttribute('aria-pressed') !== 'true')))
}
const hero = document.querySelector('[data-hero]')
if (hero) {
  for (const el of hero.querySelectorAll('[data-aura]')) {
    el.addEventListener('mouseenter', () => { hero.dataset.hover = el.dataset.aura })
    el.addEventListener('mouseleave', () => { delete hero.dataset.hover })
  }
}

/* The cards fall into place the first time their row comes into view (vitrine-v3 « cartes tombantes »). */
const cardRow = document.querySelector('.v3-card-row')
if (cardRow) {
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cardRow.classList.add('will-fall')
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      cardRow.classList.add('is-in')
      io.disconnect()
    }, { threshold: 0.25 })
    io.observe(cardRow)
  }
}
