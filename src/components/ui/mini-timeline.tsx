import { SEVERITY, type SeverityLevel } from '@/lib/severity'
import { cn } from '@/lib/utils'

export interface TimelineMoment {
  /** Seconds into the game. */
  t: number
  level: SeverityLevel
  /** Tooltip: the annotated line. */
  label?: string
}

/**
 * The mini annotated timeline (V6): 160 × 16 px, the game's length as a `rule-strong` hairline, one marker per moment
 * whose height and colour follow the severity; a good moment (`!`) sits above the line. Decorative for a screen
 * reader (the list next to it carries the text); the tooltips carry the annotated lines.
 */
export function MiniTimeline({ durationSec, moments, curve, width = 160, height = 16, className }: {
  durationSec: number
  moments: readonly TimelineMoment[]
  /** The team's gold-lead curve, drawn faintly behind the markers. */
  curve?: ReadonlyArray<{ tSec: number; gap: number }>
  width?: number
  height?: number
  className?: string
}) {
  const dur = Math.max(1, durationSec)
  const base = height - 2
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('shrink-0 overflow-visible', className)} role="img" aria-label={`${moments.length}`}>
      <line x1="0" y1={base} x2={width} y2={base} stroke="var(--rule-strong)" strokeWidth="1" />
      {curve && curve.length > 1 && (() => { const m = Math.max(500, ...curve.map((p) => Math.abs(p.gap))); return <polyline fill="none" stroke="var(--field)" strokeWidth="1" opacity="0.7" points={curve.map((p) => `${(Math.min(1, p.tSec / dur) * width).toFixed(1)},${(base / 2 - (p.gap / m) * (base / 2 - 1)).toFixed(1)}`).join(' ')} /> })()}
      {moments.map((m, i) => {
        const x = Math.min(width - 1, Math.max(1, (m.t / dur) * width))
        const def = SEVERITY[m.level]
        const h = Math.min(def.markerPx, base)
        return (
          <line key={`${m.t}-${i}`} x1={x} x2={x} y1={m.level === 'good' ? base - h : base} y2={m.level === 'good' ? base : base - h} stroke={def.color} strokeWidth="2" strokeLinecap="butt">
            {m.label && <title>{m.label}</title>}
          </line>
        )
      })}
    </svg>
  )
}
