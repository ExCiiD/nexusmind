import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { formatHour, formatTime } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { gridKindLabel, type PendingRequestBlock } from '@/lib/planningStaffView'
import { matchBadgeText } from '@/lib/matchEventView'
import { useTranslation } from 'react-i18next'
import { X, Check, AlertTriangle, CheckSquare, ListTodo } from 'lucide-react'
import type { Task } from '@/lib/teamOps'
import { cn } from '@/lib/utils'
import type { AvailabilityException, AvailabilityRule, CalendarEvent, CommonFreeWindow } from '@/lib/calendar'
import type { ScrimSummary } from '@/lib/scrims'
import { KIND_STYLE, attendanceOf, availableAnyTime, kindTint, localDateKey } from '@/lib/planningView'
import { GLOBAL_MIN_ROW, GRID_MODES, columnAt, placeClock, placeInterval, rangeFromGrid, timeAt, windowHours, windowOf, type GridMode } from '@/lib/planningWindow'
import { DRAG_THRESHOLD_PX, fillRowHeight, grabOffsetMin, gridMinuteAt, movedTimes } from '@/lib/planningDragCore'
import { MatchBadge } from './MatchBadge'

export { GRID_MODES, type GridMode }

/** A slot to create: the real day of its start, the start hour (< 24) and the end hour from that day's midnight (> 24 = the next day). */
export interface HourRange { day: Date; startHour: number; endHour: number }

const RAIL_WIDTH = 12 // px, the per-day "my availability" rail

const toDateKey = localDateKey
const dateOfKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d) }
const clockOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

/**
 * Week planning grid (redesign 17/11/2026, PLAN_GESTION_EQUIPE §9). Two
 * drag surfaces per day: the main lane (team events, staff only) and a thin
 * right rail (your own availability). Common-availability windows of the
 * starters are shaded behind the events; each event shows how many of its
 * attendees are free at that time.
 *
 * 02/12 (user): two 12-hour views, « Soirée » 18:00 → 06:00 and « Journée » (« Matinée » until 05/12) 06:00 → 18:00 (src/lib/planningWindow.ts). A
 * day column shows the window that starts on that day: in « Soirée », 01:00 on Thursday is in Wednesday's column.
 */
interface Props {
  days: Date[]
  mode: GridMode
  events: CalendarEvent[]
  scrims: ScrimSummary[]
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  starterIds: string[]
  commonFree: CommonFreeWindow[]
  myAvailabilityExceptions: AvailabilityException[]
  canEditCalendar: boolean
  /** § 17: the events whose session has a prep (« Préparation prête »). */
  prepReady?: Set<string>
  onSelectEventRange: (range: HourRange) => void
  onSelectAvailabilityRange: (range: HourRange) => void
  onRemoveAvailabilityException: (id: string) => void
  onEventClick: (event: CalendarEvent) => void
  /**
   * 03/12: an event dragged to another day or time (5-min step, same length). Given only to those who may edit the
   * events (EventPopup's right); without it the cards cannot be grabbed.
   */
  onEventMove?: (event: CalendarEvent, to: { startsAt: string; endsAt: string }) => void
  /** Event highlighted in the side inspector. */
  selectedEventId?: string | null
  /** Lot 25: event requests still waiting for the staff, drawn dashed until they are answered. */
  requests?: PendingRequestBlock[]
  onRequestClick?: (id: string) => void
  /** 07/12 (Bien-être : alertes sur le planning): events a player may miss → the card greyed, with this warning. */
  atRisk?: Map<string, string>
  /** 10/12/2026: MY tasks due each day (planningView.myTasksByDay), a chip in the day's header; never anyone else's. */
  tasksByDay?: Map<string, Task[]>
  onTasksClick?: (day: Date) => void
}

