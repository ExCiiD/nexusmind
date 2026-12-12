import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  clampSoloqOffset, loadSoloqGames, resetSoloqCacheForTests, seasonStartMs, soloqRows, soloqSummary, soloqTargetOf, soloqTargetOfRoster,
  type SoloqTarget,
} from '../../src/lib/trialSoloqCore'

const ME = 'm'.repeat(30)
const NOW = Date.UTC(2026, 10, 29, 12)
const SEASON = seasonStartMs(NOW)

function match(id: string, over: Record<string, unknown> = {}, me: Record<string, unknown> = {}) {
  return {
    metadata: { matchId: id },
    info: {
      queueId: 420, gameStartTimestamp: Date.UTC(2026, 10, 28, 20), gameDuration: 1800,
      participants: [
        { puuid: 'x'.repeat(30), championName: 'Ahri', kills: 9, deaths: 9, assists: 9, win: false },
        { puuid: ME, championName: 'MonkeyKing', teamPosition: 'JUNGLE', kills: 5, deaths: 2, assists: 7, totalMinionsKilled: 40, neutralMinionsKilled: 140, win: true, ...me },
      ],
      ...over,
    },
  }
}

describe('soloqRows', () => {
  it('reads champion, role, K/D/A, CS/min, result, duration and date', () => {
    expect(soloqRows([match('EUW1_1')], ME, SEASON)).toEqual([{
      matchId: 'EUW1_1', champion: 'MonkeyKing', role: 'JUNGLE', kills: 5, deaths: 2, assists: 7, kda: 6, csPerMin: 6,
      win: true, remake: false, durationSec: 1800, playedAt: '2026-11-28T20:00:00.000Z',
    }])
  })

  it('maps Riot positions, keeps current season ranked solo only, one row per match, newest first', () => {
    const rows = soloqRows([
      match('EUW1_1', { gameStartTimestamp: Date.UTC(2026, 10, 1) }, { teamPosition: 'UTILITY' }),
      match('EUW1_2', { gameStartTimestamp: Date.UTC(2026, 10, 2) }, { teamPosition: 'BOTTOM' }),
      match('EUW1_2'),
      match('EUW1_3', { queueId: 440 }),
      match('EUW1_4', { gameStartTimestamp: Date.UTC(2025, 11, 31) }),
      match('EUW1_5', {}, { puuid: 'other'.repeat(6) }),
      null,
    ], ME, SEASON)
    expect(rows.map((r) => [r.matchId, r.role])).toEqual([['EUW1_2', 'ADC'], ['EUW1_1', 'SUPPORT']])
  })

  it('flags remakes and leaves them out of the summary', () => {
    const rows = soloqRows([match('EUW1_1'), match('EUW1_2', { gameDuration: 200 }, { win: false, deaths: 0 })], ME, SEASON)
    expect(rows.find((r) => r.matchId === 'EUW1_2')?.remake).toBe(true)
    expect(soloqSummary(rows)).toEqual({ games: 1, wins: 1, winRate: 1, kda: 6, csPerMin: 6 })
    expect(soloqSummary([])).toEqual({ games: 0, wins: 0, winRate: null, kda: null, csPerMin: null })
  })
})

describe('clampSoloqOffset', () => {
  it('starts at 0, snaps to a page of 12, caps at 1000', () => {
    expect(clampSoloqOffset(undefined)).toBe(0)
    expect(clampSoloqOffset(-5)).toBe(0)
    expect(clampSoloqOffset(13)).toBe(12)
    expect(clampSoloqOffset(24)).toBe(24)
    expect(clampSoloqOffset(5000)).toBe(1000)
    expect(clampSoloqOffset(Number.NaN)).toBe(0)
  })
})

