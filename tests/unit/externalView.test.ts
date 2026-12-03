import { describe, expect, it } from 'vitest'
import { bandOf, byRole, decisive, followedColumns, gameRows, perGame, recognised, riotKeyOf, seriesScore, sheetPlayers, sideKeys, teamTagOf } from '../../src/pages/External/externalView'
import type { ExternalPlayer, ExternalSeriesView } from '../../src/lib/externalRofl'
import type { SessionCollective } from '../../src/lib/teamCollectiveStatsCore'
import type { PlayerSessionStats } from '../../src/lib/playerSessionStatsCore'

const ROLES = ['UTILITY', 'TOP', 'BOTTOM', 'JUNGLE', 'MIDDLE']
const player = (name: string, tag: string, teamId: 100 | 200, role: string, win: boolean, s: Partial<Record<string, number>> = {}): ExternalPlayer => ({
  puuid: null, riotIdGameName: name, riotIdTagline: tag, championName: `${name}Champ`, teamId, win, teamPosition: role, individualPosition: role,
  stats: { kills: 2, deaths: 1, assists: 3, totalMinionsKilled: 200, neutralMinionsKilled: 10, goldEarned: 10_000, inhibitorKills: 0, ...s } as Record<string, number>,
})
const side = (tag: string, teamId: 100 | 200, win: boolean) => ROLES.map((r, i) => player(`${tag}${i}`, tag, teamId, r, win))

function view(): ExternalSeriesView {
  return {
    id: 's', name: 'Nexus Cup · finale', followedRiotIds: side('AEG', 100, true).map((p) => riotKeyOf(p)!),
    games: [
      { id: 'g2', position: 2, matchId: null, gameVersion: '16.23.1.2', gameLengthMs: 30 * 60_000, fileDate: null, ourTeamId: 200, players: [...side('NOV', 100, true), ...side('AEG', 200, false)] },
      { id: 'g1', position: 1, matchId: 'EUW1_1', gameVersion: '16.23.1.2', gameLengthMs: 20 * 60_000, fileDate: '2026-12-02T19:04:00Z', ourTeamId: 100, players: [...side('AEG', 100, true), ...side('NOV', 200, false)] },
      { id: 'g3', position: 3, matchId: null, gameVersion: '16.23.1.2', gameLengthMs: 25 * 60_000, fileDate: null, ourTeamId: null, players: [...side('SUB', 100, true), ...side('NOV', 200, false)] },
    ],
    sheet: { team: null, players: [], opponent: { team: null, players: [] } }, createdAt: '2026-12-02T20:00:00Z',
  }
}

describe('Lot 21 · external series', () => {
  it('orders the games by position, reads the side, the win and the players in the order of the roles', () => {
    const rows = gameRows(view())
    expect(rows.map((r) => [r.id, r.index, r.side, r.win, r.patch])).toEqual([['g1', 1, 100, true, '16.23'], ['g2', 2, 200, false, '16.23'], ['g3', 3, null, null, '16.23']])
    expect(rows[0].ours.map((p) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    expect(rows[2].ours).toEqual([])
    expect(seriesScore(rows)).toEqual({ wins: 1, losses: 1, unknown: 1 })
  })

  it('names a team by the tag most of its players share, and counts the followed players found in a game', () => {
    const v = view()
    expect(teamTagOf(side('AEG', 100, true))).toBe('AEG')
    expect(teamTagOf([player('a', 'X', 100, 'TOP', true), player('b', 'Y', 100, 'MIDDLE', true)])).toBeNull()
    expect(recognised(v.games[0].players, v.followedRiotIds)).toEqual({ side: 200, found: 5 })
    expect(recognised(v.games[2].players, v.followedRiotIds).found).toBe(0)
    expect(sideKeys(v.games[1].players, 200)).toHaveLength(5)
    expect(riotKeyOf({ riotIdGameName: 'Brak ', riotIdTagline: 'AEG' })).toBe('brak#aeg')
  })

  it('sums the replay counters per team and takes drakes, barons and towers from the engine', () => {
    const rows = gameRows(view())
    const team = { objectives: { dragons: { ours: 3, theirs: 1 }, baron: { ours: 1, theirs: 0 }, towers: { ours: 9, theirs: 4 } },
      games: [{ gameIndex: 1, objectives: { dragons: { ours: 2, theirs: 0 }, baron: { ours: 1, theirs: 0 }, towers: { ours: 6, theirs: 1 } } }] } as unknown as SessionCollective
    const all = bandOf(rows, team)
    expect(all.games).toBe(2)
    expect(all.ours).toMatchObject({ kills: 20, dragons: 3, barons: 1, towers: 9, inhibitors: 0 })
    expect(all.ours.goldPerMin).toBeCloseTo(100_000 / 50)
    expect(all.ours.csPerMin).toBeCloseTo(2100 / 50)
    const g1 = bandOf(rows, team, 1)
    expect(g1).toMatchObject({ games: 1, ours: { dragons: 2, towers: 6 }, theirs: { dragons: 0, towers: 1 } })
    expect(bandOf(rows, null).ours.dragons).toBeNull()
  })

  it('lists « Par partie » per followed player and keeps the engine players in the order of the roles', () => {
    const rows = gameRows(view())
    const cols = followedColumns(rows, view().followedRiotIds)
    expect(cols.map((c) => c.name)).toEqual(['AEG1', 'AEG3', 'AEG4', 'AEG2', 'AEG0'])
    expect(perGame(rows, cols[0].key)).toEqual([{ index: 1, champion: 'AEG1Champ', k: 2, d: 1, a: 3 }, { index: 2, champion: 'AEG1Champ', k: 2, d: 1, a: 3 }, null])
    const p = (role: string, kda: number) => ({ role, total: { base: { averages: { kda } } } }) as unknown as PlayerSessionStats
    expect(sheetPlayers([p('SUPPORT', 1), p('TOP', 2), p('ADC', 3)]).map((x) => x.role)).toEqual(['TOP', 'ADC', 'SUPPORT'])
    expect(decisive([p('SUPPORT', 1), p('ADC', 8.5)])?.role).toBe('ADC')
    expect(byRole([])).toEqual([])
  })
})
