// Supabase Edge Function: resolve-guest-puuid (tryouts, 29/11/2026, migration 20261129200000_tryouts_guests_lineup).
// POST { guestId } with the caller's own Authorization: Bearer <access token>.
//
// group_guest_players.puuid is never written by clients (same rule as group_members.puuid, #38). The caller must be
// the owner, a coach or a manager of the guest's group. The guest's Riot ID is resolved through the Ascend Riot
// proxy with the caller's own token (the proxy authenticates Supabase users and holds the Riot key, this function
// holds none), then written with the service role:
//   - 'verified'  : the puuid is written.
//   - 'member_match': the puuid is written, and a member of the group declares that same Riot account. Only a
//                   proposal (merge_candidate_user_id): the staff confirms the merge (confirm_guest_merge). Cyber B1.
//   - 'merged'    : the guest was already merged by the staff, nothing done.
//   - 'not_found' : no such Riot ID, puuid cleared.
//   - 'conflict'  : another guest of the group already holds that puuid (unique index), puuid cleared.
// Answer: { status: 'verified' | 'member_match' | 'merged' | 'not_found' | 'conflict', puuid?: string }.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase), RIOT_PROXY_URL (the proxy's base URL),
// WEB_APP_ORIGINS (optional). Deployed with verify_jwt = false like verify-member-puuid (auth checked here).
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
// 03/12: a Riot ID in the URL: each part trimmed, NFC, percent-encoded (same as src/lib/riotIdPathCore.ts). An empty
// part, « . » or « .. » is refused (Cyber RI1: fetch would resolve it as a path segment): null, read as « not found ».
const riotIdPart = (s: unknown): string | null => {
  const v = String(s ?? '').trim().normalize('NFC')
  return v === '' || v === '.' || v === '..' ? null : encodeURIComponent(v)
}
const riotIdPath = (name: unknown, tag: unknown): string | null => {
  const n = riotIdPart(name)
  const t = riotIdPart(tag)
  return n && t ? `${n}/${t}` : null
}
/** A refused Riot ID answers like Riot's « no such account ». */
const notFound = () => new Response(null, { status: 404 })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROSTER_ROLES = ['owner', 'coach', 'manager']
// account-v1 answers on americas, asia and europe (not sea): the cluster closest to the guest's platform.
const ACCOUNT_ROUTING: Record<string, string> = {
  BR1: 'americas', LA1: 'americas', LA2: 'americas', NA1: 'americas',
  JP1: 'asia', KR: 'asia', OC1: 'asia', PH2: 'asia', SG2: 'asia', TH2: 'asia', TW2: 'asia', VN2: 'asia',
  EUN1: 'europe', EUW1: 'europe', RU: 'europe', TR1: 'europe',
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

  const body = await req.json().catch(() => null) as { guestId?: unknown } | null
  const guestId = typeof body?.guestId === 'string' ? body.guestId : ''
  if (!UUID.test(guestId)) return json(400, { error: 'invalid_guest' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !userData?.user) return json(401, { error: 'invalid_session' })
  const uid = userData.user.id

  const { data: guest, error: gErr } = await admin.from('group_guest_players')
    .select('id, group_id, game_name, tag_line, platform, merged_user_id').eq('id', guestId).maybeSingle()
  if (gErr) return json(500, { error: 'read_failed' })
  // A guest of a group the caller is not in reads as not found (its existence is not revealed).
  const { data: me } = guest
    ? await admin.from('group_members').select('role, staff_roles').eq('group_id', guest.group_id).eq('user_id', uid).maybeSingle()
    : { data: null }
  if (!guest || !me) return json(404, { error: 'not_found' })
  const roles = [me.role as string, ...((me.staff_roles as string[] | null) ?? [])]
  if (!roles.some((r) => ROSTER_ROLES.includes(r))) return json(403, { error: 'forbidden' })
  if (guest.merged_user_id) return json(200, { status: 'merged' })

  const routing = ACCOUNT_ROUTING[guest.platform] ?? 'europe'
  const path = riotIdPath(guest.game_name, guest.tag_line)
  const res = path ? await fetch(`${proxy}/${routing}/riot/account/v1/accounts/by-riot-id/${path}`, {
    headers: { authorization: `Bearer ${token}` },
  }) : notFound()
  // Only the row as it was read is written: a Riot ID changed meanwhile keeps its own (cleared) state.
  const write = (patch: Record<string, unknown>) => admin.from('group_guest_players').update(patch)
    .eq('id', guest.id).eq('game_name', guest.game_name).eq('tag_line', guest.tag_line).eq('platform', guest.platform)
  if (res.status === 404) {
    const { error } = await write({ puuid: null, puuid_status: 'not_found', merge_candidate_user_id: null })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'not_found' })
  }
  if (!res.ok) return json(502, { error: 'riot_unavailable', status: res.status })
  const acct = await res.json().catch(() => null) as { puuid?: string } | null
  const puuid = acct?.puuid && PUUID.test(acct.puuid) ? acct.puuid : null
  if (!puuid) {
    const { error } = await write({ puuid: null, puuid_status: 'not_found', merge_candidate_user_id: null })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'not_found' })
  }

  // A member of the group already declares that Riot account: only a merge PROPOSAL (Cyber B1, 29/11). Their
  // 'verified' status proves the declared Riot ID exists, not that the account is theirs: the staff confirms the
  // merge (confirm_guest_merge), never this function. maybeSingle: at most one member per puuid (unique index).
  const { data: member } = await admin.from('group_members').select('user_id')
    .eq('group_id', guest.group_id).eq('puuid', puuid).eq('puuid_status', 'verified').maybeSingle()
  const patch: Record<string, unknown> = { puuid, puuid_status: 'verified', merge_candidate_user_id: member?.user_id ?? null }
  const { error: upErr } = await write(patch)
  if (upErr?.code === '23505') {
    const { error } = await write({ puuid: null, puuid_status: 'conflict', merge_candidate_user_id: null })
    return error ? json(500, { error: 'write_failed' }) : json(200, { status: 'conflict' })
  }
  if (upErr) return json(500, { error: 'write_failed' })
  return json(200, member?.user_id ? { status: 'member_match', puuid } : { status: 'verified', puuid })
})
