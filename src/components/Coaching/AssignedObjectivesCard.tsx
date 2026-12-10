import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Flag, X } from 'lucide-react'
import { DoneCheck } from '@/components/ui/game-controls'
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
          <div key={a.id} className="rounded-lg border border-hextech-border-dim p-3 text-sm" data-testid="assigned-objective">
            {/* 10/12 (user: no generic forms): « Fait » is the round check that lights up, « Ignorer » a quiet cross. */}
            <div className="flex items-start gap-2.5">
            <DoneCheck checked={false} onCheckedChange={() => { void setStatus(a, 'done') }} label={t('coaching.assigned.done')} className="mt-0.5" />
            <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {assignedLabels(a, label).map((name) => (
                <span key={name} className="rounded bg-hextech-gold/10 px-2 py-0.5 text-hextech-gold">{name}</span>
              ))}
              <span className="text-xs text-hextech-text-dim">
                {t('coaching.assigned.by', { name: nameOf(a.assignedBy) })}
                {a.dueDate && ` · ${t('coaching.assigned.due', { date: new Date(a.dueDate).toLocaleDateString(i18n.language) })}`}
              </span>
            </div>
            {a.note && <p className="mt-1.5 whitespace-pre-wrap text-hextech-text">{a.note}</p>}
            {/* A written objective (03/12) has no automatic measure: no session on it. */}
            {onUse && !isCustomAssignment(a) && (
              <Button size="sm" className="mt-2" onClick={() => onUse(a.objectiveIds, a.note, a.id)}>{t('coaching.assigned.use')}</Button>
            )}
            </div>
            <button type="button" onClick={() => { void setStatus(a, 'dismissed') }} aria-label={t('coaching.assigned.dismiss')} title={t('coaching.assigned.dismiss')}
              className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-low hover:bg-raised hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
            </div>
          </div>
        ))}
        {planLink && <Link to="/plan" className="inline-block text-sm font-medium text-hextech-gold hover:text-hextech-gold-bright">{t('mySpace.seeInPlan')}</Link>}
      </CardContent>
    </Card>
  )
}
