/**
 * The Planning grid's two 12-hour windows (user, 02/12): « Soirée » 18:00 → 06:00 the next morning (the esport evening:
 * a scrim at 23:00–01:30 is one block in its evening's column) and « Journée » (« Matinée » until 05/12) 06:00 → 18:00. A day column D shows the
 * window that starts on D; everything is placed in minutes from that start, clipped at the window's edges.
 * Pure: no React, no DOM (tests/unit/planningWindow.test.ts).
 */

export type GridMode = 'global' | 'evening' | 'morning'

/** In the toggle's order: « Globale » first, the default (05/12). */
export const GRID_MODES: Record<GridMode, { startHour: number; hours: number; rowHeight: number }> = {
  // 05/12 (user: « ajoute une vue "globale" par défaut, qui va de 6h du mat à 5h du mat »): 23 hours, 06:00 → 05:00 the
  // next morning; its rows shrink to fit the height (WeekGrid fills the window, never under GLOBAL_MIN_ROW px).
  global: { startHour: 6, hours: 23, rowHeight: 24 },
  // 12 rows of 32 px: the week fits 1440 × 900 without scrolling (layout audit 02/12).
  evening: { startHour: 18, hours: 12, rowHeight: 32 },
  morning: { startHour: 6, hours: 12, rowHeight: 32 },
}

/** A column's window length in minutes (12 h, or 23 h for « Globale »). */
export function windowMin(mode: GridMode): number {
  return GRID_MODES[mode].hours * 60
}

/** The smallest hour row of « Globale » (23 rows hold 1024 × 768 without a page scroll). */
export const GLOBAL_MIN_ROW = 12

/**
 * The stored per-device choice; the old « esport » view is the evening, the old « day » view the morning. 05/12:
 * nothing stored (or unknown) is « Globale ».
 */
export function readGridMode(stored: string | null | undefined): GridMode {
  if (stored === 'morning' || stored === 'day') return 'morning'
  if (stored === 'evening' || stored === 'esport') return 'evening'
  return 'global'
}

/** Local midnight of a date. */
export function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** The window of the column `day`: its start and end, in ms (local time). */
export function windowOf(day: Date, mode: GridMode): { startMs: number; endMs: number } {
  const startMs = new Date(day.getFullYear(), day.getMonth(), day.getDate(), GRID_MODES[mode].startHour).getTime()
  return { startMs, endMs: startMs + windowMin(mode) * 60_000 }
}

/** The row labels, one per hour from the window's start: 18, 19 … 23, 0 … 5 (or 6 … 17). */
export function windowHours(mode: GridMode): number[] {
  const { startHour, hours } = GRID_MODES[mode]
  return Array.from({ length: hours }, (_, i) => (startHour + i) % 24)
}

/**
 * Where an interval sits in a column: minutes from the window's start, clipped to [0, 720]; null when it does not
 * overlap the window. `clippedStart` / `clippedEnd` say it runs past the window's edges.
 */
export function placeInterval(startMs: number, endMs: number, win: { startMs: number; endMs: number }):
  { fromMin: number; toMin: number; clippedStart: boolean; clippedEnd: boolean } | null {
  if (!(endMs > win.startMs) || !(startMs < win.endMs)) return null
  const from = Math.max(startMs, win.startMs), to = Math.min(endMs, win.endMs)
  return { fromMin: (from - win.startMs) / 60_000, toMin: (to - win.startMs) / 60_000, clippedStart: startMs < win.startMs, clippedEnd: endMs > win.endMs }
}

/**
 * The parts of a column's window as calendar dates and clock minutes, for what is stored per date and time of day
 * (common free windows, availability exceptions): the evening of D is D 18:00–24:00 then D+1 00:00–06:00.
 * `offsetMin` turns a clock minute of that date into minutes from the window's start.
 */
export function windowParts(day: Date, mode: GridMode): Array<{ date: Date; fromClock: number; toClock: number; offsetMin: number }> {
  const start = GRID_MODES[mode].startHour * 60
  const end = start + windowMin(mode)
  const d0 = dayStart(day)
  if (end <= 1440) return [{ date: d0, fromClock: start, toClock: end, offsetMin: -start }]
  const d1 = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1)
  return [
    { date: d0, fromClock: start, toClock: 1440, offsetMin: -start },
    { date: d1, fromClock: 0, toClock: end - 1440, offsetMin: 1440 - start },
  ]
}

/** A clock interval of one date (« 19:00 »–« 23:00 », minutes) in a column: minutes from the window's start, clipped; null outside. */
export function placeClock(date: Date, fromClock: number, toClock: number, day: Date, mode: GridMode): { fromMin: number; toMin: number } | null {
  const key = dayStart(date).getTime()
  for (const p of windowParts(day, mode)) {
    if (p.date.getTime() !== key) continue
    const s = Math.max(fromClock, p.fromClock), e = Math.min(toClock, p.toClock)
    if (e > s) return { fromMin: s + p.offsetMin, toMin: e + p.offsetMin }
  }
  return null
}

/** The real date and time of a grid position (minutes from the window's start of column `day`). */
export function timeAt(day: Date, mode: GridMode, gridMin: number): Date {
  const { startHour } = GRID_MODES[mode]
  // Built from the calendar fields, so a DST night keeps the clock hours of the labels.
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), startHour, gridMin)
}

/**
 * A drag in column `day` between grid hours `a` and `b` (0 … 12), as the range the event popup takes: the real day of
 * the start, its hour (< 24), and the end hour from that day's midnight (> 24 = « le lendemain »). At least one hour.
 */
export function rangeFromGrid(day: Date, mode: GridMode, a: number, b: number): { day: Date; startHour: number; endHour: number } {
  const lo = Math.max(0, Math.min(a, b)), hi = Math.min(GRID_MODES[mode].hours, Math.max(a, b, lo + 1))
  const start = timeAt(day, mode, lo * 60)
  const startHour = start.getHours() + start.getMinutes() / 60
  return { day: dayStart(start), startHour, endHour: startHour + (hi - lo) }
}

/** The column (index in `days`) and the grid minute of a moment, or null when no column's window holds it. */
export function columnAt(ms: number, days: Date[], mode: GridMode): { index: number; gridMin: number } | null {
  for (let i = 0; i < days.length; i++) {
    const w = windowOf(days[i], mode)
    if (ms >= w.startMs && ms < w.endMs) return { index: i, gridMin: (ms - w.startMs) / 60_000 }
  }
  return null
}
