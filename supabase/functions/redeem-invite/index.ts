// Supabase Edge Function: redeem-invite (invite-only access).
// POST { email, code } — creates the account when the code is a valid access
// invite (public.access_invites), so the caller can then receive an e-mail
// sign-in code. Public sign-ups are disabled.
//
// 04/12/2026, closed beta (DECISIONS 04/12): a GROUP code (public.group_invites, reusable) no longer creates an
// account; it answers exactly like an unknown code (invalid_invite, counted as a failed attempt). Someone who already
// has an account still joins a group with its code from the app (join_group, unchanged). Access: a personal access
// code, or a single-use invite link (redeem-invite-link); otherwise the access request on the site.
//
// Responses never reveal whether an e-mail already has an account.
// Brute force (CyberSecurity review, 19/11/2026):
//   - 10 failed attempts per IP per hour, then 429. The IP is cf-connecting-ip only (set by the platform's edge);
//     x-forwarded-for is never trusted (a client can write it). Without cf-connecting-ip, every such request shares
//     one bucket, and a warning is logged: check on deploy that Supabase provides it.
//   - a global cap of failed attempts per hour, whatever the IP, against a brute force spread over many browsers;
//   - CORS limited to the showcase site and the web app (INVITE_ALLOWED_ORIGINS), so other sites cannot make their
//     visitors' browsers try codes; requests without an Origin (the desktop's main process) are unaffected;
//   - a JSON body is required.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const ALLOWED_ORIGINS = (Deno.env.get('INVITE_ALLOWED_ORIGINS')
  // asc3nd.app (19/11/2026): the site and web app moved; the old addresses stay allowed during the transition.
  ?? 'https://app.asc3nd.app,https://asc3nd.app,https://nexusmind-web.nexusmind-riot-proxy.workers.dev,https://ascend-site.nexusmind-riot-proxy.workers.dev')
  .split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)

/** CORS headers for this request: {} without an Origin, null for a site that is not allowed. */
function corsFor(req: Request): Record<string, string> | null {
  const origin = req.headers.get('origin')
  if (!origin) return {}
  if (!ALLOWED_ORIGINS.includes(origin)) return null
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'Origin',
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
// Access codes are 12 characters. A group code (10) passes this check and is then refused like any unknown code;
// anything shorter is rejected before it counts as a failure.
const CODE = /^[A-Z0-9]{10,16}$/
const MAX_FAILS_PER_HOUR = 10
// Attack detector, not a brute-force guard (codes have >= 8e14 combinations):
// a low cap would let a few IPs block every invite sign-up for an hour.
const MAX_GLOBAL_FAILS_PER_HOUR = Number(Deno.env.get('INVITE_MAX_GLOBAL_FAILS_PER_HOUR') ?? 5000)

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  if (cors === null) return new Response(JSON.stringify({ error: 'origin_not_allowed' }), { status: 403 })
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return json(415, { error: 'json_required' })
  }

  let body: { email?: unknown; code?: unknown }
  try { body = await req.json() } catch { return json(400, { error: 'invalid_request' }) }
  const email = String(body.email ?? '').trim().toLowerCase()
  const code = String(body.code ?? '').trim().toUpperCase()
  if (!EMAIL.test(email) || email.length > 254 || !CODE.test(code)) return json(400, { error: 'invalid_request' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Never x-forwarded-for: a client can set it to anything and get a fresh bucket on every request.
  const ip = req.headers.get('cf-connecting-ip')?.trim()
  if (!ip) console.warn('[redeem-invite] no cf-connecting-ip header: falling back to one shared bucket')
  const ipHash = await sha256(`nexusmind-invite:${ip || 'unknown'}`)
  const since = new Date(Date.now() - 3600_000).toISOString()
  const [perIp, global] = await Promise.all([
    admin.from('access_invite_attempts')
      .select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).eq('ok', false).gte('created_at', since),
    admin.from('access_invite_attempts')
      .select('id', { count: 'exact', head: true }).eq('ok', false).gte('created_at', since),
  ])
  if ((perIp.count ?? 0) >= MAX_FAILS_PER_HOUR) return json(429, { error: 'too_many_attempts' })
  if ((global.count ?? 0) >= MAX_GLOBAL_FAILS_PER_HOUR) {
    console.warn('[redeem-invite] global failure cap reached: refusing every attempt for now')
    return json(429, { error: 'too_many_attempts' })
  }

  const fail = async () => {
    await admin.from('access_invite_attempts').insert({ ip_hash: ipHash, ok: false })
    return json(400, { error: 'invalid_invite' })
  }

  const now = new Date().toISOString()
  // The app access invite (optionally bound to one e-mail): the only code that creates an account.
  const { data: access } = await admin.from('access_invites')
    .select('code, email, uses, max_uses').eq('code', code).eq('revoked', false).gt('expires_at', now).maybeSingle()
  if (!access || access.uses >= access.max_uses || (access.email && access.email !== email)) return fail()

  // Cyber E1 (04/12): the use is taken BEFORE the account is created, by compare-and-set on the count read above.
  // Two requests at once on a single-use code: one update matches, the other finds no row and fails like a used code.
  const { data: taken, error: takeErr } = await admin.from('access_invites')
    .update({ uses: access.uses + 1 }).eq('code', code).eq('uses', access.uses).eq('revoked', false).select('code')
  if (takeErr) return json(503, { error: 'unavailable' })
  if (!taken?.length) return fail()
  // No account was created (it already existed, or Auth failed): the use is given back (only if nobody took the
  // next one meanwhile; otherwise it stays spent, the safe side).
  const giveBack = () => admin.from('access_invites').update({ uses: access.uses }).eq('code', code).eq('uses', access.uses + 1)

  const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, email_confirm: true })
  const alreadyExists = !!createErr && /already|registered|exists/i.test(createErr.message)
  if (createErr) await giveBack()
  if (createErr && !alreadyExists) return json(500, { error: 'create_failed' })

  // Cyber GI1 (11/12): an account made with an access code came in through the beta gate (it may open group links).
  // Before 20261211100000 is applied the function does not exist: nothing to record.
  if (created?.user) await admin.rpc('grant_beta_access', { p_user: created.user.id, p_source: 'access_code' })
  await admin.from('access_invite_attempts').insert({ ip_hash: ipHash, ok: true })
  return json(200, { ok: true })
})
