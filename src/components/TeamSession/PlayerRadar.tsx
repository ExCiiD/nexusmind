import { useTranslation } from 'react-i18next'
import type { RadarAxis, RadarAxisKey } from '@/pages/TeamSessions/historyContract'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { radarAxisAngle } from '@/lib/fundamentalsRadarCore'
import { RadarSectors, SECTOR_COLOR, sectorCategories } from '@/components/Charts/RadarSectors'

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
  // Audit 10/12 (I-10.9): a smaller ring and labels anchored away from it, so no label sits on the polygon (« Eff » read
  // « Fff »); the category names went to the legend (« LANING PHASE » fell on « CS@15 »).
  const r = size * 0.3
  const labelAt = (i: number) => {
    const ang = radarAxisAngle(i, n), cos = Math.cos(ang), sin = Math.sin(ang)
    const side = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end'
    return { x: c + (r + 8) * cos, y: c + (r + 8) * sin + (side === 'middle' ? Math.sign(sin) * 6 : 0), anchor: side as 'middle' | 'start' | 'end' }
  }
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
        <span className="ml-auto inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5" data-radar-sectors>
          {sectorCategories(axes.map((a) => a.key)).map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide" style={{ color: `color-mix(in oklab, ${SECTOR_COLOR[cat]} 78%, var(--text-low))` }}>
              <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: `color-mix(in oklab, ${SECTOR_COLOR[cat]} 45%, transparent)` }} />
              {tr(`radar.sector.${cat}`)}
            </span>
          ))}
        </span>
      </div>
      <svg viewBox={`0 0 ${size} ${size}`} className={cn("mx-auto w-full overflow-visible", fill ? 'min-h-[140px] flex-1' : compact ? "max-w-[236px]" : "max-w-[320px]")} aria-hidden>
        {/* 03/12: the 3 categories' sectors, the Combat axes centred on the top (same layout as the dashboard's). */}
        <RadarSectors keys={axes.map((a) => a.key)} cx={c} cy={c} r={r} labelR={r + 34} fontSize={9} round names={false} />
        {[0.33, 0.66, 1].map((s, i) => <circle key={s} cx={c} cy={c} r={r * s} fill="none" stroke="rgba(255,255,255,0.09)" strokeDasharray={i === 2 ? undefined : '2 2'} />)}
        {axes.map((a, i) => {
          const ang = radarAxisAngle(i, n)
          return (
            <g key={a.key}>
              <line x1={c} y1={c} x2={c + r * Math.cos(ang)} y2={c + r * Math.sin(ang)} stroke="rgba(255,255,255,0.1)" />
              <text x={labelAt(i).x} y={labelAt(i).y} textAnchor={labelAt(i).anchor} dominantBaseline="middle" fontSize={11} className="fill-hextech-text-dim font-medium">{label(a.key)}</text>
            </g>
          )
        })}
        <polygon points={poly('opponent')} fill="rgba(200, 70, 70, 0.10)" stroke="rgb(200, 70, 70)" strokeWidth={1.5} strokeDasharray="4 3" />
        {/* Audit 10/12: the theme colour, as the legend (Latte drew a violet legend for a gold line). */}
        <polygon points={poly('player')} fill="color-mix(in srgb, var(--hextech-gold) 22%, transparent)" stroke="var(--hextech-gold)" strokeWidth={2} />
        {axes.map((a, i) => {
          const [x, y] = pt(i, a.player)
          return <circle key={a.key} cx={x} cy={y} r={3.5} fill="var(--hextech-gold)"><title>{`${label(a.key)} — ${t('teamSessions.detail.indiv.radarPlayer')} ${fmt(a.playerRaw, a.key)} · ${t('teamSessions.detail.indiv.radarOpponent')} ${fmt(a.opponentRaw, a.key)}`}</title></circle>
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
