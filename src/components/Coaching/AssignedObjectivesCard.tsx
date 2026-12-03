import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Check, Flag, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { useCollab } from '@/hooks/useCollab'
import type { AssignedObjective } from '@/lib/collab'
import { assignedLabels, isCustomAssignment } from './assignedLabel'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'

/**
 * Player side: objectives a coach assigned. Optional `onUse` lets the session
 * page pre-select them for the next session.
 */
export function AssignedObjectivesCard({ onUse, planLink = false }: {
  onUse?: (objectiveIds: string[], note: string | null, assignmentId: string) => void
  /** « Mon espace » (§ 16): a « Voir dans Mon plan » link under the list. */
  planLink?: boolean
}) {
  const { t, i18n } = useTranslation()
  const { available, groups, nameOf } = useCollab()
  const fundamentals = useLocalizedFundamentals()
  const [items, setItems] = useState<AssignedObjective[]>([])

  const load = useCallback(async () => {
    if (!available) return
    setItems(await window.api.collabListAssignments(undefined, true).catch(() => []))
  }, [available])

  useEffect(() => { load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['coaching'], load, { enabled: available })

  if (!available || groups.length === 0 || items.length === 0) return null

  const label = (id: string) => {
    for (const c of fundamentals) {
      const f = c.fundamentals.find((x) => x.id === id)
      if (f) return f.label
    }
    return id
  }

  const setStatus = async (a: AssignedObjective, status: 'done' | 'dismissed') => {
    await window.api.collabSetAssignmentStatus(a.id, status).catch(() => {})
    await load()
  }

  return (
    <Card className="border-hextech-gold/40">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Flag className="h-4 w-4 text-hextech-gold" />
          {t('coaching.assigned.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.map((a) => (
          <div key={a.id} className="rounded-lg border border-hextech-border-dim p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              {assignedLabels(a, label).map((name) => (
                <span key={name} className="rounded bg-hextech-gold/10 px-2 py-0.5 text-hextech-gold">{name}</span>
              ))}
              <span className="text-xs text-hextech-text-dim">
                {t('coaching.assigned.by', { name: nameOf(a.assignedBy) })}
                {a.dueDate && ` · ${t('coaching.assigned.due', { date: new Date(a.dueDate).toLocaleDateString(i18n.language) })}`}
              </span>
            </div>
            {a.note && <p className="mt-2 whitespace-pre-wrap text-hextech-text">{a.note}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {/* A written objective (03/12) has no automatic measure: no session on it. */}
              {onUse && !isCustomAssignment(a) && (
                <Button size="sm" onClick={() => onUse(a.objectiveIds, a.note, a.id)}>{t('coaching.assigned.use')}</Button>
              )}
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setStatus(a, 'done')}>
                <Check className="h-3.5 w-3.5" />{t('coaching.assigned.done')}
              </Button>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => setStatus(a, 'dismissed')}>
                <X className="h-3.5 w-3.5" />{t('coaching.assigned.dismiss')}
              </Button>
            </div>
          </div>
        ))}
        {planLink && <Link to="/plan" className="inline-block text-sm font-medium text-hextech-gold hover:text-hextech-gold-bright">{t('mySpace.seeInPlan')}</Link>}
      </CardContent>
    </Card>
  )
}
