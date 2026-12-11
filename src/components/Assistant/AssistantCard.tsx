import { useCallback, useEffect, useState } from 'react'
import { ChampName } from '@/components/ChampName'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle, CheckCircle2, Coffee, Dumbbell, FlaskConical, Info, ListChecks, PlayCircle, Sparkles,
  Target, ThumbsDown, ThumbsUp, TrendingDown, Swords,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import { ExperimentPanel } from './ExperimentPanel'
import { assistantIntroKey, type AssistantAction, type AssistantInsight, type AssistantMoment, type AssistantReport, type AssistantTone } from './types'
import { nf } from '@/lib/format'

/** Audit v2 (07/12): the engine's decimals (6.4) in the app's locale (« 6,4 » in French), like every other figure. */
function localNumbers<T extends Record<string, unknown> | undefined>(params: T): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params ?? {})) out[k] = typeof v === 'number' && !Number.isInteger(v) ? nf(v) : (v as string | number)
  return out
}

interface AssistantCardProps {
  moment: AssistantMoment
  /** Post-game moment: the game the 3 points are about (defaults to the latest). */
  gameId?: string | null
  /** Change it to make the card reload (e.g. number of games in the session). */
  refreshKey?: string | number
  className?: string
  /** Extra block at the bottom of the card (weekly: the Codex priority of the week). */
  footer?: React.ReactNode
}

const TONE_ICON: Record<AssistantTone, React.ComponentType<{ className?: string }>> = {
  positive: CheckCircle2,
  warning: AlertTriangle,
  negative: TrendingDown,
  neutral: Info,
}

