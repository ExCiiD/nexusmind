import { describe, expect, it } from 'vitest'
import {
  COMPARE_DEFAULT_PERIOD, COMPARE_MAX_PLAYERS, COMPARE_MIN_GAMES, STAT_ROWS, compareWindow, defaultSelection, gridColumn, gridRows, gridValue, picksFor, refKey, rowVerdict, statCell,
  type ComparePlayerStats } from '../../src/lib/trialCompare'
import { rosterForCompare } from '../../src/lib/rosterCore'
import type { TrialCandidate, TrialEvaluation } from '../../src/lib/trials'
import { defaultTeamGrid, roundsAsEvaluations } from '../../src/lib/teamEval'
const GRID = defaultTeamGrid()

const NOW = Date.UTC(2026, 11, 12, 15)
const DAY = 86_400_000
const ev = (criterion: string, score: number, by = 'a', at = '2026-12-10T10:00:00Z'): TrialEvaluation =>
  ({ id: `${criterion}-${by}-${at}`, candidateId: 'c', criterion, score, note: null, createdBy: by, createdAt: at })
const cand = (o: Partial<TrialCandidate> & { id: string }): TrialCandidate => ({
  groupId: 'g', displayName: o.id, role: 'ADC', userId: null, status: 'trialing', periodStart: null, periodEnd: null, notes: null, guestId: null, guest: null,
  decidedAt: null, games: [], evaluations: [], createdBy: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...o,
})

describe('compareWindow', () => {
  it('trials: from the earliest trial start to now', () => {
    const w = compareWindow('trials', [cand({ id: 'a', periodStart: '2026-12-05' }), cand({ id: 'b', periodStart: '2026-12-01' }), cand({ id: 'c' })], NOW)
    expect(w).toEqual({ from: Date.UTC(2026, 11, 1), to: NOW + 1 })
  })
  it('trials without a period, or starting later: the last 30 days', () => {
    expect(compareWindow('trials', [cand({ id: 'a' }), cand({ id: 'b', periodStart: '2026-12-20' })], NOW)).toEqual({ from: NOW - 30 * DAY, to: NOW + 1 })
  })
  it('last 7 days, the default (decision 12/12)', () => {
    expect(COMPARE_DEFAULT_PERIOD).toBe('last7')
    expect(compareWindow('last7', [cand({ id: 'a', periodStart: '2026-12-01' })], NOW)).toEqual({ from: NOW - 7 * DAY, to: NOW + 1 })
  })
  it('season and last 30 days', () => {
    expect(compareWindow('season', [], NOW).from).toBe(Date.UTC(2026, 0, 1))
    expect(compareWindow('last30', [cand({ id: 'a', periodStart: '2026-12-01' })], NOW).from).toBe(NOW - 30 * DAY)
  })
})

describe('gridColumn', () => {
  it('averages the staff per criterion and per family, each member counted once (latest score)', () => {
    const col = gridColumn([
      ev('technical.mechanics', 2, 'a', '2026-12-01T00:00:00Z'), ev('technical.mechanics', 4, 'a', '2026-12-02T00:00:00Z'), ev('technical.mechanics', 5, 'b'),
      ev('technical.abilities', 3, 'a'), ev('communication.flow', 2, 'b'), ev('Disponibilité', 1, 'a'),
    ], GRID, 'ADC')
    expect(col.byCriterion.get('technical.mechanics')).toBe(4.5)
    expect(col.byFamily.get('technical')).toBe(3.8) // (4.5 + 3) / 2 = 3.75
    expect(col.byFamily.get('communication')).toBe(2)
    expect(col.byFamily.get('mental')).toBeNull()
    expect(col.byCriterion.has('Disponibilité')).toBe(false)
    expect(col.raters).toBe(2)
  })
  it('gridRows: overall, then the 4 families and their 14 criteria, labels of the lane', () => {
    const rows = gridRows(GRID, 'ADC')
    expect(rows).toHaveLength(19)
    expect(rows[0]).toEqual({ kind: 'overall' })
    expect(rows.filter((r) => r.kind === 'family').map((r) => (r as { family: string }).family)).toEqual(['technical', 'tactical', 'mental', 'communication'])
    expect(rows[1]).toMatchObject({ kind: 'family', label: 'Technical' })
    expect(rows[2]).toMatchObject({ kind: 'criterion', key: 'technical.mechanics', label: 'Mechanics (kiting, spacing, last hit)' })
    expect(gridValue(null, rows[0])).toBeNull()
  })
})

