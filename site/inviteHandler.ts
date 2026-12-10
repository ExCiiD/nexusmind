/**
 * The showcase site's invite link routes (docs/prod/LIEN_INVITATION.md, 02/12/2026). NOT DEPLOYED: Cyber review, then
 * the user's go.
 *
 *   POST /api/invite/check   { token }                   → { status: 'valid' | 'used' | 'expired' | 'invalid', team?: true }
 *     (10/12/2026, Cyber IP1: `team: true` only for a valid team-link token, from public.invite_link_is_team: the page
 *     then says that the group's creator keeps staff access during the beta. Nothing else about the group.)
 *   POST /api/invite/redeem  { token, email, password }  → { result: 'ok' | 'used' | 'expired' | 'invalid' | … }
 *
 * The token arrives in a POST body only (the page reads it from the URL fragment, never sent to a server), is hashed
 * here (sha256) and only the hash goes on. The check uses the publishable key (public.invite_link_status); the account
 * is created by the redeem-invite-link Edge Function, which this Worker authenticates with INVITE_LINK_SECRET (no
 * service_role key in this Worker, Cyber M1). Nothing here logs the token, the hash, the e-mail or the password.
 */

export interface InviteEnv {
  SUPABASE_URL?: string
  SUPABASE_PUBLISHABLE_KEY?: string
  /** Secret shared with the redeem-invite-link Edge Function (32 characters or more). */
  INVITE_LINK_SECRET?: string
  /** Secret: keys the IP hash of the rate limit (same use as ACCESS_IP_SALT). */
  ACCESS_IP_SALT?: string
}

export const INVITE_CHECK_PATH = '/api/invite/check'
export const INVITE_REDEEM_PATH = '/api/invite/redeem'
const MAX_BODY_BYTES = 2048

/** A token from create_access_invite_link: 32 bytes in base64url, no padding (43 characters). */
export const isInviteToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The fields of a sign-up, checked; null when anything is off. */
export function parseRedeem(body: Record<string, unknown>): { token: string; email: string; password: string } | null {
  const token = body.token
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = typeof body.password === 'string' ? body.password : ''
  if (!isInviteToken(token) || !EMAIL.test(email) || email.length > 254 || password.length < 8 || password.length > 72) return null
  return { token, email, password }
}

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS })

/** Same origin only (the page lives on this site); a missing Origin only when Fetch Metadata agrees. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (origin) return origin === new URL(req.url).origin
  const site = req.headers.get('sec-fetch-site')
  return site === null || site === 'same-origin'
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) return null
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return null
  const text = await req.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return null
  try {
    const v: unknown = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch { return null }
}

const STATUSES = new Set(['valid', 'used', 'expired', 'invalid'])

export async function handleInvite(req: Request, env: InviteEnv, fetchFn: typeof fetch = fetch): Promise<Response> {
  const path = new URL(req.url).pathname
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { ...HEADERS, allow: 'POST' } })
  if (!sameOrigin(req)) return reply(403, { result: 'forbidden' })
  const body = await readJson(req)
  if (!body) return reply(400, { result: 'invalid_request' })
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    console.error('[site] invite: missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY')
    return reply(503, { result: 'unavailable' })
  }

  if (path === INVITE_CHECK_PATH) {
    // A malformed token is just invalid: nothing is asked.
    if (!isInviteToken(body.token)) return reply(200, { status: 'invalid' })
    const hash = await sha256Hex(body.token)
    const apikey = env.SUPABASE_PUBLISHABLE_KEY
    const rpc = (fn: string) => fetchFn(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey, 'content-type': 'application/json' },
      body: JSON.stringify({ p_token_hash: hash }),
    }).catch(() => null)
    // Both at once (no extra wait). The team flag is optional: a server without it, or any error, just omits it.
    const [res, teamRes] = await Promise.all([rpc('invite_link_status'), rpc('invite_link_is_team')])
    if (!res?.ok) return reply(503, { result: 'unavailable' })
    const status: unknown = await res.json().catch(() => null)
    // Fail closed: anything unexpected is « invalid ».
    const safe = typeof status === 'string' && STATUSES.has(status) ? status : 'invalid'
    const team = safe === 'valid' && teamRes?.ok ? (await teamRes.json().catch(() => null)) === true : false
    return reply(200, team ? { status: safe, team: true } : { status: safe })
  }

  if (path === INVITE_REDEEM_PATH) {
    const parsed = parseRedeem(body)
    if (!parsed) return reply(400, { result: 'invalid_request' })
    if (!env.INVITE_LINK_SECRET || env.INVITE_LINK_SECRET.length < 32 || !env.ACCESS_IP_SALT) {
      console.error('[site] invite: missing INVITE_LINK_SECRET or ACCESS_IP_SALT')
      return reply(503, { result: 'unavailable' })
    }
    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown'
    const res = await fetchFn(`${env.SUPABASE_URL}/functions/v1/redeem-invite-link`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: env.SUPABASE_PUBLISHABLE_KEY, 'x-invite-link-secret': env.INVITE_LINK_SECRET },
      body: JSON.stringify({
        tokenHash: await sha256Hex(parsed.token),
        email: parsed.email,
        password: parsed.password,
        ipHash: await sha256Hex(`${env.ACCESS_IP_SALT}:invite:${ip}`),
      }),
    }).catch(() => null)
    if (!res) return reply(503, { result: 'unavailable' })
    const out = await res.json().catch(() => ({})) as { ok?: boolean; error?: string }
    if (res.ok && out.ok) return reply(200, { result: 'ok' })
    const known = ['used', 'expired', 'invalid', 'account_exists', 'too_many_attempts', 'invalid_request']
    const result = out.error && known.includes(out.error) ? out.error : 'unavailable'
    return reply(result === 'too_many_attempts' ? 429 : result === 'unavailable' ? 503 : 409, { result })
  }
  return reply(404, { result: 'not_found' })
}
