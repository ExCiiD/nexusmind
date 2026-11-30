import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A key cap: Sofia Sans in a `rule-strong` frame, radius 4. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('inline-flex min-w-[20px] items-center justify-center rounded-sm border border-rule-strong px-1.5 text-xs font-semibold leading-4 text-ink', className)}>{children}</kbd>
}
