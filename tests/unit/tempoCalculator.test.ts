/**
 * Tempo calculator (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md): the selection the user validated (§ 7.5) — time dead,
 * dead tempo, forced resets, presence at the objectives, the jungler against the opposing one, the zones before 14:00
 * (exact snapshots without a minimap), the productive share late, the backs before a spawn — on synthetic games and on
 * the real game of the objective-rules fixture.
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { zoneOf } from '../../src/lib/microReview/geometry'
import {
  ACTIVITY_CLASSES, MEASURE_KIND, TEMPO_MEASURES, TEMPO_SPEC, averageActivity, averageMeasure, epicSpawns, measureOf, ownLaneOf, probeZone,
  rewardEvents, stillAt, tempoOfGame, tempoZoneOf, zonePredicate, type TempoGame,
} from '../../src/lib/microReview/tempoCalculator'
import { deadStretchRows, spawnRecallRows, tempoSelection, type TempoFigureGame } from '../../src/lib/microReview/tempoFigures'

type P = { x: number; y: number }
const TOP_LANE: P = { x: 1500, y: 11000 }
const RIVER: P = { x: 5500, y: 9000 }
const ENEMY_TOP: P = { x: 1500, y: 11500 }
const BARON_PIT: P = { x: 5007, y: 10471 }

/** A 12-minute game, 2 players (1 = blue, 6 = red, same role); `at(min)` gives player 1's place and gains in each minute. */
function game(at: (min: number) => { pos: P; cs: number; xp: number; jg?: number }, events: any[] = [], role = 'TOP') {
  const frames: any[] = []
  let cs = 0, xp = 0, jg = 0, cs6 = 0
  for (let m = 0; m <= 12; m++) {
    const s = at(m)
    if (m > 0) { cs += s.cs; xp += s.xp; jg += s.jg ?? 0; cs6 += 8 }
    frames.push({
      timestamp: m * 60_000,
      participantFrames: {
        1: { participantId: 1, position: s.pos, minionsKilled: cs, jungleMinionsKilled: jg, xp, totalGold: 500 + m * 300, level: 1 + Math.floor(m / 2) },
        6: { participantId: 6, position: ENEMY_TOP, minionsKilled: role === 'JUNGLE' ? 0 : cs6, jungleMinionsKilled: role === 'JUNGLE' ? m * 4 : 0, xp: m * 400, totalGold: 500 + m * 300, level: 1 + Math.floor(m / 2) },
      },
      events: events.filter((e) => e.timestamp >= m * 60_000 && e.timestamp < (m + 1) * 60_000),
    })
  }
  const match = { metadata: { matchId: 'TEST_1' }, info: { gameDuration: 720, participants: [
    { participantId: 1, teamId: 100, teamPosition: role, puuid: 'me' },
    { participantId: 6, teamId: 200, teamPosition: role, puuid: 'them' },
  ] } }
  return buildLedgerTrack(match, { info: { frames } })!
}

const farming = (events: any[] = [], role = 'TOP') => game(() => ({ pos: TOP_LANE, cs: 8, xp: 400 }), events, role)
/** Farms top, stands in the river from 5:00 to 8:00 with no CS nor XP, farms top again from 9:00. */
const riverWait = (events: any[] = [], role = 'TOP') => game((m) => (m >= 5 && m <= 8 ? { pos: RIVER, cs: m === 5 ? 8 : 0, xp: m === 5 ? 400 : 0 } : { pos: TOP_LANE, cs: 8, xp: 400 }), events, role)

