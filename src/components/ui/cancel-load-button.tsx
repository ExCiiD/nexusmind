import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/** 10/12 « chargement infini »: the « Annuler » shown next to a refresh while it runs (useCancellableLoad). */
export function CancelLoadButton({ busy, onCancel, className, compact }: { busy: boolean; onCancel: () => void; className?: string; compact?: boolean }) {
  const { t } = useTranslation()
  if (!busy) return null
  return (
    <button type="button" onClick={onCancel} data-testid="cancel-load" title={t('common.cancelLoad')} aria-label={t('common.cancelLoad')}
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-md px-2 text-xs text-ink-low hover:bg-raised hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
        compact ? 'h-6' : 'h-7', className)}>
      <X className="h-3.5 w-3.5" aria-hidden />{!compact && t('common.cancel')}
    </button>
  )
}
