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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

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
    // Audit v2 (07/12): a full-height column; each sub-tab fills (or scrolls in) the panel under the tab bar.
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div role="tablist" aria-label={t('analytics.progressTabs.label')} className="flex shrink-0 gap-1 border-b border-rule">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={sub === x.id} onClick={() => setSub(x.id)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors', sub === x.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {x.label}
          </button>
        ))}
        <Link to="/history" className="ml-auto self-center text-[13px] text-ink-low hover:text-ink-hi hover:underline">{t('analytics.progressTabs.history')}</Link>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        {sub === 'compare' && <StatsLandingPage />}
        {sub === 'bilan' && <BilanTab latest={latest} previous={previous} labelOf={labelOf} latestDate={latestDate} />}
        {sub === 'skills' && <SkillsTab progressData={progressData} kpiPoints={kpiPoints} latest={latest} previous={previous} labelOf={labelOf} />}
      </div>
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
  // Audit v2 (07/12): the summary and the moves side by side, both full height (no empty band under them); the moves on
  // one column of rows that share the height (two columns past 14).
  const cols = moved.length > 14 ? 2 : 1
  const rows = Math.max(1, Math.ceil(moved.length / cols))
  const hasPrevious = Object.keys(previous).length > 0
  return (
    <div className="grid min-h-full gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <ProgressSummary latest={latest} previous={previous} labelOf={labelOf} latestDate={latestDate} />
      <section className="flex flex-col rounded-lg border border-rule bg-surface px-3.5 py-3" aria-label={t('analytics.progressTabs.movedTitle')}>
        <h3 className="t-panel mb-1.5 shrink-0">{t('analytics.progressTabs.movedTitle')} {moved.length > 0 && <span className="text-[13px] font-normal text-ink-low">{t('analytics.progressTabs.movedCount', { count: moved.length })}</span>}</h3>
        {moved.length === 0 ? <p className="py-3 text-sm text-ink-low">{t(hasPrevious ? 'analytics.summary.stable' : 'analytics.summary.firstAssessment')}</p> : (
          <ul className={cn('grid flex-1 gap-x-6', cols === 2 && 'sm:grid-flow-col sm:grid-cols-2')} style={{ gridTemplateRows: `repeat(${rows}, minmax(30px, 1fr))` }}>
            {moved.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 border-b border-rule text-[13px]">
                <span className="truncate text-ink" title={labelOf(m.id)}>{labelOf(m.id)}</span>
                <span className={cn('shrink-0 font-semibold tabular-nums', m.d > 0 ? 'text-win' : 'text-fatale')}>{m.d > 0 ? '+' : ''}{nf(m.d, 1)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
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
  const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors', on ? 'border-brand bg-brand/10 text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')

  return (
    <div className="flex min-h-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!live} className={chip(!live)} onClick={() => setLive(false)}>{t('analytics.charts.modeBilan')}</button>
        <button type="button" aria-pressed={live} className={chip(live)} onClick={() => setLive(true)}>{t('analytics.charts.modeSession')}</button>
        {live && (
          // Audit v2 (07/12): the app's select, not the native one.
          <Select value={sessionCount} onValueChange={(v) => setSessionCount(v as SessionCountOption)}>
            <SelectTrigger aria-label={t('analytics.compare.sessions')} className="h-8 w-auto gap-2 rounded-full px-3 text-[12.5px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="current">{t('analytics.charts.sessionCount_current')}</SelectItem>
              <SelectItem value="last">{t('analytics.charts.sessionCount_last')}</SelectItem>
              {(['3', '5', '10'] as const).map((n) => <SelectItem key={n} value={n}>{t('analytics.charts.sessionCount_n', { count: Number(n) })}</SelectItem>)}
              <SelectItem value="all">{t('analytics.charts.sessionCount_all')}</SelectItem>
            </SelectContent>
          </Select>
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

      <section className="flex flex-1 flex-col rounded-lg border border-rule bg-surface px-3.5 py-3" aria-label={t('analytics.progressTabs.skillsTitle', { count: sorted.length })}>
        <h3 className="t-panel mb-1 shrink-0">
          {t('analytics.progressTabs.skillsTitle', { count: sorted.length })}{' '}
          <span className="text-[12.5px] font-normal text-ink-low">{live ? t('analytics.progressTabs.skillsLegendLive') : t('analytics.progressTabs.skillsLegend')}</span>
        </h3>
        {sorted.length === 0 ? <p className="py-3 text-sm text-ink-low">{t('analytics.charts.noStats')}</p> : (
          <ul className="grid flex-1 gap-x-8 lg:grid-flow-col lg:grid-cols-2" style={{ gridTemplateRows: `repeat(${Math.ceil(sorted.length / 2)}, minmax(30px, auto))` }}>
            {sorted.map((r) => {
              const d = r.prev != null ? r.score - r.prev : 0
              return (
                // Contre-audit N8 (10/12): a wider name column from 1280 px, and the name wraps instead of being cut.
                <li key={r.id} className="grid min-h-[30px] grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3rem] items-center gap-3 border-b border-rule text-[13px] xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_3rem]">
                  <span className="py-0.5 leading-tight text-ink [overflow-wrap:anywhere]">{labelOf(r.id)}</span>
                  <span className="relative h-2 rounded-full bg-raised" aria-hidden>
                    <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${Math.max(0, Math.min(100, r.score * 10))}%` }} />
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
