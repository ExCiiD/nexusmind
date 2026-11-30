import { describe, it, expect, vi } from 'vitest'
import { PREVIEW_MISSING_TTL_MS, PREVIEW_TTL_MS, buildAccountPreview, createPreviewCache, isNotFound, rolesOf } from '../../src/lib/riotAccountPreviewCore'

const P = 'p'.repeat(30)
const game = (lane: string) => ({ info: { participants: [{ puuid: 'x'.repeat(30), teamPosition: 'TOP' }, { puuid: P, teamPosition: lane }] } })

describe('account preview', () => {
  it('roles most played first, ties in lane order, unknown lanes ignored', () => {
    expect(rolesOf([game('MIDDLE'), game('UTILITY'), game('MIDDLE'), game('TOP'), game(''), null], P)).toEqual(['MIDDLE', 'TOP', 'UTILITY'])
  })

  it('rank, season ranked games and icon', () => {
    const preview = buildAccountPreview({
      account: { puuid: P, gameName: 'ExCiiD', tagLine: 'EUW' },
      profileIconId: 4567,
      leagueEntries: [{ queueType: 'RANKED_SOLO_5x5', tier: 'EMERALD', rank: 'II', leaguePoints: 40, wins: 61, losses: 55 }],
      matches: [game('MIDDLE')],
    })
    expect(preview).toEqual({ gameName: 'ExCiiD', tagLine: 'EUW', profileIconId: 4567, rank: 'EMERALD II', roles: ['MIDDLE'], rankedGames: 116 })
    expect(buildAccountPreview({ account: { puuid: P, gameName: 'A', tagLine: 'B' }, profileIconId: null, leagueEntries: [], matches: [] }))
      .toMatchObject({ rank: null, rankedGames: null, roles: [] })
  })

  it('a 404 or a 400 means no such account', () => {
    expect(isNotFound({ status: 404 })).toBe(true)
    expect(isNotFound(new Error('Account not found (404). Make sure…'))).toBe(true)
    expect(isNotFound(new Error('Bad request (400). Check…'))).toBe(true)
    expect(isNotFound(new Error('rate-limited'))).toBe(false)
  })
})

describe('preview cache', () => {
  it('shares a lookup in flight and keeps it 10 min, Riot ID case and spaces ignored', async () => {
    let t = 0
    const cache = createPreviewCache(() => t)
    const load = vi.fn(async () => ({ gameName: 'A', tagLine: 'B' }))
    await Promise.all([cache.get('Ex CiiD', 'EUW', 'EUW1', load), cache.get('exciid', 'euw', 'euw1', load)])
    t += PREVIEW_TTL_MS - 1
    await cache.get('EXCIID', 'EUW', 'EUW1', load)
    expect(load).toHaveBeenCalledTimes(1)
    t += 2
    await cache.get('EXCIID', 'EUW', 'EUW1', load)
    expect(load).toHaveBeenCalledTimes(2)
    await cache.get('EXCIID', 'EUW', 'KR', load)
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('a missing account is asked again after 1 min, a failure at once', async () => {
    let t = 0
    const cache = createPreviewCache(() => t)
    const missing = vi.fn(async () => null)
    await cache.get('New', 'EUW', 'EUW1', missing)
    t += PREVIEW_MISSING_TTL_MS + 1
    await cache.get('New', 'EUW', 'EUW1', missing)
    expect(missing).toHaveBeenCalledTimes(2)
    const failing = vi.fn().mockRejectedValueOnce(new Error('rate-limited')).mockResolvedValue(null)
    await expect(cache.get('X', 'Y', 'EUW1', failing)).rejects.toThrow('rate-limited')
    await expect(cache.get('X', 'Y', 'EUW1', failing)).resolves.toBeNull()
  })
})
