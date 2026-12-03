/**
 * 03/12 (bug AscendTest): a CUSTOM game's positions are deduced from what the players did, not from the League
 * client's guess. Real case, anonymised (players A-J): EUW1_8062676277, where the client read the top laner (TP, in top
 * lane) as « UTILITY » and the support (support item, in bot lane) as « TOP »; and EUW1_8062746185, where it swapped the
 * enemy top and mid. Spells, items, CS from the stored match; positions minutes 2-10 from the client's timeline.
 */
import { describe, it, expect } from 'vitest'
import { applyCustomPositions, inferCustomPositions, isCustomGame, zoneOf, type PositionFrame } from '../../src/lib/customPositionsCore'
import { lcuGameToMatch } from '../../electron/main/lcuCore'
import { buildMatchFromRofl, type RoflMetadata } from '../../electron/main/roflCore'
import { participantsFromRofl } from '../../electron/main/customGameImportCore'
import { repairStatements } from '../../scripts/repair-custom-positions'

type P = { participantId: number; teamId: number; champ: string; client: string; s: [number, number]; cs: number; jg: number; items: number[]; path: Array<[number, number]> }

/** The team that lost EUW1_8062676277 (ours): client positions in `client`. */
const GAME1: P[] = [
  { participantId: 6, teamId: 200, champ: 'Jax', client: 'UTILITY', s: [4, 12], cs: 198, jg: 0, items: [2031, 3157, 3146, 3111, 2510, 2055, 3340],
    path: [[2861, 13736], [2234, 12004], [2114, 11503], [14099, 14360], [2443, 13128], [7387, 13579], [1750, 12456], [1749, 11606], [6304, 13869]] },
  { participantId: 7, teamId: 200, champ: 'XinZhao', client: 'JUNGLE', s: [4, 11], cs: 18, jg: 179, items: [2055, 3748, 6333, 3047, 3082, 3071, 3364],
    path: [[10494, 8846], [2143, 12052], [13421, 11534], [7055, 9583], [9430, 5510], [10209, 6098], [10403, 8951], [2728, 9881], [4883, 8796]] },
  { participantId: 8, teamId: 200, champ: 'Smolder', client: 'MIDDLE', s: [12, 4], cs: 264, jg: 1, items: [1055, 3508, 3161, 3036, 3171, 0, 3363],
    path: [[7547, 7260], [14340, 14391], [7611, 8127], [7613, 7922], [8182, 7975], [7254, 7490], [7789, 7877], [3593, 9722], [11593, 11536]] },
  { participantId: 9, teamId: 200, champ: 'Ezreal', client: 'BOTTOM', s: [3, 4], cs: 189, jg: 0, items: [4628, 3042, 3508, 0, 0, 0, 3363],
    path: [[12863, 2318], [13337, 4955], [13419, 2475], [12465, 2122], [13924, 3817], [13182, 8185], [13017, 3502], [13805, 3546], [12487, 1399]] },
  { participantId: 10, teamId: 200, champ: 'Nautilus', client: 'TOP', s: [4, 7], cs: 29, jg: 0, items: [2525, 0, 3109, 3869, 0, 3047, 3364],
    path: [[12898, 1941], [12169, 1211], [13137, 2780], [12229, 4842], [12131, 4453], [12028, 4357], [13060, 3198], [14340, 14391], [11900, 1935]] },
]
/** The other team of EUW1_8062746185: the client swapped its top (Kayle) and mid (Sion). */
const GAME2: P[] = [
  { participantId: 6, teamId: 200, champ: 'Kayle', client: 'MIDDLE', s: [4, 12], cs: 200, jg: 10, items: [1055, 3115, 1058, 3009, 2510, 1058, 3340],
    path: [[3523, 13337], [3233, 13397], [2916, 12753], [14340, 14391], [4247, 13485], [2554, 12391], [2774, 12868], [3639, 13493], [4481, 13443]] },
  { participantId: 7, teamId: 200, champ: 'Diana', client: 'JUNGLE', s: [4, 11], cs: 15, jg: 216, items: [1082, 3157, 3047, 3147, 4633, 2510, 3364],
    path: [[3014, 12009], [12676, 6448], [7299, 12571], [13001, 11569], [9994, 4452], [2763, 11143], [9986, 9087], [7594, 3701], [9747, 13322]] },
  { participantId: 8, teamId: 200, champ: 'Sion', client: 'TOP', s: [12, 4], cs: 221, jg: 0, items: [3173, 2021, 3077, 2502, 6664, 1054, 3340],
    path: [[8197, 7636], [8100, 8127], [8220, 8155], [7564, 7376], [4835, 13122], [13803, 13295], [7618, 6624], [6295, 6461], [8410, 8467]] },
  { participantId: 9, teamId: 200, champ: 'Yasuo', client: 'BOTTOM', s: [3, 4], cs: 235, jg: 12, items: [1086, 3031, 3095, 3072, 1038, 2019, 3363],
    path: [[12647, 2152], [13217, 2795], [13572, 7817], [13236, 2588], [10078, 4502], [10762, 3443], [12946, 2389], [12855, 2529], [13698, 3677]] },
  { participantId: 10, teamId: 200, champ: 'Senna', client: 'UTILITY', s: [4, 7], cs: 31, jg: 0, items: [3877, 3009, 3071, 3094, 1038, 1018, 3364],
    path: [[12660, 1668], [12859, 3040], [13447, 2624], [13525, 8042], [10345, 4824], [11250, 3241], [12857, 1839], [12647, 2496], [13878, 11005]] },
]

