import { describe, expect, it } from 'vitest'
import {
  AFTER_MIN, HEAT, earlyHeat, filterRecords, goldWindow, grubsTaken, recordOfGame, rolesPlayed, teamRecap, trades,
  type RecapFilters, type TeamGameRecord,
} from '../../src/lib/teamRecapCore'
import type { TeamGameTimeline, TeamTimelineEvent } from '../../src/lib/analyst'
const MAP = 15_000

const ev = (kind: TeamTimelineEvent['kind'], atSec: number, ours: boolean, count?: number): TeamTimelineEvent => ({ kind, atSec, ours, ...(count ? { count } : {}) })
const linear = (start: number, step: number, n = 31) => Array.from({ length: n }, (_, m) => start + step * m)

function rec(over: Partial<TeamGameRecord> = {}): TeamGameRecord {
  return {
    key: over.key ?? Math.random().toString(36).slice(2), matchId: null, source: 'flex', playedAt: 1, durationSec: 30 * 60,
    side: 'blue', win: true, sessionId: null, unplanned: false,
    roster: [{ memberId: 'a', role: 'TOP' }, { memberId: 'b', role: 'JUNGLE' }, { memberId: 'c', role: 'MID' }],
    hasTimeline: true, events: [], goldDiff: linear(0, 100), teamGold: linear(2500, 2000), opponentName: null,
    ...over,
  }
}
const all: RecapFilters = { minTogether: 3, counted: () => true, roleOf: {}, unplanned: true }

describe('filterRecords (shared filters)', () => {
  it('keeps a flex game only with min counted roster players; an imported game needs one', () => {
    const flex = rec({ key: 'f' })
    const scrim = rec({ key: 's', source: 'scrim', roster: [{ memberId: 'a', role: 'TOP' }] })
    expect(filterRecords([flex, scrim], all).map((g) => g.key)).toEqual(['f', 's'])
    expect(filterRecords([flex, scrim], { ...all, minTogether: 4 }).map((g) => g.key)).toEqual(['s'])
    // Unchecking a player lowers the count of the games he played.
    expect(filterRecords([flex], { ...all, counted: (id) => id !== 'c' })).toEqual([])
  })
  it('12/12: a role filter never hides a game the roster played together (ExCiiD supp vs top)', () => {
    const asTop = rec({ key: 'top', roster: [{ memberId: 'x', role: 'TOP' }, { memberId: 'b', role: 'JUNGLE' }, { memberId: 'c', role: 'MID' }] })
    const asSupp = rec({ key: 'supp', roster: [{ memberId: 'x', role: 'SUPPORT' }, { memberId: 'b', role: 'JUNGLE' }, { memberId: 'c', role: 'MID' }] })
    expect(filterRecords([asTop, asSupp], all).map((g) => g.key)).toEqual(['top', 'supp'])
    expect(filterRecords([asTop, asSupp], { ...all, roleOf: { x: 'SUPPORT' } }).map((g) => g.key)).toEqual(['top', 'supp'])
    expect(filterRecords([asTop, asSupp], { ...all, roleOf: { x: 'TOP' } }).map((g) => g.key)).toEqual(['top', 'supp'])
  })
  it('drops the games of unplanned team sessions when the toggle is off', () => {
    const g = rec({ unplanned: true })
    expect(filterRecords([g], all)).toHaveLength(1)
    expect(filterRecords([g], { ...all, unplanned: false })).toHaveLength(0)
  })
  it('rolesPlayed lists only the roles seen in team games, most played first', () => {
    const r = rolesPlayed([
      rec({ roster: [{ memberId: 'x', role: 'SUPPORT' }] }), rec({ roster: [{ memberId: 'x', role: 'SUPPORT' }] }), rec({ roster: [{ memberId: 'x', role: 'TOP' }] }),
    ])
    expect(r.x).toEqual([{ role: 'SUPPORT', games: 2 }, { role: 'TOP', games: 1 }])
  })
})

