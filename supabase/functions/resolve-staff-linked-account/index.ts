// Supabase Edge Function: resolve-staff-linked-account (comptes reliés par le staff, 12/12, migration
// 20261222100000_staff_linked_accounts). POST { linkId } with the caller's own Authorization: Bearer <access token>.
//
// group_staff_linked_accounts.puuid is never written by clients. The caller must be the owner, a coach, a manager or
// the analyst of the link's group. The Riot ID is resolved through the Ascend Riot proxy with the caller's own token
// (the proxy holds the Riot key, this function holds none), then written with the service role. The table's guard
// decides what is stored: a puuid that is someone else's (« main wins »), or that the target player refused, is
// cleared ('conflict' / 'refused'); a puuid already linked to another player of the group is 'conflict' (unique index).
// Answer: { status: 'verified' | 'not_found' | 'conflict' | 'refused', puuid?: string }.
//
// SL-3 (Cyber review 12/12, the Chief's decision): POST { refusalId } by the player who refused, for a refusal made before
// the account was resolved: its puuid is written (service role), so the refusal holds on the puuid, whatever Riot ID
// the staff types later. Answer: { status: 'resolved' | 'not_found' }.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase), RIOT_PROXY_URL (the proxy's base URL),
// WEB_APP_ORIGINS (optional). Deployed with verify_jwt = false like resolve-guest-puuid (auth checked here).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const ALLOWED_ORIGINS = (Deno.env.get('WEB_APP_ORIGINS') ?? 'https://app.asc3nd.app,https://nexusmind-web.nexusmind-riot-proxy.workers.dev')
  .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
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

const PUUID = /^[A-Za-z0-9_-]{20,100}$/
// Same Riot ID path rule as resolve-guest-puuid (Cyber RI1): trimmed, NFC, encoded, « . » / « .. » refused.
const riotIdPart = (s: unknown): string | null => {
  const v = String(s ?? '').trim().normalize('NFC')
  return v === '' || v === '.' || v === '..' ? null : encodeURIComponent(v)
}
const riotIdPath = (name: unknown, tag: unknown): string | null => {
  const n = riotIdPart(name)
  const t = riotIdPart(tag)
  return n && t ? `${n}/${t}` : null
}
const notFound = () => new Response(null, { status: 404 })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LINK_ROLES = ['owner', 'coach', 'manager', 'analyst']
const ACCOUNT_ROUTING: Record<string, string> = {
  BR1: 'americas', LA1: 'americas', LA2: 'americas', NA1: 'americas',
  JP1: 'asia', KR: 'asia', OC1: 'asia', PH2: 'asia', SG2: 'asia', TH2: 'asia', TW2: 'asia', VN2: 'asia',
  EUN1: 'europe', EUW1: 'europe', RU: 'europe', TR1: 'europe', ME1: 'europe',
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  if (cors === null) return new Response(JSON.stringify({ error: 'origin_not_allowed' }), { status: 403 })
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'login_required' })
  const proxy = (Deno.env.get('RIOT_PROXY_URL') ?? '').replace(/\/+$/, '')
  if (!proxy) return json(500, { error: 'proxy_not_configured' })

  const body = await req.json().catch(() => null) as { linkId?: unknown; refusalId?: unknown } | null
  const linkId = typeof body?.linkId === 'string' ? body.linkId : ''
  const refusalId = typeof body?.refusalId === 'string' ? body.refusalId : ''
  if (!UUID.test(linkId) && !UUID.test(refusalId)) return json(400, { error: 'invalid_link' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !userData?.user) return json(401, { error: 'invalid_session' })
  const uid = userData.user.id
  if (refusalId) return resolveRefusal(admin, refusalId, uid, token, proxy, json)

  const { data: link, error: lErr } = await admin.from('group_staff_linked_accounts')
    .select('id, group_id, game_name, tag_line, platform, source').eq('id', linkId).maybeSingle()
  if (lErr) return json(500, { error: 'read_failed' })
  // A link of a group the caller is not in reads as not found (its existence is not revealed).
  const { data: me } = link
    ? await admin.from('group_members').select('role, staff_roles').eq('group_id', link.group_id).eq('user_id', uid).maybeSingle()
    : { data: null }
  if (!link || !me) return json(404, { error: 'not_found' })
  const roles = [me.role as string, ...((me.staff_roles as string[] | null) ?? [])]
  if (!roles.some((r) => LINK_ROLES.includes(r))) return json(403, { error: 'forbidden' })
  // A session link already carries the puuid read from the stored match: nothing to resolve.
  if (link.source === 'session') return json(200, { status: 'verified' })

  const routing = ACCOUNT_ROUTING[link.platform] ?? 'europe'
  const path = riotIdPath(link.game_name, link.tag_line)
  const res = path ? await fetch(`${proxy}/${routing}/riot/account/v1/accounts/by-riot-id/${path}`, {
    headers: { authorization: `Bearer ${token}` },
  }) : notFound()
  // Only the row as it was read is written: a link replaced meanwhile keeps its own state.
  const write = (patch: Record<string, unknown>) => admin.from('group_staff_linked_accounts').update(patch)
    .eq('id', link.id).eq('game_name', link.game_name).eq('tag_line', link.tag_line).eq('platform', link.platform)
    .select('puuid, puuid_status').maybeSingle()
  if (res.status === 404) {
    const { error } = await write({ puuid: null, puuid_status: 'not_found' })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'not_found' })
  }
  if (!res.ok) return json(502, { error: 'riot_unavailable', status: res.status })
  const acct = await res.json().catch(() => null) as { puuid?: string } | null
  const puuid = acct?.puuid && PUUID.test(acct.puuid) ? acct.puuid : null
  if (!puuid) {
    const { error } = await write({ puuid: null, puuid_status: 'not_found' })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'not_found' })
  }
  const { data: stored, error: upErr } = await write({ puuid, puuid_status: 'verified' })
  if (upErr?.code === '23505') {
    const { error } = await write({ puuid: null, puuid_status: 'conflict' })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'conflict' })
  }
  if (upErr) return json(500, { error: 'write_failed' })
  // The guard may have cleared it (someone else's account, or refused by the player).
  const status = (stored?.puuid_status as string | null) ?? 'verified'
  return json(200, status === 'verified' ? { status, puuid } : { status })
})

