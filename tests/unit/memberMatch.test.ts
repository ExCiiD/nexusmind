import { describe, it, expect } from 'vitest'
import { isPlaceholderPuuid, memberMatcher } from '../../src/lib/memberMatch'
import { collectiveStats, type CollectiveMember, type DatedMatch } from '../../src/lib/collectiveStatsCore'
import { aggregateMatchLike } from '../../src/lib/scoutingCore'
import { linkedAccountsOf } from '../../electron/main/ipc/collectiveStats.ipc'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 2, 12)
const P = (c: string) => c.repeat(40)

// AscendTest, 02/12: ExCiiD plays on 3XC#AIGRI (in game « 3XC »), linked accounts XCXCXC#3XC, SECRET#501, Kayakoo#BEME.
const excid: CollectiveMember = {
  id: 'm-top', displayName: 'ExCiiD', ign: '3XC', tagLine: 'AIGRI', role: 'TOP', puuid: P('x'),
  accounts: [{ puuid: P('y'), gameName: 'XCXCXC', tagLine: '3XC' }, { puuid: P('s'), gameName: 'SECRET', tagLine: '501' }, { puuid: P('k'), gameName: 'Kayakoo', tagLine: 'BEME' }],
}
const others: CollectiveMember[] = ['Njord', 'kzy', 'AYURA', 'Sxynix'].map((n, i) => ({ id: `m${i}`, displayName: n, ign: n, tagLine: 'EUW', role: 'MID', puuid: P(String(i)) }))
const roster = [excid, ...others]

const stat = { win: true, kills: 3, deaths: 2, assists: 5, totalMinionsKilled: 150, neutralMinionsKilled: 0, goldEarned: 10000, totalDamageDealtToChampions: 15000, totalDamageTaken: 12000, visionScore: 20, wardsPlaced: 8, wardsKilled: 2, champExperience: 12000 }
const enemies = Array.from({ length: 5 }, (_, i) => ({ ...stat, win: false, teamId: 200, teamPosition: 'TOP', championName: 'X', puuid: P('e' + i), riotIdGameName: `Enemy${i}`, riotIdTagline: 'EUW' }))

/** A .rofl / CSV import: players by in-game name only, no puuid. */
function imported(daysAgo: number): DatedMatch {
  return {
    durationSec: 1800, playedAt: NOW - daysAgo * DAY, source: 'scrim',
    participants: [
      { ...stat, teamId: 100, teamPosition: 'TOP', championName: 'Olaf', playerName: '3XC' },
      ...others.map((o) => ({ ...stat, teamId: 100, teamPosition: 'MIDDLE', championName: 'Y', playerName: o.ign })),
      ...enemies.map(({ puuid: _p, riotIdGameName, ...e }) => ({ ...e, playerName: riotIdGameName })),
    ],
  }
}
/** An LCU-captured game: Riot shape, the capturing PC did not know ExCiiD's puuid (lcu-unknown-6). */
function lcu(daysAgo: number): DatedMatch {
  return {
    durationSec: 1800, playedAt: NOW - daysAgo * DAY, source: 'scrim',
    participants: [
      { ...stat, teamId: 100, teamPosition: 'TOP', championName: 'Teemo', puuid: 'lcu-unknown-6', riotIdGameName: '3XC', riotIdTagline: 'AIGRI' },
      ...others.map((o) => ({ ...stat, teamId: 100, teamPosition: 'MIDDLE', championName: 'Y', puuid: o.puuid, riotIdGameName: o.ign, riotIdTagline: 'EUW' })),
      ...enemies,
    ],
  }
}

describe('memberMatcher: every account, every source', () => {
  const match = memberMatcher(roster)
  it('puuid of the main or of any linked account', () => {
    expect(match({ puuid: P('x') })).toBe(excid)
    expect(match({ puuid: P('k') })).toBe(excid)
  })
  it('a placeholder puuid identifies nobody: the Riot ID decides (the 3 missing LCU games)', () => {
    expect(isPlaceholderPuuid('lcu-unknown-6') && isPlaceholderPuuid('rofl-unknown-2')).toBe(true)
    expect(match({ puuid: 'lcu-unknown-6', riotIdGameName: '3XC', riotIdTagline: 'AIGRI' })).toBe(excid)
    expect(match({ puuid: 'lcu-unknown-1', riotIdGameName: 'Kayakoo', riotIdTagline: 'BEME' })).toBe(excid)
  })
  it('an import by in-game name, IGN, a linked account name or the display name', () => {
    expect(match({ playerName: '3XC' })).toBe(excid)
    expect(match({ playerName: 'xcxcxc' })).toBe(excid)
    expect(match({ playerName: 'ExCiiD' })).toBe(excid)
  })
  it('never a guess: another tag on the same name, or a name two members share', () => {
    expect(match({ puuid: P('q'), riotIdGameName: '3XC', riotIdTagline: 'EUW' })).toBeUndefined()
    const twins = memberMatcher([{ ign: 'Same', displayName: 'A' }, { ign: 'Same', displayName: 'B' }])
    expect(twins({ playerName: 'same' })).toBeUndefined()
  })
})

describe('ExCiiD in Stats collectives (scrim, 30 j): 6 games, not 3', () => {
  const games = [imported(2), imported(2), imported(2), lcu(1), lcu(1), lcu(1)]
  it('aggregateMatchLike counts him in the 3 imports and the 3 LCU games', () => {
    const agg = aggregateMatchLike({ id: 't', members: roster }, games) as { players: Array<{ memberId: string; gamesPlayed: number }> }
    expect(agg.players.find((p) => p.memberId === 'm-top')?.gamesPlayed).toBe(6)
  })
  it('the Lot 13 table too', () => {
    const res = collectiveStats(roster, games, { source: 'scrim', period: '30d', minTogether: 1, now: NOW })
    expect(res.players.find((p) => p.memberId === 'm-top')?.gamesPlayed).toBe(6)
    expect(res.players.find((p) => p.memberId === 'm0')?.gamesPlayed).toBe(6)
  })
})

describe('desktop: this PC\'s linked accounts complete the signed-in player\'s row only', () => {
  const linked = [{ puuid: P('x'), gameName: '3XC', tagLine: 'AIGRI' }, { puuid: P('k'), gameName: 'Kayakoo', tagLine: 'BEME' }]
  it('the row that is one of them gets all of them; another row none', () => {
    expect(linkedAccountsOf(linked, { puuid: P('x') })).toHaveLength(2)
    expect(linkedAccountsOf(linked, { puuid: null, ign: '3xc', tagLine: 'aigri' })).toHaveLength(2)
    expect(linkedAccountsOf(linked, { puuid: P('0'), ign: 'Njord', tagLine: 'EUW' })).toEqual([])
  })
})
