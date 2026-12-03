import { beforeAll, describe, expect, it } from 'vitest'
import type { CalendarEvent } from '@/lib/calendar'
import { planCopyLastWeek, shiftLocalDays } from '@/lib/planningCopyCore'

// Europe/Paris: winter time starts on Sunday 25 October 2026 (03:00 → 02:00).
beforeAll(() => { process.env.TZ = 'Europe/Paris' })

const ev = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e', groupId: 'g', kind: 'scrim', title: 'Scrim', startsAt: '', endsAt: '', notes: 'notes', linkedScrimId: 'sc1',
  attendeeScope: 'whole_team', attendeeUserIds: ['a', 'b'], responses: [{ userId: 'a', status: 'confirmed', note: null, respondedAt: '' }],
  createdBy: 'me', createdAt: '', updatedAt: '', ...over,
})
const local = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).toISOString()

describe('reprendre la semaine dernière', () => {
  it('keeps the local hour across the change to winter time', () => {
    // The two dates really are on both sides of the change (else this test would prove nothing).
    expect(new Date(2026, 9, 21).getTimezoneOffset()).not.toBe(new Date(2026, 9, 28).getTimezoneOffset())
    const next = new Date(shiftLocalDays(local(2026, 10, 21, 20), 7))
    expect([next.getDate(), next.getHours(), next.getMinutes()]).toEqual([28, 20, 0])
  })

  it('recreates last week only, as a blank card, in time order', () => {
    const weekStart = new Date(2026, 9, 26) // Monday 26 October
    const last = [
      ev({ id: '2', kind: 'team_review', title: 'Review', startsAt: local(2026, 10, 22, 21), endsAt: local(2026, 10, 22, 22), attendeeScope: 'custom', attendeeUserIds: ['a'] }),
      ev({ id: '1', startsAt: local(2026, 10, 21, 20), endsAt: local(2026, 10, 21, 23) }),
      ev({ id: 'old', startsAt: local(2026, 10, 12, 20), endsAt: local(2026, 10, 12, 21) }), // two weeks ago
    ]
    const { toCreate, skipped } = planCopyLastWeek(last, [], weekStart)
    expect(skipped).toBe(0)
    expect(toCreate).toEqual([
      { kind: 'scrim', title: 'Scrim', startsAt: local(2026, 10, 28, 20), endsAt: local(2026, 10, 28, 23), notes: null, linkedScrimId: null, attendeeScope: 'whole_team' },
      { kind: 'team_review', title: 'Review', startsAt: local(2026, 10, 29, 21), endsAt: local(2026, 10, 29, 22), notes: null, linkedScrimId: null, attendeeScope: 'custom', attendeeUserIds: ['a'] },
    ])
  })

  it('skips an event of the same type already at that time, not another type', () => {
    const weekStart = new Date(2026, 9, 26)
    const last = [ev({ startsAt: local(2026, 10, 21, 20), endsAt: local(2026, 10, 21, 23) })]
    expect(planCopyLastWeek(last, [ev({ startsAt: local(2026, 10, 28, 20), endsAt: local(2026, 10, 28, 22) })], weekStart)).toMatchObject({ toCreate: [], skipped: 1 })
    expect(planCopyLastWeek(last, [ev({ kind: 'flex', startsAt: local(2026, 10, 28, 20), endsAt: local(2026, 10, 28, 22) })], weekStart).toCreate).toHaveLength(1)
  })
})
