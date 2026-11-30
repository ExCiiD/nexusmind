import * as React from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Tables (V6): sticky header (12/16 small caps, `text-low`), rows 36 px (32 compact) separated by `rule`, figures
 * right-aligned in tabular numbers, hover `raised`, selection `raised` + `text-hi` (never a coloured side border).
 */
export const DataTable = React.forwardRef<HTMLTableElement, React.TableHTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => <table ref={ref} className={cn('w-full border-separate border-spacing-0 text-[13px] font-medium text-ink', className)} {...props} />,
)
DataTable.displayName = 'DataTable'

export function Th({ children, align = 'left', sorted, onSort, className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & {
  align?: 'left' | 'right'
  /** Sort state of this column: undefined = not the sorted one. */
  sorted?: 'asc' | 'desc'
  onSort?: () => void
}) {
  const inner = (
    <>
      {children}
      {sorted && (sorted === 'asc' ? <ArrowUp className="ml-1 inline h-3 w-3" aria-hidden /> : <ArrowDown className="ml-1 inline h-3 w-3" aria-hidden />)}
    </>
  )
  return (
    <th
      scope="col"
      aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
      className={cn('sticky top-0 z-10 border-b border-rule bg-surface px-3 py-2 text-xs font-semibold text-ink-low [font-feature-settings:"smcp"_1,"c2sc"_1]', align === 'right' ? 'text-right' : 'text-left', className)}
      {...props}
    >
      {onSort ? <button type="button" onClick={onSort} className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{inner}</button> : inner}
    </th>
  )
}

export function Tr({ selected, className, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return <tr aria-selected={selected} className={cn('h-[var(--row-h,36px)] transition-colors duration-1 hover:bg-raised', selected && 'bg-raised text-ink-hi', className)} {...props} />
}

export function Td({ numeric, strong, className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; strong?: boolean }) {
  return <td className={cn('border-b border-rule px-3 py-1.5', numeric && 'text-right tabular-nums', strong && 'text-ink-hi', className)} {...props} />
}
