import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {ChevronDown, ChevronUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ReassessmentBanner } from '@/components/Coaching/ReassessmentBanner'
import { CheckinSection, DevPlanCard } from '@/components/Coaching/DevPlanCard'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import type { MySessionObjectives, MyVodActionItem } from '@/lib/myTeam'
import { useCollab } from '@/hooks/useCollab'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import type { DevPlan } from '@/lib/devPlan'
import { ExperimentPanel } from '@/components/Assistant/ExperimentPanel'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import type { AssistantInsight, AssistantReport, CoachExperimentState } from '@/components/Assistant/types'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { fmtDate } from '@/lib/format'
import { ChampName } from '@/components/ChampName'
import { DoneCheck } from '@/components/ui/game-controls'
import { useMinWidth } from '@/hooks/useMinWidth'
import { PersonalReviewTab } from '@/components/PersonalReview/PersonalReviewCard'

interface RelatedGame {
  id: string
  champion: string
  win: boolean
  endedAt: number
  reviewed: boolean
}

/**
 * "Mon plan" (docs/moteur/MOTEUR_REGLES.md §5 Interface). 10/12/2026 (user: too much information on one view): four tabs,
 * each thing in one place only —
 *   · Focus & expériences: the focus and its experiment, the next priorities, the finished experiments;
 *   · Objectifs du coach: objectives the coach assigned, mine for the coming team sessions, VOD review actions;
 *   · Plan de développement: the staff's development plans and the 1:1 notes;
 *   · Mon bilan: « Faire mon propre bilan », the latest personal review and the previous ones.
 * The mastered fundamentals left Mon plan: they are listed in the Profil only. Every tab scrolls inside itself, never the
 * page; from 1280 px a tab's blocks flow in two balanced columns, three from 1600 px when the tab has enough blocks.
 */
