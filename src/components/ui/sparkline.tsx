/**
 * A tiny trend line of one value per game (oldest first). The per-game series is 0/1 and jagged, so what is drawn is
 * its rolling mean over `window` games (V-11), ending on a dot at the latest value. Under `minPoints` games nothing is
 * drawn (small samples say nothing, R37). Decorative: the trend is also in words.
 */
export function Sparkline({ series, width = 72, height = 18, window = 5, minPoints = 8, className }: { series: ReadonlyArray<number | null>; width?: number; height?: number; window?: number; minPoints?: number; className?: string }) {
  const known = series.filter((v): v is number => v != null)
  if (known.length < minPoints) return <span className={className} style={{ display: 'inline-block', width, height }} aria-hidden />
  // Rolling mean over the last `window` known values; a game without a value breaks the line.
  const smooth: Array<number | null> = []
  const recent: number[] = []
  for (const v of series) {
    if (v == null) { smooth.push(null); continue }
    recent.push(v)
    if (recent.length > window) recent.shift()
    smooth.push(recent.reduce((a, b) => a + b, 0) / recent.length)
  }
  const vals = smooth.filter((v): v is number => v != null)
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const span = hi - lo || 1
  const pad = 3
  const step = (width - pad * 2) / (series.length - 1)
  const pos = (v: number, i: number) => [pad + i * step, height - 3 - ((v - lo) / span) * (height - 6)] as const
  let d = ''
  let pen = false
  let last: readonly [number, number] | null = null
  smooth.forEach((v, i) => {
    if (v == null) { pen = false; return }
    const [x, y] = pos(v, i)
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `
    pen = true
    last = [x, y]
  })
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <path d={d} fill="none" stroke="var(--text-low)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={(last as readonly [number, number])[0]} cy={(last as readonly [number, number])[1]} r="2.25" fill="var(--text-hi)" />}
    </svg>
  )
}
