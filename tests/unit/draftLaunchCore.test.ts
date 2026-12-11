// Drafter lot 4 (front): the launch panel's defaults and checks, the room opening call, the short links.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultLaunchOptions, draftWorkerUrl, draftShortLink, launchDraft, launchErrorCode, launchOptionsProblem, openRoom } from '../../src/lib/draftLaunchCore'
import type { DraftLaunchInput } from '../../src/lib/draftLaunchCore'

afterEach(() => vi.unstubAllGlobals())

describe('launch options', () => {
  it('start from the event: its Bo, full fearless, 30 s, penalties proposed, the opponent cleaned and cut', () => {
    expect(defaultLaunchOptions('bo5', 'Karmine Academy')).toEqual({ format: 'bo5', fearless: 'complet', timerSec: 30, penaltiesProposed: true, sideAGame1: 'blue', teamBName: 'Karmine Academy' })
    expect(defaultLaunchOptions(null, null).format).toBe('bo1')
    // no opponent known (a scrim with only a link): the launch is never blocked, the name falls back
    expect(defaultLaunchOptions('bo3', null).teamBName).toBe('Adversaire')
    expect(defaultLaunchOptions('bo3', '   ').teamBName).toBe('Adversaire')
    expect(defaultLaunchOptions('bo3', '<>&"').teamBName).toBe('Adversaire')
    expect(defaultLaunchOptions('bo3', '<b>X&"Y</b>').teamBName).toBe('bXY/b')
    expect(defaultLaunchOptions('bo3', 'x'.repeat(60)).teamBName).toHaveLength(40)
  })

  it('are checked like the RPC does', () => {
    const o = defaultLaunchOptions('bo3', 'KCA')
    expect(launchOptionsProblem(o)).toBeNull()
    expect(launchOptionsProblem({ ...o, teamBName: '' })).toBeNull() // blank: falls back at launch
    expect(launchOptionsProblem({ ...o, teamBName: '   ' })).toBeNull()
    expect(launchOptionsProblem({ ...o, teamBName: 'a<b' })).toBe('teamBName')
    expect(launchOptionsProblem({ ...o, timerSec: 19 })).toBe('timerSec')
    expect(launchOptionsProblem({ ...o, timerSec: 61 })).toBe('timerSec')
    expect(launchOptionsProblem({ ...o, timerSec: null })).toBeNull()
    expect(launchOptionsProblem({ ...o, format: 'libre' })).toBe('games')
    expect(launchOptionsProblem({ ...o, format: 'libre', games: 8 })).toBe('games')
    expect(launchOptionsProblem({ ...o, format: 'libre', games: 4 })).toBeNull()
  })

  it('give a short link that keeps the token in the fragment', () => {
    expect(draftShortLink('abc12345', 'tok')).toBe('https://asc3nd.app/d/abc12345#tok')
  })

  it('map errors to a code the screens translate', () => {
    expect(launchErrorCode(new Error('FORBIDDEN'))).toBe('FORBIDDEN')
    expect(launchErrorCode({ message: 'DAILY_LIMIT: 20' })).toBe('DAILY_LIMIT')
    expect(launchErrorCode(new Error('ROOM_FAILED'))).toBe('ROOM_FAILED')
    expect(launchErrorCode(new Error('boom'))).toBe('UNREACHABLE')
  })
})

describe('opening the room', () => {
  const champions = Array.from({ length: 160 }, (_, i) => `C${i}`)
  it('posts the series id, the champions and the version with the caller JWT, and returns the two tokens', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: 's', adverseToken: 'a', spectatorToken: 'b' }), { status: 201 }))
    vi.stubGlobal('fetch', f)
    const r = await openRoom('https://draft.asc3nd.app/', 'jwt1', 'series123', champions, '16.24.1')
    expect(r).toEqual({ adverseToken: 'a', spectatorToken: 'b' })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://draft.asc3nd.app/v1/series')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer jwt1')
    expect(JSON.parse(init.body as string)).toEqual({ seriesId: 'series123', champions, ddragonVersion: '16.24.1' })
  })

  it('tells a full day, a refusal and an unreachable server apart', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })))
    await expect(openRoom('https://x', 'j', 'series123', champions, '1.1')).rejects.toThrow('DAILY_LIMIT')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 403 })))
    await expect(openRoom('https://x', 'j', 'series123', champions, '1.1')).rejects.toThrow('ROOM_FAILED')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network') }))
    await expect(openRoom('https://x', 'j', 'series123', champions, '1.1')).rejects.toThrow('UNREACHABLE')
  })
})

describe('launchDraft', () => {
  const input: DraftLaunchInput = { eventId: 'e', options: defaultLaunchOptions('bo3', 'KCA'), champions: Array.from({ length: 160 }, (_, i) => `C${i}`), ddragonVersion: '16.24.1' }
  const sbOf = (rpc: { data?: unknown; error?: { message: string } | null }, token: string | null = 'jwt') => ({
    auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) },
    rpc: vi.fn(async () => ({ data: rpc.data ?? null, error: rpc.error ?? null })),
  })

  it('calls the RPC then opens the room, and returns the links of both', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ adverseToken: 'a', spectatorToken: 'b' }), { status: 201 })))
    const sb = sbOf({ data: { id: 'sid1234567', teamAName: 'Ascend', teamBName: 'KCA' } })
    const r = await launchDraft(sb as never, 'https://w', input)
    expect(sb.rpc).toHaveBeenCalledWith('create_draft_series', { p_event: 'e', p_options: input.options })
    expect(r).toEqual({ id: 'sid1234567', teamAName: 'Ascend', teamBName: 'KCA', adverseToken: 'a', spectatorToken: 'b' })
  })

  it('launches with no opponent name at all: the blank name becomes the fallback, nothing blocks', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ adverseToken: 'a', spectatorToken: 'b' }), { status: 201 })))
    const sb = sbOf({ data: { id: 'sid1234567', teamAName: 'Ascend', teamBName: 'Adversaire' } })
    const blank = { ...input, options: { ...input.options, teamBName: '  ' } }
    expect(launchOptionsProblem(blank.options)).toBeNull()
    const r = await launchDraft(sb as never, 'https://w', blank)
    expect(sb.rpc).toHaveBeenCalledWith('create_draft_series', { p_event: 'e', p_options: { ...input.options, teamBName: 'Adversaire' } })
    expect(r.teamBName).toBe('Adversaire')
  })

  it('stops before the room when the RPC refuses, or when there is no session', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await expect(launchDraft(sbOf({ error: { message: 'FORBIDDEN' } }) as never, 'https://w', input)).rejects.toThrow('FORBIDDEN')
    await expect(launchDraft(sbOf({}, null) as never, 'https://w', input)).rejects.toThrow('NO_SESSION')
    expect(f).not.toHaveBeenCalled()
  })
})

describe('worker address', () => {
  it('is fixed in a packaged app and accepts only a local override outside it', () => {
    expect(draftWorkerUrl(true, 'http://127.0.0.1:8787')).toBe('https://draft.asc3nd.app')
    expect(draftWorkerUrl(false, 'http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787')
    expect(draftWorkerUrl(false, 'http://localhost:8787')).toBe('http://localhost:8787')
    expect(draftWorkerUrl(false, 'https://evil.example')).toBe('https://draft.asc3nd.app')
    expect(draftWorkerUrl(false, undefined)).toBe('https://draft.asc3nd.app')
  })
})
