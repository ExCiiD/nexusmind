import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {ChevronDown, ChevronUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ReassessmentBanner } from '@/components/Coaching/ReassessmentBanner'
import { DevPlanCard } from '@/components/Coaching/DevPlanCard'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import type { MySessionObjectives, MyVodActionItem } from '@/lib/myTeam'
import { useCollab } from '@/hooks/useCollab'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import type { DevPlan } from '@/lib/devPlan'
import { ExperimentPanel, criterionText } from '@/components/Assistant/ExperimentPanel'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import type { AssistantInsight, AssistantReport, CoachExperimentState } from '@/components/Assistant/types'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { fmtDate } from '@/lib/format'
import { ChampName } from '@/components/ChampName'

interface RelatedGame {
  id: string
  champion: string
  win: boolean
  endedAt: number
  reviewed: boolean
}

/**
 * "Mon plan" (docs/moteur/MOTEUR_REGLES.md §5 Interface): the focus and its
 * experiment, why it was picked, the next couple of priorities, the
 * verdict history and the fundamentals graduated so far. Everything here
 * is composed from endpoints the earlier lots already built — no new
 * diagnosis logic, just a dedicated place to see it all together.
 */
export function MyPlanPage() {
  // The streak, weekly and discreet (decision 30/11): sessions this week (day sessions count) and weeks in a row.
  const summary = useCachedQuery('games:sessions-summary', async () => (window.api as unknown as { sessionsSummary?: () => Promise<{ thisWeek: number; weeksInARow: number } | null> }).sessionsSummary?.() ?? null).data ?? null
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const fundamentals = useLocalizedFundamentals()
  const objectiveLabel = useCallback(
    (id: string) => fundamentals.flatMap((c) => c.fundamentals).find((f) => f.id === id)?.label ?? id,
    [fundamentals],
  )
  const [report, setReport] = useState<AssistantReport | null>(null)
  const [experiments, setExperiments] = useState<CoachExperimentState | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([window.api.getAssistantReport('weekly', null), window.api.coachExperiments()])
      .then(([r, e]) => { if (alive) { setReport(r); setExperiments(e) } })
      .catch(() => {})
      .finally(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [])

  const text = useCallback((insight: AssistantInsight) => {
    const params: Record<string, string | number> = { ...insight.params }
    for (const [k, kind] of Object.entries(insight.paramKinds)) {
      if (kind === 'objective' && typeof params[k] === 'string') params[k] = objectiveLabel(params[k] as string)
    }
    return t(insight.messageKey, params)
  }, [t, objectiveLabel])

  if (!loaded) return null

  const insights = report?.insights ?? []
  const focus = insights.find((i) => i.focus) ?? null
  const others = insights.filter((i) => i !== focus)
  // The streak, weekly and discreet (decision 30/11): days of this week on the current run, out of the sidebar.
  const experiment = experiments?.active ?? experiments?.recent ?? null
  const tab: 'plan' | 'coach' | 'history' = params.get('tab') === 'coach' ? 'coach' : params.get('tab') === 'history' ? 'history' : 'plan'
  const setTab = (x: 'plan' | 'coach' | 'history') => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', x); return n }, { replace: true })

  return (
    <div className="animate-fade-in">
      {/* Layout audit 02/12: the header on one line (title, streak, the next step and its button), then 3 tabs
          (what the app suggests · from my coach · history) instead of one long column beside a near-empty one. */}
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="t-page" title={t('plan.subtitle')}>{t('plan.title')}</h1>
        {summary && summary.thisWeek > 0 && <p className="text-xs text-ink-low">{t('plan.weekStreak', { count: summary.thisWeek })}{summary.weeksInARow > 1 ? ` · ${t('plan.weeksInARow', { count: summary.weeksInARow })}` : ''}</p>}
        <p className="ml-auto hidden max-w-md truncate text-[13px] text-ink-low lg:block" title={focus ? t('plan.next.withFocus') : t('plan.next.noFocus')}>{focus ? t('plan.next.withFocus') : t('plan.next.noFocus')}</p>
        <Button size="sm" className="lg:ml-0 ml-auto" onClick={() => navigate('/session')}>{t('plan.next.start')}</Button>
      </div>
      <div role="tablist" aria-label={t('plan.tabs.label')} className="mt-2 flex gap-1 border-b border-rule">
        {(['plan', 'coach', 'history'] as const).map((x) => (
          <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors', tab === x ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {t(x === 'plan' ? 'plan.tabs.plan' : x === 'coach' ? 'plan.tabs.coach' : 'plan.tabs.history')}
          </button>
        ))}
      </div>

      <div className="mt-3">
      <div className={cn('min-w-0 space-y-3', tab !== 'coach' && 'hidden')}>
      {/* 20/11 (docs/DECISIONS.md): the axes and notes my staff gave me, read here too. Nothing without a group or a plan. */}
      <div className="grid items-start gap-3 xl:grid-cols-2">
      <StaffPlans />
      <div className="space-y-3">
      <CoachGoals />
      <VodActions />
      </div>
      </div>
      </div>
      <div className={cn('min-w-0 space-y-3 max-xl:space-y-2', tab !== 'plan' && 'hidden')}>
      <ReassessmentBanner />

      {!focus && others.length === 0 && (
        <Card><CardContent className="pt-6 text-sm text-hextech-text-dim">{t('plan.empty')}</CardContent></Card>
      )}

      {focus && (
        <section data-testid="plan-focus" aria-label={t('plan.focusTitle')} className="space-y-3 max-xl:space-y-2">
          <p className="t-meta">{t('plan.focusTitle')}</p>
          <InsightBlock insight={focus} text={text} objectiveLabel={objectiveLabel} navigate={navigate} />
          {experiment && <ExperimentPanel experiment={experiment} objectiveLabel={objectiveLabel} />}
        </section>
      )}

      {others.length > 0 && (
        <section aria-label={t('plan.otherTitle')} className="space-y-3 max-xl:space-y-2">
          <div><h2 className="t-section">{t('plan.otherTitle')}</h2><p className="text-sm text-ink-low max-xl:hidden">{t('plan.otherDesc')}</p></div>
          {others.map((i) => <InsightBlock key={i.key} insight={i} text={text} objectiveLabel={objectiveLabel} navigate={navigate} />)}
        </section>
      )}

      </div>
      <div className={cn('min-w-0 space-y-3', tab !== 'history' && 'hidden')}>
      {experiments && experiments.history.length === 0 && experiments.graduated.length === 0 && <p className="text-sm text-ink-low">{t('plan.tabs.noHistory')}</p>}
      {experiments && experiments.history.length > 0 && (
        <section data-testid="plan-history" aria-label={t('plan.historyTitle')}>
          <h2 className="t-section mb-1">{t('plan.historyTitle')}</h2>
          <div>
            <ul className="divide-y divide-rule border-y border-rule">
              {experiments.history.map((exp) => (
                <li key={exp.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="text-hextech-text-bright truncate">{criterionText(t, exp.criterion, exp.problemId)}</p>
                    <p className="text-[11px] text-hextech-text-dim">
                      {exp.fundamentalId ? objectiveLabel(exp.fundamentalId) : t(`coach.problems.${exp.problemId}`)}
                      {exp.endedAt && ` · ${fmtDate(exp.endedAt)}`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-[13px] font-medium',
                      exp.verdict === 'acquired' && 'text-win',
                      exp.verdict === 'progressing' && 'text-brand',
                      exp.verdict === 'no_effect' && 'text-ink-low',
                    )}
                  >
                    {t(`plan.verdict.${exp.verdict}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {experiments && experiments.graduated.length > 0 && (
        <section data-testid="plan-graduated" aria-label={t('plan.graduatedTitle')}>
          <h2 className="t-section mb-1">{t('plan.graduatedTitle')}</h2>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-win">
            {experiments.graduated.map((fid) => <li key={fid}>{objectiveLabel(fid)}</li>)}
          </ul>
        </section>
      )}
      </div>
      </div>
    </div>
  )
}

function InsightBlock({
  insight,
  text,
  objectiveLabel,
  navigate,
}: {
  insight: AssistantInsight
  text: (i: AssistantInsight) => string
  objectiveLabel: (id: string) => string
  navigate: ReturnType<typeof useNavigate>
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [games, setGames] = useState<RelatedGame[] | null>(null)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && games === null && insight.relatedGameIds.length > 0) {
      const rows = await window.api.coachGamesByIds?.(insight.relatedGameIds).catch(() => [])
      setGames(rows ?? [])
    }
  }

  return (
    <div className="rounded-md bg-hextech-elevated/60 px-3 py-2 space-y-1.5" data-testid="plan-insight" data-problem-id={insight.problemId}>
      <p className="text-sm text-hextech-text-bright">{text(insight)}</p>
      {insight.action?.type === 'objective' && (
        <p className="text-[11px] text-hextech-gold">{t('assistant.actions.objective', { objective: objectiveLabel(insight.action.objectiveId) })}</p>
      )}
      {insight.relatedGameIds.length > 0 && (
        <button type="button" className="flex items-center gap-1 text-[11px] text-hextech-cyan hover:underline" onClick={toggle} data-testid="plan-why-toggle">
          {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {t('plan.why')}
        </button>
      )}
      {open && (
        <div className="flex flex-wrap gap-1.5 pt-1" data-testid="plan-why-games">
          {games === null && <span className="text-[11px] text-hextech-text-dim">{t('common.loading')}</span>}
          {games?.map((g) => (
            <button
              key={g.id}
              type="button"
              className="flex items-center gap-1 rounded border border-hextech-border px-2 py-0.5 text-[11px] text-hextech-text hover:border-hextech-gold/50 hover:text-hextech-gold-bright"
              onClick={() => navigate(g.reviewed ? `/history` : `/review?gameId=${g.id}`)}
            >
              <span className={g.win ? 'text-hextech-green' : 'text-[#E24C3A]'}>{g.win ? 'W' : 'L'}</span>
              <ChampName id={g.champion} size={16} /> · {fmtDate(g.endedAt)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The development plans the staff gave me (Coaching › Joueurs, the Management dashboard's DevPlanCard), one per group
 * that has one: the axes, my progress on each, and the 1:1 notes. Shown only when a group has a plan for me.
 */
function StaffPlans() {
  const { t, i18n } = useTranslation()
  const { groups, myUserId, nameOf } = useCollab()
  const [withPlan, setWithPlan] = useState<string[]>([])
  const ids = groups.map((g) => g.id).join(',')

  useEffect(() => {
    if (!myUserId || !ids || !window.api.devPlanGetMine) { setWithPlan([]); return }
    let alive = true
    void Promise.all(ids.split(',').map((id) => window.api.devPlanGetMine(id).then((p) => (p ? id : null)).catch(() => null)))
      .then((found) => { if (alive) setWithPlan(found.filter((x): x is string => !!x)) })
    return () => { alive = false }
  }, [ids, myUserId])

  if (!myUserId || withPlan.length === 0) return null
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })
  return (
    <section aria-label={t('plan.staff.title')} className="space-y-3">
      {withPlan.map((groupId) => {
        const group = groups.find((g) => g.id === groupId)
        return (
          <DevPlanCard
            key={groupId}
            groupId={groupId}
            playerId={myUserId}
            mode="player"
            meta={(plan: DevPlan) => {
              const last = [...plan.checkins].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
              const author = plan.createdByName || (plan.createdBy ? nameOf(plan.createdBy) : null)
              return [
                author ? t('plan.staff.givenBy', { name: author, group: group?.name ?? '—' }) : t('plan.staff.fromGroup', { group: group?.name ?? '—' }),
                t('plan.staff.updated', { date: date(plan.updatedAt) }),
                last?.createdBy ? t('plan.staff.lastNote', { name: nameOf(last.createdBy), date: date(last.createdAt) }) : null,
              ].filter(Boolean).join(' · ')
            }}
          />
        )
      })}
    </section>
  )
}

/** § 18.5 L2: the objectives my coach gave me — assigned ones, and mine for the coming team sessions. */
function CoachGoals() {
  const { t, i18n } = useTranslation()
  const fundamentals = useLocalizedFundamentals()
  const label = (id: string) => fundamentals.flatMap((c) => c.fundamentals).find((f) => f.id === id)?.label ?? id
  const [sessions, setSessions] = useState<MySessionObjectives[]>([])
  useEffect(() => {
    let alive = true
    window.api.mySessionObjectives?.().then((s) => { if (alive) setSessions(s) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return (
    <section aria-label={t('plan.coachGoals')} className="space-y-3">
      <AssignedObjectivesCard />
      {sessions.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">{t('plan.coachGoals')}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((s) => (
              <div key={s.sessionId} className="rounded-lg border border-hextech-border-dim p-3 text-sm">
                <p className="text-xs text-hextech-text-dim">
                  {s.title}{s.startsAt && ` · ${new Date(s.startsAt).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                </p>
                <p className="mt-0.5 font-semibold text-hextech-text-bright">{s.objectiveIds.map(label).join(' · ')}</p>
                {s.note && <p className="mt-0.5 text-hextech-text">{s.note}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </section>
  )
}

/** § 18.5 L6: the actions of the VOD reviews I am assigned to, with « fait » and a link to the review. */
function VodActions() {
  const { t } = useTranslation()
  const [items, setItems] = useState<MyVodActionItem[]>([])
  const load = useCallback(() => {
    window.api.myVodActionItems?.().then(setItems).catch(() => setItems([]))
  }, [])
  useEffect(() => { load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['coaching'], load)
  if (items.length === 0) return null
  const toggle = async (item: MyVodActionItem) => {
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)))
    await window.api.vodReviewSetActionItemDone(item.id, !item.done).catch(load)
  }
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{t('plan.vodActions')}</CardTitle></CardHeader>
      <CardContent className="space-y-1.5">
        {items.map((x) => (
          <div key={x.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={x.done} onChange={() => { void toggle(x) }} aria-label={t('plan.markActionDone', { text: x.text })} className="accent-hextech-gold" />
            <span className={cn('min-w-0 flex-1', x.done ? 'text-hextech-text-dim line-through' : 'text-hextech-text-bright')}>{x.text}</span>
            <Link to={`/coaching?tab=vod&vod=${encodeURIComponent(x.vodSessionId)}`} className="shrink-0 text-xs text-hextech-gold hover:underline">{x.vodTitle}</Link>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
