import { describe, it, expect, vi, beforeEach } from 'vitest'
import { followedPlayers, lobbyForm, sharedIds } from '../../src/lib/lobbyFormCore'
import { loadLobbyForm, resetLobbyFormCacheForTests } from '../../src/lib/lobbyFormData'
import type { RosterEntry } from '../../src/lib/trials'

const P = (c: string) => c.repeat(30)
const NOW = Date.UTC(2026, 10, 30, 12)

function entry(c: string, over: Partial<RosterEntry> = {}): RosterEntry {
  return {
    key: P(c), kind: 'member', userId: `u${c}`, guestId: null, displayName: c, riotId: `${c}#EUW`, puuid: P(c),
    lineup: 'starter', lane: null, puuidStatus: null, mergeCandidateUserId: null, roles: ['starter'], plays: true, isCaptain: false, trialId: null, status: 'starter', ...over,
  }
}
const roster = [entry('a'), entry('b'), entry('c'), entry('g', { kind: 'guest', userId: null, guestId: 'gu1', puuidStatus: 'verified' })]

let n = 0
function game(side: Array<[string, string, boolean, number?]>, over: Record<string, unknown> = {}) {
  n++
  return {
    metadata: { matchId: `EUW1_${n}` },
    info: {
      queueId: 440, gameDuration: 1800, gameEndTimestamp: NOW - n * 3600_000,
      participants: side.map(([c, champ, win, team]) => ({ puuid: P(c), teamId: team ?? 100, win, championName: champ, kills: 3, deaths: 2, assists: 5 })),
      ...over,
    },
  }
}

describe('lobbyForm', () => {
  beforeEach(() => { n = 0 })

  it('per player: champions most played, last 5 results newest first, KDA; the team form', () => {
    const matches = [
      game([['a', 'Ornn', true], ['b', 'Vi', true], ['g', 'Ahri', true]]),
      game([['a', 'KSante', false], ['b', 'Vi', false], ['c', 'Jinx', false]]),
      game([['a', 'Ornn', true], ['b', 'LeeSin', true], ['c', 'Jinx', true]]),
      game([['a', 'Ornn', false], ['b', 'Vi', false], ['c', 'Kaisa', false], ['g', 'Ahri', false]]),
    ]
    const out = lobbyForm(roster, matches, { now: NOW })
    const a = out.players.find((p) => p.userId === 'ua')!
    expect(a).toMatchObject({ games: 4, lastResults: ['W', 'L', 'W', 'L'], kda: 4, kills: 12, deaths: 8, assists: 20 })
    expect(a.champions).toEqual([{ champion: 'Ornn', games: 3, wins: 2 }, { champion: 'KSante', games: 1, wins: 0 }])
    expect(out.players.find((p) => p.guestId === 'gu1')).toMatchObject({ kind: 'guest', games: 2, lastResults: ['W', 'L'] })
    expect(out.team).toEqual({ games: 4, wins: 2, lastResults: ['W', 'L', 'W', 'L'], matchIds: ['EUW1_1', 'EUW1_2', 'EUW1_3', 'EUW1_4'] })
  })

  it('champions played as often: the most recent first, never the alphabet (04/12, Ambessa · Caitlyn for a one-trick-nothing)', () => {
    // game() numbers games newest first: EUW1_1 is the most recent.
    const out = lobbyForm(roster, [
      game([['a', 'Zed', false], ['b', 'Vi', true], ['c', 'Jinx', true]]),
      game([['a', 'Yasuo', true], ['b', 'Vi', true], ['c', 'Jinx', true]]),
      game([['a', 'Ambessa', true], ['b', 'Vi', true], ['c', 'Jinx', true]]),
      game([['a', 'Caitlyn', true], ['b', 'Vi', true], ['c', 'Jinx', true]]),
    ], { now: NOW })
    expect(out.players.find((p) => p.userId === 'ua')!.champions.map((c) => c.champion)).toEqual(['Zed', 'Yasuo', 'Ambessa'])
  })

  it('a team game needs 3 players of the group on one side, flex, this season, 5 min or more', () => {
    const out = lobbyForm(roster, [
      game([['a', 'Ornn', true], ['b', 'Vi', true]]),
      game([['a', 'Ornn', true], ['b', 'Vi', true], ['c', 'Jinx', false, 200]]),
      game([['a', 'Ornn', true], ['b', 'Vi', true], ['c', 'Jinx', true]], { queueId: 420 }),
      game([['a', 'Ornn', true], ['b', 'Vi', true], ['c', 'Jinx', true]], { gameDuration: 200 }),
      game([['a', 'Ornn', true], ['b', 'Vi', true], ['c', 'Jinx', true]], { gameEndTimestamp: Date.UTC(2025, 11, 31) }),
      null,
    ], { now: NOW })
    expect(out.team.games).toBe(0)
    expect(out.players.every((p) => p.games === 0 && p.kda === null && p.lastResults.length === 0)).toBe(true)
  })

  it('follows verified accounts only: an unresolved guest or a member without puuid is listed apart', () => {
    const r = [...roster, entry('x', { kind: 'guest', userId: null, guestId: 'gu2', puuidStatus: 'not_found' }), entry('y', { puuid: null, key: 'rid:y#euw' })]
    expect(followedPlayers(r).map((p) => p.key)).toEqual([P('a'), P('b'), P('c'), P('g')])
    expect(lobbyForm(r, [], { now: NOW }).unresolved).toEqual([
      { kind: 'guest', userId: null, guestId: 'gu2' }, { kind: 'member', userId: 'uy', guestId: null },
    ])
  })

  it('sharedIds keeps the games listed for 3 players or more', () => {
    expect(sharedIds(new Map([[P('a'), ['1', '2', '3']], [P('b'), ['1', '2']], [P('c'), ['1', '3', '3']]]))).toEqual(['1'])
  })
})

