import { barScale, placeOn } from '@/lib/progressView'
import type { IndicatorStat } from '@/lib/playerProgressCore'

/** The usual range (p25 to p75) as a `raised` bar and the current value as a tick (mock-up 3). */
export function RangeBar({ stat, width = 200 }: { stat: Pick<IndicatorStat, 'base' | 'value'>; width?: number }) {
  const scale = barScale(stat)
  if (!scale || !stat.base) return <span className="text-ink-low">—</span>
  const x = (v: number) => placeOn(v, scale.lo, scale.hi) * width
  const a = x(stat.base.p25), b = x(stat.base.p75)
  return (
    <svg width={width} height={16} viewBox={`0 0 ${width} 16`} aria-hidden className="inline-block align-middle">
      <line x1="0" y1="8" x2={width} y2="8" stroke="var(--rule)" strokeWidth="1" />
      <rect x={a} y="4" width={Math.max(b - a, 2)} height="8" rx="2" fill="var(--rule-strong)" />
      {stat.value != null && <rect x={x(stat.value) - 1} y="1" width="2.5" height="14" fill="var(--text-hi)" />}
    </svg>
  )
}
