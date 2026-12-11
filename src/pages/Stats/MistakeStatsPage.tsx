/**
 * Mistake Lab (Stats → Erreurs) — rebuilt from the UI/UX audit of
 * 17/11/2026 ("audit_ui_ux_mistake_library.md"):
 *   - full-width 12-column bento instead of a narrow centred column;
 *   - one interactive ranking (count, share, win-rate cost, severity
 *     colour) instead of three charts repeating the same tags;
 *   - 4 families instead of a 26-pill tag cloud;
 *   - a trend that switches to per-game buckets on short histories;
 *   - game-phase matrix (early / mid / late) instead of a 2-column heatmap;
 *   - every mistake leads somewhere: rewatch the exact moment, or start a
 *     measured experiment on it.
 * Pure read-side except the explicit "work on it" button.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useScrollMemory } from '@/hooks/useScrollMemory'
import { useMinWidth } from '@/hooks/useMinWidth'
import { LAB_ROLES, LAB_WINDOWS, parseLabParams, patchLabParams, type LabUrlState } from '@/lib/mistakeLabUrl'
import { useTranslation } from 'react-i18next'
import { CoachVerdictsLab } from '@/components/MicroReview/CoachVerdictsForGame'
import { Play, FlaskConical, Check, Loader2, Search, Crosshair, Tags, ChevronDown, Trash2 } from 'lucide-react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip } from 'recharts'
import { Button } from '@/components/ui/button'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Segmented } from '@/components/analyst/shared'
import { formatIndicator } from '@/lib/progressView'
import { CodexCard } from '@/components/MicroReview/CodexCard'
import { usePrepareSession } from '@/components/MicroReview/usePrepareSession'
import { useTeamCodex } from '@/components/MicroReview/useTeamCodex'
import { codexFor, dominantPhase } from '@/lib/microReview/codex'
import { useUserStore } from '@/store/useUserStore'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { outcomeOf, outcomeShort, outcomeTitle } from '@/lib/gameOutcomeView'
import { championLabel } from '@/lib/statsInsights'
import { EmptyState, SkeletonKpiTiles } from '@/components/ui/data-state'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { mistakeOccurrencesKey } from '@/lib/pageQueries'
import { LabFilterSelect, TierBar, TierLegend, TierPill, barLabel, tierLine } from './MistakeTierParts'
import { mistakePlayFromSec } from '@/lib/microReview/playbackWindow'
import { localizeDetectedNote, type Translate } from '@/lib/detectedMistakeNote'
import {
  rankMistakes,
  phaseBreakdown,
  buildTrend,
  latestMoments,
  hasComparison,
  fmtClock,
  FAMILIES,
  PHASES,
  hasTiers,
  inTierScope,
  sortRanking,
  tagFamily,
  tierCounts,
  type RankSort,
  type TierFilter,
  type MistakeOccurrence,
  type MistakeFamily,
  type RankedMistake,
} from '@/lib/mistakeInsights'
import { nf, fmtDate } from '@/lib/format'

const WINDOWS = LAB_WINDOWS
const ROLES = LAB_ROLES
const panel = 'rounded-lg bg-surface'

const NO_OCCURRENCES: MistakeOccurrence[] = []

export function MistakeStatsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // 03/12 (the page never scrolls): ranking and trend are tabs; under 1280 px the inspector is a third one.
  const wideLab = useMinWidth(1280)
  const [labTab, setLabTab] = useState<'ranking' | 'trend' | 'detail'>('ranking')
  // The whole Lab state lives in the URL (period, role, champion, family, tier, sort, selected mistake, expanded list): « Rewatch » → back
  // restores it exactly. Updates replace the history entry, so the filters never pile up behind the back button.
  const [searchParams, setSearchParams] = useSearchParams()
  const lab = useMemo(() => parseLabParams(searchParams), [searchParams])
  const patch = (p: Partial<LabUrlState>) => setSearchParams((cur) => patchLabParams(cur, p), { replace: true })
  const { days: windowDays, role, champion, family, tier, sort, focus, showAll: momentsExpanded } = lab
  const setWindowDays = (days: LabUrlState['days']) => patch({ days })
  const setRole = (r: string) => patch({ role: r })
  const setChampion = (c: string) => patch({ champion: c })
  const setFamily = (f: MistakeFamily | 'all') => patch({ family: f })
  const setTier = (x: TierFilter) => patch({ tier: x })
  const setSort = (x: RankSort) => patch({ sort: x })
  // Another mistake picked: back to the short list of moments.
  const setFocus = (slug: string | null) => patch({ focus: slug, showAll: false })
  const [experiment, setExperiment] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const mainRole = useUserStore((s) => s.user?.mainRole ?? '')

  // Perf gain 3: one cache entry per filter; coming back shows the last one at once.
  const filter = { days: windowDays, role: role || null, champion: champion.trim() || null }
  const occQuery = useCachedQuery<MistakeOccurrence[]>(mistakeOccurrencesKey(filter), () => window.api.getMistakeOccurrences(filter))
  const occ: MistakeOccurrence[] | null = occQuery.data ?? (occQuery.error ? NO_OCCURRENCES : null)
  useScrollMemory(occ !== null)

  const tiersKnown = useMemo(() => hasTiers(occ ?? []), [occ])
  // Tier scope: « all tiers » leaves the trivial mistakes out, a picked tier keeps only that tier (the filters combine with the family).
  const activeTier: TierFilter = tiersKnown ? tier : 'all'
  const ranking = useMemo(() => rankMistakes(occ ?? [], activeTier).map((r) => ({ ...r, color: 'var(--text-hi)', label: t(`microReview.tag.${r.slug}`, { defaultValue: r.label }) })), [occ, activeTier, t])
  const costKnown = useMemo(() => ranking.some((r) => r.avgGold != null), [ranking])
  const visible = useMemo(() => sortRanking(family === 'all' ? ranking : ranking.filter((r) => r.family === family), costKnown ? sort : sort === 'cost' ? (tiersKnown ? 'severity' : 'frequency') : (tiersKnown ? sort : 'frequency')), [ranking, family, sort, tiersKnown, costKnown])
  /** The longest bar of the ranking: the other rows' bars are drawn against it. */
  const maxCount = useMemo(() => Math.max(1, ...visible.map((r) => r.count)), [visible])
  const scopedOcc = useMemo(() => (occ ?? []).filter((o) => inTierScope(o, activeTier)), [occ, activeTier])
  const chipCounts = useMemo(() => tierCounts((occ ?? []).filter((o) => family === 'all' || tagFamily(o.tag.slug, o.tag.category) === family)), [occ, family])
  const fatalTotal = useMemo(() => (occ ?? []).filter((o) => o.tier === 'fatal').length, [occ])
  // Keep the inspector on a tag that exists in the current filter.
  const focused = visible.find((r) => r.slug === focus) ?? visible[0] ?? null
  useEffect(() => { setExperiment('idle') }, [focused?.slug])

  const trendSlugs = useMemo(() => {
    const top = visible.slice(0, 3).map((r) => r.slug)
    return focused && !top.includes(focused.slug) ? [focused.slug, ...top.slice(0, 2)] : top
  }, [visible, focused])
  const trend = useMemo(() => buildTrend(scopedOcc, trendSlugs), [scopedOcc, trendSlugs])

  const games = new Set((occ ?? []).map((o) => o.game.id)).size
  const allPhases = phaseBreakdown(occ ?? [])
  const worstPhase = PHASES.reduce((a, b) => (allPhases[b] > allPhases[a] ? b : a), 'early')

  const { toast } = useToast()
  // Same call as the Record's mistake list (deleteMistake): the mistake is gone from the game, the Lab reloads its figures.
  const deleteOccurrence = async (o: MistakeOccurrence) => {
    try {
      await window.api.deleteMistake(o.id)
      await occQuery.reload()
      toast({ title: t('mistakeLab.inspector.deleted') })
    } catch (err) {
      toast({ title: t('record.toast.mistakeDeleteFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    }
  }

  const startExperiment = async () => {
    if (!focused) return
    setExperiment('busy')
    try {
      await window.api.coachStartTagExperiment(focused.slug)
      setExperiment('done')
    } catch {
      setExperiment('error')
    }
  }

  // Audit v2 (10/12): from 1280 px the evolution sits under the ranking and stretches to the column's foot (the left
  // column stood empty for 240-420 px), so the ranking needs no tab; under 1280 px ranking · evolution · detail stay tabs.
  const labTabs: Array<{ id: 'ranking' | 'trend' | 'detail'; label: string }> = wideLab ? [] : [
    { id: 'ranking', label: t('mistakeLab.ranking.title') },
    { id: 'trend', label: t('mistakeLab.trend.title') },
    { id: 'detail', label: t('mistakeLab.inspector.title') },
  ]
  const shownLabTab = wideLab ? 'ranking' : labTab
  const trendBody = trend.points.length < 2 ? (
    <p className="py-8 text-center text-xs text-hextech-text-dim">{t('mistakeLab.trend.notEnough')}</p>
  ) : (
    <>
      <div className={cn('min-h-0', wideLab ? 'flex-1' : 'h-[220px]')}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend.points.map((p) => ({ label: p.label, ...p.counts }))} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--hextech-border-dim)" />
            <XAxis dataKey="label" tick={{ fill: 'var(--hextech-text)', fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fill: 'var(--hextech-text)', fontSize: 11 }} />
            <RTooltip contentStyle={{ background: 'var(--hextech-dark)', border: '1px solid var(--hextech-border-dim)', borderRadius: 8, fontSize: 12 }} />
            {trendSlugs.map((slug, i) => {
              const r = ranking.find((x) => x.slug === slug)
              return <Line key={slug} type="linear" dataKey={slug} name={r?.label ?? slug} stroke={TREND_SERIES[i] ?? TREND_SERIES[0]} strokeWidth={i === 0 ? 2.5 : 1.5} dot={{ r: 2.5 }} />
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex shrink-0 flex-wrap gap-3 text-[11px] text-hextech-text">
        {trendSlugs.map((slug, i) => {
          const r = ranking.find((x) => x.slug === slug)
          return <span key={slug} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ backgroundColor: TREND_SERIES[i] ?? TREND_SERIES[0] }} />{r?.label}</span>
        })}
      </div>
    </>
  )
  const inspectorNode = () => (
    <>
          {focused ? (
            <Inspector
              row={focused}
              occ={scopedOcc.filter((o) => o.tag.slug === focused.slug)}
              moments={latestMoments(scopedOcc, focused.slug, Infinity)}
              showAll={momentsExpanded}
              onShowAll={(v) => patch({ showAll: v })}
              tiers={tiersKnown}
              tierPicked={activeTier}
              onDelete={deleteOccurrence}
              role={role || mainRole}
              experiment={experiment}
              onExperiment={startExperiment}
              onReplay={(o) => navigate(`/record/${o.recordingId}?at=${mistakePlayFromSec({ gameTimeSec: o.gameTimeSec, tagSlug: o.tag.slug, autoDetected: o.autoDetected })}`)}
            />
          ) : (
            <p className="py-8 text-center text-xs text-hextech-text-dim">{t('mistakeLab.inspector.pick')}</p>
          )}
    </>
  )

  // § 18.5 L3: the coach's verdicts on the mistakes shown (the focused one alone when one is picked).
  const coachVerdicts = occ ? <CoachVerdictsLab days={windowDays} tags={new Map(occ.filter((o) => !focus || o.tag.slug === focus).map((o) => [o.tag.slug, t(`microReview.tag.${o.tag.slug}`, { defaultValue: o.tag.label })]))} /> : null

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3 py-1">
      {/* Layout audit 02/12: the title on one line, one filter bar, then the verdict and the coach's verdicts side by side. */}
      <div className="flex min-h-10 items-baseline gap-3">
        <h1 className="t-page shrink-0">{t('mistakeLab.title')}</h1>
        <p className="truncate text-sm text-ink-low">{t('mistakeLab.subtitle')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label={t('mistakeLab.period')} value={String(windowDays)} onChange={(v) => setWindowDays(Number(v) as (typeof WINDOWS)[number])}
          options={WINDOWS.map((d) => ({ id: String(d), label: t('mistakeLab.days', { count: d }) }))} />
        <LabFilterSelect id="ml-role" label={t('mistakeLab.role')} value={role} onChange={setRole}
          options={ROLES.map((r) => ({ value: r, label: t(`mistakeLab.roles.${r || 'any'}`) }))} />
        <LabFilterSelect id="ml-family" label={t('mistakeLab.families')} value={family} onChange={(v) => setFamily(v as typeof family)}
          options={(['all', ...FAMILIES] as const).map((f) => ({ value: f, label: t(`mistakeLab.family.${f}`) }))} />
        {tiersKnown && (
          <>
            <LabFilterSelect id="ml-tier" label={t('mistakeLab.tier.filter')} value={activeTier} onChange={(v) => setTier(v as TierFilter)}
              options={[{ value: 'all', label: t('mistakeLab.tier.all') }, ...(['fatal', 'critical', 'medium', 'trivial'] as const).filter((x) => x !== 'trivial' || chipCounts.trivial > 0 || activeTier === 'trivial').map((x) => ({ value: x, label: `${t(`mistakeLab.tier.chip.${x}`)} (${chipCounts[x]})` }))]} />
            <LabFilterSelect id="ml-sort" label={t('mistakeLab.sort.label')} value={sort} onChange={(v) => setSort(v as typeof sort)}
              options={(['cost', 'severity', 'frequency'] as const).filter((k) => k !== 'cost' || costKnown).map((k) => ({ value: k, label: `${t('mistakeLab.sort.label')} : ${t(`mistakeLab.sort.${k}`)}` }))} />
          </>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-low" />
          <input value={champion} onChange={(e) => setChampion(e.target.value)} placeholder={t('mistakeLab.championPlaceholder')} aria-label={t('mistakeLab.champion')}
            className="h-8 w-48 rounded-sm border border-rule-strong bg-transparent pl-7 pr-2 text-[13px] text-ink-hi placeholder:text-ink-low" />
        </div>
      </div>


      {occ === null ? (
        <SkeletonKpiTiles />
      ) : occ.length === 0 ? (
        <EmptyState icon={Tags} title={t('mistakeLab.empty')} description={t('mistakeLab.emptyHint')} />
      ) : (
        <>
          <div className="grid items-center gap-3 xl:grid-cols-12">
          {/* The verdict in one line */}
          {ranking[0] && (
            <section aria-label={t('mistakeLab.verdict.kicker')} className="xl:col-span-7">
              <p className="t-meta">{t('mistakeLab.verdict.kicker')}</p>
              <p className="t-section mt-0.5" style={{ fontSize: 24, lineHeight: '30px' }}>{t('mistakeLab.verdict.line', { label: ranking[0].label, count: ranking[0].count, perGame: nf((ranking[0].count / Math.max(games, 1)), 1) })}</p>
              <p className="mt-1 text-sm text-ink-low">{t('mistakeLab.verdict.meta', { games, days: windowDays, total: occ.length })}{tiersKnown ? ` · ${t('mistakeLab.kpi.fatal')} ${fatalTotal}` : ''} · {t('mistakeLab.kpi.phase')} {t(`mistakeLab.phase.${worstPhase}`)}</p>
            </section>
          )}
          {wideLab && <div className="min-w-0 empty:hidden xl:col-span-5">{coachVerdicts}</div>}
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
            {/* Left: ranking · trend (· the inspector under 1280 px) as tabs; the panel scrolls inside (03/12). */}
            <div className="flex min-h-0 flex-col gap-3 xl:col-span-7">
              {labTabs.length > 0 && <div role="tablist" aria-label={t('mistakeLab.tabs.label')} className="flex shrink-0 gap-1 border-b border-rule">
                {labTabs.map((x) => (
                  <button key={x.id} type="button" role="tab" id={`lab-tab-${x.id}`} aria-selected={shownLabTab === x.id} aria-controls="lab-tabpanel" onClick={() => setLabTab(x.id)}
                    className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                      shownLabTab === x.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                    {x.label}
                  </button>
                ))}
              </div>}
              <div id="lab-tabpanel" role={wideLab ? undefined : 'tabpanel'} aria-labelledby={wideLab ? undefined : `lab-tab-${shownLabTab}`} className={cn('relative min-h-0 overflow-y-auto rounded-lg', wideLab ? 'shrink' : 'flex-1')}>
              <section className={cn(panel, 'p-4')} hidden={shownLabTab !== 'ranking'}>
                {/* The heading only when no tab names the panel (from 1280 px). */}
                {wideLab && <h2 className="t-section mb-3">{t('mistakeLab.ranking.title')}</h2>}
                {visible.length === 0 ? (
                  activeTier !== 'all' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hextech-border-dim bg-hextech-black/30 px-3 py-3 text-xs text-hextech-text-dim">
                      <span>{t(`mistakeLab.tier.emptyTier.${activeTier}`, { days: windowDays })}</span>
                      <Button size="sm" variant="outline" onClick={() => setTier('all')}>{t('mistakeLab.tier.seeAll')}</Button>
                    </div>
                  ) : <p className="py-6 text-center text-xs text-hextech-text-dim">{t('mistakeLab.ranking.none')}</p>
                ) : (
                  <TooltipProvider delayDuration={150}>
                  <DataTable>
                    <caption className="sr-only">{t('mistakeLab.ranking.title')}</caption>
                    <thead><tr>
                      <Th>{t('mistakeLab.verdict.colError')}</Th>
                      <Th>{t('mistakeLab.verdict.colN')}</Th>
                      <Th align="right">{t('mistakeLab.verdict.colPerGame')}</Th>
                      {costKnown && <Th align="right"><ColHelp label={t('mistakeLab.verdict.colGold')} text={t('mistakeLab.verdict.goldHelp')} /></Th>}
                      <Th align="right"><ColHelp label={t('mistakeLab.verdict.colCost')} text={t('mistakeLab.verdict.costHelp')} /></Th>
                    </tr></thead>
                    <tbody>
                      {visible.map((r) => <RankRow key={r.tagId} row={r} games={games} max={maxCount} tiers={tiersKnown} costKnown={costKnown} active={focused?.slug === r.slug} onClick={() => { setFocus(r.slug); if (!wideLab) setLabTab('detail') }} />)}
                    </tbody>
                  </DataTable>
                  </TooltipProvider>
                )}
                {tiersKnown && <div className="mt-3"><TierLegend color="var(--text-hi)" showTrivial={chipCounts.trivial > 0 || activeTier === 'trivial'} /></div>}
                {tiersKnown && activeTier !== 'all' && (
                  <p className="mt-2 text-[11px] text-hextech-text-dim">{t('mistakeLab.tier.footPicked', { tier: ((x) => x.charAt(0).toUpperCase() + x.slice(1))(t(`mistakeLab.tier.plural.${activeTier}`, { count: 2 })), n: scopedOcc.length, total: occ.length, lower: t(`mistakeLab.tier.plural.${activeTier}`, { count: 2 }) })}</p>
                )}
                {tiersKnown && activeTier === 'all' && chipCounts.trivial > 0 && (
                  <p className="mt-2 text-[11px] text-hextech-text-dim">{t('mistakeLab.tier.trivialHidden', { count: chipCounts.trivial })}</p>
                )}
                <p className="mt-2 text-[11px] text-hextech-text-dim">{t('mistakeLab.ranking.legend')}</p>
              </section>

              {!wideLab && (
                <section className={cn(panel, 'p-4')} hidden={shownLabTab !== 'trend'}>
                  <p className="mb-2 text-right text-[11px] text-hextech-text-dim">{t(`mistakeLab.trend.mode.${trend.mode}`)}</p>
                  {trendBody}
                </section>
              )}
              {shownLabTab === 'detail' && (
                <section className={cn(panel, 'space-y-4 p-4')} aria-label={t('mistakeLab.inspector.title')}>
                  {/* Under 1280 px the coach's verdicts open with the detail: the ranking keeps the height. */}
                  <div className="min-w-0 empty:hidden">{coachVerdicts}</div>
                  {inspectorNode()}
                </section>
              )}
              </div>
              {wideLab && (
                <section className={cn(panel, 'flex min-h-[14rem] flex-1 flex-col p-4')} aria-labelledby="lab-trend-title">
                  <div className="mb-2 flex shrink-0 flex-wrap items-baseline justify-between gap-2">
                    <h2 id="lab-trend-title" className="t-section">{t('mistakeLab.trend.title')}</h2>
                    <span className="text-[11px] text-hextech-text-dim">{t(`mistakeLab.trend.mode.${trend.mode}`)}</span>
                  </div>
                  {trendBody}
                </section>
              )}
            </div>

            {/* Right: inspector for the selected mistake (from 1280 px; a tab under) */}
            {wideLab && (
              <aside className={cn(panel, 'relative min-h-0 space-y-4 overflow-y-auto p-4 xl:col-span-5')} aria-label={t('mistakeLab.inspector.title')}>
                {inspectorNode()}
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** The evolution's lines (audit v2: three close greys before): the theme's data series, one hue each. */
const TREND_SERIES = ['var(--series-gold)', 'var(--series-teal)', 'var(--series-violet)']


/**
 * One row of the ranking. « n » is the frequency bar of before the v2 (01/12): its length against the most frequent
 * mistake, its colour the family, its shades the tiers (the legend under the table), the count beside it and the tiers
 * on hover. « Effet sur tes victoires » is the win-rate gap in points, with the two rates and their games on hover.
 */
export function RankRow({ row, games, max, tiers, costKnown, active, onClick }: { row: RankedMistake; games: number; max: number; tiers: boolean; costKnown: boolean; active: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  const cost = hasComparison(row) ? row.winrateWith! - row.winrateWithout! : null
  return (
    <Tr selected={active} className="cursor-pointer" onClick={onClick}>
      <Td strong>
        <button type="button" onClick={onClick} aria-pressed={active} className="flex w-full items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          <span className="truncate" title={row.label}>{row.label}</span>
        </button>
      </Td>
      <Td>
        <span className="flex items-center gap-2">
          <span className="flex w-28 shrink-0 items-center">
            {tiers
              ? <TierBar counts={row.tiers} color={row.color} width={row.count / max} tooltip label={barLabel(row.count, row.tiers, t)} />
              : <span role="img" aria-label={t('mistakeLab.tier.barCount', { count: row.count })} className="h-3 rounded-sm" style={{ width: `${Math.max(4, (row.count / max) * 100)}%`, backgroundColor: row.color }} />}
          </span>
          <span aria-hidden className="w-6 shrink-0 text-right font-semibold tabular-nums text-ink-hi">{row.count}</span>
        </span>
      </Td>
      <Td numeric>{nf((row.count / Math.max(games, 1)), 1)}</Td>
      {costKnown && <Td numeric strong title={row.avgGold == null ? undefined : t('mistakeLab.verdict.goldTip', { count: row.goldKnown, total: row.count })}>{formatIndicator('goldDiff15', row.avgGold == null ? null : -row.avgGold)}</Td>}
      <Td numeric className={cost == null ? 'text-ink-low' : cost < 0 ? 'text-fatale' : 'text-win'}>
        <Tooltip>
          <TooltipTrigger asChild>
            {/* A button, so the explanation reaches the keyboard too (the row's own control is the name). */}
            <button type="button" className="rounded-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {cost == null ? '—' : `${cost > 0 ? '+' : cost < 0 ? '−' : ''}${Math.abs(cost)}\u00a0%`}
            </button>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-xs text-xs leading-relaxed">
            {cost == null
              ? t('mistakeLab.verdict.costNone')
              : t('mistakeLab.verdict.costTip', { with: row.winrateWith, without: row.winrateWithout, withGames: row.gamesWith, withoutGames: row.gamesWithout })}
          </TooltipContent>
        </Tooltip>
      </Td>
    </Tr>
  )
}

/** A column name with a « ? » bubble: how the column is computed, on hover and on keyboard focus. */
export function ColHelp({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex items-center justify-end gap-1">
      {label}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-col-help
            aria-label={t('mistakeLab.verdict.helpLabel', { col: label })}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-rule-strong text-[11px] font-bold leading-none text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
          >
            ?
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="max-w-xs text-left text-xs font-normal normal-case leading-relaxed tracking-normal">{text}</TooltipContent>
      </Tooltip>
    </span>
  )
}

const MOMENTS_COLLAPSED = 3

function Inspector({ row, occ, moments, showAll, onShowAll, tiers, tierPicked, role, experiment, onExperiment, onReplay, onDelete }: {
  row: RankedMistake
  tiers: boolean
  tierPicked: TierFilter
  occ: MistakeOccurrence[]
  moments: MistakeOccurrence[]
  showAll: boolean
  onShowAll: (v: boolean) => void
  role: string
  experiment: 'idle' | 'busy' | 'done' | 'error'
  onExperiment: () => void
  onReplay: (o: MistakeOccurrence) => void
  onDelete: (o: MistakeOccurrence) => Promise<void>
}) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  // Another mistake picked: back to the short list.
  useEffect(() => { setConfirming(null) }, [row.slug])
  const shownMoments = showAll ? moments : moments.slice(0, MOMENTS_COLLAPSED)
  const phases = phaseBreakdown(occ)
  const total = Math.max(occ.length, 1)
  const prepare = usePrepareSession()
  const teamRules = useTeamCodex()
  const phase = dominantPhase(occ.map((o) => o.gameTimeSec))
  const prescription = codexFor(row.slug, role, phase, teamRules)
  const garbage = occ.filter((o) => o.garbageTime).length
  return (
    <>
      <div>
        <span className="text-xs font-medium text-ink-low">{t(`mistakeLab.family.${row.family}`)}</span>
        <h2 className="mt-0.5 text-lg font-bold text-hextech-text-bright">{row.label}</h2>
        <p className="mt-1 text-xs text-hextech-text">
          {tierPicked !== 'all'
            ? t('mistakeLab.tier.inspectorPicked', { tier: t(`mistakeLab.tier.plural.${tierPicked}`, { count: row.count }), count: row.count, games: row.games, gw: t('mistakeLab.tier.gamesWord', { count: row.games }), name: t(`mistakeLab.tier.chip.${tierPicked}`) })
            : t('mistakeLab.inspector.summary', { count: row.count, games: row.games, share: row.share })}
        </p>
        {tiers && (
          <div className="mt-2">
            <TierBar counts={row.tiers} color={row.color} height={12} label={barLabel(row.count, row.tiers, t)} />
            <p className="mt-1.5 font-mono text-[11px] text-hextech-text-dim">{tierLine(row.tiers, t as (k: string, o?: Record<string, unknown>) => string)}</p>
          </div>
        )}
        {row.winrateWith != null && (
          <p className="mt-2 rounded-lg border border-hextech-border-dim bg-hextech-black/30 px-3 py-2 text-xs text-hextech-text-bright">
            {hasComparison(row)
              ? t('mistakeLab.inspector.cost', { with: row.winrateWith, withGames: row.gamesWith, without: row.winrateWithout, withoutGames: row.gamesWithout })
              : t('mistakeLab.inspector.costFew', { with: row.winrateWith, withGames: row.gamesWith, withoutGames: row.gamesWithout })}
          </p>
        )}
      </div>

      {/* Audit 10/12 (I-10.15): the action sits under the summary, in the flow. Pinned to the panel's bottom
          (F7) it covered the phases, the prescription and the end of the Codex at 1024 / 1440. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hextech-gold/30 bg-gradient-to-r from-hextech-gold/10 to-transparent p-3" data-testid="mistake-action">
        <p className="flex min-w-[12rem] flex-1 items-start gap-2 text-xs text-hextech-text-bright"><Crosshair className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hextech-gold" />{t('mistakeLab.inspector.actionHint')}</p>
        <Button size="sm" className="shrink-0 gap-1.5" onClick={onExperiment} disabled={experiment === 'busy' || experiment === 'done'}>
          {experiment === 'busy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : experiment === 'done' ? <Check className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
          {t(`mistakeLab.inspector.action.${experiment}`)}
        </Button>
      </div>

      <div>
        <h3 className="mb-2 text-base font-semibold text-ink-hi">{t('mistakeLab.inspector.when')}</h3>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {PHASES.map((p) => (
            <div key={p}>
              <dt className="text-[13px] text-ink-low">{t(`mistakeLab.phase.${p}`)} <span className="text-xs">{t(`mistakeLab.phaseRange.${p}`)}</span></dt>
              <dd className="t-key tabular-nums text-ink-hi">{phases[p]} <span className="text-sm font-normal text-ink-low">({Math.round((phases[p] / total) * 100)} %)</span></dd>
            </div>
          ))}
        </dl>
        {garbage > 0 && <p className="mt-2 text-[11px] text-hextech-text-dim">{t('mistakeLab.inspector.garbage', { count: garbage })}</p>}
        {prescription ? (
          <div className="mt-3">
            {phase && <p className="mb-1.5 text-[11px] text-hextech-text">{t('codex.whenTitle', { phase: t(`mistakeLab.phase.${phase}`) })}</p>}
            <CodexCard entry={prescription} collapsible onPrepare={() => prepare(prescription)} />
          </div>
        ) : (
          <p className="mt-3 text-[11px] text-hextech-text-dim">{t('codex.none')}</p>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-base font-semibold text-ink-hi">{t('mistakeLab.inspector.moments')}</h3>
        <ul className="divide-y divide-hextech-border-dim/50 rounded-lg border border-hextech-border-dim">
          {shownMoments.map((o) => (
            <li key={o.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-11 shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-ink-hi">{fmtClock(o.gameTimeSec)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-hextech-text-bright">
                  {championLabel(o.game.champion)}{o.game.opponentChampion ? ` vs ${championLabel(o.game.opponentChampion)}` : ''}
                  {(() => { const r = outcomeOf(o.game); return <span className={cn('ml-1.5 text-[10px] font-semibold', r === 'win' ? 'text-hextech-green' : r === 'loss' ? 'text-hextech-red' : 'text-ink-low')} title={outcomeTitle(t, r)}>{r === 'win' ? t('mistakeLab.win') : r === 'loss' ? t('mistakeLab.loss') : outcomeShort(t, r)}</span> })()}
                </span>
                <span className="block truncate text-[10px] text-hextech-text-dim">{fmtDate(o.game.gameEndAt)}{o.note ? ` · ${localizeDetectedNote(o.note, t as Translate)}` : ''}</span>
                {tiers && <span className="mt-1 block"><TierPill o={o} color={row.color} /></span>}
              </span>
              {o.recordingId ? (
                <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1 text-[11px]" onClick={() => onReplay(o)}>
                  <Play className="h-3 w-3" />{t('mistakeLab.inspector.replay')}
                </Button>
              ) : (
                <span className="shrink-0 text-[10px] text-hextech-text-dim">{t('mistakeLab.inspector.noVod')}</span>
              )}
              {confirming === o.id ? (
                <span className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="destructive" className="h-8 text-[11px]" disabled={deleting === o.id}
                    onClick={async () => { setDeleting(o.id); try { await onDelete(o) } finally { setDeleting(null); setConfirming(null) } }}>
                    {deleting === o.id ? <Loader2 className="h-3 w-3 animate-spin" /> : t('mistakeLab.inspector.deleteConfirm')}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => setConfirming(null)}>{t('common.cancel')}</Button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirming(o.id)} title={t('mistakeLab.inspector.delete')} aria-label={t('mistakeLab.inspector.delete')}
                  className="shrink-0 rounded p-1.5 text-hextech-text-dim hover:bg-hextech-red/10 hover:text-hextech-red focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        {moments.length > MOMENTS_COLLAPSED && (
          <Button type="button" size="sm" variant="outline" className="mt-2 w-full gap-1.5" aria-expanded={showAll} onClick={() => onShowAll(!showAll)}>
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showAll && 'rotate-180')} aria-hidden />
            {showAll ? t('mistakeLab.inspector.showLess') : t('mistakeLab.inspector.showAll', { count: moments.length })}
          </Button>
        )}
      </div>
    </>
  )
}

export default MistakeStatsPage