describe('loadLobbyForm', () => {
  beforeEach(() => { resetLobbyFormCacheForTests(); n = 0 })

  function sbWith() {
    const members = [{ user_id: 'ua', role: 'player', display_name: 'A', riot_id: 'a#EUW', puuid: P('a'), puuid_status: 'verified', lineup: 'starter' },
      { user_id: 'ub', role: 'player', display_name: 'B', riot_id: 'b#EUW', puuid: P('b'), puuid_status: 'verified', lineup: 'starter' },
      { user_id: 'uc', role: 'player', display_name: 'C', riot_id: 'c#EUW', puuid: P('c'), puuid_status: 'verified', lineup: null }]
    const from = vi.fn((table: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order']) c[m] = vi.fn(() => c)
      c.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'group_members' ? members : [], error: null })
      return c
    })
    return { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'no list_group_roster' } }), from } as never
  }

  it('reads the bodies of shared games only, keeps the result 5 min, one id list failing drops only that player', async () => {
    let t = NOW
    const g = game([['a', 'Ornn', true], ['b', 'Vi', true], ['c', 'Jinx', true]])
    const listIds = vi.fn(async (puuid: string) => (puuid === P('c') ? ['EUW1_1', 'EUW1_99'] : ['EUW1_1', 'EUW1_50']))
    const bodies = vi.fn(async (ids: string[]) => new Map(ids.filter((id) => id === 'EUW1_1').map((id) => [id, g] as [string, unknown])))
    const deps = { listIds, bodies, now: () => t }
    const out = await loadLobbyForm(sbWith(), 'g1', deps)
    expect(bodies).toHaveBeenCalledWith(['EUW1_1'])
    expect(out.team.games).toBe(1)
    t += 4 * 60_000
    await loadLobbyForm(sbWith(), 'g1', deps)
    expect(listIds).toHaveBeenCalledTimes(3)
    await loadLobbyForm(sbWith(), 'g1', deps, { refresh: true })
    expect(listIds).toHaveBeenCalledTimes(6)

    resetLobbyFormCacheForTests()
    const failing = vi.fn(async (puuid: string) => { if (puuid === P('c')) throw new Error('rate-limited'); return ['EUW1_1'] })
    const partial = await loadLobbyForm(sbWith(), 'g1', { listIds: failing, bodies, now: () => t })
    expect(partial.team.games).toBe(0)
    expect(partial.players).toHaveLength(3)
  })
})
