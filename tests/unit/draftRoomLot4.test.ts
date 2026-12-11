import { describe, expect, it } from 'vitest'
import { authorizerFor } from '../../cloudflare/draft-room/src/auth'
import type { LoadedSeries } from '../../cloudflare/draft-room/src/auth'
import { createRealAuthorizer, rowToSeries } from '../../cloudflare/draft-room/src/realAuthorizer'
import { parseContext } from '../../cloudflare/draft-room/src/context'
import { createState } from '../../cloudflare/draft-room/src/machine'
import { snapshotFor } from '../../cloudflare/draft-room/src/snapshot'
import { parseSeriesOptions } from '../../cloudflare/draft-room/src/protocol'
import { CHAMPS, T0, capB, fresh, holder, member, opts, spec } from '../../cloudflare/draft-room/test/kit'

const URL_ = 'https://project.supabase.co'
const verify = async (jwt: string) => (jwt.startsWith('jwt:') ? jwt.slice(4) : null)
const ROW = {
  id: 'abcdEFGH12345678', status: 'open', holder_a_user_id: 'u1', format: 'bo3', games: null, fearless: 'complet', timer_sec: 30,
  penalties_proposed: false, side_a_game1: 'blue', team_a_name: 'Ascend', team_b_name: 'Rivals',
}

interface Call { url: string; init: RequestInit }
function fakeFetch(answer: (c: Call) => Response | Promise<Response>): { f: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  const f = (async (url: string, init: RequestInit) => {
    const c = { url: String(url), init }
    calls.push(c)
    return answer(c)
  }) as unknown as typeof fetch
  return { f, calls }
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })

describe('draft room · lot 4: the real Authorizer', () => {
  it('asks draft_member_check with the person\'s own JWT and the public key, never a service key', async () => {
    const { f, calls } = fakeFetch(() => json(true))
    const a = createRealAuthorizer({ SUPABASE_URL: URL_ + '/', SUPABASE_ANON_KEY: 'anon-key' }, verify, f)
    expect(await a.isConfirmedMember('jwt:u1', 'u1', 'abcdEFGH12345678', 'A')).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${URL_}/rest/v1/rpc/draft_member_check`)
    const h = calls[0].init.headers as Record<string, string>
    expect(h.authorization).toBe('Bearer jwt:u1')
    expect(h.apikey).toBe('anon-key')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_series: 'abcdEFGH12345678', p_team: 'A' })
  })

  it('refuses a non-member (false), a token of someone else, an error, a timeout and a bad series id', async () => {
    const no = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, fakeFetch(() => json(false)).f)
    expect(await no.isConfirmedMember('jwt:u1', 'u1', 'abcdEFGH12345678', 'A')).toBe(false)
    const yes = fakeFetch(() => json(true))
    const a = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, yes.f)
    expect(await a.isConfirmedMember('jwt:u1', 'u2', 'abcdEFGH12345678', 'A')).toBe(false) // jwt of u1, claimed u2
    expect(await a.isConfirmedMember('garbage', 'u1', 'abcdEFGH12345678', 'A')).toBe(false)
    expect(await a.isConfirmedMember('jwt:u1', 'u1', 'x/../y', 'A')).toBe(false)
    expect(yes.calls).toHaveLength(0) // none of these reached Supabase
    const down = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, fakeFetch(() => json({ message: 'boom' }, 500)).f)
    expect(await down.isConfirmedMember('jwt:u1', 'u1', 'abcdEFGH12345678', 'A')).toBe(false)
    const thrown = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, fakeFetch(() => { throw new Error('network') }).f)
    expect(await thrown.isConfirmedMember('jwt:u1', 'u1', 'abcdEFGH12345678', 'A')).toBe(false) // fails closed
  })

  it('reads the series under the caller\'s JWT and turns the row into options', async () => {
    const { f, calls } = fakeFetch(() => json([ROW]))
    const a = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, f)
    const s = await a.loadSeries('jwt:u1', 'abcdEFGH12345678')
    expect(s).toMatchObject({ id: 'abcdEFGH12345678', status: 'open', holderUid: 'u1', options: { format: 'bo3', fearless: 'complet', timerSec: 30, sideAGame1: 'blue', teamBName: 'Rivals' } })
    expect(calls[0].url).toContain('/rest/v1/draft_series?id=eq.abcdEFGH12345678')
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer jwt:u1')
    // the options of the row are accepted by the room's own validator
    const parsed = parseSeriesOptions({ ...s!.options, holderUid: s!.holderUid, champions: CHAMPS, ddragonVersion: '16.1.1' })
    expect(parsed.ok).toBe(true)
  })

  it('an empty answer (row security hides it), an error or a malformed row give null', async () => {
    const mk = (r: () => Response) => createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, fakeFetch(r).f)
    expect(await mk(() => json([])).loadSeries('jwt:u1', 'abcdEFGH12345678')).toBeNull() // unconfirmed or outsider
    expect(await mk(() => json({ message: 'no' }, 401)).loadSeries('jwt:u1', 'abcdEFGH12345678')).toBeNull()
    expect(await mk(() => json([{ ...ROW, status: 'weird' }])).loadSeries('jwt:u1', 'abcdEFGH12345678')).toBeNull()
    expect(await mk(() => json([ROW])).loadSeries('jwt:u1', 'nope')).toBeNull()
    expect(rowToSeries({ ...ROW, holder_a_user_id: null })).toBeNull()
    expect(rowToSeries({ ...ROW, format: 'libre', games: 4 })?.options.games).toBe(4)
  })

  it('is picked when the worker has both URL and public key; otherwise everything is refused', async () => {
    const { f } = fakeFetch(() => json(true))
    void f
    const none = authorizerFor({ SUPABASE_URL: URL_ }, () => null)
    expect(await none.verifyJwt('anything')).toBeNull()
    expect(await none.loadSeries('x', 'abcdEFGH12345678')).toBeNull()
    expect(await none.isConfirmedMember('x', 'u', 'abcdEFGH12345678', 'A')).toBe(false)
    const real = authorizerFor({ SUPABASE_URL: URL_ }, () => createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, fakeFetch(() => json([ROW])).f))
    expect(await real.loadSeries('jwt:u1', 'abcdEFGH12345678')).not.toBeNull()
  })

  it('the test Authorizer\'s loadSeries answers members only, and known series by id', async () => {
    const known: LoadedSeries = { id: 'abcdEFGH12345678', status: 'open', holderUid: 'member1', options: { format: 'bo1', fearless: 'aucun', timerSec: null, penaltiesProposed: false, sideAGame1: 'red', teamAName: 'A', teamBName: 'B' } }
    const a = authorizerFor({ AUTH_MODE: 'test', SUPABASE_URL: 'http://127.0.0.1:54321', TEST_MEMBERS: 'member1' })
    expect((await a.loadSeries('test:member1', 'zzzzzzzz1234'))?.holderUid).toBe('member1')
    expect(await a.loadSeries('test:outsider', 'zzzzzzzz1234')).toBeNull()
    expect(known.holderUid).toBe('member1')
  })
})

describe('draft room · lot 4: the list of people the draft can be handed to', () => {
  it('goes to the holder only, holder excluded', () => {
    const s = fresh({}, T0)
    const connected = ['holder1', 'member1', 'member2']
    expect(snapshotFor(s, holder, T0, connected).connectedMembers).toEqual(['member1', 'member2'])
    expect(snapshotFor(s, member, T0, connected).connectedMembers).toBeUndefined()
    expect(snapshotFor(s, { kind: 'captainB' }, T0, connected).connectedMembers).toBeUndefined()
    expect(snapshotFor(s, { kind: 'spectator' }, T0, connected).connectedMembers).toBeUndefined()
    expect(JSON.stringify(snapshotFor(s, { kind: 'spectator' }, T0, connected))).not.toContain('member2')
  })
})

describe('draft room · lot 4: the event and the players in the snapshot', () => {
  const CTX = {
    event: { kind: 'scrim', title: 'Scrim vs Rivals', startsAt: '2026-12-12T18:00:00+00:00' },
    teamA: [{ name: 'Top', lane: 'TOP', status: 'starter' }, { name: 'Bench', lane: 'MID', status: 'substitute' }],
  }

  it('keeps only names, lanes and statuses, and drops anything else the RPC might send', () => {
    const c = parseContext({ ...CTX, teamB: [{ name: 'Enemy', lane: 'TOP', status: 'starter' }], teamA: [...CTX.teamA, { name: 'X', lane: 'TOP', status: 'starter', ign: 'Secret', puuid: 'p' }, { name: 'Bad', lane: 'MIDDLE', status: 'starter' }] })!
    expect(c.teamA.map((p) => p.name)).toEqual(['Top', 'Bench', 'X'])
    expect(JSON.stringify(c)).not.toMatch(/Secret|puuid|Enemy|teamB/)
    expect(parseContext(null)).toBeNull()
    expect(parseContext([])).toBeNull()
    expect(parseContext({ event: { kind: 'scrim', title: '', startsAt: 'nope' }, teamA: 'x' })).toEqual({ event: null, teamA: [] })
    expect(parseContext({ event: null, teamA: Array.from({ length: 30 }, () => ({ name: 'a', lane: 'TOP', status: 'starter' })) })!.teamA).toHaveLength(12)
  })

  it('shows the kind, the date and team A\'s players to everyone, and the event title to team A only', () => {
    const s = createState('series12345', opts(), { adverse: 'a', spectator: 's' }, T0, parseContext(CTX))
    for (const actor of [holder, member, capB, spec]) {
      const c = snapshotFor(s, actor, T0).context
      expect(c.event).toMatchObject({ kind: 'scrim', startsAt: '2026-12-12T18:00:00+00:00' })
      expect(c.teamA.map((p) => p.name)).toEqual(['Top', 'Bench'])
    }
    expect(snapshotFor(s, holder, T0).context.event?.title).toBe('Scrim vs Rivals')
    expect(snapshotFor(s, member, T0).context.event?.title).toBe('Scrim vs Rivals')
    expect(snapshotFor(s, capB, T0).context.event).not.toHaveProperty('title')
    expect(JSON.stringify(snapshotFor(s, spec, T0))).not.toContain('Scrim vs Rivals')
  })

  it('a room without context still works: no event, no players', () => {
    const c = snapshotFor(fresh(), spec, T0).context
    expect(c).toEqual({ event: null, teamA: [] })
  })

  it('reads the context with the holder\'s own JWT through draft_series_context, and falls back to nothing', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const ok = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, (async (url: string, init: RequestInit) => { calls.push({ url, init }); return json(CTX) }) as unknown as typeof fetch)
    expect((await ok.loadContext('jwt:u1', 'abcdEFGH12345678'))?.teamA).toHaveLength(2)
    expect(calls[0].url).toBe(URL_ + '/rest/v1/rpc/draft_series_context')
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer jwt:u1')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_series: 'abcdEFGH12345678' })
    const down = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, (async () => json({ message: 'no' }, 403)) as unknown as typeof fetch)
    expect(await down.loadContext('jwt:u1', 'abcdEFGH12345678')).toBeNull()
    const thrown = createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'k' }, verify, (async () => { throw new Error('x') }) as unknown as typeof fetch)
    expect(await thrown.loadContext('jwt:u1', 'abcdEFGH12345678')).toBeNull()
  })
})
