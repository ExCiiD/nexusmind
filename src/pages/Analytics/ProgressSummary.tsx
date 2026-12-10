import { useTranslation } from 'react-i18next'
import { ArrowDownRight, ArrowUpRight, Minus, Target, Trophy } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { nf, fmtDate } from '@/lib/format'

interface Props {
  latest: Record<string, number>
  previous: Record<string, number>
  labelOf: (id: string) => string
  latestDate: string | null
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/**
 * "Where I stand", read in 5 seconds: average level, change since the previous assessment, strengths and areas to work
 * on. Built only from the assessment data the page already loads. Audit v2 (07/12): a full-height column (Progression ›
 * Où j'en suis puts the moves list beside it), the top 5 of each list; the « biggest moves » left for that list.
 */
export function ProgressSummary({ latest, previous, labelOf, latestDate }: Props) {
  const { t } = useTranslation()
  const ids = Object.keys(latest)
  if (ids.length === 0) return null

  const mean = avg(ids.map((id) => latest[id]))!
  const comparable = ids.filter((id) => previous[id] != null)
  const prevMean = avg(comparable.map((id) => previous[id]))
  const curMeanComparable = avg(comparable.map((id) => latest[id]))
  const delta = prevMean != null && curMeanComparable != null ? curMeanComparable - prevMean : null

  // Top and bottom of the ranking, never overlapping when few fundamentals are assessed.
  const sorted = [...ids].sort((a, b) => latest[b] - latest[a])
  const strengths = sorted.slice(0, Math.min(5, Math.ceil(sorted.length / 2)))
  const weaknesses = sorted.slice(sorted.length - Math.min(5, Math.floor(sorted.length / 2))).reverse()

  const fmt = (n: number) => nf(n, 1)

  return (
    <Card className="flex flex-col">
      <CardHeader className="shrink-0 p-4 pb-2">
        <CardTitle className="text-base">{t('analytics.summary.title')}</CardTitle>
        {latestDate && (
          <p className="text-xs text-hextech-text-dim">
            {t('analytics.summary.basedOn', { date: fmtDate(latestDate, { day: 'numeric', month: 'long', year: 'numeric' }) })}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 p-4 pt-0">
        <div className="shrink-0 rounded-lg bg-hextech-elevated/40 p-3">
          <div className="text-xs text-hextech-text-dim">{t('analytics.summary.average')}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-hextech-gold-bright">{fmt(mean)}</span>
            <span className="text-sm text-hextech-text-dim">/ 10</span>
          </div>
          {delta != null && (
            <div className={cn('mt-1 flex items-center gap-1 text-xs',
              delta > 0.05 ? 'text-hextech-green' : delta < -0.05 ? 'text-[#E24C3A]' : 'text-hextech-text-dim')}>
              {delta > 0.05 ? <ArrowUpRight className="h-3.5 w-3.5" /> : delta < -0.05 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              {t('analytics.summary.sincePrevious', { delta: `${delta > 0 ? '+' : ''}${fmt(delta)}` })}
            </div>
          )}
        </div>

        <SummaryList icon={<Trophy className="h-3.5 w-3.5 text-hextech-gold" />} title={t('analytics.summary.strengths')}
          items={strengths.map((id) => ({ id, label: labelOf(id), value: fmt(latest[id]) }))} />
        <SummaryList icon={<Target className="h-3.5 w-3.5 text-hextech-cyan" />} title={t('analytics.summary.toWork')}
          items={weaknesses.map((id) => ({ id, label: labelOf(id), value: fmt(latest[id]) }))} />
      </CardContent>
    </Card>
  )
}

function SummaryList({ icon, title, items }: { icon: React.ReactNode; title: string; items: Array<{ id: string; label: string; value: string }> }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-hextech-text-bright">{icon}{title}</div>
      <ul className="grid flex-1 text-[13px]" style={{ gridAutoRows: 'minmax(26px, 1fr)' }}>
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 border-b border-rule">
            <span className="truncate text-ink" title={i.label}>{i.label}</span><span className="shrink-0 tabular-nums text-hextech-text-dim">{i.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
