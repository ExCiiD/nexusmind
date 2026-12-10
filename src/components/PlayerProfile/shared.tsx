import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/ui/data-state'
import { cn } from '@/lib/utils'
import type { StatLine } from '@/lib/playerProfileStatsCore'
import type { CompetitiveState } from './usePlayerCompetitive'

export const box = 'panel-surface rounded-xl border border-rule'

/** A figure and its label (the KPI strips of the Tournois and Scrims tabs). */
export function Kpi({ label, value, hint, className }: { label: string; value: string; hint?: string; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-lg border border-rule px-2.5 py-1.5', className)} title={hint ?? label}>
      <p className="truncate text-[10px] font-medium uppercase tracking-wide text-ink-low">{label}</p>
      <p className="truncate font-condensed text-lg font-extrabold leading-tight tabular-nums text-ink-hi">{value}</p>
    </div>
  )
}

export const fmt = (v: number | null, digits = 1, suffix = ''): string => (v === null ? '—' : `${v.toFixed(digits)}${suffix}`)

/** The usual per-game metrics of a stat line, as KPI pairs [label key, value]. */
export function metricPairs(s: StatLine): Array<[string, string]> {
  return [
    ['games', String(s.games)],
    ['winRate', fmt(s.winRate, 0, ' %')],
    ['kda', fmt(s.kda, 2)],
    ['csPerMin', fmt(s.csPerMin, 1)],
    ['damageShare', fmt(s.damageShare, 1, ' %')],
    ['kp', fmt(s.kp, 0, ' %')],
    ['visionPerMin', fmt(s.visionPerMin, 2)],
    ['avgScore', fmt(s.avgScore, 1)],
  ]
}

/** « 1er », « 3e–4e » / « 1st », « 3rd–4th ». */
export function placeLabel(from: number, to: number, lang: string): string {
  const one = (n: number) => {
    if (lang.startsWith('fr')) return n === 1 ? '1er' : `${n}e`
    const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
    return `${n}${s}`
  }
  // Counter-audit N18: an open range (out in the pools, place not given) reads « 9e+ ».
  if (to >= 512 && to > from) return `${one(from)}+`
  return from === to ? one(from) : `${one(from)}–${one(to)}`
}

export function shortDate(v: string | number | null, lang: string): string {
  if (v === null) return '—'
  const d = typeof v === 'number' ? new Date(v) : new Date(`${v.length === 10 ? `${v}T12:00:00` : v}`)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** The not-ready states of a profile (loading, private, unavailable, error); null when ready. */
export function ProfileStateNote({ state, className }: { state: CompetitiveState; className?: string }) {
  const { t } = useTranslation()
  if (state.status === 'ready') return null
  if (state.status === 'loading') return <p className={cn('py-6 text-sm text-ink', className)} role="status">{t('playerProfile.state.loading')}</p>
  return <ProfileEmpty title={t(`playerProfile.state.${state.status}Title`)} description={t(`playerProfile.state.${state.status}`)}
    art={state.status === 'private' ? 'empty-team' : state.status === 'error' ? 'empty-offline' : 'empty-games'} className={className} />
}

/** An empty or closed profile tab, framed and centred in the space the tab has. */
export function ProfileEmpty({ title, description, art, className, testId }: { title: string; description: string; art: 'empty-team' | 'empty-offline' | 'empty-games' | 'empty-tournament'; className?: string; testId?: string }) {
  return (
    <div className={cn(box, 'flex min-h-0 flex-1 items-center justify-center p-6', className)} data-testid={testId}>
      <EmptyState title={title} description={description} art={art} className="max-w-md border-0 bg-transparent" />
    </div>
  )
}
