import { describe, it, expect } from 'vitest'
import { collectiveStats, type CollectiveMember, type DatedMatch, type DatedSessionGame } from '../../src/lib/collectiveStatsCore'
import { filterSessionGames, filtersKey } from '../../src/lib/collectiveStatsData'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 10, 12)
const P = (c: string) => c.repeat(40)
const members: CollectiveMember[] = [
  { id: 'top', displayName: 'Top', ign: 'Top', role: 'TOP', puuid: P('a') },
  { id: 'jgl', displayName: 'Jgl', ign: 'Jgl', role: 'JUNGLE', puuid: P('b') },
  { id: 'mid', displayName: 'Mid', ign: 'Mid', role: 'MID', puuid: P('c') },
  // ExCiiD: a support who also plays top for the team.
  { id: 'x', displayName: 'ExCiiD', ign: 'ExCiiD', role: 'SUPPORT', puuid: P('x') },
]
const part = (puuid: string, pos: string, win: boolean) => ({
  puuid, teamId: 100, win, teamPosition: pos, kills: 4, deaths: 2, assists: 6, totalMinionsKilled: 180, neutralMinionsKilled: 0,
  goldEarned: 12000, totalDamageDealtToChampions: 20000, totalDamageTaken: 15000, visionScore: 30, wardsPlaced: 10, wardsKilled: 2, champExperience: 14000, championName: 'Garen',
})
function game(daysAgo: number, win: boolean, xRole: 'UTILITY' | 'TOP', raw?: Partial<NonNullable<DatedMatch['raw']>>): DatedMatch {
  return {
    durationSec: 1800, playedAt: NOW - daysAgo * DAY, source: 'flex', matchId: `EUW1_${daysAgo}${xRole}`,
    participants: [part(P('b'), 'JUNGLE', win), part(P('c'), 'MIDDLE', win), part(P('x'), xRole, win), ...(xRole === 'TOP' ? [] : [part(P('a'), 'TOP', win)]),
      { puuid: P('z'), teamId: 200, win: !win, teamPosition: 'TOP', kills: 1, deaths: 1, assists: 1 }],
    ...(raw ? { raw: { key: `k${daysAgo}`, matchJson: null, summary: null, ourTeamId: 100, sessionId: null, unplanned: false, ...raw } } : {}),
  }
}
const all = [game(1, true, 'UTILITY'), game(2, true, 'UTILITY'), game(3, false, 'TOP')]
const opts = { source: 'flex' as const, period: '30d' as const, minTogether: 3, now: NOW }
const rowOf = (s: ReturnType<typeof collectiveStats>, id: string) => s.players.find((p) => p.memberId === id)

