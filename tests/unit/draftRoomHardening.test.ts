import { describe, expect, it } from 'vitest'
import { HELLO_CHECK_MS, HELLO_TIMEOUT_MS, MAX_CAPTAIN_B, MAX_OPEN, MAX_TEAM_A, canAdmit, chooseEviction, connectDecision, helloDeadline, helloExpired } from '../../cloudflare/draft-room/src/admission'
import { authorizerFor, createTestAuthorizer, isLocalSupabaseUrl } from '../../cloudflare/draft-room/src/auth'
import { resolveHello, verifyFreshMember } from '../../cloudflare/draft-room/src/connect'
import { buildHolderRequest } from '../../cloudflare/draft-room/src/holderSync'
import { parseClientMessage } from '../../cloudflare/draft-room/src/protocol'
import { CHAMPS, T0, auth, fresh } from '../../cloudflare/draft-room/test/kit'

const set = new Set(CHAMPS)
const PROD = 'https://zwubyzrfpelhxjjezvrh.supabase.co'

describe('draft room · DR1 admission', () => {
  it('closes a socket that says nothing after 10 s', () => {
    expect(HELLO_TIMEOUT_MS).toBe(10_000)
    expect(helloDeadline(T0)).toBe(T0 + 10_000)
    expect(helloExpired(T0, T0 + 9_999)).toBe(false)
    expect(helloExpired(T0, T0 + 10_000)).toBe(true)
  })

  it('a flood of silent sockets only evicts its own, and never keeps the holder or the captain out', () => {
    // 30 silent sockets from someone who knows the series id
    let socks: { id: number; connectedAt: number; kind: 'spectator' | null }[] = Array.from({ length: MAX_OPEN }, (_, i) => ({ id: i, connectedAt: 1000 + i, kind: null }))
    const counts = (xs: typeof socks, A = 0, B = 0) => ({ pending: xs.filter((s) => s.kind === null).length, spectator: xs.filter((s) => s.kind === 'spectator').length, A, captainB: B })
    expect(connectDecision(counts(socks))).toBe('evict')
    // the holder connects: the OLDEST silent socket goes, the holder's own socket (the newest) stays
    const victim = chooseEviction(socks)
    expect(victim).toBe(0)
    socks = [...socks.filter((s) => s.id !== victim), { id: 100, connectedAt: 5000, kind: null }]
    // the holder says hello: team A has its own places, whatever the pool holds
    expect(canAdmit('A', { ...counts(socks.filter((s) => s.id !== 100)), A: 0 })).toBe(true)
    expect(canAdmit('captainB', counts(socks.filter((s) => s.id !== 100)))).toBe(true)
    // thirty real spectators fill the pool: the next connection still gets in, taking the oldest spectator's place
    const specs = Array.from({ length: MAX_OPEN }, (_, i) => ({ id: i, connectedAt: i, kind: 'spectator' as const }))
    expect(connectDecision(counts(specs))).toBe('evict')
    expect(chooseEviction(specs)).toBe(0)
    expect(chooseEviction([{ id: 1, connectedAt: 9, kind: null }, { id: 2, connectedAt: 1, kind: 'spectator' }])).toBe(1) // unidentified first
    expect(chooseEviction([])).toBeNull()
    expect(connectDecision({ pending: 3, spectator: 10, A: 6, captainB: 4 })).toBe('ok')
  })

  it('DL1: a socket whose hello is being checked is never evicted, and keeps its time to finish', () => {
    const pool = [
      { id: 0, connectedAt: 1000, kind: 'helloing' as const }, // the oldest, but in the middle of its hello
      { id: 1, connectedAt: 2000, kind: null },
      { id: 2, connectedAt: 3000, kind: null },
    ]
    expect(chooseEviction(pool)).toBe(1)
    expect(chooseEviction(pool.filter((s) => s.id !== 1 && s.id !== 2))).toBeNull() // nothing else to evict: nobody
    // a burst of 40 new silent sockets only ever evicts the silent ones, never the member checking their hello
    let sockets: { id: number; connectedAt: number; kind: 'spectator' | 'helloing' | null }[] = [{ id: 0, connectedAt: 1000, kind: 'helloing' }]
    for (let i = 1; i <= 40; i++) {
      const victim = chooseEviction(sockets)
      if (victim !== null) sockets = sockets.filter((s) => s.id !== victim)
      sockets.push({ id: i, connectedAt: 2000 + i, kind: null })
    }
    expect(sockets.some((s) => s.id === 0 && s.kind === 'helloing')).toBe(true)
    // the 10 s silence limit does not cut a hello that is being checked, but the check itself is bounded
    expect(helloExpired(T0, T0 + 10_000)).toBe(true)
    expect(helloExpired(T0, T0 + 10_000, T0 + 9_000)).toBe(false)
    expect(helloExpired(T0, T0 + 9_000 + HELLO_CHECK_MS, T0 + 9_000)).toBe(true)
    expect(helloDeadline(T0, T0 + 9_000)).toBe(T0 + 9_000 + HELLO_CHECK_MS)
  })

  it('limits each identified class to its own places', () => {
    expect(canAdmit('A', { pending: 0, spectator: 0, A: MAX_TEAM_A, captainB: 0 })).toBe(false)
    expect(canAdmit('captainB', { pending: 0, spectator: 0, A: 0, captainB: MAX_CAPTAIN_B })).toBe(false)
    expect(canAdmit('spectator', { pending: 0, spectator: MAX_OPEN, A: 0, captainB: 0 })).toBe(false)
    expect(MAX_OPEN + MAX_TEAM_A + MAX_CAPTAIN_B).toBe(40)
  })
})

