import { describe, it, expect, vi } from 'vitest'
import { buildSessionUnits, localDay, summarizeSessionUnits, type UnitGame, type UnitSession } from '../../src/lib/sessionUnitsCore'
import { loadSessionSummaryFromSync } from '../../src/lib/sessionUnitsData'

const s = (id: string, over: Partial<UnitSession> = {}): UnitSession => ({ id, objectiveId: 'vision_control', date: '2026-11-29T18:00:00Z', status: 'completed', ...over })
const g = (id: string, sessionId: string | null, end: string, reviewed = false): UnitGame => ({ id, sessionId, gameEndAt: end, reviewed })
const CONTAINER = s('box', { objectiveId: '__review_only__', status: 'closed', date: '2026-11-01T00:00:00Z' })

describe('buildSessionUnits (the History rule)', () => {
  it('each game joins its session; the off-session games of one day form a session of their own', () => {
    // The same case as tests/unit/historyGroups.test.ts (Front).
    const units = buildSessionUnits([s('s1'), CONTAINER], [
      g('g1', 's1', '2026-11-29T20:00:00Z'), g('g2', 's1', '2026-11-29T19:00:00Z'),
      g('g3', 'box', '2026-11-28T21:00:00Z'), g('g4', null, '2026-11-28T15:00:00Z'), g('g5', 'box', '2026-11-27T12:00:00Z'),
    ])
    expect(units.map((u) => [u.key, u.games.length, u.kind])).toEqual([['s:s1', 2, 'session'], ['d:2026-11-28', 2, 'day'], ['d:2026-11-27', 1, 'day']])
  })

  it('never counts the container itself, nor a game twice; a session Ascend started by itself is a session already', () => {
    const auto = s('auto', { objectiveId: '', date: '2026-11-28T20:00:00Z' })
    const units = buildSessionUnits([CONTAINER, auto, s('empty', { status: 'active', date: '2026-11-30T09:00:00Z' })], [
      g('a1', 'auto', '2026-11-28T21:00:00Z'), g('b1', 'box', '2026-11-28T22:00:00Z'),
    ])
    expect(units.map((u) => u.key).sort()).toEqual(['d:2026-11-28', 's:auto', 's:empty'])
    expect(units.flatMap((u) => u.games).length).toBe(2)
  })

  it('the day is the local one (a game at 23:30 UTC is the next day in UTC+1)', () => {
    expect(localDay('2026-11-28T23:30:00Z', -60)).toBe('2026-11-29')
    expect(buildSessionUnits([], [g('x', null, '2026-11-28T23:30:00Z')], -60)[0].key).toBe('d:2026-11-29')
  })
})

describe('summarizeSessionUnits', () => {
  const NOW = Date.parse('2026-12-01T12:00:00Z') // Tuesday, week of 30/11
  it('counts day sessions as completed sessions, the review rate over every game, weeks in a row', () => {
    const units = buildSessionUnits([s('s1', { date: '2026-11-24T18:00:00Z' }), s('s2', { status: 'active', date: '2026-12-01T10:00:00Z' }), CONTAINER], [
      g('a', 's1', '2026-11-24T19:00:00Z', true), g('b', 'box', '2026-11-18T20:00:00Z'), g('c', 'box', '2026-11-30T20:00:00Z', true), g('d', 's2', '2026-12-01T11:00:00Z'),
    ])
    expect(summarizeSessionUnits(units, { now: NOW })).toEqual({
      sessions: 4, completed: 3, daySessions: 2, games: 4, reviewed: 2, reviewRate: 0.5, thisWeek: 2, weeksInARow: 3,
    })
  })

  it('an empty week ends the streak; this week counts only once it has a session', () => {
    const units = buildSessionUnits([CONTAINER], [g('a', 'box', '2026-11-24T19:00:00Z'), g('b', 'box', '2026-11-10T19:00:00Z')])
    expect(summarizeSessionUnits(units, { now: NOW })).toMatchObject({ thisWeek: 0, weeksInARow: 1, sessions: 2 })
    expect(summarizeSessionUnits([], { now: NOW })).toMatchObject({ sessions: 0, reviewRate: null, weeksInARow: 0 })
  })
})

describe('loadSessionSummaryFromSync (web)', () => {
  it('reads the player own synced rows only and applies the same rule', async () => {
    const eqs: Array<[string, unknown]> = []
    const data: Record<string, unknown[]> = {
      Session: [{ id: 's1', objectiveId: 'wave', date: '2026-11-24T18:00:00Z', status: 'completed' }, { id: 'box', objectiveId: '__review_only__', date: '2026-11-01T00:00:00Z', status: 'closed' }],
      Game: [{ id: 'a', sessionId: 's1', gameEndAt: '2026-11-24T19:00:00Z', reviewActionAt: null }, { id: 'b', sessionId: 'box', gameEndAt: '2026-11-30T20:00:00Z', reviewActionAt: '2026-11-30T21:00:00Z' }],
      Review: [{ gameId: 'a' }],
    }
    const from = vi.fn(() => {
      let table = ''
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'order']) c[m] = vi.fn(() => c)
      c.eq = vi.fn((col: string, v: unknown) => { eqs.push([col, v]); if (col === 'table_name') table = String(v); return c })
      c.range = vi.fn(() => Promise.resolve({ data: data[table] ?? [], error: null }))
      return c
    })
    const out = await loadSessionSummaryFromSync({ from } as never, 'u1', Date.parse('2026-12-01T12:00:00Z'))
    expect(out).toMatchObject({ sessions: 2, completed: 2, daySessions: 1, games: 2, reviewed: 2, reviewRate: 1 })
    expect(eqs.filter(([c]) => c === 'user_id').every(([, v]) => v === 'u1')).toBe(true)
  })
})
