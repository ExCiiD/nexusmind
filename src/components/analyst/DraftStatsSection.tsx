import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildDraftStatsSource } from '@/lib/statsExport/sources/screens'
import { useTeamSection } from '@/components/team/TeamSection'
import { championDisplayName } from '@/lib/championDisplay'
import { useTranslation } from 'react-i18next'
import { BarChart3 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ChampName } from '@/components/ChampName'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { wrText } from '@/lib/winrate'
import { COLLECTIVE_MIN_KEY } from '@/lib/collectiveFilterStore'
import type { DraftLogEntry } from '@/lib/analyst'
import {
  DEFAULT_DRAFT_STATS_FILTERS, draftOpponents, draftStats,
  type DraftStatsFilters, type DraftStatsPeriod, type DraftStatsSource, type Rate, type SideBanRow, type WinCell,
} from '@/lib/draftStatsCore'
import { ChampIcon, analystPanel } from './shared'
import { analystErrorText } from './analystErrors'

/**
 * Drafter lot 9 (spec § 6.6): Coaching → Draft Sim → « Stats ». Everything is computed locally by draftStatsCore from
 * the group's draft log: ONE read (window.api.draftLogList), every filter applied here, the read kept 5 min per group
 * like Stats collectives and reloaded when Realtime says the log changed. The filters are the Stats collectives'
 * ones (same values and labels, same « Min. du roster » choice kept in the same place); the opponent select is this
 * tab's own. The panel fits its parent: the filters stay on top, the stat blocks scroll inside.
 */

const SOURCES: DraftStatsSource[] = ['all', 'flex', 'scrim', 'tournament']
const PERIODS: DraftStatsPeriod[] = ['7d', '30d', 'split', 'season']
const MIN_CHOICES = [2, 3, 4, 5] as const
const CACHE_MS = 5 * 60_000

const cache = new Map<string, { at: number; entries: DraftLogEntry[] }>()

const readMin = (): number => {
  try { const n = Number(localStorage.getItem(COLLECTIVE_MIN_KEY)); return n >= 2 && n <= 5 ? n : DEFAULT_DRAFT_STATS_FILTERS.minRoster } catch { return DEFAULT_DRAFT_STATS_FILTERS.minRoster }
}
const writeMin = (n: number) => { try { localStorage.setItem(COLLECTIVE_MIN_KEY, String(n)) } catch { /* private window */ } }

type State = { kind: 'loading' } | { kind: 'error'; cause: string } | { kind: 'ready'; entries: DraftLogEntry[] }
type Tab = 'bans' | 'against' | 'ours'

