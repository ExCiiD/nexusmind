/*
 * The /invite page (02/12/2026, docs/prod/LIEN_INVITATION.md). The token is read from the URL fragment, then removed
 * from the address bar and the history at once; it only travels in the POST bodies to this site's own /api/invite/*
 * (site/inviteHandler.ts), never in a URL or a log. Kept in this closure, nowhere else.
 */
export function initInvite() {
  const root = document.querySelector('[data-invite]')
  if (!root || !('fetch' in window)) return
  // Cyber IN2: a malformed fragment (a lone %) gives an empty token, so the page shows « invalid », never a crash.
  let token = ''
  try { token = decodeURIComponent((location.hash || '').slice(1)) } catch { token = '' }
  try { history.replaceState(null, '', location.pathname) } catch { /* old browser: the fragment stays local anyway */ }

  const states = root.querySelectorAll('[data-invite-state]')
  const form = root.querySelector('[data-invite-form]')
  const error = root.querySelector('[data-invite-error]')
  // 10/12/2026 (Cyber IP1): a team link says so with the form (the check answers team: true, nothing more).
  const team = root.querySelector('[data-invite-team]')
  let isTeam = false
  const show = (name) => {
    states.forEach((el) => { el.hidden = el.getAttribute('data-invite-state') !== name })
    form.hidden = name !== 'form'
    if (team) team.hidden = !(isTeam && name === 'form')
    if (name === 'form') form.querySelector('input[name="email"]').focus()
  }
  const post = (path, body) => fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
  }).then((r) => r.json().catch(() => ({}))).catch(() => ({ result: 'unavailable' }))

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { show('invalid'); return }
  post('/api/invite/check', { token }).then((r) => {
    isTeam = r.team === true
    if (r.status === 'valid') show('form')
    else if (r.status === 'used' || r.status === 'expired' || r.status === 'invalid') show(r.status)
    else show('unavailable')
  })

  const messages = {
    invalid_request: "Vérifie ton e-mail et ton mot de passe (8 à 72 caractères).",
    account_exists: "Un compte existe déjà avec cet e-mail : connecte-toi dans l'app, ce lien reste disponible pour quelqu'un d'autre.",
    too_many_attempts: 'Trop de tentatives. Réessaie dans une heure.',
    unavailable: "Le service ne répond pas pour l'instant. Réessaie dans quelques minutes : ton lien reste valable.",
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const email = form.elements.email.value.trim()
    const password = form.elements.password.value
    error.hidden = true
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || password.length < 8 || password.length > 72) {
      error.textContent = messages.invalid_request
      error.hidden = false
      return
    }
    const button = form.querySelector('button[type="submit"]')
    button.disabled = true
    form.setAttribute('aria-busy', 'true')
    post('/api/invite/redeem', { token, email, password }).then((r) => {
      button.disabled = false
      form.setAttribute('aria-busy', 'false')
      if (r.result === 'ok') { form.reset(); show('done'); return }
      if (r.result === 'used' || r.result === 'expired' || r.result === 'invalid') { show(r.result); return }
      error.textContent = messages[r.result] || messages.unavailable
      error.hidden = false
    })
  })
}
