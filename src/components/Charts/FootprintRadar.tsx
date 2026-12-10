import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { radarAxisAngle, type RadarAxisPoint } from '@/lib/fundamentalsRadarCore'
import { RadarSectors } from './RadarSectors'

/**
 * The performance footprint (DECISIONS 02/12): the last 15 games filled gold over the last 40 as a dashed outline;
 * the weakest axis in --grave; hover, focus or tap an axis for both values and the gap. Fills its positioned parent
 * (absolute inset-0) and keeps its ratio, so it sits centred whatever the box. Used by the dashboard and Statistiques.
 */
const RW = 290
const RH = 216
const CX = 145
const CY = 108
const R = 91

export function FootprintRadar({ points, counts, weakest, active, onActive, maxLabelPx }: { points: Array<RadarAxisPoint & { label: string }>; counts: { recent: number; older: number }; weakest: string | null; active: string | null; onActive: (k: string | null) => void
  /** Contre-audit (10/12, opt-in): the axis labels never draw larger than this many px, however large the radar is drawn. */
  maxLabelPx?: number }) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = svgRef.current
    if (!maxLabelPx || !el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setScale(Math.max(0.1, Math.min(r.width / RW, r.height / RH))) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [maxLabelPx])
  // Below 1: the labels shrink in the drawing's units so that on screen they stay at most maxLabelPx.
  const k = maxLabelPx ? Math.min(1, maxLabelPx / (10.5 * scale)) : 1
  const n = points.length
  const at = (i: number, r: number) => {
    // 03/12: the Combat axes centred on the top (RADAR_START_STEPS), Économie bottom right, Laning phase bottom left.
    const a = radarAxisAngle(i, n)
    return [CX + Math.cos(a) * r, CY + Math.sin(a) * r] as const
  }
  const ring = (f: number) => points.map((_, i) => at(i, R * f).map((v) => v.toFixed(1)).join(',')).join(' ')
  const poly = (k: 'recentScore' | 'snapshotScore') => points.map((p, i) => at(i, R * Math.max(0.04, (p[k] ?? 0) / 100)).map((v) => v.toFixed(1)).join(',')).join(' ')
  const hasOlder = points.some((p) => p.snapshotScore != null)
  const shown = points.find((p) => p.key === (active ?? '')) ?? null
  const shownIdx = shown ? points.indexOf(shown) : -1

  return (
    <svg ref={svgRef} viewBox={`0 0 ${RW} ${RH}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={t('dashboard.v3.print.aria', { recentCount: counts.recent, olderCount: counts.older, list: points.map((p) => `${p.label} ${p.recentScore ?? '—'} / ${p.snapshotScore ?? '—'}`).join(', ') })} onMouseLeave={() => onActive(null)}>
      <RadarSectors keys={points.map((p) => p.key)} cx={CX} cy={CY} r={R} labelR={R + 13} fontSize={7 * k} />
      {[1, 0.66, 0.33].map((f) => <polygon key={f} points={ring(f)} fill="none" stroke="var(--rule)" />)}
      {points.map((p, i) => { const [x, y] = at(i, R); return <line key={p.key} x1={CX} y1={CY} x2={x} y2={y} stroke="var(--rule)" /> })}
      <polygon className="dash-radar-shape" points={poly('recentScore')} fill="var(--series-gold)" fillOpacity={0.24} stroke="var(--series-gold)" strokeWidth={1.6} />
      {hasOlder && <polygon points={poly('snapshotScore')} fill="none" stroke="var(--text-low)" strokeWidth={1.1} strokeDasharray="4 3" pointerEvents="none" />}
      {points.map((p, i) => {
        const [lx, ly] = at(i, R + 13)
        const [dx, dy] = at(i, R * Math.max(0.04, (p.recentScore ?? 0) / 100))
        const weak = p.key === weakest
        const on = p.key === active
        return (
          <g
            key={p.key}
            tabIndex={0}
            role="button"
            aria-label={t('dashboard.v3.print.value', { axis: p.label, recent: p.recentScore ?? '—', older: p.snapshotScore ?? '—', recentCount: counts.recent, olderCount: counts.older })}
            className="cursor-pointer outline-none"
            onMouseEnter={() => onActive(p.key)}
            onFocus={() => onActive(p.key)}
            onBlur={() => onActive(null)}
            onClick={() => onActive(on ? null : p.key)}
          >
            {/* A wide invisible spoke: the axis is easy to hover or tap. */}
            <line x1={CX} y1={CY} x2={lx} y2={ly} stroke="transparent" strokeWidth={22} />
            <text x={lx} y={ly + 3.5 * k} textAnchor="middle" fontSize={10.5 * k} fontWeight={weak || on ? 700 : 400} fill={weak ? 'var(--grave)' : on ? 'var(--text-hi)' : 'var(--text-low)'}>{p.label}</text>
            {(weak || on) && <circle cx={dx} cy={dy} r={4} fill={weak ? 'var(--grave)' : 'var(--series-gold)'} />}
          </g>
        )
      })}
      {shown && (() => {
        const [dx, dy] = at(shownIdx, R * Math.max(0.04, (shown.recentScore ?? 0) / 100))
        const gap = shown.recentScore != null && shown.snapshotScore != null ? shown.recentScore - shown.snapshotScore : null
        // Line 1: the axis. Line 2: ■ recent  ┄ older  ▲/▼ gap (swatches match the legend under the chart).
        const w = Math.max(122, shown.label.length * 6.4 + 20)
        const x = Math.min(RW - w, Math.max(0, dx - w / 2))
        const y = dy > CY ? dy - 52 : dy + 10
        return (
          <g pointerEvents="none">
            <rect x={x} y={y} width={w} height={42} rx={4} fill="var(--raised)" stroke="color-mix(in oklab, var(--series-gold) 42%, var(--rule))" />
            <text x={x + 9} y={y + 16} fontSize={11.5} fontWeight={600} fill="var(--text-hi)">{shown.label}</text>
            <rect x={x + 9} y={y + 25} width={8} height={8} rx={1.5} fill="var(--series-gold)" fillOpacity={0.35} stroke="var(--series-gold)" />
            <text x={x + 21} y={y + 33} fontSize={11.5} fill="var(--text-hi)" className="tabular-nums">{shown.recentScore ?? '—'}</text>
            <line x1={x + 45} y1={y + 29} x2={x + 57} y2={y + 29} stroke="var(--text-low)" strokeDasharray="3 2" />
            <text x={x + 61} y={y + 33} fontSize={11.5} fill="var(--text-low)" className="tabular-nums">{shown.snapshotScore ?? '—'}</text>
            {gap != null && (
              <text x={x + 87} y={y + 33} fontSize={11.5} fontWeight={600} fill={gap > 0 ? 'var(--win)' : gap < 0 ? 'var(--grave)' : 'var(--text-low)'} className="tabular-nums">
                {gap > 0 ? `▲ ${gap}` : gap < 0 ? `▼ ${-gap}` : '='}
              </text>
            )}
          </g>
        )
      })()}
    </svg>
  )
}
