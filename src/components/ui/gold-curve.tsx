import { useId } from 'react'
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

const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/**
 * The team's gold-lead curve (us − them, gold only), one point per minute, with the moments set on it at their time
 * (mock-up 1). No detail is drawn between two minutes. `showGlyphs` follows Settings › Apparence.
 * 05/12 (user, « le changement de couleur (bleu positif et rouge négatif) est important »): the line is blue above zero
 * (we lead) and red below (we trail), with a light fill on each side; each moment is a point on the curve with its glyph
 * and timer above, clickable like the Laning phase analysis (`onMarker`: open the moment, move the video there).
 */
export function GoldCurve({ curve, markers, width = 520, height = 132, showGlyphs = typeof document === 'undefined' || document.documentElement.getAttribute('data-curve-glyphs') !== 'off', className, onMarker, selected = null }: {
  curve: readonly GoldPoint[]
  markers: readonly CurveMarker[]
  width?: number
  height?: number
  showGlyphs?: boolean
  className?: string
  /** A click on a moment's point (its index in `markers`). */
  onMarker?: (index: number) => void
  /** The index of the moment opened (drawn larger). */
  selected?: number | null
}) {
  const id = useId().replace(/:/g, '')
  if (curve.length < 2) return null
  const dur = Math.max(1, curve[curve.length - 1].tSec)
  const max = Math.max(500, ...curve.map((p) => Math.abs(p.gap)))
  const padTop = 24, padBottom = 16, padX = 8
  const x = (t: number) => padX + (t / dur) * (width - 2 * padX)
  const y = (g: number) => padTop + ((max - g) / (2 * max)) * (height - padTop - padBottom)
  const zero = y(0)
  const d = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.tSec).toFixed(1)} ${y(p.gap).toFixed(1)}`).join(' ')
  const area = `${d} L${x(curve[curve.length - 1].tSec).toFixed(1)} ${zero.toFixed(1)} L${x(curve[0].tSec).toFixed(1)} ${zero.toFixed(1)} Z`
  const above = `${id}-above`, below = `${id}-below`
  // Contre-audit N7 (10/12): each glyph + timer label stays inside the frame (anchored to the edge it is near) and two
  // labels never cover each other (the later one goes under its point when the place above is taken).
  const labels: Array<{ x: number; y: number; anchor: 'start' | 'middle' | 'end' } | null> = []
  const placed: Array<{ l: number; r: number; y: number }> = []
  markers.forEach((m) => {
    const g = goldAtCurve(curve, m.tSec)
    if (g == null) { labels.push(null); return }
    const cx = x(m.tSec), cy = y(g)
    const w = (SEVERITY[m.level].glyph.length + 1 + mm(m.tSec).length) * 6.6
    const anchor = cx > width - w / 2 - 1 ? 'end' : cx < w / 2 + 1 ? 'start' : 'middle'
    const lx = anchor === 'end' ? width - 1 : anchor === 'start' ? 1 : cx
    const l = anchor === 'end' ? lx - w : anchor === 'start' ? lx : lx - w / 2
    const free = (ty: number) => !placed.some((p) => p.l < l + w && l < p.r && Math.abs(p.y - ty) < 12)
    const up = Math.max(11, cy - 10), down = Math.min(height - padBottom - 2, cy + 19)
    const ty = free(up) ? up : free(down) ? down : up
    placed.push({ l, r: l + w, y: ty })
    labels.push({ x: lx, y: ty, anchor })
  })
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label="gold" style={{ width: '100%', height: 'auto' }}>
      <defs>
        <clipPath id={above}><rect x="0" y="0" width={width} height={zero} /></clipPath>
        <clipPath id={below}><rect x="0" y={zero} width={width} height={height - zero} /></clipPath>
      </defs>
      <path d={area} fill="var(--blue)" opacity="0.12" clipPath={`url(#${above})`} />
      <path d={area} fill="var(--fatale)" opacity="0.12" clipPath={`url(#${below})`} />
      <line x1="0" x2={width} y1={zero} y2={zero} stroke="var(--rule-strong)" strokeWidth="1" />
      <path d={d} fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinejoin="round" clipPath={`url(#${above})`} />
      <path d={d} fill="none" stroke="var(--fatale)" strokeWidth="2" strokeLinejoin="round" clipPath={`url(#${below})`} />
      {markers.map((m, i) => {
        const g = goldAtCurve(curve, m.tSec)
        if (g == null) return null
        const def = SEVERITY[m.level]
        const cx = x(m.tSec), cy = y(g)
        const on = selected === i
        // A fatal moment is a filled point, the others a ring; the opened one is larger.
        const filled = m.level === 'fatale'
        const point = (
          <>
            {m.label && <title>{`${mm(m.tSec)} · ${m.label}`}</title>}
            {showGlyphs && labels[i] && (
              <text x={labels[i]!.x} y={labels[i]!.y} textAnchor={labels[i]!.anchor} fontSize="11" fontWeight="700" fill={def.color}>
                {def.glyph} {mm(m.tSec)}
              </text>
            )}
            <circle cx={cx} cy={cy} r={on ? 7 : 5} fill={filled ? def.color : 'var(--ground)'} stroke={def.color} strokeWidth={on ? 2.5 : 2} />
          </>
        )
        return onMarker ? (
          <g key={`${m.tSec}-${i}`} role="button" tabIndex={0} aria-label={`${mm(m.tSec)}${m.label ? ` · ${m.label}` : ''}`} style={{ cursor: 'pointer' }}
            onClick={() => onMarker(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMarker(i) } }}>
            {/* A larger invisible target: the point alone is small to hit. */}
            <circle cx={cx} cy={cy} r={11} fill="transparent" />
            {point}
          </g>
        ) : <g key={`${m.tSec}-${i}`}>{point}</g>
      })}
      <text x={padX} y={height - 3} fontSize="11" fill="var(--text-low)">0:00</text>
      <text x={width - padX} y={height - 3} fontSize="11" textAnchor="end" fill="var(--text-low)">{mm(dur)}</text>
    </svg>
  )
}
