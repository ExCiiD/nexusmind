import { describe, expect, it } from 'vitest'
import { createTestAuthorizer, authorizerFor } from '../../cloudflare/draft-room/src/auth'
import { createRealAuthorizer, parsePresetLinks } from '../../cloudflare/draft-room/src/realAuthorizer'
import { roomTokens } from '../../cloudflare/draft-room/src/links'
import { createState, ERASE_AFTER_MS } from '../../cloudflare/draft-room/src/machine'
import { sha256Hex } from '../../cloudflare/draft-room/src/util'
import { T0, opts } from '../../cloudflare/draft-room/test/kit'

// Drafter, link made with the event (SPEC_DRAFTER_11-12.md 5.10): the worker creates the room with the tokens of the
// link shared in advance, and the room's 7 days only start at its real opening.

const URL_ = 'https://project.supabase.co'
const verify = async (jwt: string) => (jwt.startsWith('jwt:') ? jwt.slice(4) : null)
const ADV = 'a'.repeat(31) + 'A'
const SPEC = 'b'.repeat(31) + 'B'

function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return answer()
  }) as unknown as typeof fetch
  return { f, calls }
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const real = (answer: () => Response | Promise<Response>) => {
  const ff = fakeFetch(answer)
  return { a: createRealAuthorizer({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'anon-key' }, verify, ff.f), calls: ff.calls }
}

describe('draft room · link made with the event: reading its tokens', () => {
  it('asks draft_series_room_links with the caller\'s own JWT and the public key', async () => {
    const { a, calls } = real(() => json({ adverse: ADV, spectator: SPEC }))
    expect(await a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toEqual({ adverse: ADV, spectator: SPEC })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${URL_}/rest/v1/rpc/draft_series_room_links`)
    const h = calls[0].init.headers as Record<string, string>
    expect(h.authorization).toBe('Bearer jwt:u1')
    expect(h.apikey).toBe('anon-key')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_series: 'abcdEFGH12345678' })
  })

  it('a series launched by hand (null): fresh tokens', async () => {
    expect(await real(() => json(null)).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBeNull()
  })

  it('a database without the RPC (404) refuses: no room with tokens drawn at random (Cyber)', async () => {
    expect(await real(() => json({ code: 'PGRST202' }, 404)).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('forbidden')
  })

  it('not the holder, or a bad id: forbidden, and a bad id never reaches Supabase', async () => {
    expect(await real(() => json({ message: 'FORBIDDEN' }, 403)).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('forbidden')
    expect(await real(() => json({ message: 'no' }, 401)).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('forbidden')
    const { a, calls } = real(() => json(null))
    expect(await a.loadRoomLinks('jwt:u1', 'x/../y')).toBe('forbidden')
    expect(calls).toHaveLength(0)
  })

  it('Supabase down, or an answer of the wrong shape: unavailable (no room with tokens that would break the shared link)', async () => {
    expect(await real(() => json({ message: 'boom' }, 500)).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('unavailable')
    expect(await real(() => { throw new Error('network') }).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('unavailable')
    expect(await real(() => new Response('not json', { status: 200 })).a.loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('unavailable')
  })

  it('parsePresetLinks accepts two distinct 32-character URL-safe tokens only', () => {
    expect(parsePresetLinks(null)).toBeNull()
    expect(parsePresetLinks({ adverse: ADV, spectator: SPEC })).toEqual({ adverse: ADV, spectator: SPEC })
    for (const bad of [undefined, 'x', [], {}, { adverse: ADV }, { adverse: ADV, spectator: ADV }, { adverse: 'short', spectator: SPEC },
      { adverse: ADV, spectator: SPEC.slice(0, 31) + '/' }, { adverse: 1, spectator: SPEC }]) {
      expect(parsePresetLinks(bad)).toBe('unavailable')
    }
  })

  it('the test Authorizer answers the configured tokens, and null otherwise', async () => {
    const t = createTestAuthorizer({ members: ['u1'], roomLinks: { abcdEFGH12345678: { adverse: ADV, spectator: SPEC } } })
    expect(await t.loadRoomLinks('test:u1', 'abcdEFGH12345678')).toEqual({ adverse: ADV, spectator: SPEC })
    expect(await t.loadRoomLinks('test:u1', 'zzzzzzzz12345678')).toBeNull()
  })

  it('an unconfigured worker refuses', async () => {
    expect(await authorizerFor({}).loadRoomLinks('jwt:u1', 'abcdEFGH12345678')).toBe('forbidden')
  })
})

describe('draft room · link made with the event: the room', () => {
  it('takes the tokens of the shared link, else draws two', () => {
    let n = 0
    const draw = () => `fresh${++n}`
    expect(roomTokens({ adverse: ADV, spectator: SPEC }, draw)).toEqual({ adverse: ADV, spectator: SPEC })
    expect(n).toBe(0)
    expect(roomTokens(null, draw)).toEqual({ adverse: 'fresh1', spectator: 'fresh2' })
  })

  it('the shared link opens the room: its hash is the one the room checks at hello', async () => {
    const s = createState('abcdEFGH12345678', opts(), { adverse: await sha256Hex(ADV), spectator: await sha256Hex(SPEC) }, T0)
    expect(s.links.adverse.hash).toBe(await sha256Hex(ADV))
    expect(s.links.spectator.hash).toBe(await sha256Hex(SPEC))
  })

  it('the 7 days of retention count from the room\'s creation, which is its real opening, not the event\'s creation', () => {
    const openedAt = T0 + 10 * 24 * 3600_000 // the event was made 10 days before the room opened
    const s = createState('abcdEFGH12345678', opts(), { adverse: 'h1', spectator: 'h2' }, openedAt)
    expect(s.eraseAt).toBe(openedAt + ERASE_AFTER_MS)
    expect(s.createdAt).toBe(openedAt)
  })
})