describe('tempo calculator: zones, probes, events', () => {
  it('maps roles to their lane; the jungler has none', () => {
    expect(ownLaneOf('TOP')).toBe('top-lane')
    expect(ownLaneOf('MIDDLE')).toBe('mid-lane')
    expect(ownLaneOf('BOTTOM')).toBe('bot-lane')
    expect(ownLaneOf('UTILITY')).toBe('bot-lane')
    expect(ownLaneOf('JUNGLE')).toBeNull()
    expect(ownLaneOf('')).toBeNull()
  })
  it('zones by role (§ 7.5): river and enemy jungle for jungler and support, out of lane for the laners', () => {
    expect(zonePredicate('river', 'TOP')).toBeNull()
    expect(zonePredicate('enemyJungle', 'MIDDLE')).toBeNull()
    expect(zonePredicate('river', 'JUNGLE')!('top-river')).toBe(true)
    expect(zonePredicate('enemyJungle', 'UTILITY')!('enemy-jungle')).toBe(true)
    expect(zonePredicate('offLane', 'JUNGLE')).toBeNull()
    const off = zonePredicate('offLane', 'TOP')!
    expect(off('top-lane')).toBe(false)
    expect(off('own-base')).toBe(false)
    expect(off('top-river')).toBe(true)
    // The support is a laner too: out of the bot lane is a roam.
    expect(zonePredicate('offLane', 'UTILITY')!('mid-lane')).toBe(true)
  })
  it('the corner of a side lane is the lane, not the river (§ 7.2)', () => {
    // Half-way between the two outer top turrets: outside the edge corridor of geometry.laneOf.
    const corner = { x: 2650, y: 12160 }
    expect(zoneOf(corner, 100)).toBe('top-river')
    expect(tempoZoneOf(corner, 100)).toBe('top-lane')
    expect(tempoZoneOf({ x: 12180, y: 2770 }, 100)).toBe('bot-lane')
    // The real river stays the river; a lane of the corridor stays that lane.
    expect(tempoZoneOf(RIVER, 100)).toBe('top-river')
    expect(tempoZoneOf(TOP_LANE, 100)).toBe('top-lane')
  })
  it('an exact position is sure; a wide disc makes the zone only possible', () => {
    const river = zonePredicate('river', 'JUNGLE')!
    expect(probeZone({ pos: RIVER, radius: 0 }, 100, river)).toEqual({ value: true, sure: true, possible: true })
    const wide = probeZone({ pos: RIVER, radius: 4000 }, 100, river)
    expect(wide.value).toBe(true)
    expect(wide.sure).toBe(false)
    expect(probeZone({ pos: TOP_LANE, radius: 4500 }, 100, river).possible).toBe(true)
  })
  it('standing still needs enough minimap readings inside a small box', () => {
    const still = [10, 5000, 5000, 90, 11, 5050, 5020, 90, 12, 5010, 4990, 90, 13, 5000, 5000, 90, 14, 5040, 5000, 90, 15, 5000, 5060, 90]
    expect(stillAt(still, 12)).toBe(true)
    const moving = still.map((v, i) => (i % 4 === 1 ? v + (i >> 2) * 200 : v))
    expect(stillAt(moving, 12)).toBe(false)
    expect(stillAt(still.slice(0, 8), 12)).toBeUndefined()
    expect(stillAt(null, 12)).toBeUndefined()
  })
  it('rewards: takedowns, objectives, buildings, plates, known wards', () => {
    const r = rewardEvents([
      { type: 'CHAMPION_KILL', timestamp: 1, killerId: 2, assistingParticipantIds: [1] },
      { type: 'WARD_PLACED', timestamp: 2, creatorId: 1, wardType: 'UNDEFINED' },
      { type: 'WARD_PLACED', timestamp: 3, creatorId: 1, wardType: 'YELLOW_TRINKET' },
      { type: 'WARD_KILL', timestamp: 4, killerId: 1 },
      { type: 'TURRET_PLATE_DESTROYED', timestamp: 5, killerId: 1 },
      { type: 'CHAMPION_KILL', timestamp: 6, killerId: 3, assistingParticipantIds: [] },
    ], 1)
    expect(r.map((x) => x.kind)).toEqual(['takedown', 'ward', 'ward', 'plate'])
  })
  it('epic spawns: the fixed ones, dragons 5 min after a kill, the Elder after the soul, Baron 6 min after a kill', () => {
    const teamOf = () => 100
    const dragon = (min: number, sub = 'FIRE_DRAGON') => ({ type: 'ELITE_MONSTER_KILL', timestamp: min * 60_000, monsterType: 'DRAGON', monsterSubType: sub, killerTeamId: 100, killerId: 1 })
    const s = epicSpawns([dragon(6), dragon(12), dragon(18), dragon(24), { type: 'ELITE_MONSTER_KILL', timestamp: 22 * 60_000, monsterType: 'BARON_NASHOR', killerTeamId: 200 }], 40 * 60_000, teamOf)
    const at = (o: string) => s.filter((x) => x.objective === o).map((x) => x.ms / 60_000)
    expect(at('dragon')).toEqual([5, 11, 17, 23])
    // The fourth dragon is the soul: the Elder six minutes later, no fifth elemental dragon.
    expect(at('elder')).toEqual([30])
    expect(at('grubs')).toEqual([8])
    expect(at('herald')).toEqual([15])
    expect(at('baron')).toEqual([20, 28])
    // A spawn after the end of the game is not one.
    expect(epicSpawns([], 10 * 60_000, teamOf).map((x) => x.objective)).toEqual(['dragon', 'grubs'])
  })
})