type PlanTab = 'focus' | 'coach' | 'devplan' | 'review'
// 10/12 (user): « Mon bilan » matters too much to come last — right after Focus & expériences.
const PLAN_TABS: PlanTab[] = ['focus', 'review', 'coach', 'devplan']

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
  const wide = useMinWidth(1280)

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
  const experiment = experiments?.active ?? experiments?.recent ?? null
  // Old links (?tab=plan / history) open the focus tab, where the history now lives.
  const raw = params.get('tab')
  const tab: PlanTab = (PLAN_TABS as string[]).includes(raw ?? '') ? raw as PlanTab : 'focus'
  const setTab = (x: PlanTab) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', x); return n }, { replace: true })

  const panel = 'panel-surface flex flex-col gap-3 rounded-lg border border-rule p-4'
  const pane = (id: PlanTab) => cn('absolute inset-0 overflow-y-auto overscroll-contain', tab !== id && 'hidden')
  // Two columns from 1280 px; three from 1600 px only for a tab with enough blocks to fill them (no empty column).
  const flow = (three: boolean) => cn('gap-3 xl:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid', three && 'min-[1600px]:columns-3')
  const historyList = experiments ? experiments.history : []
  // The finished experiments in detail (criterion, one segment per game, verdict and rate, what follows).
  const historyBlock = historyList.length > 0 && (
    <section key="history" data-testid="plan-history" aria-label={t('plan.historyTitle')} className={cn(panel, 'shrink-0')}>
      <h2 className="t-section">{t('plan.historyTitle')}</h2>
      <ul className="grid gap-x-3 gap-y-2 xl:grid-cols-2 min-[1600px]:grid-cols-3">
        {historyList.map((exp) => (
          <li key={exp.id} className="space-y-0.5">
            {exp.endedAt && <p className="text-[11px] tabular-nums text-hextech-text-dim">{fmtDate(exp.endedAt)}</p>}
            <ExperimentPanel experiment={exp} objectiveLabel={objectiveLabel} />
          </li>
        ))}
      </ul>
    </section>
  )
  const focusSection = focus && (
    <section key="focus" data-testid="plan-focus" aria-label={t('plan.focusTitle')} className={cn(panel, 'shrink-0')}>
      <h2 className="t-section">{t('plan.focusTitle')}</h2>
      <InsightBlock insight={focus} text={text} objectiveLabel={objectiveLabel} navigate={navigate} />
      {experiment && <ExperimentPanel experiment={experiment} objectiveLabel={objectiveLabel} />}
    </section>
  )
  const othersSection = others.length > 0 && (
    <section key="others" aria-label={t('plan.otherTitle')} className={cn(panel, 'shrink-0')}>
      <div><h2 className="t-section">{t('plan.otherTitle')}</h2><p className="text-sm text-ink-low max-xl:hidden">{t('plan.otherDesc')}</p></div>
      {others.map((i) => <InsightBlock key={i.key} insight={i} text={text} objectiveLabel={objectiveLabel} navigate={navigate} />)}
    </section>
  )
  const empty = 'hidden text-sm text-ink-low peer-empty:block'

  return (
    <div className="animate-fade-in flex h-full min-h-0 flex-col">
      {/* Layout audit 02/12: the header on one line (title, streak, the next step and its button), then the tabs. */}
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="t-page" title={t('plan.subtitle')}>{t('plan.title')}</h1>
        {summary && summary.thisWeek > 0 && <p className="text-xs text-ink-low">{t('plan.weekStreak', { count: summary.thisWeek })}{summary.weeksInARow > 1 ? ` · ${t('plan.weeksInARow', { count: summary.weeksInARow })}` : ''}</p>}
        {/* Audit v2 (07/12): the next step in full; it wraps on 2 lines if needed. */}
        <p className="ml-auto hidden min-w-0 flex-1 text-balance text-right text-[13px] leading-snug text-ink-low lg:block">{focus ? t('plan.next.withFocus') : t('plan.next.noFocus')}</p>
        <Button size="sm" className="lg:ml-0 ml-auto" onClick={() => navigate('/session')}>{t('plan.next.start')}</Button>
      </div>
      <div role="tablist" aria-label={t('plan.tabs.label')} className="mt-2 flex shrink-0 gap-1 overflow-x-auto border-b border-rule">
        {PLAN_TABS.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
            className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors', tab === x ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {t(`plan.tabs.${x}`)}
          </button>
        ))}
      </div>

      <div className="relative mt-3 min-h-0 flex-1">
        {/* Audit 10/12 (B-10.1): only the active tab is rendered — a class toggle let tailwind-merge drop `hidden`.
            I-10.4: from 1280 px the focus and what to watch side by side, the history below across the width (its
            experiments two, then three a row); frames hug their content instead of stretching over empty space. */}
        {tab === 'focus' && (
        <div className={pane('focus')}>
          <div className="mb-3 shrink-0 empty:hidden"><ReassessmentBanner /></div>
          {!focus && others.length === 0 && historyList.length === 0 && (
            <Card className="mb-3"><CardContent className="pt-6 text-sm text-hextech-text-dim">{t('plan.empty')}</CardContent></Card>
          )}
          <div className="space-y-3" data-testid="plan-focus-columns">
            {(focusSection || othersSection) && (
              <div className={cn('grid gap-3', focusSection && othersSection && 'xl:grid-cols-2')}>{focusSection}{othersSection}</div>
            )}
            {historyBlock}
          </div>
        </div>
        )}
        {tab === 'coach' && (
          <div className={pane('coach')}>
            {/* 20/11 (docs/DECISIONS.md): what my coach gave me. Nothing without a group. */}
            <div className={cn('peer', flow(false))}><CoachGoals /><VodActions /></div>
            <p className={empty}>{t('plan.tabs.noCoach')}</p>
          </div>
        )}
        {tab === 'devplan' && (
          <div className={pane('devplan')}>
            {/* 10/12: the plan in the wide column, the 1:1 notes beside it in a narrow one (two cards of very different heights). */}
            <div className="peer grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_26rem]"><StaffPlans splitCheckins={wide} /></div>
            <p className={empty}>{t('plan.tabs.noDevPlan')}</p>
          </div>
        )}
        {tab === 'review' && (
          <div className={pane('review')}><PersonalReviewTab /></div>
        )}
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
function StaffPlans({ splitCheckins = false }: { /** Audit v2 (07/12, ≥ 1600 px one view): the 1:1 notes as their own card, so the columns balance. */ splitCheckins?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const { groups, myUserId, nameOf } = useCollab()
  const [plans, setPlans] = useState<Array<{ groupId: string; plan: DevPlan }>>([])
  const withPlan = plans.map((p) => p.groupId)
  const ids = groups.map((g) => g.id).join(',')

  const load = useCallback(() => {
    if (!myUserId || !ids || !window.api.devPlanGetMine) { setPlans([]); return () => {} }
    let alive = true
    void Promise.all(ids.split(',').map((id) => window.api.devPlanGetMine(id).then((p) => (p ? { groupId: id, plan: p as DevPlan } : null)).catch(() => null)))
      .then((found) => { if (alive) setPlans(found.filter((x): x is { groupId: string; plan: DevPlan } => !!x)) })
    return () => { alive = false }
  }, [ids, myUserId])
  useEffect(() => load(), [load])

  if (!myUserId || withPlan.length === 0) return null
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })
  const cards = (
    <section aria-label={t('plan.staff.title')} className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
      {withPlan.map((groupId) => {
        const group = groups.find((g) => g.id === groupId)
        return (
          <DevPlanCard
            key={groupId}
            groupId={groupId}
            playerId={myUserId}
            mode="player"
            hideCheckins={splitCheckins}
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
  if (!splitCheckins) return cards
  // 10/12: the 1:1 notes come first, so they close the shorter column and the tall plan card (its axes now carry a
  // composer each) starts the next one: the columns end level at 1440 and 1920.
  return (
    <>
      {plans.map(({ groupId, plan }) => (
        <Card key={`checkins-${groupId}`} className="p-4 xl:col-start-2 xl:row-start-1"><CheckinSection planId={plan.id} checkins={plan.checkins} locale={i18n.language} mode="player" onAdded={() => { load() }} /></Card>
      ))}
      {cards}
    </>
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
    <>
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
    </>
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
            {/* Audit v2 (07/12): the app's round check, not the native box. */}
            <DoneCheck checked={x.done} onCheckedChange={() => { void toggle(x) }} label={t('plan.markActionDone', { text: x.text })} className="shrink-0" />
            <span className={cn('min-w-0 flex-1', x.done ? 'text-hextech-text-dim line-through' : 'text-hextech-text-bright')}>{x.text}</span>
            <Link to={`/coaching?tab=vod&vod=${encodeURIComponent(x.vodSessionId)}`} className="shrink-0 text-xs text-hextech-gold hover:underline">{x.vodTitle}</Link>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
