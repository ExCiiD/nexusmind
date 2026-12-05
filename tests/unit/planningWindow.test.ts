import { describe, expect, it } from 'vitest'
import { GRID_MODES, columnAt, placeClock, placeInterval, rangeFromGrid, readGridMode, timeAt, windowHours, windowOf, windowParts } from '../../src/lib/planningWindow'

const D = new Date(2026, 11, 2) // Wednesday 2 December 2026
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()

describe('planning windows (Soirée 18h–6h, Matinée 6h–18h)', () => {
  it('maps the old stored views and defaults to the evening', () => {
    expect(readGridMode('esport')).toBe('evening')
    expect(readGridMode('day')).toBe('morning')
    expect(readGridMode('morning')).toBe('morning')
    expect(readGridMode('evening')).toBe('evening')
    // 05/12: « Globale » by default.
    expect(readGridMode(null)).toBe('global')
    expect(readGridMode('junk')).toBe('global')
  })

  it('labels 12 rows from the window start, across midnight', () => {
    expect(windowHours('evening')).toEqual([18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5])
    expect(windowHours('morning')).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
    expect(GRID_MODES.evening.hours * GRID_MODES.evening.rowHeight).toBe(384)
  })

  it('places a 23:00–01:30 scrim as one block in its evening column', () => {
    const p = placeInterval(at(2, 23), at(3, 1, 30), windowOf(D, 'evening'))
    expect(p).toEqual({ fromMin: 300, toMin: 450, clippedStart: false, clippedEnd: false })
    // Not in the next evening, nor in the morning of either day.
    expect(placeInterval(at(2, 23), at(3, 1, 30), windowOf(new Date(2026, 11, 3), 'evening'))).toBeNull()
    expect(placeInterval(at(2, 23), at(3, 1, 30), windowOf(D, 'morning'))).toBeNull()
  })

  it('puts a 03:00 event under the previous day in the evening view', () => {
    const c = columnAt(at(3, 3), [new Date(2026, 11, 1), D, new Date(2026, 11, 3)], 'evening')
    expect(c).toEqual({ index: 1, gridMin: 540 })
    // In the morning view, 03:00 is in no window.
    expect(columnAt(at(3, 3), [D, new Date(2026, 11, 3)], 'morning')).toBeNull()
  })

  it('clips at the window edges', () => {
    expect(placeInterval(at(2, 16), at(2, 19), windowOf(D, 'evening'))).toEqual({ fromMin: 0, toMin: 60, clippedStart: true, clippedEnd: false })
    expect(placeInterval(at(3, 5), at(3, 8), windowOf(D, 'evening'))).toEqual({ fromMin: 660, toMin: 720, clippedStart: false, clippedEnd: true })
    expect(placeInterval(at(2, 12), at(2, 18), windowOf(D, 'evening'))).toBeNull()
  })

  it('places clock windows of a date in the right column (D evening, then D+1 before 6:00)', () => {
    expect(windowParts(D, 'morning')).toHaveLength(1)
    expect(placeClock(D, 19 * 60, 23 * 60, D, 'evening')).toEqual({ fromMin: 60, toMin: 300 })
    expect(placeClock(new Date(2026, 11, 3), 0, 2 * 60, D, 'evening')).toEqual({ fromMin: 360, toMin: 480 })
    expect(placeClock(new Date(2026, 11, 3), 19 * 60, 23 * 60, D, 'evening')).toBeNull()
    expect(placeClock(D, 16 * 60, 20 * 60, D, 'morning')).toEqual({ fromMin: 600, toMin: 720 })
  })

  it('turns a drag into a real date and time', () => {
    // 01:00 in the Wednesday evening column is Thursday 01:00.
    expect(timeAt(D, 'evening', 7 * 60).getTime()).toBe(at(3, 1))
    const r = rangeFromGrid(D, 'evening', 7, 9)
    expect(r.day.getTime()).toBe(new Date(2026, 11, 3).getTime())
    expect([r.startHour, r.endHour]).toEqual([1, 3])
    // 23:00 → 02:00: starts on D, ends « le lendemain » (> 24).
    const x = rangeFromGrid(D, 'evening', 8, 5)
    expect(x.day.getTime()).toBe(D.getTime())
    expect([x.startHour, x.endHour]).toEqual([23, 26])
    // A click (no drag) is one hour; the morning view stays on its day.
    expect(rangeFromGrid(D, 'morning', 4, 4)).toEqual({ day: D, startHour: 10, endHour: 11 })
    // Never past the window's end.
    const last = rangeFromGrid(D, 'evening', 11, 14)
    expect([last.day.getTime(), last.startHour, last.endHour]).toEqual([new Date(2026, 11, 3).getTime(), 5, 6])
  })
})

// 05/12: « Globale », the default view, 06:00 → 05:00 the next morning.
describe('« Globale » window', () => {
  it('spans 23 hours across midnight', () => {
    const day = new Date(2026, 11, 7)
    const w = windowOf(day, 'global')
    expect(new Date(w.startMs).getHours()).toBe(6)
    expect((w.endMs - w.startMs) / 3_600_000).toBe(23)
    expect(windowHours('global')).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4])
    const parts = windowParts(day, 'global')
    expect(parts.map((p) => [p.date.getDate(), p.fromClock, p.toClock])).toEqual([[7, 360, 1440], [8, 0, 300]])
    // A scrim 23:00 → 01:30 is one block in its evening's column.
    expect(placeInterval(new Date(2026, 11, 7, 23).getTime(), new Date(2026, 11, 8, 1, 30).getTime(), w)).toEqual({ fromMin: 1020, toMin: 1170, clippedStart: false, clippedEnd: false })
  })
})
