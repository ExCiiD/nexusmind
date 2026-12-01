/**
 * Stats collectives, Lot 13 (DIRECTION « Lot 13 », maquette v2/38): one page for every source. A filter bar (source,
 * period when the backend supports it, players shown, min. together, refresh), 5 team KPIs, the sortable players table
 * (team best / worst highlight, 8-week curve, trials and guests under a rule, the team row), « Qui porte l'équipe » and the
 * detail of the row picked. On a phone: the KPIs, one card per player, the full table one tap away.
 *
 * Data: computeCollectiveStats (docs/contracts/lot13-stats-collectives.md: source, period, the window before, 8 weeks,
 * team KPIs, progress) when the build has it; else the endpoints the tabs used before (combined, flex, imported scrim /
 * tournament), and then no delta, curve or period filter: never a made-up value. Cached per filter.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { compareByRole } from '@/lib/championRoles'
import type { Team } from '@/lib/ipc'
import { StatsPlayerPicker, useStatsSelection } from '@/components/team/StatsPlayerPicker'
import { filterStatsPlayers } from '@/lib/tryoutsLogic'
import { riotErrorText } from '@/lib/riotErrors'
import { useGuestMarks } from '@/components/team/GuestMark'
import { guestIdOfStatsRow } from '@/lib/guestMarkCore'
import {
  fromCollective, kpiDelta, sortPlayers, teamExtremes, teamTotals, weeklyTrend, weeklyWinRates,
  type SortKey, type StatsPeriod, type StatsSource, type StatsWeek, type ViewStats,
} from '@/lib/collectiveStatsView'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { SessionSheetsPlayer, SessionSheetsTeam } from './CollectiveSheets'
import { CarryPanel, Delta, KpiStrip, PlayerCards, PlayerDetail, PlayersTable, ExtremesLegend, type Kpi } from './CollectiveStatsParts'

type Stats = ViewStats
const SOURCES: StatsSource[] = ['all', 'flex', 'scrim', 'tournament']
const PERIODS: StatsPeriod[] = ['7d', '30d', 'split']
type Lower = 'carry' | 'detail' | 'sheets'
const LOWER_LABEL: Record<Lower, string> = { carry: 'team.collective.carry.title', detail: 'team.collective.detailTitle', sheets: 'team.collective.sheets.title' }
/** The lower panel never gets smaller than this: below it the page scrolls a little instead (1024 and less). */
const LOWER_MIN = 240
const CACHE = 'nexusmind:collectiveStats:'
const cacheKey = (teamId: string, source: StatsSource, min: number, period: StatsPeriod) => `${CACHE}${teamId}:${source}:${source === 'scrim' || source === 'tournament' ? 0 : min}:${period}`
const readCache = (k: string): Stats | null => { try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) as Stats : null } catch { return null } }
const writeCache = (k: string, s: Stats) => { try { localStorage.setItem(k, JSON.stringify(s)) } catch { /* full or private */ } }
/** The combined stats the old Dashboard cached (per min. together): read once so the page opens filled. */
const legacyCombined = (teamId: string, min: number): Stats | null => {
  try { const all = JSON.parse(localStorage.getItem(`nexusmind:combinedStats:${teamId}`) ?? '{}') as Record<string, Stats>; return all[String(min)] ?? null } catch { return null }
}

