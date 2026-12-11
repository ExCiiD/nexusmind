/**
 * The showcase site's invite link routes (docs/prod/LIEN_INVITATION.md, 02/12/2026). NOT DEPLOYED: Cyber review, then
 * the user's go.
 *
 *   POST /api/invite/check   { token }                   → { status: 'valid' | 'used' | 'expired' | 'invalid', roles? }
 *     roles (a usable TEAM link only, DECISIONS 10/12 last line): which of the five roles are full, nothing else
 *     ({ coach, starter, sub, manager, analyst }: true = « complet »). A single invite link has no roles.
 *   POST /api/invite/redeem  { token, email, password, role? }  → { result: 'ok' | 'confirm' | 'role_full' | … }
 *     role: the one picked on a team link (coach, starter, sub, manager, analyst); a single link ignores it.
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

/** The roles a team link offers, in the page's order. */
export const TEAM_ROLES = ['coach', 'starter', 'sub', 'manager', 'analyst'] as const
export type TeamRole = typeof TEAM_ROLES[number]
const isTeamRole = (r: unknown): r is TeamRole => typeof r === 'string' && (TEAM_ROLES as readonly string[]).includes(r)

/** The answer of team_invite_link_roles, kept to five booleans; null for anything else (fail closed: no picker). */
export function parseRoles(v: unknown): Record<TeamRole, boolean> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!TEAM_ROLES.every((r) => typeof o[r] === 'boolean')) return null
  return Object.fromEntries(TEAM_ROLES.map((r) => [r, o[r] as boolean])) as Record<TeamRole, boolean>
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The fields of a sign-up, checked; null when anything is off. */
export function parseRedeem(body: Record<string, unknown>): { token: string; email: string; password: string; role?: TeamRole } | null {
  const token = body.token
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = typeof body.password === 'string' ? body.password : ''
  if (!isInviteToken(token) || !EMAIL.test(email) || email.length > 254 || password.length < 8 || password.length > 72) return null
  if (body.role !== undefined && !isTeamRole(body.role)) return null
  return isTeamRole(body.role) ? { token, email, password, role: body.role } : { token, email, password }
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

// 11/12 (audit beta.2): revoked and full (a team link with every role taken) are states of their own on the page.
const STATUSES = new Set(['valid', 'used', 'full', 'expired', 'revoked', 'invalid'])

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
    const [res, rolesRes] = await Promise.all([rpc('invite_link_status'), rpc('team_invite_link_roles')])
    if (!res?.ok) return reply(503, { result: 'unavailable' })
    const status: unknown = await res.json().catch(() => null)
    // Fail closed: anything unexpected is « invalid ».
    const safe = typeof status === 'string' && STATUSES.has(status) ? status : 'invalid'
    // Before 20261211100000 is applied the roles function does not exist: no roles, a plain link.
    const roles = safe === 'valid' && rolesRes?.ok ? parseRoles(await rolesRes.json().catch(() => null)) : null
    return reply(200, roles ? { status: safe, roles } : { status: safe })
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
        ...(parsed.role ? { role: parsed.role } : {}),
        ipHash: await sha256Hex(`${env.ACCESS_IP_SALT}:invite:${ip}`),
      }),
    }).catch(() => null)
    if (!res) return reply(503, { result: 'unavailable' })
    const out = await res.json().catch(() => ({})) as { ok?: boolean; confirm?: boolean; error?: string }
    // Cyber GI2: a team link's account confirms its address with the e-mail code before joining the team.
    if (res.ok && out.ok) return reply(200, { result: out.confirm === true ? 'confirm' : 'ok' })
    const known = ['used', 'full', 'expired', 'revoked', 'invalid', 'account_exists', 'too_many_attempts', 'invalid_request', 'role_full', 'role_required']
    const result = out.error && known.includes(out.error) ? out.error : 'unavailable'
    return reply(result === 'too_many_attempts' ? 429 : result === 'unavailable' ? 503 : 409, { result })
  }
  return reply(404, { result: 'not_found' })
}