const participant = (p: P) => ({
  participantId: p.participantId, teamId: p.teamId, championName: p.champ, teamPosition: p.client, individualPosition: p.client,
  summoner1Id: p.s[0], summoner2Id: p.s[1], totalMinionsKilled: p.cs, neutralMinionsKilled: p.jg,
  ...Object.fromEntries(p.items.map((it, i) => [`item${i}`, it])),
})
/** Frames 0-10 (one a minute), each player at its minute-n point (minutes 2-10). */
const frames = (ps: P[]): PositionFrame[] => Array.from({ length: 11 }, (_, minute) => ({
  participantFrames: Object.fromEntries(ps.filter(() => minute >= 2).map((p) => [String(p.participantId), { position: { x: p.path[minute - 2][0], y: p.path[minute - 2][1] } }])),
}))
const byId = (d: ReturnType<typeof inferCustomPositions>) => Object.fromEntries(d.map((x) => [x.participantId, x.position]))

describe('zoneOf', () => {
  it('reads the lanes, the jungle and the bases of the Rift', () => {
    expect(zoneOf(2025, 12671)).toBe('TOP')
    expect(zoneOf(7387, 13579)).toBe('TOP')
    expect(zoneOf(7547, 7260)).toBe('MIDDLE')
    expect(zoneOf(12863, 2318)).toBe('BOT')
    expect(zoneOf(13182, 8185)).toBe('BOT')
    expect(zoneOf(4514, 9356)).toBe('JUNGLE')
    expect(zoneOf(14340, 14391)).toBe('BASE')
    expect(zoneOf(565, 542)).toBe('BASE')
  })
})

