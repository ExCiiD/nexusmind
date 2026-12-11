import { describe, it, expect } from 'vitest'
import {
  LIGHT_SCOUT, compareLightEntries, isLightPool, lightPool, probableRole, recencyOf, seasonActivityOf, seasonStartOf,
  type LightMastery,
} from '../../src/lib/lightScoutCore'
import { estimateScoutMs, etaMinutes, remainingScoutMs, scoutEstimate, scoutRequests, sustainedPerMinute } from '../../src/lib/scoutEstimateCore'
import { runScout, type ScoutDeps, type ScoutEvent, type ScoutMember } from '../../src/lib/scoutEngine'
import { createScoutLive, estimateRemainingMs, reduceScoutEvent, scoutOutcome } from '../../src/store/scoutLive'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 12, 12) // 12/12/2026
const m = (championKey: string, championPoints: number, ageDays: number | null, milestone = 0, grades = 0): LightMastery => ({
  championKey, championPoints,
  lastPlayTime: ageDays == null ? undefined : NOW - ageDays * DAY,
  championSeasonMilestone: milestone, milestoneGrades: Array.from({ length: grades }, () => 'A'),
})

describe('lightScoutCore', () => {
  it('reads recency from lastPlayTime', () => {
    expect(recencyOf(NOW - 2 * DAY, NOW)).toBe('week')
    expect(recencyOf(NOW - 20 * DAY, NOW)).toBe('month')
    expect(recencyOf(NOW - 100 * DAY, NOW)).toBe('season')
    expect(recencyOf(Date.UTC(2025, 5, 1), NOW)).toBe('older')
    expect(recencyOf(undefined, NOW)).toBe('unknown')
    expect(recencyOf(0, NOW)).toBe('unknown')
    expect(seasonStartOf(NOW)).toBe(Date.UTC(2026, 0, 1))
  })

  it('measures the season activity from milestones and grades', () => {
    expect(seasonActivityOf({ championSeasonMilestone: 2, milestoneGrades: ['S', 'A'] })).toBe(2 * LIGHT_SCOUT.GRADES_PER_MILESTONE + 2)
    expect(seasonActivityOf({})).toBe(0)
  })

  it('ranks the season pool by activity and recency, not by lifetime points', () => {
    const pool = lightPool([
      m('Azir', 900_000, 400), // old one-trick, not played this season
      m('Orianna', 120_000, 2, 3, 1), // played a lot this season, this week
      m('Syndra', 40_000, 10, 0, 2), // a little, this month
      m('Ahri', 15_000, 150), // once this season, long ago
      m('Zed', 5_000, 500), // old and small: dropped
    ], { role: 'MID', now: NOW })
    expect(pool.map((e) => e.championKey)).toEqual(['Orianna', 'Syndra', 'Ahri', 'Azir'])
    const by = Object.fromEntries(pool.map((e) => [e.championKey, e]))
    expect(by.Orianna.tier).toBe('main')
    expect(by.Orianna.recency).toBe('week')
    expect(by.Syndra.tier).toBe('flex')
    expect(by.Ahri.tier).toBe('learning')
    expect(by.Azir.tier).toBe('flex') // experience to respect, not a main
    expect(by.Azir.recency).toBe('older')
    expect(pool.every((e) => e.role === 'MID')).toBe(true)
  })

  it('gives comfort to a season champion with a lot of experience, caps the mains and the size', () => {
    const many = Array.from({ length: 20 }, (_, i) => m(['Orianna', 'Syndra', 'Ahri', 'Viktor', 'Azir', 'Taliyah', 'Akali', 'Yone', 'Sylas', 'LeBlanc', 'Galio', 'Cassiopeia', 'Ryze', 'Corki', 'Veigar', 'Lux', 'Annie', 'Twisted Fate', 'Zoe', 'Vex'][i], 150_000, 3, 3, 0))
    const pool = lightPool(many, { role: 'MID', now: NOW })
    expect(pool.length).toBe(LIGHT_SCOUT.MAX_ENTRIES)
    expect(pool.filter((e) => e.tier === 'main').length).toBe(LIGHT_SCOUT.MAX_MAINS)
    expect(pool.filter((e) => e.tier === 'comfort').length).toBe(LIGHT_SCOUT.MAX_ENTRIES - LIGHT_SCOUT.MAX_MAINS)
  })

  it('keeps an off-role champion in its own role and ignores duplicates', () => {
    const pool = lightPool([m('Thresh', 50_000, 1, 1, 0), m('Thresh', 1, 1), m('Orianna', 50_000, 1, 1, 0)], { role: 'MID', now: NOW })
    expect(pool.find((e) => e.championKey === 'Thresh')?.role).toBe('SUPPORT')
    expect(pool.filter((e) => e.championKey === 'Thresh').length).toBe(1)
  })

  it('names a probable role only when one clearly stands out', () => {
    const jungle = lightPool([m('LeeSin', 200_000, 1, 3, 2), m('Viego', 90_000, 3, 2, 1), m('Elise', 60_000, 12, 1, 0), m('Ahri', 5_000, 40, 0, 1)], { role: 'MID', now: NOW })
    expect(probableRole(jungle)).toBe('JUNGLE')
    const mixed = lightPool([m('LeeSin', 100_000, 1, 2, 0), m('Ahri', 100_000, 1, 2, 0), m('Jinx', 100_000, 1, 2, 0)], { role: 'MID', now: NOW })
    expect(probableRole(mixed)).toBeNull()
    expect(probableRole(lightPool([m('LeeSin', 100_000, 1, 2, 0)], { role: 'JUNGLE', now: NOW }))).toBeNull() // too few champions
  })

  it('tells a light pool from a full one and orders it', () => {
    expect(isLightPool([{ playRate: 0, masteryPoints: 50_000 }, { playRate: null, masteryPoints: null }])).toBe(true)
    expect(isLightPool([{ playRate: 0, masteryPoints: 50_000 }, { playRate: 12, masteryPoints: 80_000 }])).toBe(false)
    expect(isLightPool([{ playRate: null, masteryPoints: null }])).toBe(false)
    expect(isLightPool([])).toBe(false)
    const rows = [
      { tier: 'flex', lastPlayedAt: NOW, masteryPoints: 1 },
      { tier: 'main', lastPlayedAt: NOW - DAY, masteryPoints: 1 },
      { tier: 'main', lastPlayedAt: NOW, masteryPoints: 1 },
    ]
    expect([...rows].sort(compareLightEntries)).toEqual([rows[2], rows[1], rows[0]])
  })
})