export function WeekGrid({
  days, mode, events, scrims, rules, exceptions, starterIds, commonFree, myAvailabilityExceptions, canEditCalendar, prepReady,
  onSelectEventRange, onSelectAvailabilityRange, onRemoveAvailabilityException, onEventClick, onEventMove, selectedEventId,
  requests = [], onRequestClick, atRisk, tasksByDay, onTasksClick,
}: Props) {
  const { t, i18n } = useTranslation()
  // Lot 25: 0-23 h or AM/PM (Paramètres › Apparence).
  const clock = useClockMode()
  const hhmm = (min: number) => formatTime(new Date(2000, 0, 1, 0, min), clock)
  const shortH = (d: Date) => formatTime(d, clock)
  const { hours: HOURS, rowHeight: BASE_ROW } = GRID_MODES[mode]
  const columnRefs = useRef<Array<HTMLDivElement | null>>([])

  // 03/12 (« un grand vide sous le planning »): the hours stretch so the week fills the window's height, down to the
  // scroll area's bottom padding; never under 28 px an hour (then the page scrolls).
  const frameRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const [fitRow, setFitRow] = useState<number | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const body = bodyRef.current, frame = frameRef.current
      if (!body || !frame || body.offsetParent === null) return
      const root = body.closest('[data-scroll-root]') as HTMLElement | null
      const top = body.getBoundingClientRect().top
      const scrollbar = frame.offsetHeight - frame.clientHeight - 2 // a horizontal scrollbar under the grid
      let bottom = window.innerHeight
      let scrolled = 0
      if (root) {
        const r = root.getBoundingClientRect()
        bottom = r.top + root.clientHeight - parseFloat(getComputedStyle(root).paddingBottom || '0')
        scrolled = root.scrollTop
      }
      // 03/12: down to 18 px an hour (1024 × 768 holds the 12 hours without a page scroll).
      const next = fillRowHeight(bottom - (top + scrolled) - 2 - Math.max(0, scrollbar), mode, mode === 'global' ? GLOBAL_MIN_ROW : 18)
      setFitRow((cur) => (cur === next ? cur : next))
    }
    measure()
    window.addEventListener('resize', measure)
    // The app shell's body never resizes: watch the page content (a card loading above the grid moves it down).
    const ro = new ResizeObserver(measure)
    const root = bodyRef.current?.closest('[data-scroll-root]')
    for (const el of [document.body, root, root?.firstElementChild]) if (el) ro.observe(el)
    return () => { window.removeEventListener('resize', measure); ro.disconnect() }
  }, [mode])
  const ROW = fitRow ?? BASE_ROW

  // 03/12: drag an event to another day / time. The press becomes a drag after DRAG_THRESHOLD_PX (a plain click still
  // opens the card); a ghost shows where it lands; released outside the grid, or Escape, cancels.
  const [moving, setMoving] = useState<{ id: string; dayIndex: number; startsAt: string; endsAt: string } | null>(null)
  const suppressClick = useRef(false)
  const columnUnder = (clientX: number, clientY: number): number | null => {
    for (let i = 0; i < days.length; i++) {
      const r = columnRefs.current[i]?.getBoundingClientRect()
      if (r && clientX >= r.left && clientX < r.right && clientY >= r.top && clientY < r.bottom) return i
    }
    return null
  }
  const minuteIn = (dayIndex: number, clientY: number) => {
    const r = columnRefs.current[dayIndex]?.getBoundingClientRect()
    return r ? gridMinuteAt(clientY - r.top, ROW) : 0
  }
  const beginMove = (e: CalendarEvent) => (pe: React.PointerEvent) => {
    if (!onEventMove || pe.button !== 0) return
    const x0 = pe.clientX, y0 = pe.clientY
    const col0 = columnUnder(x0, y0)
    const grab = col0 === null ? 0 : grabOffsetMin(e.startsAt, timeAt(days[col0], mode, minuteIn(col0, y0)).getTime())
    let dragging = false
    let target: { startsAt: string; endsAt: string } | null = null
    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_THRESHOLD_PX) return
      dragging = true
      const col = columnUnder(ev.clientX, ev.clientY)
      if (col === null) { target = null; setMoving(null); return }
      target = movedTimes(e, days[col], mode, minuteIn(col, ev.clientY), grab)
      setMoving({ id: e.id, dayIndex: col, ...target })
    }
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, true)
      setMoving(null)
      if (!dragging) return
      // The click that follows the release must not open the card.
      suppressClick.current = true
      setTimeout(() => { suppressClick.current = false }, 0)
      if (commit && target && target.startsAt !== e.startsAt) onEventMove(e, target)
    }
    const onUp = () => finish(true)
    const onCancel = () => finish(false)
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false) } }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, true)
  }
  // Grid hours (0 … 12 from the window's start) while dragging.
  const [drag, setDrag] = useState<{ dayIndex: number; lane: 'event' | 'availability'; startHour: number; endHour: number } | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id) }, [])

  const hourAt = useCallback((dayIndex: number, clientY: number): number => {
    const el = columnRefs.current[dayIndex]
    if (!el) return 0
    const rect = el.getBoundingClientRect()
    // 04/12/2026: the hour row under the pointer (floor), not the nearest line (round sent a click in the lower half
    // of a row to the next hour). A drag covers every row it touches: rows a to b give the range a → b + 1.
    return Math.min(HOURS - 1, Math.max(0, Math.floor((clientY - rect.top) / ROW)))
  }, [HOURS, ROW])

  const beginDrag = (dayIndex: number, lane: 'event' | 'availability') => (e: React.MouseEvent) => {
    if (lane === 'event' && !canEditCalendar) return
    e.preventDefault()
    const hour = hourAt(dayIndex, e.clientY)
    setDrag({ dayIndex, lane, startHour: hour, endHour: hour })
    const onMove = (ev: MouseEvent) => setDrag((prev) => (prev ? { ...prev, endHour: hourAt(dayIndex, ev.clientY) } : prev))
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      // Grid hours → the real day and time (a drag at 01:00 in Wednesday's evening is Thursday 01:00).
      const end = hourAt(dayIndex, ev.clientY)
      const range: HourRange = rangeFromGrid(days[dayIndex], mode, Math.min(hour, end), Math.max(hour, end) + 1)
      if (lane === 'event') onSelectEventRange(range)
      else onSelectAvailabilityRange(range)
      setDrag(null)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const labels = windowHours(mode)
  const gridHeight = HOURS * ROW
  const top = (gridMin: number) => (gridMin / 60) * ROW
  const todayKey = toDateKey(now)
  const nowAt = columnAt(now.getTime(), days, mode)
  const total = starterIds.length
  const offset = -now.getTimezoneOffset() / 60
  const tzLabel = `UTC${offset >= 0 ? '+' : ''}${offset}`

  return (
    <div ref={frameRef} className="overflow-x-auto rounded-xl border border-hextech-border-dim bg-hextech-black/60" data-grid-mode={mode} data-row-height={ROW}>
      {/* Audit v2 (07/12): the seven days fit 1024 × 768 (744 px of content: the week showed Mon–Sat, Saturday cut, with a
          scrollbar and no cue). Under 620 px the frame still scrolls sideways. */}
      <div className="flex min-w-[620px]">
        {/* Time column */}
        <div className="relative shrink-0 border-r border-hextech-border-dim" style={{ width: 64 }}>
          <div className="flex h-14 items-end justify-center border-b border-hextech-border-dim bg-hextech-black pb-2 font-mono text-xs text-hextech-text-dim">{tzLabel}</div>
          <div ref={bodyRef} className="relative" style={{ height: gridHeight }}>
            {labels.map((h, i) => (
              // Audit v2: small rows (« Globale » at 1024 × 768) centre their label in the row instead of pushing it over the next.
              <div key={i} className={cn('flex justify-center border-b border-hextech-border-dim/40 font-mono text-[11px] text-hextech-text', ROW < 20 ? 'items-center leading-none' : 'pt-1', h === 0 && 'border-t border-t-hextech-gold/40')} style={{ height: ROW }}>
                {/* 07/12 (user: « le layering »): a label never covers another — the hour the now-label lands on steps aside. */}
                <span className={cn(nowAt && Math.abs(i * ROW + 10 - top(nowAt.gridMin)) < 16 && 'invisible')}>{formatHour(h, clock)}</span>
              </div>
            ))}
            {nowAt && (
              <span className="absolute left-1 z-raised -translate-y-1/2 rounded bg-hextech-red px-1 font-mono text-xs font-bold text-hextech-black" style={{ top: top(nowAt.gridMin) }}>
                {hhmm(now.getHours() * 60 + now.getMinutes())}
              </span>
            )}
          </div>
        </div>

        {days.map((day, dayIndex) => {
          const key = toDateKey(day)
          const isToday = key === todayKey
          const win = windowOf(day, mode)
          const placedEvents = events.flatMap((e) => {
            const p = placeInterval(Date.parse(e.startsAt), Date.parse(e.endsAt), win)
            return p ? [{ e, p }] : []
          })
          // 07/12: events at the same time sit side by side in the column instead of on top of each other.
          const eventLanes = laneLayout(placedEvents.map((x) => x.p))
          const placedScrims = scrims.flatMap((s) => {
            const st = Date.parse(s.scheduledAt)
            const p = placeInterval(st, st + s.durationMin * 60_000, win)
            return p ? [{ s, p }] : []
          })
          const placedFree = commonFree.flatMap((w) => {
            const p = placeClock(dateOfKey(w.date), clockOf(w.startTime), clockOf(w.endTime) || 1440, day, mode)
            return p ? [p] : []
          })
          const placedExceptions = myAvailabilityExceptions.filter((ex) => ex.available).flatMap((ex) => {
            const p = placeClock(dateOfKey(ex.date), ex.startTime ? clockOf(ex.startTime) : 0, ex.endTime ? clockOf(ex.endTime) || 1440 : 1440, day, mode)
            return p ? [{ ex, p }] : []
          })
          // Lot 25: a request that overlaps an event shares the column with it (the event on the left half).
          const placedRequests = requests.flatMap((r) => {
            const p = placeInterval(Date.parse(r.startsAt), Date.parse(r.endsAt), win)
            return p ? [{ r, p }] : []
          })
          const overlaps = (a: { fromMin: number; toMin: number }, b: { fromMin: number; toMin: number }) => a.fromMin < b.toMin && b.fromMin < a.toMin
          const free = total ? availableAnyTime(rules, exceptions, starterIds, key) : 0
          const dayTasks = tasksByDay?.get(key) ?? []
          const openTasks = dayTasks.filter((x) => x.status === 'open').length
          const isDraggingHere = drag?.dayIndex === dayIndex
          const draftStart = isDraggingHere ? Math.min(drag.startHour, drag.endHour) : null
          const draftEnd = isDraggingHere ? Math.min(HOURS, Math.max(drag.startHour, drag.endHour) + 1) : null

          return (
            <div key={key} className={cn('min-w-[80px] flex-1 border-r border-hextech-border-dim/60 last:border-r-0', isToday && 'bg-hextech-gold/[0.03]')}>
              {/* Day header: the date of the window's start (the evening's day) */}
              <div className="flex h-14 flex-col items-center justify-center gap-1 border-b border-hextech-border-dim bg-hextech-black">
                <div className={cn('flex items-center gap-1.5 font-condensed text-base font-extrabold uppercase tracking-wide', isToday ? 'text-hextech-gold' : 'text-hextech-text-bright')}>
                  {day.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')} {day.getDate()}
                  {isToday && <span className="rounded bg-hextech-gold px-1 font-mono text-xs font-bold text-hextech-black">{t('planning.grid.today')}</span>}
                </div>
                {(total > 0 || dayTasks.length > 0) && (
                  <div className="flex max-w-full items-center gap-1">
                    {total > 0 && (
                      <span title={t('planning.grid.dayAvail', { free, total })} className={cn('truncate rounded px-1.5 font-mono text-xs', free === total ? 'bg-hextech-green/20 text-hextech-green' : 'text-hextech-text-dim')}>
                        {/* 10/12: next to the tasks chip, below 1280 px the count alone (« 5/5 »), the full text in the tooltip. */}
                        {dayTasks.length > 0 ? (
                          <>
                            <span className="xl:hidden" aria-hidden>{free}/{total}</span>
                            <span className="max-xl:sr-only">{t('planning.grid.dayAvail', { free, total })}</span>
                          </>
                        ) : t('planning.grid.dayAvail', { free, total })}
                      </span>
                    )}
                    {/* 10/12: my tasks due this day, in the header's own line (the grid below is unchanged, nothing covers it). */}
                    {dayTasks.length > 0 && (
                      <button type="button" data-testid="day-tasks"
                        onClick={() => onTasksClick?.(day)}
                        title={dayTasks.map((x) => `${x.status === 'done' ? '✓ ' : ''}${x.title}`).join('\n')}
                        aria-label={t('planning.tasks.chip', { count: dayTasks.length, open: openTasks })}
                        className={cn('inline-flex shrink-0 items-center gap-0.5 rounded border px-1 font-mono text-xs leading-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                          openTasks > 0 ? 'border-link/60 bg-link/15 text-link hover:bg-link/25' : 'border-hextech-border-dim text-hextech-text-dim line-through hover:text-hextech-text')}>
                        {openTasks > 0 ? <ListTodo className="h-3 w-3" aria-hidden /> : <CheckSquare className="h-3 w-3" aria-hidden />}
                        {openTasks > 0 ? openTasks : dayTasks.length}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="relative flex" style={{ height: gridHeight }} data-day={key}>
                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer drag shortcut; keyboard users create events with "+ New event" (#36). */}
                <div
                  ref={(el) => { columnRefs.current[dayIndex] = el }}
                  className={cn('relative flex-1', canEditCalendar && 'cursor-cell')}
                  onMouseDown={beginDrag(dayIndex, 'event')}
                >
                  {labels.map((h, i) => {
                    const inFree = placedFree.some((w) => w.fromMin <= i * 60 && i * 60 < w.toMin)
                    return (
                      <div key={i} className={cn('group/cell relative border-b border-hextech-border-dim/30', h === 0 && 'border-t border-t-hextech-gold/30')} style={{ height: ROW }}>
                        {canEditCalendar && !drag && !moving && (
                          <span className={cn('pointer-events-none absolute right-1 top-1 z-[1] rounded px-1 font-mono text-xs font-bold uppercase opacity-0 transition-opacity group-hover/cell:opacity-100',
                            inFree ? 'bg-hextech-green/25 text-hextech-green' : 'bg-hextech-gold/20 text-hextech-gold')}>
                            {inFree ? t('planning.grid.hoverFree') : t('planning.grid.hoverAdd', { h })}
                          </span>
                        )}
                      </div>
                    )
                  })}

                  {/* Every starter free: shaded zone behind events */}
                  {/* 07/12 (user: layering): an event never sits on the band's « 5/5 DISPO » label — the label moves to the
                      band's bottom when an event covers its top, and steps aside when both ends are taken. */}
                  {placedFree.map((w, i) => {
                    const labelMin = (34 / ROW) * 60
                    const busy = [...placedEvents.map((x) => x.p), ...placedScrims.map((x) => x.p), ...placedRequests.map((x) => x.p)]
                    const takes = (from: number, to: number) => busy.some((b) => b.fromMin < to && b.toMin > from)
                    const atTop = !takes(w.fromMin, w.fromMin + labelMin)
                    const atBottom = !atTop && !takes(w.toMin - labelMin, w.toMin)
                    return (
                      <div key={i} title={`${total}/${total} ${t('planning.grid.free')}`}
                        className={cn('pointer-events-none absolute inset-x-0 flex flex-col border-y border-hextech-green/30 bg-hextech-green/[0.16] px-1.5 py-1 font-mono text-xs leading-tight text-hextech-green/80', atBottom && 'justify-end')}
                        style={{ top: top(w.fromMin), height: ((w.toMin - w.fromMin) / 60) * ROW }}>
                        {(atTop || atBottom) && <span>{total}/{total}<br />{t('planning.grid.free')}</span>}
                      </div>
                    )
                  })}

                  {placedScrims.map(({ s, p }) => {
                    const st = new Date(s.scheduledAt)
                    return (
                      <EventCard key={`scrim-${s.id}`} accent={KIND_STYLE.scrim.accent} tag={t('planning.tag.scrim')}
                        time={`${shortH(st)}–${shortH(new Date(st.getTime() + s.durationMin * 60_000))}`} title={s.opponent ? `${s.title} vs ${s.opponent}` : s.title}
                        top={top(p.fromMin)} height={((p.toMin - p.fromMin) / 60) * ROW} />
                    )
                  })}

                  {placedEvents.map(({ e, p }, evIndex) => {
                    const count = attendanceOf(e, rules, exceptions)
                    const label = gridKindLabel(e, t)
                    return (
                      <EventCard key={e.id} accent={(KIND_STYLE[e.kind] ?? KIND_STYLE.other).accent} tag={label.full} shortTag={label.short}
                        half={placedRequests.some((x) => overlaps(x.p, p)) ? 'left' : undefined}
                        time={`${shortH(new Date(e.startsAt))}–${shortH(new Date(e.endsAt))}`} title={e.title} notes={e.notes}
                        badge={e.match ? <MatchBadge match={e.match} className="mt-0.5" /> : undefined}
                        badgeText={e.match ? matchBadgeText(e.match) : null}
                        prepLabel={prepReady?.has(e.id) ? t('sessionPrep.ready') : undefined}
                        attendance={count.total ? { free: count.present, total: count.total, declined: count.declined } : undefined}
                        declinedLabel={count.declined ? t('planning.grid.declined', { count: count.declined }) : undefined}
                        riskLabel={atRisk?.get(e.id)}
                        top={top(p.fromMin)} height={((p.toMin - p.fromMin) / 60) * ROW} selected={selectedEventId === e.id}
                        lane={eventLanes[evIndex]} maxBottom={gridHeight}
                        onClick={() => { if (!suppressClick.current) onEventClick(e) }}
                        onPointerDown={onEventMove ? beginMove(e) : undefined} lifted={moving?.id === e.id} />
                    )
                  })}

                  {placedRequests.map(({ r, p }) => (
                    <RequestCard key={`req-${r.id}`} block={r} time={`${shortH(new Date(r.startsAt))}–${shortH(new Date(r.endsAt))}`} top={top(p.fromMin)} height={((p.toMin - p.fromMin) / 60) * ROW}
                      half={placedEvents.some((x) => overlaps(x.p, p)) ? 'right' : undefined} onClick={onRequestClick ? () => onRequestClick(r.id) : undefined} />
                  ))}

                  {/* The ghost of a dragged event: where it lands, with its new times. */}
                  {moving?.dayIndex === dayIndex && (() => {
                    const p = placeInterval(Date.parse(moving.startsAt), Date.parse(moving.endsAt), win)
                    if (!p) return null
                    const s = new Date(moving.startsAt), en = new Date(moving.endsAt)
                    return (
                      <div className="pointer-events-none absolute inset-x-1 z-[7] rounded-md border-2 border-dashed border-hextech-gold bg-hextech-gold/15 px-2 py-1 font-mono text-xs font-bold text-hextech-gold"
                        style={{ top: top(p.fromMin), height: Math.max(((p.toMin - p.fromMin) / 60) * ROW, 22) }}>
                        {hhmm(s.getHours() * 60 + s.getMinutes())}–{hhmm(en.getHours() * 60 + en.getMinutes())}
                      </div>
                    )
                  })()}

                  {isDraggingHere && drag.lane === 'event' && draftStart !== null && draftEnd !== null && (
                    <div className="pointer-events-none absolute inset-x-1 rounded-md border-2 border-dashed border-hextech-gold bg-hextech-gold/15"
                      style={{ top: draftStart * ROW, height: (draftEnd - draftStart) * ROW }} />
                  )}
                </div>

                {/* My availability rail */}
                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer drag shortcut; keyboard users use "My availability" (#36). */}
                <div
                  className="relative shrink-0 cursor-pointer border-l border-hextech-border-dim/40 bg-black/20 hover:bg-hextech-green/5"
                  style={{ width: RAIL_WIDTH }}
                  title={t('planning.grid.railHint')}
                  onMouseDown={beginDrag(dayIndex, 'availability')}
                >
                  {placedExceptions.map(({ ex, p }) => (
                    <button key={`${ex.id}-${p.fromMin}`} title={t('planning.grid.removeAvail')}
                      onMouseDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => { ev.stopPropagation(); onRemoveAvailabilityException(ex.id) }}
                      className="group absolute inset-x-0 flex items-center justify-center rounded-sm border border-hextech-green/60 bg-hextech-green/30 hover:bg-hextech-red/40"
                      style={{ top: top(p.fromMin), height: Math.max(((p.toMin - p.fromMin) / 60) * ROW, 8) }}>
                      <X className="hidden h-2.5 w-2.5 text-white group-hover:block" />
                    </button>
                  ))}
                  {isDraggingHere && drag.lane === 'availability' && draftStart !== null && draftEnd !== null && (
                    <div className="pointer-events-none absolute inset-x-0 rounded-sm border-2 border-dashed border-hextech-green bg-hextech-green/20"
                      style={{ top: draftStart * ROW, height: (draftEnd - draftStart) * ROW }} />
                  )}
                </div>

                {/* Current time line */}
                {nowAt?.index === dayIndex && <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-hextech-red" style={{ top: top(nowAt.gridMin) }} />}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Bumps when the web fonts finish loading: a card measured with the fallback font measures again. */
function useFontsVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (!fonts) return undefined
    let alive = true
    const bump = () => { if (alive) setV((x) => x + 1) }
    void fonts.ready.then(bump)
    fonts.addEventListener?.('loadingdone', bump)
    return () => { alive = false; fonts.removeEventListener?.('loadingdone', bump) }
  }, [])
  return v
}

/** The card's width and height, to pick what still fits without cutting a word (Lot 25, Révision 1). */
function useBox<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setBox((cur) => (cur && cur.w === el.clientWidth && cur.h === el.clientHeight ? cur : { w: el.clientWidth, h: el.clientHeight }))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box] as const
}

/** Lot 25: a request waiting for the staff, dashed, « ? » when nothing else fits; its detail in the tooltip. */
function RequestCard({ block, time, top, height, half, onClick }: { block: PendingRequestBlock; time: string; top: number; height: number; half?: 'right'; onClick?: () => void }) {
  const { t } = useTranslation()
  const [ref, box] = useBox<HTMLDivElement>()
  const narrow = !!box && box.w < 80
  const short = !!box && box.h < 40
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      ref={ref as never}
      title={`${block.title} · ${time} · ${block.who}`}
      onMouseDown={(ev: React.MouseEvent) => ev.stopPropagation()}
      onClick={onClick ? (ev: React.MouseEvent) => { ev.stopPropagation(); onClick() } : undefined}
      data-request-block={block.id}
      className={cn('absolute z-[5] flex flex-col overflow-hidden rounded-md border-2 border-dashed border-hextech-gold/70 px-1.5 py-1 text-left',
        'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,0.05)_6px_12px)]', half === 'right' ? 'left-1/2 right-1' : 'inset-x-1')}
      style={{ top: top + 1, height: Math.max(height, 24) - 2 }}
    >
      {narrow ? <span aria-hidden className="m-auto font-mono text-sm font-bold text-hextech-gold">?</span> : (
        <>
          <span className="whitespace-nowrap font-mono text-xs font-bold uppercase text-hextech-gold">{t('planning.requests.gridTag')}</span>
          {!short && <span className="whitespace-nowrap font-mono text-xs text-hextech-text-bright">{time}</span>}
          {!short && <span className="truncate text-xs text-hextech-text">{block.who}</span>}
        </>
      )}
    </Tag>
  )
}

function EventCard({ accent, tag, shortTag, half, time, title, notes, badge, badgeText, prepLabel, attendance, declinedLabel, riskLabel, top, height, selected, onClick, onPointerDown, lifted, lane, maxBottom }: {
  /** 07/12: a player may miss it (wellbeing alert): the card is greyed, this line comes first under the head. */
  riskLabel?: string
  /** 07/12: its place among the events overlapping it (i of n), side by side. */
  lane?: { i: number; n: number }
  /** 07/12: the column's height — a card never runs past it (the minimum height near the bottom). */
  maxBottom?: number
  /** The badge's text, for the tooltip when the badge does not fit. */
  badgeText?: string | null
  /** § 17 « Préparation prête ». */
  prepLabel?: string
  /** Lot 25: the type's short label (« Scrim », « 1:1 ») when the full one does not fit; a dot when neither does. */
  shortTag?: string
  /** Lot 25: sharing the column with a request (the event on the left half). */
  half?: 'left'
  /** 03/12: grabs the card to move it (only for those who may edit it). */
  onPointerDown?: (e: React.PointerEvent) => void
  /** Being dragged: drawn faded under its ghost. */
  lifted?: boolean
  accent: string
  tag: string
  /** #49: « vs X · BO3 » on a Scrim / Officiel slot. */
  badge?: React.ReactNode
  time: string
  title: string
  notes?: string | null
  attendance?: { free: number; total: number; declined?: number }
  /** "1 absent" (Lot 25: like every line under the head, hidden when it does not fit, then in the tooltip). */
  declinedLabel?: string
  top: number
  height: number
  selected?: boolean
  onClick?: () => void
}) {
  const h = Math.max(height, 26)
  const cardTop = maxBottom !== undefined ? Math.max(0, Math.min(top, maxBottom - h)) : top
  const laned = !!lane && lane.n > 1 && half !== 'left'
  const roomy = h >= 84
  const Tag = onClick ? 'button' : 'div'
  const [ref, box] = useBox<HTMLElement>()
  const row = useRef<HTMLDivElement | null>(null)
  // Révision 1: never a cut word. The label goes full → short → a dot, the time start – end → the start → nothing, one
  // step at a time until the head line fits (measured, not guessed). The whole detail stays in the tooltip.
  const start = time.split('–')[0]
  const steps: Array<{ label: 'full' | 'short' | 'dot'; time: string | null }> = [
    { label: 'full', time: h < 40 ? start : time }, { label: 'full', time: start }, { label: 'short', time: start },
    { label: 'short', time: null }, { label: 'dot', time: start }, { label: 'dot', time: null },
  ]
  const [step, setStep] = useState(0)
  const fontsVersion = useFontsVersion()
  useLayoutEffect(() => { setStep(0) }, [box?.w, box?.h, tag, shortTag, time, fontsVersion])
  useLayoutEffect(() => {
    const r = row.current
    if (r && r.scrollWidth > r.clientWidth + 1 && step < steps.length - 1) setStep(step + 1)
  }, [step, steps.length, box?.w, box?.h, tag, shortTag, time, fontsVersion])
  const { label, time: timeShown } = steps[step]

  // Lot 25 (Chief, 04/12): the lines under the head (match, preparation, absents, title, footer) follow the same rule —
  // a line that does not fit whole is not drawn (nor any after it); the tooltip keeps everything.
  const lines: Array<{ key: string; node: React.ReactNode }> = []
  if (riskLabel) lines.push({ key: 'risk', node: (
    <span className="mt-0.5 flex w-fit max-w-full items-center gap-0.5 whitespace-nowrap rounded bg-grave/25 px-1 text-xs font-bold text-ink-hi">
      <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-grave" /><span className="truncate">{riskLabel}</span>
    </span>
  ) })
  if (badge) lines.push({ key: 'badge', node: badge })
  if (prepLabel) lines.push({ key: 'prep', node: <span className="mt-0.5 block whitespace-nowrap font-mono text-xs font-bold uppercase text-hextech-green">{prepLabel}</span> })
  if (declinedLabel) lines.push({ key: 'declined', node: (
    <span className="mt-0.5 flex w-fit items-center gap-0.5 whitespace-nowrap rounded bg-fatale/20 px-1 text-xs font-bold text-ink-hi">
      <X className="h-2.5 w-2.5" />{declinedLabel}
    </span>
  ) })
  // Audit v2 (07/12): the title takes the lines the card's height allows (« Coupe Hexte… » on one line in a 3 h card), and a
  // narrow card whose head shrank to a dot still names itself when the title's words fit its width (« Repos », « SoloQ »
  // were bare dots) — a word wider than the card is dropped whole by the width check below, never cut.
  // The room under the head (card − padding 12 − head 17 − margin 2), in lines of 16 / 12.5 px (capitals: no descender).
  const titleLines = Math.max(1, Math.min(roomy ? 3 : 2, Math.floor(((box?.h ?? h - 2) - 31) / (roomy ? 16 : 12.5))))
  // A tall narrow card (an all-day « Repos » beside a request) writes its title down its length.
  const vertical = label === 'dot' && !!box && box.h >= 72 && box.h > box.w * 2
  if (vertical) lines.push({ key: 'titleNarrow', node: <p className="mt-1 whitespace-nowrap font-condensed text-[13px] font-extrabold uppercase leading-none text-hextech-text-bright [writing-mode:vertical-rl]">{title}</p> })
  else lines.push({ key: label === 'dot' ? 'titleNarrow' : 'title', node: <p className={cn('mt-0.5 break-normal font-condensed font-extrabold uppercase text-hextech-text-bright [overflow-wrap:normal]', roomy ? 'text-[15px] leading-[1.05]' : 'text-[13px] leading-[0.95]')}
    style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: titleLines, overflow: 'hidden' }}>{title}</p> })
  if (roomy && (notes || attendance)) lines.push({ key: 'foot', node: (
    <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1 text-xs">
      <span className="min-w-0 truncate text-hextech-text">{notes}</span>
      {attendance && (
        <span className={cn('flex shrink-0 items-center gap-0.5 font-mono font-semibold', attendance.free === attendance.total ? 'text-win' : 'text-grave')}>
          {attendance.free}/{attendance.total}{attendance.free === attendance.total && <Check className="h-3 w-3" />}
        </span>
      )}
    </div>
  ) })
  const body = useRef<HTMLDivElement | null>(null)
  const linesKey = lines.map((l) => l.key).join(',')
  // A line too wide (a badge cut by an ellipsis) goes alone; the first line too low goes with every line after it.
  const [shown, setShown] = useState(lines.length)
  const [narrowOut, setNarrowOut] = useState<string[]>([])
  useLayoutEffect(() => { setShown(lines.length); setNarrowOut([]) }, [box?.w, box?.h, linesKey, title, step, fontsVersion, lines.length])
  useLayoutEffect(() => {
    const b = body.current
    if (!b) return
    const kids = [...b.children] as HTMLElement[]
    const wide = kids.find((k) => k.dataset.line !== 'title' && [k, ...(Array.from(k.children) as HTMLElement[])].some((x) => x.scrollWidth > x.clientWidth + 1))
    if (wide?.dataset.line) { setNarrowOut((cur) => (cur.includes(wide.dataset.line!) ? cur : [...cur, wide.dataset.line!])); return }
    const cut = kids.findIndex((k) => k.offsetTop + k.offsetHeight > b.clientHeight + 0.5)
    if (cut >= 0 && cut < shown) setShown(cut)
  }, [shown, narrowOut, box?.w, box?.h, linesKey, title, step, fontsVersion])
  const drawn = lines.filter((l) => !narrowOut.includes(l.key)).slice(0, shown)
  const tip = [tag, time, title, riskLabel, badgeText, prepLabel, declinedLabel, notes].filter(Boolean).join(' · ')

  return (
    <Tag
      ref={ref as never}
      title={tip}
      onMouseDown={(ev: React.MouseEvent) => ev.stopPropagation()}
      onPointerDown={onPointerDown}
      onClick={onClick ? (ev: React.MouseEvent) => { ev.stopPropagation(); onClick() } : undefined}
      aria-pressed={onClick ? !!selected : undefined}
      className={cn('absolute z-[5] flex flex-col overflow-hidden rounded-md border border-l-[3px] px-2 py-1.5 text-left shadow-md transition-[filter] hover:brightness-125', laned ? '' : half === 'left' ? 'left-1 right-1/2' : 'inset-x-1', selected && 'z-[6] ring-2 ring-inset ring-hextech-gold',
        onPointerDown && 'cursor-grab active:cursor-grabbing', lifted && 'opacity-40', riskLabel && !lifted && 'opacity-70 grayscale')}
      data-at-risk={riskLabel ? 'true' : undefined}
      style={{ top: cardTop + 1, height: h - 2, borderColor: kindTint(accent, 33), borderLeftColor: accent, backgroundColor: kindTint(accent, 16, 'var(--surface)'),
        ...(laned && lane ? { left: `calc(${(lane.i / lane.n) * 100}% + 4px)`, width: `calc(${100 / lane.n}% - 8px)` } : {}) }}
    >
      <div ref={row} className="flex shrink-0 items-start justify-between gap-1 overflow-hidden">
        <span className="flex shrink-0 items-center gap-1">
          {/* 07/12: a player may miss it — the sign stays even on a card too short for the warning line. */}
          {riskLabel && <AlertTriangle aria-hidden className="h-3 w-3 shrink-0 text-grave" />}
          {label === 'dot'
            ? <span aria-hidden className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
            : <span className="whitespace-nowrap rounded border px-1 font-mono text-xs font-semibold uppercase leading-[1.25] tracking-wide" style={{ borderColor: kindTint(accent, 40), color: accent }}>{label === 'full' ? tag : shortTag ?? tag}</span>}
        </span>
        {timeShown && <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-hextech-text-bright">{timeShown}</span>}
      </div>
      <div ref={body} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {drawn.map((l) => <div key={l.key} data-line={l.key} className={cn('shrink-0', l.key === 'foot' && 'mt-auto')}>{l.node}</div>)}
      </div>
    </Tag>
  )
}

/**
 * 07/12: side-by-side lanes for overlapping intervals (greedy, by start): each gets its lane and the number of lanes of
 * its overlap cluster, so two events at the same time share the column instead of covering each other.
 */
function laneLayout(items: Array<{ fromMin: number; toMin: number }>): Array<{ i: number; n: number }> {
  const order = items.map((p, idx) => ({ ...p, idx })).sort((a, b) => a.fromMin - b.fromMin || b.toMin - a.toMin)
  const out: Array<{ i: number; n: number }> = items.map(() => ({ i: 0, n: 1 }))
  let cluster: typeof order = []
  let laneEnds: number[] = []
  let clusterEnd = -Infinity
  const flush = () => { for (const c of cluster) out[c.idx].n = Math.max(1, laneEnds.length) }
  for (const it of order) {
    if (it.fromMin >= clusterEnd) { flush(); cluster = []; laneEnds = []; clusterEnd = -Infinity }
    let lane = laneEnds.findIndex((end) => end <= it.fromMin)
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(it.toMin) } else laneEnds[lane] = it.toMin
    out[it.idx].i = lane
    cluster.push(it)
    clusterEnd = Math.max(clusterEnd, it.toMin)
  }
  flush()
  return out
}
