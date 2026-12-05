/**
 * Planning › drag an event in the week grid (DECISIONS 03/12): to another day and another time, on a 5-minute step,
 * keeping its length. Pure: positions in grid minutes (from the column's window start, lib/planningWindow), dates in
 * local time. An event that ends the next day keeps its « +1 »: the length is kept in milliseconds.
 */
import { GRID_MODES, timeAt, windowMin, type GridMode } from './planningWindow'

export const DRAG_STEP_MIN = 5
/** The pointer must travel this far before a press becomes a drag (a plain click still opens the card). */
export const DRAG_THRESHOLD_PX = 4

export const snapMinutes = (min: number, step = DRAG_STEP_MIN) => Math.round(min / step) * step

/** Grid minute under the pointer: `y` px from the top of the column's body, `rowHeight` px an hour. */
export function gridMinuteAt(y: number, rowHeight: number): number {
  return (y / rowHeight) * 60
}

/**
 * Where the event lands: the column `day`, the pointer at `pointerMin` (grid minutes) holding the event `grabMin`
 * minutes after its start. The start snaps to 5 minutes and stays inside the column's window; the length is kept.
 */
export function movedTimes(
  event: { startsAt: string; endsAt: string },
  day: Date,
  mode: GridMode,
  pointerMin: number,
  grabMin: number,
): { startsAt: string; endsAt: string } {
  const length = Date.parse(event.endsAt) - Date.parse(event.startsAt)
  const startMin = Math.min(windowMin(mode) - DRAG_STEP_MIN, Math.max(0, snapMinutes(pointerMin - grabMin)))
  const start = timeAt(day, mode, startMin)
  return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + length).toISOString() }
}

/** The minutes between the event's start and the point grabbed (`pointerMs`, a real time): kept while dragging. */
export function grabOffsetMin(eventStartsAt: string, pointerMs: number): number {
  return (pointerMs - Date.parse(eventStartsAt)) / 60_000
}

/** The grid's hour height that fills `availablePx` (the window's 12 hours), never under `minRow` px. */
export function fillRowHeight(availablePx: number, mode: GridMode, minRow = 28): number {
  return Math.max(minRow, Math.floor(availablePx / GRID_MODES[mode].hours))
}
