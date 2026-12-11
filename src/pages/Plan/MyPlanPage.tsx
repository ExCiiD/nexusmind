import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {ChevronDown, ChevronUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ReassessmentBanner } from '@/components/Coaching/ReassessmentBanner'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import type { MySessionObjectives, MyVodActionItem } from '@/lib/myTeam'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { ExperimentPanel } from '@/components/Assistant/ExperimentPanel'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import { outcomeOf, outcomeShort, outcomeTitle } from '@/lib/gameOutcomeView'
import type { AssistantInsight, AssistantReport, CoachExperimentState } from '@/components/Assistant/types'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { fmtDate } from '@/lib/format'
import { ChampName } from '@/components/ChampName'
import { DoneCheck } from '@/components/ui/game-controls'
import { PersonalReviewTab } from '@/components/PersonalReview/PersonalReviewCard'
import { PlayerFollowupTab } from '@/pages/Coaching/followup/TeamFollowupSection'
import { MyTasks } from '@/pages/Management/MySpaceTab'
import { useTeamSection } from '@/components/team/TeamSection'

interface RelatedGame {
  id: string
  champion: string
  win: boolean
  matchId?: string
  duration?: number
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
type PlanTab = 'focus' | 'coach' | 'review'
// 10/12 (user): « Mon bilan » matters too much to come last — right after Focus & expériences.
// Revue UX (DECISIONS 11/12): « Mon coach » is the single door to what the staff asks of me — the development plan and
// my progress, the coach's objectives and feedback, my tasks, the VOD actions (Coaching › « Mon plan de développement »
// and the old « Plan de développement » tab are gone; ?tab=devplan opens it).
const PLAN_TABS: PlanTab[] = ['focus', 'review', 'coach']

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
  const team = useTeamSection()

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
  const tab: PlanTab = raw === 'devplan' ? 'coach' : (PLAN_TABS as string[]).includes(raw ?? '') ? raw as PlanTab : 'focus'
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
      {others.map((i) => <InsightBlock key={i.key} folded insight={i} text={text} objectiveLabel={objectiveLabel} navigate={navigate} />)}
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
          team.group && team.myUserId ? (
            // Revue UX (11/12): the active group's plan, progress, objectives and feedback (PlayerPlanTab, as Coaching
            // showed it), my tasks and VOD actions on top of the right column. The page never scrolls: the panels do.
            <div className="absolute inset-0 flex min-h-0 flex-col overflow-y-auto overscroll-contain" data-testid="plan-my-coach">
              <PlayerFollowupTab key={team.group.id} groupId={team.group.id} myUserId={team.myUserId} nameOf={team.nameOf} view="plan"
                extra={<><div className="shrink-0"><MyTasks groupId={team.group.id} myUserId={team.myUserId} /></div><VodActions /><SessionGoals /></>} />
            </div>
          ) : (
            <div className={pane('coach')}>
              {/* 20/11 (docs/DECISIONS.md): what my coach gave me. Nothing without a group. */}
              <div className={cn('peer', flow(false))}><AssignedObjectivesCard /><SessionGoals /><VodActions /></div>
              <p className={empty}>{t('plan.tabs.noCoach')}</p>
            </div>
          )
        )}
        {tab === 'review' && (
          <div className={pane('review')}><PersonalReviewTab /></div>
        )}
      </div>
    </div>
  )
}

/** The first sentence of an insight (« Aussi à surveiller » folded, Revue UX 11/12); decimals like 6.4 are not an end. */
function firstSentence(s: string): { head: string; rest: string } {
  const m = /^(.+?[.!?])\s+(?=\S)/.exec(s)
  return m ? { head: m[1], rest: s.slice(m[0].length) } : { head: s, rest: '' }
}

function InsightBlock({
  insight,
  text,
  objectiveLabel,
  navigate,
  folded = false,
}: {
  /** Revue UX (DECISIONS 11/12): one sentence; the rest, the suggested objective and « Pourquoi ? » open on click. */
  folded?: boolean
  insight: AssistantInsight
  text: (i: AssistantInsight) => string
  objectiveLabel: (id: string) => string
  navigate: ReturnType<typeof useNavigate>
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [games, setGames] = useState<RelatedGame[] | null>(null)
  const [expanded, setExpanded] = useState(false)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && games === null && insight.relatedGameIds.length > 0) {
      const rows = await window.api.coachGamesByIds?.(insight.relatedGameIds).catch(() => [])
      setGames(rows ?? [])
    }
  }

  if (folded && !expanded) {
    const { head } = firstSentence(text(insight))
    return (
      <button type="button" onClick={() => setExpanded(true)} aria-expanded={false} data-testid="plan-insight" data-problem-id={insight.problemId}
        className="flex w-full items-start gap-2 rounded-md bg-hextech-elevated/60 px-3 py-2 text-left text-sm text-hextech-text-bright hover:bg-hextech-elevated">
        <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
        <span className="min-w-0">{head}</span>
      </button>
    )
  }

  return (
    <div className="rounded-md bg-hextech-elevated/60 px-3 py-2 space-y-1.5" data-testid="plan-insight" data-problem-id={insight.problemId}>
      {folded
        ? <button type="button" onClick={() => setExpanded(false)} aria-expanded className="flex w-full items-start gap-2 text-left text-sm text-hextech-text-bright"><ChevronUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden /><span className="min-w-0">{text(insight)}</span></button>
        : <p className="text-sm text-hextech-text-bright">{text(insight)}</p>}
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
              {(() => { const o = outcomeOf(g); return <span className={o === 'win' ? 'text-hextech-green' : o === 'loss' ? 'text-[#E24C3A]' : 'text-ink-low'} title={outcomeTitle(t, o)}>{o === 'win' ? 'W' : o === 'loss' ? 'L' : outcomeShort(t, o)}</span> })()}
              <ChampName id={g.champion} size={16} /> · {fmtDate(g.endedAt)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** § 18.5 L2: my objectives for the coming team sessions (the assigned ones: AssignedObjectivesCard). */
function SessionGoals() {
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
