import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { ReviewPage } from './ReviewPage'
import { AnnotatedGamesTab } from './AnnotatedGamesTab'
import { ExternalReviewsList } from './ExternalReviewsList'
import { ExternalReviewWizard } from './ExternalReviewWizard'
import { ToReviewTab } from './ToReviewTab'
import { ExternalReplaysPage } from '@/pages/External/ExternalReplaysPage'
import { useState } from 'react'

type HubTab = 'todo' | 'review' | 'annotated' | 'external'
const TABS: HubTab[] = ['todo', 'review', 'annotated', 'external']
type ExtView = 'reviews' | 'rofl'

/** Desktop only: the .rofl series of « Replays extérieurs » (Lot 21). */
const hasRofl = () => typeof (window.api as { externalList?: unknown }).externalList === 'function'

/**
 * Revue. Revue UX (DECISIONS 11/12): the entry lands on « À revoir » (the games waiting for a review, the micro-review one
 * click away), then « Revue » (the review of one game, opened directly by ?gameId=…), « Parties annotées », and
 * « Externes »: the external reviews and, on desktop, the « Replays extérieurs » that left the sidebar (?ext=rofl;
 * /external redirects here). The tab is in the URL (?tab=).
 */
export function ReviewHub() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [wizard, setWizard] = useState(false)
  const raw = params.get('tab')
  const tab: HubTab = params.get('gameId') ? 'review' : raw && (TABS as string[]).includes(raw) ? (raw as HubTab) : 'todo'
  const ext: ExtView = params.get('ext') === 'rofl' && hasRofl() ? 'rofl' : 'reviews'
  const go = (next: HubTab) => setParams(next === 'todo' ? {} : { tab: next }, { replace: true })
  const goExt = (next: ExtView) => setParams(next === 'rofl' ? { tab: 'external', ext: 'rofl' } : { tab: 'external' }, { replace: true })

  return (
    // Audit v2 (07/12): the hub fits the window; each tab scrolls inside its own area (the review of a game lays out
    // its own columns and never scrolls as a whole).
    <div className="flex h-full min-h-0 flex-col gap-4 animate-fade-in">
      {/* Audit beta2 (10/12): the page title, in the pages' header face (as Historique). */}
      <div className="flex min-h-10 shrink-0 items-baseline gap-3">
        <h1 className="t-page shrink-0">{t('nav.review')}</h1>
        <p className="hidden min-w-0 text-sm leading-5 text-ink-low md:line-clamp-2">{t('reviewHub.subtitle')}</p>
      </div>
      <div role="tablist" aria-label={t('reviewHub.tabs.label')} className="flex shrink-0 items-center gap-1 border-b border-rule">
        {TABS.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => go(x)} data-testid={`review-hub-tab-${x}`}
            className={cn('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === x ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {t(`reviewHub.tabs.${x}`)}
          </button>
        ))}
        {tab === 'external' && hasRofl() && (
          <div role="group" aria-label={t('reviewHub.ext.label')} className="ml-auto mb-1 inline-flex gap-0.5 rounded-md border border-rule-strong p-0.5">
            {(['reviews', 'rofl'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={ext === v} onClick={() => goExt(v)}
                className={cn('h-7 rounded-sm px-3 text-[13px]', ext === v ? 'bg-raised font-semibold text-ink-hi' : 'text-ink-low hover:text-ink')}>
                {t(`reviewHub.ext.${v}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto" data-testid="review-hub-panel">
        {tab === 'todo' && <ToReviewTab />}
        {tab === 'annotated' && <AnnotatedGamesTab />}
        {tab === 'review' && <ReviewPage embedded />}
        {tab === 'external' && ext === 'reviews' && (
          <>
            <ExternalReviewsList onCreateNew={() => setWizard(true)} />
            <ExternalReviewWizard open={wizard} onClose={() => setWizard(false)} />
          </>
        )}
        {tab === 'external' && ext === 'rofl' && <ExternalReplaysPage embedded />}
      </div>
    </div>
  )
}
