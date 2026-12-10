import type { ReactNode } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Radix gives no empty value: « none » travels as this. */
const NONE = '__none__'

/**
 * Audit v2 (07/12, « contrôles natifs ») : the tournament screens' select, the app's game look (ui/select) instead of the
 * browser's. `null` is « none » (its label in `noneLabel`); without `noneLabel` a value must be picked (the placeholder
 * shows until then). The trigger carries `id` and `data-value` so a label and the harness can find it.
 */
export function TournamentSelect<V extends string>({ id, value, onChange, options, noneLabel, placeholder, ariaLabel, disabled, className, testId }: {
  id?: string
  value: V | null
  onChange: (v: V | null) => void
  options: ReadonlyArray<{ value: V; label: ReactNode }>
  noneLabel?: string
  placeholder?: string
  ariaLabel?: string
  disabled?: boolean
  className?: string
  testId?: string
}) {
  const current = value ?? (noneLabel !== undefined ? NONE : '')
  return (
    <Select value={current} onValueChange={(v) => onChange(v === NONE ? null : (v as V))} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} data-value={value ?? ''} data-testid={testId} className={cn('h-8 text-xs', className)}>
        <SelectValue placeholder={placeholder ?? noneLabel} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel !== undefined && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
