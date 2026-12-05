/**
 * The user's rulings of 05/12 on the engine review (docs/moteur/RAPPORT_REVUE_MOTEUR_05-12.md § 7.4):
 * 1. a full team on one or two players is a « catch », not a teamfight: the caught deaths read as isolated deaths, and
 *    the caught team is expected to answer across the map;
 * 2. a skirmish counts the lanes of either team;
 * 3. the prio reads the corner of the side lanes (rules v7);
 * 4. a ward's territory and stance are claimed only when the whole confidence disc agrees (ward reads v4).
 */
import { describe, expect, it } from 'vitest'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { LANE_LINE_RADIUS, laneOf, onLane } from '../../src/lib/microReview/geometry'
import { OBJECTIVE_RULES_SPEC } from '../../src/lib/microReview/objectiveRules'
import {
  SESSION_SHEET_SPEC, catchResponseOf, caughtOf, deathReads, fightReads, fightTypeOf, lineLevel, medianLineDepth,
} from '../../src/lib/microReview/sessionSheetRules'
import { WARD_READS_VERSION, wardReads } from '../../src/lib/microReview/wardReads'
import { buildLostFights } from '../../src/lib/teamCollectiveStatsCore'

type P = { x: number; y: number }
const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
/** Where each of the ten stands unless told otherwise: blue (1-5) in its bot-side jungle, red (6-10) in its own. */
const HOME: Record<number, P> = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, i < 5 ? { x: 7500, y: 3200 } : { x: 11500, y: 11000 }]))
const TOP_RIVER: P = { x: 4200, y: 10800 }
const DRAGON_PIT: P = { x: 9866, y: 4414 }

/** A 16-minute game with the ten players; `place(pid, min)` overrides a position, `events` go into their minute. */
function game(events: any[] = [], place: (pid: number, min: number) => P | null = () => null) {
  const frames: any[] = []
  for (let m = 0; m <= 16; m++) {
    const participantFrames: Record<string, any> = {}
    for (let id = 1; id <= 10; id++) {
      participantFrames[id] = { participantId: id, position: place(id, m) ?? HOME[id], minionsKilled: m * 6, jungleMinionsKilled: 0, xp: m * 400, totalGold: 500 + m * 350, level: Math.min(18, 1 + m) }
    }
    frames.push({ timestamp: m * 60_000, participantFrames, events: events.filter((e) => e.timestamp >= m * 60_000 && e.timestamp < (m + 1) * 60_000) })
  }
  const participants = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: ROLES[i % 5], puuid: `p${i + 1}`, win: i < 5 }))
  const match = { metadata: { matchId: 'RULINGS_1' }, info: { gameDuration: 960, queueId: 0, participants } }
  const timeline = { info: { frames } }
  return { match, timeline, tr: buildLedgerTrack(match, timeline)! }
}
const kill = (sec: number, killer: number, victim: number, assists: number[], position: P) =>
  ({ type: 'CHAMPION_KILL', timestamp: sec * 1000, killerId: killer, victimId: victim, assistingParticipantIds: assists, position, bounty: 300 })
const none = { objectives: [], plates: [] }

