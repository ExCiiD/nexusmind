/**
 * Team Mistake Lab (05/12/2026, DECISIONS 05/12 « Labo d'erreurs d'équipe »): the mistakes of every player, only in
 * the games played together by at least 5 players of the team's roster (subs included). The data is shared by each
 * player's app (src/lib/teamMistakeLabCore.ts, migration 20261205230000_team_mistake_lab.sql).
 *
 * The solo Mistake Lab's interface (src/pages/Stats/MistakeStatsPage.tsx): one filter bar, the verdict in one line,
 * then the ranking / per player / evolution as tabs on the left and the inspector of the picked mistake on the right
 * (a tab under 1280 px). The page never scrolls: the panels scroll inside.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Play, Tags, Users } from 'lucide-react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip } from 'recharts'
import { Button } from '@/components/ui/button'
import { DataTable, Th, Td, Tr } from '@/components/ui/data-table'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Segmented } from '@/components/analyst/shared'
import { EmptyState, ErrorState, SkeletonKpiTiles } from '@/components/ui/data-state'
import { NoGroupNotice, TeamSectionHeader, useTeamSection } from '@/components/team/TeamSection'
import { useMinWidth } from '@/hooks/useMinWidth'
import { cn } from '@/lib/utils'
import { nf, fmtDate } from '@/lib/format'
import { championLabel } from '@/lib/statsInsights'
import { mistakePlayFromSec } from '@/lib/microReview/playbackWindow'
import { LAB_WINDOWS, type LabWindow } from '@/lib/mistakeLabUrl'
import {
  FAMILIES, PHASES, fmtClock, hasTiers, inTierScope, latestMoments, phaseBreakdown, rankMistakes, sortRanking, tagFamily, tierCounts,
  type MistakeFamily, type RankSort, type TierFilter,
} from '@/lib/mistakeInsights'
import {
  labCoverage, playerBreakdown, teamGames, teamOccurrences, teamTrend, trendDelta, TEAM_LAB_MIN_PLAYERS,
  type TeamLabData, type TeamOccurrence, type PlayerLabRow,
} from '@/lib/teamMistakeLabCore'
import type { TeamMistakeLabApi } from '@/lib/teamMistakeLab'
import { RankRow, ColHelp } from '@/pages/Stats/MistakeStatsPage'
import { MyDetectionsPanel, myDetections } from './MyDetectionsPanel'
import { LabFilterSelect, TierBar, TierLegend, TierPill, barLabel } from '@/pages/Stats/MistakeTierParts'

const api = (): Partial<TeamMistakeLabApi> => window.api as unknown as Partial<TeamMistakeLabApi>
const panel = 'rounded-lg bg-surface'
const TREND_GAMES = 15
const MOMENTS_COLLAPSED = 4
/** The evolution's lines (audit v2: close greys before): the team total in the accent, each mistake a theme data series. */
const TREND_SERIES = ['var(--series-teal)', 'var(--series-violet)', 'var(--series-rose)']
type Tab = 'ranking' | 'players' | 'trend' | 'detail' | 'mine'

