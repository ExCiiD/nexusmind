/**
 * 12/12 (docs/notes/PLAN_ANTI_COPIE.md § 4.1): the closed beta's gate on the Riot relay (cloudflare/riot-proxy,
 * betaGate.ts). With REQUIRE_BETA_CLAIM = "on", only a token with the top-level claim beta: true goes through; off (the
 * default, the state until the Supabase hook has been on for more than an hour), any signed-in account does, as before.
 */
import { describe, it, expect, vi } from 'vitest'
import { betaAllowed, betaRequired, BETA_REQUIRED_ERROR } from '../../cloudflare/riot-proxy/src/betaGate'
import { handleRequest } from '../../cloudflare/riot-proxy/src/handler'
import { handleBracket } from '../../cloudflare/riot-proxy/src/bracketRoute'

const MATCH_URL = 'https://proxy.test/europe/lol/match/v5/matches/EUW1_7'
const riotOk = () => vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }))

describe('betaGate', () => {
  it('is off unless REQUIRE_BETA_CLAIM is exactly "on" (case and spaces aside)', () => {
    expect(betaRequired({})).toBe(false)
    expect(betaRequired({ REQUIRE_BETA_CLAIM: 'off' })).toBe(false)
    expect(betaRequired({ REQUIRE_BETA_CLAIM: 'true' })).toBe(false)
    expect(betaRequired({ REQUIRE_BETA_CLAIM: ' ON ' })).toBe(true)
  })

  it('off: every signed-in account passes, claim or not', () => {
    expect(betaAllowed({}, {})).toBe(true)
    expect(betaAllowed({ beta: false }, { REQUIRE_BETA_CLAIM: 'off' })).toBe(true)
  })

  it('on: only the strict boolean true passes', () => {
    const on = { REQUIRE_BETA_CLAIM: 'on' }
    expect(betaAllowed({ beta: true }, on)).toBe(true)
    for (const beta of [false, undefined, null, 'true', 1, {}, [true]]) expect(betaAllowed({ beta }, on)).toBe(false)
    // A claim the user can write (user_metadata) never counts.
    expect(betaAllowed({ user_metadata: { beta: true } } as { beta?: unknown }, on)).toBe(false)
  })
})

describe('Riot relay with the gate', () => {
  const call = (env: Record<string, string>, user: Record<string, unknown> | null) => {
    const fetchRiot = riotOk()
    const res = handleRequest(new Request(MATCH_URL, { headers: { authorization: 'Bearer t' } }), { RIOT_API_KEY: 'k', ...env }, {
      verifyUser: async () => user as never, fetchRiot, waitUntil: () => {},
    })
    return { res, fetchRiot }
  }

  it('off: a token without the claim still reaches Riot (beta.3 apps before the hook)', async () => {
    const { res, fetchRiot } = call({}, { sub: 'u' })
    expect((await res).status).toBe(200)
    expect(fetchRiot).toHaveBeenCalledOnce()
  })

  it('on: beta: true reaches Riot', async () => {
    const { res, fetchRiot } = call({ REQUIRE_BETA_CLAIM: 'on' }, { sub: 'u', beta: true })
    expect((await res).status).toBe(200)
    expect(fetchRiot).toHaveBeenCalledOnce()
  })

  it('on: beta false or missing gets 403 beta_required, and Riot is never called', async () => {
    for (const user of [{ sub: 'u', beta: false }, { sub: 'u' }, { sub: 'u', beta: 'true' }]) {
      const { res, fetchRiot } = call({ REQUIRE_BETA_CLAIM: 'on' }, user)
      const r = await res
      expect(r.status).toBe(403)
      expect(await r.json()).toEqual({ error: BETA_REQUIRED_ERROR })
      expect(r.headers.get('access-control-allow-origin')).toBe('*') // the web app can read the reason
      expect(fetchRiot).not.toHaveBeenCalled()
    }
  })

  it('on: no token is still 401 login_required (sign-in comes first)', async () => {
    const { res } = call({ REQUIRE_BETA_CLAIM: 'on' }, null)
    const r = await res
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'login_required' })
  })
})

describe('bracket import with the gate', () => {
  const req = () => new Request('https://proxy.example/bracket/leamateur/tournaments', { headers: { authorization: 'Bearer x' } })
  const up = () => vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))

  it('on: refuses an account without the claim before any upstream call', async () => {
    const fetchUpstream = up()
    const r = await handleBracket(req(), { REQUIRE_BETA_CLAIM: 'on' }, { verifyUser: async () => ({ sub: 'u', beta: false }), fetchUpstream })
    expect(r.status).toBe(403)
    expect(await r.json()).toEqual({ error: BETA_REQUIRED_ERROR })
    expect(fetchUpstream).not.toHaveBeenCalled()
  })

  it('on: lets beta: true through; off: lets anyone signed in through', async () => {
    expect((await handleBracket(req(), { REQUIRE_BETA_CLAIM: 'on' }, { verifyUser: async () => ({ sub: 'u', beta: true }), fetchUpstream: up() })).status).toBe(200)
    expect((await handleBracket(req(), {}, { verifyUser: async () => ({ sub: 'u' }), fetchUpstream: up() })).status).toBe(200)
  })
})
