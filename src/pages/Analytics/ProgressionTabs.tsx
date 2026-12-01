import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { StatsLandingPage } from '@/pages/DetailedStats/StatsLandingPage'
import { FundamentalFilter } from './FundamentalFilter'
import { ProgressSummary } from './ProgressSummary'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

type Point = { date: string; fundamentalId: string; score: number }
type SubTab = 'compare' | 'bilan' | 'skills'
type SessionCountOption = 'current' | 'last' | '3' | '5' | '10' | 'all'
const LS_TREND_FILTER_KEY = 'analytics_trend_filter_fundamentals'

function readIds(key: string): string[] | null {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return Array.isArray(v) ? v : null } catch { return null }
}
function scoresAt(data: Point[], which: 'latest' | 'previous'): Record<string, number> {
  const dates = [...new Set(data.map((d) => d.date))].sort()
  const date = which === 'latest' ? dates[dates.length - 1] : dates.length >= 2 ? dates[dates.length - 2] : null
  const out: Record<string, number> = {}
  if (!date) return out
  for (const p of data) if (p.date === date) out[p.fundamentalId] = p.score
  return out
}

/**
 * Statistiques › Progression, layout audit 02/12 (mock-ups 43-progression-1..3): three tabs that each fit one screen.
 * Comparer deux bilans (the snapshot table on 2 columns, the measures without data on one line) · Où j'en suis (the
 * summary, then the skills that moved since the previous assessment) · Compétences (one line per skill: the latest
 * assessment as a bar, the previous one as a tick, the value coloured by its move; or the sessions' average against
 * the latest assessment). Removed as blocks (02/12: a curve must prove something): « Progression des compétences » (34
 * unreadable lines), the 34-pair bar chart, and the game list, which is Historique's (linked).
 */
export function ProgressionTabs({ progressData, kpiPoints, latestDate }: { progressData: Point[]; kpiPoints: Point[]; latestDate: string | null }) {
  const { t } = useTranslation()
  const FUNDAMENTALS = useLocalizedFundamentals()
  const [params, setParams] = useSearchParams()
  const sub: SubTab = (['compare', 'bilan', 'skills'] as const).find((x) => x === params.get('sub')) ?? 'compare'
  const setSub = (x: SubTab) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', 'progress'); n.set('sub', x); return n }, { replace: true })

  const labelOf = useMemo(() => {
    const map = new Map(FUNDAMENTALS.flatMap((c) => c.fundamentals.map((f) => [f.id, f.label] as const)))
    return (id: string) => map.get(id) ?? id
  }, [FUNDAMENTALS])
  const latest = useMemo(() => scoresAt(progressData, 'latest'), [progressData])
  const previous = useMemo(() => scoresAt(progressData, 'previous'), [progressData])

  const tabs: Array<{ id: SubTab; label: string }> = [
    { id: 'compare', label: t('analytics.progressTabs.compare') },
    { id: 'bilan', label: t('analytics.progressTabs.bilan') },
    { id: 'skills', label: t('analytics.progressTabs.skills') },
  ]
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label={t('analytics.progressTabs.label')} className="flex gap-1 border-b border-rule">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={sub === x.id} onClick={() => setSub(x.id)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors', sub === x.id ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {x.label}
          </button>
        ))}
        <Link to="/history" className="ml-auto self-center text-[13px] text-ink-low hover:text-ink-hi hover:underline">{t('analytics.progressTabs.history')}</Link>
      </div>
      {sub === 'compare' && <StatsLandingPage />}
      {sub === 'bilan' && <BilanTab latest={latest} previous={previous} labelOf={labelOf} latestDate={latestDate} />}
      {sub === 'skills' && <SkillsTab progressData={progressData} kpiPoints={kpiPoints} latest={latest} previous={previous} labelOf={labelOf} />}
    </div>
  )
}