describe('loadSoloqGames (pages of 12)', () => {
  beforeEach(() => resetSoloqCacheForTests())
  const target: SoloqTarget = { puuid: ME, platform: 'EUW1', source: 'guest', riotId: 'Tryout#EUW' }
  const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => `EUW1_${1000 - from - i}`)
  const allBodies = () => vi.fn(async (wanted: string[]) => new Map(wanted.map((id) => [id, match(id)] as [string, unknown])))

  it('loads 12 games, one id request for 8 pages, bodies of the page only', async () => {
    const listIds = vi.fn(async (_p: string, _pl: string | null, start: number) => ids(start, 100))
    const bodies = allBodies()
    const out = await loadSoloqGames({ listIds, bodies, now: () => NOW }, target)
    expect(listIds).toHaveBeenCalledWith(ME, 'EUW1', 0, 100, Math.floor(SEASON / 1000))
    expect(bodies).toHaveBeenCalledWith(ids(0, 12), 'EUW1')
    expect(out).toMatchObject({ offset: 0, nextOffset: 12, hasMore: true, listed: 12, unreadable: 0 })
    expect(out.games).toHaveLength(12)
    await loadSoloqGames({ listIds, bodies, now: () => NOW }, target, { offset: 12 })
    expect(listIds).toHaveBeenCalledTimes(1)
    expect(bodies).toHaveBeenLastCalledWith(ids(12, 12), 'EUW1')
  })

  it('a page across the 100-id boundary asks the next id chunk, hasMore false at the end of the season', async () => {
    const listIds = vi.fn(async (_p: string, _pl: string | null, start: number) => (start === 0 ? ids(0, 100) : ids(100, 5)))
    const out = await loadSoloqGames({ listIds, bodies: allBodies(), now: () => NOW }, target, { offset: 96 })
    expect(listIds.mock.calls.map((c) => c[2])).toEqual([0, 100])
    expect(out).toMatchObject({ listed: 9, hasMore: false, nextOffset: null })
  })

  it('hasMore stays true when the page ends exactly on a full id chunk', async () => {
    const listIds = vi.fn(async () => ids(0, 100))
    const out = await loadSoloqGames({ listIds, bodies: allBodies(), now: () => NOW }, target, { offset: 84 })
    expect(listIds).toHaveBeenCalledTimes(1)
    expect(out).toMatchObject({ listed: 12, hasMore: true, nextOffset: 96 })
  })

  it('a short season: fewer than 12 games, no more', async () => {
    const out = await loadSoloqGames({ listIds: vi.fn(async () => ids(0, 7)), bodies: allBodies(), now: () => NOW }, target)
    expect(out).toMatchObject({ listed: 7, hasMore: false, nextOffset: null })
  })

  it('reopening the file costs no Riot call for 30 min, refresh asks again', async () => {
    let t = NOW
    const listIds = vi.fn(async () => ids(0, 100))
    const bodies = allBodies()
    const deps = { listIds, bodies, now: () => t }
    await Promise.all([loadSoloqGames(deps, target), loadSoloqGames(deps, target)])
    await loadSoloqGames(deps, target, { offset: 12 })
    t += 29 * 60_000
    const again = await loadSoloqGames(deps, target)
    await loadSoloqGames(deps, target, { offset: 12 })
    expect(again.games).toHaveLength(12)
    expect(listIds).toHaveBeenCalledTimes(1)
    expect(bodies).toHaveBeenCalledTimes(2)
    await loadSoloqGames(deps, target, { refresh: true })
    expect(listIds).toHaveBeenCalledTimes(2)
    t += 31 * 60_000
    await loadSoloqGames(deps, target)
    expect(listIds).toHaveBeenCalledTimes(3)
  })

  it('a page with an unreadable game is not kept, so it is retried', async () => {
    const listIds = vi.fn(async () => ids(0, 100))
    const bodies = vi.fn().mockResolvedValueOnce(new Map()).mockImplementation(async (w: string[]) => new Map(w.map((id) => [id, match(id)])))
    const deps = { listIds, bodies, now: () => NOW }
    expect((await loadSoloqGames(deps, target)).unreadable).toBe(12)
    expect((await loadSoloqGames(deps, target)).unreadable).toBe(0)
    expect(bodies).toHaveBeenCalledTimes(2)
  })

  it('forgets a failed id request so the next call retries', async () => {
    const listIds = vi.fn().mockRejectedValueOnce(new Error('rate-limited')).mockResolvedValue([])
    const deps = { listIds, bodies: allBodies(), now: () => NOW }
    await expect(loadSoloqGames(deps, target)).rejects.toThrow('rate-limited')
    await expect(loadSoloqGames(deps, target)).resolves.toMatchObject({ listed: 0, hasMore: false })
  })
})

describe('soloqTargetOf', () => {
  function sbWith(tables: Record<string, unknown>) {
    return {
      from: vi.fn((t: string) => {
        const c: Record<string, unknown> = {}
        for (const m of ['select', 'eq']) c[m] = vi.fn().mockReturnValue(c)
        c.maybeSingle = vi.fn(() => Promise.resolve({ data: tables[t] ?? null, error: null }))
        return c
      }),
    } as never
  }

  it('is NOT_FOUND when RLS hides the trial file (not staff or analyst)', async () => {
    await expect(soloqTargetOf(sbWith({}), 'c1')).rejects.toThrow('NOT_FOUND')
  })

  it('uses the guest server-resolved puuid first', async () => {
    const sb = sbWith({
      trial_candidates: { group_id: 'g1', user_id: 'u1', guest_id: 'gu1' },
      group_guest_players: { game_name: 'Tryout', tag_line: 'EUW', platform: 'KR', puuid: ME, puuid_status: 'verified' },
    })
    expect(await soloqTargetOf(sb, 'c1')).toEqual({ puuid: ME, platform: 'KR', source: 'guest', riotId: 'Tryout#EUW' })
  })

  it('falls back to the member verified puuid, and refuses without a verified account', async () => {
    const member = sbWith({
      trial_candidates: { group_id: 'g1', user_id: 'u1', guest_id: 'gu1' },
      group_guest_players: { game_name: 'T', tag_line: 'EUW', platform: 'EUW1', puuid: null, puuid_status: 'not_found' },
      group_members: { riot_id: 'Me#EUW', puuid: ME, puuid_status: 'verified' },
    })
    expect(await soloqTargetOf(member, 'c1')).toMatchObject({ source: 'member', platform: null })
    const none = sbWith({ trial_candidates: { group_id: 'g1', user_id: null, guest_id: null } })
    await expect(soloqTargetOf(none, 'c1')).rejects.toThrow('NO_RIOT_ACCOUNT')
    const unverified = sbWith({ trial_candidates: { group_id: 'g1', user_id: 'u1', guest_id: null }, group_members: { riot_id: 'X#EUW', puuid: ME, puuid_status: 'conflict' } })
    await expect(soloqTargetOf(unverified, 'c1')).rejects.toThrow('NO_RIOT_ACCOUNT')
  })
})

