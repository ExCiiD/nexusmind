/**
 * 05/12 · electron/main/seasonPeak.ts: the client's peak is kept only when the client's account is the app's player;
 * it is stored on this PC and sent to the groups with tier and division only (never a puuid); 10 minutes between reads.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  user: { id: 'u1', summonerName: 'Faker', tagLine: 'KR1' } as { id: string; summonerName: string; tagLine: string } | null,
  prefs: new Map<string, string>(),
  lcu: null as unknown,
  rpc: [] as Array<{ fn: string; args: unknown }>,
  rpcError: null as unknown,
  lcuCalls: 0,
}))

vi.mock('../../electron/main/database', () => ({
  getPrisma: () => ({
    user: { findFirst: async () => h.user },
    userPreference: {
      findUnique: async ({ where }: any) => (h.prefs.has(where.userId_key.key) ? { value: h.prefs.get(where.userId_key.key) } : null),
      upsert: async ({ where, update }: any) => { h.prefs.set(where.userId_key.key, update.value) },
    },
  }),
}))
vi.mock('../../electron/main/lcuClient', () => ({ lcuMyRankedStats: async () => { h.lcuCalls++; return h.lcu } }))
vi.mock('../../electron/main/cloud/supabase', () => ({
  getSessionUserId: async () => 'auth-user',
  getSupabase: () => ({ rpc: async (fn: string, args: unknown) => { h.rpc.push({ fn, args }); return { data: 1, error: h.rpcError } } }),
}))

import { mySeasonPeak, resetSeasonPeakForTests } from '../../electron/main/seasonPeak'

const NOW = Date.UTC(2026, 11, 5, 12)
const stats = { queueMap: { RANKED_SOLO_5x5: { highestTier: 'DIAMOND', highestDivision: 'III' }, RANKED_FLEX_SR: { highestTier: 'NONE', highestDivision: 'NA' } } }

beforeEach(() => {
  resetSeasonPeakForTests()
  h.user = { id: 'u1', summonerName: 'Faker', tagLine: 'KR1' }
  h.prefs = new Map()
  h.lcu = { gameName: 'faker', tagLine: 'kr1', stats }
  h.rpc = []
  h.rpcError = null
  h.lcuCalls = 0
})

describe('mySeasonPeak', () => {
  it("keeps the client's peak of the app's player, stores it and sends tier and division only", async () => {
    const p = await mySeasonPeak(NOW)
    expect(p).toEqual({ season: 2026, readAt: NOW, solo: { tier: 'DIAMOND', division: 'III' }, flex: null })
    expect(JSON.parse(h.prefs.get('seasonPeakLcu')!)).toEqual(p)
    await new Promise((r) => setTimeout(r, 0))
    expect(h.rpc).toEqual([{ fn: 'submit_season_peak', args: { p_season: 2026, p_riot_id: 'faker#kr1', p_peaks: { solo: { tier: 'DIAMOND', division: 'III' }, flex: null } } }])
  })

  it('another account logged in the client: nothing kept, nothing sent', async () => {
    h.lcu = { gameName: 'Someone', tagLine: 'EUW', stats }
    expect(await mySeasonPeak(NOW)).toBeNull()
    expect(h.prefs.size).toBe(0)
    expect(h.rpc).toEqual([])
  })

  it('reads the client at most once every 10 minutes, the stored peak in between', async () => {
    await mySeasonPeak(NOW)
    h.lcu = { gameName: 'Faker', tagLine: 'KR1', stats: { queueMap: { RANKED_SOLO_5x5: { highestTier: 'MASTER', highestDivision: 'NA' } } } }
    expect((await mySeasonPeak(NOW + 60_000))?.solo).toEqual({ tier: 'DIAMOND', division: 'III' })
    expect(h.lcuCalls).toBe(1)
    expect((await mySeasonPeak(NOW + 11 * 60_000))?.solo).toEqual({ tier: 'MASTER', division: null })
    expect(h.lcuCalls).toBe(2)
  })

  it('client closed: the stored peak stays; a refused publication never throws', async () => {
    h.rpcError = { code: 'PGRST202', message: 'Could not find the function' }
    await mySeasonPeak(NOW)
    h.lcu = null
    expect((await mySeasonPeak(NOW + 11 * 60_000))?.solo).toEqual({ tier: 'DIAMOND', division: 'III' })
  })
})
