import { describe, it, expect, beforeEach, vi } from 'vitest'
import { findDuplicateCustomGame, matchIdOfSourceFile, mergeSessionGames, type SessionGameRow } from '../../src/lib/sessionCustomGames'
import { findDuplicateCustomGame as fromImportCore } from '../../electron/main/customGameImportCore'
import { loadCollectiveStats, resetCollectiveStatsCacheForTests } from '../../src/lib/collectiveStatsData'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 2, 12)
const P = (c: string) => c.repeat(40)
const CHAMPS = ['Jinx', 'Kaisa', 'KSante', 'Lulu', 'Neeko', 'Nocturne', 'Pyke', 'Shen', 'Vex', 'XinZhao']

/** 10 players, ours (100) are the roster's puuids a..e. */
function participants(seed: number) {
  return CHAMPS.map((championName, i) => ({
    puuid: i < 5 ? P('abcde'[i]) : P('z' + i), teamId: i < 5 ? 100 : 200, win: i < 5, championName, teamPosition: 'TOP',
    kills: (i + seed) % 7, deaths: (i * 2 + seed) % 5, assists: (i + 3 * seed) % 9,
    totalMinionsKilled: 150, neutralMinionsKilled: 0, goldEarned: 10000, totalDamageDealtToChampions: 15000, totalDamageTaken: 12000,
    visionScore: 20, wardsPlaced: 8, wardsKilled: 2, champExperience: 12000,
  }))
}
function session(id: string, sessionId: string, matchNo: number, seed: number, daysAgo: number, source: SessionGameRow['source'] = 'scrim'): SessionGameRow {
  return {
    id, sessionId, matchId: `EUW1_${matchNo}`, playedAt: NOW - daysAgo * DAY, source, ourTeamId: 100,
    matchJson: { info: { gameDuration: 1400 + seed, queueId: source === 'flex' ? 440 : 0, participants: participants(seed) } },
  }
}
const imported = (id: string, file: string | null, seed: number, durationDelta = 0) => ({
  id, gameType: 'scrim', gameDate: null, durationSec: 1400 + seed + durationDelta, participantsJson: JSON.stringify(participants(seed)),
  sourceFile: file, importedAt: new Date(NOW - 1 * DAY).toISOString(),
})

describe('dedup rule (shared by the import and the session games)', () => {
  it('the import keeps the same rule, now from the shared module', () => {
    expect(fromImportCore).toBe(findDuplicateCustomGame)
  })
  it('reads the match id of a replay file name', () => {
    expect(matchIdOfSourceFile('EUW1-8061943314.rofl')).toBe('EUW1_8061943314')
    expect(matchIdOfSourceFile('C:\\replays\\EUW1_8061943314 (2).rofl')).toBe('EUW1_8061943314')
    expect(matchIdOfSourceFile('scrim.csv')).toBeNull()
  })
})

describe('mergeSessionGames (AscendTest, 02/12)', () => {
  // Session 1 = the 3 imported .rofl; session 2 = 3 games captured automatically, never imported.
  const s1 = [session('a', 'S1', 1, 1, 2), session('b', 'S1', 2, 2, 2), session('c', 'S1', 3, 3, 2)]
  const s2 = [session('d', 'S2', 4, 4, 1), session('e', 'S2', 5, 5, 1), session('f', 'S2', 6, 6, 1)]
  const customs = [imported('i1', 'EUW1-1.rofl', 1), imported('i2', 'EUW1-2.rofl', 2), imported('i3', null, 3, 1)]
  const out = mergeSessionGames(customs, [...s1, ...s2], 'team')

  it('3 imported + the 3 session-2 games, each game once (match id or scoreboard)', () => {
    expect(out.map((g) => g.id)).toEqual(['i1', 'i2', 'i3', 'session:d', 'session:e', 'session:f'])
  })
  it('an imported game without date takes its session game\'s date (so it counts in 30 j)', () => {
    expect(out[0].gameDate).toBe(new Date(NOW - 2 * DAY).toISOString())
    expect(out[2].gameDate).toBe(new Date(NOW - 2 * DAY).toISOString()) // matched on the scoreboard, length 1 s apart
  })
  it('an imported game with no session twin falls back to its import date', () => {
    const lone = mergeSessionGames([imported('x', null, 9)], [], 'team')
    expect(lone[0].gameDate).toBe(new Date(NOW - DAY).toISOString())
  })
  it('the session games are marked captured automatically, with their session, date and our result', () => {
    expect(out[3]).toMatchObject({ autoCaptured: true, source: 'session', sessionId: 'S2', gameType: 'scrim', win: true, durationSec: 1404, gameDate: new Date(NOW - DAY).toISOString() })
  })
  it('flex session games are not custom games; the type filter keeps one type; merging twice adds nothing', () => {
    expect(mergeSessionGames([], [session('g', 'S3', 7, 7, 1, 'flex')], 'team')).toEqual([])
    expect(mergeSessionGames([], s2, 'team', 'tournament')).toEqual([])
    expect(mergeSessionGames(out, [...s1, ...s2], 'team').length).toBe(6)
  })
})

describe('Stats collectives counts them (source scrim, 30 j)', () => {
  beforeEach(() => resetCollectiveStatsCacheForTests())
  const roster = 'abcde'.split('').map((c, i) => ({ id: `m${i}`, displayName: c, ign: c, role: 'TOP', puuid: P(c), region: 'EUW1' }))

  it('the imported and the auto-captured scrims are all in the 30 j window', async () => {
    const s = [session('a', 'S1', 1, 1, 2), session('d', 'S2', 4, 4, 1)]
    const res = await loadCollectiveStats('t', { source: 'scrim', period: '30d' }, {
      roster: async () => roster, listFlexIds: async () => [], bodies: async () => new Map(), reference: () => null, now: () => NOW,
      customs: async () => mergeSessionGames([imported('i1', 'EUW1-1.rofl', 1)], s, 't'),
    })
    expect(res.sources.scrim).toBe(2)
    expect(res.team.games).toBe(2)
  })

  it('a flex game of a team session counts as flex once, even when the flex lists missed it', async () => {
    const flex = session('g', 'S3', 7, 7, 1, 'flex')
    const listFlexIds = vi.fn(async () => [] as string[])
    const res = await loadCollectiveStats('t', { source: 'flex', period: '30d' }, {
      roster: async () => roster, listFlexIds, bodies: async () => new Map(), customs: async () => [], reference: () => null, now: () => NOW,
      sessions: async () => ({ members: [], games: [{ playedAt: flex.playedAt, source: 'flex', sessionId: 'S3', input: { id: 'g', matchId: flex.matchId, matchJson: flex.matchJson, ourTeamId: 100, timelineSummary: null } }] }),
    })
    expect(res.sources.flex).toBe(1)
  })
})

describe('deleting an auto-captured game', () => {
  it('deletes the team session game; nothing deleted (RLS) is FORBIDDEN', async () => {
    const { deleteSessionGame } = await import('../../src/lib/teamCustomGamesCore')
    const eq = vi.fn(() => ({ select: async () => ({ data: [{ id: 'g1' }], error: null }) }))
    const sb = { from: vi.fn(() => ({ delete: () => ({ eq }) })) } as never
    await deleteSessionGame(sb, 'session:g1')
    expect(eq).toHaveBeenCalledWith('id', 'g1')
    const none = { from: () => ({ delete: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) }) } as never
    await expect(deleteSessionGame(none, 'session:g2')).rejects.toThrow('FORBIDDEN')
  })
})
