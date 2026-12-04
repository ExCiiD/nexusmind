/**
 * beta.36 follow-up (03/12): a session sheet computed before 03/12 (kept in the cache, or by an older app) lacks every
 * field added that day — prioSide / prioMid, wardsKnownItems, fightConversion (or its items), enemyCampsTaken,
 * platesTaken, the setup rows' wardsKnown / prio / context, the deaths' fight / reason / tMs, rules.prio.jungle, the
 * player wards' setupObjectives / deep / bad. Stats collectives and the session sheet must show « — » there, never crash.
 */
import { describe, expect, it } from 'vitest'
import { conversionCard, deathsCard, prepCard, prioLine, recapValue, visionCard } from '../../src/lib/collectiveRecapCore'
import { conversionOf, deathsSummary, scopeOf, setupOf, wardsRead } from '../../src/lib/collectiveView'
import type { SheetPlayerFigures, SheetTeamFigures } from '../../src/lib/collectiveStatsCore'
import type { GameCollective, SessionCollective } from '../../src/lib/teamCollectiveStatsCore'

/** A team sheet as it was stored before 03/12. */
const OLD_TEAM = {
  gamesCounted: 3,
  gamesWithTimeline: 3,
  setup: { games: 3, byKind: [{ kind: 'dragon', taken: 4, lost: 2, contested: 1, avgWardsTaken: 2.5, avgWardsLost: 1 }] },
  deaths: { early: { isolated: 2, grouped: 1, unknown: 0 }, mid: { isolated: 1, grouped: 2, unknown: 1 }, late: { isolated: 0, grouped: 0, unknown: 0 }, total: 7 },
  rules: { prio: {}, crossmap: { before14: { traded: 1 }, after14: {} } },
} as unknown as SheetTeamFigures

/** A player's sheet before 03/12: wards without setupObjectives / deep / bad, rules without jungle or support. */
const oldPlayer = (role: string): SheetPlayerFigures => ({
  sheetMemberId: 'u-a', memberId: 'a', displayName: 'A', role, gamesCounted: 3,
  total: {
    deathsBefore14: 2, isolatedDeathsAfter14: 1, isolatedKills: 2, plates: 1, gamesWithTimeline: 3,
    at10: { goldDiff: 10, xpDiff: 5 }, objectives: [{ kind: 'dragon', ours: 4, participated: 3 }],
    wards: { wards: 30, precise: 12 },
    objectiveRules: { prio: {} },
  },
} as unknown as SheetPlayerFigures)

describe('an old session sheet in the Stats collectives recap', () => {
  it('reads the prep card without prio nor ward reads', () => {
    const p = prepCard(OLD_TEAM)!
    expect(p.taken).toBe(4)
    expect(p.total).toBe(7)
    expect(p.prioSidePct).toBeNull()
    expect(p.prioMidPct).toBeNull()
    expect(p.wardsBefore).toBeNull()
    expect(p.noPrio).toBeNull()
  })

  it('has no conversion card without fightConversion, and « — » for the camps and plates it never counted', () => {
    expect(conversionCard(OLD_TEAM)).toBeNull()
    const partial = { ...OLD_TEAM, fightConversion: { fightsWon: 4, converted: 2 } } as unknown as SheetTeamFigures
    expect(conversionCard(partial)).toEqual({ pct: 50, converted: 2, fightsWon: 4, byObjective: 0, camps: null, plates: null })
  })

  it('reads the deaths without the fight count', () => {
    const d = deathsCard(OLD_TEAM)!
    expect(d.isolated).toBe(3)
    expect(d.inFight).toBeNull()
  })

  it('reads the vision and the player lines without the wards added on 03/12', () => {
    const v = visionCard([oldPlayer('MID')])!
    expect(v.precisePct).toBe(40)
    expect(v.setupPerObjective).toBeNull()
    expect(v.deepPerGame).toBeNull()
    expect(v.badPct).toBeNull()
    expect(recapValue(oldPlayer('MID'), 'setup')).toBeNull()
    expect(recapValue(oldPlayer('MID'), 'precise')).toBe(40)
    for (const role of ['JUNGLE', 'SUPPORT', 'MID']) expect(prioLine(oldPlayer(role)).value).toBeNull()
  })
})

describe('an old session sheet on the session sheet page', () => {
  const oldGame = {
    gameId: 'g1', gameIndex: 1, win: true, remake: false, durationSec: 1800, side: 'blue', timeline: 'ready',
    objectives: null, goldLead: null,
    // A partial conversion (no items) and setup rows without wardsKnown / prio / context.
    fightConversion: { fightsWon: 2, converted: 1 },
    setup: { items: [{ kind: 'dragon', atSec: 300, wardsPlaced: 3, wardsCleared: 0, outcome: 'taken' }] },
    deaths: { early: { isolated: 1, grouped: 0, unknown: 0 }, mid: { isolated: 0, grouped: 1, unknown: 0 }, total: 2 },
    rules: null, kp: [],
  } as unknown as GameCollective
  const c = { games: [oldGame], gamesCounted: 1, remakes: 0, gamesWithTimeline: 1, deaths: null, kp: [] } as unknown as SessionCollective

  it('lists no fight it cannot read, and still counts the fights won', () => {
    const conv = conversionOf(scopeOf(c, null)!)
    expect(conv.items).toEqual([])
    expect(conv.fightsWon).toBe(2)
    expect(conv.enemyCampsTaken).toBeNull()
    expect(conv.platesTaken).toBeNull()
  })

  it('shows « — » for the wards of a row read before 03/12', () => {
    const s = setupOf(scopeOf(c, null)!)
    expect(s.rows).toHaveLength(1)
    expect(wardsRead(s.rows[0])).toBe(false)
    expect(s.avgWards).toBeNull()
    expect(s.wardsUnknown).toBe(1)
  })

  it('sums deaths with a missing phase', () => {
    expect(deathsSummary(oldGame.deaths!)).toEqual({ total: 2, isolated: 1, late: 0 })
  })
})