describe('1. catch: a full team on one or two players (05/12)', () => {
  it('the threshold is in the spec: five against two at most', () => {
    expect(SESSION_SHEET_SPEC.fights.teamfightFullTeam).toBe(5)
    expect(SESSION_SHEET_SPEC.fights.catchMaxCaught).toBe(2)
    expect(caughtOf(1, 5)).toBe('ours')
    expect(caughtOf(2, 5)).toBe('ours')
    expect(caughtOf(5, 2)).toBe('theirs')
    // Three caught is a 3 v 5: a teamfight. Four on one is not a full team: no catch.
    expect(caughtOf(3, 5)).toBeNull()
    expect(caughtOf(1, 4)).toBeNull()
    expect(fightTypeOf(1, 5, 1, 4, 1)).toBe('catch')
    expect(fightTypeOf(5, 2, 4, 1, 2)).toBe('catch')
    expect(fightTypeOf(3, 5, 3, 4, 3)).toBe('teamfight')
    expect(fightTypeOf(4, 5, 3, 4, 4)).toBe('teamfight')
    expect(fightTypeOf(5, 5, 4, 4, 1)).toBe('teamfight')
  })

  // Their five catch our top and our jungler in the top river at 10:10-10:14.
  const caughtUs = [kill(610, 6, 1, [7, 8, 9, 10], TOP_RIVER), kill(614, 7, 2, [6, 8, 9], { x: 4400, y: 10600 })]

  it('we get caught (5 v 2): a catch, never a lost teamfight, and both deaths read as isolated deaths', () => {
    const { tr } = game(caughtUs)
    const [f] = fightReads(tr, 100, none)
    expect(f).toMatchObject({ type: 'catch', caught: 'ours', fullTeam: 'theirs', kills: 0, deaths: 2, involvedOurs: 2, involvedTheirs: 5, status: 'lost' })
    // Two of ours dying together used to read « fight » (an ally of the victim was in it).
    const reads = deathReads(tr, 100)
    expect(reads.map((d) => [d.pid, d.read, d.caught])).toEqual([[1, 'alone', true], [2, 'alone', true]])
    // It is not listed among the lost teamfights / skirmishes: it is two isolated deaths.
    expect(buildLostFights({ fights: [f] } as any)).toEqual([])
  })

  it('caught with no answer across the map: a missed occasion', () => {
    const { tr } = game(caughtUs)
    const [f] = fightReads(tr, 100, none)
    expect(f.response).toEqual({ objective: false, towers: 0, plates: 0, kills: 0, camps: 0, answered: false })
  })

  it('caught at the top, our three others take the dragon and a bot plate: answered', () => {
    const answer = [
      { type: 'ELITE_MONSTER_KILL', timestamp: 640_000, killerId: 3, killerTeamId: 100, monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', position: DRAGON_PIT },
      // teamId = the team that lost the plate.
      { type: 'TURRET_PLATE_DESTROYED', timestamp: 655_000, killerId: 4, teamId: 200, laneType: 'BOT_LANE', position: { x: 13866, y: 4505 } },
    ]
    const { tr } = game([...caughtUs, ...answer])
    const [f] = fightReads(tr, 100, none)
    expect(f.type).toBe('catch')
    expect(f.response).toMatchObject({ objective: true, plates: 1, towers: 0, answered: true })
  })

  it('what is taken on the catch\'s own side, or after the window, is not an answer', () => {
    const topPlate = { type: 'TURRET_PLATE_DESTROYED', timestamp: 640_000, killerId: 4, teamId: 200, laneType: 'TOP_LANE', position: { x: 4318, y: 13875 } }
    const lateDragon = { type: 'ELITE_MONSTER_KILL', timestamp: (614 + SESSION_SHEET_SPEC.fights.lossWindowSec + 20) * 1000, killerId: 3, killerTeamId: 100, monsterType: 'DRAGON', position: DRAGON_PIT }
    const { tr } = game([...caughtUs, topPlate, lateDragon])
    expect(fightReads(tr, 100, none)[0].response!.answered).toBe(false)
    // The enemy's own takes never count for us.
    const theirs = { type: 'ELITE_MONSTER_KILL', timestamp: 640_000, killerId: 8, killerTeamId: 200, monsterType: 'DRAGON', position: DRAGON_PIT }
    expect(catchResponseOf(game([...caughtUs, theirs]).tr, 100, TOP_RIVER, 610_000, 704_000, [1, 2]).answered).toBe(false)
  })

  it('we catch (5 v 1): a catch for us too, and their answer is read the same way', () => {
    const { tr } = game([kill(610, 1, 6, [2, 3, 4, 5], TOP_RIVER)])
    const [f] = fightReads(tr, 100, none)
    expect(f).toMatchObject({ type: 'catch', caught: 'theirs', fullTeam: 'ours', kills: 1, deaths: 0, involvedOurs: 5, involvedTheirs: 1 })
    expect(f.response!.answered).toBe(false)
    // None of our deaths is touched, and the same fight from their side is them getting caught.
    expect(deathReads(tr, 100)).toEqual([])
    expect(fightReads(tr, 200, none)[0]).toMatchObject({ type: 'catch', caught: 'ours', fullTeam: 'theirs', deaths: 1 })
    expect(deathReads(tr, 200).map((d) => [d.pid, d.read, d.caught])).toEqual([[6, 'alone', true]])
  })

  it('five on three is a teamfight: the deaths keep their reading', () => {
    const { tr } = game([kill(610, 6, 1, [7, 8, 9, 10], TOP_RIVER), kill(613, 7, 2, [6, 8], { x: 4400, y: 10600 }), kill(616, 8, 3, [6, 9], { x: 4300, y: 10500 })])
    const [f] = fightReads(tr, 100, none)
    expect(f).toMatchObject({ type: 'teamfight', fullTeam: 'theirs', involvedOurs: 3 })
    expect(f.caught).toBeUndefined()
    expect(deathReads(tr, 100).every((d) => d.read === 'fight' && !d.caught)).toBe(true)
  })
})

describe('2. skirmish: two lanes of either team (05/12)', () => {
  it('our bot dived by their bot and their jungler is a skirmish', () => {
    // Ours: ADC + support (one lane). Theirs: ADC, support and jungler (two lanes).
    const { tr } = game([kill(500, 9, 4, [10, 7], { x: 12000, y: 2500 }), kill(503, 7, 5, [9], { x: 12100, y: 2600 })])
    const [f] = fightReads(tr, 100, none)
    expect(f).toMatchObject({ type: 'skirmish', lanes: ['bot'], lanesTheirs: ['bot', 'jungle'], deaths: 2, status: 'lost', lostBy: 'kills' })
    expect(buildLostFights({ fights: [f] } as any)).toHaveLength(1)
  })
  it('one lane against one lane stays « other »; so does a single kill', () => {
    expect(fightTypeOf(2, 2, 1, 1, 2)).toBe('other')
    expect(fightTypeOf(2, 3, 1, 2, 2)).toBe('skirmish')
    expect(fightTypeOf(3, 2, 2, 1, 2)).toBe('skirmish')
    expect(fightTypeOf(2, 3, 1, 2, 1)).toBe('other')
  })
})

describe('3. prio: the corner of the side lanes is the lane (rules v7)', () => {
  // 60 % of the way from the blue top T1 to the red one: on the lane, outside the corridor along the map edges.
  const corner: P = { x: 2983, y: 12501 }
  it('the corner is on the lane', () => {
    expect(laneOf(corner)).not.toBe('TOP')
    expect(onLane(corner, 'TOP')).toBe(true)
    expect(onLane({ x: 12180, y: 2770 }, 'BOT')).toBe(true)
    // The river in front of the Baron pit is not the top lane, and the corridor is still the lane.
    expect(onLane({ x: 5500, y: 9000 }, 'TOP')).toBe(false)
    expect(onLane({ x: 1500, y: 11000 }, 'TOP')).toBe(true)
    expect(LANE_LINE_RADIUS).toBe(1200)
  })
  it('a blue top laner standing there holds the line; the red one standing there does not', () => {
    const exact = { pos: corner, radius: 0, bound: 0, kind: 'anchored' as const, gapSec: 0 }
    expect(medianLineDepth(corner, 'TOP', 100)).toBeGreaterThan(0)
    expect(lineLevel(exact, 'TOP', 100)).toBe(3)
    expect(lineLevel(exact, 'TOP', 200)).toBe(0)
    // Estimated with a zone-precise radius: beyond, not proven.
    expect(lineLevel({ ...exact, radius: 3000, kind: 'between' }, 'TOP', 100)).toBe(2)
    expect(lineLevel(exact, 'MID', 100)).toBe(0)
  })
  it('the rules are version 7', () => {
    expect(OBJECTIVE_RULES_SPEC.version).toBe(7)
  })
})

describe('4. wards: territory and stance only when the whole disc agrees (ward reads v4)', () => {
  const ward = (sec: number, pid: number) => ({ type: 'WARD_PLACED', timestamp: sec * 1000, creatorId: pid, wardType: 'YELLOW_TRINKET' })
  const read = (pos: P, sec: number) => {
    const { match, timeline } = game([ward(sec, 3)], (id) => (id === 3 ? pos : null))
    return wardReads(match, timeline)![0]
  }
  it('an exact placer deep in the enemy jungle: offensive', () => {
    // On a snapshot: radius 0.
    expect(read({ x: 10500, y: 9000 }, 300)).toMatchObject({ precision: 'spot', territory: 'enemy', stance: 'offensive' })
  })
  it('known to the zone only, and the disc lies in one territory: still claimed', () => {
    // 10 s after a snapshot: a zone-precise radius. Deep in our own half, the whole disc is ours.
    const w = read({ x: 4000, y: 5500 }, 310)
    expect(w.precision).toBe('zone')
    expect(w).toMatchObject({ territory: 'own', stance: 'defensive' })
  })
  it('known to the zone only, and the disc crosses the river: nothing is claimed', () => {
    const w = read({ x: 7000, y: 6800 }, 310)
    expect(w.precision).toBe('zone')
    expect(w).toMatchObject({ territory: null, stance: 'uncertain', deep: null, bad: null })
  })
  it('the reads are version 4', () => {
    expect(WARD_READS_VERSION).toBe(4)
  })
})