describe('inferCustomPositions (real games)', () => {
  it('EUW1_8062676277: the top laner is TOP, the support UTILITY, with the lanes and the signals that decided', () => {
    const d = inferCustomPositions(GAME1.map(participant), frames(GAME1))
    expect(byId(d)).toEqual({ 6: 'TOP', 7: 'JUNGLE', 8: 'MIDDLE', 9: 'BOTTOM', 10: 'UTILITY' })
    expect(d.find((x) => x.participantId === 7)?.decidedBy[0]).toBe('smite')
    expect(d.find((x) => x.participantId === 6)?.decidedBy).toContain('lane')
    expect(d.find((x) => x.participantId === 10)?.decidedBy).toEqual(expect.arrayContaining(['lane', 'supportItem', 'lowCs']))
  })

  it('without a timeline (a replay, the repair): the support item and the CS place the bot lane, the roster role parts top and mid', () => {
    const roster: Record<number, string> = { 6: 'TOP', 8: 'MID' }
    const d = inferCustomPositions(GAME1.map(participant), null, (p) => roster[p.participantId])
    expect(byId(d)).toEqual({ 6: 'TOP', 7: 'JUNGLE', 8: 'MIDDLE', 9: 'BOTTOM', 10: 'UTILITY' })
    expect(d.find((x) => x.participantId === 6)?.decidedBy).toContain('roster')
    expect(d.find((x) => x.participantId === 10)?.decidedBy).toEqual(['supportItem', 'lowCs'])
  })

  it('no timeline, no roster (a replay of strangers): the support item, CS and spells still place them; the client guess only breaks ties', () => {
    const d = inferCustomPositions(GAME1.map(participant), null)
    expect(byId(d)).toEqual({ 6: 'TOP', 7: 'JUNGLE', 8: 'MIDDLE', 9: 'BOTTOM', 10: 'UTILITY' })
    // Two TP laners and nothing else to tell them apart: the client's guess decides, nothing more.
    const tie = inferCustomPositions(GAME2.map(participant), null)
    expect(byId(tie)).toMatchObject({ 6: 'MIDDLE', 8: 'TOP' })
    expect(tie.find((x) => x.participantId === 6)?.decidedBy).toContain('client')
  })

  it('EUW1_8062746185: the swapped top and mid are put back by where they were', () => {
    const d = inferCustomPositions(GAME2.map(participant), frames(GAME2))
    expect(byId(d)).toEqual({ 6: 'TOP', 7: 'JUNGLE', 8: 'MIDDLE', 9: 'BOTTOM', 10: 'UTILITY' })
  })

  it('a normal custom (5 v 5, clear signals) gives one role each, every role once per team', () => {
    const both = [...GAME1, ...GAME2.map((p) => ({ ...p, participantId: p.participantId - 5, teamId: 100 }))]
    const d = inferCustomPositions(both.map(participant), frames(both))
    for (const team of [100, 200]) {
      expect(d.filter((x) => x.teamId === team).map((x) => x.position).sort()).toEqual(['BOTTOM', 'JUNGLE', 'MIDDLE', 'TOP', 'UTILITY'])
    }
  })

  it('applyCustomPositions writes the three fields and the diagnosis', () => {
    const match = { metadata: {}, info: { participants: GAME1.map(participant) } } as any
    applyCustomPositions(match, frames(GAME1))
    const jax = match.info.participants[0]
    expect([jax.teamPosition, jax.individualPosition, jax.lane]).toEqual(['TOP', 'TOP', 'TOP'])
    expect(match.metadata.positionInference[0]).toMatchObject({ participantId: 6, position: 'TOP' })
  })
})

