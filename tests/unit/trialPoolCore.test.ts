import { describe, expect, it } from 'vitest'
import { buildTrialPool, comparePools, needsMoreSoloq, pickTrial, trialsForRole } from '../../src/lib/trialPoolCore'
import type { ChampionPoolEntry } from '../../src/lib/ipc'
import type { GuestGame, SoloqGameRow, TrialCandidate } from '../../src/lib/trials'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString()

function cand(id: string, over: Partial<TrialCandidate> = {}): TrialCandidate {
  return {
    id, groupId: 'g', displayName: id, role: 'MID', userId: null, status: 'trialing', periodStart: null, periodEnd: null,
    notes: null, guestId: null, guest: null, decidedAt: null, games: [], evaluations: [], createdBy: null,
    createdAt: day(10), updatedAt: day(10), ...over,
  }
}

function solo(i: number, champion: string, over: Partial<SoloqGameRow> = {}): SoloqGameRow {
  return {
    matchId: `S${i}`, champion, role: 'ADC', kills: 5, deaths: 2, assists: 5, kda: 5, csPerMin: 8, win: true,
    remake: false, durationSec: 1800, playedAt: day(1), ...over,
  }
}

function team(i: number, champion: string | null, over: Partial<GuestGame> = {}): GuestGame {
  return { guestId: 'x', matchId: `T${i}`, queueId: 440, playedAt: day(2), win: true, teammates: 3, champion, kills: 1, deaths: 1, assists: 1, ...over }
}

function entry(championKey: string, tier: string, games: number, winRate = 55, role = 'ADC'): ChampionPoolEntry {
  return { id: championKey, memberId: 'm', championKey, role, tier, playRate: games, winRate, updatedAt: day(0) }
}

describe('trialsForRole / pickTrial', () => {
  const list = [
    cand('saphir', { periodStart: day(8) }),
    cand('kirin', { status: 'invited', createdAt: day(2) }),
    cand('old', { periodStart: day(20) }),
    cand('kept', { status: 'kept', periodStart: day(1) }),
    cand('top', { role: 'TOP' }),
  ]

  it('keeps active candidates of the role: on trial first, the most recent first, then invited', () => {
    expect(trialsForRole(list, 'MID').map((c) => c.id)).toEqual(['saphir', 'old', 'kirin'])
  })

  it('shows the most recent on trial by default', () => {
    expect(pickTrial(trialsForRole(list, 'MID'), null)?.id).toBe('saphir')
  })

  it('keeps the remembered pick while it is still active, else falls back', () => {
    const mid = trialsForRole(list, 'MID')
    expect(pickTrial(mid, 'kirin')?.id).toBe('kirin')
    expect(pickTrial(mid, 'kept')?.id).toBe('saphir')
    expect(pickTrial(trialsForRole(list, 'SUPPORT'), 'kirin')).toBeNull()
  })

  it('falls back to an invited player when nobody is on trial yet', () => {
    expect(pickTrial(trialsForRole([cand('a', { status: 'invited' })], 'MID'), null)?.id).toBe('a')
  })
})

describe('needsMoreSoloq', () => {
  it('pages on while the oldest game is inside the window', () => {
    expect(needsMoreSoloq({ hasMore: true, nextOffset: 12, games: [solo(1, 'Jinx', { playedAt: day(30) })] }, NOW)).toBe(true)
    expect(needsMoreSoloq({ hasMore: true, nextOffset: 12, games: [solo(1, 'Jinx', { playedAt: day(61) })] }, NOW)).toBe(false)
    expect(needsMoreSoloq({ hasMore: false, nextOffset: null, games: [solo(1, 'Jinx')] }, NOW)).toBe(false)
    expect(needsMoreSoloq({ hasMore: true, nextOffset: 1012, games: [solo(1, 'Jinx')] }, NOW)).toBe(false)
  })
})

describe('buildTrialPool', () => {
  it('adds the role SoloQ games and the team games, counts team games per champion', () => {
    const soloq = [
      ...Array.from({ length: 14 }, (_, i) => solo(i, 'Jinx', { win: i % 3 !== 0, playedAt: day(20 + i) })),
      solo(100, 'Ezreal'),
      solo(101, 'Lux', { role: 'SUPPORT' }), // off-role
      solo(102, 'Jinx', { remake: true }), // remake
      solo(103, 'Ashe', { playedAt: day(70) }), // outside the window
    ]
    const games = [team(1, 'Jinx'), team(2, 'Jinx', { queueId: 0, win: false }), team(3, null), team(4, 'Xayah', { playedAt: day(90) })]
    const pool = buildTrialPool({ candidateId: 'c', role: 'ADC', soloq, team: games, now: NOW })
    expect(pool.soloqGames).toBe(15)
    expect(pool.teamGames).toBe(3)
    expect(pool.teamSources).toEqual({ flex: 2, scrim: 1 })
    expect(pool.teamGamesByChampion).toEqual({ Jinx: 2 })
    const jinx = pool.entries.find((e) => e.championKey === 'Jinx')!
    expect(jinx.playRate).toBe(16)
    expect(jinx.role).toBe('ADC')
    expect(jinx.tier).toBe('main')
    expect(pool.entries.map((e) => e.championKey).sort()).toEqual(['Ezreal', 'Jinx'])
  })

  it('gives a SoloQ-only pool to an invited player who has not played with the team', () => {
    const pool = buildTrialPool({ candidateId: 'c', role: 'ADC', soloq: [solo(1, 'Jinx'), solo(2, 'Kaisa')], team: [], now: NOW })
    expect(pool.teamGames).toBe(0)
    expect(pool.teamGamesByChampion).toEqual({})
    expect(pool.entries).toHaveLength(2)
  })
})

describe('comparePools', () => {
  const trial = [entry('Jinx', 'main', 18, 61), entry('Kaisa', 'main', 12, 58), entry('Xayah', 'comfort', 5, 60), entry('Caitlyn', 'comfort', 4, 50), entry('Draven', 'learning', 1, 100)]
  const starter = [entry('Jinx', 'main', 22, 55), entry('Varus', 'main', 16, 59), entry('Ashe', 'comfort', 8, 63), entry('Kaisa', 'comfort', 9, 52), entry('Lux', 'main', 30, 50, 'SUPPORT')]

  it('splits in common, what the trial brings and what the starter plays alone (learning and off-role left out)', () => {
    const c = comparePools(trial, starter, 'ADC')
    expect(c.common).toEqual(['Jinx', 'Kaisa'])
    expect(c.brings).toEqual(['Xayah', 'Caitlyn'])
    expect(c.starterOnly).toEqual(['Varus', 'Ashe'])
    expect(c.rows.map((r) => r.kind)).toEqual(['common', 'common', 'brings', 'brings', 'starterOnly', 'starterOnly'])
  })

  it('names as gains only what the trial brings at a winning record', () => {
    expect(comparePools(trial, starter, 'ADC').gains).toEqual(['Xayah'])
  })

  it('handles a starter without pool', () => {
    const c = comparePools(trial, [], 'ADC')
    expect(c.common).toEqual([])
    expect(c.starterOnly).toEqual([])
    expect(c.brings).toHaveLength(4)
  })
})