const TONE_COLOR: Record<AssistantTone, string> = {
  positive: 'text-hextech-green',
  warning: 'text-hextech-gold',
  negative: 'text-[#E24C3A]',
  neutral: 'text-hextech-cyan',
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

const INTEGER_METRICS = new Set(['deaths', 'laneScore', 'goldDiff14'])

/** Best/worst profile values, formatted per metric (integers for counts/scores, one decimal otherwise). */
function formatMetricValue(metric: string, value: number): string {
  return nf(value, INTEGER_METRICS.has(metric) ? 0 : 1)
}

/**
 * The assistant's report for one moment, with its actions (👍/👎 vote, start / abandon an experiment). Shared by the
 * card and by Statistiques (Lot 16 rév. 2), which lays the weekly report's parts out in separate tabs.
 */
export function useAssistantReport(moment: AssistantMoment, gameId?: string | null, refreshKey?: string | number) {
  const { t } = useTranslation()
  const fundamentals = useLocalizedFundamentals()
  const [report, setReport] = useState<AssistantReport | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [reload, setReload] = useState(0)
  const [starting, setStarting] = useState(false)

  const objectiveLabel = useCallback(
    (id: string) => fundamentals.flatMap((c) => c.fundamentals).find((f) => f.id === id)?.label ?? id,
    [fundamentals],
  )

  useEffect(() => {
    let alive = true
    window.api
      .getAssistantReport(moment, gameId ?? null)
      .then((r) => { if (alive) setReport(r) })
      .catch(() => { if (alive) setReport(null) })
      .finally(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [moment, gameId, refreshKey, reload])

  const startExperiment = useCallback(async (insight: AssistantInsight) => {
    setStarting(true)
    try {
      await window.api.coachStartExperiment(insight.problemId, insight.tagSlug, insight.ruleId)
      setReload((n) => n + 1)
    } catch { /* not measurable any more: the card simply stays as it is */ } finally {
      setStarting(false)
    }
  }, [])

  const abandonExperiment = useCallback(async (experimentId: string) => {
    try { await window.api.coachAbandonExperiment(experimentId) } finally { setReload((n) => n + 1) }
  }, [])

  const vote = useCallback(
    async (insight: AssistantInsight, v: 1 | -1) => {
      const next = insight.vote === v ? 0 : v
      setReport((r) => r && {
        ...r,
        insights: r.insights.map((i) => (i.key === insight.key ? { ...i, vote: next === 0 ? null : next } : i)),
      })
      try {
        await window.api.sendAssistantFeedback(insight.key, insight.ruleId, moment, next)
      } catch { /* the vote is a hint; a failed write must not break the card */ }
    },
    [moment],
  )

  const text = useCallback(
    (insight: AssistantInsight) => {
      const params: Record<string, string | number> = localNumbers(insight.params)
      for (const [k, kind] of Object.entries(insight.paramKinds)) {
        if (kind === 'objective' && typeof params[k] === 'string') params[k] = objectiveLabel(params[k] as string)
      }
      return t(insight.messageKey, params)
    },
    [t, objectiveLabel],
  )

  return { moment, report, loaded, starting, objectiveLabel, startExperiment, abandonExperiment, vote, text }
}

export type AssistantState = ReturnType<typeof useAssistantReport>

/** Weekly verdict line: games, wins, win rate, reviews, and the week before. */
export function AssistantWeeklySummary({ a, className }: { a: AssistantState; className?: string }) {
  const { t } = useTranslation()
  const s = a.report?.summary
  if (!s) return null
  return (
    <p className={cn('text-sm text-hextech-text', className)}>
      {s.games > 0
        ? t('assistant.weekly.summary', { games: s.games, wins: s.wins, winrate: s.winrate ?? 0, reviewed: s.reviewed })
        : t('assistant.weekly.noGames')}
      {s.previousGames > 0 && s.winrate != null && s.previousWinrate != null && (
        // Audit v2 (07/12): one block, it wraps as a whole (never « 44 » on one line and « % de victoires » on the next).
        <>{' '}<span className="inline-block text-hextech-text-dim">{t('assistant.weekly.vsPrevious', { winrate: s.previousWinrate })}</span></>
      )}
    </p>
  )
}

/** The ranked points (focus first), each with its reason, vote and action. */
export function AssistantInsightList({ a }: { a: AssistantState }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { report, moment } = a
  if (!report) return null
  return (
    <>
      {report.insights.length === 0 && (
        <p className="text-sm text-hextech-text-dim">{t(`assistant.empty.${moment}`)}</p>
      )}

      {report.insights.map((insight) => {
        const Icon = TONE_ICON[insight.tone]
        return (
          <div
            key={insight.key}
            className={cn('rounded-md bg-hextech-elevated/60 px-3 py-2 space-y-1.5', insight.focus && 'ring-1 ring-hextech-gold/60')}
            data-testid="assistant-insight"
            data-rule-id={insight.ruleId}
            data-problem-id={insight.problemId}
            data-focus={insight.focus ? 'true' : undefined}
          >
            <div className="flex items-start gap-2">
              <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', TONE_COLOR[insight.tone])} />
              <div className="min-w-0 flex-1">
                {insight.focus && (
                  <span
                    className="mb-1 inline-block rounded bg-hextech-gold/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-hextech-gold"
                    title={t('assistant.focusHint')}
                  >
                    {t('assistant.focus')}
                  </span>
                )}
                <p className="text-sm text-hextech-text-bright">{a.text(insight)}</p>
                <p className="text-[11px] text-hextech-text-dim mt-0.5">
                  {t(insight.why.key, localNumbers(insight.why.params))}
                  {insight.support > 0 && <> {t('assistant.support', { count: insight.support })}</>}
                </p>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label={t('assistant.feedback.helpful')}
                  title={t('assistant.feedback.helpful')}
                  onClick={() => a.vote(insight, 1)}
                  className={cn('rounded p-1 hover:bg-hextech-elevated', insight.vote === 1 ? 'text-hextech-green' : 'text-hextech-text-dim')}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={t('assistant.feedback.notHelpful')}
                  title={t('assistant.feedback.notHelpful')}
                  onClick={() => a.vote(insight, -1)}
                  className={cn('rounded p-1 hover:bg-hextech-elevated', insight.vote === -1 ? 'text-[#E24C3A]' : 'text-hextech-text-dim')}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {insight.action && (
              <ActionRow action={insight.action} objectiveLabel={a.objectiveLabel} navigate={navigate} />
            )}
            {insight.focus && insight.canExperiment && moment !== 'weekly'
              && !(report.experiment?.status === 'active' && report.experiment.problemId === insight.problemId) && (
              <div className="pl-6">
                <button
                  type="button"
                  disabled={a.starting}
                  data-testid="coach-start-experiment"
                  title={t('coach.experiment.startHint')}
                  className="inline-flex items-center gap-1 rounded border border-hextech-gold/50 bg-hextech-gold/10 px-2 py-0.5 text-[11px] text-hextech-gold-bright hover:bg-hextech-gold/20 disabled:opacity-50"
                  onClick={() => a.startExperiment(insight)}
                >
                  <FlaskConical className="h-3 w-3" />
                  {t('coach.experiment.start', { n: 5 })}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

/** « Ce qui compte pour toi »: the 3 strongest win drivers in the player's own games. */
export function AssistantDrivers({ a, withTitle = true }: { a: AssistantState; withTitle?: boolean }) {
  const { t } = useTranslation()
  const drivers = a.report?.drivers?.drivers.slice(0, 3) ?? []
  if (drivers.length === 0) return null
  return (
    <div className="space-y-1.5 pt-1">
      {withTitle && <p className="text-xs font-medium text-hextech-gold">{t('assistant.drivers.title')}</p>}
      {drivers.map((d) => (
        // Stacked (name + direction, then the bar) so it fits the narrow
        // dashboard column instead of overflowing fixed-width columns.
        <div key={d.metric} className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate text-xs text-hextech-text">{t(`assistant.metrics.${d.metric}`)}</span>
            <span className="shrink-0 text-[11px] text-hextech-text-dim">
              {/* 02/12: the player's own games split, never the model's sign alone (« moins → plus de victoires » read as nonsense). */}
              {d.split
                ? d.split.kind === 'zero'
                  ? t('assistant.drivers.favourable', { fav: d.split[d.split.favourable].winRate, other: d.split[d.split.favourable === 'above' ? 'below' : 'above'].winRate })
                  : t(d.split.favourable === 'above' ? 'assistant.drivers.above' : 'assistant.drivers.below', {
                    value: Math.round(d.split.threshold * 10) / 10,
                    fav: d.split[d.split.favourable].winRate,
                    other: d.split[d.split.favourable === 'above' ? 'below' : 'above'].winRate,
                  })
                : t(d.direction === 'higher' ? 'assistant.drivers.higher' : 'assistant.drivers.lower')}
            </span>
          </div>
          <div className="h-1.5 rounded bg-hextech-elevated overflow-hidden">
            <div className="h-full bg-hextech-cyan" style={{ width: `${Math.round(d.importance * 100)}%` }} />
          </div>
        </div>
      ))}
      <p className="text-[11px] text-hextech-text-dim">
        {t('assistant.drivers.explain', { n: a.report?.drivers?.games ?? 0, objective: a.objectiveLabel(drivers[0].objectiveId) })}
      </p>
    </div>
  )
}

/** « Toi au meilleur vs au pire »: the indicators of the best and worst games. */
export function AssistantBestWorst({ a, withTitle = true }: { a: AssistantState; withTitle?: boolean }) {
  const { t } = useTranslation()
  const bw = a.report?.bestWorst
  if (!bw || bw.indicators.length === 0) return null
  return (
    <div className="space-y-1.5 pt-1" data-testid="assistant-best-worst">
      {withTitle && <p className="text-xs font-medium text-hextech-gold">{t('assistant.bestWorst.title')}</p>}
      {bw.indicators.map((ind) => (
        <div key={ind.metric} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 text-xs">
          <span className="min-w-0 truncate text-hextech-text">{t(`assistant.metrics.${ind.metric}`)}</span>
          <span className="text-right font-mono text-hextech-green">{formatMetricValue(ind.metric, ind.bestMean)}</span>
          <span className="text-hextech-text-dim">{t('assistant.bestWorst.vs')}</span>
          <span className="text-right font-mono text-hextech-red">{formatMetricValue(ind.metric, ind.worstMean)}</span>
        </div>
      ))}
      <p className="text-[11px] text-hextech-text-dim">
        {t('assistant.bestWorst.explain', { best: bw.bestGames, worst: bw.worstGames })}
      </p>
    </div>
  )
}

/**
 * Rule-based assistant (Phase A): a few explained, ranked points for one
 * moment — post-game, session brief or weekly summary. Every point says why
 * it was raised and can be rated 👍/👎, which re-weights the rules locally.
 */
export function AssistantCard({ moment, gameId, refreshKey, className, footer }: AssistantCardProps) {
  const { t } = useTranslation()
  const a = useAssistantReport(moment, gameId, refreshKey)
  const { report, loaded } = a

  if (!loaded || !report) return null
  if (moment !== 'weekly' && report.insights.length === 0 && report.basisGames < 3) return null

  return (
    <Card className={cn('border-hextech-cyan/20 bg-gradient-to-b from-hextech-blue/10 to-hextech-blue/10', className)} data-testid={`assistant-card-${moment}`}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-hextech-cyan" />
          {t(`assistant.title.${moment}`)}
        </CardTitle>
        <p className="text-xs text-hextech-text-dim">{t(assistantIntroKey(report.intro.key), report.intro.params)}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {moment === 'weekly' && <AssistantWeeklySummary a={a} />}

        {report.experiment && moment !== 'weekly' && (
          <ExperimentPanel
            experiment={report.experiment}
            objectiveLabel={a.objectiveLabel}
            onAbandon={() => a.abandonExperiment(report.experiment!.id)}
          />
        )}

        <AssistantInsightList a={a} />

        {moment === 'weekly' && <AssistantDrivers a={a} />}
        {moment === 'weekly' && <AssistantBestWorst a={a} />}
        {footer}
      </CardContent>
    </Card>
  )
}

function ActionRow({
  action,
  objectiveLabel,
  navigate,
}: {
  action: AssistantAction
  objectiveLabel: (id: string) => string
  navigate: ReturnType<typeof useNavigate>
}) {
  const { t } = useTranslation()
  const chip = 'inline-flex items-center gap-1 rounded border border-hextech-border px-2 py-0.5 text-[11px] text-hextech-text hover:text-hextech-gold-bright hover:border-hextech-gold/50'
  switch (action.type) {
    case 'objective':
      return (
        <div className="pl-6">
          <button type="button" className={chip} onClick={() => navigate('/session')}>
            <Target className="h-3 w-3 text-hextech-gold" />
            {t('assistant.actions.objective', { objective: objectiveLabel(action.objectiveId) })}
          </button>
        </div>
      )
    case 'rewatch':
      return (
        <div className="pl-6 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-hextech-text-dim">{t('assistant.actions.rewatch')}</span>
          {action.clips.map((c) => (
            <button
              key={`${c.gameId}-${c.gameTimeSec}`}
              type="button"
              className={cn(chip, !c.recordingId && 'opacity-60')}
              title={c.recordingId ? undefined : t('assistant.actions.noRecording')}
              onClick={() => navigate(c.recordingId ? `/record/${c.recordingId}?at=${c.gameTimeSec}` : `/lane-phase/${c.gameId}`)}
            >
              <PlayCircle className="h-3 w-3 text-hextech-cyan" />
              <ChampName id={c.champion} inline size={16} /> {formatTime(c.gameTimeSec)}
            </button>
          ))}
        </div>
      )
    case 'lanePhase':
      return (
        <div className="pl-6">
          <button type="button" className={chip} onClick={() => navigate(`/lane-phase/${action.gameId}`)}>
            <Swords className="h-3 w-3 text-hextech-cyan" />
            {t('assistant.actions.lanePhase')}
          </button>
        </div>
      )
    case 'break':
      return (
        <p className="pl-6 text-[11px] text-hextech-gold flex items-center gap-1">
          <Coffee className="h-3 w-3" />
          {t('assistant.actions.break', { minutes: action.minutes })}
        </p>
      )
    case 'drill':
      return (
        <p className="pl-6 text-[11px] text-hextech-text flex items-center gap-1">
          <Dumbbell className="h-3 w-3 text-hextech-cyan" />
          {t(`assistant.drills.${action.drillId}`)}
        </p>
      )
    case 'review':
      return (
        <div className="pl-6">
          <button type="button" className={chip} onClick={() => navigate(action.gameId ? `/review?gameId=${action.gameId}` : '/review')}>
            <ListChecks className="h-3 w-3 text-hextech-cyan" />
            {t('assistant.actions.review')}
          </button>
        </div>
      )
  }
}
