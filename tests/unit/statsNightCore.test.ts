import { describe, it, expect, vi } from 'vitest'
import {
  buildStatsNight, byRole, bySitting, byTime, championPool, duoSynergy, objectivesByWeek, pairsWithNames, perfOf,
} from '../../src/lib/statsNightCore'
import { customResultsOf, loadObjectivesFromSync } from '../../src/lib/statsNightData'
import { lobbyForm } from '../../src/lib/lobbyFormCore'
import type { ProgressGameRow } from '../../src/lib/playerProgressCore'
import type { RosterEntry } from '../../src/lib/trials'

const NOW = Date.UTC(2026, 10, 30, 12)
const MIN = 60_000
const P = (c: string) => c.repeat(30)
let n = 0
function row(over: Partial<ProgressGameRow> = {}): ProgressGameRow {
  n++
  return {
    matchId: `EUW1_${n}`, playedAt: NOW - n * 24 * 60 * MIN, queueId: 420, role: 'MIDDLE', champion: 'Ahri', patch: '16.23', win: true,
    durationSec: 1800, kills: 4, deaths: 2, assists: 6, kda: 5, csPerMin: 8, visionPerMin: 1, goldDiff15: null, deathsBefore15: null, score: 6,
    allies: [], ...over,
  }
}

describe('perfOf', () => {
  it('games, winrate, KDA of the totals, means, the score of scored games only', () => {
    expect(perfOf([row({ kills: 10, deaths: 0, assists: 0, win: true, score: 8 }), row({ kills: 0, deaths: 4, assists: 2, win: false, score: null, csPerMin: 6 })]))
      .toEqual({ games: 2, wins: 1, winRate: 0.5, kda: 3, csPerMin: 7, visionPerMin: 1, score: 8 })
    expect(perfOf([])).toMatchObject({ games: 0, winRate: null, kda: null, score: null })
  })
})

describe('championPool', () => {
  it('most played first, with its winrate trend over its last 10 against the 10 before', () => {
    const ahri = [
      ...Array.from({ length: 10 }, () => row({ champion: 'Ahri', win: true })),
      ...Array.from({ length: 10 }, () => row({ champion: 'Ahri', win: false })),
    ]
    const pool = championPool([...ahri, row({ champion: 'Syndra' })])
    expect(pool.map((c) => [c.champion, c.games])).toEqual([['Ahri', 20], ['Syndra', 1]])
    expect(pool[0].trend).toMatchObject({ direction: 'up', better: true, recent: 1, previous: 0, threshold: 0.1 })
    expect(pool[1].trend.direction).toBe('unknown')
  })
})

describe('byRole', () => {
  it('per role with its share and mean gold diff at 15:00', () => {
    const roles = byRole([row({ role: 'MIDDLE', goldDiff15: 200 }), row({ role: 'MIDDLE', goldDiff15: null }), row({ role: 'TOP', win: false })])
    expect(roles.map((r) => [r.role, r.games, r.share, r.goldDiff15])).toEqual([['TOP', 1, 0.333, null], ['MIDDLE', 2, 0.667, 200]])
  })
})

describe('byTime', () => {
  it('hour and weekday of the game start in the viewer zone (UTC+1)', () => {
    // Ends Sunday 29/11 23:40 UTC after 30 min: started 23:10 UTC = Monday 00:10 in UTC+1.
    const t = byTime([row({ playedAt: Date.UTC(2026, 10, 29, 23, 40), durationSec: 1800 })], -60)
    expect(t.byHour).toMatchObject([{ key: 0, games: 1 }])
    expect(t.byWeekday).toMatchObject([{ key: 1, games: 1 }])
    expect(t.byDayPart).toMatchObject([{ key: 'night', games: 1 }])
  })
})

describe('bySitting', () => {
  it('positions in a sitting, mean length, and where the winrate drops', () => {
    const rows: ProgressGameRow[] = []
    // 6 sittings of 3 games: games 1 and 2 won, game 3 lost. Gap between sittings: 1 day.
    for (let s = 0; s < 6; s++) {
      const base = NOW - s * 24 * 60 * MIN
      rows.push(row({ playedAt: base, win: false }), row({ playedAt: base - 45 * MIN, win: true }), row({ playedAt: base - 90 * MIN, win: true }))
    }
    const out = bySitting(rows)
    expect(out).toMatchObject({ sittings: 6, meanLength: 3, dropAt: 3 })
    expect(out.byPosition.map((p) => [p.position, p.games, p.winRate])).toEqual([[1, 6, 1], [2, 6, 1], [3, 6, 0]])
  })

  it('more than an hour between two games starts a new sitting', () => {
    expect(bySitting([row({ playedAt: NOW }), row({ playedAt: NOW - 30 * MIN - 61 * MIN })]).sittings).toBe(2)
  })
})

describe('duoSynergy', () => {
  it('my games with a teammate on my side, against my winrate overall; me left out', () => {
    const rows = [row({ allies: [P('b')], win: true }), row({ allies: [P('b'), P('c')], win: true }), row({ allies: [], win: false }), row({ allies: [P('c')], win: false })]
    const duo = duoSynergy(rows, [
      { key: P('a'), puuid: P('a'), userId: 'ua', guestId: null },
      { key: P('b'), puuid: P('b'), userId: 'ub', guestId: null },
      { key: P('c'), puuid: P('c'), userId: null, guestId: 'gc' },
      { key: 'rid:x', puuid: null, userId: 'ux', guestId: null },
    ], [P('a')])
    expect(duo.map((d) => [d.userId ?? d.guestId, d.games, d.winRate, d.withWinRateDelta])).toEqual([['ub', 2, 1, 0.5], ['gc', 2, 0.5, 0]])
  })
})

