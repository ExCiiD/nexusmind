import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Data states (refonte v2, DIRECTION § V6): the state of the system in 16/600, one sentence, one action. No
 * illustration and no icon chip (the `icon` prop is kept so existing callers compile, and ignored). An error says
 * what happened, why, what is kept, and offers one action; `fatale` colours the word, never the block.
 */

function StateFrame({ title, description, children, className, role, danger }: {
  title: string
  description?: ReactNode
  children?: ReactNode
  className?: string
  role?: 'status' | 'alert'
  danger?: boolean
}) {
  return (
    <div role={role} className={cn('rounded-lg border border-rule bg-surface p-6', className)}>
      <h3 className={cn('text-base font-semibold', danger ? 'text-ink-hi' : 'text-ink-hi')}>
        {danger ? <span className="mr-2 text-fatale">{'×'}</span> : null}{title}
      </h3>
      {description && <p className="mt-1 max-w-xl text-sm text-ink">{description}</p>}
      {children}
    </div>
  )
}

/** Empty state: the title, one sentence saying what to do next, then the main action (+ an optional secondary one). */
export function EmptyState({ title, description, action, secondaryAction, className }: {
  icon?: LucideIcon
  title: string
  description?: ReactNode
  action?: { label: string; onClick: () => void; icon?: LucideIcon }
  secondaryAction?: { label: string; onClick: () => void; icon?: LucideIcon }
  className?: string
}) {
  return (
    <StateFrame title={title} description={description} className={className} role="status">
      {action && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={action.onClick} className="gap-2">
            {action.icon && <action.icon className="h-4 w-4" aria-hidden />}
            {action.label}
          </Button>
          {secondaryAction && (
            <Button variant="outline" onClick={secondaryAction.onClick} className="gap-2">
              {secondaryAction.icon && <secondaryAction.icon className="h-4 w-4" aria-hidden />}
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </StateFrame>
  )
}

/** Error state: what happened and why, what is kept, and « Retry ». */
export function ErrorState({ title, cause, hint, onRetry, className }: {
  title: string
  cause: ReactNode
  hint?: ReactNode
  onRetry?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <StateFrame title={title} className={className} role="alert" danger
      description={<>{cause}{hint && <span className="mt-1 block text-ink-low">{hint}</span>}</>}
    >
      {onRetry && (
        <Button variant="outline" onClick={onRetry} className="mt-4">
          {t('dataState.retry')}
        </Button>
      )}
    </StateFrame>
  )
}

/** Loading placeholder: a static `raised` shape of the content it stands for (no shimmer), radius 4. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded-sm bg-raised', className)} />
}

/** Row skeletons: static, the same height as a table row. */
export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('common.loading')} className={cn('space-y-1', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-9 items-center gap-3 border-b border-rule px-2">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-3 w-64 max-w-full flex-1" />
          <Skeleton className="h-3 w-16 shrink-0" />
        </div>
      ))}
    </div>
  )
}

/** Key-figure skeleton (label, value, foot). */
export function SkeletonKpiTiles({ count = 4, className }: { count?: number; className?: string }) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('common.loading')} className={cn('grid grid-cols-2 gap-3 lg:grid-cols-4', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-3 rounded-lg bg-surface p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-3 w-[120px]" />
        </div>
      ))}
    </div>
  )
}
