/**
 * 05/12 · The player's own season peak in the League client (DECISIONS 05/12): two fixed GETs, the logged-in summoner
 * then the ranked-stats of THAT puuid; no caller can name a puuid (not on the lcuGet whitelist); the raw puuid is
 * never returned.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

const RAW = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const h = vi.hoisted(() => ({ paths: [] as string[], answers: {} as Record<string, { status: number; body: unknown }> }))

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
      req.end = () => {
        h.paths.push(`${opts.method} ${opts.host} ${opts.path}`)
        const a = h.answers[opts.path] ?? { status: 404, body: null }
        const res = new EventEmitter() as any
        res.statusCode = a.status
        res.resume = () => {}
        cb(res)
        queueMicrotask(() => {
          if (a.status === 200) res.emit('data', Buffer.from(JSON.stringify(a.body)))
          res.emit('end')
        })
      }
      return req
    },
  },
}))

import { lcuGet, lcuMyRankedStats } from '../../electron/main/lcuClient'

const stats = { queueMap: { RANKED_SOLO_5x5: { highestTier: 'EMERALD', highestDivision: 'II', leaguePoints: 40 } } }

beforeEach(() => {
  h.paths = []
  h.answers = {
    '/lol-summoner/v1/current-summoner': { status: 200, body: { puuid: RAW, gameName: 'Faker', tagLine: 'KR1', summonerId: 1 } },
    [`/lol-ranked/v1/ranked-stats/${RAW}`]: { status: 200, body: stats },
  }
})

describe('lcuMyRankedStats', () => {
  it("reads the logged-in summoner, then that puuid's ranked-stats, on 127.0.0.1, and never returns the puuid", async () => {
    const r = await lcuMyRankedStats()
    expect(h.paths).toEqual(['GET 127.0.0.1 /lol-summoner/v1/current-summoner', `GET 127.0.0.1 /lol-ranked/v1/ranked-stats/${RAW}`])
    expect(r).toEqual({ gameName: 'Faker', tagLine: 'KR1', stats })
    expect(JSON.stringify(r)).not.toContain(RAW)
  })

  it('a summoner without a well-formed puuid or Riot ID: no second call', async () => {
    h.answers['/lol-summoner/v1/current-summoner'] = { status: 200, body: { puuid: '../../lol-chat/v1/me', gameName: 'x', tagLine: 'y' } }
    expect(await lcuMyRankedStats()).toBeNull()
    h.answers['/lol-summoner/v1/current-summoner'] = { status: 200, body: { puuid: RAW, gameName: '', tagLine: 'y' } }
    expect(await lcuMyRankedStats()).toBeNull()
    expect(h.paths.every((p) => p.endsWith('current-summoner'))).toBe(true)
  })

  it('client closed or refusing: null', async () => {
    h.answers = {}
    expect(await lcuMyRankedStats()).toBeNull()
  })

  it('no caller can read another puuid: ranked-stats and current-summoner are not on the lcuGet whitelist', async () => {
    expect(await lcuGet(`/lol-ranked/v1/ranked-stats/${RAW}`)).toBeNull()
    expect(await lcuGet('/lol-summoner/v1/current-summoner')).toBeNull()
    expect(h.paths).toEqual([])
  })
})
