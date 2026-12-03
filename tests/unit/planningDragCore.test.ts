import { beforeAll, describe, expect, it } from 'vitest'
import { fillRowHeight, grabOffsetMin, gridMinuteAt, movedTimes, snapMinutes } from '@/lib/planningDragCore'

// Europe/Paris: winter time starts on Sunday 25 October 2026.
beforeAll(() => { process.env.TZ = 'Europe/Paris' })
const local = (m: number, d: number, h: number, min = 0) => new Date(2026, m - 1, d, h, min).toISOString()

describe('drag an event in the week grid', () => {
  it('snaps to 5 minutes', () => {
    expect(snapMinutes(62)).toBe(60)
    expect(snapMinutes(63)).toBe(65)
    expect(gridMinuteAt(48, 32)).toBe(90) // 1.5 rows of 32 px
  })

  it('moves to another day and time, keeping the length', () => {
    const e = { startsAt: local(10, 20, 20), endsAt: local(10, 20, 22, 30) } // Tue 20:00–22:30
    // Evening view, Thursday 22 column, pointer at grid 123 min (20:03) holding the card 0 min after its start → 20:05.
    expect(movedTimes(e, new Date(2026, 9, 22), 'evening', 123, 0)).toEqual({ startsAt: local(10, 22, 20, 5), endsAt: local(10, 22, 22, 35) })
    // Held 30 min after its start: the start is the pointer minus 30.
    expect(movedTimes(e, new Date(2026, 9, 22), 'evening', 240, 30).startsAt).toBe(local(10, 22, 21, 30))
  })

  it('keeps the +1 of an event ending the next day, also in the morning view', () => {
    const late = { startsAt: local(10, 20, 23), endsAt: local(10, 21, 1, 30) } // 23:00 → 01:30 the next day
    expect(movedTimes(late, new Date(2026, 9, 21), 'evening', 300, 0)).toEqual({ startsAt: local(10, 21, 23), endsAt: local(10, 22, 1, 30) })
    expect(movedTimes(late, new Date(2026, 9, 21), 'morning', 60, 0)).toEqual({ startsAt: local(10, 21, 7), endsAt: local(10, 21, 9, 30) })
  })

  it('stays inside the window: past the top it starts at the window start, past the bottom 5 min before its end', () => {
    const e = { startsAt: local(10, 20, 20), endsAt: local(10, 20, 21) }
    expect(movedTimes(e, new Date(2026, 9, 22), 'evening', -40, 0).startsAt).toBe(local(10, 22, 18))
    expect(movedTimes(e, new Date(2026, 9, 22), 'evening', 900, 0).startsAt).toBe(local(10, 23, 5, 55))
  })

  it('keeps the clock hours across the change to winter time (the length in real time)', () => {
    expect(new Date(2026, 9, 24).getTimezoneOffset()).not.toBe(new Date(2026, 9, 26).getTimezoneOffset())
    const e = { startsAt: local(10, 24, 20), endsAt: local(10, 24, 22) }
    expect(movedTimes(e, new Date(2026, 9, 26), 'evening', 120, 0)).toEqual({ startsAt: local(10, 26, 20), endsAt: local(10, 26, 22) })
  })

  it('reads the grab offset and the row height that fills the screen', () => {
    expect(grabOffsetMin(local(10, 20, 20), Date.parse(local(10, 20, 20, 45)))).toBe(45)
    expect(fillRowHeight(600, 'evening')).toBe(50)
    expect(fillRowHeight(200, 'evening')).toBe(28)
  })
})
