import { describe, it, expect } from 'vitest'
import { staleDays, type TrackedKpi } from '../../src/pages/Coaching/followup/followupTypes'
import { kpiReading } from '../../src/pages/Coaching/followup/followupUi'
import { nextSession, sortPoints } from '../../src/pages/Coaching/followup/followupShared'

const now = new Date('2026-12-03T12:00:00Z')
const kpi = (o: Partial<TrackedKpi>): TrackedKpi => ({ id: 'k', key: 'k', label: 'K', sources: ['sheet'], format: 'pct', decimals: 0, better: 'up', target: 65, weekly: [44, 48, 52, 55, 58, 61], pointSetWeek: 2, ...o })

describe('Lot 19 · Suivi équipe view helpers', () => {
  it('flags a point with no news for 14 days or more, never a reached or dropped one', () => {
    expect(staleDays({ status: 'active', lastActivityAt: '2026-11-17T12:00:00Z' }, now)).toBe(16)
    expect(staleDays({ status: 'todo', lastActivityAt: '2026-11-20T12:00:00Z' }, now)).toBeNull()
    expect(staleDays({ status: 'reached', lastActivityAt: '2026-10-01T12:00:00Z' }, now)).toBeNull()
  })
  it('reads the progress since the point was set and the weeks to the target', () => {
    expect(kpiReading(kpi({}))).toEqual({ delta: 9, weeks: 3, weeksToTarget: 2, good: true })
    expect(kpiReading(kpi({ better: 'down', target: 1.5, weekly: [2.9, 2.6, 2.4, 2.3, 2.0, 1.9], pointSetWeek: 1 }))).toMatchObject({ weeks: 4, weeksToTarget: 3, good: true })
    expect(kpiReading(kpi({ weekly: [0.2, 0.4, 0.4, 0.4, 0.4, 0.4], pointSetWeek: 1, format: 'signed', target: 3 }))).toMatchObject({ delta: 0, good: null, weeksToTarget: null })
    expect(kpiReading(kpi({ weekly: [null, null, null, null, null, null] }))).toMatchObject({ delta: null })
  })
  it('picks the first session not started yet and sorts open points by deadline', () => {
    const s = (id: string, startsAt: string) => ({ eventId: id, startsAt, title: id, kind: '', state: 'empty' as const, visibleToPlayers: false })
    expect(nextSession([s('b', '2026-12-05T19:00:00Z'), s('a', '2026-12-01T19:00:00Z'), s('c', '2026-12-04T19:00:00Z')], now)?.eventId).toBe('c')
    const p = (id: string, status: 'todo' | 'active' | 'reached', dueDate: string | null) => ({ id, title: id, status, dueDate, kpiId: null, createdAt: '', lastActivityAt: '' })
    expect(sortPoints([p('r', 'reached', '2026-12-01'), p('late', 'active', '2026-12-20'), p('soon', 'todo', '2026-12-05'), p('none', 'active', null)]).map((x) => x.id)).toEqual(['soon', 'late', 'none', 'r'])
  })
})
