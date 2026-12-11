import { describe, expect, it } from 'vitest'
import type { DraftLogEntry, DraftPick } from '../../src/lib/analyst'
import {
  DEFAULT_DRAFT_STATS_FILTERS, computeDraftStats, draftOpponents, draftStats, filterDraftEntries, orderedBans, sampleLevel, winCell,
  type DraftStatsFilters,
} from '../../src/lib/draftStatsCore'

const NOW = Date.UTC(2026, 11, 11, 12)
const DAY = 86_400_000
const pick = (champion: string, role: DraftPick['role'] = null): DraftPick => ({ champion, role })

let n = 0
const entry = (o: Partial<DraftLogEntry> = {}): DraftLogEntry => ({
  id: 'e' + ++n, groupId: 'g', matchId: 'm' + n, source: 'scrim', playedAt: new Date(NOW - DAY).toISOString(), patch: '16.23',
  opponentName: 'Nova', opponentKey: 'nova', side: 'blue', win: true, durationSec: 1800,
  ourPicks: [pick('Gnar')], theirPicks: [pick('Jax')], ourBans: ['Zeri'], theirBans: ['Ahri'], pickOrder: null, notes: null,
  createdBy: null, createdAt: '', updatedAt: '', rosterCount: 5, ...o,
})
const many = (k: number, o: (i: number) => Partial<DraftLogEntry>) => Array.from({ length: k }, (_, i) => entry(o(i)))
const F = (o: Partial<DraftStatsFilters> = {}): DraftStatsFilters => ({ ...DEFAULT_DRAFT_STATS_FILTERS, period: 'season', ...o })

describe('sample thresholds', () => {
  it('none under 5, indicative 5-9, normal 10+', () => {
    expect([0, 4].map(sampleLevel)).toEqual(['none', 'none'])
    expect([5, 9].map(sampleLevel)).toEqual(['indicative', 'indicative'])
    expect([10, 40].map(sampleLevel)).toEqual(['normal', 'normal'])
  })
  it('winCell gives no winrate under 5 decided games', () => {
    expect(winCell(4, 4, 3)).toMatchObject({ winRate: null, level: 'none', games: 4 })
    expect(winCell(7, 5, 3)).toMatchObject({ winRate: 0.6, level: 'indicative' })
    expect(winCell(10, 10, 5)).toMatchObject({ winRate: 0.5, level: 'normal' })
  })
})

describe('filterDraftEntries', () => {
  it('period: 7d / 30d / season on playedAt', () => {
    const list = [entry({ playedAt: new Date(NOW - 3 * DAY).toISOString() }), entry({ playedAt: new Date(NOW - 20 * DAY).toISOString() }), entry({ playedAt: new Date(NOW - 60 * DAY).toISOString() })]
    expect(filterDraftEntries(list, F({ period: '7d' }), NOW).entries).toHaveLength(1)
    expect(filterDraftEntries(list, F({ period: '30d' }), NOW).entries).toHaveLength(2)
    expect(filterDraftEntries(list, F({ period: 'season' }), NOW).entries).toHaveLength(3)
    expect(filterDraftEntries(list, F({ period: 'split' }), NOW).entries).toHaveLength(3)
  })
  it('an unparsable date never passes', () => {
    expect(filterDraftEntries([entry({ playedAt: 'nope' })], F(), NOW).entries).toHaveLength(0)
  })
  it("source: manual counts in 'all', not in a named source", () => {
    const list = [entry({ source: 'manual' }), entry({ source: 'flex' }), entry({ source: 'scrim' }), entry({ source: 'tournament' })]
    expect(filterDraftEntries(list, F({ source: 'all' }), NOW).entries).toHaveLength(4)
    expect(filterDraftEntries(list, F({ source: 'scrim' }), NOW).entries.map((e) => e.source)).toEqual(['scrim'])
    expect(filterDraftEntries(list, F({ source: 'flex' }), NOW).entries.map((e) => e.source)).toEqual(['flex'])
  })
  it('roster minimum drops low counts but keeps a null rosterCount, flagged', () => {
    const list = [entry({ rosterCount: 2 }), entry({ rosterCount: 3 }), entry({ rosterCount: 5 }), entry({ rosterCount: null }), entry({ rosterCount: undefined })]
    const r = filterDraftEntries(list, F({ minRoster: 3 }), NOW)
    expect(r.entries).toHaveLength(4)
    expect(r.rosterUnknown).toBe(2)
    expect(filterDraftEntries(list, F({ minRoster: 5 }), NOW).entries).toHaveLength(3)
  })
  it('opponent filter by opponentKey, default all', () => {
    const list = [entry({ opponentKey: 'nova' }), entry({ opponentKey: 'aegis' }), entry({ opponentKey: null })]
    expect(filterDraftEntries(list, F({ opponentKey: 'aegis' }), NOW).entries).toHaveLength(1)
    expect(filterDraftEntries(list, F(), NOW).entries).toHaveLength(3)
  })
  it('lists the opponents by name', () => {
    expect(draftOpponents([entry({ opponentKey: 'b', opponentName: 'Zed' }), entry({ opponentKey: 'a', opponentName: 'Alpha' }), entry({ opponentKey: 'a' }), entry({ opponentKey: null })]))
      .toEqual([{ key: 'a', name: 'Alpha' }, { key: 'b', name: 'Zed' }])
  })
})