describe('collectiveStats v2: roles', () => {
  it('counts a player at every role he played (no longer only his assigned role) and keeps his role for display', () => {
    const s = collectiveStats(members, all, opts)
    expect(rowOf(s, 'x')?.gamesPlayed).toBe(3)
    expect(rowOf(s, 'x')?.role).toBe('SUPPORT')
    expect(s.rolesPlayed?.x).toEqual([{ role: 'SUPPORT', games: 2 }, { role: 'TOP', games: 1 }])
  })
  it('a role filter keeps only the games at that role for him; nobody else changes', () => {
    const supp = collectiveStats(members, all, { ...opts, roles: { x: 'SUPPORT' } })
    expect(rowOf(supp, 'x')?.gamesPlayed).toBe(2)
    const top = collectiveStats(members, all, { ...opts, roles: { x: 'TOP' } })
    expect(rowOf(top, 'x')?.gamesPlayed).toBe(1)
    expect(rowOf(top, 'jgl')?.gamesPlayed).toBe(3)
  })
  it('12/12 bug: a role chosen for a player never hides the games the roster played together (min 4, ExCiiD supp, flex at top)', () => {
    // AscendTest: Ayura, Njörd, Suoma and ExCiiD (at top) played 4 flex together; ExCiiD's role filter was « SUPPORT ».
    const four = [1, 2, 3, 4].map((d) => ({ ...game(d, d % 2 === 0, 'TOP'), participants: [part(P('a'), 'BOTTOM', true), ...game(d, true, 'TOP').participants] }))
    const s = collectiveStats([...members, { id: 'adc', displayName: 'Adc', ign: 'Adc', role: 'ADC', puuid: P('d') }],
      four.map((g) => ({ ...g, participants: g.participants.map((p: any) => p.puuid === P('a') ? { ...p, puuid: P('d') } : p) })),
      { ...opts, minTogether: 4, roles: { x: 'SUPPORT' } })
    expect(s.matchCount).toBe(4)
    expect(s.games?.length).toBe(4)
    // His own row keeps the role chosen: no support game, so no flex for him.
    expect(rowOf(s, 'x')?.gamesPlayed ?? 0).toBe(0)
    expect(rowOf(s, 'jgl')?.gamesPlayed).toBe(4)
  })
  it('an unchecked row no longer counts toward « min du roster »', () => {
    const s = collectiveStats(members, all, { ...opts, excluded: ['mid'] })
    // Game 3 (x at top) has jgl + mid + x: without mid, 2 players < 3.
    expect(s.matchCount).toBe(2)
    expect(s.games?.length).toBe(2)
  })
  it('the games of unplanned sessions leave when the toggle is off', () => {
    const withFlag = [game(1, true, 'UTILITY', { unplanned: true, sessionId: 's1' }), game(2, true, 'UTILITY')]
    expect(collectiveStats(members, withFlag, opts).matchCount).toBe(2)
    expect(collectiveStats(members, withFlag, { ...opts, unplanned: false }).matchCount).toBe(1)
  })
})

describe('player sheet filters (filterSessionGames)', () => {
  const sheetMembers = [{ userId: 'u-top', riotId: null, displayName: 'Top', puuid: P('a') }, { userId: 'u-jgl', riotId: null, displayName: 'Jgl', puuid: P('b') }, { userId: 'u-mid', riotId: null, displayName: 'Mid', puuid: P('c') }, { userId: 'u-x', riotId: null, displayName: 'X', puuid: P('x') }]
  const sg = (g: DatedMatch, unplanned = false): DatedSessionGame => ({ playedAt: g.playedAt, source: g.source, sessionId: 's', unplanned, input: { id: g.matchId!, matchId: g.matchId!, matchJson: { info: { participants: g.participants } }, ourTeamId: 100, timelineSummary: null } })
  const games = [sg(all[0]), sg(all[1], true), sg(all[2])]
  it('no filter keeps every game', () => { expect(filterSessionGames(games, sheetMembers, {})).toHaveLength(3) })
  it('role, unplanned, min and unchecked players', () => {
    // 12/12: x's role choice no longer counts here; top unchecked: every game still has jgl, mid and x.
    expect(filterSessionGames(games, sheetMembers, { roles: { 'u-x': 'TOP' }, excluded: ['u-top'], minTogether: 3 })).toHaveLength(3)
    expect(filterSessionGames(games, sheetMembers, { excluded: ['u-top', 'u-x'], minTogether: 3 })).toHaveLength(0)
    expect(filterSessionGames(games, sheetMembers, { unplanned: false })).toHaveLength(2)
    expect(filterSessionGames(games, sheetMembers, { excluded: ['u-mid'], minTogether: 3 })).toHaveLength(2)
  })
  it('the result key changes with the filters, not with their order', () => {
    expect(filtersKey({ roles: { b: 'TOP', a: 'MID' }, excluded: ['y', 'x'] })).toBe(filtersKey({ roles: { a: 'MID', b: 'TOP' }, excluded: ['x', 'y'] }))
    expect(filtersKey({ unplanned: false })).not.toBe(filtersKey({}))
  })
})