export function DraftStatsSection({ groupId }: { groupId: string }) {
  const { t, i18n } = useTranslation()
  const groupName = useTeamSection().groups.find((g) => g.id === groupId)?.name ?? ''
  const [state, setState] = useState<State>(() => {
    const hit = cache.get(groupId)
    return hit && Date.now() - hit.at < CACHE_MS ? { kind: 'ready', entries: hit.entries } : { kind: 'loading' }
  })
  const [filters, setFilters] = useState<DraftStatsFilters>(() => ({ ...DEFAULT_DRAFT_STATS_FILTERS, minRoster: readMin() }))
  const [tab, setTab] = useState<Tab>('bans')
  const [attempt, setAttempt] = useState(0)

  const load = useCallback(async (force: boolean) => {
    const hit = cache.get(groupId)
    if (!force && hit && Date.now() - hit.at < CACHE_MS) { setState({ kind: 'ready', entries: hit.entries }); return }
    try {
      const entries = await window.api.draftLogList(groupId)
      cache.set(groupId, { at: Date.now(), entries })
      setState({ kind: 'ready', entries })
    } catch (err) {
      // A refresh that fails keeps what is shown.
      setState((s) => (s.kind === 'ready' && force ? s : { kind: 'error', cause: analystErrorText(err, t) }))
    }
  }, [groupId, t])

  useEffect(() => { void load(attempt > 0) }, [load, attempt])
  useSharedDataRefresh(['team'], () => load(true), { groupId })

  const entries = state.kind === 'ready' ? state.entries : null
  const opponents = useMemo(() => (entries ? draftOpponents(entries) : []), [entries])
  const stats = useMemo(() => (entries ? draftStats(entries, filters) : null), [entries, filters])
  const set = (patch: Partial<DraftStatsFilters>) => setFilters((f) => ({ ...f, ...patch }))
  // Export des stats (12/12): the PLAYED games' figures under these filters; no preparation reaches it (rule 2).
  const exportSource = useMemo(() => {
    if (!stats || stats.games === 0) return null
    const opp = filters.opponentKey ? opponents.find((o) => o.key === filters.opponentKey)?.name ?? '' : t('draftStats.filters.allOpponents')
    const periodWord = t(`team.lot20.periods.${filters.period}`)
    return buildDraftStatsSource(stats, groupName, [
      { label: t('draftStats.filters.source'), value: t(`team.collective.sources.${filters.source}`) },
      { label: t('draftStats.filters.period'), value: periodWord },
      { label: t('draftStats.filters.minRoster'), value: String(filters.minRoster) },
      { label: t('draftStats.filters.opponent'), value: opp },
    ], periodWord, t, exportLang(i18n.language), championDisplayName)
  }, [stats, filters, opponents, groupName, t, i18n.language])

  if (state.kind === 'loading') return <div className="space-y-3" aria-busy="true" aria-label={t('draftStats.loading')}><Skeleton className="h-9 w-full" /><Skeleton className="h-64 w-full" /></div>
  if (state.kind === 'error') return <ErrorState title={t('draftStats.error')} cause={state.cause} onRetry={() => setAttempt((n) => n + 1)} />
  if (state.entries.length === 0) return <EmptyState icon={BarChart3} title={t('draftStats.empty.title')} description={t('draftStats.empty.desc')} />

  const seg = (on: boolean) => cn('h-8 px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')
  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="draft-stats">
      <div className="flex shrink-0 flex-wrap items-center gap-2" data-filter-bar>
        <div role="group" aria-label={t('draftStats.filters.source')} className="flex overflow-hidden rounded-md border border-rule">
          {SOURCES.map((s) => <button key={s} type="button" aria-pressed={filters.source === s} onClick={() => set({ source: s })} className={seg(filters.source === s)}>{t(`team.collective.sources.${s}`)}</button>)}
        </div>
        <div role="group" aria-label={t('draftStats.filters.period')} className="flex overflow-hidden rounded-md border border-rule">
          {PERIODS.map((p) => <button key={p} type="button" aria-pressed={filters.period === p} onClick={() => set({ period: p })} className={seg(filters.period === p)}>{t(`team.lot20.periods.${p}`)}</button>)}
        </div>
        <Select value={String(filters.minRoster)} onValueChange={(v) => { writeMin(Number(v)); set({ minRoster: Number(v) }) }}>
          <SelectTrigger aria-label={t('draftStats.filters.minRoster')} title={t('draftStats.filters.minRoster')}
            className="h-8 w-auto gap-1.5 rounded-md border-rule bg-transparent px-2 text-xs font-normal text-ink shadow-none">
            <div className="flex items-center gap-1.5"><span>{t('draftStats.filters.minRoster')}</span><b className="font-semibold tabular-nums text-ink-hi">{filters.minRoster}</b></div>
          </SelectTrigger>
          <SelectContent className="min-w-[11rem]">
            {MIN_CHOICES.map((n) => <SelectItem key={n} value={String(n)} className="text-xs">{t('team.v2.minChoice', { count: n })}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.opponentKey ?? 'all'} onValueChange={(v) => set({ opponentKey: v === 'all' ? null : v })}>
          <SelectTrigger className="h-8 w-44 text-xs" aria-label={t('draftStats.filters.opponent')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('draftStats.filters.allOpponents')}</SelectItem>
            {opponents.map((o) => <SelectItem key={o.key} value={o.key}>{o.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-3">
        {stats && (
          <span className="text-right font-mono text-xs text-hextech-text-dim">
            {t('draftStats.summary', { games: stats.games, wins: stats.global.wins, losses: stats.global.decided - stats.global.wins })}
            {stats.rosterUnknown > 0 && <> · {t('draftStats.rosterUnknown', { count: stats.rosterUnknown })}</>}
          </span>
        )}
        <ExportMenu source={exportSource} />
        </span>
      </div>
      <FramedTabs label={t('draftStats.tabs.label')} value={tab} onChange={setTab} size="sm" className="shrink-0 self-start"
        items={[{ id: 'bans', label: t('draftStats.tabs.bans') }, { id: 'against', label: t('draftStats.tabs.against') }, { id: 'ours', label: t('draftStats.tabs.ours') }]} />
      <div className="relative min-h-0 flex-1 overflow-y-auto pr-1">
        {!stats || stats.games === 0
          ? <EmptyState icon={BarChart3} title={t('draftStats.noMatch')} />
          : tab === 'bans' ? <BansTab stats={stats} /> : tab === 'against' ? <AgainstTab stats={stats} /> : <OursTab stats={stats} />}
      </div>
    </div>
  )
}

// ── Pieces ───────────────────────────────────────────────────────────────────

type Stats = ReturnType<typeof draftStats>
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)} %`)

function Block({ title, note, children, className }: { title: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn(analystPanel, 'p-3', className)} aria-label={title}>
      <h3 className="text-xs font-semibold text-hextech-text-bright">{title}</h3>
      {note && <p className="mb-2 mt-0.5 text-[11px] leading-snug text-hextech-text-dim">{note}</p>}
      {!note && <div className="mb-2" />}
      {children}
    </section>
  )
}

function Empty() {
  const { t } = useTranslation()
  return <p className="py-2 text-xs text-hextech-text-dim">{t('draftStats.noData')}</p>
}

function Row({ champion, children }: { champion: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-xs">
      <span className="flex min-w-0 flex-1 items-center text-hextech-text-bright"><ChampName id={champion} size={24} inline className="mr-1" /></span>
      {children}
    </li>
  )
}

/** « 43 % · 3 / 7 »: a percentage never goes without its count. */
function RateText({ rate }: { rate: Rate }) {
  return <span className="shrink-0 font-mono"><span className="font-semibold text-hextech-text-bright">{pct(rate.pct)}</span><span className="ml-1.5 text-hextech-text-dim">{rate.n} / {rate.of}</span></span>
}

/** Our winrate on a sample: under 5 decided games the count and a dash, 5-9 greyed « indicatif », 10+ normal. */
function WinText({ cell }: { cell: WinCell }) {
  const { t } = useTranslation()
  if (cell.winRate == null) {
    return <span className="shrink-0 font-mono text-hextech-text-dim" title={t('draftStats.tooFew')}>{t('draftStats.games', { count: cell.games })} · —</span>
  }
  const p = Math.round(cell.winRate * 100)
  const indicative = cell.level === 'indicative'
  return (
    <span className="shrink-0 font-mono" title={indicative ? t('draftStats.indicativeHint') : undefined}>
      <span className={cn('font-semibold', indicative ? 'text-hextech-text-dim' : wrText(p, cell.decided))}>{p} %</span>
      <span className="ml-1.5 text-hextech-text-dim">{cell.wins} / {cell.decided}</span>
      {indicative && <span className="ml-1 rounded bg-hextech-elevated px-1 text-[10px] text-hextech-text-dim">{t('draftStats.indicative')}</span>}
    </span>
  )
}

const TOP_N = 8

function List({ children }: { children: ReactNode }) { return <ul className="space-y-1.5">{children}</ul> }

// ── Tabs ─────────────────────────────────────────────────────────────────────

function BansTab({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      {stats.flexExcluded > 0 && <p className="text-[11px] text-hextech-text-dim">{t('draftStats.flexNote', { count: stats.flexExcluded })}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <Block title={t('draftStats.blocks.bansAgainst.title')} note={t('draftStats.blocks.bansAgainst.note', { count: stats.bansAgainstUs.basis })}>
          {stats.bansAgainstUs.rows.length === 0 ? <Empty /> : (
            <List>{stats.bansAgainstUs.rows.slice(0, TOP_N).map((r) => <Row key={r.champion} champion={r.champion}><RateText rate={r.rate} /></Row>)}</List>
          )}
        </Block>
        <Block title={t('draftStats.blocks.banRate.title')} note={t('draftStats.blocks.banRate.note')}>
          {stats.banRateOfOurPicks.length === 0 ? <Empty /> : (
            <List>{stats.banRateOfOurPicks.slice(0, TOP_N).map((r) => <Row key={r.champion} champion={r.champion}><RateText rate={r.rate} /></Row>)}</List>
          )}
        </Block>
      </div>
      <Block title={t('draftStats.blocks.bansBySide.title')} note={t('draftStats.blocks.bansBySide.note')}>
        <div className="grid gap-4 lg:grid-cols-2">
          {(['blue', 'red'] as const).map((side) => (
            <div key={side} className="min-w-0">
              <p className="mb-1.5 text-[11px] font-medium text-hextech-text">{t(`draftStats.blocks.bansBySide.${side}`)} <span className="font-mono text-hextech-text-dim">· {t('draftStats.games', { count: stats.bansBySide[side].games })}</span></p>
              <div className="grid gap-3 sm:grid-cols-2">
                <SideList title={t('draftStats.blocks.bansBySide.ours')} rows={stats.bansBySide[side].ours} games={stats.bansBySide[side].games} />
                <SideList title={t('draftStats.blocks.bansBySide.theirs')} rows={stats.bansBySide[side].theirs} games={stats.bansBySide[side].games} />
              </div>
            </div>
          ))}
        </div>
      </Block>
    </div>
  )
}

function SideList({ title, rows, games }: { title: string; rows: SideBanRow[]; games: number }) {
  const { t } = useTranslation()
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[11px] text-hextech-text-dim">{title}</p>
      {rows.length === 0 ? <Empty /> : (
        <List>
          {rows.slice(0, 5).map((r) => (
            <Row key={r.champion} champion={r.champion}>
              <span className="shrink-0 font-mono text-hextech-text-dim" title={`${t('draftStats.blocks.bansBySide.phase1')} / ${t('draftStats.blocks.bansBySide.phase2')}`}>
                {r.phase1 + r.phase2 > 0 && <span className="mr-1.5">{r.phase1}·{r.phase2}{r.phaseUnknown > 0 ? `·${r.phaseUnknown}?` : ''}</span>}
              </span>
              <RateText rate={{ n: r.count, of: games, pct: games > 0 ? r.count / games : null }} />
            </Row>
          ))}
        </List>
      )}
    </div>
  )
}

function AgainstTab({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  const [fold, setFold] = useState(false)
  const globalPct = stats.global.winRate != null ? Math.round(stats.global.winRate * 100) : null
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Block title={t('draftStats.blocks.hurtful.title')} note={t('draftStats.blocks.hurtful.note')}>
        {stats.hurtfulPicks.table.length === 0 ? <Empty /> : (
          <List>
            {stats.hurtfulPicks.table.slice(0, TOP_N).map((r) => (
              <Row key={r.champion} champion={r.champion}>
                {r.delta != null && globalPct != null && (
                  <span className={cn('shrink-0 font-mono text-[11px]', r.delta < 0 ? 'text-hextech-red' : 'text-hextech-green')} title={t('draftStats.delta', { wr: globalPct })}>
                    {r.delta < 0 ? '−' : '+'}{Math.abs(Math.round(r.delta * 100))}
                  </span>
                )}
                <WinText cell={r.cell} />
              </Row>
            ))}
          </List>
        )}
        {stats.hurtfulPicks.fold.length > 0 && (
          <div className="mt-2 border-t border-hextech-border-dim pt-2">
            <button type="button" aria-expanded={fold} onClick={() => setFold((v) => !v)} className="text-[11px] text-hextech-text hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {t('draftStats.blocks.hurtful.fold', { count: stats.hurtfulPicks.fold.length })} {fold ? '−' : '+'}
            </button>
            {fold && (
              <List>{stats.hurtfulPicks.fold.map((r) => <Row key={r.champion} champion={r.champion}><WinText cell={r.cell} /></Row>)}</List>
            )}
          </div>
        )}
      </Block>
      <Block title={t('draftStats.blocks.pickedAgainst.title')} note={t('draftStats.blocks.pickedAgainst.note', { count: stats.mostPickedAgainst.basis })}>
        {stats.mostPickedAgainst.rows.length === 0 ? <Empty /> : (
          <List>
            {stats.mostPickedAgainst.rows.slice(0, TOP_N).map((r) => (
              <Row key={r.champion} champion={r.champion}><RateText rate={r.rate} /><WinText cell={r.cell} /></Row>
            ))}
          </List>
        )}
      </Block>
    </div>
  )
}

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
const LANE_SHORT: Record<(typeof LANES)[number], string> = { TOP: 'TOP', JUNGLE: 'JGL', MID: 'MID', ADC: 'ADC', SUPPORT: 'SUP' }

function OursTab({ stats }: { stats: Stats }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Block title={t('draftStats.blocks.bySide.title')}>
        <List>
          {(['blue', 'red'] as const).map((side) => (
            <li key={side} className="flex items-center gap-2 text-xs">
              <span className={cn('inline-flex w-16 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold', side === 'blue' ? 'bg-side/15 text-side' : 'bg-fatale/15 text-fatale')}>
                <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', side === 'blue' ? 'bg-side' : 'bg-fatale')} />{t(`analyst.common.side.${side}`)}
              </span>
              <span className="flex-1" />
              <WinText cell={stats.bySide[side]} />
            </li>
          ))}
        </List>
      </Block>
      <Block title={t('draftStats.blocks.ourBans.title')}>
        {stats.ourMostBanned.rows.length === 0 ? <Empty /> : (
          <List>{stats.ourMostBanned.rows.slice(0, 6).map((r) => <Row key={r.champion} champion={r.champion}><RateText rate={r.rate} /></Row>)}</List>
        )}
      </Block>
      <Block title={t('draftStats.blocks.ourPlayed.title')}>
        {stats.ourMostPlayed.rows.length === 0 ? <Empty /> : (
          <List>
            {stats.ourMostPlayed.rows.slice(0, TOP_N).map((r) => (
              <Row key={r.champion} champion={r.champion}><span className="shrink-0 font-mono text-hextech-text-dim">{r.rate.n} / {r.rate.of}</span><WinText cell={r.cell} /></Row>
            ))}
          </List>
        )}
      </Block>
      <Block title={t('draftStats.blocks.byLane.title')} note={t('draftStats.blocks.byLane.note')}>
        <ul className="space-y-1.5">
          {LANES.map((lane) => {
            const rows = stats.theirPicksByLane[lane].slice(0, 3)
            return (
              <li key={lane} className="flex items-center gap-2 text-xs">
                <span className="w-9 font-mono text-[11px] text-hextech-text-dim">{LANE_SHORT[lane]}</span>
                {rows.length === 0 ? <span className="text-hextech-text-dim">—</span> : rows.map((r) => (
                  <span key={r.champion} className="flex items-center gap-1 font-mono text-hextech-text-bright"><ChampIcon championKey={r.champion} size={22} />×{r.count}</span>
                ))}
              </li>
            )
          })}
        </ul>
      </Block>
    </div>
  )
}