describe('gridColumn of a roster player (12/12)', () => {
  it('reads their evaluation rounds: each author\'s latest score, averaged', () => {
    const rounds = [
      { id: 'r1', groupId: 'g', playerId: 'u', lane: 'ADC' as const, visible: false, note: null, createdBy: 'a', createdAt: '2026-11-01T00:00:00Z', scores: [{ criterion: 'technical.mechanics', score: 2, note: null }] },
      { id: 'r2', groupId: 'g', playerId: 'u', lane: 'ADC' as const, visible: true, note: null, createdBy: 'a', createdAt: '2026-12-01T00:00:00Z', scores: [{ criterion: 'technical.mechanics', score: 4, note: null }] },
      { id: 'r3', groupId: 'g', playerId: 'u', lane: 'ADC' as const, visible: true, note: null, createdBy: 'b', createdAt: '2026-12-02T00:00:00Z', scores: [{ criterion: 'technical.mechanics', score: 5, note: null }] },
    ]
    const col = gridColumn(roundsAsEvaluations(rounds), GRID, 'ADC')
    expect(col.byCriterion.get('technical.mechanics')).toBe(4.5)
    expect(col.raters).toBe(2)
  })
})

describe('rowVerdict', () => {
  it('best and gap over the values that count', () => {
    expect(rowVerdict([3.5, 4.5, null, 4])).toEqual({ best: 4.5, gap: 1 })
    expect(rowVerdict([3.1, 2.8], true)).toEqual({ best: 2.8, gap: expect.closeTo(0.3) })
  })
  it('no best when one value counts or all are equal', () => {
    expect(rowVerdict([4, null])).toEqual({ best: null, gap: null })
    expect(rowVerdict([4, 4])).toEqual({ best: null, gap: 0 })
  })
})

describe('statCell', () => {
  const wr = STAT_ROWS.find((r) => r.key === 'wr')!
  const vs = STAT_ROWS.find((r) => r.key === 'vsMin')!
  const p = (games: number): ComparePlayerStats => ({ key: 'k', displayName: 'x', games, sources: { flex: games, scrim: 0, tournament: 0 }, avgDurationSec: 1800,
    stats: { winRate: 60, averages: { visionScore: 30 }, shares: {} } as never })
  it('counts from COMPARE_MIN_GAMES games, 3 since 12/12', () => {
    expect(COMPARE_MIN_GAMES).toBe(3)
    expect(statCell(wr, p(COMPARE_MIN_GAMES))).toEqual({ value: 60, counts: true })
    expect(statCell(wr, p(COMPARE_MIN_GAMES - 1)).counts).toBe(false)
  })
  it('per-minute figures use the mean game length', () => {
    expect(statCell(vs, p(6)).value).toBe(1)
  })
  it('no stats: the games are 0, the rest is empty', () => {
    expect(statCell(STAT_ROWS[0], { ...p(0), stats: null })).toEqual({ value: 0, counts: false })
    expect(statCell(wr, null)).toEqual({ value: null, counts: false })
  })
  it('the net gap of WR is 10 points (decision 12/12)', () => {
    expect(wr.net).toBe(10)
  })
})

