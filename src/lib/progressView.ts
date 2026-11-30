import type { IndicatorKey, IndicatorStat, Trend } from './playerProgressCore'
import { nf, appLocale } from '@/lib/format'

const nb = (v: number, d: number) => v.toLocaleString(appLocale(), { minimumFractionDigits: d, maximumFractionDigits: d })

/** An indicator's number as the screens write it (winrate in %, gold with a sign and « g »). */
export function formatIndicator(key: IndicatorKey, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  switch (key) {
    case 'winrate': return `${Math.round(v * 100)} %`
    case 'kda': return nb(v, 1)
    case 'goldDiff15': return `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(Math.abs(Math.round(v)))} g`
    case 'deathsBefore15': return nb(v, 1)
    default: return nb(v, 1)
  }
}

/** The word of a trend and the colour it takes: better = win, worse = grave, otherwise plain. `null` for an unknown trend. */
export function trendWord(trend: Trend): { key: 'up' | 'down' | 'stable'; tone: 'win' | 'grave' | 'plain' } | null {
  if (trend.direction === 'unknown') return null
  if (trend.direction === 'stable') return { key: 'stable', tone: 'plain' }
  return { key: trend.direction, tone: trend.better ? 'win' : 'grave' }
}

/** Where a value sits on a bar spanning `lo`..`hi` (0..1, clamped). */
export function placeOn(v: number, lo: number, hi: number): number {
  return hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0.5
}

/** The scale of an indicator's range bar: the usual range padded, widened to hold the value. */
export function barScale(stat: Pick<IndicatorStat, 'base' | 'value'>): { lo: number; hi: number } | null {
  if (!stat.base) return null
  const vals = [stat.base.p25, stat.base.p75, stat.base.median, ...(stat.value != null ? [stat.value] : [])]
  const min = Math.min(...vals), max = Math.max(...vals)
  const pad = Math.max((max - min) * 0.6, Math.abs(max) * 0.05, 0.1)
  return { lo: min - pad, hi: max + pad }
}