describe('tempo calculator: one game', () => {
  it('a top laner farming the whole game: no dead tempo, never out of lane, and the zones are read on the snapshots', () => {
    const g = tempoOfGame(farming(), 1)!
    expect(g.v).toBe(TEMPO_SPEC.version)
    expect(g.lane).toBe('top-lane')
    expect(g.positions).toBe('timeline')
    expect(g.activity.seconds.idle).toBe(0)
    expect(g.activity.seconds.resource).toBeGreaterThan(500)
    // P2: minutes 2 to 11 of a 12-minute game, each snapshot standing for 60 s, exact (no range).
    expect(g.zones).toMatchObject({ method: 'frames', samples: 10, aliveOutSec: 600 })
    expect(g.zones.offLane).toEqual({ sec: 0, minSec: 0, maxSec: 0 })
    // River and enemy jungle are not read for a top laner (§ 7.5 rank 6).
    expect(g.zones.river).toBeNull()
    expect(g.zones.enemyJungle).toBeNull()
    expect(g.down).toEqual({ sec: 0, gameSec: 720 - TEMPO_SPEC.activeStartSec })
    expect(g.resets).toEqual({ afterDeath: 0, chosen: 0 })
    expect(g.jungle).toBeNull()
    // A 12-minute game has no « after 25:00 ».
    expect(g.late).toBeNull()
  })
  it('four snapshots in the river: 4 minutes out of lane out of 10, exactly', () => {
    const g = tempoOfGame(riverWait(), 1)!
    expect(g.zones.offLane).toEqual({ sec: 240, minSec: 240, maxSec: 240 })
    expect(measureOf(g, 'offLane')).toMatchObject({ value: 0.4, low: 0.4, high: 0.4, sec: 240 })
    // The same game played as a support reads the river too.
    const sup = tempoOfGame(riverWait([], 'UTILITY'), 1)!
    expect(sup.zones.river).toEqual({ sec: 240, minSec: 240, maxSec: 240 })
    expect(measureOf(sup, 'river')!.value).toBeCloseTo(0.4)
  })
  it('P1: the zones stop at 14:00 (a 12-minute game never counts minute 12 and beyond)', () => {
    const g = tempoOfGame(game((m) => (m >= 11 ? { pos: RIVER, cs: 0, xp: 0 } : { pos: TOP_LANE, cs: 8, xp: 400 })), 1)!
    // Minute 11 is read (the last full minute of this game), minute 12 is the end of the game.
    expect(g.zones.samples).toBe(10)
    expect(g.zones.offLane!.sec).toBe(60)
    expect(TEMPO_SPEC.zones.untilSec).toBe(840)
    expect(TEMPO_SPEC.zones.frameToMin).toBe(13)
  })
  it('three minutes in the river without CS nor XP: dead tempo, with the walk back as silent tempo', () => {
    const g = tempoOfGame(riverWait(), 1)!
    expect(g.activity.seconds.idle).toBeGreaterThanOrEqual(100)
    expect(g.activity.silentBy.transit).toBeGreaterThan(0)
    // No minimap: the walk is assumed, and that is said.
    expect(g.activity.silentAssumedSec).toBe(g.activity.silentBy.transit)
    expect(g.activity.stretches.length).toBeGreaterThanOrEqual(1)
    expect(g.activity.stretches[0].zone).toBe('top-river')
    expect(g.activity.stretches[0].nextRewardSec).toBeNull()
    const m = measureOf(g, 'deadTempo')!
    expect(m.value).toBeCloseTo(g.activity.seconds.idle / g.activity.windowSec)
    expect(m.low).toBeLessThanOrEqual(m.value)
    expect(m.high).toBeGreaterThanOrEqual(m.value)
  })
  it('the same wait paid by a kill: the end of it is requalified as silent tempo (reward), at most 60 s of it', () => {
    const plain = tempoOfGame(riverWait(), 1)!
    const kill = { type: 'CHAMPION_KILL', timestamp: 8 * 60_000 + 50_000, killerId: 1, victimId: 6, assistingParticipantIds: [], position: RIVER, bounty: 300 }
    const paid = tempoOfGame(riverWait([kill]), 1)!
    expect(paid.activity.silentBy.reward).toBeGreaterThan(0)
    expect(paid.activity.silentBy.reward).toBeLessThanOrEqual(TEMPO_SPEC.reward.maxRequalifySec)
    expect(paid.activity.seconds.combat).toBeGreaterThan(0)
    expect(paid.activity.seconds.idle).toBeLessThan(plain.activity.seconds.idle)
  })
  it('a ward placed at the start of the wait does not pay for the wait that follows it', () => {
    const ward = { type: 'WARD_PLACED', timestamp: 5 * 60_000 + 40_000, creatorId: 1, wardType: 'YELLOW_TRINKET' }
    const g = tempoOfGame(riverWait([ward]), 1)!
    expect(g.activity.silentBy.reward).toBe(0)
    expect(g.activity.seconds.idle).toBeGreaterThanOrEqual(100)
  })
  it('a wait next to the pit before an epic monster falls is objective set-up, and the player is there when it falls', () => {
    const grubs = { type: 'ELITE_MONSTER_KILL', timestamp: 8 * 60_000, killerId: 6, killerTeamId: 200, monsterType: 'HORDE', position: BARON_PIT }
    const g = tempoOfGame(riverWait([grubs]), 1)!
    expect(g.activity.silentBy.objective).toBeGreaterThan(0)
    expect(g.activity.seconds.idle).toBeLessThan(tempoOfGame(riverWait(), 1)!.activity.seconds.idle)
    // 8:00 is a snapshot: the player is exactly in the river, 1 550 from the pit — proven there.
    expect(g.objectives).toEqual({ n: 1, present: 1, unsettled: 0 })
    expect(measureOf(g, 'objectivePresence')).toMatchObject({ value: 1, low: 1, high: 1, num: 1, den: 1 })
  })
  it('presence at an objective has three states: proven away, or not settled between two snapshots', () => {
    const far = { type: 'ELITE_MONSTER_KILL', timestamp: 3 * 60_000, killerId: 6, killerTeamId: 200, monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', position: { x: 9866, y: 4414 } }
    expect(tempoOfGame(farming([far]), 1)!.objectives).toEqual({ n: 1, present: 0, unsettled: 0 })
    // Half-way between two snapshots the player is known to ~8 600 units: next to the Baron pit or not, nothing says.
    const between = { ...far, timestamp: 3 * 60_000 + 30_000, monsterType: 'HORDE', position: BARON_PIT }
    const g = tempoOfGame(farming([between]), 1)!
    expect(g.objectives).toEqual({ n: 1, present: 0, unsettled: 1 })
    expect(measureOf(g, 'objectivePresence')).toMatchObject({ value: 0, low: 0, high: 1 })
  })
  it('a minimap that shows the player standing still removes the assumed walk, and reads the zones every 5 s', () => {
    const tr = riverWait()
    const readings: number[] = []
    for (let s = 300; s <= 540; s++) readings.push(s, RIVER.x, RIVER.y, 90)
    const g = tempoOfGame(tr, 1, { minimap: readings })!
    expect(g.positions).toBe('minimap')
    expect(g.zones.method).toBe('minimap')
    expect(g.zones.samples).toBeGreaterThan(100)
    const base = tempoOfGame(tr, 1)!
    expect(g.activity.silentBy.transit).toBeLessThan(base.activity.silentBy.transit)
    expect(g.activity.seconds.idle).toBeGreaterThan(base.activity.seconds.idle)
  })
  it('classes cover every active sample exactly once', () => {
    const g = tempoOfGame(riverWait(), 1)!
    const total = ACTIVITY_CLASSES.reduce((s, c) => s + g.activity.seconds[c], 0)
    const samples = Math.ceil((g.durationSec * 1000) / (TEMPO_SPEC.stepSec * 1000)) - TEMPO_SPEC.activeStartSec / TEMPO_SPEC.stepSec
    expect(total).toBe(samples * TEMPO_SPEC.stepSec)
    expect(g.activity.windowSec).toBe(total - g.activity.seconds.base - g.activity.seconds.down)
  })
  it('a death: time dead from the kill to the respawn, and the visit to the base that follows it is a forced reset', () => {
    const death = { type: 'CHAMPION_KILL', timestamp: 6 * 60_000, killerId: 6, victimId: 1, assistingParticipantIds: [], position: TOP_LANE, bounty: 300 }
    const g = tempoOfGame(farming([death]), 1)!
    expect(g.down.sec).toBeGreaterThanOrEqual(10)
    expect(g.down.sec).toBeLessThanOrEqual(40)
    expect(measureOf(g, 'downTime')!.value).toBeCloseTo(g.down.sec / g.down.gameSec)
    expect(g.resets).toEqual({ afterDeath: 1, chosen: 0 })
    expect(measureOf(g, 'forcedResets')).toMatchObject({ value: 1, num: 1, den: 1 })
    // No visit to the base at all: the measure does not apply.
    expect(measureOf(tempoOfGame(farming(), 1)!, 'forcedResets')).toBeNull()
  })
  it('chosen backs: one started 18 s before the first dragon spawns, one in a quiet minute', () => {
    const buy = (sec: number) => ({ type: 'ITEM_PURCHASED', timestamp: sec * 1000, participantId: 1, itemId: 1001 })
    // 4:50 = recall started at 4:42, dragon at 5:00. 7:00 = recall at 6:52, grubs at 8:00 (68 s later: fine).
    const g = tempoOfGame(farming([buy(290), buy(292), buy(420)]), 1)!
    expect(g.recalls.chosen).toBe(2)
    expect(g.recalls.beforeSpawn).toEqual([{ atSec: 282, objective: 'dragon', spawnSec: 300 }])
    expect(measureOf(g, 'badRecalls')).toMatchObject({ value: 0.5, num: 1, den: 2 })
    // A purchase made on respawn is not a chosen back.
    const death = { type: 'CHAMPION_KILL', timestamp: 280_000, killerId: 6, victimId: 1, assistingParticipantIds: [], position: TOP_LANE, bounty: 300 }
    expect(tempoOfGame(farming([death, buy(295)]), 1)!.recalls).toEqual({ chosen: 0, beforeSpawn: [] })
  })
  it('a jungler: jungle CS against the opposing jungler at 10 min (the game ends before 15)', () => {
    const tr = game(() => ({ pos: { x: 3800, y: 8100 }, cs: 0, xp: 300, jg: 6 }), [], 'JUNGLE')
    const g = tempoOfGame(tr, 1)!
    expect(g.isJungler).toBe(true)
    // 6 per minute against 4 per minute, at 10:00.
    expect(g.jungle).toMatchObject({ csDiff10: 20, csDiff15: null })
    // The measure is read at 15:00: this game does not have it.
    expect(measureOf(g, 'jungleDiff')).toBeNull()
    expect(g.zones.offLane).toBeNull()
    expect(g.zones.river).not.toBeNull()
  })
})

describe('tempo calculator: averages', () => {
  const withZones = (g: TempoGame, sec: number, samples = 10): TempoGame => ({ ...g, zones: { ...g.zones, samples, aliveOutSec: samples * 60, offLane: { sec, minSec: sec, maxSec: sec } } })
  it('a time measure is the mean of the per-game shares; snapshot games get the margin of their pooled sample', () => {
    const a = withZones(tempoOfGame(farming(), 1)!, 60), b = withZones(tempoOfGame(farming(), 1)!, 180)
    const avg = averageMeasure([a, b], 'offLane')!
    expect(avg).toMatchObject({ kind: 'time', n: 2, frameGames: 2, minimapGames: 0 })
    expect(avg.value).toBeCloseTo(0.2)
    expect(avg.meanSec).toBe(120)
    // 4 snapshots out of 20: p = 0.2, 95 % margin 1.96 × sqrt(0.2 × 0.8 / 20) = 0.175.
    expect(avg.low).toBeCloseTo(0.2 - 0.1753, 3)
    expect(avg.high).toBeCloseTo(0.2 + 0.1753, 3)
    // More games, the same share: a tighter margin.
    const many = averageMeasure(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b)), 'offLane')!
    expect(many.high - many.low).toBeLessThan(avg.high - avg.low)
  })
  it('a count measure pools the events of the games; presence keeps what the positions leave open', () => {
    const g = tempoOfGame(farming(), 1)!
    const a: TempoGame = { ...g, objectives: { n: 4, present: 3, unsettled: 1 } }, b: TempoGame = { ...g, objectives: { n: 6, present: 2, unsettled: 2 } }
    const avg = averageMeasure([a, b], 'objectivePresence')!
    expect(avg).toMatchObject({ kind: 'count', n: 2, num: 5, den: 10 })
    expect(avg.value).toBeCloseTo(0.5)
    // Between 5 and 8 out of 10, widened by the sampling margin.
    expect(avg.low).toBeLessThan(0.5)
    expect(avg.high).toBeGreaterThan(0.8)
    // A game with no objective is left out.
    expect(averageMeasure([a, { ...g, objectives: { n: 0, present: 0, unsettled: 0 } }], 'objectivePresence')!.n).toBe(1)
  })
  it('the jungle difference is a mean with its margin; a non-jungler game is left out', () => {
    const g = tempoOfGame(farming(), 1)!
    const jg = (d: number): TempoGame => ({ ...g, isJungler: true, jungle: { csDiff10: d / 2, csDiff15: d, enemyCamps: 1 } })
    const avg = averageMeasure([jg(10), jg(-2), jg(4), g], 'jungleDiff')!
    expect(avg).toMatchObject({ kind: 'diff', n: 3 })
    expect(avg.value).toBeCloseTo(4)
    expect(avg.low).toBeLessThan(4)
    expect(avg.high).toBeGreaterThan(4)
  })
  it('every measure has a kind, and one that applies to no game averages to null', () => {
    for (const m of TEMPO_MEASURES) expect(['time', 'count', 'diff']).toContain(MEASURE_KIND[m])
    const g = tempoOfGame(farming(), 1)!
    expect(averageMeasure([g], 'productiveLate')).toBeNull()
    expect(averageMeasure([g], 'river')).toBeNull()
    expect(averageMeasure([], 'downTime')).toBeNull()
    const dead = averageMeasure([g, tempoOfGame(riverWait(), 1)!], 'deadTempo')!
    expect(dead.low).toBeLessThanOrEqual(dead.value)
    expect(dead.high).toBeGreaterThanOrEqual(dead.value)
    expect(averageActivity([g])!.seconds.idle).toBe(0)
  })
  it('the selection of the tab: every measure over the ticked games, the stretches and the backs to review', () => {
    const buy = { type: 'ITEM_PURCHASED', timestamp: 290_000, participantId: 1, itemId: 1001 }
    const row = (matchId: string, tempo: TempoGame, recordingId: string | null): TempoFigureGame => ({ matchId, playedAt: 1, win: true, champion: 'Ornn', role: 'TOP', queueId: 420, recordingId, tempo })
    const all = [row('A', tempoOfGame(riverWait([buy]), 1)!, 'rec1'), row('B', tempoOfGame(farming(), 1)!, null)]
    const both = tempoSelection(all, new Set(['A', 'B']))
    expect(both.games).toBe(2)
    expect(both.table.downTime).toMatchObject({ n: 2, value: 0 })
    expect(both.table.river).toBeNull()
    expect(tempoSelection(all, new Set(['B'])).table.deadTempo!.value).toBe(0)
    const stretches = deadStretchRows(all, new Set(['A', 'B']))
    expect(stretches.length).toBeGreaterThanOrEqual(1)
    expect(stretches[0]).toMatchObject({ matchId: 'A', champion: 'Ornn', recordingId: 'rec1' })
    expect(spawnRecallRows(all, new Set(['A', 'B']))).toMatchObject([{ matchId: 'A', objective: 'dragon', atSec: 282 }])
    expect(deadStretchRows(all, new Set(['B']))).toEqual([])
  })
})

