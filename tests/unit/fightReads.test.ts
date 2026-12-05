/**
 * Lost teamfights and skirmishes for « À revoir » (05/12, docs/notes/RAPPORT_FIGHTS_A_REVOIR_05-12.md, validated by the
 * user): grouping by time and distance, our lanes involved, one status per fight (kills, enemy plates, tie + enemy
 * objective), and « Fights non convertis » on the same grouping. Real cases: the anonymised soloQ game of the objective
 * rules tests (team 100 / team 200 seen from each side).
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack, type LedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { fightReads, fightTypeOf, fullTeamOf, type FightRead } from '../../src/lib/microReview/sessionSheetRules'
import { extractTeamTimeline, extractTimelinePlayers, hasObjectiveRules } from '../../src/lib/teamTimelineCore'
import { buildConversion, buildLostFights } from '../../src/lib/teamCollectiveStatsCore'

const match = (fixture as any).match
const timeline = (fixture as any).timeline
const teamOf = (pid: number) => match.info.participants.find((p: any) => p.participantId === pid)?.teamId ?? null

function readsFor(us: 100 | 200): { fights: FightRead[]; block: NonNullable<ReturnType<typeof extractTimelinePlayers>> } {
  const block = extractTimelinePlayers(timeline.info.frames, teamOf, us)!
  const fights = fightReads(buildLedgerTrack(match, timeline)!, us, { objectives: block.objectives ?? [], plates: block.plates ?? [] })
  return { fights, block }
}
const at = (fights: FightRead[], startSec: number) => fights.find((f) => Math.round(f.t0 / 1000) === startSec)

describe('fights of a real game (05/12)', () => {
  const blue = readsFor(100).fights
  const red = readsFor(200).fights

  it('a skirmish needs two of our lanes: bot + jungle won 3-1 at 2:56-3:11', () => {
    expect(at(blue, 176)).toMatchObject({ type: 'skirmish', lanes: ['bot', 'jungle'], kills: 3, deaths: 1, status: 'won', lostBy: null })
    // The same fight from the other side: lost on kills.
    expect(at(red, 176)).toMatchObject({ type: 'skirmish', kills: 1, deaths: 3, status: 'lost', lostBy: 'kills' })
  })

  it('support and ADC are one lane, bot; dived by their bot and their jungler it is a skirmish (05/12: lanes of either team)', () => {
    // 18:02, two deaths: one of our lanes, two of theirs. « Other » before the user's ruling, never listed.
    expect(at(blue, 1082)).toMatchObject({ type: 'skirmish', lanes: ['bot'], lanesTheirs: ['bot', 'jungle'], deaths: 2, status: 'lost' })
    expect(at(red, 1082)).toMatchObject({ type: 'skirmish', lanes: ['bot', 'jungle'], kills: 2, status: 'won' })
  })

  it('lost on kills (0-2 at 26:10), on plates after a 3-3 (12:12-12:44), on a tie then an enemy objective (8:04)', () => {
    expect(at(blue, 1570)).toMatchObject({ type: 'skirmish', kills: 0, deaths: 2, status: 'lost', lostBy: 'kills' })
    expect(at(blue, 732)).toMatchObject({ type: 'skirmish', kills: 3, deaths: 3, status: 'lost', lostBy: 'plates' })
    expect(at(blue, 732)!.enemyPlates).toBeGreaterThanOrEqual(2)
    expect(at(blue, 484)).toMatchObject({ type: 'skirmish', kills: 1, deaths: 1, status: 'lost', lostBy: 'objective', enemyObjective: true })
  })

  it('plates count past 14:00 (no cut-off, user choice 05/12)', () => {
    expect(blue.some((f) => f.lostBy === 'plates' && f.t1 > 14 * 60_000)).toBe(true)
  })

  it('two kills at the same time far apart are two fights (18:02 and 18:05 seen from red, 4 600 apart)', () => {
    const a = at(red, 1082)!, b = at(red, 1085)!
    expect(a).toBeTruthy(); expect(b).toBeTruthy()
    expect(a).not.toBe(b)
    expect(Math.hypot(a.x! - b.x!, a.y! - b.y!)).toBeGreaterThan(3000)
  })

  it('one status per fight: a fight lost by plates is never a won fight of « Fights non convertis »', () => {
    const { block } = readsFor(100)
    block.fights = blue
    const conv = buildConversion(block, 100)
    const lost = buildLostFights(block)!
    expect(conv.fightsWon).toBe(blue.filter((f) => f.status === 'won').length)
    for (const l of lost) expect(conv.items.some((i) => i.atSec === l.atSec)).toBe(false)
    // Only teamfights and skirmishes are listed, each with its reason.
    expect(lost.length).toBeGreaterThan(0)
    expect(lost.every((l) => (l.type === 'teamfight' || l.type === 'skirmish') && !!l.lostBy)).toBe(true)
    expect(lost.map((l) => l.startSec)).toEqual(expect.arrayContaining([484, 732, 1570]))
  })

  it('older summaries without the block: no lost fights (unknown), conversion on the old grouping', () => {
    const { block } = readsFor(100)
    expect(buildLostFights(block)).toBeNull()
    expect(buildConversion(block, 100).fightsWon).toBeGreaterThan(0)
  })
})

describe('teamfight: the 10 players involved', () => {
  it('kills, assists and players placed near a kill all count', () => {
    const parts = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][i % 5] }))
    const near = { x: 7000, y: 7000 }
    const tr = {
      parts, teamOf: (id: number) => (id <= 5 ? 100 : 200), roleOfId: (id: number) => parts[id - 1].teamPosition, deadAt: () => false,
      // Player 5 (our support) touches no kill but stands 900 away, precisely placed.
      posInfoAt: (id: number) => (id === 5 ? { pos: { x: near.x + 900, y: near.y }, radius: 300, bound: 300, kind: 'between', gapSec: 0 } : null),
      kills: [
        { timestamp: 1_500_000, killerId: 6, victimId: 1, assistingParticipantIds: [7, 8], position: near },
        { timestamp: 1_505_000, killerId: 2, victimId: 9, assistingParticipantIds: [3, 4], position: { x: 7400, y: 7200 } },
        { timestamp: 1_512_000, killerId: 10, victimId: 3, assistingParticipantIds: [], position: { x: 7600, y: 7300 } },
      ],
    } as unknown as LedgerTrack
    const [f] = fightReads(tr, 100, { objectives: [], plates: [] })
    expect(f).toMatchObject({ type: 'teamfight', involvedOurs: 5, involvedTheirs: 5, kills: 1, deaths: 2, status: 'lost', lostBy: 'kills' })
    expect(f.fullTeam).toBe('both')
    // The support proven away (7 000 from the kills, known to 1 000): 4 v 5, their team is complete, still a teamfight
    // (user, 05/12: « même en 4v5 »).
    const tr9 = { ...tr, posInfoAt: (id: number) => (id === 5 ? { pos: { x: near.x + 7000, y: near.y }, radius: 1000, bound: 1000, kind: 'between', gapSec: 10 } : null) } as unknown as LedgerTrack
    expect(fightReads(tr9, 100, { objectives: [], plates: [] })[0]).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', involvedOurs: 4, involvedTheirs: 5 })
  })

  it('05/12 review: an unsettled player is counted apart, and the type keeps its upper bound', () => {
    const parts = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][i % 5] }))
    const near = { x: 7000, y: 7000 }
    const kills = [
      { timestamp: 1_500_000, killerId: 6, victimId: 1, assistingParticipantIds: [7, 8], position: near },
      { timestamp: 1_505_000, killerId: 2, victimId: 9, assistingParticipantIds: [3, 4], position: { x: 7400, y: 7200 } },
      { timestamp: 1_512_000, killerId: 10, victimId: 3, assistingParticipantIds: [], position: { x: 7600, y: 7300 } },
    ]
    const base = { parts, teamOf: (id: number) => (id <= 5 ? 100 : 200), roleOfId: (id: number) => parts[id - 1].teamPosition, deadAt: () => false, kills }
    const est = (pos: { x: number; y: number }, radius: number) => ({ pos, radius, bound: radius, kind: 'between', gapSec: 10 })
    const read = (posOf5: ReturnType<typeof est> | null) =>
      fightReads({ ...base, posInfoAt: (id: number) => (id === 5 ? posOf5 : null) } as unknown as LedgerTrack, 100, { objectives: [], plates: [] })[0]

    // Our support 900 away but known only to 3 000: nothing settles it. It is counted apart; their five are proven.
    expect(read(est({ x: near.x + 900, y: near.y }, 3000))).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', typeMax: 'teamfight', involvedOurs: 4, maybeOurs: 1, maybeTheirs: 0 })
    // Known to 1 900 (under the 2 000 of the presence): proven near, a teamfight.
    expect(read(est({ x: near.x + 900, y: near.y }, 1900))).toMatchObject({ type: 'teamfight', fullTeam: 'both', typeMax: 'teamfight', involvedOurs: 5, maybeOurs: 0 })
    // Proven away (7 000 away, known to 1 000): not involved, not unsettled.
    expect(read(est({ x: near.x + 7000, y: near.y }, 1000))).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', involvedOurs: 4, maybeOurs: 0 })
    // No position at all: not settled either.
    expect(read(null)).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', maybeOurs: 1 })
    // The enemy lanes are kept (their top, jungle, mid, bot here).
    expect(read(null).lanesTheirs).toEqual(['bot', 'jungle', 'mid', 'top'])
  })

  it('05/12, the case the user gave (EUW1_8064663264, 25:46-25:59, « ils font du 4 pour 0 »): 4 + 5 proven, the 10th not settled', () => {
    // Our side is 200. Four kills on us in 13 s; their five are named by the kills, four of ours die, our fifth (the
    // top, late to the fight) is neither proven near nor proven away on the timeline alone.
    const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
    const parts = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5] }))
    const at = { x: 8900, y: 7300 }
    const tr = {
      parts, teamOf: (id: number) => (id <= 5 ? 100 : 200), roleOfId: (id: number) => parts[id - 1].teamPosition, deadAt: () => false, posInfoAt: () => null,
      kills: [
        { timestamp: 1_546_730, killerId: 1, victimId: 8, assistingParticipantIds: [2, 3], position: at },
        { timestamp: 1_549_000, killerId: 1, victimId: 9, assistingParticipantIds: [3, 4], position: { x: 9000, y: 7400 } },
        { timestamp: 1_554_000, killerId: 2, victimId: 7, assistingParticipantIds: [5], position: { x: 8800, y: 7200 } },
        { timestamp: 1_559_924, killerId: 1, victimId: 10, assistingParticipantIds: [3, 4, 5], position: { x: 8900, y: 7400 } },
      ],
    } as unknown as LedgerTrack
    const [f] = fightReads(tr, 200, { objectives: [], plates: [] })
    expect(f).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', kills: 0, deaths: 4, involvedOurs: 4, involvedTheirs: 5, maybeOurs: 1, status: 'lost', lostBy: 'kills' })
  })

  it('05/12, user definition: a teamfight is one team complete, 4 v 5 included', () => {
    expect(fullTeamOf(5, 5)).toBe('both')
    expect(fullTeamOf(4, 5)).toBe('theirs')
    expect(fullTeamOf(5, 3)).toBe('ours')
    // 4 v 4: nobody is complete, whatever the total.
    expect(fullTeamOf(4, 4)).toBeNull()
  })

  it('05/12: four of ours and four of theirs, the fifth of each unsettled, is a skirmish that may be a teamfight', () => {
    const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
    const parts = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5] }))
    const tr = {
      parts, teamOf: (id: number) => (id <= 5 ? 100 : 200), roleOfId: (id: number) => parts[id - 1].teamPosition, deadAt: () => false, posInfoAt: () => null,
      kills: [
        { timestamp: 1_500_000, killerId: 6, victimId: 1, assistingParticipantIds: [7, 8], position: { x: 7000, y: 7000 } },
        { timestamp: 1_505_000, killerId: 2, victimId: 9, assistingParticipantIds: [3, 4], position: { x: 7400, y: 7200 } },
      ],
    } as unknown as LedgerTrack
    const [f] = fightReads(tr, 100, { objectives: [], plates: [] })
    expect(f).toMatchObject({ type: 'skirmish', typeMax: 'teamfight', involvedOurs: 4, involvedTheirs: 4, maybeOurs: 1, maybeTheirs: 1 })
    expect(f.fullTeam).toBeUndefined()
  })

  it('05/12 review: the type from who is involved', () => {
    // (ours, theirs, our lanes, their lanes, kills)
    expect(fightTypeOf(5, 5, 4, 4, 1)).toBe('teamfight')
    expect(fightTypeOf(4, 5, 4, 4, 1)).toBe('teamfight')
    expect(fightTypeOf(4, 4, 2, 2, 2)).toBe('skirmish')
    expect(fightTypeOf(4, 4, 2, 2, 1)).toBe('other')
    // One of our lanes against two of theirs: a skirmish since 05/12. One lane against one: not.
    expect(fightTypeOf(2, 4, 1, 3, 4)).toBe('skirmish')
    expect(fightTypeOf(2, 2, 1, 1, 4)).toBe('other')
  })
})

describe('summary (05/12)', () => {
  it('the extraction stores the fights, and a summary without them is read again', () => {
    const v = extractTeamTimeline(match, timeline, { gameId: 'g1', matchId: 'EUW1_TEST', ourTeamId: 100 } as any)!
    expect(Array.isArray(v.players?.fights)).toBe(true)
    expect(v.players!.fights!.length).toBeGreaterThan(10)
    expect(hasObjectiveRules(v)).toBe(true)
    const older = { ...v, players: { ...v.players!, fights: undefined } }
    expect(hasObjectiveRules(older)).toBe(false)
  })
})
