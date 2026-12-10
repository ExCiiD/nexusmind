import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { INVITE_CHECK_PATH, INVITE_REDEEM_PATH, handleInvite, isInviteToken, parseRedeem, sha256Hex } from '../../site/inviteHandler'
import { inviteLinkStatus, inviteLinkUrl } from '../../src/lib/accessCore'

/** 02/12/2026: single-use invite links (docs/prod/LIEN_INVITATION.md). */
const TOKEN = 'Ab3_-xYz0123456789abcdefghijklmnopqrstuvwxy'.slice(0, 43)
const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', INVITE_LINK_SECRET: 's'.repeat(40), ACCESS_IP_SALT: 'salt' }
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request(`https://asc3nd.app${path}`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://asc3nd.app', 'cf-connecting-ip': '1.2.3.4', ...headers }, body: JSON.stringify(body),
})
const okJson = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

describe('the link (app side)', () => {
  it('the token is in the fragment, never a path or query (no request log ever holds it)', () => {
    expect(isInviteToken(TOKEN)).toBe(true)
    expect(inviteLinkUrl(TOKEN)).toBe(`https://asc3nd.app/invite#${TOKEN}`)
    expect(() => inviteLinkUrl('short')).toThrow('INVALID_TOKEN')
  })

  it('a link is pending, used, revoked or expired', () => {
    const base = { id: 'x', note: null, createdAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-15T00:00:00Z', revoked: false, usedAt: null }
    const now = Date.parse('2026-12-02T00:00:00Z')
    expect(inviteLinkStatus(base, now)).toBe('active')
    expect(inviteLinkStatus({ ...base, usedAt: '2026-12-02T00:00:00Z' }, now)).toBe('used')
    expect(inviteLinkStatus({ ...base, revoked: true }, now)).toBe('revoked')
    expect(inviteLinkStatus(base, Date.parse('2026-12-16T00:00:00Z'))).toBe('expired')
  })
})

describe('the site check (/api/invite/check): only the hash leaves the Worker, failures closed', () => {
  it('asks the status of the hash, never sends the token', async () => {
    const fetchFn = vi.fn(async () => okJson('valid'))
    const res = await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, fetchFn as any)
    expect(await res.json()).toEqual({ status: 'valid' })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/invite_link_status')
    expect(String(init.body)).toBe(JSON.stringify({ p_token_hash: await sha256Hex(TOKEN) }))
    expect(String(init.body)).not.toContain(TOKEN)
  })

  it('a malformed token is invalid without asking; an unexpected answer is invalid', async () => {
    const fetchFn = vi.fn(async () => okJson('weird'))
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: 'nope' }), env, fetchFn as any)).json()).toEqual({ status: 'invalid' })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, fetchFn as any)).json()).toEqual({ status: 'invalid' })
  })

  // 10/12/2026 (Cyber IP1): a team link says so before the account exists, with one boolean and nothing else.
  it('a valid team link adds team: true, asked by hash at the same time as the status', async () => {
    const fetchFn = vi.fn(async (url: string) => okJson(url.endsWith('/invite_link_is_team') ? true : 'valid'))
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, fetchFn as any)).json()).toEqual({ status: 'valid', team: true })
    const urls = fetchFn.mock.calls.map((c) => (c as unknown as [string])[0])
    expect(urls).toEqual(['https://x.supabase.co/rest/v1/rpc/invite_link_status', 'https://x.supabase.co/rest/v1/rpc/invite_link_is_team'])
    for (const c of fetchFn.mock.calls) expect(String((c as unknown as [string, RequestInit])[1].body)).not.toContain(TOKEN)
  })

  it('the team flag never shows for a link that is not valid, nor when its call fails', async () => {
    const used = vi.fn(async (url: string) => okJson(url.endsWith('/invite_link_is_team') ? true : 'used'))
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, used as any)).json()).toEqual({ status: 'used' })
    const broken = vi.fn(async (url: string) => (url.endsWith('/invite_link_is_team') ? okJson({ message: 'not found' }, 404) : okJson('valid')))
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, broken as any)).json()).toEqual({ status: 'valid' })
    const odd = vi.fn(async (url: string) => okJson(url.endsWith('/invite_link_is_team') ? 'yes' : 'valid'))
    expect(await (await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }), env, odd as any)).json()).toEqual({ status: 'valid' })
  })

  it('another site cannot call it; GET is refused', async () => {
    const fetchFn = vi.fn()
    expect((await handleInvite(post(INVITE_CHECK_PATH, { token: TOKEN }, { origin: 'https://evil.example' }), env, fetchFn as any)).status).toBe(403)
    expect((await handleInvite(new Request(`https://asc3nd.app${INVITE_CHECK_PATH}`), env, fetchFn as any)).status).toBe(405)
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('the sign-up (/api/invite/redeem)', () => {
  it('checks the fields: e-mail, password 8-72 characters, a well-formed token', () => {
    expect(parseRedeem({ token: TOKEN, email: ' Me@Mail.com ', password: '12345678' })).toEqual({ token: TOKEN, email: 'me@mail.com', password: '12345678' })
    expect(parseRedeem({ token: TOKEN, email: 'me@mail.com', password: 'short' })).toBeNull()
    expect(parseRedeem({ token: TOKEN, email: 'me@mail.com', password: 'x'.repeat(73) })).toBeNull()
    expect(parseRedeem({ token: 'bad', email: 'me@mail.com', password: '12345678' })).toBeNull()
  })

  it('forwards the hash (not the token) with the shared secret and a salted IP hash', async () => {
    const fetchFn = vi.fn(async () => okJson({ ok: true }))
    const res = await handleInvite(post(INVITE_REDEEM_PATH, { token: TOKEN, email: 'me@mail.com', password: '12345678' }), env, fetchFn as any)
    expect(await res.json()).toEqual({ result: 'ok' })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://x.supabase.co/functions/v1/redeem-invite-link')
    expect((init.headers as Record<string, string>)['x-invite-link-secret']).toBe(env.INVITE_LINK_SECRET)
    const sent = JSON.parse(String(init.body))
    expect(sent.tokenHash).toBe(await sha256Hex(TOKEN))
    expect(String(init.body)).not.toContain(TOKEN)
    expect(sent.ipHash).toMatch(/^[0-9a-f]{64}$/)
    expect(String(init.body)).not.toContain('1.2.3.4')
  })

  it('a second use reads « used »; without the secret nothing is created', async () => {
    const used = vi.fn(async () => okJson({ error: 'used' }, 409))
    expect(await (await handleInvite(post(INVITE_REDEEM_PATH, { token: TOKEN, email: 'me@mail.com', password: '12345678' }), env, used as any)).json()).toEqual({ result: 'used' })
    const none = vi.fn()
    const res = await handleInvite(post(INVITE_REDEEM_PATH, { token: TOKEN, email: 'me@mail.com', password: '12345678' }), { ...env, INVITE_LINK_SECRET: undefined }, none as any)
    expect(res.status).toBe(503)
    expect(none).not.toHaveBeenCalled()
  })
})

describe('server side (migration and Edge Function, static)', () => {
  // 05/12: line endings normalized: a checkout with CRLF (a release worktree) reads the same as one with LF.
  const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8').replace(/\r\n/g, '\n')
  const sql = src('supabase/migrations/20261202170000_access_invite_links.sql')

  it('only the hash is stored; consumption is one conditional update', () => {
    expect(sql).toMatch(/token_hash\s+text not null unique check \(token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/)
    expect(sql).not.toMatch(/\btoken\s+text\b/)
    expect(sql).toMatch(/update public\.access_invite_links set used_at = now\(\)\s+where token_hash = p_token_hash and used_at is null and not revoked and expires_at > now\(\)\s+returning id/)
    // Same rights as access codes, plus a quota.
    expect(sql).toContain("if not private.is_app_admin() then raise exception 'forbidden'")
    expect(sql).toContain('private.invite_link_quota()')
  })

  it('claim / release / bind are the Edge Function\'s only; a revoked link reads invalid', () => {
    for (const fn of ['claim_invite_link(text)', 'release_invite_link(uuid)', 'bind_invite_link_user(uuid, uuid)']) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon, authenticated;`)
      expect(sql).toContain(`grant execute on function public.${fn} to service_role;`)
    }
    expect(sql).toMatch(/when l\.revoked then 'invalid'/)
  })

  it('the Edge Function checks its secret in constant time, claims before creating, releases on failure', () => {
    const fn = src('supabase/functions/redeem-invite-link/index.ts')
    expect(fn).toContain('sameSecret(')
    expect(fn.indexOf("rpc('claim_invite_link'")).toBeLessThan(fn.indexOf('createUser('))
    expect(fn).toContain("rpc('release_invite_link'")
    expect(fn).not.toMatch(/console\.(log|warn|error)\([^)]*(email|password|tokenHash)/)
  })

  it('the page removes the token from the address bar and sends no referrer', () => {
    expect(src('site/src/client/invite.js')).toContain("history.replaceState(null, '', location.pathname)")
    expect(src('site/build.mjs')).toMatch(/\/invite\n {2}! Referrer-Policy\n {2}Referrer-Policy: no-referrer/)
  })
})
