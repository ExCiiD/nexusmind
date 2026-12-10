import { useNavigate } from 'react-router-dom'
import { AssessmentStep } from '@/pages/Onboarding/AssessmentStep'
import { Button } from '@/components/ui/button'
import { ArrowLeft, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * Réévaluation. Audit v2 (07/12): the page never scrolls at 1024 / 1440 / 1920. The title in the pages' face (t-page) on
 * the back button's line, the subtitle and the rank note in one compact box, and the fundamentals scroll inside their
 * panel (FundamentalsGrid `fit`) so Précédent / Suivant always stay on screen.
 */
export function ReassessmentPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="t-page">{t('assessment.title')}</h1>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => navigate('/')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('assessment.backToDashboard')}
        </Button>
      </div>

      <div className="flex shrink-0 items-start gap-3 rounded-lg border border-hextech-gold/20 bg-hextech-gold/5 px-4 py-2.5">
        <Info className="h-4 w-4 text-hextech-gold shrink-0 mt-0.5" />
        <div className="space-y-0.5 text-[13px] leading-snug">
          <p className="text-hextech-text-bright">{t('assessment.subtitle')}</p>
          <p className="text-hextech-text">{t('assessment.rankNote')}</p>
        </div>
      </div>

      <AssessmentStep fit />
    </div>
  )
}