export function CollectiveStatsTab({ team, onOpenImports }: { team: Team; onOpenImports: (type: 'scrim' | 'tournament') => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [source, setSource] = useState<StatsSource>('all')
  const [period, setPeriod] = useState<StatsPeriod>('30d')
  const [minTogether, setMinTogether] = useState(3)
  const [raw, setStats] = useState<Stats | null>(null)
  // Decision 02/12 (contract § 7): « Exclure les flex » swaps to the same view without the flex games, already computed.
  const [noFlex, setNoFlex] = useState(false)
  const stats = noFlex && source === 'all' && raw?.withoutFlex ? raw.withoutFlex : raw
  const [loading, setLoading] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('winRate')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [phoneTable, setPhoneTable] = useState(false)
  const [lower, setLower] = useState<Lower>('carry')
  const lowerRef = useRef<HTMLElement>(null)
  const [lowerMax, setLowerMax] = useState<number | null>(null)
  const { roster, selection, save: saveSelection } = useStatsSelection(team.groupId)
  const guestMarks = useGuestMarks(team.groupId)
  const key = cacheKey(team.id, source, minTogether, period)
  const visited = useRef<string | null>(null)
  const lot13 = typeof window.api.computeCollectiveStats === 'function'
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  useEffect(() => window.api.onCollectiveStatsProgress?.((p) => { if (p.teamId === team.id) setProgress({ done: p.done, total: p.total }) }), [team.id])

  const compute = useCallback(async (refresh = false) => {
    setLoading(true)
    setProgress(null)
    try {
      let res: Stats
      // A build without the call, or an answer without rows (an older backend behind it): the per-source calls.
      const lot13Res = window.api.computeCollectiveStats ? await window.api.computeCollectiveStats(team.id, { source, period, minTogether, refresh }) : null
      if (lot13Res && Array.isArray(lot13Res.players) && lot13Res.team) {
        res = fromCollective(lot13Res)
      } else if (source === 'all') {
        // The period / source options are read by a backend that supports them (it echoes them back), ignored before.
        const opts = { minTogether, source, period } as { minTogether?: number }
        res = await window.api.computeCombinedStats(team.id, opts)
      } else if (source === 'flex') res = await window.api.computeTeamSynergyStats(team.id, { minTogether })
      else res = await window.api.computeCustomStats(team.id, source)
      setStats(res)
      writeCache(key, res)
    } catch (err) {
      toast({ title: t('team.stats.failed', { defaultValue: 'Failed to compute stats' }), description: riotErrorText(err, t), variant: 'destructive' })
    } finally { setLoading(false); setProgress(null) }
  }, [source, minTogether, period, team.id, key, toast, t])

  // Open on the cached result of this filter; a filter never computed computes at once, except on the first visit
  // (a flex compute reads Riot: the user starts it).
  useEffect(() => {
    const cached = readCache(key) ?? (source === 'all' ? legacyCombined(team.id, minTogether) : null)
    setStats(cached)
    const first = visited.current == null
    visited.current = key
    if (!cached && !first) void compute()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per filter
  }, [key])

  const markOf = useCallback((p: { memberId: string; guestId?: string | null }) => guestMarks.markOf(p.guestId ?? guestIdOfStatsRow(p.memberId, team.members ?? [], roster ?? [])), [guestMarks, team.members, roster])
  const shown = useMemo(() => {
    if (!stats) return []
    const rows = selection ? filterStatsPlayers(stats.players, team.members ?? [], selection) : stats.players
    return [...rows].sort(compareByRole)
  }, [stats, selection, team.members])
  const weeklyOf = stats?.weekly ? (p: { memberId: string }): StatsWeek[] | undefined => stats.weekly?.players[p.memberId] : null
  const trendOf = (p: { memberId: string }) => (weeklyOf ? weeklyTrend(weeklyOf(p)) : null)
  const members = sortPlayers(shown.filter((p) => !markOf(p)), sortKey, sortDir, trendOf)
  const guests = sortPlayers(shown.filter((p) => !!markOf(p)), sortKey, sortDir, trendOf)
  const allMembers = useMemo(() => (stats?.players ?? []).filter((p) => !markOf(p)), [stats, markOf])
  const extremes = teamExtremes(members)
  const totals = stats && stats.matchCount > 0 ? teamTotals(allMembers, stats.matchCount, stats.team?.wins ?? null) : null
  const selected = [...members, ...guests].find((p) => p.memberId === selectedId) ?? members[0] ?? null
  const hasSheets = !!stats?.sessionSheets?.team?.gamesCounted
  const lowerTabs: Lower[] = hasSheets ? ['carry', 'detail', 'sheets'] : ['carry', 'detail']
  const onSelectRow = (id: string) => { setSelectedId(id); setLower('detail') }

  // The lower panel takes what is left of the screen, so the page itself does not scroll (decision 02/12).
  const hasRows = !!stats && stats.matchCount > 0
  useLayoutEffect(() => {
    const el = lowerRef.current
    if (!el) return
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const fit = () => {
      const sc = scroller ?? document.documentElement
      const origin = sc.getBoundingClientRect().top - sc.scrollTop
      const r = el.getBoundingClientRect()
      // Where the panel starts and what comes after it (paddings, the shell's footer), in the scrolled content.
      const top = r.top - origin
      const after = sc.scrollHeight - (r.bottom - origin)
      setLowerMax(Math.max(LOWER_MIN, Math.floor(sc.clientHeight - top - after)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    if (scroller) ro.observe(scroller)
    window.addEventListener('resize', fit)
    return () => { ro.disconnect(); window.removeEventListener('resize', fit) }
  }, [hasRows, loading])

  const onSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    else { setSortKey(k); setSortDir(k === 'name' ? 'asc' : 'desc') }
  }

  const updated = stats ? (() => {
    const mins = Math.round((Date.now() - stats.fetchedAt) / 60_000)
    const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' })
    return mins < 60 ? rtf.format(-mins, 'minute') : mins < 48 * 60 ? rtf.format(-Math.round(mins / 60), 'hour') : rtf.format(-Math.round(mins / 1440), 'day')
  })() : null

  // ── KPIs ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const prev = stats?.previous ?? null
  const teamWeeks = stats?.weekly?.team ?? null
  const tk = stats?.teamKpis ?? null
  const kWr = tk ? tk.winRate : totals?.winRate ?? null
  const kKda = tk?.kda ?? totals?.kda ?? null
  const kPer = tk?.perGame ?? (totals ? { kills: totals.kills, deaths: totals.deaths, assists: totals.assists, wardsPlaced: totals.wardsPlaced, wardsKilled: totals.wardsKilled } : null)
  const kGm = tk?.goldPerMin ?? totals?.goldPerMin ?? null
  const kDm = tk?.damagePerMin ?? totals?.damagePerMin ?? null
  const kVs = tk?.visionPerGame ?? totals?.visionScore ?? null
  const kpis: Kpi[] = totals ? [
    {
      id: 'wr', big: true, label: t('team.collective.kpi.wr'), value: kWr == null ? '—' : `${Math.round(kWr)} %`,
      sub: tk ? t('team.collective.kpi.record', { wins: tk.wins, losses: tk.losses }) : totals.wins != null ? t('team.collective.kpi.record', { wins: totals.wins, losses: totals.games - totals.wins }) : t('team.collective.kpi.wrPooled'),
      delta: prev && prev.matchCount > 0 && kWr != null ? <Delta value={kpiDelta(kWr, stats?.previousKpis?.winRate ?? (prev.wins / prev.matchCount) * 100)} digits={0} unit=" pts" suffix={t(`team.collective.kpi.vsBefore${period === '7d' ? '7' : ''}`)} /> : null,
      spark: teamWeeks ? weeklyWinRates(teamWeeks) : null,
    },
    {
      id: 'games', label: t('team.collective.kpi.games'), value: String(stats!.matchCount),
      sub: stats!.sources ? t('team.collective.kpi.sources', stats!.sources) : undefined,
      bar: stats!.sources ? [{ n: stats!.sources.flex, label: 'flex' }, { n: stats!.sources.scrim, label: 'scrim' }, { n: stats!.sources.tournament, label: 'tournament' }] : undefined,
    },
    {
      id: 'kda', label: t('team.collective.kpi.kda'), value: kKda == null ? '—' : nf(kKda, 1),
      sub: kPer ? t('team.collective.kpi.kdaSub', { k: nf(kPer.kills, 1), d: nf(kPer.deaths, 1), a: nf(kPer.assists, 1) }) : undefined,
      delta: prev ? <Delta value={kpiDelta(kKda, prev.kda)} /> : null,
      spark: teamWeeks && teamWeeks.some((w) => w.kda != null) ? teamWeeks.map((w) => (w.games > 0 ? w.kda ?? null : null)) : null,
    },
    {
      id: 'gm', label: t('team.collective.kpi.gm'), value: kGm == null ? '—' : nf(Math.round(kGm)),
      sub: kDm == null ? undefined : t('team.collective.kpi.dmgm', { v: nf(Math.round(kDm)) }),
      delta: prev ? <Delta value={kpiDelta(kGm, prev.goldPerMin)} digits={0} /> : null,
      spark: teamWeeks && teamWeeks.some((w) => w.goldPerMin != null) ? teamWeeks.map((w) => (w.games > 0 ? w.goldPerMin ?? null : null)) : null,
    },
    {
      id: 'vs', label: t('team.collective.kpi.vs'), value: kVs == null ? '—' : nf(kVs, 1),
      sub: kPer ? t('team.collective.kpi.wards', { wp: nf(kPer.wardsPlaced, 1), wk: nf(kPer.wardsKilled, 1) }) : undefined,
      delta: prev ? <Delta value={kpiDelta(kVs, prev.visionScore)} /> : null,
      spark: teamWeeks && teamWeeks.some((w) => w.visionScore != null) ? teamWeeks.map((w) => (w.games > 0 ? w.visionScore ?? null : null)) : null,
    },
  ] : []
  const phoneKpis = kpis.filter((k) => k.id !== 'gm')

  // ── Filter bar ───────────────────────────────────────────────────────────────────────────────────────────────
  const seg = (on: boolean) => cn('px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')
  const periodSupported = lot13
  const isImported = source === 'scrim' || source === 'tournament'
  const filters = (
    <div className="flex flex-wrap items-center gap-2" data-filter-bar>
      <div role="group" aria-label={t('team.collective.source')} className="flex overflow-hidden rounded-md border border-rule">
        {SOURCES.map((s) => <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)} className={seg(source === s)}>{t(`team.collective.sources.${s}`)}</button>)}
      </div>
      {periodSupported && (
        <div role="group" aria-label={t('team.collective.period')} className="flex overflow-hidden rounded-md border border-rule">
          {PERIODS.map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={seg(period === p)}>{t(`team.collective.periods.${p}`)}</button>)}
        </div>
      )}
      {roster && selection && <StatsPlayerPicker roster={roster} selection={selection} onChange={(k) => { void saveSelection(k) }} />}
      {!isImported && (
        <label className="flex items-center gap-1.5 rounded-md border border-rule px-2 py-1 text-xs text-ink">
          {t('team.collective.minTogether')}
          <select value={minTogether} onChange={(e) => setMinTogether(Number(e.target.value))} disabled={loading} className="bg-transparent text-xs text-ink-hi">
            {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      {source === 'all' && raw?.withoutFlex && (
        <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-rule px-2 py-1 text-xs text-ink">
          <input type="checkbox" checked={noFlex} onChange={(e) => setNoFlex(e.target.checked)} className="accent-brand" />
          {t('team.collective.noFlex')}
        </label>
      )}
      {isImported && (
        <button type="button" onClick={() => onOpenImports(source)} className="text-xs font-semibold text-link hover:underline">{t('team.collective.manageImports')} ›</button>
      )}
      <span className="ml-auto flex items-center gap-3">
        {updated && <span className="text-xs text-ink-low md:hidden">{t('team.collective.updated', { when: updated })}</span>}
        <Button size="sm" onClick={() => { void compute(true) }} disabled={loading || (!isImported && (team.members ?? []).length < minTogether)}>
          {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
          {loading ? (progress ? t('team.collective.progress', { done: progress.done, total: progress.total }) : t('team.collective.computing')) : stats ? t('team.stats.refresh', { defaultValue: 'Refresh' }) : t('team.collective.compute')}
        </Button>
      </span>
    </div>
  )

  // ── States ───────────────────────────────────────────────────────────────────────────────────────────────────
  if (!stats) {
    return (
      <div className="space-y-4">
        {filters}
        <div className="rounded-lg border border-dashed border-rule-strong p-8 text-center" data-state={loading ? 'computing' : 'empty'}>
          {loading ? (
            <><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand" /><p className="mt-3 text-sm text-ink">{t('team.collective.computingLong')}</p></>
          ) : (
            <><p className="text-sm font-semibold text-ink-hi">{t('team.collective.emptyTitle')}</p><p className="mt-1 text-xs text-ink-low">{t('team.collective.emptyHint')}</p></>
          )}
        </div>
      </div>
    )
  }
  if (stats.matchCount === 0) {
    return (
      <div className="space-y-4">
        {filters}
        <div className="mx-auto max-w-md rounded-lg border border-dashed border-rule-strong p-6" data-state="source-empty">
          <p className="text-sm font-semibold text-ink-hi">{t(`team.collective.noneTitle.${source}`)}</p>
          <p className="mt-1 text-xs text-ink-low">{isImported ? t('team.collective.noneImported') : t('team.collective.noneFlex', { n: minTogether })}</p>
          {isImported && <button type="button" onClick={() => onOpenImports(source)} className="mt-3 text-xs font-semibold text-link hover:underline">{t('team.collective.import')} ›</button>}
        </div>
      </div>
    )
  }

  const table = (
    <PlayersTable
      rows={members} guests={guests} totals={totals}
      sortKey={sortKey} sortDir={sortDir} onSort={onSort}
      markOf={markOf} weeklyOf={weeklyOf}
      extremes={extremes}
      selectedId={selected?.memberId ?? null} onSelect={onSelectRow}
    />
  )
  const detail = selected && <PlayerDetail p={selected} extremes={extremes.get(selected.memberId)} weeks={weeklyOf?.(selected)} totals={totals} extra={<SessionSheetsPlayer sheets={stats.sessionSheets} memberId={selected.memberId} />} />

  return (
    <div className="space-y-3" data-collective>
      {filters}
      {loading && <p className="flex items-center gap-2 text-xs text-ink-low" role="status"><Loader2 className="h-3.5 w-3.5 animate-spin" />{progress ? t('team.collective.progressKeep', { done: progress.done, total: progress.total }) : t('team.collective.computingKeep')}</p>}

      {/* Desktop and tablet: everything on one screen (02/12), the three lower blocks share one panel sized to what is left */}
      <div className="hidden space-y-3 md:block">
        <KpiStrip kpis={kpis} />
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="flex items-baseline gap-3 font-display text-base font-bold text-ink-hi">
              {t('team.collective.players')}
              <span className="font-sans text-xs font-normal text-ink-low">{t('team.collective.playersHint')}</span>
            </h3>
            <span className="flex items-baseline gap-4">
              <ExtremesLegend />
              {updated && <span className="text-[11px] text-ink-low">{t('team.collective.updated', { when: updated })}</span>}
            </span>
          </div>
          {table}
        </div>
        <section className="flex flex-col rounded-lg border border-rule bg-surface" data-lower-panel ref={lowerRef} style={lowerMax ? { height: lowerMax } : undefined}>
          <div role="tablist" aria-label={t('team.collective.lowerPanel')} className="flex shrink-0 items-center gap-1 border-b border-rule px-2">
            {lowerTabs.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={lower === k} onClick={() => setLower(k)}
                className={cn('-mb-px border-b-2 px-3 py-2 font-display text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', lower === k ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                {k === 'detail' && selected ? t('team.collective.detailOf', { name: selected.displayName }) : t(LOWER_LABEL[k])}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {lower === 'carry' && <CarryPanel members={allMembers} bare />}
            {lower === 'detail' && selected && <PlayerDetail bare p={selected} extremes={extremes.get(selected.memberId)} weeks={weeklyOf?.(selected)} totals={totals} extra={<SessionSheetsPlayer sheets={stats.sessionSheets} memberId={selected.memberId} />} />}
            {lower === 'sheets' && stats.sessionSheets && <SessionSheetsTeam sheets={stats.sessionSheets} bare />}
          </div>
        </section>
      </div>

      {/* Phone */}
      <div className="space-y-4 md:hidden">
        <KpiStrip kpis={phoneKpis} compact />
        {phoneTable ? (
          <>
            <button type="button" onClick={() => setPhoneTable(false)} className="text-xs font-semibold text-link">‹ {t('team.collective.backToCards')}</button>
            {table}
          </>
        ) : (
          <>
            <PlayerCards rows={[...members, ...guests]} markOf={markOf} weeklyOf={weeklyOf} onSelect={(id) => setSelectedId(id)} />
            <button type="button" onClick={() => setPhoneTable(true)} className="flex items-center gap-1 text-sm font-semibold text-link">
              {t('team.collective.fullTable')}<ChevronRight className="h-4 w-4" />
            </button>
            <p className="text-[11px] text-ink-low">{t('team.collective.fullTableHint')}</p>
          </>
        )}
        {selectedId && detail}
        {stats.sessionSheets && <SessionSheetsTeam sheets={stats.sessionSheets} />}
      </div>
    </div>
  )
}
