import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CalibrationFlash } from '@/components/MicroReview/CalibrationFlash'
import type { CalibrationStatus } from '@/lib/microReview/types'
import type { ReassessmentReason } from '@/lib/reassessmentCore'

/**
 * P1 + micro-review §D: the long periodic form is replaced by the Calibration flash (every 15 games, one question).
 * 10/12/2026 (DECISIONS « Réévaluation des fondamentaux »): the full reassessment is offered at the start of each split,
 * after 6 weeks without one, or when a coach asks for it (a task, which closes itself once it is done). A coach's request
 * comes first and cannot be put off; the other offers have « Plus tard » (a week). The stats/bilan gap on ≥ 3 fundamentals
 * (`coach:reassessment-check`) still points to it. Shared by the Dashboard and Mon plan so the two never disagree.
 */
export function ReassessmentBanner() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // The status is read once here and handed to the flash (it used to read it again: 2 requests per Dashboard).
  const [calibration, setCalibration] = useState<CalibrationStatus | null>(null)
  const [flashDue, setFlashDue] = useState<boolean | null>(null)
  const [statGapCount, setStatGapCount] = useState(0)
  const [reason, setReason] = useState<ReassessmentReason | null>(null)

  useEffect(() => {
    window.api.calibrationStatus?.().then((s) => { setCalibration(s ?? null); setFlashDue(!!s?.due) }).catch(() => setFlashDue(false))
    window.api.coachReassessmentCheck?.().then((r) => setStatGapCount(r?.gaps.length ?? 0)).catch(() => {})
    window.api.reassessmentStatus?.().then((s) => setReason(s?.reason ?? null)).catch(() => {})
  }, [])

  if (reason !== 'coach' && flashDue) return <CalibrationFlash initialStatus={calibration} />
  if (flashDue === null && reason !== 'coach') return null
  if (!reason && statGapCount < 3) return null

  const desc = reason ? t(`dashboard.reassessmentBanner.reason.${reason}`) : t('dashboard.reassessmentBanner.statGapDesc', { n: statGapCount })
  return (
    <div className="flex items-center justify-between panel-surface rounded-lg border border-hextech-gold/30 bg-gradient-to-r from-hextech-gold/15 to-hextech-gold/5 px-4 py-2.5" data-testid="reassessment-banner" data-reason={reason ?? 'stats'}>
      <div className="flex min-w-0 items-center gap-3">
        <ClipboardList className="h-4 w-4 text-hextech-gold shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-hextech-gold-bright">{t('dashboard.reassessmentBanner.title')}</p>
          <p className="text-xs text-hextech-text">{desc}</p>
        </div>
      </div>
      <div className="ml-4 flex shrink-0 items-center gap-2">
        {reason && reason !== 'coach' && (
          <Button size="sm" variant="ghost" onClick={() => { setReason(null); void window.api.reassessmentSnooze?.() }}>{t('dashboard.reassessmentBanner.later')}</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => navigate('/assessment')} className="border-hextech-gold/50 text-hextech-gold hover:bg-hextech-gold/10">
          {t('dashboard.reassessmentBanner.cta')}
        </Button>
      </div>
    </div>
  )
}