describe('soloqTargetOfRoster (12/12, Essais › Comparer)', () => {
  function sbWith(tables: Record<string, unknown>) {
    return {
      from: vi.fn((t: string) => {
        const c: Record<string, unknown> = {}
        for (const m of ['select', 'eq']) c[m] = vi.fn().mockReturnValue(c)
        c.maybeSingle = vi.fn(() => Promise.resolve({ data: tables[t] ?? null, error: null }))
        return c
      }),
    } as never
  }

  it('is NOT_FOUND for a missing row or a scouted opponent', async () => {
    await expect(soloqTargetOfRoster(sbWith({}), 'g1', 'r1')).rejects.toThrow('NOT_FOUND')
    await expect(soloqTargetOfRoster(sbWith({ team_rosters: { user_id: null, ign: 'Opp', tag_line: 'EUW', puuid: ME, scouting_id: 's1' } }), 'g1', 'r1')).rejects.toThrow('NOT_FOUND')
  })

  it("uses the row's puuid, else the linked member's verified one, else NO_RIOT_ACCOUNT", async () => {
    expect(await soloqTargetOfRoster(sbWith({ team_rosters: { user_id: null, ign: 'Lyss', tag_line: 'EUW', puuid: ME, scouting_id: null } }), 'g1', 'r1'))
      .toEqual({ puuid: ME, platform: null, source: 'member', riotId: 'Lyss#EUW' })
    expect(await soloqTargetOfRoster(sbWith({ team_rosters: { user_id: 'u1', ign: 'Lyss', tag_line: null, puuid: null, scouting_id: null }, group_members: { riot_id: 'Lyss#EUW', puuid: ME, puuid_status: 'verified' } }), 'g1', 'r1'))
      .toEqual({ puuid: ME, platform: null, source: 'member', riotId: 'Lyss#EUW' })
    await expect(soloqTargetOfRoster(sbWith({ team_rosters: { user_id: 'u1', ign: 'Lyss', tag_line: null, puuid: null, scouting_id: null }, group_members: { riot_id: 'Lyss#EUW', puuid: ME, puuid_status: 'conflict' } }), 'g1', 'r1'))
      .rejects.toThrow('NO_RIOT_ACCOUNT')
  })
})

describe('comptes reliés par le staff (12/12): one SoloQ list over several accounts', () => {
  beforeEach(() => resetSoloqCacheForTests())
  const ALT = 'a'.repeat(30)
  it('merges both accounts newest first, each body read for its own account', async () => {
    const mine = ['EUW1_900', 'EUW1_700', 'EUW1_500']
    const alt = ['EUW1_800', 'EUW1_600']
    const listIds = vi.fn(async (puuid: string) => (puuid === ME ? mine : alt))
    const bodies = vi.fn(async (ids: string[]) => new Map(ids.map((id) => {
      const n = Number(id.split('_')[1])
      return [id, match(id, { gameStartTimestamp: Date.UTC(2026, 10, 1) + n * 60_000 }, { puuid: alt.includes(id) ? ALT : ME })] as [string, unknown]
    })))
    const out = await loadSoloqGames({ listIds, bodies, now: () => NOW }, { puuid: ME, platform: 'EUW1', source: 'guest', riotId: 'Tryout#EUW', extra: [{ puuid: ALT, platform: 'EUW1' }] })
    expect(listIds).toHaveBeenCalledTimes(2)
    expect(out.games.map((g) => g.matchId)).toEqual(['EUW1_900', 'EUW1_800', 'EUW1_700', 'EUW1_600', 'EUW1_500'])
    expect(out).toMatchObject({ listed: 5, unreadable: 0, hasMore: false, summary: { games: 5 } })
  })
  it('a target without extra accounts keeps the one-account path', async () => {
    const listIds = vi.fn(async () => ['EUW1_1'])
    await loadSoloqGames({ listIds, bodies: vi.fn(async () => new Map()), now: () => NOW }, { puuid: ME, platform: 'EUW1', source: 'member', riotId: null })
    expect(listIds).toHaveBeenCalledTimes(1)
  })
})
