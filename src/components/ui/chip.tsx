import * as React from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A filter chip (V6): only for clickable filters. 28 px, radius 4, `rule` outline; active: `raised` fill,
 * `rule-strong` outline, `text-hi`, with « × » to remove it. A status is never a chip: it is a coloured word on the row.
 */
export const Chip = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }>(
  ({ active = false, className, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-sm border px-2.5 text-[13px] font-medium transition-colors duration-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2 focus-visible:ring-offset-ground',
        active ? 'border-rule-strong bg-raised text-ink-hi' : 'border-rule bg-transparent text-ink hover:bg-raised',
        className,
      )}
      {...props}
    >
      {children}
      {active && <X className="h-3 w-3" aria-hidden />}
    </button>
  ),
)
Chip.displayName = 'Chip'
