/**
 * 03/12 · local repair of the custom games stored before the position inference (Chief: two custom games of 01/12
 * read « UNKNOWN » in the local History). The cached body of a custom game gets the deduced positions, the PC
 * player's role follows; a ranked body is never touched; a second run changes nothing.
 */
import { describe, it, expect } from 'vitest'
import { ownRole, repairCustomBody } from '../../electron/main/customPositionsRepairCore'

/** One side: top (TP, lane CS), jungle (smite, camps), mid, bot, support (support item, low CS). */
function side(teamId: 100 | 200, first: number, client: string[], puuids: string[]) {
  const champs = ['Ambessa', 'Pantheon', 'Taliyah', 'Sivir', 'Thresh']
  return champs.map((champ, k) => ({
    participantId: first + k, teamId, puuid: puuids[k], riotIdGameName: `P${first + k}`, riotIdTagline: 'EUW', championName: champ,
    teamPosition: client[k], individualPosition: client[k], lane: client[k],
    summoner1Id: 4, summoner2Id: [12, 11, 14, 7, 3][k],
    totalMinionsKilled: [278, 17, 321, 322, 37][k], neutralMinionsKilled: [9, 210, 8, 4, 2][k],
    item0: k === 4 ? 3877 : 1055,
  }))
}
function customBody(client: string[], dataVersion = 'lcu') {
  return {
    metadata: { dataVersion, matchId: 'EUW1_8061870769' },
    info: {
      gameType: 'CUSTOM_GAME', queueId: 0,
      participants: [...side(100, 1, client, ['me', 'b', 'c', 'd', 'e']), ...side(200, 6, ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'], ['f', 'g', 'h', 'i', 'j'])],
    },
  }
}

describe('local repair of custom positions', () => {
  it('a custom body read with empty positions: deduced again, the PC player gets a real role', () => {
    const body = customBody(['', 'JUNGLE', 'MIDDLE', '', 'UTILITY'])
    expect(ownRole(body, ['me'])).toBe('UNKNOWN')
    const res = repairCustomBody(body, null)
    expect(res.changed).toBe(true)
    expect(res.match.info.participants.slice(0, 5).map((p: any) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    expect(res.match.info.participants[0].individualPosition).toBe('TOP')
    expect(ownRole(res.match, ['me'])).toBe('TOP')
    // The input is not modified (the IO part saves the returned copy).
    expect(body.info.participants[0].teamPosition).toBe('')
  })

  it('a second run changes nothing (idempotent)', () => {
    const once = repairCustomBody(customBody(['UTILITY', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'TOP']), null)
    expect(once.changed).toBe(true)
    const twice = repairCustomBody(once.match, null)
    expect(twice.changed).toBe(false)
    expect(twice.match).toBe(once.match)
  })

  it('positions already right: the body comes back as it is', () => {
    const body = customBody(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    const res = repairCustomBody(body, null)
    expect(res.changed).toBe(false)
    expect(res.match).toBe(body)
  })

  it('a ranked or normal body is never touched, even with empty positions', () => {
    const ranked = customBody(['', '', '', '', ''])
    ranked.info.gameType = 'MATCHED_GAME'
    ranked.info.queueId = 420
    ranked.metadata.dataVersion = '2'
    const res = repairCustomBody(ranked, null)
    expect(res.changed).toBe(false)
    expect(res.match).toBe(ranked)
  })

  it('the roster role breaks a tie the game cannot (same rule as the capture)', () => {
    // Two look-alike solo laners on side 100: the roster says which one is top.
    const body = customBody(['', 'JUNGLE', '', 'BOTTOM', 'UTILITY'])
    body.info.participants[2].totalMinionsKilled = 278
    body.info.participants[2].summoner2Id = 12
    const roles = new Map([['P3#EUW', 'TOP'], ['P1#EUW', 'MID']])
    const res = repairCustomBody(body, null, (p) => roles.get(`${p.riotIdGameName}#${p.riotIdTagline}`))
    expect(res.match.info.participants[2].teamPosition).toBe('TOP')
    expect(res.match.info.participants[0].teamPosition).toBe('MIDDLE')
  })

  it('no account of the PC in the game: no role to write', () => {
    expect(ownRole(customBody(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']), ['someone-else'])).toBeNull()
  })
})
