import { describe, expect, it } from 'vitest'
import {
  compareRaw, conversionCard, countedTotals, countedWeeks, deathsCard, deltaOf, meanOf, meanRaw, prepCard, rankIn, recapValue, sheetOf, strongWeak, visionCard,
} from '../../src/lib/collectiveRecapCore'
import type { SessionSheets, SheetPlayerFigures, SheetTeamFigures } from '../../src/lib/collectiveStatsCore'
import type { SynergyPlayerStats } from '../../src/lib/synergyStats'

function player(id: string, over: Partial<SynergyPlayerStats> & { a?: Partial<SynergyPlayerStats['averages']> } = {}): SynergyPlayerStats {
  const { a, ...rest } = over
  return {
    memberId: id, displayName: id, role: 'MID', gamesPlayed: 20, wins: 12, winRate: 60,
    averages: { kda: 3, kills: 5, deaths: 3, assists: 4, cs: 200, csPerMin: 8, damage: 25000, damagePerMin: 1000, damageTaken: 15000, ccTime: 10, visionScore: 25, wardsPlaced: 10, wardsKilled: 3, controlWards: 2, gold: 12000, goldPerMin: 480, xpPerMin: 500, damagePerGold: 2, ...a },
    shares: { damagePct: 20, goldPct: 20, visionPct: 20, damageTakenPct: 20, ccPct: 20, kpPct: 60 },
    byChampion: [],
    ...rest,
  }
}
const tally = (ours: number, even: number, theirs: number) => ({ ours, oursProven: ours, even, theirs, unknown: 2 })
const raw = (v: number) => ({ kp: v, kda: v, dmgm: v, eff: v, goldm: v, csm: v, gold15: v, cs15: v, xp15: v, fb: null })

function sheet(memberId: string | null, name: string, over: Partial<SheetPlayerFigures['total']> = {}, radar: ReturnType<typeof raw> | null = raw(1)): SheetPlayerFigures {
  return {
    sheetMemberId: 'u-' + name, memberId, displayName: name, role: 'MID', gamesCounted: 4, radarRaw: radar,
    total: {
      deathsBefore14: 4, isolatedDeathsAfter14: 2, isolatedKills: 3, plates: 2, gamesWithTimeline: 4,
      at10: { goldDiff: 100, xpDiff: 50 }, at15: { goldDiff: 200, xpDiff: 80 }, end: { goldDiff: 300, xpDiff: 90 },
      goldVsTeamAvgPct: 5, xpVsTeamAvgPct: 2, laneSummary: null, gamesWithObjectives: 4,
      objectives: [{ kind: 'dragon', ours: 10, participated: 6 } as never, { kind: 'baron', ours: 2, participated: 2 } as never],
      objectiveRules: null,
      wards: { wards: 40, precise: 20, byPrecision: {} as never, byZone: {} as never, bySpot: {} as never, stance: {} as never, deep: { offensive: 2, defensive: 2 }, setup: 6, setupObjectives: { n: 3, taken: 2 }, bad: 4, badExamples: [] },
      extras: {} as never, deaths: null, kills: null,
      ...over,
    } as SheetPlayerFigures['total'],
  }
}

describe('countedTotals', () => {
  it('sums the checked rows only, and their window before from each row', () => {
    const a = player('a', { previous: player('a', { a: { goldPerMin: 400 } }) } as never)
    const b = player('b', { a: { goldPerMin: 300 } })
    const { now, before } = countedTotals([a, b] as never, 20)
    expect(now?.goldPerMin).toBe(780)
    expect(before?.goldPerMin).toBe(400)
    expect(countedTotals([], 20).now).toBeNull()
  })
})

describe('countedWeeks', () => {
  it('pools the wins and weights the KDA by games', () => {
    const w = countedWeeks([{ weeks: [{ games: 2, wins: 2, kda: 4 }] }, { weeks: [{ games: 6, wins: 3, kda: 2 }] }] as never)
    expect(w).toEqual([{ games: 8, wins: 5, kda: (4 * 2 + 2 * 6) / 8 }])
    expect(countedWeeks([{}] as never)).toBeNull()
  })
})

