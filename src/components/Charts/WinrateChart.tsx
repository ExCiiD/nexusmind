import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { useTranslation } from 'react-i18next'

interface WinrateChartProps {
  wins: number
  losses: number
}

export function WinrateChart({ wins, losses }: WinrateChartProps) {
  const { t } = useTranslation()
  const total = wins + losses
  if (total === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-hextech-text-dim">
        {t('charts.noWinrate')}
      </div>
    )
  }

  const data = [
    { name: t('charts.wins'), value: wins },
    { name: t('charts.losses'), value: losses },
  ]
  const colors = ['var(--win)', 'var(--fatale)']
  const winrate = Math.round((wins / total) * 100)

  return (
    <div className="relative" role="img" aria-label={t('charts.winrateSummary', { wr: winrate, wins, losses })}>
      <ResponsiveContainer width="100%" height={160}>
        <PieChart>
          <Pie
            rootTabIndex={-1}
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={45}
            outerRadius={65}
            dataKey="value"
            strokeWidth={0}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={colors[i]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--rule-strong)',
              borderRadius: '8px',
              color: 'var(--text)',
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
        <div className="text-center">
          <div className="text-2xl font-bold text-hextech-gold-bright">{winrate}%</div>
          <div className="text-xs text-hextech-text">{total} {t('charts.games')}</div>
        </div>
      </div>
    </div>
  )
}
