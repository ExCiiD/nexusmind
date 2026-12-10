import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import './game-controls.css'

/** Local YYYY-MM-DD of a date (no timezone shift). */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * 07/12 (user: « jamais le mm/dd/yyyy natif »): a date picked on a small month calendar that opens from a chip. Value:
 * ISO day (YYYY-MM-DD) or ''. Monday first; past days greyed when `minToday`. Escape or a click outside closes it.
 */
export function DatePickerChip({ value, onChange, label, minToday = true, pressed, className, drop = 'up', align = 'start' }: {
  value: string
  onChange: (iso: string) => void
  /** The chip's text when no date is picked (« Choisir… »). */
  label: string
  minToday?: boolean
  /** Lit when the picked date is the active choice. */
  pressed?: boolean
  className?: string
  /** Where the calendar opens: above the chip (default) or under it (a chip near the top of a scroll panel). */
  drop?: 'up' | 'down'
  /** The calendar's edge on the chip's: its left (default) or its right (a chip at the right of a row). */
  align?: 'start' | 'end'
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const start = value ? new Date(`${value}T12:00:00`) : new Date()
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1))
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const today = isoDay(new Date())
  const cells = useMemo(() => {
    const first = new Date(month)
    const lead = (first.getDay() + 6) % 7 // Monday first
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    return [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))]
  }, [month])
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(i18n.language, { weekday: 'narrow' })), [i18n.language])
  const shown = value ? new Date(`${value}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : label

  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-pressed={pressed} onClick={() => setOpen((o) => !o)} className="gc-chip" data-on={pressed || undefined}>
        <CalendarDays className="h-3.5 w-3.5" aria-hidden />{shown}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={cn('absolute z-popover w-64', align === 'end' ? 'right-0' : 'left-0', drop === 'down' ? 'top-full mt-1.5' : 'bottom-full mb-1.5', 'rounded-lg border border-rule-strong bg-surface p-3 shadow-menu')}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className="gc-icon-btn" aria-label={t('datePicker.prev')} onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" /></button>
            <span className="text-sm font-semibold capitalize text-ink-hi">{month.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' })}</span>
            <button type="button" className="gc-icon-btn" aria-label={t('datePicker.next')} onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdays.map((w, i) => <span key={i} className="text-[10px] font-semibold uppercase text-ink-low">{w}</span>)}
            {cells.map((d, i) => {
              if (!d) return <span key={`x${i}`} />
              const iso = isoDay(d)
              const past = minToday && iso < today
              return (
                <button key={iso} type="button" disabled={past} aria-pressed={iso === value} aria-label={d.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}
                  onClick={() => { onChange(iso); setOpen(false) }}
                  className={cn('h-8 rounded-md text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:opacity-30',
                    iso === value ? 'bg-brand font-bold text-brand-on' : iso === today ? 'border border-brand/60 text-ink-hi hover:bg-raised' : 'text-ink hover:bg-raised')}>
                  {d.getDate()}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