function BilanTab({ latest, previous, labelOf, latestDate }: { latest: Record<string, number>; previous: Record<string, number>; labelOf: (id: string) => string; latestDate: string | null }) {
  const { t } = useTranslation()
  const moved = Object.keys(latest)
    .filter((id) => previous[id] != null)
    .map((id) => ({ id, d: latest[id] - previous[id] }))
    .filter((m) => Math.abs(m.d) >= 0.05)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
  return (
    <div className="space-y-3">
      <ProgressSummary latest={latest} previous={previous} labelOf={labelOf} latestDate={latestDate} />
      {moved.length > 0 && (
        <section className="rounded-lg border border-rule bg-surface px-3.5 py-3" aria-label={t('analytics.progressTabs.movedTitle')}>
          <h3 className="t-panel mb-1.5">{t('analytics.progressTabs.movedTitle')} <span className="text-[13px] font-normal text-ink-low">{t('analytics.progressTabs.movedCount', { count: moved.length })}</span></h3>
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
            {moved.map((m) => (
              <li key={m.id} className="flex h-[30px] items-center justify-between gap-2 border-b border-rule text-[13px]">
                <span className="truncate text-ink">{labelOf(m.id)}</span>
                <span className={cn('shrink-0 font-semibold tabular-nums', m.d > 0 ? 'text-win' : 'text-fatale')}>{m.d > 0 ? '+' : ''}{nf(m.d, 1)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function SkillsTab({ progressData, kpiPoints, latest, previous, labelOf }: {
  progressData: Point[]; kpiPoints: Point[]; latest: Record<string, number>; previous: Record<string, number>; labelOf: (id: string) => string
}) {
  const { t } = useTranslation()
  const FUNDAMENTALS = useLocalizedFundamentals()
  const [live, setLive] = useState(false)
  const [sessionCount, setSessionCount] = useState<SessionCountOption>('all')
  const [selected, setSelectedRaw] = useState<string[] | null>(() => readIds(LS_TREND_FILTER_KEY))
  const setSelected = (ids: string[] | null) => { setSelectedRaw(ids); try { if (ids === null) localStorage.removeItem(LS_TREND_FILTER_KEY); else localStorage.setItem(LS_TREND_FILTER_KEY, JSON.stringify(ids)) } catch { /* the filter is a convenience */ } }
  const allIds = useMemo(() => FUNDAMENTALS.flatMap((c) => c.fundamentals.map((f) => f.id)), [FUNDAMENTALS])
  const shownIds = selected ?? allIds

  // Sessions mode: the KPI average of the chosen sessions against the latest assessment (as the former chart 2).
  const rows = useMemo(() => {
    if (live) {
      const dates = [...new Set(kpiPoints.map((p) => p.date))].sort()
      const keep = sessionCount === 'all' ? null
        : sessionCount === 'current' ? new Set(dates.slice(-1))
          : sessionCount === 'last' ? new Set(dates.length >= 2 ? [dates[dates.length - 2]] : dates.slice(-1))
            : new Set(dates.slice(-Number(sessionCount)))
      const sum: Record<string, { s: number; n: number }> = {}
      for (const p of kpiPoints) if (!keep || keep.has(p.date)) { const c = (sum[p.fundamentalId] ??= { s: 0, n: 0 }); c.s += p.score; c.n += 1 }
      return shownIds.filter((id) => sum[id]).map((id) => ({ id, score: sum[id].s / sum[id].n, prev: latest[id] ?? null }))
    }
    return shownIds.filter((id) => latest[id] != null).map((id) => ({ id, score: latest[id], prev: previous[id] ?? null }))
  }, [live, kpiPoints, sessionCount, shownIds, latest, previous])
  const sorted = [...rows].sort((a, b) => Math.abs((b.prev != null ? b.score - b.prev : 0)) - Math.abs((a.prev != null ? a.score - a.prev : 0)))
  const withData = useMemo(() => new Set((live ? kpiPoints : progressData).map((d) => d.fundamentalId)), [live, kpiPoints, progressData])
  const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors', on ? 'border-[var(--series-gold)] bg-[color-mix(in_srgb,var(--series-gold)_12%,transparent)] text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!live} className={chip(!live)} onClick={() => setLive(false)}>{t('analytics.charts.modeBilan')}</button>
        <button type="button" aria-pressed={live} className={chip(live)} onClick={() => setLive(true)}>{t('analytics.charts.modeSession')}</button>
        {live && (
          <select value={sessionCount} onChange={(e) => setSessionCount(e.target.value as SessionCountOption)} aria-label={t('analytics.compare.sessions')}
            className="h-8 rounded-full border border-rule bg-transparent px-3 text-[12.5px] text-ink-hi">
            <option value="current">{t('analytics.charts.sessionCount_current')}</option>
            <option value="last">{t('analytics.charts.sessionCount_last')}</option>
            {(['3', '5', '10'] as const).map((n) => <option key={n} value={n}>{t('analytics.charts.sessionCount_n', { count: Number(n) })}</option>)}
            <option value="all">{t('analytics.charts.sessionCount_all')}</option>
          </select>
        )}
        <details className="relative">
          <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full border border-rule px-3 text-[12.5px] text-ink hover:text-ink-hi">
            {t('analytics.progressTabs.fundamentals')}{selected && <span className="text-ink-low">· {selected.length}</span>}<ChevronDown className="h-3.5 w-3.5" aria-hidden />
          </summary>
          <div className="absolute left-0 z-30 mt-1 w-[min(640px,80vw)] rounded-lg border border-rule-strong bg-surface p-3 shadow-menu">
            <FundamentalFilter categories={FUNDAMENTALS} selected={selected} onChange={setSelected} withData={withData} />
          </div>
        </details>
      </div>

      <section className="rounded-lg border border-rule bg-surface px-3.5 py-3" aria-label={t('analytics.progressTabs.skillsTitle', { count: sorted.length })}>
        <h3 className="t-panel mb-1">
          {t('analytics.progressTabs.skillsTitle', { count: sorted.length })}{' '}
          <span className="text-[12.5px] font-normal text-ink-low">{live ? t('analytics.progressTabs.skillsLegendLive') : t('analytics.progressTabs.skillsLegend')}</span>
        </h3>
        {sorted.length === 0 ? <p className="py-3 text-sm text-ink-low">{t('analytics.charts.noStats')}</p> : (
          <ul className="grid gap-x-8 lg:grid-flow-col lg:grid-cols-2" style={{ gridTemplateRows: `repeat(${Math.ceil(sorted.length / 2)}, auto)` }}>
            {sorted.map((r) => {
              const d = r.prev != null ? r.score - r.prev : 0
              return (
                <li key={r.id} className="grid h-[30px] grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3rem] items-center gap-3 border-b border-rule text-[13px]">
                  <span className="truncate text-ink">{labelOf(r.id)}</span>
                  <span className="relative h-2 rounded-full bg-raised" aria-hidden>
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--series-gold)]" style={{ width: `${Math.max(0, Math.min(100, r.score * 10))}%` }} />
                    {r.prev != null && <span className="absolute -inset-y-1 w-0.5 bg-ink-low" style={{ left: `calc(${Math.max(0, Math.min(100, r.prev * 10))}% - 1px)` }} />}
                  </span>
                  <span className={cn('text-right font-semibold tabular-nums', d > 0.05 ? 'text-win' : d < -0.05 ? 'text-fatale' : 'text-ink-hi')}
                    title={r.prev != null ? t('analytics.progressTabs.skillTip', { prev: nf(r.prev, 1), cur: nf(r.score, 1) }) : undefined}>
                    {nf(r.score, 1)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
