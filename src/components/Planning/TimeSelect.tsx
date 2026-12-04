import { forwardRef, useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { formatMinutes, parseClock } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'

/** Minutes since midnight → "HH:MM" (1440 → "24:00", the end of the day). Storage format, never shown. */
export const minToHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** "HH:MM" → minutes since midnight. */
export const hmToMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

/** Label for a time that may run past midnight (> 1440), e.g. 1590 → "02:30 +1". */
export const timeLabel = (m: number) => (m > 1440 ? `${minToHm(m - 1440)} +1` : minToHm(m))

/** The arrows' step: a quarter of an hour (maquette 51-planning-4). */
const STEP = 15

/**
 * Time field (Planning, #36; 02/12 « choisir les heures en faisant scroller est terriblement mauvais »). Lot 25 (04/12):
 * it shows the time in the user's format, 0-23 h (« 19:30 ») or AM/PM (« 7:30 PM »), which the native time input
 * cannot (it follows the system). Type the hour (« 1930 », « 19:30 », « 7:30 pm », « 7pm »), Enter or leaving the
 * field applies it; ↑ / ↓ move by 15 min. `value` is minutes since midnight. When `to` reaches 1440 (« 24:00 », end of
 * the day), a typed 00:00 after `from` means the end of the day and comes back as 1440. Callers validate the range.
 */
export const TimeSelect = forwardRef<HTMLInputElement, {
  id: string
  value: number
  onChange: (minutes: number) => void
  from?: number
  to?: number
  invalid?: boolean
  describedBy?: string
  labelledBy?: string
  className?: string
}>(({ id, value, onChange, from = 0, to = 1425, invalid, describedBy, labelledBy, className }, ref) => {
  const mode = useClockMode()
  const shown = formatMinutes(value, mode)
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  useEffect(() => { setText(shown); setBad(false) }, [shown])
  const apply = () => {
    const m = parseClock(text)
    if (m == null) { setBad(true); return }
    setBad(false)
    const v = m === 0 && to >= 1440 && from > 0 ? 1440 : m === 1440 && to < 1440 ? 0 : m
    if (v !== value) onChange(v)
    else setText(shown)
  }
  return (
    <input
      ref={ref}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); apply() }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const base = ((value % 1440) + 1440) % 1440
          const next = (Math.round(base / STEP) * STEP + (e.key === 'ArrowUp' ? STEP : -STEP) + 1440) % 1440
          onChange(next === 0 && to >= 1440 && from > 0 ? 1440 : next)
        }
      }}
      aria-invalid={invalid || bad || undefined}
      aria-describedby={describedBy}
      aria-labelledby={labelledBy}
      data-time-field
      className={cn(
        'h-10 w-[120px] rounded-md border border-hextech-border-dim bg-transparent px-3 font-mono text-sm text-hextech-text-bright',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hextech-gold',
        (invalid || bad) && 'border-hextech-red focus-visible:ring-hextech-red',
        className,
      )}
    />
  )
})
TimeSelect.displayName = 'TimeSelect'
