import { CHART_AXIS_TICK, CHART_GRID, SERIES_TOKENS, seriesColor } from '@/lib/chartTheme'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { useTranslation } from 'react-i18next'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { fmtDate } from '@/lib/format'

interface DataPoint {
  date: string
  fundamentalId: string
  score: number
}

interface ProgressChartProps {
  data: DataPoint[]
  fundamentalIds?: string[]
}


export function ProgressChart({ data, fundamentalIds }: ProgressChartProps) {
  const { t } = useTranslation()
  const allFundamentals = useLocalizedFundamentals()

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-hextech-text-dim">
        {t('charts.noProgress')}
      </div>
    )
  }

  const ids = fundamentalIds || [...new Set(data.map((d) => d.fundamentalId))]

  // Group by the locale display label so "31/03/2026" only ever appears once,
  // even when two ISO timestamps (e.g. 2026-03-30T23:00Z and 2026-03-31T00:00Z)
  // land on the same local calendar day due to UTC offset.
  // The earliest ISO timestamp in each group is kept for chronological sorting.
  const dateMap = new Map<string, { minIso: string; scores: Record<string, number> }>()
  for (const point of data) {
    if (!ids.includes(point.fundamentalId)) continue
    const display = fmtDate(point.date, { day: 'numeric', month: 'short', year: 'numeric' })
    if (!dateMap.has(display)) {
      dateMap.set(display, { minIso: point.date, scores: {} })
    } else {
      const entry = dateMap.get(display)!
      if (point.date < entry.minIso) entry.minIso = point.date
    }
    dateMap.get(display)!.scores[point.fundamentalId] = point.score
  }

  const chartData = [...dateMap.entries()]
    .sort((a, b) => a[1].minIso.localeCompare(b[1].minIso))
    .map(([date, { scores }]) => ({ date, ...scores }))

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
        <XAxis dataKey="date" tick={CHART_AXIS_TICK} />
        <YAxis domain={[0, 10]} tick={CHART_AXIS_TICK} />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--rule-strong)',
            borderRadius: '8px',
            color: 'var(--text)',
          }}
        />
        <Legend wrapperStyle={{ color: 'var(--text-low)', fontSize: 12 }} />
        {ids.map((id, i) => (
          <Line
            key={id}
            type="monotone"
            dataKey={id}
            stroke={seriesColor(i % SERIES_TOKENS.length)}
            strokeWidth={2}
            dot={{ r: 4, fill: seriesColor(i % SERIES_TOKENS.length) }}
            connectNulls
            name={allFundamentals.flatMap((c) => c.fundamentals).find((f) => f.id === id)?.label || id.replace(/_/g, ' ')}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}