describe('teamRecap', () => {
  it('winrate per side, per source and per game length', () => {
    const r = teamRecap([
      rec({ side: 'blue', win: true }), rec({ side: 'blue', win: false }), rec({ side: 'red', win: true, source: 'scrim', durationSec: 20 * 60 }),
    ])
    expect(r.bySide.blue).toEqual({ games: 2, wins: 1, winRate: 50 })
    expect(r.bySide.red.winRate).toBe(100)
    expect(r.bySource.scrim.games).toBe(1)
    expect(r.byDuration[0].games).toBe(1)
    expect(r.byDuration[2].games).toBe(2)
  })
  it('winrate when the first drake, soul, herald are taken vs conceded; a game without timeline is in neither', () => {
    const r = teamRecap([
      rec({ win: true, events: [ev('dragon', 300, true), ev('herald', 900, true)] }),
      rec({ win: false, events: [ev('dragon', 300, false), ev('dragon', 600, false), ev('dragon', 900, false), ev('dragon', 1200, false)] }),
      rec({ win: true, events: [ev('dragon', 300, false)] }),
      rec({ win: false, hasTimeline: false }),
    ])
    expect(r.firstDragon.taken).toEqual({ games: 1, wins: 1, winRate: 100 })
    expect(r.firstDragon.conceded).toEqual({ games: 2, wins: 1, winRate: 50 })
    expect(r.soul.conceded.games).toBe(1)
    expect(r.soul.taken.games).toBe(0)
    expect(r.herald.taken.games).toBe(1)
    expect(r.withTimeline).toBe(3)
    expect(r.games).toBe(4)
  })
  it('grubs: taken = 2 or more, winrate at 0, 1, 2, 3', () => {
    const g3 = rec({ win: true, events: [ev('grubs', 480, true, 3)] })
    expect(grubsTaken(g3)).toEqual({ ours: 3, theirs: 0 })
    const r = teamRecap([g3, rec({ win: false, events: [ev('grubs', 480, true, 1), ev('grubs', 500, false, 2)] })])
    expect(r.grubs.taken.games).toBe(1)
    expect(r.grubs.conceded.games).toBe(1)
    expect(r.grubs.byCount[3]).toEqual({ games: 1, wins: 1, winRate: 100 })
    expect(r.grubs.byCount[1].winRate).toBe(0)
  })
  it('most taken objective is the one with our highest share', () => {
    const r = teamRecap([rec({ events: [ev('herald', 900, true), ev('dragon', 300, true), ev('dragon', 600, false)] })])
    expect(r.mostTaken).toBe('herald')
    expect(r.objectives.find((o) => o.kind === 'dragon')?.share).toBe(0.5)
  })
  it('gold gained after a nash over AFTER_MIN minutes, and the gap swing', () => {
    const g = rec({ events: [ev('baron', 20 * 60 + 30, true)], teamGold: linear(0, 1000), goldDiff: linear(0, 200) })
    expect(goldWindow(g, 20 * 60 + 30)).toEqual({ gained: 1000 * AFTER_MIN, swing: 200 * AFTER_MIN })
    const r = teamRecap([g])
    expect(r.afterBaron).toMatchObject({ count: 1, gained: 3000, swing: 600 })
    // v2.0 feedback: a take the game ends soon after reads until the end, scaled to AFTER_MIN minutes…
    const late = teamRecap([rec({ events: [ev('baron', 28 * 60, true)], teamGold: linear(0, 1000), goldDiff: linear(0, 100) })])
    expect(late.afterBaron).toMatchObject({ count: 1, gained: 3000, swing: 300 })
    // …but under a minute it says nothing: the event counts, not the gold.
    const tooLate = teamRecap([rec({ events: [ev('baron', 29 * 60 + 30, true)], teamGold: linear(0, 1000), goldDiff: linear(0, 100) })])
    expect(tooLate.afterBaron).toMatchObject({ count: 1, gained: null })
  })
  it('nash vs elder trades in both directions, within TRADE_SEC', () => {
    const g = rec({ events: [ev('baron', 1500, true), ev('elder', 1560, false), ev('elder', 1700, true), ev('baron', 1900, false)] })
    expect(trades(g, 'baron', 'elder')).toEqual([1560])
    expect(trades(g, 'elder', 'baron')).toEqual([])
    const r = teamRecap([g])
    expect(r.tradeBaronForElder.count).toBe(1)
    expect(r.tradeElderForBaron.count).toBe(0)
  })
  it('gold curves: ours, theirs (ours − gap), and the gap split by side and result', () => {
    const r = teamRecap([rec({ teamGold: [1000, 3000], goldDiff: [0, 500], side: 'red', win: false })])
    expect(r.goldCurve.ours.slice(0, 2)).toEqual([1000, 3000])
    expect(r.goldCurve.theirs.slice(0, 2)).toEqual([1000, 2500])
    expect(r.goldGap.red[1]).toBe(500)
    expect(r.goldGap.blue[1]).toBeNull()
    expect(r.goldGap.losses[1]).toBe(500)
  })
})