/** `embedded`: the « Erreurs d'équipe » tab of Stats collectives (Revue UX 11/12): the page's header and group picker are Stats collectives'. */
export function TeamMistakeLabPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation()
  const section = useTeamSection()
  const group = section.group
  const wide = useMinWidth(1280)
  // The per-player table keeps its columns readable: 4 of the team's top mistakes on a very wide screen, 2 otherwise.
  const tagCols = useMinWidth(1700) ? 4 : 2
  const [days, setDays] = useState<LabWindow>(30)
  const [player, setPlayer] = useState<string>('')
  const [family, setFamily] = useState<MistakeFamily | 'all'>('all')
  const [tier, setTier] = useState<TierFilter>('all')
  const [sort, setSort] = useState<RankSort>('frequency')
  const [focus, setFocus] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('ranking')
  const [data, setData] = useState<TeamLabData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  // Opening the page sends this PC's latest team games first (desktop), then reads the group's Lab.
  const groupId = group?.id
  useEffect(() => {
    if (!groupId) return
    let alive = true
    setError(null)
    void (async () => {
      try {
        if (reload === 0) await api().teamLabSync?.(groupId).catch(() => null)
        const d = await api().teamLabLoad!(groupId, days)
        if (alive) setData(d)
      } catch (err) {
        if (alive) { setError((err as Error)?.message ?? 'error'); setData(null) }
      }
    })()
    return () => { alive = false }
  }, [groupId, days, reload])

  const names = useMemo(() => new Map((data?.roster?.players ?? []).filter((p) => p.userId).map((p) => [p.userId!, p.name])), [data])
  const games = useMemo(() => teamGames(data?.games ?? [], days), [data, days])
  const matchIds = useMemo(() => new Set(games.map((g) => g.matchId)), [games])
  const allOcc = useMemo(() => (data ? teamOccurrences(data).filter((o) => matchIds.has(o.matchId)) : []), [data, matchIds])
  const authors = useMemo(() => [...new Set((data?.games ?? []).filter((g) => matchIds.has(g.matchId)).map((g) => g.userId))]
    .map((id) => ({ id, name: names.get(id) ?? '?' })).sort((a, b) => a.name.localeCompare(b.name)), [data, matchIds, names])
  const occ = useMemo(() => allOcc.filter((o) => (!player || o.player.userId === player) && (family === 'all' || tagFamily(o.tag.slug, o.tag.category) === family)), [allOcc, player, family])

  const tiersKnown = useMemo(() => hasTiers(allOcc), [allOcc])
  const activeTier: TierFilter = tiersKnown ? tier : 'all'
  const ranking = useMemo(() => rankMistakes(occ, activeTier).map((r) => ({ ...r, color: 'var(--text-hi)', label: t(`microReview.tag.${r.slug}`, { defaultValue: r.label }) })), [occ, activeTier, t])
  const costKnown = useMemo(() => ranking.some((r) => r.avgGold != null), [ranking])
  const visible = useMemo(() => sortRanking(ranking, sort === 'cost' && !costKnown ? 'frequency' : sort === 'severity' && !tiersKnown ? 'frequency' : sort), [ranking, sort, costKnown, tiersKnown])
  const maxCount = Math.max(1, ...visible.map((r) => r.count))
  const scoped = useMemo(() => occ.filter((o) => inTierScope(o, activeTier)), [occ, activeTier])
  const chipCounts = useMemo(() => tierCounts(occ), [occ])
  const focused = visible.find((r) => r.slug === focus) ?? visible[0] ?? null
  const gamesShown = player ? games.filter((g) => g.userIds.includes(player)) : games
  const nGames = gamesShown.length

  const players = useMemo(() => playerBreakdown(allOcc.filter((o) => (family === 'all' || tagFamily(o.tag.slug, o.tag.category) === family) && inTierScope(o, activeTier)), data?.games ?? [], matchIds, names),
    [allOcc, family, activeTier, data, matchIds, names])
  const trendSlugs = useMemo(() => {
    const top = visible.slice(0, 3).map((r) => r.slug)
    return focused && !top.includes(focused.slug) ? [focused.slug, ...top.slice(0, 2)] : top
  }, [visible, focused])
  const trend = useMemo(() => teamTrend(scoped, gamesShown, trendSlugs, TREND_GAMES), [scoped, gamesShown, trendSlugs])
  const delta = trendDelta(trend)
  const phases = phaseBreakdown(scoped)
  const worstPhase = PHASES.reduce((a, b) => (phases[b] > phases[a] ? b : a), 'early')
  const fatal = scoped.filter((o) => o.tier === 'fatal').length
  const verifiedPlayers = (data?.roster?.players ?? []).filter((p) => p.puuids.length > 0).length
  // v2.0 feedback: who the Lab covers (each player's app sends their own mistakes) and why the others are absent.
  const coverage = useMemo(() => labCoverage(data?.roster?.players ?? [], data?.games ?? [], matchIds), [data, matchIds])
  const rosterSize = coverage.covered.length + coverage.absent.length
  // 11/12: the games a teammate's app detected for me (I correct or dismiss them), and the players covered only that way.
  const mineCount = useMemo(() => myDetections(data).length, [data])
  const viaTeam = useMemo(() => {
    const own = new Set((data?.games ?? []).filter((g) => matchIds.has(g.matchId) && !g.submittedBy).map((g) => g.userId))
    return new Set((data?.games ?? []).filter((g) => matchIds.has(g.matchId) && g.submittedBy && !own.has(g.userId)).map((g) => g.userId))
  }, [data, matchIds])

  // Audit v2 (10/12): from 1280 px the evolution sits under the ranking / per player and stretches to the column's foot
  // (the left card stood empty under the table); under 1280 px it stays a tab, with the detail.
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'ranking', label: t('mistakeLab.ranking.title') },
    { id: 'players', label: t('teamLab.players.title') },
    ...(mineCount > 0 ? [{ id: 'mine' as const, label: t('teamLab.mine.tab', { count: mineCount }) }] : []),
    ...(wide ? [] : [{ id: 'trend' as const, label: t('teamLab.trend.title') }, { id: 'detail' as const, label: t('mistakeLab.inspector.title') }]),
  ]
  const shownTab: Tab = wide && (tab === 'detail' || tab === 'trend') ? 'ranking' : tab
  const trendBody = trend.length < 2 ? (
    <p className="py-8 text-center text-xs text-ink-low">{t('mistakeLab.trend.notEnough')}</p>
  ) : (
    <>
      <div className={cn('min-h-0', wide ? 'flex-1' : 'h-[220px]')}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend.map((p) => ({ label: p.label, total: p.total, ...p.counts }))} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--hextech-border-dim)" />
            <XAxis dataKey="label" tick={{ fill: 'var(--hextech-text)', fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fill: 'var(--hextech-text)', fontSize: 11 }} />
            <RTooltip contentStyle={{ background: 'var(--hextech-dark)', border: '1px solid var(--hextech-border-dim)', borderRadius: 8, fontSize: 12 }} />
            <Line type="linear" dataKey="total" name={t('teamLab.trend.total')} stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 2.5 }} isAnimationActive={false} />
            {trendSlugs.map((slug, i) => (
              <Line key={slug} type="linear" dataKey={slug} name={ranking.find((x) => x.slug === slug)?.label ?? slug}
                stroke={TREND_SERIES[i] ?? TREND_SERIES[0]} strokeWidth={1.5} dot={{ r: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex shrink-0 flex-wrap gap-3 text-[11px] text-ink">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ backgroundColor: 'var(--accent)' }} />{t('teamLab.trend.total')}</span>
        {trendSlugs.map((slug, i) => (
          <span key={slug} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ backgroundColor: TREND_SERIES[i] ?? TREND_SERIES[0] }} />{ranking.find((x) => x.slug === slug)?.label ?? slug}</span>
        ))}
      </div>
      <p className="mt-2 shrink-0 text-[11px] text-ink-low">{t('teamLab.trend.hint')}</p>
    </>
  )
  const trendHead = (
    <div className="mb-2 flex shrink-0 flex-wrap items-baseline justify-between gap-2">
      <h2 id="tl-trend-title" className="t-section">{t('teamLab.trend.title')}</h2>
      <span className="text-[11px] text-ink-low">{t('teamLab.trend.mode', { count: trend.length })}</span>
    </div>
  )
  const pick = (slug: string) => { setFocus(slug); if (!wide) setTab('detail') }

  // Contre-audit N9 (10/12): when the ranking / per-player table goes on below the panel's foot, its last visible row
  // fades out (with the scrollbar) instead of being cut net; the fade leaves at the end of the list.
  const panelRef = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const checkMore = () => { const el = panelRef.current; setMore(!!el && el.scrollTop + el.clientHeight < el.scrollHeight - 4) }
  useEffect(() => {
    const el = panelRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(checkMore)
    ro.observe(el)
    for (const c of Array.from(el.children)) ro.observe(c)
    checkMore()
    return () => ro.disconnect()
  }, [shownTab, visible.length, players.length, wide])

  const inspector = focused ? (
    <TeamInspector key={focused.slug} label={focused.label} family={focused.family} occ={scoped.filter((o) => o.tag.slug === focused.slug)} tiers={tiersKnown}
      games={nGames} color={focused.color} tierCountsRow={focused.tiers} count={focused.count} />
  ) : <p className="py-8 text-center text-xs text-ink-low">{t('mistakeLab.inspector.pick')}</p>

  return (
    <div className={cn('flex h-full min-h-0 w-full flex-col gap-3', !embedded && 'py-1')}>
      {!embedded && <TeamSectionHeader title={t('teamLab.title')} subtitle={t('teamLab.subtitle', { count: TEAM_LAB_MIN_PLAYERS })} section={section} />}
      {!section.loading && !group ? <NoGroupNotice /> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label={t('mistakeLab.period')} value={String(days)} onChange={(v) => setDays(Number(v) as LabWindow)}
              options={LAB_WINDOWS.map((d) => ({ id: String(d), label: t('mistakeLab.days', { count: d }) }))} />
            <LabFilterSelect id="tl-player" label={t('teamLab.player')} value={player} onChange={setPlayer}
              options={[{ value: '', label: t('teamLab.allPlayers') }, ...authors.map((a) => ({ value: a.id, label: a.name }))]} />
            <LabFilterSelect id="tl-family" label={t('mistakeLab.families')} value={family} onChange={(v) => setFamily(v as typeof family)}
              options={(['all', ...FAMILIES] as const).map((f) => ({ value: f, label: t(`mistakeLab.family.${f}`) }))} />
            {tiersKnown && (
              <>
                <LabFilterSelect id="tl-tier" label={t('mistakeLab.tier.filter')} value={activeTier} onChange={(v) => setTier(v as TierFilter)}
                  options={[{ value: 'all', label: t('mistakeLab.tier.all') }, ...(['fatal', 'critical', 'medium', 'trivial'] as const).filter((x) => x !== 'trivial' || chipCounts.trivial > 0 || activeTier === 'trivial')
                    .map((x) => ({ value: x, label: `${t(`mistakeLab.tier.chip.${x}`)} (${chipCounts[x]})` }))]} />
                <LabFilterSelect id="tl-sort" label={t('mistakeLab.sort.label')} value={sort} onChange={(v) => setSort(v as RankSort)}
                  options={(['frequency', 'severity', 'cost'] as const).filter((k) => k !== 'cost' || costKnown)
                    .map((k) => ({ value: k, label: `${t('mistakeLab.sort.label')} : ${t(`mistakeLab.sort.${k}`)}` }))} />
              </>
            )}
          </div>

          {error ? (
            <ErrorState title={t('teamLab.error')} cause={error} onRetry={() => setReload((n) => n + 1)} />
          ) : data === null ? (
            <SkeletonKpiTiles />
          ) : !data.available ? (
            <EmptyState icon={Users} title={t('teamLab.notOpen')} description={t('teamLab.notOpenHint')} />
          ) : allOcc.length === 0 ? (
            <EmptyState icon={Tags} title={games.length ? t('teamLab.noMistakes', { count: games.length }) : t('teamLab.empty', { count: TEAM_LAB_MIN_PLAYERS })}
              description={verifiedPlayers < TEAM_LAB_MIN_PLAYERS ? t('teamLab.needVerified', { n: verifiedPlayers, count: TEAM_LAB_MIN_PLAYERS }) : t('teamLab.emptyHint', { count: TEAM_LAB_MIN_PLAYERS })} />
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                {ranking[0] ? (
                  <section aria-label={t('mistakeLab.verdict.kicker')} className="min-w-0">
                    <p className="t-meta">{t('teamLab.verdict.kicker')}</p>
                    <p className="t-section mt-0.5" style={{ fontSize: 24, lineHeight: '30px' }}>
                      {t('teamLab.verdict.line', { label: ranking[0].label, count: ranking[0].count, perGame: nf(ranking[0].count / Math.max(nGames, 1), 1) })}
                    </p>
                    <p className="mt-1 text-sm text-ink-low">
                      {t('teamLab.verdict.meta', { games: nGames, players: authors.length, total: scoped.length })}
                      {tiersKnown ? ` · ${t('mistakeLab.kpi.fatal')} ${fatal}` : ''} · {t('mistakeLab.kpi.phase')} {t(`mistakeLab.phase.${worstPhase}`)}
                    </p>
                    {coverage.absent.length > 0 && (
                      <p className="mt-1 text-xs text-ink-low" data-lab-coverage>
                        <button type="button" onClick={() => setTab('players')} className="font-semibold text-ink hover:text-ink-hi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                          {t('teamLab.coverage.line', { covered: coverage.covered.length, total: rosterSize })}
                        </button>{' '}
                        {t('teamLab.coverage.why')}
                      </p>
                    )}
                  </section>
                ) : <div />}
                {delta && (
                  <section aria-label={t('teamLab.trend.title')} className="shrink-0 text-right">
                    <p className="t-meta">{t('teamLab.delta.kicker', { count: trend.length })}</p>
                    <p className="t-key tabular-nums text-ink-hi">
                      {nf(delta.before, 1)} → <span className={delta.after < delta.before ? 'text-win' : delta.after > delta.before ? 'text-fatale' : ''}>{nf(delta.after, 1)}</span>
                      <span className="ml-1.5 text-sm font-normal text-ink-low">{t('teamLab.delta.unit')}</span>
                    </p>
                  </section>
                )}
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
                <div className="flex min-h-0 flex-col gap-3 xl:col-span-7">
                  <div role="tablist" aria-label={t('mistakeLab.tabs.label')} className="flex shrink-0 gap-1 border-b border-rule">
                    {tabs.map((x) => (
                      <button key={x.id} type="button" role="tab" id={`tl-tab-${x.id}`} aria-selected={shownTab === x.id} aria-controls="tl-tabpanel" onClick={() => setTab(x.id)}
                        className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                          shownTab === x.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                        {x.label}
                      </button>
                    ))}
                  </div>
                  <div id="tl-tabpanel" ref={panelRef} onScroll={checkMore} role="tabpanel" aria-labelledby={`tl-tab-${shownTab}`}
                    className={cn('relative min-h-0 overflow-y-auto rounded-lg', wide ? 'shrink' : 'flex-1', more && '[mask-image:linear-gradient(to_bottom,black_calc(100%-44px),transparent)]')}>
                    {shownTab === 'ranking' && (
                      <section className={cn(panel, 'p-4', !wide && 'min-h-full')}>
                        {visible.length === 0 ? (
                          <p className="py-6 text-center text-xs text-ink-low">{t('mistakeLab.ranking.none')}</p>
                        ) : (
                          <TooltipProvider delayDuration={150}>
                            <DataTable>
                              <caption className="sr-only">{t('mistakeLab.ranking.title')}</caption>
                              <thead><tr>
                                <Th>{t('mistakeLab.verdict.colError')}</Th>
                                <Th>{t('mistakeLab.verdict.colN')}</Th>
                                <Th align="right">{t('teamLab.colPerGame')}</Th>
                                {costKnown && <Th align="right"><ColHelp label={t('mistakeLab.verdict.colGold')} text={t('mistakeLab.verdict.goldHelp')} /></Th>}
                                <Th align="right"><ColHelp label={t('teamLab.colCost')} text={t('teamLab.costHelp')} /></Th>
                              </tr></thead>
                              <tbody>
                                {visible.map((r) => <RankRow key={r.tagId} row={r} games={nGames} max={maxCount} tiers={tiersKnown} costKnown={costKnown} active={focused?.slug === r.slug} onClick={() => pick(r.slug)} />)}
                              </tbody>
                            </DataTable>
                          </TooltipProvider>
                        )}
                        {tiersKnown && <div className="mt-3"><TierLegend color="var(--text-hi)" showTrivial={chipCounts.trivial > 0 || activeTier === 'trivial'} /></div>}
                        <p className="mt-2 text-[11px] text-ink-low">{t('teamLab.ranking.legend', { count: TEAM_LAB_MIN_PLAYERS })}</p>
                      </section>
                    )}
                    {shownTab === 'players' && (
                      <PlayersPanel fill={!wide} viaTeam={viaTeam} absent={player ? [] : coverage.absent} rows={player ? players.filter((r) => r.userId === player) : players} slugs={visible.slice(0, tagCols).map((r) => ({ slug: r.slug, label: r.label }))}
                        focus={focused?.slug ?? null} onPick={pick} onPlayer={(id) => setPlayer(id === player ? '' : id)} picked={player} />
                    )}
                    {shownTab === 'mine' && group && data && (
                      <MyDetectionsPanel groupId={group.id} data={data} names={names} fill={!wide} onChanged={() => setReload((n) => n + 1)} />
                    )}
                    {shownTab === 'trend' && (
                      <section className={cn(panel, 'min-h-full p-4')} aria-labelledby="tl-trend-title">
                        {trendHead}
                        {trendBody}
                      </section>
                    )}
                    {shownTab === 'detail' && <section className={cn(panel, 'min-h-full space-y-4 p-4')} aria-label={t('mistakeLab.inspector.title')}>{inspector}</section>}
                  </div>
                  {wide && (
                    <section className={cn(panel, 'flex min-h-[16rem] flex-1 flex-col p-4')} aria-labelledby="tl-trend-title">
                      {trendHead}
                      {trendBody}
                    </section>
                  )}
                </div>
                {wide && (
                  <aside className={cn(panel, 'relative min-h-0 space-y-4 overflow-y-auto p-4 xl:col-span-5')} aria-label={t('mistakeLab.inspector.title')}>
                    {inspector}
                  </aside>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

/** Per player: team games, mistakes per game, their most frequent mistake, and their count on the team's top mistakes. */
function PlayersPanel({ rows, absent, viaTeam, slugs, focus, onPick, onPlayer, picked, fill }: {
  /** 11/12: the players whose lines all come from a teammate's app (they do not run Ascend, or not on these games). */
  viaTeam: ReadonlySet<string>
  /** Under 1280 px the panel fills its tab. */
  fill: boolean
  /** v2.0 feedback: the roster players the Lab does not cover, each with the reason. */
  absent: ReturnType<typeof labCoverage>['absent']
  rows: PlayerLabRow[]
  slugs: Array<{ slug: string; label: string }>
  focus: string | null
  onPick: (slug: string) => void
  onPlayer: (userId: string) => void
  picked: string
}) {
  const { t } = useTranslation()
  const maxPer = Math.max(0.1, ...rows.map((r) => r.perGame))
  return (
    <section className={cn(panel, 'p-4', fill && 'min-h-full')}>
      <DataTable>
        <caption className="sr-only">{t('teamLab.players.title')}</caption>
        <thead><tr>
          <Th>{t('teamLab.player')}</Th>
          <Th align="right">{t('teamLab.players.games')}</Th>
          <Th>{t('teamLab.colPerGame')}</Th>
          <Th>{t('teamLab.players.top')}</Th>
          {slugs.map((s) => (
            <Th key={s.slug} align="right">
              <button type="button" onClick={() => onPick(s.slug)} title={s.label}
                className={cn('max-w-[7.5rem] text-right leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', focus === s.slug && 'text-ink-hi underline')}>{s.label}</button>
            </Th>
          ))}
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <Tr key={r.userId} selected={picked === r.userId}>
              <Td strong>
                <button type="button" onClick={() => onPlayer(r.userId)} aria-pressed={picked === r.userId} className="whitespace-nowrap text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{r.name}</button>
                {viaTeam.has(r.userId) && <span className="ml-1.5 whitespace-nowrap text-[11px] font-normal text-ink-low" title={t('teamLab.coverage.viaTeamHint')} data-lab-via-team>{t('teamLab.coverage.viaTeam')}</span>}
              </Td>
              <Td numeric>{r.games}</Td>
              <Td>
                <span className="flex items-center gap-2">
                  <span className="flex w-12 shrink-0 items-center">
                    <span className="h-3 rounded-sm bg-ink-hi" style={{ width: `${Math.max(4, (r.perGame / maxPer) * 100)}%` }} aria-hidden />
                  </span>
                  <span className="w-8 shrink-0 text-right font-semibold tabular-nums text-ink-hi">{nf(r.perGame, 1)}</span>
                </span>
              </Td>
              <Td>
                {r.topSlug ? (
                  <button type="button" onClick={() => onPick(r.topSlug!)} className="max-w-[13rem] text-left leading-tight text-ink-hi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    {t(`microReview.tag.${r.topSlug}`, { defaultValue: r.topLabel ?? r.topSlug })} <span className="whitespace-nowrap text-ink-low">×{r.topCount}</span>
                  </button>
                ) : <span className="text-ink-low">—</span>}
              </Td>
              {slugs.map((s) => <Td key={s.slug} numeric className={r.bySlug[s.slug] ? 'text-ink-hi' : 'text-ink-low'}>{r.bySlug[s.slug] ?? 0}</Td>)}
            </Tr>
          ))}
          {absent.map((a) => (
            <tr key={a.key} className="border-t border-rule" data-lab-absent={a.why}>
              <td className="whitespace-nowrap px-3 py-2 text-ink-low">{a.name}</td>
              <td colSpan={3 + slugs.length} className="px-3 py-2 text-xs text-ink-low">{t(`teamLab.coverage.${a.why}`)}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <p className="mt-2 text-[11px] text-ink-low">{t('teamLab.players.legend')}</p>
    </section>
  )
}

function TeamInspector({ label, family, occ, tiers, games, color, tierCountsRow, count }: {
  label: string
  family: MistakeFamily
  occ: TeamOccurrence[]
  tiers: boolean
  games: number
  color: string
  tierCountsRow: ReturnType<typeof tierCounts>
  count: number
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [showAll, setShowAll] = useState(false)
  const phases = phaseBreakdown(occ)
  const total = Math.max(occ.length, 1)
  const byPlayer = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>()
    for (const o of occ) m.set(o.player.userId, { name: o.player.name, n: (m.get(o.player.userId)?.n ?? 0) + 1 })
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  }, [occ])
  const maxN = Math.max(1, ...byPlayer.map((p) => p.n))
  const moments = latestMoments(occ, occ[0]?.tag.slug ?? '', Infinity) as TeamOccurrence[]
  const shown = showAll ? moments : moments.slice(0, MOMENTS_COLLAPSED)
  const gamesWith = new Set(occ.map((o) => o.matchId)).size
  return (
    <>
      <div>
        <span className="text-xs font-medium text-ink-low">{t(`mistakeLab.family.${family}`)}</span>
        <h2 className="mt-0.5 text-lg font-bold text-ink-hi">{label}</h2>
        <p className="mt-1 text-xs text-ink">{t('teamLab.inspector.summary', { count, games: gamesWith, total: games })}</p>
        {tiers && <div className="mt-2"><TierBar counts={tierCountsRow} color={color} height={12} label={barLabel(count, tierCountsRow, t)} /></div>}
      </div>

      <div>
        <h3 className="mb-2 text-base font-semibold text-ink-hi">{t('teamLab.inspector.who')}</h3>
        <ul className="space-y-1.5">
          {byPlayer.map((p) => (
            <li key={p.name} className="flex items-center gap-2 text-[13px]">
              <span className="w-24 shrink-0 truncate text-ink-hi" title={p.name}>{p.name}</span>
              <span className="flex flex-1 items-center"><span className="h-2.5 rounded-sm bg-ink-hi" style={{ width: `${Math.max(4, (p.n / maxN) * 100)}%` }} aria-hidden /></span>
              <span className="w-8 shrink-0 text-right font-semibold tabular-nums text-ink-hi">{p.n}</span>
            </li>
          ))}
        </ul>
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
      </div>

      <div>
        <h3 className="mb-2 text-base font-semibold text-ink-hi">{t('mistakeLab.inspector.moments')}</h3>
        <ul className="divide-y divide-rule rounded-lg border border-rule">
          {shown.map((o) => (
            <li key={o.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-11 shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-ink-hi">{fmtClock(o.gameTimeSec)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-ink-hi">
                  <span className="font-semibold">{o.player.name}</span> · {championLabel(o.game.champion)}
                  <span className={cn('ml-1.5 text-[10px] font-semibold', o.game.win ? 'text-win' : 'text-fatale')}>{o.game.win ? t('mistakeLab.win') : t('mistakeLab.loss')}</span>
                </span>
                <span className="block truncate text-[10px] text-ink-low">{fmtDate(o.game.gameEndAt)}</span>
                {/* Cyber 11/12 (confidentialité): a mistake a teammate's app detected is marked as such. */}
                {o.detectedBy && <span className="block truncate text-[10px] text-ink-low" title={t('teamLab.coverage.viaTeamHint')} data-lab-detected-by>{t('teamLab.detectedBy', { name: o.detectedBy })}</span>}
                {tiers && <span className="mt-1 block"><TierPill o={o} color={color} /></span>}
              </span>
              <ReplayButton o={o} onLocal={(rid) => navigate(`/record/${rid}?at=${mistakePlayFromSec({ gameTimeSec: o.gameTimeSec, tagSlug: o.tag.slug, autoDetected: o.autoDetected })}`)} />
            </li>
          ))}
        </ul>
        {moments.length > MOMENTS_COLLAPSED && (
          <Button type="button" size="sm" variant="outline" className="mt-2 w-full" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? t('mistakeLab.inspector.showLess') : t('mistakeLab.inspector.showAll', { count: moments.length })}
          </Button>
        )}
      </div>
    </>
  )
}

/** Rewatch: my own video on this PC, the YouTube video the staff may open, or where the video is. */
function ReplayButton({ o, onLocal }: { o: TeamOccurrence; onLocal: (recordingId: string) => void }) {
  const { t } = useTranslation()
  if (o.replay.kind === 'local') {
    const rid = o.replay.recordingId
    return (
      <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1 text-[11px]" onClick={() => onLocal(rid)}>
        <Play className="h-3 w-3" aria-hidden />{t('mistakeLab.inspector.replay')}
      </Button>
    )
  }
  if (o.replay.kind === 'youtube') {
    return (
      <a href={o.replay.url} target="_blank" rel="noopener noreferrer"
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-rule-strong px-3 text-[11px] font-medium text-ink-hi hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <ExternalLink className="h-3 w-3" aria-hidden />{t('teamLab.inspector.youtube')}
      </a>
    )
  }
  return (
    <span className="max-w-[7.5rem] shrink-0 text-right text-[10px] text-ink-low">
      {o.replay.kind === 'elsewhere' ? t('teamLab.inspector.videoAt', { name: o.player.name }) : t('mistakeLab.inspector.noVod')}
    </span>
  )
}

export default TeamMistakeLabPage
