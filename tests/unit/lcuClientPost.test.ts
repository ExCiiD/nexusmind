/**
 * 03/12 · the one write of the League client module (Cyber RP4, RP5): POST /lol-replays/v1/rofls/<gameId>/watch, built
 * in the module, fixed body, to 127.0.0.1, one at a time and 10 s apart; the new GETs stay on the whitelist.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

const h = vi.hoisted(() => ({ calls: [] as Array<{ opts: any; body: string | undefined }>, status: 204, hang: false }))

vi.mock('node:fs', async (orig) => ({
  ...(await orig<typeof import('node:fs')>()),
  existsSync: (p: string) => String(p).endsWith('lockfile'),
  lstatSync: () => ({ size: 60 }),
  readFileSync: (p: string) => (String(p).endsWith('lockfile') ? 'LeagueClient:1234:54321:s3cretPassw0rd:https' : '{}'),
}))
vi.mock('node:https', () => ({
  default: {
    request: (opts: any, cb: (res: any) => void) => {
      const req = new EventEmitter() as any
      req.destroy = () => {}
      req.end = (body?: string) => {
        h.calls.push({ opts, body })
        if (h.hang) return
        const res = new EventEmitter() as any
        res.statusCode = h.status
        res.resume = () => {}
        cb(res)
        queueMicrotask(() => res.emit('end'))
      }
      return req
    },
  },
}))

import { LCU_POST_SPACING_MS, lcuGet, lcuWatchReplay, resetLcuPostStateForTests } from '../../electron/main/lcuClient'

beforeEach(() => { h.calls = []; h.status = 204; h.hang = false; resetLcuPostStateForTests() })

describe('lcuWatchReplay', () => {
  it('posts the fixed path and body to 127.0.0.1', async () => {
    expect(await lcuWatchReplay(8062676277, 1_000_000)).toBe('ok')
    expect(h.calls).toHaveLength(1)
    const { opts, body } = h.calls[0]
    expect(opts).toMatchObject({ host: '127.0.0.1', port: 54321, method: 'POST', path: '/lol-replays/v1/rofls/8062676277/watch' })
    expect(JSON.parse(body!)).toEqual({ componentType: 'replay-button_match-history' })
  })

  it('refuses an id that is not a 5-15 digit safe integer, without any request', async () => {
    for (const bad of [1234, -5, 1.5, Number.MAX_SAFE_INTEGER + 2, NaN]) expect(await lcuWatchReplay(bad, 1_000_000), String(bad)).toBe('refused')
    expect(h.calls).toHaveLength(0)
  })

  it('10 s between two POSTs, one at a time', async () => {
    expect(await lcuWatchReplay(8062676277, 1_000_000)).toBe('ok')
    expect(await lcuWatchReplay(8062676277, 1_000_000 + LCU_POST_SPACING_MS - 1)).toBe('too-soon')
    expect(await lcuWatchReplay(8062676277, 1_000_000 + LCU_POST_SPACING_MS)).toBe('ok')
    h.hang = true
    const first = lcuWatchReplay(8062676277, 3_000_000)
    expect(await lcuWatchReplay(8062676277, 4_000_000)).toBe('busy')
    void first
  })

  it('a refusal of the client is a code, never the response or the password', async () => {
    h.status = 404
    const r = await lcuWatchReplay(8062676277, 1_000_000)
    expect(r).toBe('refused')
    expect(JSON.stringify(r)).not.toContain('s3cret')
  })
})

describe('lcuGet whitelist', () => {
  it('allows the replay configuration and one replay state, nothing else of lol-replays', async () => {
    h.status = 200
    await lcuGet('/lol-replays/v1/configuration')
    await lcuGet('/lol-replays/v1/metadata/8062676277')
    await lcuGet('/lol-replays/v1/rofls/8062676277/watch')
    await lcuGet('/lol-replays/v1/metadata/abc')
    expect(h.calls.map((c) => c.opts.path)).toEqual(['/lol-replays/v1/configuration', '/lol-replays/v1/metadata/8062676277'])
    expect(h.calls.every((c) => c.opts.method === 'GET')).toBe(true)
  })
})