describe('1. bans against us', () => {
  it('counts in % of games with known opposing bans, with the count', () => {
    const s = computeDraftStats([
      entry({ theirBans: ['Ahri', 'Viego'] }), entry({ theirBans: ['Ahri'] }), entry({ theirBans: ['Kaisa'] }),
      entry({ theirBans: null }), entry({ theirBans: [] }),
    ])
    expect(s.bansAgainstUs.basis).toBe(3)
    expect(s.bansAgainstUs.rows[0]).toMatchObject({ champion: 'Ahri', count: 2, rate: { n: 2, of: 3 } })
    expect(s.bansAgainstUs.rows[0].rate.pct).toBeCloseTo(2 / 3)
    expect(s.bansAgainstUs.rows.map((r) => r.champion)).toEqual(['Ahri', 'Kaisa', 'Viego'])
  })
  it('excludes flex games from stats 1 to 3 even with source all, and says how many', () => {
    const s = draftStats([entry({ source: 'flex', theirBans: ['Ahri'] }), entry({ source: 'scrim', theirBans: ['Viego'] }), entry({ source: 'manual', theirBans: ['Viego'] })], F(), NOW)
    expect(s.bansAgainstUs.basis).toBe(2)
    expect(s.bansAgainstUs.rows.map((r) => r.champion)).toEqual(['Viego'])
    expect(s.flexExcluded).toBe(1)
    expect(s.bansBySide.blue.games).toBe(2)
    expect(s.games).toBe(3)
  })
})

describe('2. ban rate of our champions', () => {
  it('only champions picked 3+ times, share of games banned', () => {
    const list = [
      ...many(4, (i) => ({ ourPicks: [pick('Gnar')], theirBans: i < 3 ? ['Gnar'] : ['Ahri'] })),
      ...many(2, () => ({ ourPicks: [pick('Orianna')], theirBans: ['Orianna'] })),
    ]
    const rows = computeDraftStats(list).banRateOfOurPicks
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ champion: 'Gnar', picked: 4, banned: 3, rate: { n: 3, of: 4 } })
  })
  it('does not count games without known opposing bans or flex games', () => {
    const list = [...many(3, () => ({ ourPicks: [pick('Gnar')], theirBans: null })), entry({ source: 'flex', ourPicks: [pick('Gnar')], theirBans: ['Gnar'] })]
    expect(computeDraftStats(list).banRateOfOurPicks).toHaveLength(0)
  })
})