/** SL-3: the puuid of a refusal made before the account was resolved. Only the player who refused; a refusal of
 * another user reads as not found. A puuid already refused by them elsewhere in the group: the duplicate is dropped. */
async function resolveRefusal(admin: any, refusalId: string, uid: string, token: string, proxy: string, json: (s: number, b: unknown) => Response): Promise<Response> {
  const { data: ref, error } = await admin.from('staff_linked_account_refusals')
    .select('id, group_id, user_id, puuid, game_name, tag_line, platform').eq('id', refusalId).maybeSingle()
  if (error) return json(500, { error: 'read_failed' })
  if (!ref || ref.user_id !== uid) return json(404, { error: 'not_found' })
  if (ref.puuid) return json(200, { status: 'resolved' })
  const routing = ACCOUNT_ROUTING[ref.platform ?? 'EUW1'] ?? 'europe'
  const path = riotIdPath(ref.game_name, ref.tag_line)
  const res = path ? await fetch(`${proxy}/${routing}/riot/account/v1/accounts/by-riot-id/${path}`, { headers: { authorization: `Bearer ${token}` } }) : notFound()
  if (res.status === 404) return json(200, { status: 'not_found' })
  if (!res.ok) return json(502, { error: 'riot_unavailable', status: res.status })
  const acct = await res.json().catch(() => null) as { puuid?: string } | null
  const puuid = acct?.puuid && PUUID.test(acct.puuid) ? acct.puuid : null
  if (!puuid) return json(200, { status: 'not_found' })
  const { error: upErr } = await admin.from('staff_linked_account_refusals').update({ puuid }).eq('id', ref.id).is('puuid', null)
  if (upErr?.code === '23505') {
    await admin.from('staff_linked_account_refusals').delete().eq('id', ref.id)
    return json(200, { status: 'resolved' })
  }
  return upErr ? json(500, { error: 'write_failed' }) : json(200, { status: 'resolved' })
}
