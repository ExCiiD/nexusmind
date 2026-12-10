import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { GraduationCap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'

/**
 * The fundamentals the player mastered (validated two experiments in a row, coachExperiments().graduated). 10/12/2026:
 * listed here in the Profil only, no longer in Mon plan, with the permanent way to the full reassessment beside them
 * (DECISIONS 10/12 « Réévaluation des fondamentaux »).
 */
export function MasteredFundamentals({ className }: { className?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const list = useLocalizedFundamentalList()
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    window.api.coachExperiments?.().then((e) => { if (alive) setIds(e?.graduated ?? []) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return (
    <section className={cn('panel-surface rounded-lg border border-rule px-4 py-3', className)} aria-label={t('profile.mastered.title')} data-testid="profile-mastered">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="flex items-center gap-2 text-sm font-bold text-hextech-text-bright">
          <GraduationCap className="h-4 w-4 text-hextech-gold" aria-hidden />{t('profile.mastered.title')}
          {ids.length > 0 && <span className="font-mono text-xs font-normal text-hextech-text-dim">{ids.length}</span>}
        </h3>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => navigate('/assessment')}>{t('profile.mastered.reassess')}</Button>
      </div>
      {ids.length > 0
        ? <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-win">{ids.map((id) => <li key={id}>{list.find((f) => f.id === id)?.label ?? id}</li>)}</ul>
        : <p className="mt-1 text-xs text-ink-low">{t('profile.mastered.none')}</p>}
    </section>
  )
}
