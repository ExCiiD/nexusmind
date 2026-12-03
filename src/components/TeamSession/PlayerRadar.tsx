import { useTranslation } from 'react-i18next'
import type { RadarAxis, RadarAxisKey } from '@/pages/TeamSessions/historyContract'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { radarAxisAngle } from '@/lib/fundamentalsRadarCore'
import { RadarSectors } from '@/components/Charts/RadarSectors'

const UNIT: Partial<Record<RadarAxisKey, string>> = { kp: ' %' }
const fmt = (v: number | null | undefined, key: RadarAxisKey) => {
  if (v == null || !Number.isFinite(v)) return '—'
  // FB: a game is 0 or 1, a session the share of its games (shown in %).
  if (key === 'fb') return `${nf(v * 100, 0)} %`
  const d = key === 'eff' ? 2 : Math.abs(v) >= 100 ? 0 : 1
  return `${nf(v, d)}${UNIT[key] ?? ''}`
}

/**
 * Player vs direct opponent radar (gold = player, dashed red = opponent). Hand-rolled SVG like FundamentalsRadarChart.
 * Scores are 0-100 relative to the better of the two on each axis (Back contract), the raw values are in the tooltip
 * and in the table under the chart, which is the accessible alternative (the SVG itself is aria-hidden).
 */
/** `compact` (the player sheet's « Chiffres » tab, 03/12): a smaller chart, the legend and the table toggle on one line. */
/** `labels` (Lot 20, Stats collectives): the two polygons' names when they are not « player vs opponent » (a player vs the team, now vs before). */
/** `fill` (Lot 20): the chart takes the height its parent leaves (a flex column), keeping its ratio. */
export function PlayerRadar({ axes, size = 260, compact = false, labels, fill = false }: { axes: RadarAxis[]; size?: number; compact?: boolean; labels?: { player: string; other: string }; fill?: boolean }) {
  const { t: tr } = useTranslation()
  const t = ((k: string, o?: Record<string, unknown>) => (labels && k === 'teamSessions.detail.indiv.radarPlayer' ? labels.player : labels && k === 'teamSessions.detail.indiv.radarOpponent' ? labels.other : tr(k, o))) as unknown as typeof tr
  const n = axes.length
  if (n < 3) return <p className="text-xs text-hextech-text-dim">{t('teamSessions.detail.indiv.radarNoData')}</p>
  const label = (k: RadarAxisKey) => t(`teamSessions.detail.indiv.axis.${k}`, { defaultValue: k })

  const c = size / 2
  const r = size * 0.34
  const pt = (i: number, score: number) => {
    const ang = radarAxisAngle(i, n)
    const d = r * (Math.max(0, Math.min(100, score)) / 100)
    return [c + d * Math.cos(ang), c + d * Math.sin(ang)] as const
  }
  const poly = (key: 'player' | 'opponent') => axes.map((a, i) => pt(i, a[key]).map((v) => v.toFixed(1)).join(',')).join(' ')

  return (
    <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-1.5' : compact ? "space-y-1.5" : "space-y-3"}>
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-hextech-text">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-hextech-gold" aria-hidden />{t('teamSessions.detail.indiv.radarPlayer')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-hextech-red" aria-hidden />{t('teamSessions.detail.indiv.radarOpponent')}</span>
      </div>
      <svg viewBox={`0 0 ${size} ${size}`} className={cn("mx-auto w-full overflow-visible", fill ? 'min-h-[140px] flex-1' : compact ? "max-w-[236px]" : "max-w-[320px]")} aria-hidden>
        {/* 03/12: the 3 categories' sectors, the Combat axes centred on the top (same layout as the dashboard's). */}
        <RadarSectors keys={axes.map((a) => a.key)} cx={c} cy={c} r={r} labelR={r + 34} fontSize={9} round />
        {[0.33, 0.66, 1].map((s, i) => <circle key={s} cx={c} cy={c} r={r * s} fill="none" stroke="rgba(255,255,255,0.09)" strokeDasharray={i === 2 ? undefined : '2 2'} />)}
        {axes.map((a, i) => {
          const ang = radarAxisAngle(i, n)
          return (
            <g key={a.key}>
              <line x1={c} y1={c} x2={c + r * Math.cos(ang)} y2={c + r * Math.sin(ang)} stroke="rgba(255,255,255,0.1)" />
              <text x={c + (r + 18) * Math.cos(ang)} y={c + (r + 14) * Math.sin(ang)} textAnchor="middle" dominantBaseline="middle" className="fill-hextech-text-dim text-xs font-medium">{label(a.key)}</text>
            </g>
          )
        })}
        <polygon points={poly('opponent')} fill="rgba(200, 70, 70, 0.10)" stroke="rgb(200, 70, 70)" strokeWidth={1.5} strokeDasharray="4 3" />
        <polygon points={poly('player')} fill="rgba(212, 162, 76, 0.22)" stroke="#D4A24C" strokeWidth={2} />
        {axes.map((a, i) => {
          const [x, y] = pt(i, a.player)
          return <circle key={a.key} cx={x} cy={y} r={3.5} fill="#D4A24C"><title>{`${label(a.key)} — ${t('teamSessions.detail.indiv.radarPlayer')} ${fmt(a.playerRaw, a.key)} · ${t('teamSessions.detail.indiv.radarOpponent')} ${fmt(a.opponentRaw, a.key)}`}</title></circle>
        })}
      </svg>
      <details className={cn('text-xs', fill && 'shrink-0')}>
        <summary className="cursor-pointer rounded text-hextech-text-dim hover:text-hextech-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('teamSessions.detail.indiv.radarTable')}</summary>
        <table className="mt-2 w-full">
          <thead className="text-xs uppercase tracking-wider text-hextech-text-dim">
            <tr>
              <th scope="col" className="px-2 py-1 text-left font-semibold">{t('teamSessions.detail.indiv.radarAxis')}</th>
              <th scope="col" className="px-2 py-1 text-right font-semibold text-hextech-gold">{t('teamSessions.detail.indiv.radarPlayer')}</th>
              <th scope="col" className="px-2 py-1 text-right font-semibold">{t('teamSessions.detail.indiv.radarOpponent')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hextech-border-dim/40">
            {axes.map((a) => (
              <tr key={a.key}>
                <th scope="row" className="px-2 py-1 text-left font-medium text-hextech-text">{label(a.key)}</th>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-hextech-text-bright">{fmt(a.playerRaw, a.key)}</td>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-hextech-text">{fmt(a.opponentRaw, a.key)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