describe('objectives per week', () => {
  it('n / N per week from the fundamental objective and the written ones, partial apart, season only', () => {
    const weeks = objectivesByWeek([
      { playedAt: Date.UTC(2026, 10, 23, 20), objectiveRespected: true, custom: [{ result: 'yes' }, { result: 'partial' }] },
      { playedAt: Date.UTC(2026, 10, 25, 20), objectiveRespected: false, custom: [{ result: 'no' }, { result: 'skip' }] },
      { playedAt: Date.UTC(2026, 10, 30, 10), objectiveRespected: null, custom: [{ result: 'yes' }] },
      { playedAt: Date.UTC(2025, 11, 30, 10), objectiveRespected: true, custom: [] },
      { playedAt: Date.UTC(2026, 10, 30, 11), objectiveRespected: null, custom: [] },
    ], { since: Date.UTC(2026, 0, 1) })
    expect(weeks).toEqual([
      { week: '2026-11-23', met: 2, partial: 1, total: 5, rate: 0.4 },
      { week: '2026-11-30', met: 1, partial: 0, total: 1, rate: 1 },
    ])
  })

  it('reads the synced reviews (own user id), the fundamental only when the session had one', async () => {
    const eqs: Array<[string, unknown]> = []
    const data: Record<string, unknown[]> = {
      Review: [{ gameId: 'g1', objectiveRespected: true, custom: '[{"id":"o1","result":"yes"}]' }, { gameId: 'g2', objectiveRespected: false, custom: null }],
      Game: [{ id: 'g1', gameEndAt: '2026-11-24T20:00:00Z', sessionId: 's1' }, { id: 'g2', gameEndAt: '2026-11-25T20:00:00Z', sessionId: 's2' }],
      Session: [{ id: 's1', objectiveId: 'wave' }, { id: 's2', objectiveId: '__review_only__' }],
    }
    const from = vi.fn(() => {
      let table = ''
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'in', 'order']) c[m] = vi.fn(() => c)
      c.eq = vi.fn((col: string, v: unknown) => { eqs.push([col, v]); if (col === 'table_name') table = String(v); return c })
      c.range = vi.fn(() => Promise.resolve({ data: data[table] ?? [], error: null }))
      return c
    })
    const out = await loadObjectivesFromSync({ from } as never, 'u1', '2026-01-01T00:00:00Z')
    expect(out).toEqual([
      { playedAt: Date.parse('2026-11-24T20:00:00Z'), objectiveRespected: true, custom: [{ id: 'o1', result: 'yes' }] },
      { playedAt: Date.parse('2026-11-25T20:00:00Z'), objectiveRespected: null, custom: [] },
    ])
    expect(eqs.filter(([c]) => c === 'user_id').every(([, v]) => v === 'u1')).toBe(true)
    expect(customResultsOf('nope')).toEqual([])
  })
})

describe('team pairs (LobbyForm.pairs)', () => {
  it('each pair of followed players in the team games', () => {
    const entry = (c: string): RosterEntry => ({ key: P(c), kind: 'member', userId: `u${c}`, guestId: null, displayName: c, riotId: null, puuid: P(c), lineup: null, lane: null, puuidStatus: null, mergeCandidateUserId: null, roles: ['sub'], plays: true, isCaptain: false, trialId: null, status: 'sub' })
    const game = (id: number, win: boolean, who: string[]) => ({
      metadata: { matchId: `EUW1_${id}` },
      info: { queueId: 440, gameDuration: 1800, gameEndTimestamp: NOW - id * 3600_000, participants: who.map((c) => ({ puuid: P(c), teamId: 100, win })) },
    })
    const out = lobbyForm(['a', 'b', 'c', 'd'].map(entry), [game(1, true, ['a', 'b', 'c']), game(2, false, ['a', 'b', 'd'])], { now: NOW })
    expect(out.pairs[0]).toEqual({ a: P('a'), b: P('b'), games: 2, wins: 1, winRate: 0.5 })
    expect(out.pairs).toHaveLength(5)
  })
})

describe('buildStatsNight', () => {
  it('applies the filters (the role view ignores the role filter), current season only', () => {
    const rows = [row({ role: 'TOP' }), row({ role: 'MIDDLE' }), row({ role: 'MIDDLE', playedAt: Date.UTC(2025, 11, 31) }), row({ role: 'MIDDLE', queueId: 450 })]
    const out = buildStatsNight({ rows, query: { role: 'MIDDLE' }, myPuuids: [], now: NOW })
    expect(out.games).toBe(1)
    expect(out.roles.map((r) => r.role)).toEqual(['TOP', 'MIDDLE'])
    expect(out.teamPairs).toEqual([])
  })
})

// 05/12: « Avec qui tu gagnes » showed the pairs' raw keys (puuid-like) instead of the players' names.
describe('pairsWithNames', () => {
  it('names each side from the roster, null when the key is unknown', () => {
    const roster = [{ key: 'k1', displayName: 'Njörd', riotId: 'Njord#EUW' }, { key: 'k2', displayName: '', riotId: 'AYURA#EUW' }]
    const out = pairsWithNames(roster, [{ a: 'k1', b: 'k2', games: 5, wins: 3, winRate: 0.6 }, { a: 'k1', b: 'zz', games: 1, wins: 0, winRate: 0 }])
    expect(out[0]).toMatchObject({ aName: 'Njörd', bName: 'AYURA' })
    expect(out[1].bName).toBeNull()
  })
})