describe('scoutEstimateCore', () => {
  it('counts 2 to 3 requests per player for a light scout', () => {
    expect(scoutRequests('light', 5)).toBe(10)
    expect(scoutRequests('light', 5, { unresolved: 5 })).toBe(15)
    expect(scoutRequests('light', 0)).toBe(0)
  })

  it('counts the lists and the games of a full scout', () => {
    // 350 games: 262 SoloQ (3 pages), 88 Flex (1 page), Clash (1 page) = 5 pages; 1 mastery; shared 10 % of the games.
    expect(scoutRequests('complete', 1)).toBe(1 + 5 + 350)
    expect(scoutRequests('complete', 5)).toBe(5 + 25 + Math.round(5 * 350 * 0.9))
    expect(scoutRequests('quick', 5)).toBe(5 + 25 + Math.round(5 * 100 * 0.9))
    expect(scoutRequests('complete', 2, { seasonGames: 50 })).toBe(2 + 2 * 3 + 90)
  })

  it('turns requests into time on the relay budget', () => {
    expect(sustainedPerMinute()).toBe(9) // 18 calls / 2 min reach Riot
    expect(estimateScoutMs(0)).toBe(0)
    // A light scout of 5 fits in the burst: 15 requests at 3 a second.
    expect(estimateScoutMs(15)).toBe(5000)
    // 18 in the burst (6 s), the rest at 9 a minute.
    expect(estimateScoutMs(18 + 90)).toBe(6000 + 10 * 60_000)
    // Cached answers skip the 2-minute share but still count per minute.
    expect(estimateScoutMs(100, { cachedShare: 1 })).toBe(Math.round((100 / 16) * 60_000))
    const full = scoutEstimate('complete', 5)
    expect(etaMinutes(full.ms)).toBeGreaterThan(150)
    expect(etaMinutes(scoutEstimate('light', 5, { unresolved: 5 }).ms)).toBe(1)
  })

  it('counts down the remaining games at the measured rate, else the budget', () => {
    expect(remainingScoutMs(90)).toBe(10 * 60_000)
    expect(remainingScoutMs(90, { measuredPerMinute: 30 })).toBe(3 * 60_000)
    expect(remainingScoutMs(0)).toBe(0)
  })
})