describe('picksFor / defaultSelection', () => {
  const candidates = [
    cand({ id: 't1', status: 'trialing' }), cand({ id: 't2', status: 'invited' }), cand({ id: 't3', status: 'rejected' }),
    cand({ id: 't4', status: 'kept' }), cand({ id: 'm1', role: 'MID' }),
  ]
  const roster = [
    { id: 'r1', displayName: 'Rook', role: 'ADC', status: 'starter', scoutingId: null },
    { id: 'r2', displayName: 'Lyss', role: 'adc', status: 'substitute', scoutingId: null, userId: 'u2' },
    { id: 'r3', displayName: 'Opp', role: 'ADC', status: 'substitute', scoutingId: 'sc' },
    { id: 'r4', displayName: 'Nyra', role: 'MID', status: 'substitute', scoutingId: null },
  ]
  it('the lane only: candidates (no refused) then the roster, subs before the starter, no scouted rows', () => {
    const picks = picksFor('ADC', candidates, roster)
    expect(picks.find((p) => refKey(p.ref) === 'r:r2')?.userId).toBe('u2')
    expect(picks.map((p) => [refKey(p.ref), p.kind])).toEqual([['t:t1', 'trialing'], ['t:t2', 'invited'], ['t:t4', 'kept'], ['r:r2', 'sub'], ['r:r1', 'starter']])
  })
  it('opens with the file it came from, the candidates on trial or invited, then the subs, keeping a free slot', () => {
    const picks = picksFor('ADC', candidates, roster)
    expect(defaultSelection(picks, 't2').map(refKey)).toEqual(['t:t2', 't:t1', 'r:r2'])
    expect(defaultSelection(picks, 't4').map(refKey)).toEqual(['t:t4', 't:t1', 't:t2'])
    expect(defaultSelection(picks, null).length).toBeLessThan(COMPARE_MAX_PLAYERS)
  })
})

describe('rosterForCompare (audit beta.5: one roster everywhere)', () => {
  const line = (id: string, name: string, role: string, status: string, userId: string | null = null) => ({ id, userId, displayName: name, ign: name, tagLine: 'EUW', puuid: null, role, status, scoutingId: null })
  const player = (name: string, lane: string | null, status: 'starter' | 'sub' | 'trial', userId: string | null = null) => ({ id: 'x', name, lane, laneSource: 'lineup', status, isTrial: status === 'trial', userId, guestId: null, trialId: null, teamMemberId: null, keys: { riotId: `${name}#EUW`, name } })
  const roster = (players: ReturnType<typeof player>[]) => ({ lanes: [], byLane: {}, unplaced: [], players, conflicts: [] }) as unknown as Parameters<typeof rosterForCompare>[1]
  it('takes lane and status from the roster, keeps the published line as the stats target', () => {
    const out = rosterForCompare([line('r1', 'Kaito', 'MID', 'substitute')], roster([player('Kaito', 'TOP', 'starter')]))
    expect(out).toEqual([expect.objectContaining({ id: 'r1', role: 'TOP', status: 'starter' })])
  })
  it('leaves out a published line the roster does not hold (left, trial, no lane)', () => {
    const out = rosterForCompare([line('r1', 'Soren', 'MID', 'substitute'), line('r2', 'Theo', 'ADC', 'substitute'), line('r3', 'Nyx', 'MID', 'starter')],
      roster([player('Theo', 'ADC', 'trial'), player('Nyx', null, 'sub')]))
    expect(out).toEqual([])
  })
  it('matches by account first', () => {
    const out = rosterForCompare([line('r1', 'OldName', 'ADC', 'substitute', 'u1')], roster([player('NewName', 'ADC', 'sub', 'u1')]))
    expect(out.map((m) => [m.id, m.status])).toEqual([['r1', 'substitute']])
  })
  it('falls back to the published lines while the roster is empty (still loading)', () => {
    expect(rosterForCompare([line('r1', 'Kaito', 'TOP', 'starter')], roster([]))).toHaveLength(1)
  })
})
