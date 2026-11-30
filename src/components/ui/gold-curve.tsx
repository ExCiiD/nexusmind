import { SEVERITY, type SeverityLevel } from '@/lib/severity'
import type { GoldPoint } from '@/lib/microReview/gameMoments'

export interface CurveMarker { tSec: number; level: SeverityLevel; label?: string }

/** Gold at a time on the curve, interpolated between two minutes (the curve exists at minutes only). */
function goldAtCurve(curve: readonly GoldPoint[], tSec: number): number | null {
  if (curve.length === 0) return null
  if (tSec <= curve[0].tSec) return curve[0].gap
  for (let i = 1; i < curve.length; i++) {
    if (tSec <= curve[i].tSec) {
      const a = curve[i - 1], b = curve[i]
      return a.gap + ((b.gap - a.gap) * (tSec - a.tSec)) / Math.max(1, b.tSec - a.tSec)
    }
  }
  return curve[curve.length - 1].gap
}

/**
 * The team's gold-lead curve (us − them, gold only), one point per minute, with the moments' glyphs set on it at their
 * time (mock-up 1). No detail is drawn between two minutes. `showGlyphs` follows Settings › Apparence.
 */
export function GoldCurve({ curve, markers, width = 520, height = 120, showGlyphs = typeof document === 'undefined' || document.documentElement.getAttribute('data-curve-glyphs') !== 'off', className }: {
  curve: readonly GoldPoint[]
  markers: readonly CurveMarker[]
  width?: number
  height?: number
  showGlyphs?: boolean
  className?: string
}) {
  if (curve.length < 2) return null
  const dur = Math.max(1, curve[curve.length - 1].tSec)
  const max = Math.max(500, ...curve.map((p) => Math.abs(p.gap)))
  const padTop = 18, padBottom = 16
  const x = (t: number) => (t / dur) * width
  const y = (g: number) => padTop + ((max - g) / (2 * max)) * (height - padTop - padBottom)
  const d = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.tSec).toFixed(1)} ${y(p.gap).toFixed(1)}`).join(' ')
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label="gold" style={{ width: '100%', height: 'auto' }}>
      <line x1="0" x2={width} y1={y(0)} y2={y(0)} stroke="var(--rule-strong)" strokeWidth="1" />
      <path d={d} fill="none" stroke="var(--text-hi)" strokeWidth="1.5" />
      {showGlyphs && markers.map((m, i) => {
        const g = goldAtCurve(curve, m.tSec)
        if (g == null) return null
        const def = SEVERITY[m.level]
        return (
          <text key={`${m.tSec}-${i}`} x={x(m.tSec)} y={y(g) - 7} textAnchor="middle" fontSize="13" fontWeight="700" fill={def.color}>
            {m.label && <title>{m.label}</title>}{def.glyph}
          </text>
        )
      })}
      <text x="0" y={height - 3} fontSize="11" fill="var(--text-low)">0:00</text>
      <text x={width} y={height - 3} fontSize="11" textAnchor="end" fill="var(--text-low)">{mm(dur)}</text>
    </svg>
  )
}
