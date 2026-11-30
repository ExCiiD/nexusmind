import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/**
 * « partiel (replay) »: a game imported from a .rofl file has its scoreboard but no timeline (no gold curve, moments,
 * mistakes or lane figures). Discreet: plain text with a dotted underline, the explanation in the title.
 */
export function PartialBadge({ className }: { className?: string }) {
  const { t } = useTranslation()
  return <span className={cn('whitespace-nowrap text-xs font-medium text-ink-low underline decoration-dotted underline-offset-2', className)} title={t('partialReplay.explain')}>{t('partialReplay.badge')}</span>
}

/** One line under a section that needs the timeline, for a replay game. */
export function PartialNote({ className }: { className?: string }) {
  const { t } = useTranslation()
  return <p className={cn('text-sm text-ink-low', className)} role="note">{t('partialReplay.note')}</p>
}
