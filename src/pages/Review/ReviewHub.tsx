import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { ReviewPage } from './ReviewPage'
import { AnnotatedGamesTab } from './AnnotatedGamesTab'
import { ExternalReviewsList } from './ExternalReviewsList'
import { ExternalReviewWizard } from './ExternalReviewWizard'
import { useState } from 'react'

type HubTab = 'annotated' | 'review' | 'external'
const TABS: HubTab[] = ['annotated', 'review', 'external']

/**
 * Revue (02/12): three tabs. « Parties annotées » is where the Revue entry lands (the list of annotated games, mine and
 * the coach's, readable in place); « Revue » is the review of the current game; « Reviews externes ». A link that
 * names a game (?gameId=…) opens « Revue » on it directly, as before. The tab is in the URL (?tab=).
 */
export function ReviewHub() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [wizard, setWizard] = useState(false)
  const raw = params.get('tab')
  const tab: HubTab = params.get('gameId') ? 'review' : raw && (TABS as string[]).includes(raw) ? (raw as HubTab) : 'annotated'
  const go = (next: HubTab) => setParams(next === 'annotated' ? {} : { tab: next }, { replace: true })

  return (
    <div className="space-y-4 animate-fade-in">
      <div role="tablist" aria-label={t('reviewHub.tabs.label')} className="flex items-center gap-1 border-b border-rule">
        {TABS.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => go(x)}
            className={cn('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === x ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {t(`reviewHub.tabs.${x}`)}
          </button>
        ))}
      </div>
      {tab === 'annotated' && <AnnotatedGamesTab />}
      {tab === 'review' && <ReviewPage embedded />}
      {tab === 'external' && (
        <>
          <ExternalReviewsList onCreateNew={() => setWizard(true)} />
          <ExternalReviewWizard open={wizard} onClose={() => setWizard(false)} />
        </>
      )}
    </div>
  )
}