describe('recap cards', () => {
  const team = {
    gamesCounted: 12, gamesWithTimeline: 10,
    fightConversion: { fightsWon: 10, converted: 6, ratePct: 60, byObjective: 3, enemyCampsTaken: 2, platesTaken: 1 },
    setup: { games: 10, vision: null, byKind: [
      { kind: 'dragon', taken: 6, lost: 2, contested: 2, avgWardsTaken: 3, avgWardsLost: 1, wardsKnownItems: 8, prioSide: tally(4, 2, 2), prioMid: tally(2, 0, 2) },
      { kind: 'baron', taken: 2, lost: 0, contested: 0, avgWardsTaken: null, avgWardsLost: null, wardsKnownItems: 0, prioSide: tally(0, 0, 0), prioMid: tally(1, 0, 1) },
    ] },
    deaths: { early: { isolated: 4, grouped: 2, unknown: 0, fight: 1 }, mid: { isolated: 3, grouped: 3, unknown: 0 }, late: { isolated: 3, grouped: 0, unknown: 0 }, total: 15 },
    rules: { prio: { jungle: { engaged: 8, noPrio: 2 } } },
  } as unknown as SheetTeamFigures

  it('prep: taken over read, prio over the readings (unknown left out), wards weighted by the known items', () => {
    const p = prepCard(team)!
    expect(p.pct).toBeCloseTo(66.67, 1)
    expect([p.taken, p.total]).toEqual([8, 12])
    expect(p.prioSidePct).toBeCloseTo(50)
    expect(p.prioMidPct).toBeCloseTo(50)
    expect(p.wardsBefore).toBe(3)
    expect(p.noPrio).toEqual({ n: 2, of: 8 })
    expect(prepCard(null)).toBeNull()
  })

  it('prep: a sheet computed before 03/12 (no prioSide / prioMid) reads as no prio, never a crash (beta.36 hotfix)', () => {
    const old = { ...team, setup: { games: 10, vision: null, byKind: [{ kind: 'dragon', taken: 3, lost: 1, contested: 0, avgWardsTaken: null, avgWardsLost: null, wardsKnownItems: 0 }] } } as unknown as SheetTeamFigures
    const p = prepCard(old)!
    expect([p.taken, p.total]).toEqual([3, 4])
    expect(p.prioSidePct).toBeNull()
    expect(p.prioMidPct).toBeNull()
  })

  it('conversion and deaths: null without data, never 0', () => {
    expect(conversionCard(team)?.pct).toBe(60)
    expect(conversionCard({ ...team, fightConversion: { ...team.fightConversion, fightsWon: 0 } })).toBeNull()
    const d = deathsCard(team)!
    expect(d.perGame).toBe(1)
    expect(d.early).toBeCloseTo(0.4)
    expect(d.inFight).toBeCloseTo(0.1)
    expect(deathsCard({ ...team, gamesWithTimeline: 0 })).toBeNull()
  })

  it('vision: the checked players summed', () => {
    const v = visionCard([sheet('a', 'A'), sheet('b', 'B', { wards: null })])!
    expect(v.precisePct).toBe(50)
    expect(v.setupPerObjective).toBe(2)
    expect(v.badPct).toBe(10)
    expect(visionCard([])).toBeNull()
  })
})

describe('player recap', () => {
  it('reads the 5 lines, deltas need both sides', () => {
    const s = sheet('a', 'A')
    expect(recapValue(s, 'objectives')).toBe(66.66666666666666)
    expect(recapValue(s, 'isolated')).toBe(0.5)
    expect(recapValue(s, 'precise')).toBe(50)
    expect(recapValue(s, 'setup')).toBe(2)
    expect(recapValue(s, 'prio')).toBeNull()
    expect(deltaOf(5, null)).toBeNull()
    expect(deltaOf(5, 3)).toBe(2)
  })

  it('finds a row\'s sheet by id, then by name when the link is missing', () => {
    const sheets = { sessions: 1, games: 1, team: null, players: [sheet('a', 'Alpha'), sheet(null, 'Bravo')] } as SessionSheets
    expect(sheetOf(sheets, { memberId: 'a', displayName: 'x' })?.displayName).toBe('Alpha')
    expect(sheetOf(sheets, { memberId: 'z', displayName: 'bravo' })?.displayName).toBe('Bravo')
    expect(sheetOf(null, { memberId: 'a', displayName: 'Alpha' })).toBeNull()
  })
})

describe('Empreinte', () => {
  it('means each axis over who knows it, compares like the sheet radar', () => {
    const m = meanRaw([raw(2), raw(4), null])!
    expect(m.kp).toBe(3)
    expect(m.fb).toBeNull()
    const axes = compareRaw(raw(2), raw(4))
    expect(axes.map((a) => a.key)).toEqual(['kp', 'kda', 'dmgm', 'eff', 'goldm', 'csm', 'gold15', 'cs15', 'xp15'])
    expect(axes[0]).toMatchObject({ player: 50, opponent: 100 })
    expect(compareRaw(null, raw(1))).toEqual([])
  })

  it('names the strongest and weakest axis against the team', () => {
    expect(strongWeak({ ...raw(1), kp: 2, csm: 0.5 }, raw(1))).toEqual({ strong: 'kp', weak: 'csm' })
  })
})

describe('rankIn / meanOf', () => {
  it('ranks with ties sharing the best place, lower-is-better when asked', () => {
    expect(rankIn([3, 5, 5, 1], 5)).toEqual({ rank: 1, of: 4 })
    expect(rankIn([3, 5, 5, 1], 1, true)).toEqual({ rank: 1, of: 4 })
    expect(rankIn([3, null], 3)).toBeNull()
    expect(meanOf([2, null, 4])).toBe(3)
  })
})
