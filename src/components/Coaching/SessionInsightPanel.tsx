import { levelOfGame } from '@/lib/reviewLevelView'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BarChart3, CheckCircle2, Clock, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react'
import { useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel, findKpiLabel } from '@/lib/fundamentals'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

interface Review {
  kpiScores: string
  objectiveRespected: boolean
}

interface Game {
  id: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  reviewStatus: 'pending' | 'to_be_reviewed' | 'reviewed'
  reviewLevel?: 'none' | 'partial' | 'complete'
  review: Review | null
}

interface SessionInsightPanelProps {
  games: Game[]
  objectiveIds: string
  /** The session's locked KPIs: their average over the reviewed games, one line each. */
  kpiIds?: string[]
  /** Where the KPI lines show (e.g. only on tall screens). */
  kpiClassName?: string
}

interface InsightLine {
  icon: React.ComponentType<{ className?: string }>
  text: string
  variant: 'positive' | 'negative' | 'neutral' | 'warning'
}

const variantStyles: Record<InsightLine['variant'], string> = {
  positive: 'text-hextech-green',
  negative: 'text-hextech-red',
  neutral: 'text-hextech-text-dim',
  warning: 'text-hextech-gold',
}

/**
 * Builds live coaching insights from the current active session's game data.
 * All computations are deterministic and run client-side without any external call.
 */
function buildSessionInsights(games: Game[], t: TFunction): InsightLine[] {
  const counted = games.filter((g) => g.reviewStatus !== 'to_be_reviewed')
  if (counted.length === 0) return []

  const lines: InsightLine[] = []

  // Win/loss ratio
  const wins = counted.filter((g) => g.win).length
  const losses = counted.length - wins
  const wr = Math.round((wins / counted.length) * 100)
  lines.push({
    icon: wr >= 50 ? TrendingUp : TrendingDown,
    text: t('session.insight.record', { wins, losses, wr }),
    variant: wr >= 50 ? 'positive' : 'negative',
  })

  // Review completion
  const reviewed = counted.filter((g) => levelOfGame(g) !== 'none').length
  const pending = counted.length - reviewed
  if (reviewed === counted.length && reviewed > 0) {
    lines.push({
      icon: CheckCircle2,
      text: t('session.insight.allReviewed', { count: reviewed, total: counted.length }),
      variant: 'positive',
    })
  } else if (pending > 0) {
    lines.push({
      icon: AlertCircle,
      text: t('session.insight.pending', { count: pending }),
      variant: 'warning',
    })
  }

  // KPI averages from all reviews in this session
  const allKpiScores: number[] = []
  let objectiveRespectedCount = 0
  let reviewsWithObjectiveFlag = 0

  for (const game of counted) {
    if (!game.review) continue
    reviewsWithObjectiveFlag++
    if (game.review.objectiveRespected) objectiveRespectedCount++
    try {
      const map: Record<string, number> = JSON.parse(game.review.kpiScores)
      const vals = Object.values(map).filter((v) => typeof v === 'number' && v > 0)
      allKpiScores.push(...vals)
    } catch { /* ignore */ }
  }

  if (allKpiScores.length > 0) {
    const avg = allKpiScores.reduce((a, b) => a + b, 0) / allKpiScores.length
    const avgRounded = Math.round(avg * 10) / 10
    lines.push({
      icon: BarChart3,
      text: t('session.insight.kpiAverage', { avg: avgRounded }),
      variant: avg >= 7 ? 'positive' : avg >= 5 ? 'neutral' : 'negative',
    })
  }

  // Objective respect rate
  if (reviewsWithObjectiveFlag > 0) {
    const rate = Math.round((objectiveRespectedCount / reviewsWithObjectiveFlag) * 100)
    lines.push({
      icon: rate >= 60 ? CheckCircle2 : AlertCircle,
      text: t('session.insight.objectiveRate', { rate }),
      variant: rate >= 60 ? 'positive' : rate >= 40 ? 'warning' : 'negative',
    })
  }

  // Encourage more reviews if session is mid-way
  if (counted.length >= 3 && reviewed < counted.length * 0.5) {
    lines.push({
      icon: Clock,
      text: t('session.insight.reviewMore'),
      variant: 'neutral',
    })
  }

  return lines
}

export function SessionInsightPanel({ games, objectiveIds, kpiIds, kpiClassName }: SessionInsightPanelProps) {
  const { t } = useTranslation()
  const parsedObjectiveIds = useMemo(() => {
    try { return JSON.parse(objectiveIds) as string[] } catch { return [objectiveIds] }
  }, [objectiveIds])

  const allFundamentals = useLocalizedFundamentalList()

  const objectiveLabels = parsedObjectiveIds
    .map((id) => findFundamentalLabel(id, allFundamentals))
    .join(', ')

  const insights = useMemo(
    () => buildSessionInsights(games, t),
    [games, t],
  )

  // Audit v2 follow-up: each locked KPI's average over the reviewed games (the summary only gave the overall one).
  const kpiLines = useMemo(() => (kpiIds ?? []).map((id) => {
    const vals: number[] = []
    for (const g of games) {
      if (g.reviewStatus === 'to_be_reviewed' || !g.review) continue
      try { const v = (JSON.parse(g.review.kpiScores) as Record<string, number>)[id]; if (typeof v === 'number' && v > 0) vals.push(v) } catch { /* ignore */ }
    }
    return { id, label: findKpiLabel(id, allFundamentals), avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null }
  }), [kpiIds, games, allFundamentals])

  if (insights.length === 0) return null

  return (
    <Card className="border-hextech-cyan/20 bg-gradient-to-b from-hextech-blue/10 to-hextech-blue/10">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-hextech-cyan" aria-hidden />
          {t('session.insight.title')}
        </CardTitle>
        <p className="text-xs text-hextech-text-dim">
          {t('session.insight.subtitle', { objectives: objectiveLabels })}
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {insights.map((line, i) => {
          const Icon = line.icon
          return (
            <div key={i} className="flex items-start gap-2">
              <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', variantStyles[line.variant])} aria-hidden />
              <p className={cn('text-sm', variantStyles[line.variant])}>{line.text}</p>
            </div>
          )
        })}
        {kpiLines.length > 0 && (
          <div className={cn('border-t border-hextech-border-dim pt-2', kpiClassName)}>
            <p className="text-xs font-semibold text-hextech-text-dim">{t('session.insight.kpiBreakdown')}</p>
            <ul className="mt-1 space-y-1">
              {kpiLines.map((k) => (
                <li key={k.id} className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate text-hextech-text" title={k.label}>{k.label}</span>
                  <span className={cn('shrink-0 tabular-nums', k.avg == null ? 'text-hextech-text-dim' : k.avg >= 7 ? 'text-hextech-green' : k.avg >= 5 ? 'text-hextech-text' : 'text-hextech-red')}>{k.avg == null ? '—' : `${nf(k.avg, 1)}/10`}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