describe('3. bans by side and phases', () => {
  it('splits by our side', () => {
    const s = computeDraftStats([
      entry({ side: 'blue', ourBans: ['A'], theirBans: ['B'] }), entry({ side: 'red', ourBans: ['A'], theirBans: ['C'] }), entry({ side: 'red', ourBans: null, theirBans: ['C'] }),
    ])
    expect(s.bansBySide.blue.games).toBe(1)
    expect(s.bansBySide.red.games).toBe(2)
    expect(s.bansBySide.red.theirs[0]).toMatchObject({ champion: 'C', count: 2 })
    expect(s.bansBySide.blue.ours[0].champion).toBe('A')
  })
  it('phase from a typed pick order with 5 complete bans: bans 1-3 then 4-5', () => {
    const e = entry({ pickOrder: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], theirBans: ['B1', 'B2', 'B3', 'B4', 'B5'], ourBans: ['O1', 'O2'] })
    expect(orderedBans(e, 'them').map((b) => b.phase)).toEqual([1, 1, 1, 2, 2])
    // incomplete bans: no phase invented
    expect(orderedBans(e, 'us').map((b) => b.phase)).toEqual([null, null])
    const s = computeDraftStats([e])
    const b4 = s.bansBySide.blue.theirs.find((r) => r.champion === 'B4')!
    expect(b4).toMatchObject({ phase1: 0, phase2: 1, phaseUnknown: 0 })
    expect(s.bansBySide.blue.ours[0]).toMatchObject({ phaseUnknown: 1 })
  })
  it('no phase without a pick order', () => {
    const e = entry({ pickOrder: null, theirBans: ['B1', 'B2', 'B3', 'B4', 'B5'] })
    expect(orderedBans(e, 'them').every((b) => b.phase === null)).toBe(true)
  })
  it('actions give the exact order, even with an incomplete ban list', () => {
    const steps = [
      { step: 1, kind: 'ban', team: 'us', champion: 'U1' }, { step: 2, kind: 'ban', team: 'them', champion: 'T1' },
      { step: 3, kind: 'ban', team: 'us', champion: 'U2' }, { step: 4, kind: 'ban', team: 'them', champion: null },
      { step: 5, kind: 'ban', team: 'us', champion: 'U3' }, { step: 6, kind: 'ban', team: 'them', champion: 'T3' },
      { step: 7, kind: 'pick', team: 'us', champion: 'Gnar' },
      { step: 14, kind: 'ban', team: 'them', champion: 'T4' }, { step: 15, kind: 'ban', team: 'us', champion: 'U4' },
    ]
    const e = entry({ actions: steps, pickOrder: null, ourBans: ['U1'], theirBans: ['T1'] })
    expect(orderedBans(e, 'us')).toEqual([{ champion: 'U1', phase: 1 }, { champion: 'U2', phase: 1 }, { champion: 'U3', phase: 1 }, { champion: 'U4', phase: 2 }])
    // the empty step keeps its place: T3 is their 3rd ban, T4 their 4th
    expect(orderedBans(e, 'them')).toEqual([{ champion: 'T1', phase: 1 }, { champion: 'T3', phase: 1 }, { champion: 'T4', phase: 2 }])
    expect(orderedBans(entry({ actions: { steps } }), 'us')).toHaveLength(4)
  })
  it('garbage in actions falls back to the list', () => {
    expect(orderedBans(entry({ actions: 'x', theirBans: ['A'] }), 'them')).toEqual([{ champion: 'A', phase: null }])
    expect(orderedBans(entry({ actions: [1, null], theirBans: ['A'] }), 'them')).toEqual([{ champion: 'A', phase: null }])
  })
})

describe('4. picks that hurt most', () => {
  const vs = (champion: string, wins: number, losses: number, extra: Partial<DraftLogEntry> = {}) =>
    [...many(wins, () => ({ theirPicks: [pick(champion)], win: true, ...extra })), ...many(losses, () => ({ theirPicks: [pick(champion)], win: false, ...extra }))]

  it('sorts by winrate ascending then games, with the delta against our global winrate', () => {
    const s = computeDraftStats([...vs('Jax', 1, 5), ...vs('Syndra', 3, 3), ...vs('Ahri', 3, 3), ...vs('Zed', 6, 0)])
    // global: wins 13 / 24
    expect(s.global).toMatchObject({ games: 24, wins: 13 })
    const t = s.hurtfulPicks.table
    expect(t.map((r) => r.champion)).toEqual(['Jax', 'Ahri', 'Syndra', 'Zed'])
    expect(t[0].cell.winRate).toBeCloseTo(1 / 6)
    expect(t[0].delta).toBeCloseTo(1 / 6 - 13 / 24)
    expect(t[3].delta).toBeGreaterThan(0)
  })
  it('breaks equal winrates by games descending', () => {
    const s = computeDraftStats([...vs('A', 2, 3), ...vs('B', 4, 6)])
    expect(s.hurtfulPicks.table.map((r) => r.champion)).toEqual(['B', 'A'])
  })
  it('only 5+ games enter the table, the others go to the fold', () => {
    const s = computeDraftStats([...vs('Jax', 0, 5), ...vs('Rare', 0, 4), ...vs('Once', 0, 1)])
    expect(s.hurtfulPicks.table.map((r) => r.champion)).toEqual(['Jax'])
    expect(s.hurtfulPicks.fold.map((r) => r.champion)).toEqual(['Rare', 'Once'])
    expect(s.hurtfulPicks.fold[0].cell.winRate).toBeNull()
  })
  it('a null result counts in games but not in the winrate; too few decided = no winrate, last in order', () => {
    const list = [...vs('Jax', 1, 4), ...many(2, () => ({ theirPicks: [pick('Jax')], win: null })), ...many(5, () => ({ theirPicks: [pick('Lux')], win: null }))]
    const s = computeDraftStats(list)
    const jax = s.hurtfulPicks.table.find((r) => r.champion === 'Jax')!
    expect(jax).toMatchObject({ games: 7 })
    expect(jax.cell).toMatchObject({ decided: 5, wins: 1, level: 'indicative' })
    expect(jax.cell.winRate).toBeCloseTo(0.2)
    const lux = s.hurtfulPicks.table.find((r) => r.champion === 'Lux')!
    expect(lux.cell.winRate).toBeNull()
    expect(lux.delta).toBeNull()
    expect(s.hurtfulPicks.table.map((r) => r.champion)).toEqual(['Jax', 'Lux'])
  })
  it('a champion listed twice in a game counts once', () => {
    const s = computeDraftStats([entry({ theirPicks: [pick('Jax'), pick('Jax')] })])
    expect(s.mostPickedAgainst.rows[0].count).toBe(1)
  })
  it('flex games stay in picks and winrates (they follow the source filter)', () => {
    const s = draftStats([...vs('Jax', 0, 5, { source: 'flex' })], F(), NOW)
    expect(s.hurtfulPicks.table).toHaveLength(1)
  })
})

