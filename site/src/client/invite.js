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
  // Audit beta.2: exactly one state shows. A link that cannot be used hides the form AND disables it (no submit, even
  // if a style ever showed it again).
  const UNUSABLE = new Set(['used', 'full', 'expired', 'revoked', 'invalid'])
  const show = (name) => {
    states.forEach((el) => { el.hidden = el.getAttribute('data-invite-state') !== name })
    const open = name === 'form'
    form.hidden = !open
    form.querySelectorAll('input, button').forEach((el) => { el.disabled = !open || !!el.closest('.is-full') })
    root.setAttribute('data-invite-current', name)
    if (open) form.querySelector('input[name="email"]').focus()
  }
  const post = (path, body) => fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
  }).then((r) => r.json().catch(() => ({}))).catch(() => ({ result: 'unavailable' }))

  // A team link (11/12/2026): the check also says which roles are full; each one is greyed out with « complet ».
  const rolesBox = root.querySelector('[data-invite-roles]')
  let teamLink = false
  const showRoles = (roles) => {
    teamLink = !!roles
    rolesBox.hidden = !teamLink
    if (!teamLink) return
    rolesBox.querySelectorAll('[data-role]').forEach((el) => {
      const full = roles[el.getAttribute('data-role')] === true
      const input = el.querySelector('input')
      input.disabled = full
      if (full) input.checked = false
      el.classList.toggle('is-full', full)
      el.querySelector('.invite-role-full').hidden = !full
    })
  }
  const check = () => post('/api/invite/check', { token }).then((r) => {
    if (r.status === 'valid') { showRoles(r.roles && typeof r.roles === 'object' ? r.roles : null); return 'valid' }
    return r.status
  })

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { show('invalid'); return }
  check().then((s) => {
    if (s === 'valid') show('form')
    else if (UNUSABLE.has(s)) show(s)
    else show('unavailable')
  })

  const messages = {
    invalid_request: "Vérifie ton e-mail et ton mot de passe (8 à 72 caractères).",
    role_required: "Choisis ton rôle dans l'équipe.",
    role_full: "Ce rôle vient d'être complété : choisis-en un autre.",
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
    const picked = form.querySelector('input[name="role"]:checked')
    if (teamLink && !picked) {
      error.textContent = messages.role_required
      error.hidden = false
      rolesBox.querySelector('input:not([disabled])')?.focus()
      return
    }
    const button = form.querySelector('button[type="submit"]')
    button.disabled = true
    form.setAttribute('aria-busy', 'true')
    post('/api/invite/redeem', teamLink ? { token, email, password, role: picked.value } : { token, email, password }).then((r) => {
      button.disabled = false
      form.setAttribute('aria-busy', 'false')
      if (r.result === 'ok') { form.reset(); show('done'); return }
      if (r.result === 'confirm') { form.reset(); show('confirm'); return }
      if (UNUSABLE.has(r.result)) { show(r.result); return }
      // The role filled up meanwhile: the roles are read again, the e-mail and password stay typed.
      if (r.result === 'role_full' || r.result === 'role_required') {
        check().then((s) => { if (UNUSABLE.has(s)) show(s) })
      }
      error.textContent = messages[r.result] || messages.unavailable
      error.hidden = false
    })
  })
}
