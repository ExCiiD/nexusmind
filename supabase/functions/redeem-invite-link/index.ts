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
// Brute force: 10 failed attempts per IP hash and per hour (the Worker's salted hash of cf-connecting-ip), plus a
// global cap, in public.access_invite_attempts (same table and limits as redeem-invite).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const HASH = /^[0-9a-f]{64}$/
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

  let body: { tokenHash?: unknown; email?: unknown; password?: unknown; ipHash?: unknown }
  try { body = await req.json() } catch { return json(400, { error: 'invalid_request' }) }
  const tokenHash = String(body.tokenHash ?? '')
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = typeof body.password === 'string' ? body.password : ''
  const ipHash = String(body.ipHash ?? '')
  if (!HASH.test(tokenHash) || !HASH.test(ipHash) || !EMAIL.test(email) || email.length > 254 || password.length < 8 || password.length > 72) {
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

  // 1. Atomic claim: null when the link is used, revoked, expired or unknown (fail closed).
  const { data: linkId, error: claimErr } = await admin.rpc('claim_invite_link', { p_token_hash: tokenHash })
  if (claimErr) return json(503, { error: 'unavailable' })
  if (!linkId) {
    await attempt(false)
    const { data: status } = await admin.rpc('invite_link_status', { p_token_hash: tokenHash })
    return json(409, { error: status === 'used' ? 'used' : status === 'expired' ? 'expired' : 'invalid' })
  }

  // 2. The account, e-mail + password. Confirmed like the code flow (redeem-invite): holding the link is the access.
  const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (createErr || !created?.user) {
    await admin.rpc('release_invite_link', { p_id: linkId })
    const exists = !!createErr && /already|registered|exists/i.test(createErr.message)
    // The link holder learns the address has an account (they can sign in instead); nobody else can ask. Cyber IN1:
    // it counts as a failed attempt, so a link holder cannot probe addresses without limit (10 per IP and per hour).
    if (exists) await attempt(false)
    return json(exists ? 409 : 500, { error: exists ? 'account_exists' : 'create_failed' })
  }
  await admin.rpc('bind_invite_link_user', { p_id: linkId, p_user: created.user.id })
  await attempt(true)
  return json(200, { ok: true })
})
