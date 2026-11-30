import type { ReactNode } from 'react'
import { SeverityGlyph } from '@/components/ui/severity-glyph'
import type { SeverityLevel } from '@/lib/severity'
import { cn } from '@/lib/utils'

/**
 * The annotated line, the signature object (V6): time 13 `text-low` on 44 px · glyph 16/700 on 24 px · the fact 14
 * `text` · the consequence on the right 13/500 `text-hi` (« −1 120 g »). Opens the clip at the right timestamp.
 */
export function AnnotatedLine({ time, level, fact, consequence, action, onOpen, selected, className }: {
  time: string
  level: SeverityLevel
  fact: ReactNode
  consequence?: ReactNode
  /** A second control of the row (« Clip »): a sibling of the row's button, never inside it (a button holds no button). */
  action?: ReactNode
  onOpen?: () => void
  selected?: boolean
  className?: string
}) {
  const body = (
    <>
      <span className="w-11 shrink-0 text-[13px] tabular-nums text-ink-low">{time}</span>
      <span className="flex w-6 shrink-0 justify-center"><SeverityGlyph level={level} /></span>
      <span className="min-w-0 flex-1 truncate text-sm text-ink">{fact}</span>
      {consequence != null && <span className="shrink-0 text-[13px] font-medium tabular-nums text-ink-hi">{consequence}</span>}
    </>
  )
  const cls = cn('flex h-9 w-full items-center gap-2 rounded-md px-2 text-left transition-colors duration-1', selected ? 'bg-raised' : 'hover:bg-raised', className)
  if (!onOpen && action == null) return <div className={cls}>{body}</div>
  return (
    <div className={cn('flex w-full items-center', selected ? 'rounded-md bg-raised' : 'rounded-md hover:bg-raised')}>
      {onOpen
        ? <button type="button" onClick={onOpen} className={cn(cls, 'min-w-0 flex-1 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', selected && 'bg-transparent')}>{body}</button>
        : <div className={cn(cls, 'min-w-0 flex-1 hover:bg-transparent')}>{body}</div>}
      {action != null && <span className="shrink-0 pr-2">{action}</span>}
    </div>
  )
}
