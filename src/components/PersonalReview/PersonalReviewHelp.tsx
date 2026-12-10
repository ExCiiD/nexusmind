import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HelpCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { REVIEW_STEPS } from '@/lib/personalReviewCore'

/**
 * The « ? » of « Faire mon propre bilan »: how to write your own review, step by step, as the user described it
 * (10/12/2026). The dialog scrolls inside itself, never the page.
 */
export function PersonalReviewHelp({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('personalReview.help.open')} title={t('personalReview.help.open')} data-testid="personal-review-help"
        className={`grid h-7 w-7 place-items-center rounded-full border border-rule text-ink-low transition-colors hover:border-[var(--series-gold)] hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link ${className ?? ''}`}>
        <HelpCircle className="h-4 w-4" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>{t('personalReview.help.title')}</DialogTitle>
            <DialogDescription>{t('personalReview.help.intro')}</DialogDescription>
          </DialogHeader>
          <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-sm">
            {REVIEW_STEPS.map((s, i) => (
              <li key={s} className="space-y-1">
                <p className="font-semibold text-ink-hi">{i + 1}. {t(`personalReview.steps.${s}.title`)}</p>
                <p className="text-ink">{t(`personalReview.help.${s}`)}</p>
                {s === 'facts' && <pre className="whitespace-pre-wrap rounded-md border border-rule p-2 font-sans text-[13px] text-ink-low">{t('personalReview.help.factsExample')}</pre>}
              </li>
            ))}
            <li className="space-y-1 border-t border-rule pt-3">
              <p className="font-semibold text-ink-hi">{t('personalReview.help.sessionsTitle')}</p>
              <p className="text-ink">{t('personalReview.help.sessions')}</p>
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  )
}
