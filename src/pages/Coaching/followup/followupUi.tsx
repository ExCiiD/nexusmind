import { Children, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { AgendaItemKind, PointStatus, TrackedKpi } from './followupTypes'

/**
 * Lot 19 building blocks (maquettes v2/45-*): the panel with its condensed title, the status and kind pills, the list
 * that shows what fits (« +N plus anciennes ») and the KPI curve drawn at its box's size (logic of v2/45-fit.js).
 * Theme colours only: ink / rule / surface / brand / win / grave / series-gold.
 */

export function Panel({ title, meta, action, grow, className, bodyClassName, children, testId }: {
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  /** The panel that takes the room left in its column (`flex: 1 1 auto; min-height: 0`). */
  grow?: boolean
  className?: string
  bodyClassName?: string
  children: ReactNode
  testId?: string
}) {
  return (
    <section data-testid={testId} className={cn('flex flex-col rounded-lg border border-rule bg-surface px-3.5 py-3', grow ? 'min-h-0 flex-1' : 'shrink-0', className)}>
      <header className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="font-condensed text-[15px] font-bold leading-5 text-ink-hi">{title}</h3>
        {meta && <span className="font-condensed text-[12px] font-semibold text-ink-low">{meta}</span>}
        {action && <div className="ml-auto flex items-center gap-1.5">{action}</div>}
      </header>
      <div className={cn('mt-2 flex min-h-0 flex-1 flex-col', bodyClassName)}>{children}</div>
    </section>
  )
}

const pill = 'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 text-[12px] font-medium'

/** Point status. `stale` (days) only for the coach and the staff; players see « En cours ». */
export function StatusPill({ status, stale }: { status: PointStatus; stale?: number | null }) {
  const { t } = useTranslation()
  if (stale) return <span className={cn(pill, 'border-grave text-grave')}>{t('followup.status.stale', { days: stale })}</span>
  const tone = status === 'active' ? 'border-side text-side' : status === 'reached' ? 'border-win text-win' : 'border-rule-strong text-ink'
  return <span className={cn(pill, tone)}>{t(`followup.status.${status}`)}</span>
}

export function KindChip({ kind, className }: { kind: AgendaItemKind; className?: string }) {
  const { t } = useTranslation()
  return <span className={cn(pill, 'w-[5.25rem] justify-center border-rule-strong text-ink', className)}>{t(`followup.kind.${kind}`)}</span>
}

export function LinkChip({ children, className }: { children: ReactNode; className?: string }) {
  // Shrinks before the text beside it does (truncated, 40 % of the row at most).
  return <span className={cn('inline-block h-6 min-w-[4rem] max-w-[40%] shrink truncate whitespace-nowrap rounded-full border border-rule-strong px-2.5 text-[12px] font-medium leading-[22px] text-ink', className)}>{children}</span>
}

/** « exemple » on the ghost preview of an empty card. */
export function ExampleTag() {
  const { t } = useTranslation()
  return <span className={cn(pill, 'h-5 border-dashed border-rule-strong text-[11px] text-ink-low')}>{t('followup.example')}</span>
}

/**
 * A list that shows what fits its box and says how many are left (« +N … »). Every row is rendered; the rows past the
 * bottom are hidden, and the line under the list appears when at least one is. Re-measured when the box resizes.
 */
export function FitList({ children, more, className }: {
  children: ReactNode
  /** The line under the list for `n` hidden rows (null: nothing to say). */
  more?: (n: number) => ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const rows = Children.toArray(children)
  const [fits, setFits] = useState(rows.length)
  const measure = useCallback(() => {
    const box = ref.current
    if (!box) return
    const limit = box.clientHeight + 1
    let n = 0
    for (const el of Array.from(box.children) as HTMLElement[]) {
      if (el.offsetTop + el.offsetHeight <= limit) n++
      else break
    }
    setFits(Math.max(1, Math.min(n, box.children.length)))
  }, [])
  useLayoutEffect(() => {
    measure()
    const box = ref.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [measure, rows.length])
  const hidden = Math.max(0, rows.length - fits)
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col', className)}>
      <div ref={ref} className="relative min-h-0 flex-1 overflow-hidden">
        {rows.map((r, i) => <div key={i} className={i >= fits ? 'invisible' : undefined} aria-hidden={i >= fits || undefined}>{r}</div>)}
      </div>
      {hidden > 0 && more && <div className="shrink-0 pt-1.5 text-[12px] text-ink-low">{more(hidden)}</div>}
    </div>
  )
}

/** Writes a KPI value the way the mockups do: 61 %, 1,9, +540, −0,7. */
export function useKpiFormat() {
  const { i18n } = useTranslation()
  return useCallback((k: Pick<TrackedKpi, 'format' | 'decimals'>, v: number | null | undefined, forceDecimals?: boolean) => {
    if (v == null || !Number.isFinite(v)) return '—'
    const dec = forceDecimals ? 1 : k.decimals
    const abs = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(Math.abs(v))
    const zero = Math.abs(v) < 1e-9
    const sign = zero ? '' : v < 0 ? '−' : k.format === 'signed' ? '+' : ''
    return `${sign}${abs}${k.format === 'pct' ? ' %' : ''}`
  }, [i18n.language])
}

/** Progress since the point was set, and the weeks to the target at the current pace (Points et KPI). */
export function kpiReading(k: TrackedKpi): { delta: number | null; weeks: number; weeksToTarget: number | null; good: boolean | null } {
  const vals = k.weekly
  const last = [...vals].reverse().find((v): v is number => v != null) ?? null
  const fromIdx = k.pointSetWeek ?? 0
  // The « avant »: the value of the week the point was set, even older than the weeks shown (Back's pinnedValue).
  const from = (k.pointSetWeek == null ? k.pinnedValue : null) ?? vals.slice(fromIdx).find((v): v is number => v != null) ?? null
  const weeks = Math.max(1, vals.length - 1 - fromIdx)
  if (last == null || from == null) return { delta: null, weeks, weeksToTarget: null, good: null }
  const delta = last - from
  const good = Math.abs(delta) < 1e-9 ? null : k.better === 'up' ? delta > 0 : delta < 0
  let weeksToTarget: number | null = null
  if (k.target != null && good) {
    const pace = Math.abs(delta) / weeks
    const left = k.better === 'up' ? k.target - last : last - k.target
    weeksToTarget = left <= 0 ? 0 : Math.ceil(left / pace)
  }
  return { delta, weeks, weeksToTarget, good }
}

/**
 * One point a week over 6 weeks, the target as a green dashed line, a gold « point posé » marker on the week the point
 * was set, a gold line when the KPI goes the right way, orange otherwise. Drawn at the size of its box (round ticks).
 */
export function KpiCurve({ kpi, ghost, warn, className }: { kpi: TrackedKpi; ghost?: boolean; warn?: boolean; className?: string }) {
  const { t } = useTranslation()
  const fmt = useKpiFormat()
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const svg = useMemo(() => {
    const { w, h } = size
    const pts = kpi.weekly.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null)
    if (w < 40 || h < 40 || pts.length === 0) return null
    const n = kpi.weekly.length
    const all = pts.map((p) => p.v).concat(kpi.target == null ? [] : [kpi.target])
    let lo = Math.min(...all), hi = Math.max(...all)
    const pad = (hi - lo) * 0.12 || 1
    lo -= pad; hi += pad
    const want = h > 170 ? 4 : h > 100 ? 2 : 1
    const raw = (hi - lo) / want
    const mag = Math.pow(10, Math.floor(Math.log10(raw)))
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? 10 * mag
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step
    if (kpi.format === 'pct') { hi = Math.min(hi, 100); lo = Math.max(lo, 0) }
    const dec = step < 1
    const L = 40, R = 10, T = 16, B = 18
    const X = (i: number) => L + (i * (w - L - R)) / Math.max(1, n - 1)
    const Y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (h - T - B)
    const first = pts[0].v, last = pts[pts.length - 1].v
    const good = kpi.better === 'up' ? last >= first : last <= first
    const col = ghost ? 'var(--text-low)' : warn || !good ? 'var(--grave)' : 'var(--series-gold)'
    const rows = Math.round((hi - lo) / step)
    const grid = Array.from({ length: rows + 1 }, (_, r) => lo + ((hi - lo) * r) / rows)
    const line = pts.map((p) => `${X(p.i)},${Y(p.v)}`).join(' ')
    const labels = [5, 4, 3, 2, 1, 0].slice(-n).map((k) => (k === 0 ? t('followup.curve.now') : t('followup.curve.week', { n: k })))
    const fk = { format: kpi.format, decimals: (dec ? 1 : 0) as 0 | 1 }
    return (
      <svg width={w} height={h} className="block" role="img" aria-label={kpi.label}>
        {grid.map((v, r) => (
          <g key={r}>
            <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--rule)" />
            {h >= 60 && <text x={L - 6} y={Y(v) + 3.5} fill="var(--text-low)" fontSize={10} textAnchor="end">{fmt(fk, v)}</text>}
          </g>
        ))}
        {kpi.target != null && (
          <g>
            <line x1={L} x2={w - R} y1={Y(kpi.target)} y2={Y(kpi.target)} stroke="var(--win)" strokeDasharray="5 4" opacity={0.85} />
            <text x={w - R} y={Y(kpi.target) - 4} fill="var(--win)" fontSize={10.5} textAnchor="end">{t('followup.curve.target', { value: fmt(kpi, kpi.target, dec && kpi.target % 1 !== 0) })}</text>
          </g>
        )}
        {kpi.pointSetWeek != null && (() => {
          const xs = X(kpi.pointSetWeek), right = kpi.pointSetWeek > (n - 1) / 2
          return (
            <g>
              <line x1={xs} x2={xs} y1={T} y2={h - B} stroke="var(--series-gold)" strokeDasharray="2 3" />
              <text x={right ? xs - 4 : xs + 4} y={T - 4} fill="var(--series-gold)" fontSize={10.5} textAnchor={right ? 'end' : 'start'}>{t('followup.curve.pointSet')}</text>
            </g>
          )
        })()}
        {h > 120 && pts.length > 1 && <polygon points={`${X(pts[0].i)},${h - B} ${line} ${X(pts[pts.length - 1].i)},${h - B}`} fill={col} opacity={0.07} />}
        <polyline points={line} fill="none" stroke={col} strokeWidth={2} />
        {pts.map((p, k) => <circle key={p.i} cx={X(p.i)} cy={Y(p.v)} r={k === pts.length - 1 ? 3.6 : 2.6} fill={col} />)}
        {labels.map((l, i) => <text key={i} x={X(i)} y={h - 3} fill="var(--text-low)" fontSize={10} textAnchor={i === n - 1 ? 'end' : 'middle'}>{l}</text>)}
      </svg>
    )
  }, [size, kpi, ghost, warn, t, fmt])

  return <div ref={ref} className={cn('min-h-0 w-full flex-1', className)}>{svg}</div>
}

/** The underlined sub-tabs under the page tabs (Cette semaine · Points et KPI · …). */
export function SubTabs<T extends string>({ tabs, active, onChange, label }: { tabs: Array<{ id: T; label: string }>; active: T; onChange: (id: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex shrink-0 gap-1 overflow-x-auto border-b border-rule [scrollbar-width:none]">
      {tabs.map((x) => (
        <button key={x.id} type="button" role="tab" aria-selected={active === x.id} onClick={() => onChange(x.id)}
          className={cn('-mb-px min-h-10 shrink-0 border-b-2 px-3 text-sm font-medium transition-colors', active === x.id ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
          {x.label}
        </button>
      ))}
    </div>
  )
}

/** JJ/MM in the page's language. */
export function useDayMonth() {
  const { i18n } = useTranslation()
  return useCallback((iso: string | null | undefined) => {
    if (!iso) return '—'
    const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
  }, [i18n.language])
}

/** « il y a 2 j » / « 2 d ago ». */
export function useAgo() {
  const { t } = useTranslation()
  return useCallback((iso: string, now: Date = new Date()) => {
    const days = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000))
    return days === 0 ? t('followup.today') : t('followup.daysAgo', { n: days })
  }, [t])
}