describe('the readers', () => {
  const lcuGame = (gameType: string) => ({
    gameId: 8062676277, platformId: 'EUW1', gameDuration: 1792, gameCreation: 1764700000000, gameType, queueId: gameType === 'CUSTOM_GAME' ? 3100 : 420,
    teams: [{ teamId: 100, win: 'Fail' }, { teamId: 200, win: 'Win' }],
    participantIdentities: GAME1.map((p) => ({ participantId: p.participantId - 5, player: { gameName: `P${p.participantId}`, tagLine: 'X' } })),
    participants: GAME1.map((p) => ({
      participantId: p.participantId - 5, teamId: 100, championId: p.participantId,
      spell1Id: p.s[0], spell2Id: p.s[1],
      stats: { win: false, totalMinionsKilled: p.cs, neutralMinionsKilled: p.jg, ...Object.fromEntries(p.items.map((it, i) => [`item${i}`, it])) },
      timeline: { lane: p.client === 'UTILITY' ? 'BOTTOM' : p.client, role: p.client === 'UTILITY' ? 'DUO_SUPPORT' : 'SOLO' },
    })),
  })
  const keys = Object.fromEntries(GAME1.map((p) => [p.participantId, p.champ]))

  it('LCU, custom game: the client lane / role is not trusted', () => {
    const m = lcuGameToMatch(lcuGame('CUSTOM_GAME'), keys)
    expect(isCustomGame(m)).toBe(true)
    expect(m.info.participants.map((p: any) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    expect(m.metadata.positionInference).toHaveLength(5)
  })

  it('LCU, a Riot-queued game: the positions given are kept (no regression)', () => {
    const m = lcuGameToMatch(lcuGame('MATCHED_GAME'), keys)
    expect(m.info.participants.map((p: any) => p.teamPosition)).toEqual(['UTILITY', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'TOP'])
    expect(m.metadata.positionInference).toBeUndefined()
  })

  const meta: RoflMetadata = {
    gameLengthMs: 1792_000,
    players: GAME1.map((p) => ({
      puuid: null, riotIdGameName: `P${p.participantId}`, riotIdTagline: 'X', championName: p.champ, teamId: 200 as const, win: true,
      teamPosition: p.client, individualPosition: p.client,
      stats: { summoner1Id: p.s[0], summoner2Id: p.s[1], totalMinionsKilled: p.cs, neutralMinionsKilled: p.jg, ...Object.fromEntries(p.items.map((it, i) => [`item${i}`, it])) },
    })),
  }
  const roster = (g: string | null) => ({ P6: 'TOP', P8: 'MID' } as Record<string, string>)[g ?? '']

  it('.rofl, custom: deduced (roster role last); a ranked replay keeps TEAM_POSITION', () => {
    const custom = buildMatchFromRofl({ matchId: 'EUW1_8062676277', gameVersion: '16.23', meta, gameEndAt: new Date(), queueType: 'custom', rosterRoleOf: roster })
    expect(custom.info.participants.map((p: any) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    const ranked = buildMatchFromRofl({ matchId: 'EUW1_8062676277', gameVersion: '16.23', meta, gameEndAt: new Date(), queueType: 'soloq' })
    expect(ranked.info.participants.map((p: any) => p.teamPosition)).toEqual(['UTILITY', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'TOP'])
  })

  it('a scrim replay imported as a custom game gets the deduced positions', () => {
    expect(participantsFromRofl(meta, roster).map((p) => p.teamPosition)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
  })
})

describe('the repair script (scripts/repair-custom-positions.ts)', () => {
  const players = GAME1.map((p, i) => ({ i, pid: p.participantId, teamId: p.teamId, name: `P${p.participantId}`, tag: 'X', pos: p.client, s1: p.s[0], s2: p.s[1], cs: p.cs, jg: p.jg, items: p.items }))
  const path = Object.fromEntries(GAME1.map((p) => [String(p.participantId), { x: p.path.map((q) => q[0]), y: p.path.map((q) => q[1]) }]))

  it('updates only the changed players, guarded by their current value, with the diagnosis', () => {
    const sql = repairStatements([{ kind: 'session', id: 'g1', matchId: 'EUW1_1', players, path }], { 'P6#X': 'TOP' }).join('\n')
    expect(sql).toContain(`'{info,participants,0,teamPosition}', to_jsonb('TOP'::text)`)
    expect(sql).toContain(`'{info,participants,4,individualPosition}', to_jsonb('UTILITY'::text)`)
    expect(sql).toContain(`coalesce(match_json->'info'->'participants'->0->>'teamPosition', '') = 'UTILITY'`)
    expect(sql).toContain(`'{metadata,positionInference}'`)
    expect(sql).not.toContain(`'{info,participants,1,teamPosition}'`) // the jungler was right
    expect((sql.match(/^update /gm) ?? []).length).toBe(1)
  })

  it('a game already right gives no statement', () => {
    const right = players.map((p, i) => ({ ...p, pos: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][i] }))
    expect(repairStatements([{ kind: 'custom', id: 'c1', matchId: 'x.rofl', players: right, path }], {}).join('\n')).toContain('no change')
  })
})
