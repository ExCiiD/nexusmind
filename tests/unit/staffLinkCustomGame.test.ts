/**
 * Bug 12/12 (beta.5): « il n'y a aucun bouton qui le permet ». The unplanned AscendTest scrim of 07/12 (3 custom games,
 * EUW1_8069377401 / _8069200342 / _8069299466) has freedom1021 on our side with a placeholder puuid read from the
 * client (« lcu-unknown-1 », 13 characters, numbered per game: « lcu-unknown-6 » in the next one, where
 * « lcu-unknown-1 » is an enemy). He was never « non inscrit », so no « Relier à… ». Shapes copied from production.
 */
import { describe, expect, it } from 'vitest'
import { buildHistoryGame } from '../../src/lib/teamSessionHistoryCore'
import { isRealPuuid, seenRiotIdKey, unknownSessionAccounts, unknownSheetRows } from '../../src/lib/staffLinkedAccountsCore'

const real = (c: string) => `${c}`.repeat(78).slice(0, 78)
const ROSTER = [
  { name: 'Njörd', tag: '6969', pos: 'JUNGLE', puuid: real('n') },
  { name: 'kzy', tag: '1101', pos: 'MIDDLE', puuid: real('k') },
  { name: 'AYURA', tag: '1012', pos: 'BOTTOM', puuid: real('a') },
  { name: '3XC', tag: 'AIGRI', pos: 'UTILITY', puuid: real('x') },
]
const ENEMIES = ['TitouxLaChancla', 'Ach', 'Amundra', 'Pinpoole', 'VivienlVuEm']
const POS = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

/** One custom game as stored: our side `ours`, freedom1021 top with placeholder `lcuOurs`, enemies numbered from `lcuEnemy`. */
function customGame(ours: 100 | 200, lcuOurs: string, lcuEnemyStart: number, start: number) {
  const theirs = ours === 100 ? 200 : 100
  const stat = { kills: 2, deaths: 2, assists: 4, totalMinionsKilled: 200, neutralMinionsKilled: 0, totalDamageDealtToChampions: 20000, goldEarned: 11000, visionScore: 30 }
  const participants = [
    { ...stat, puuid: lcuOurs, riotIdGameName: 'freedom1021', riotIdTagline: 'EUW', summonerName: '', teamId: ours, teamPosition: 'TOP', championName: 'Gragas', win: true },
    ...ROSTER.map((r) => ({ ...stat, puuid: r.puuid, riotIdGameName: r.name, riotIdTagline: r.tag, summonerName: '', teamId: ours, teamPosition: r.pos, championName: 'X', win: true })),
    ...ENEMIES.map((n, i) => ({ ...stat, puuid: `lcu-unknown-${lcuEnemyStart + i}`, riotIdGameName: n, riotIdTagline: 'EUW', summonerName: '', teamId: theirs, teamPosition: POS[i], championName: 'Y', win: false })),
  ]
  return { metadata: {}, info: { platformId: 'EUW1', queueId: 0, gameDuration: 2264, gameStartTimestamp: start, participants, teams: [{ teamId: ours, win: true }, { teamId: theirs, win: false }] } }
}
const MEMBERS = ROSTER.map((r, i) => ({ userId: `u${i}`, riotId: `${r.name}#${r.tag}`, displayName: r.name, puuid: r.puuid }))
const G1 = customGame(100, 'lcu-unknown-1', 6, 1_765_147_000_000)
const G3 = customGame(200, 'lcu-unknown-6', 1, 1_765_155_000_000)
const row = (id: string, json: unknown, ourTeamId: 100 | 200) => ({ id, matchId: `EUW1_${id}`, status: 'fetched' as const, matchJson: json, ourTeamId, enemyTeamName: null, timelineSummary: null })

describe('a placeholder puuid is no puuid', () => {
  it('lcu-unknown-N (13-14 characters) is not real; a Riot puuid is', () => {
    expect(isRealPuuid('lcu-unknown-1')).toBe(false)
    expect(isRealPuuid('lcu-unknown-10')).toBe(false)
    expect(isRealPuuid(real('n'))).toBe(true)
    expect(isRealPuuid(null)).toBe(false)
  })
})

