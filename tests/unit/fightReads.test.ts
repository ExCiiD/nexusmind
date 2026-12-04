/**
 * Lost teamfights and skirmishes for « À revoir » (05/12, docs/notes/RAPPORT_FIGHTS_A_REVOIR_05-12.md, validated by the
 * user): grouping by time and distance, our lanes involved, one status per fight (kills, enemy plates, tie + enemy
 * objective), and « Fights non convertis » on the same grouping. Real cases: the anonymised soloQ game of the objective
 * rules tests (team 100 / team 200 seen from each side).
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack, type LedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { fightReads, type FightRead } from '../../src/lib/microReview/sessionSheetRules'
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

  it('support and ADC alone are one lane, bot: never a skirmish (2 deaths at 18:02)', () => {
    expect(at(blue, 1082)).toMatchObject({ type: 'other', lanes: ['bot'], deaths: 2, status: 'lost' })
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
    // Without the support placed near: 9 involved, a skirmish.
    const tr9 = { ...tr, posInfoAt: () => null } as unknown as LedgerTrack
    expect(fightReads(tr9, 100, { objectives: [], plates: [] })[0].type).toBe('skirmish')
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
