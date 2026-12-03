import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AvailabilityException, AvailabilityRule, CalendarEvent, CommonFreeWindow } from '@/lib/calendar'
import type { ScrimSummary } from '@/lib/scrims'
import { KIND_STYLE, attendanceOf, availableAnyTime, kindTint, localDateKey } from '@/lib/planningView'
import { GRID_MODES, columnAt, placeClock, placeInterval, rangeFromGrid, timeAt, windowHours, windowOf, type GridMode } from '@/lib/planningWindow'
import { DRAG_THRESHOLD_PX, fillRowHeight, grabOffsetMin, gridMinuteAt, movedTimes } from '@/lib/planningDragCore'
import { MatchBadge } from './MatchBadge'

export { GRID_MODES, type GridMode }

/** A slot to create: the real day of its start, the start hour (< 24) and the end hour from that day's midnight (> 24 = the next day). */
export interface HourRange { day: Date; startHour: number; endHour: number }

const RAIL_WIDTH = 12 // px, the per-day "my availability" rail

const toDateKey = localDateKey
const dateOfKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d) }
const clockOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const shortH = (d: Date) => `${d.getHours()}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, '0') : ''}`

/**
 * Week planning grid (redesign 17/11/2026, PLAN_GESTION_EQUIPE §9). Two
 * drag surfaces per day: the main lane (team events, staff only) and a thin
 * right rail (your own availability). Common-availability windows of the
 * starters are shaded behind the events; each event shows how many of its
 * attendees are free at that time.
 *
 * 02/12 (user): two 12-hour views, « Soirée » 18:00 → 06:00 and « Matinée » 06:00 → 18:00 (src/lib/planningWindow.ts). A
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
}

export function WeekGrid({
  days, mode, events, scrims, rules, exceptions, starterIds, commonFree, myAvailabilityExceptions, canEditCalendar, prepReady,
  onSelectEventRange, onSelectAvailabilityRange, onRemoveAvailabilityException, onEventClick, onEventMove, selectedEventId,
}: Props) {
  const { t, i18n } = useTranslation()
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
      const next = fillRowHeight(bottom - (top + scrolled) - 2 - Math.max(0, scrollbar), mode, 18)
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
    return Math.min(HOURS, Math.max(0, Math.round((clientY - rect.top) / ROW)))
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
      const range: HourRange = rangeFromGrid(days[dayIndex], mode, hour, hourAt(dayIndex, ev.clientY))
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
      <div className="flex min-w-[860px]">
        {/* Time column */}
        <div className="relative shrink-0 border-r border-hextech-border-dim" style={{ width: 64 }}>
          <div className="flex h-14 items-end justify-center border-b border-hextech-border-dim bg-hextech-black pb-2 font-mono text-xs text-hextech-text-dim">{tzLabel}</div>
          <div ref={bodyRef} className="relative" style={{ height: gridHeight }}>
            {labels.map((h, i) => (
              <div key={i} className={cn('flex justify-center border-b border-hextech-border-dim/40 pt-1 font-mono text-[11px] text-hextech-text', h === 0 && 'border-t border-t-hextech-gold/40')} style={{ height: ROW }}>
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
            {nowAt && (
              <span className="absolute left-1 z-20 -translate-y-1/2 rounded bg-hextech-red px-1 font-mono text-xs font-bold text-hextech-black" style={{ top: top(nowAt.gridMin) }}>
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
          const free = total ? availableAnyTime(rules, exceptions, starterIds, key) : 0
          const isDraggingHere = drag?.dayIndex === dayIndex
          const draftStart = isDraggingHere ? Math.min(drag.startHour, drag.endHour) : null
          const draftEnd = isDraggingHere ? Math.min(HOURS, Math.max(drag.startHour, drag.endHour, (draftStart ?? 0) + 1)) : null

          return (
            <div key={key} className={cn('min-w-[110px] flex-1 border-r border-hextech-border-dim/60 last:border-r-0', isToday && 'bg-hextech-gold/[0.03]')}>
              {/* Day header: the date of the window's start (the evening's day) */}
              <div className="flex h-14 flex-col items-center justify-center gap-1 border-b border-hextech-border-dim bg-hextech-black">
                <div className={cn('flex items-center gap-1.5 font-condensed text-base font-extrabold uppercase tracking-wide', isToday ? 'text-hextech-gold' : 'text-hextech-text-bright')}>
                  {day.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')} {day.getDate()}
                  {isToday && <span className="rounded bg-hextech-gold px-1 font-mono text-xs font-bold text-hextech-black">{t('planning.grid.today')}</span>}
                </div>
                {total > 0 && (
                  <span className={cn('rounded px-1.5 font-mono text-xs', free === total ? 'bg-hextech-green/20 text-hextech-green' : 'text-hextech-text-dim')}>
                    {t('planning.grid.dayAvail', { free, total })}
                  </span>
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
                  {placedFree.map((w, i) => (
                    <div key={i} className="pointer-events-none absolute inset-x-0 border-y border-hextech-green/30 bg-hextech-green/[0.16] px-1.5 pt-1 font-mono text-xs leading-tight text-hextech-green/80" style={{ top: top(w.fromMin), height: ((w.toMin - w.fromMin) / 60) * ROW }}>
                      {total}/{total}<br />{t('planning.grid.free')}
                    </div>
                  ))}

                  {placedScrims.map(({ s, p }) => {
                    const st = new Date(s.scheduledAt)
                    return (
                      <EventCard key={`scrim-${s.id}`} accent={KIND_STYLE.scrim.accent} tag={t('planning.tag.scrim')}
                        time={`${shortH(st)}–${shortH(new Date(st.getTime() + s.durationMin * 60_000))}`} title={s.opponent ? `${s.title} vs ${s.opponent}` : s.title}
                        top={top(p.fromMin)} height={((p.toMin - p.fromMin) / 60) * ROW} />
                    )
                  })}

                  {placedEvents.map(({ e, p }) => {
                    const count = attendanceOf(e, rules, exceptions)
                    return (
                      <EventCard key={e.id} accent={(KIND_STYLE[e.kind] ?? KIND_STYLE.other).accent} tag={t(`planning.tag.${e.kind}`, { defaultValue: e.kind })}
                        time={`${shortH(new Date(e.startsAt))}–${shortH(new Date(e.endsAt))}`} title={e.title} notes={e.notes}
                        badge={(e.match || prepReady?.has(e.id)) ? (
                          <>
                            {e.match && <MatchBadge match={e.match} className="mt-0.5" />}
                            {prepReady?.has(e.id) && <span className="mt-0.5 block font-mono text-xs font-bold uppercase text-hextech-green">{t('sessionPrep.ready')}</span>}
                          </>
                        ) : undefined}
                        attendance={count.total ? { free: count.present, total: count.total, declined: count.declined } : undefined}
                        declinedLabel={count.declined ? t('planning.grid.declined', { count: count.declined }) : undefined}
                        top={top(p.fromMin)} height={((p.toMin - p.fromMin) / 60) * ROW} selected={selectedEventId === e.id}
                        onClick={() => { if (!suppressClick.current) onEventClick(e) }}
                        onPointerDown={onEventMove ? beginMove(e) : undefined} lifted={moving?.id === e.id} />
                    )
                  })}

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

function EventCard({ accent, tag, time, title, notes, badge, attendance, declinedLabel, top, height, selected, onClick, onPointerDown, lifted }: {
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
  /** "1 absent", shown even on a short card: an absence must be seen. */
  declinedLabel?: string
  top: number
  height: number
  selected?: boolean
  onClick?: () => void
}) {
  const h = Math.max(height, 26)
  const roomy = h >= 84
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      title={title}
      onMouseDown={(ev: React.MouseEvent) => ev.stopPropagation()}
      onPointerDown={onPointerDown}
      onClick={onClick ? (ev: React.MouseEvent) => { ev.stopPropagation(); onClick() } : undefined}
      aria-pressed={onClick ? !!selected : undefined}
      className={cn('absolute inset-x-1 z-[5] flex flex-col overflow-hidden rounded-md border border-l-[3px] px-2 py-1.5 text-left shadow-md transition-[filter] hover:brightness-125', selected && 'z-[6] ring-2 ring-hextech-gold ring-offset-1 ring-offset-hextech-black',
        onPointerDown && 'cursor-grab active:cursor-grabbing', lifted && 'opacity-40')}
      style={{ top: top + 1, height: h - 2, borderColor: kindTint(accent, 33), borderLeftColor: accent, backgroundColor: kindTint(accent, 16, 'var(--surface)') }}
    >
      <div className="flex items-start justify-between gap-1">
        <span className={cn('max-w-[64%] rounded border px-1 font-mono text-xs font-semibold uppercase leading-[1.25] tracking-wide', !roomy && 'truncate')} style={{ borderColor: kindTint(accent, 40), color: accent }}>{tag}</span>
        <span className="shrink-0 font-mono text-xs font-bold text-hextech-text-bright">{time}</span>
      </div>
      {badge}
      {declinedLabel && (
        <span className="mt-0.5 flex w-fit items-center gap-0.5 rounded bg-fatale/20 px-1 text-xs font-bold text-ink-hi">
          <X className="h-2.5 w-2.5" />{declinedLabel}
        </span>
      )}
      <p className={cn('mt-1 font-condensed font-extrabold uppercase leading-[1.05] text-hextech-text-bright', roomy ? 'line-clamp-2 text-[15px]' : 'line-clamp-1 text-[13px]')}>{title}</p>
      {roomy && (notes || attendance) && (
        <div className="mt-auto flex items-center justify-between gap-1 border-t border-white/10 pt-1 text-xs">
          <span className="min-w-0 truncate text-hextech-text">{notes}</span>
          {attendance && (
            <span className={cn('flex shrink-0 items-center gap-0.5 font-mono font-semibold', attendance.free === attendance.total ? 'text-win' : 'text-grave')}>
              {attendance.free}/{attendance.total}{attendance.free === attendance.total && <Check className="h-3 w-3" />}
            </span>
          )}
        </div>
      )}
    </Tag>
  )
}
