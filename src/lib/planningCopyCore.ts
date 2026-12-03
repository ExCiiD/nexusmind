/**
 * Planning › « Reprendre la semaine dernière » (DECISIONS 03/12): last week's events, recreated in the week shown.
 * - Same type, title, weekday and hours (+7 days in LOCAL time: a summer/winter time change keeps 20:00 at 20:00),
 *   same people concerned (the same scope; a hand-picked list is copied as it is).
 * - A blank card: no notes, no linked scrim or match detail (opponent, format), no player answers.
 * - No duplicate: an event of the same type that already starts at the same time in the week shown is skipped.
 * Pure: the page lists both weeks and creates what this returns.
 */
import type { CalendarEvent, NewEventInput } from './calendar'

/** The same local wall-clock time, `days` later (Date#setDate keeps the local hour across a DST change). */
export function shiftLocalDays(iso: string, days: number): string {
  const d = new Date(iso)
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

export interface CopyPlan {
  toCreate: NewEventInput[]
  /** Last week's events already in the week shown (same type, same start). */
  skipped: number
}

/**
 * @param lastWeek the events of the week before the one shown (only those starting in [weekStart − 7 d, weekStart) count)
 * @param thisWeek the events already in the week shown
 */
export function planCopyLastWeek(lastWeek: readonly CalendarEvent[], thisWeek: readonly CalendarEvent[], weekStart: Date): CopyPlan {
  const from = new Date(weekStart)
  from.setDate(from.getDate() - 7)
  const there = new Set(thisWeek.map((e) => `${e.kind}|${new Date(e.startsAt).getTime()}`))
  const toCreate: NewEventInput[] = []
  let skipped = 0
  for (const e of [...lastWeek].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const at = Date.parse(e.startsAt)
    if (!(at >= from.getTime() && at < weekStart.getTime())) continue
    const startsAt = shiftLocalDays(e.startsAt, 7)
    const key = `${e.kind}|${Date.parse(startsAt)}`
    if (there.has(key)) { skipped++; continue }
    there.add(key)
    const custom = e.attendeeScope === 'custom'
    toCreate.push({
      kind: e.kind,
      title: e.title,
      startsAt,
      endsAt: shiftLocalDays(e.endsAt, 7),
      notes: null,
      linkedScrimId: null,
      attendeeScope: e.attendeeScope,
      ...(custom ? { attendeeUserIds: [...e.attendeeUserIds] } : {}),
    })
  }
  return { toCreate, skipped }
}