describe('runScout light', () => {
  const members: ScoutMember[] = [{ id: 'a', displayName: 'A', role: 'MID' }, { id: 'b', displayName: 'B', role: 'JUNGLE' }]
  function deps(over: Partial<ScoutDeps> = {}) {
    const events: ScoutEvent[] = []
    const calls: string[] = []
    const written: Record<string, number> = {}
    const d: ScoutDeps = {
      resolveMember: async (mm) => { calls.push(`account:${mm.id}`); return { puuid: `p-${mm.id}`, region: 'EUW1' } },
      getMasteries: async (mm) => { calls.push(`mastery:${mm.id}`); return [m('Orianna', 120_000, 2, 3, 1), m('LeeSin', 90_000, 3, 2, 0)] },
      getRanks: async (mm) => { calls.push(`rank:${mm.id}`); return { solo: { queue: 'solo', tier: 'EMERALD', division: 'II', lp: 40, wins: 10, losses: 8 }, flex: null } },
      getSeasonIds: async () => { calls.push('ids'); return [] },
      loadCached: async () => { calls.push('cache'); return new Map() },
      fetchMatch: async () => { calls.push('match'); return null },
      saveMatch: async () => {},
      finalizeMember: async () => { calls.push('finalizeMember'); return 0 },
      finalizeLight: async (mm, _r, pool) => { written[mm.id] = pool.length; return pool.length },
      emit: (ev) => events.push(ev),
      isCancelled: () => false,
      now: () => NOW,
      ...over,
    }
    return { d, events, calls, written }
  }

  it('reads account, masteries and rank only, and writes the mastery pool', async () => {
    const { d, events, calls, written } = deps()
    const r = await runScout(d, members, { scoutId: 's1', count: 100, roleOnly: false, concurrency: 4, light: true })
    expect(calls.filter((c) => c === 'ids' || c === 'match' || c === 'cache' || c === 'finalizeMember')).toEqual([])
    expect(calls.filter((c) => c.startsWith('mastery')).length).toBe(2)
    expect(calls.filter((c) => c.startsWith('rank')).length).toBe(2)
    expect(written).toEqual({ a: 2, b: 2 })
    expect(r.members.every((x) => x.ok && x.totalMatches === 0)).toBe(true)
    const done = events.filter((e) => e.type === 'member-done')
    expect(done.every((e) => e.type === 'member-done' && e.light === true)).toBe(true)
    const mastery = events.find((e) => e.type === 'mastery' && e.memberId === 'a')
    expect(mastery && mastery.type === 'mastery' && mastery.pool.every((p) => p.winRate === null && p.kda === null && p.games === 0)).toBe(true)
    expect(events.some((e) => e.type === 'rank' && e.memberId === 'a' && e.ranks?.solo?.tier === 'EMERALD')).toBe(true)
    expect(events.at(-1)?.type).toBe('done')
  })

  it('goes on without the rank or the masteries, and classes a rate limit', async () => {
    const soft = deps({ getRanks: async () => { throw new Error('boom') }, getMasteries: async () => { throw new Error('boom') } })
    const r = await runScout(soft.d, members, { scoutId: 's2', count: 100, roleOnly: false, concurrency: 4, light: true })
    expect(r.members.every((x) => x.ok && x.upserted === 0)).toBe(true)
    const rl = deps({ resolveMember: async () => { throw Object.assign(new Error('RIOT_RATE_LIMITED'), { code: 'RIOT_RATE_LIMITED' }) } })
    const r2 = await runScout(rl.d, members, { scoutId: 's3', count: 100, roleOnly: false, concurrency: 4, light: true })
    expect(r2.rateLimited).toBe(true)
    expect(r2.members.every((x) => !x.ok)).toBe(true)
  })

  it('keeps the light pool on screen at the end and reports done, not « no games »', async () => {
    const { d, events } = deps()
    await runScout(d, members, { scoutId: 's4', count: 100, roleOnly: false, concurrency: 4, light: true })
    let live = createScoutLive({ scoutId: 's4', teamId: 't', members: members.map((x) => ({ id: x.id, displayName: x.displayName })), scope: 'light', now: NOW })
    expect(estimateRemainingMs(live, NOW)).toBeNull()
    for (const ev of events) live = reduceScoutEvent(live, ev, NOW)
    expect(live.members.a.pool.length).toBe(2)
    expect(live.members.a.poolSource).toBe('final')
    expect(live.members.a.ranks?.solo?.tier).toBe('EMERALD')
    expect(scoutOutcome(live)).toBe('done')
  })
})

describe('scoutLive remaining time', () => {
  it('counts the announced time down until the lists are read, then the budget until a rate is measured', () => {
    let live = createScoutLive({ scoutId: 's', teamId: 't', members: [{ id: 'a', displayName: 'A' }], scope: 'complete', now: 0, estimateMs: 30 * 60_000 })
    expect(estimateRemainingMs(live, 10 * 60_000)).toBe(20 * 60_000)
    live = reduceScoutEvent(live, { type: 'ids', scoutId: 's', memberId: 'a', total: 90 }, 0)
    expect(estimateRemainingMs(live, 1000)).toBe(10 * 60_000) // 90 games at 9 a minute
  })
})