describe('tempo calculator: a real game (objective-rules fixture)', () => {
  const tr = buildLedgerTrack((fixture as any).match, (fixture as any).timeline)!
  const parts: any[] = (fixture as any).match.info.participants
  it('reads all ten players with consistent figures', () => {
    for (const p of parts) {
      const g = tempoOfGame(tr, p.participantId)!
      expect(g).not.toBeNull()
      // Snapshots only: twelve minutes at most, exact.
      expect(g.zones.method).toBe('frames')
      expect(g.zones.samples).toBeLessThanOrEqual(12)
      for (const k of ['river', 'enemyJungle', 'offLane'] as const) {
        const r = g.zones[k]
        if (!r) continue
        expect(r.minSec).toBe(r.sec)
        expect(r.maxSec).toBe(r.sec)
        expect(r.sec).toBeLessThanOrEqual(g.zones.aliveOutSec)
      }
      const a = g.activity
      expect(a.seconds.idle + a.seconds.silent + a.seconds.combat + a.seconds.resource).toBe(a.windowSec)
      for (const s of a.stretches) expect(s.toSec - s.fromSec).toBeGreaterThanOrEqual(TEMPO_SPEC.idle.minSec)
      expect(g.down.sec).toBe(a.seconds.down)
      expect(g.objectives.present + g.objectives.unsettled).toBeLessThanOrEqual(g.objectives.n)
      expect(g.recalls.beforeSpawn.length).toBeLessThanOrEqual(g.recalls.chosen)
      // A 36-minute game has an « after 25:00 ».
      expect(g.late).not.toBeNull()
      expect(g.late!.productiveSec).toBeLessThanOrEqual(g.late!.outSec)
      const jungler = p.teamPosition === 'JUNGLE'
      expect(g.jungle === null).toBe(!jungler)
      expect(g.zones.offLane === null).toBe(jungler)
      expect(g.zones.river === null).toBe(!(jungler || p.teamPosition === 'UTILITY'))
      for (const m of TEMPO_MEASURES) {
        const v = measureOf(g, m)
        if (!v || MEASURE_KIND[m] === 'diff') continue
        expect(v.value).toBeGreaterThanOrEqual(0)
        expect(v.value).toBeLessThanOrEqual(1)
        expect(v.low).toBeLessThanOrEqual(v.value)
        expect(v.high).toBeGreaterThanOrEqual(v.value)
      }
    }
  })
  it('the two junglers mirror each other at 15 min, and deaths cost time', () => {
    const jg = parts.filter((p) => p.teamPosition === 'JUNGLE').map((p) => tempoOfGame(tr, p.participantId)!)
    expect(jg[0].jungle!.csDiff15).toBe(-jg[1].jungle!.csDiff15!)
    expect(parts.some((p) => tempoOfGame(tr, p.participantId)!.down.sec > 60)).toBe(true)
    expect(parts.some((p) => tempoOfGame(tr, p.participantId)!.resets.afterDeath > 0)).toBe(true)
  })
})
