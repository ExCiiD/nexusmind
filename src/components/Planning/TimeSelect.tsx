import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

/** Minutes since midnight → "HH:MM" (1440 → "24:00", the end of the day). */
export const minToHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** "HH:MM" → minutes since midnight. */
export const hmToMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

/** Label for a time that may run past midnight (> 1440), e.g. 1590 → "02:30 +1". */
export const timeLabel = (m: number) => (m > 1440 ? `${minToHm(m - 1440)} +1` : minToHm(m))

/**
 * Time field (Planning, #36; 02/12 user report: « choisir les heures en faisant scroller est terriblement mauvais »).
 * A native time input: type the hour on the keyboard (« 2330 », arrows ±1), or open the picker. No long list to scroll.
 * `value` is minutes since midnight. When `to` reaches 1440 (« 24:00 », end of the day), a typed 00:00 after `from`
 * means the end of the day and comes back as 1440. Callers validate the range themselves.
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
  const shown = minToHm(((value % 1440) + 1440) % 1440)
  return (
    <input
      ref={ref}
      id={id}
      type="time"
      step={300}
      value={shown}
      onChange={(e) => {
        const v = e.target.value
        if (!/^\d{2}:\d{2}/.test(v)) return
        let m = hmToMin(v)
        if (m === 0 && to >= 1440 && from > 0) m = 1440
        onChange(m)
      }}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      aria-labelledby={labelledBy}
      className={cn(
        'h-10 w-[120px] rounded-md border border-hextech-border-dim bg-transparent px-3 font-mono text-sm text-hextech-text-bright',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hextech-gold',
        invalid && 'border-hextech-red focus-visible:ring-hextech-red',
        className,
      )}
    />
  )
})
TimeSelect.displayName = 'TimeSelect'
