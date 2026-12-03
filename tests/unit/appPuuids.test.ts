import { describe, it, expect } from 'vitest'
import { buildAppPuuids, splitRiotIdLoose } from '../../electron/main/appPuuids'
import { lcuGameToMatch, riotIdKey } from '../../electron/main/lcuCore'

const P = (c: string) => c.repeat(40)

/** A minimal client game: our 3XC#AIGRI (participant 6) and an opponent nobody knows (participant 1). */
const game = {
  gameId: 8062816778, platformId: 'EUW1', gameDuration: 2060, gameCreation: Date.UTC(2026, 11, 1, 20),
  teams: [{ teamId: 100, win: 'Win' }, { teamId: 200, win: 'Fail' }],
  participants: [
    { participantId: 1, teamId: 200, championId: 17, stats: { kills: 1, deaths: 2, assists: 3, win: false } },
    { participantId: 6, teamId: 100, championId: 102, stats: { kills: 7, deaths: 7, assists: 12, win: true } },
  ],
  participantIdentities: [
    { participantId: 1, player: { gameName: 'Ninzoo', tagLine: 'EUW', puuid: 'raw-client-1' } },
    { participantId: 6, player: { gameName: '3XC', tagLine: 'AIGRI', puuid: 'raw-client-6' } },
  ],
}
const champs = { 17: 'Teemo', 102: 'Shyvana' }

describe('known players for the LCU / replay rebuild (02/12, ExCiiD stamped lcu-unknown-6)', () => {
  it('a group member with a verified puuid is known even when this PC\'s roster row has none', () => {
    const rosters = [{ gameName: '3XC', tagLine: 'AIGRI', puuid: null }] // local team row without puuid
    const group = [{ ...splitRiotIdLoose('3XC#AIGRI'), puuid: P('x') }]
    const map = buildAppPuuids(rosters, group, [])
    const match = lcuGameToMatch(game, champs, map)
    expect(match.info.participants.find((p: any) => p.participantId === 6).puuid).toBe(P('x'))
    // Cyber M1 unchanged: a player unknown to us keeps the placeholder, never the client's raw puuid.
    expect(match.info.participants.find((p: any) => p.participantId === 1).puuid).toBe('lcu-unknown-1')
  })
  it('later sources win: this PC\'s own accounts over the group, the group over the local rosters', () => {
    const map = buildAppPuuids([{ gameName: '3XC', tagLine: 'AIGRI', puuid: P('r') }], [{ gameName: '3XC', tagLine: 'AIGRI', puuid: P('g') }], [{ gameName: '3xc', tagLine: 'aigri', puuid: P('o') }])
    expect(map.get(riotIdKey('3XC', 'AIGRI'))).toBe(P('o'))
    expect(buildAppPuuids([{ gameName: 'A', tagLine: 'EUW', puuid: P('r') }], [{ gameName: 'A', tagLine: 'EUW', puuid: P('g') }]).get(riotIdKey('A', 'EUW'))).toBe(P('g'))
  })
  it('splits a stored Riot ID on its last #', () => {
    expect(splitRiotIdLoose('Na#me#TAG')).toEqual({ gameName: 'Na#me', tagLine: 'TAG' })
    expect(splitRiotIdLoose(null)).toEqual({ gameName: null, tagLine: null })
  })
})
