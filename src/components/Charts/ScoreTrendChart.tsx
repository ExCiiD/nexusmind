import { CHART_AXIS_TICK, CHART_GRID } from '@/lib/chartTheme'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useTranslation } from 'react-i18next'

interface ScoreTrendData {
  label: string
  score: number
  previousScore?: number
}

interface ScoreTrendChartProps {
  data: ScoreTrendData[]
  scoreName?: string
  previousScoreName?: string
}

export function ScoreTrendChart({ data, scoreName, previousScoreName }: ScoreTrendChartProps) {
  const { t } = useTranslation()

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-hextech-text-dim">
        {t('charts.noAssessment')}
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 40 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
        <XAxis
          dataKey="label"
          tick={{ ...CHART_AXIS_TICK, fontSize: 10 }}
          angle={-35}
          textAnchor="end"
          height={60}
        />
        <YAxis domain={[0, 10]} tick={CHART_AXIS_TICK} />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--rule-strong)',
            borderRadius: '8px',
            color: 'var(--text)',
          }}
        />
        {data.some((d) => d.previousScore !== undefined) && (
          <Bar dataKey="previousScore" fill="var(--field)" radius={[4, 4, 0, 0]} name={previousScoreName ?? t('charts.previous')} />
        )}
        <Bar dataKey="score" fill="var(--series-gold)" radius={[4, 4, 0, 0]} name={scoreName ?? t('charts.current')} />
      </BarChart>
    </ResponsiveContainer>
  )
}