describe('the session sheet: freedom1021 is « non inscrit » (Relier à…)', () => {
  it('is listed by his Riot ID, with no puuid and the game\'s platform', () => {
    const g = buildHistoryGame(row('g1', G1, 100), 1, MEMBERS)
    expect(g.stats).toBe('ready')
    expect(g.unknown).toEqual([{ key: 'freedom1021', puuid: null, gameName: 'freedom1021', tagLine: 'EUW', platform: 'EUW1' }])
    expect(g.players.map((p) => p.memberId).sort()).toEqual(['freedom1021', 'u0', 'u1', 'u2', 'u3'])
  })
  it('one row over the 3 games, with the roster as « déjà dans ces parties »', () => {
    const games = [buildHistoryGame(row('g1', G1, 100), 1, MEMBERS), buildHistoryGame(row('g3', G3, 200), 3, MEMBERS)]
    const rows = unknownSheetRows(games)
    expect([...rows.keys()]).toEqual(['freedom1021'])
    expect(rows.get('freedom1021')).toMatchObject({ puuid: null, tagLine: 'EUW', platform: 'EUW1', sessionGameId: 'g1' })
    expect([...rows.get('freedom1021')!.busyKeys].sort()).toEqual(['u0', 'u1', 'u2', 'u3'])
  })
  it('once linked (the server resolved freedom1021#EUW to his real puuid), his games count for the player', () => {
    // The verified staff link joins the player's accounts (linkedAccountsCore.listGroupLinkedAccounts): its real puuid
    // is not the placeholder, so the game name recognises him, in every game whatever its placeholder.
    const linked = [...MEMBERS, { userId: 'trial', riotId: null, displayName: 'Candidat', guestId: 'gst', accounts: [{ puuid: real('f'), gameName: 'freedom1021', tagLine: 'EUW' }] }]
    for (const [json, side] of [[G1, 100], [G3, 200]] as const) {
      const g = buildHistoryGame(row('g', json, side), 1, linked)
      expect(g.unknown).toBeUndefined()
      expect(g.players.find((p) => p.memberId === 'trial')?.gamesPlayed).toBe(1)
    }
  })
  it('the enemy who wears « lcu-unknown-1 » in game 3 is never taken for him', () => {
    const g = buildHistoryGame(row('g3', G3, 200), 3, MEMBERS)
    expect(g.unknown?.map((u) => u.gameName)).toEqual(['freedom1021'])
    expect(g.enemyPlayers.map((p) => p.displayName)).toContain('TitouxLaChancla')
  })
})

describe('« Repérés dans vos sessions » (Management, fiche d\'essai)', () => {
  const games = [
    { id: 'g1', matchId: 'EUW1_8069200342', ourTeamId: 100, matchJson: G1 },
    { id: 'g3', matchId: 'EUW1_8069299466', ourTeamId: 200, matchJson: G3 },
  ]
  const known = new Set(ROSTER.map((r) => r.puuid))
  it('freedom1021 once, keyed by his Riot ID, with his games, the date of the last one and the platform', () => {
    const out = unknownSessionAccounts(games, known)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ key: seenRiotIdKey('freedom1021', 'EUW'), puuid: null, gameName: 'freedom1021', tagLine: 'EUW', platform: 'EUW1', lastPlayedAt: 1_765_155_000_000 })
    expect(out[0].games.map((g) => g.sessionGameId)).toEqual(['g1', 'g3'])
  })
  it('a Riot ID the group already knows (a staff link, even pending) is not listed', () => {
    expect(unknownSessionAccounts(games, known, new Set(['freedom1021']))).toEqual([])
  })
})

describe('Cyber 12/12: the Riot ID match never takes a namesake', () => {
  const linked = [...MEMBERS, { userId: 'trial', riotId: null, displayName: 'Candidat', guestId: 'gst', accounts: [{ puuid: real('f'), gameName: 'freedom1021', tagLine: 'EUW' }] }]
  it('(a) a freedom1021 with another tag on our side stays « non inscrit »', () => {
    const json = customGame(100, 'lcu-unknown-1', 6, 1)
    json.info.participants[0].riotIdTagline = 'XYZ'
    const g = buildHistoryGame(row('g', json, 100), 1, linked)
    expect(g.players.some((p) => p.memberId === 'trial')).toBe(false)
    expect(g.unknown).toEqual([{ key: 'freedom1021', puuid: null, gameName: 'freedom1021', tagLine: 'XYZ', platform: 'EUW1' }])
  })
  it('(b) a placeholder puuid stored somewhere matches nobody by puuid', () => {
    const json = customGame(100, 'lcu-unknown-1', 6, 1)
    json.info.participants[0].riotIdGameName = 'Someone'
    const g = buildHistoryGame(row('g', json, 100), 1, [...MEMBERS, { userId: 'x', riotId: 'Other#EUW', displayName: 'Other', puuid: 'lcu-unknown-1' }])
    expect(g.players.some((p) => p.memberId === 'x')).toBe(false)
  })
  it('an enemy named like the linked account is never counted for him', () => {
    const json = customGame(100, 'lcu-unknown-1', 6, 1)
    json.info.participants[5].riotIdGameName = 'freedom1021'
    const g = buildHistoryGame(row('g', json, 100), 1, linked)
    expect(g.players.filter((p) => p.memberId === 'trial')).toHaveLength(1)
    expect(g.enemyPlayers.map((p) => p.displayName)).toContain('freedom1021')
  })
})

describe('Cyber 12/12: name and tag compared normalised (case, spaces, NFC)', () => {
  it('Njörd written decomposed in the game, with « 6969 » spaced and the account in NFC, is the same player', () => {
    const json = customGame(100, 'lcu-unknown-1', 6, 1)
    const nj = json.info.participants.find((p) => p.riotIdGameName === 'Njörd')!
    nj.puuid = 'lcu-unknown-3'
    nj.riotIdGameName = 'NJO\u0308RD'
    nj.riotIdTagline = ' 69 69'
    const g = buildHistoryGame(row('g', json, 100), 1, MEMBERS)
    expect(g.players.some((p) => p.memberId === 'u0')).toBe(true)
    expect(g.unknown?.map((u) => u.gameName)).toEqual(['freedom1021'])
  })
  it('isRealPuuid stays as strict as ^[A-Za-z0-9_-]{20,100}$', () => {
    expect(isRealPuuid('a'.repeat(19))).toBe(false)
    expect(isRealPuuid('a'.repeat(101))).toBe(false)
    expect(isRealPuuid('a'.repeat(77) + '!')).toBe(false)
    expect(isRealPuuid('a'.repeat(20))).toBe(true)
  })
})