describe('5. most picked against us', () => {
  it('count, share with its base, our winrate when the threshold is met', () => {
    const list = [
      ...many(5, (i) => ({ theirPicks: [pick('Jax')], win: i < 2 })),
      ...many(2, () => ({ theirPicks: [pick('Lux')], win: true })),
      entry({ theirPicks: [] }),
    ]
    const s = computeDraftStats(list)
    expect(s.mostPickedAgainst.basis).toBe(7)
    expect(s.mostPickedAgainst.rows[0]).toMatchObject({ champion: 'Jax', count: 5, rate: { n: 5, of: 7 } })
    expect(s.mostPickedAgainst.rows[0].cell).toMatchObject({ level: 'indicative', winRate: 0.4 })
    expect(s.mostPickedAgainst.rows[1].cell.winRate).toBeNull()
  })
})

describe('6. and also', () => {
  it('winrate by side, null wins left out', () => {
    const list = [
      ...many(5, (i) => ({ side: 'blue' as const, win: i < 4 })), ...many(3, () => ({ side: 'red' as const, win: false })), entry({ side: 'red', win: null }),
    ]
    const s = computeDraftStats(list)
    expect(s.bySide.blue).toMatchObject({ games: 5, wins: 4, winRate: 0.8, level: 'indicative' })
    expect(s.bySide.red).toMatchObject({ games: 4, decided: 3, winRate: null, level: 'none' })
  })
  it('our most played picks with winrate, our most frequent bans', () => {
    const list = [...many(3, () => ({ ourPicks: [pick('Gnar'), pick('Orianna')], ourBans: ['Zeri'] })), entry({ ourPicks: [pick('Gnar')], ourBans: ['Azir'] }), entry({ ourBans: null })]
    const s = computeDraftStats(list)
    expect(s.ourMostPlayed.rows[0]).toMatchObject({ champion: 'Gnar', games: 5 })
    expect(s.ourMostPlayed.rows[1]).toMatchObject({ champion: 'Orianna', games: 3 })
    expect(s.ourMostBanned.basis).toBe(4)
    expect(s.ourMostBanned.rows[0]).toMatchObject({ champion: 'Zeri', count: 3, rate: { n: 3, of: 4 } })
  })
  it('opposing picks per lane when the role is known', () => {
    const list = [entry({ theirPicks: [pick('Jax', 'TOP'), pick('Ezreal', 'ADC'), pick('Lux')] }), entry({ theirPicks: [pick('Jax', 'TOP')] })]
    const s = computeDraftStats(list)
    expect(s.theirPicksByLane.TOP).toEqual([{ champion: 'Jax', count: 2 }])
    expect(s.theirPicksByLane.ADC).toEqual([{ champion: 'Ezreal', count: 1 }])
    expect(s.theirPicksByLane.MID).toEqual([])
  })
})

describe('empty and totals', () => {
  it('nothing in, nothing out, no NaN', () => {
    const s = computeDraftStats([])
    expect(s.games).toBe(0)
    expect(s.global.winRate).toBeNull()
    expect(s.bansAgainstUs).toEqual({ basis: 0, rows: [] })
    expect(s.hurtfulPicks).toEqual({ table: [], fold: [] })
  })
  it('draftStats reports the roster-unknown count of the kept rows', () => {
    const s = draftStats([entry({ rosterCount: null }), entry({ rosterCount: 1 }), entry({ rosterCount: 4 })], F(), NOW)
    expect(s.games).toBe(2)
    expect(s.rosterUnknown).toBe(1)
  })
})