describe('records from a summary', () => {
  const summary = (): TeamGameTimeline => ({
    version: 1, gameId: 'g', matchId: 'EUW1_1', playedAt: new Date(0).toISOString(), durationSec: 1800, source: 'flex', side: 'blue', win: true,
    opponentName: null, patch: '16.24', grubsAvailable: 3, events: [ev('dragon', 300, true)], goldDiffByMinute: [0, 100],
    players: {
      players: [
        { pid: 1, teamId: 100, xp: [], gold: [500, 1500], x: Array(15).fill(100), y: Array(15).fill(100) },
        { pid: 6, teamId: 200, xp: [], gold: [500, 9000] },
      ],
      kills: [],
    },
  })
  it('bins our early positions and sums our gold', () => {
    const r = recordOfGame({
      key: 'k', matchId: 'EUW1_1', source: 'flex', playedAt: 1, sessionId: null, unplanned: false, durationSec: 1800, ourTeamId: 100,
      participants: [{ teamId: 100, teamPosition: 'UTILITY', win: true, puuid: 'p1' }, { teamId: 200, teamPosition: 'TOP', puuid: 'p6' }],
      summary: summary(), memberOf: (p) => (p.puuid === 'p1' ? 'm1' : null),
    })
    expect(r.roster).toEqual([{ memberId: 'm1', role: 'SUPPORT' }])
    expect(r.teamGold).toEqual([500, 1500])
    // 14 minutes at (100, 100): one cell, 14 points.
    expect(r.heat?.activity).toEqual([[0, 14]])
    expect(earlyHeat(null, 100)).toBeNull()
  })
  it('a game without timeline keeps the side and result', () => {
    const r = recordOfGame({
      key: 'k', matchId: null, source: 'scrim', playedAt: null, sessionId: null, unplanned: false, durationSec: 1200, ourTeamId: 200,
      participants: [{ teamId: 200, win: true }], summary: null, memberOf: () => null,
    })
    expect(r).toMatchObject({ side: 'red', win: true, hasTimeline: false, teamGold: [] })
    expect(r.heat).toBeUndefined()
  })
})

describe('heat zones (map coordinates, seen from our base)', () => {
  it('classifies the Rift where it is: camps in the jungles, pits in the river, lanes on the edges', async () => {
    const { zoneOfPoint } = await import('../../src/lib/teamRecapCore')
    // Blue side camps: gromp, blue buff, wolves, raptors, red buff, krugs.
    for (const [x, y] of [[2100, 8400], [3800, 7900], [3800, 6500], [6900, 5400], [7800, 4000], [8400, 2700]]) expect(zoneOfPoint(x, y)).toBe('ourJungle')
    // Their side (mirrored): red buff and blue buff of the red side.
    for (const [x, y] of [[7100, 10900], [11100, 7000]]) expect(zoneOfPoint(x, y)).toBe('theirJungle')
    expect(zoneOfPoint(9900, 4400)).toBe('river') // dragon pit
    expect(zoneOfPoint(5000, 10400)).toBe('river') // baron pit
    expect(zoneOfPoint(1200, 7000)).toBe('top')
    expect(zoneOfPoint(7000, 13600)).toBe('top')
    expect(zoneOfPoint(7000, 1200)).toBe('bot')
    expect(zoneOfPoint(7400, 7400)).toBe('mid')
    expect(zoneOfPoint(1000, 1000)).toBe('base')
    expect(zoneOfPoint(14000, 14000)).toBe('base')
  })
  it('a jungler path lands in the jungle; the shares leave the bases out', async () => {
    const { heatZones, cellOf } = await import('../../src/lib/teamRecapCore')
    const grid = new Array(HEAT * HEAT).fill(0)
    grid[cellOf(500, 500, 100)] = 50 // fountain: left out
    grid[cellOf(3800, 7900, 100)] = 3 // blue buff
    grid[cellOf(1200, 7000, 100)] = 1 // top lane
    const z = heatZones(grid)!
    expect(z.ourJungle).toBeCloseTo(0.75)
    expect(z.top).toBeCloseTo(0.25)
    // Red side is turned around: their blue buff, seen from our base, is our side of the map.
    expect(cellOf(MAP - 3800, MAP - 7900, 200)).toBe(cellOf(3800, 7900, 100))
    expect(heatZones(new Array(HEAT * HEAT).fill(0))).toBeNull()
  })
})

