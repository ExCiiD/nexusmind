import { useTranslation } from 'react-i18next'
import { Eye } from 'lucide-react'
import { useCollab } from '@/hooks/useCollab'
import { checkinLevel, sharePreview } from '@/lib/wellbeingCore'
import { cn } from '@/lib/utils'

/**
 * 07/12 (Bien-être : alertes sur le planning, privacy policy § 3 bis): before a low (2 or less) or a 0 is saved, what
 * each group's staff will see — the state and value where wellbeing is shared, « possible indisponibilité » only for a
 * 0 elsewhere, nothing for a low elsewhere. Shown inline as soon as a value is low, so it is read before « Enregistrer ».
 */
export function WellbeingSharePreview({ energy, mood, sleep, className }: { energy: number | null; mood: number | null; sleep: number | null; className?: string }) {
  const { t } = useTranslation()
  const { groups } = useCollab()
  if (energy == null || mood == null || sleep == null) return null
  const values = { energy, mood, sleep }
  const level = checkinLevel(values)
  if (!level || groups.length === 0) return null
  const rows = sharePreview(values, groups.map((g) => ({ id: g.id, name: g.name, shared: g.sharing?.shareWellbeing === true })))
  const states = (list: Array<{ state: string; value: number }>) => list.map((s) => `${t(`wellbeingAlerts.state.${s.state}`)} ${s.value}`).join(', ')
  return (
    <div className={cn('space-y-1 rounded-md border border-grave/40 bg-grave/[0.06] px-3 py-2 text-xs', className)} data-testid="wellbeing-share-preview" role="note">
      <p className="flex items-center gap-1.5 font-semibold text-ink-hi"><Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />{t('wellbeingAlerts.preview.title')}</p>
      <ul className="space-y-0.5 text-ink">
        {rows.map((r) => (
          <li key={r.groupId}>{t(`wellbeingAlerts.preview.${r.tells}`, { group: r.groupName, states: states(r.states) })}</li>
        ))}
      </ul>
      {level === 'critical' && <p className="text-ink-low">{t('wellbeingAlerts.preview.criticalHint')}</p>}
    </div>
  )
}
