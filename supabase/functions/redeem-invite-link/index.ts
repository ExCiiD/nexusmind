// Supabase Edge Function: redeem-invite-link (docs/prod/LIEN_INVITATION.md, 02/12/2026). NOT DEPLOYED: Cyber review,
// then the user's go.
//
// POST { tokenHash, email, password, ipHash } from the showcase site's Worker only (header x-invite-link-secret =
// INVITE_LINK_SECRET, compared in constant time; browsers never call this directly). Creates the account (e-mail +
// password) when the invite link is valid, consuming it atomically (public.claim_invite_link):
//   - claim first (one update: only an unused, unrevoked, unexpired link matches; two clicks at once, one wins);
//   - then create the user; if that fails (e-mail already registered, Auth error), the link is released, unused.
// The token in clear never reaches this function: the Worker sends sha256(token). Nothing here logs the hash,
// the e-mail or the password.
// 11/12/2026 (20261211100000, DECISIONS 10/12 last line): a TEAM invite link (made by an app admin for a new, empty
// team) goes through here too: same page, same account (e-mail + password, no beta access code), plus the role picked
// (coach, starter, sub, manager, analyst). Its seat is claimed for that role (claim_group_invite_link: since
// 20261212100100, 8 players of whom 5 starters and 3 subs, 5 staff, the owner's seat not counted as staff, counted
// under a lock on the group's own counts), given back if the account cannot be created. A full role answers
// role_full, a team link without a role role_required. Cyber GI2: that account is created UNCONFIRMED and the e-mail
// code is sent; its seat binds (in the team with its role; the first coach owns it) only once the address is confirmed
// (trigger on auth.users, at most 24 h). A single link's account is recorded as having the beta access (GI1, in
// bind_invite_link_user); a team link's is not.
// Brute force: 10 failed attempts per IP hash and per hour (the Worker's salted hash of cf-connecting-ip), plus a
// global cap, in public.access_invite_attempts (same table and limits as redeem-invite).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const HASH = /^[0-9a-f]{64}$/
const TEAM_ROLES = ['coach', 'starter', 'sub', 'manager', 'analyst']
const MAX_FAILS_PER_HOUR = 10
const MAX_GLOBAL_FAILS_PER_HOUR = Number(Deno.env.get('INVITE_MAX_GLOBAL_FAILS_PER_HOUR') ?? 5000)

/** Constant-time comparison of two strings (the shared secret). */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  const secret = Deno.env.get('INVITE_LINK_SECRET') ?? ''
  if (secret.length < 32 || !sameSecret(req.headers.get('x-invite-link-secret') ?? '', secret)) return json(403, { error: 'forbidden' })
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json(415, { error: 'json_required' })

  let body: { tokenHash?: unknown; email?: unknown; password?: unknown; ipHash?: unknown; role?: unknown }
  try { body = await req.json() } catch { return json(400, { error: 'invalid_request' }) }
  const tokenHash = String(body.tokenHash ?? '')
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = typeof body.password === 'string' ? body.password : ''
  const ipHash = String(body.ipHash ?? '')
  const role = body.role === undefined ? null : String(body.role)
  if (!HASH.test(tokenHash) || !HASH.test(ipHash) || !EMAIL.test(email) || email.length > 254 || password.length < 8 || password.length > 72
      || (role !== null && !TEAM_ROLES.includes(role))) {
    return json(400, { error: 'invalid_request' })
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const since = new Date(Date.now() - 3600_000).toISOString()
  const [perIp, global] = await Promise.all([
    admin.from('access_invite_attempts').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).eq('ok', false).gte('created_at', since),
    admin.from('access_invite_attempts').select('id', { count: 'exact', head: true }).eq('ok', false).gte('created_at', since),
  ])
  if ((perIp.count ?? 0) >= MAX_FAILS_PER_HOUR || (global.count ?? 0) >= MAX_GLOBAL_FAILS_PER_HOUR) return json(429, { error: 'too_many_attempts' })
  const attempt = (ok: boolean) => admin.from('access_invite_attempts').insert({ ip_hash: ipHash, ok })

  // 1. Atomic claim: null when the link is used, revoked, expired or unknown (fail closed). An account link first,
  // then a team link for the role picked (before 20261211100000 is applied, the team claim does not exist: no link).
  const { data: linkId, error: claimErr } = await admin.rpc('claim_invite_link', { p_token_hash: tokenHash })
  if (claimErr) return json(503, { error: 'unavailable' })
  let groupJoin: string | null = null
  if (!linkId && role) {
    const { data: joinId } = await admin.rpc('claim_group_invite_link', { p_token_hash: tokenHash, p_role: role })
    groupJoin = typeof joinId === 'string' ? joinId : null
  }
  if (!linkId && !groupJoin) {
    const { data: status } = await admin.rpc('invite_link_status', { p_token_hash: tokenHash })
    if (status === 'valid') {
      // A usable team link: the role was missing, or it filled up meanwhile (the page shows the roles again). Not a
      // failed attempt: the link itself is right.
      const { data: roles } = await admin.rpc('team_invite_link_roles', { p_token_hash: tokenHash })
      if (roles && typeof roles === 'object') return json(409, { error: role ? 'role_full' : 'role_required' })
    }
    await attempt(false)
    return json(409, { error: ['used', 'full', 'expired', 'revoked'].includes(String(status)) ? status : 'invalid' })
  }

  // 2. The account, e-mail + password. A single link: confirmed like the code flow (redeem-invite), holding the link is
  // the access. A group link (GI2): unconfirmed, the address is proved by the e-mail code before the seat binds.
  const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: !!linkId })
  if (createErr || !created?.user) {
    if (linkId) await admin.rpc('release_invite_link', { p_id: linkId })
    else await admin.rpc('release_group_invite_link', { p_join: groupJoin })
    const exists = !!createErr && /already|registered|exists/i.test(createErr.message)
    // The link holder learns the address has an account (they can sign in instead); nobody else can ask. Cyber IN1:
    // it counts as a failed attempt, so a link holder cannot probe addresses without limit (10 per IP and per hour).
    if (exists) await attempt(false)
    return json(exists ? 409 : 500, { error: exists ? 'account_exists' : 'create_failed' })
  }
  if (linkId) {
    await admin.rpc('bind_invite_link_user', { p_id: linkId, p_user: created.user.id })
    await attempt(true)
    return json(200, { ok: true })
  }
  await admin.rpc('reserve_group_invite_link_user', { p_join: groupJoin, p_user: created.user.id })
  // The e-mail code, as for any sign-in (the anon client: an ordinary OTP request for an existing account). If it fails
  // here, the person asks for a code in the app (« Recevoir un code »): the seat waits 24 h.
  const pub = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  await pub.auth.signInWithOtp({ email, options: { shouldCreateUser: false } }).catch(() => null)
  await attempt(true)
  return json(200, { ok: true, confirm: true })
})