describe('the heat carousel', () => {
  it('fights after 14 min weighted by the players in them; wards at the placer position; whole-game vision = both', async () => {
    const { heatsOf, heatMapOf, cellOf } = await import('../../src/lib/teamRecapCore')
    const summary = {
      version: 1, gameId: 'g', matchId: 'm', playedAt: '', durationSec: 1800, source: 'flex', side: 'blue', win: true, opponentName: null, patch: '', grubsAvailable: 3, events: [], goldDiffByMinute: [],
      players: {
        players: [{ pid: 1, teamId: 100, xp: [], gold: [], x: Array.from({ length: 31 }, (_, m) => 1000 + m * 100), y: Array(31).fill(7000) }],
        kills: [
          { t: 10 * 60_000, killer: 1, victim: 7, assists: [], x: 5000, y: 5000 }, // early: not a late fight
          { t: 20 * 60_000, killer: 1, victim: 7, assists: [2, 3], x: 9900, y: 4400 }, // weight 3
          { t: 21 * 60_000, killer: 8, victim: 9, assists: [], x: 9000, y: 9000 }, // not ours
        ],
        wards: [{ t: 5 * 60_000 + 30_000, pid: 1, kind: 'place' }, { t: 20 * 60_000, pid: 1, kind: 'place' }, { t: 21 * 60_000, pid: 1, kind: 'clear' }],
      },
    } as never
    const h = heatsOf(summary, 100)!
    expect(h.fights).toEqual([[cellOf(9900, 4400, 100), 3]])
    // 5:30 → halfway between the 5 and 6 min frames: x = 1550.
    expect(h.visionEarly).toEqual([[cellOf(1550, 7000, 100), 1]])
    expect(h.visionLate).toEqual([[cellOf(3000, 7000, 100), 1]])
    const all = heatMapOf([{ heat: h }], 'visionAll')!
    expect(all.raw.reduce((a, b) => a + b, 0)).toBe(2)
    expect(heatMapOf([{ heat: h }], 'activity')!.games).toBe(1)
    expect(heatMapOf([{ heat: undefined }], 'fights')).toBeNull()
  })
})

describe('heatmaps per side (Les deux / Bleu / Rouge)', () => {
  it('each side reads only its games; both reads all; the games per side are counted', async () => {
    const { heatSetsBySide, cellOf } = await import('../../src/lib/teamRecapCore')
    const blueCell = cellOf(3800, 7900, 100)
    const redCell = cellOf(15_000 - 3800, 15_000 - 7900, 200) // their blue buff on red side = our blue buff from our base
    const blue = { side: 'blue' as const, heat: { activity: [[blueCell, 2]] as Array<[number, number]> } }
    const red = { side: 'red' as const, heat: { activity: [[redCell, 3]] as Array<[number, number]> } }
    const s = heatSetsBySide([blue, red, { side: 'blue' as const, heat: undefined }])
    expect(s.games).toEqual({ both: 3, blue: 2, red: 1 })
    expect(s.blue.activity!.raw[blueCell]).toBe(2)
    expect(s.red.activity!.raw[blueCell]).toBe(3)
    expect(s.both.activity!.raw[blueCell]).toBe(5)
    expect(s.both.activity!.games).toBe(2)
    // A side without a game: no map (the carousel says « Aucune partie côté … »).
    const onlyBlue = heatSetsBySide([blue])
    expect(onlyBlue.games.red).toBe(0)
    expect(onlyBlue.red.activity).toBeNull()
  })
  it('red side drawn in true orientation: both axes flipped; zones read on the stored grid stay ours', async () => {
    const { trueOrientation, heatZones, cellOf } = await import('../../src/lib/teamRecapCore')
    const grid = new Array(HEAT * HEAT).fill(0)
    grid[cellOf(3800, 7900, 100)] = 1 // our blue buff, seen from our base (bottom left)
    const drawn = trueOrientation(grid, 'red')
    // On the real Rift a red side team's blue buff is top right.
    expect(drawn[cellOf(15_000 - 3800, 15_000 - 7900, 100)]).toBe(1)
    expect(trueOrientation(grid, 'blue')).toEqual(grid)
    expect(heatZones(grid)!.ourJungle).toBe(1)
  })
})