describe('draft room · DR2 fresh JWT', () => {
  it('asks for a jwt in takeOver, and accepts one in transferAnswer', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'takeOver' }), set)).toEqual({ ok: false, code: 'bad_field' })
    expect(parseClientMessage(JSON.stringify({ type: 'takeOver', jwt: 'a.b.c' }), set)).toMatchObject({ ok: true })
    expect(parseClientMessage(JSON.stringify({ type: 'transferAnswer', accepter: true, jwt: 'a.b.c' }), set)).toMatchObject({ ok: true })
    expect(parseClientMessage(JSON.stringify({ type: 'transferAnswer', accepter: false }), set)).toMatchObject({ ok: true })
  })

  it('accepts only a valid token of the same person, who is a confirmed member', async () => {
    const s = fresh()
    expect(await verifyFreshMember(auth, 'test:member1', 'member1', s.id)).toBe(true)
    expect(await verifyFreshMember(auth, undefined, 'member1', s.id)).toBe(false) // no jwt sent
    expect(await verifyFreshMember(auth, 'test:expired1', 'expired1', s.id)).toBe(false) // expired / invalid token
    expect(await verifyFreshMember(auth, 'garbage', 'member1', s.id)).toBe(false)
    expect(await verifyFreshMember(auth, 'test:member2', 'member1', s.id)).toBe(false) // someone else's token
    expect(await verifyFreshMember(auth, 'test:outsider', 'outsider', s.id)).toBe(false) // not a member
  })

  it('the membership check runs with the person\'s own token, never with a bare uid', async () => {
    const seen: string[] = []
    const spy = { verifyJwt: async (j: string) => (j.startsWith('t:') ? j.slice(2) : null), isConfirmedMember: async (jwt: string) => { seen.push(jwt); return true }, loadSeries: async () => null, loadContext: async () => null, loadRoomLinks: async () => null }
    await verifyFreshMember(spy, 't:u1', 'u1', 's')
    await resolveHello({ jwt: 't:u1' }, fresh(), spy, T0)
    expect(seen).toEqual(['t:u1', 't:u1'])
    // the test authorizer itself refuses a uid that does not match its token
    const a = createTestAuthorizer({ members: ['u1', 'u2'] })
    expect(await a.isConfirmedMember('test:u1', 'u2', 's', 'A')).toBe(false)
  })
})

describe('draft room · DR3 test mode cannot run against production', () => {
  it('refuses AUTH_MODE=test with the production Supabase URL, or none', () => {
    expect(() => authorizerFor({ AUTH_MODE: 'test', SUPABASE_URL: PROD })).toThrow(/not a local address/)
    expect(() => authorizerFor({ AUTH_MODE: 'test' })).toThrow()
    expect(() => authorizerFor({ AUTH_MODE: 'test', SUPABASE_URL: 'https://localhost.evil.com' })).toThrow()
    expect(() => authorizerFor({ AUTH_MODE: 'test', SUPABASE_URL: 'not a url' })).toThrow()
  })

  it('allows it on a local address, and denies everything without it', async () => {
    for (const u of ['http://127.0.0.1:54321', 'http://localhost:54321', 'http://supabase.localhost']) {
      expect(isLocalSupabaseUrl(u), u).toBe(true)
      expect(await authorizerFor({ AUTH_MODE: 'test', SUPABASE_URL: u, TEST_MEMBERS: 'a' }).verifyJwt('test:a')).toBe('a')
    }
    const prod = authorizerFor({ SUPABASE_URL: PROD })
    expect(await prod.verifyJwt('test:a')).toBeNull()
    expect(await prod.isConfirmedMember('test:a', 'a', 's', 'A')).toBe(false)
    expect(authorizerFor({ AUTH_MODE: 'TEST', SUPABASE_URL: PROD })).toBeTruthy() // only the exact value switches test mode on
  })
})

describe('draft room · the hand-over call to the Edge Function', () => {
  const env = { SUPABASE_URL: `${PROD}/`, DRAFT_HOLDER_SECRET: 's'.repeat(32) }
  it('carries the dedicated secret and the new holder\'s own JWT, and nothing else', () => {
    const r = buildHolderRequest(env, 'series12345', 'uid-1', 'a.b.c')!
    expect(r.url).toBe(`${PROD}/functions/v1/draft-holder`)
    const h = r.init.headers as Record<string, string>
    expect(h.authorization).toBe('Bearer a.b.c')
    expect(h['x-draft-holder-secret']).toBe('s'.repeat(32))
    expect(JSON.parse(r.init.body as string)).toEqual({ seriesId: 'series12345', holderUid: 'uid-1' })
    expect(Object.keys(h).some((k) => /service|apikey/i.test(k))).toBe(false)
  })
  it('does not call without the secret or the JWT, nor in local test mode', () => {
    expect(buildHolderRequest({ ...env, DRAFT_HOLDER_SECRET: undefined }, 's', 'u', 'a.b.c')).toBeNull()
    expect(buildHolderRequest(env, 's', 'u', null)).toBeNull()
    expect(buildHolderRequest({ ...env, AUTH_MODE: 'test' }, 's', 'u', 'a.b.c')).toBeNull()
  })
})
