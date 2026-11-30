import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ScoreBand } from '@/components/ui/score-band'
import { AnnotatedLine } from '@/components/ui/annotated-line'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { MiniTimeline } from '@/components/ui/mini-timeline'
import { ChampName } from '@/components/ChampName'
import { SEVERITY_ORDER } from '@/lib/severity'
import { rankMistakes } from '@/lib/mistakeInsights'
import { currentReference } from '@/lib/rankReference'
import { GoldCurve } from '@/components/ui/gold-curve'
import { useMomentRows } from '@/hooks/useGameMoments'
import { formatGold, topMoments } from '@/lib/momentView'
import { Sparkline } from '@/components/ui/sparkline'
import { FirstRunDashboard } from './FirstRunDashboard'
import { PartialBadge, PartialNote } from '@/components/ui/partial-badge'
import { useProgress } from '@/hooks/useProgress'
import { formatIndicator, trendWord } from '@/lib/progressView'
import { useUserStore } from '@/store/useUserStore'
import { useSessionStore } from '@/store/useSessionStore'
import { useGameStore } from '@/store/useGameStore'
import { CoachingPatternCard } from '@/components/Coaching/CoachingPatternCard'
import { ReassessmentBanner } from '@/components/Coaching/ReassessmentBanner'
import { AssistantCard } from '@/components/Assistant/AssistantCard'
import { WeeklyCodex } from '@/components/MicroReview/WeeklyCodex'
import { ProgressChart } from '@/components/Charts/ProgressChart'
import { FundamentalsRadarChart } from '@/components/Charts/FundamentalsRadarChart'
import { buildFundamentalsRadar, overallRadarScore, radarAxesForRole } from '@/lib/fundamentalsRadarCore'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import {
  ChevronRight,
  TrendingUp,
  Loader2,
} from 'lucide-react'
import type { MistakeTopTagEntry } from '@/lib/ipc'
import { useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel } from '@/lib/fundamentals'
import { useTranslation } from 'react-i18next'
import { MyTeamCard } from '@/components/team/MyTeamCard'
import { formatGameTime, cn } from '@/lib/utils'
import { wrText } from '@/lib/winrate'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { SNAPSHOTS_KEY, fetchSnapshots } from '@/lib/pageQueries'
import { nf, appLocale } from '@/lib/format'

const NO_GAMES: RecentGame[] = []
const NO_ROWS: any[] = []

/** « Dernière partie » comes from the Riot list, which knows nothing of sessions: the local history flags the games
 * played outside one (offSession, contract account-region.md), matched by matchId. */
async function loadDashboardRecentGames(): Promise<RecentGame[]> {
  const [games, local] = await Promise.all([
    window.api.getMatchHistoryWithStatus(10),
    window.api.getGameHistory(10).catch(() => [] as any[]),
  ])
  const off = new Set(((local ?? []) as any[]).filter((g) => g?.offSession).map((g) => g.matchId))
  const localId = new Map(((local ?? []) as any[]).map((g) => [g.matchId, g.id ?? g.gameId]))
  return ((games ?? []) as any[]).map((g) => ({ ...g, offSession: off.has(g.matchId), localId: localId.get(g.matchId) as string | undefined }))
}

interface RecentGame {
  /** The local game row (for its mistakes), when the history knows it. */
  localId?: string
  /** Played outside a session (decision of 20/11/2026): from getGameHistory's `offSession`, matched by matchId. */
  offSession?: boolean
  matchId: string
  champion: string
  opponentChampion: string | null
  role: string
  kills: number
  deaths: number
  assists: number
  cs: number
  visionScore: number
  duration: number
  win: boolean
  gameEndAt: string
  reviewStatus?: 'pending' | 'to_be_reviewed' | 'reviewed'
}

/** Shared panel chrome — translucent so the user's background (Settings →
 *  Appearance) shows through, with the theme's own border token. */
export const panelClass = 'rounded-lg bg-surface'

/** `space-y-6` between the cards of a column. */
const COLUMN_GAP_PX = 24
/** Any of these means the user is reading: the balanced card stops moving. */
const READING_EVENTS = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const

/**
 * Column for the card that reads well on either side (the coaching patterns).
 * The two stacks' heights depend on the data: a running session adds a chart
 * on the left, the weekly Assistant card on the right is long or absent. The
 * card goes where the two columns end closest to each other, so neither side
 * ends on a large void while the other one needs a scroll.
 *
 * Measured while the dashboard's cards arrive (each loads on its own, the page
 * is moving anyway), then fixed for good at the user's first scroll, click or
 * key press, or 4 s after the last change: the card never moves under the
 * user's eyes. Stacked columns (narrow window) keep the default.
 */
function useBalancedSide(
  left: RefObject<HTMLElement>,
  right: RefObject<HTMLElement>,
  card: RefObject<HTMLElement>,
  ready: boolean,
): 'left' | 'right' {
  const [side, setSide] = useState<'left' | 'right'>('left')
  useEffect(() => {
    const l = left.current
    const r = right.current
    if (!ready || !l || !r || typeof ResizeObserver === 'undefined') return
    let done = false
    let settle: ReturnType<typeof setTimeout> | undefined
    const measure = () => {
      if (l.offsetTop !== r.offsetTop) return // one column under the other
      const c = card.current
      const cardSpace = c && c.offsetHeight > 0 ? c.offsetHeight + COLUMN_GAP_PX : 0
      const inLeft = !!c && l.contains(c)
      const leftBase = l.offsetHeight - (inLeft ? cardSpace : 0)
      const rightBase = r.offsetHeight - (inLeft ? 0 : cardSpace)
      setSide(leftBase <= rightBase ? 'left' : 'right')
      clearTimeout(settle)
      settle = setTimeout(stop, 4000)
    }
    const observer = new ResizeObserver(measure)
    const stop = () => {
      if (done) return
      done = true
      observer.disconnect()
      clearTimeout(settle)
      for (const e of READING_EVENTS) window.removeEventListener(e, stop, true)
    }
    observer.observe(l)
    observer.observe(r)
    for (const e of READING_EVENTS) window.addEventListener(e, stop, true)
    return stop
  }, [left, right, card, ready])
  return side
}

export function DashboardPage() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const activeSession = useSessionStore((s) => s.activeSession)
  const loadActiveSession = useSessionStore((s) => s.loadActiveSession)
  const stats = useGameStore((s) => s.stats)
  const loadStats = useGameStore((s) => s.loadStats)
  const progressData = useGameStore((s) => s.progressData)
  const loadProgressData = useGameStore((s) => s.loadProgressData)
  const navigate = useNavigate()
  const allFundamentals = useLocalizedFundamentalList()
  // Cached (useCachedQuery): back on the dashboard, the last data shows at once and refreshes behind.
  const recentQuery = useCachedQuery<RecentGame[]>('games:dashboard-recent', loadDashboardRecentGames)
  const recentGames = recentQuery.data ?? NO_GAMES
  const { data: snapshots = NO_ROWS } = useCachedQuery<any[]>(SNAPSHOTS_KEY, fetchSnapshots)
  const leftColumn = useRef<HTMLDivElement>(null)
  const rightColumn = useRef<HTMLDivElement>(null)
  const patternsBox = useRef<HTMLDivElement>(null)
  const patternsSide = useBalancedSide(leftColumn, rightColumn, patternsBox, !!user)

  useEffect(() => {
    loadActiveSession()
    loadStats()
    loadProgressData()
  }, [loadActiveSession, loadStats, loadProgressData])

  if (!user) return null
  // Before the first game (Lot 8, mock-up 32): the three-step frame, until a game exists.
  if (recentQuery.data !== undefined && recentQuery.data.length === 0 && stats !== null && stats.totalGames === 0 && !activeSession) return <FirstRunDashboard name={user.displayName || user.summonerName} />

  const sessionObjectiveIds: string[] = (() => {
    if (!activeSession) return []
    try { return JSON.parse(activeSession.objectiveIds) } catch { return [activeSession.objectiveId] }
  })()
  const objectiveName = sessionObjectiveIds
    .map((id: string) => findFundamentalLabel(id, allFundamentals))
    .join(', ')
  const sessionProgressData = progressData.filter((d) => sessionObjectiveIds.includes(d.fundamentalId))

  const statDiffs = computeStatDiffs(snapshots)
  const lastGame = recentGames[0] ?? null
  const form = summarizeForm(recentGames)
  const winrate = stats && stats.totalGames > 0 ? Math.round((stats.wins / stats.totalGames) * 100) : null
  const formDelta = winrate !== null && form ? form.winrate - winrate : null

  return (
    <div className="space-y-6 animate-fade-in">
      {/* ── Header ── */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="t-page">{t('dashboard.title')}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink">
            <span>{t('dashboard.welcome')} <strong className="font-semibold text-ink-hi">{user.displayName || user.summonerName}</strong></span>
            {user.streakDays > 0 && <span className="text-ink-low">· {t('dashboard.header.streak', { count: user.streakDays })}</span>}
            {form && (
              <span className="text-ink-low">
                · {t('dashboard.header.formLine', { count: form.games })}{' '}
                <span className={cn('font-semibold tabular-nums', wrText(form.winrate, form.games))}>{form.winrate}% {t('dashboard.header.winrateShort')}</span>
                {formDelta !== null && formDelta !== 0 && <> ({formDelta > 0 ? '+' : ''}{formDelta} {t('dashboard.header.vsOverall')})</>}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {form && <FormStrip games={recentGames} />}
          {user.mainRole && <span className="text-sm text-ink">{t('dashboard.header.mainRole')} <strong className="font-semibold text-ink-hi">{user.mainRole}</strong></span>}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* ── Left column ── */}
        <div ref={leftColumn} className="space-y-6 xl:col-span-8">
          <SessionHero
            active={!!activeSession}
            objectiveName={objectiveName}
            gamesCount={activeSession?.games.length ?? 0}
            onStart={() => navigate('/session')}
            onContinue={() => navigate('/review')}
            onProgress={() => navigate('/analytics')}
          />

          {lastGame && <LastGameCard game={lastGame} onViewDetails={() => navigate(`/stats/${lastGame.matchId}`)} onReview={() => navigate('/review')} />}

          {/* In the left column (not full-width below the grid): the right
              column is usually the taller one, and this card fills the gap. */}
          <MistakeFrequencyCard onViewAll={() => navigate('/stats/mistakes')} />
          <RecentGames games={recentGames} onOpen={(g) => navigate(`/stats/${g.matchId}`)} />

          <ReassessmentBanner />

          {sessionObjectiveIds.length > 0 && (
            <section aria-label={t('dashboard.sessionProgress.title')}>
              <h2 className="t-section mb-2">{t('dashboard.sessionProgress.title')}</h2>
              {sessionProgressData.length > 0 ? (
                <ProgressChart data={sessionProgressData} fundamentalIds={sessionObjectiveIds} />
              ) : (
                <p className="py-6 text-center text-sm text-hextech-text-dim">{t('dashboard.sessionProgress.noData')}</p>
              )}
            </section>
          )}

          {stats && stats.totalGames > 0 && (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-rule pb-4 lg:grid-cols-4">
              <Figure label={t('dashboard.kpi.volume')} value={stats.totalGames.toString()} foot={<><span className="text-win">{stats.wins} {t('dashboard.kpi.winShort')}</span> · <span className="text-fatale">{stats.losses} {t('dashboard.kpi.lossShort')}</span></>} />
              <Figure label={t('dashboard.stats.winRate')} value={`${winrate}%`} foot={form ? t('dashboard.kpi.lastN', { count: form.games, wr: form.winrate }) : undefined} />
              <Figure label={t('dashboard.stats.avgKda')} value={nf(stats.avgKDA, 2)} foot={form ? `${nf(form.k, 1)} / ${nf(form.d, 1)} / ${nf(form.a, 1)}` : undefined} />
              <Figure label={t('dashboard.stats.objSuccess')} value={`${stats.objectiveSuccessRate}%`} foot={t('dashboard.kpi.objHint')} />
            </dl>
          )}

          {statDiffs.length >= 2 && <StatDiffsCard diffs={statDiffs} onViewAll={() => navigate('/stats')} />}

          {/* The patterns go to whichever column ends first (useBalancedSide):
              stuck under the Assistant card, they took a scroll past an empty
              left column. `empty:hidden`: no gap while the card has nothing. */}
          {patternsSide === 'left' && <div ref={patternsBox} className="empty:hidden"><CoachingPatternCard /></div>}
        </div>

        {/* ── Right column ── (level and XP live in the sidebar: no card here) */}
        <div ref={rightColumn} className="space-y-6 xl:col-span-4">
          {/* § 18.5: what the team gives me (next event, coach's plan, goals, verdicts, tasks). */}
          <MyTeamCard />
          <ProgressBlock />
          <FundamentalsRadarCard role={user.mainRole} />
          <AssistantCard moment="weekly" footer={<WeeklyCodex role={user.mainRole} />} />
          {patternsSide === 'right' && <div ref={patternsBox} className="empty:hidden"><CoachingPatternCard /></div>}
        </div>
      </div>

    </div>
  )
}

/** « Dernières parties »: result, champion, K/D/A, length, age, and the game's moments on the mini timeline. */
function RecentGames({ games, onOpen }: { games: RecentGame[]; onOpen: (g: RecentGame) => void }) {
  const { t } = useTranslation()
  const list = games.slice(1, 6)
  if (list.length === 0) return null
  return (
    <section aria-label={t('dashboard.recent.title')}>
      <h2 className="t-section mb-2">{t('dashboard.recent.title')}</h2>
      <DataTable>
        <tbody>
          {list.map((g) => <RecentRow key={g.matchId} g={g} onOpen={() => onOpen(g)} />)}
        </tbody>
      </DataTable>
    </section>
  )
}

function RecentRow({ g, onOpen }: { g: RecentGame; onOpen: () => void }) {
  const { t } = useTranslation()
  const { rows, block } = useMomentRows(g.localId, t)
  return (
    <Tr className="cursor-pointer" onClick={onOpen}>
      <Td className="w-8"><span className={cn('text-sm font-bold', g.win ? 'text-win' : 'text-fatale')} title={g.win ? t('scoreBand.win') : t('scoreBand.loss')}>{g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span></Td>
      <Td strong><ChampName id={g.champion} /></Td>
      <Td numeric>{g.kills}/{g.deaths}/{g.assists}</Td>
      <Td numeric>{formatGameTime(g.duration)}</Td>
      <Td className="text-ink-low">{timeAgo(g.gameEndAt, t)}</Td>
      <Td><MiniTimeline durationSec={g.duration} curve={block?.goldCurve} moments={rows.map((r) => ({ t: r.tSec, level: r.level, label: r.label }))} /></Td>
    </Tr>
  )
}

/* ─── Header pieces ─── */

function summarizeForm(games: RecentGame[]) {
  if (games.length === 0) return null
  const n = games.length
  const wins = games.filter((g) => g.win).length
  return {
    games: n,
    winrate: Math.round((wins / n) * 100),
    k: games.reduce((s, g) => s + g.kills, 0) / n,
    d: games.reduce((s, g) => s + g.deaths, 0) / n,
    a: games.reduce((s, g) => s + g.assists, 0) / n,
  }
}

/** Last-N results, oldest → newest, as small V / D letters (the letter doubles the colour). */
function FormStrip({ games }: { games: RecentGame[] }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-2 text-xs text-ink-low" title={t('dashboard.header.formTitle')}>
      <span>{t('dashboard.header.form')}</span>
      <div className="flex gap-0.5">
        {[...games].reverse().map((g) => (
          <span key={g.matchId} className={cn('w-3 text-center text-xs font-bold', g.win ? 'text-win' : 'text-fatale')}>{g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span>
        ))}
      </div>
    </div>
  )
}

/* ─── Session hero ─── */

function SessionHero({ active, objectiveName, gamesCount, onStart, onContinue, onProgress }: {
  active: boolean
  objectiveName: string
  gamesCount: number
  onStart: () => void
  onContinue: () => void
  onProgress: () => void
}) {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col justify-between gap-3 border-b border-rule pb-5 md:flex-row md:items-center" aria-label={t('dashboard.hero.badge')}>
      <div className="min-w-0">
        <h2 className="t-section">{active ? objectiveName : t('dashboard.noSession.title')}</h2>
        <p className="mt-0.5 text-sm text-ink">{active ? t('dashboard.activeSession.game', { count: gamesCount }) : t('dashboard.hero.desc')}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        {active ? (
          <>
            <Button onClick={onContinue}>{t('dashboard.activeSession.continueButton')}</Button>
            <Button variant="outline" onClick={onProgress}>{t('dashboard.viewProgress')}</Button>
          </>
        ) : (
          <Button onClick={onStart}>{t('dashboard.noSession.button')}</Button>
        )}
      </div>
    </section>
  )
}

const severityRank = (l: (typeof SEVERITY_ORDER)[number] | string) => 4 - SEVERITY_ORDER.indexOf(l as (typeof SEVERITY_ORDER)[number])

/** One key figure: a label, the number in Condensed, a foot line. */
function Figure({ label, value, foot }: { label: string; value: string; foot?: ReactNode }) {
  return (
    <div>
      <dt className="t-meta">{label}</dt>
      <dd className="t-key tabular-nums">{value}</dd>
      {foot && <p className="text-xs text-ink-low">{foot}</p>}
    </div>
  )
}

/* ─── KPI card ─── */

/**
 * "Empreinte des fondamentaux" — compares the user's recent form (avg of
 * the last 15 games) against their longer snapshot (avg of the last 40
 * games), across the 9 KPIs of the reference design. Desktop-only (needs
 * the local Riot fetch pipeline), loads on its own so a slow Riot API
 * round-trip never blocks the rest of the dashboard.
 */
function FundamentalsRadarCard({ role }: { role: string | null }) {
  const { t } = useTranslation()
  const radar = useCachedQuery<{ recent: any; recentGameCount: number; snapshot: any; snapshotGameCount: number } | null>(
    'games:radar', () => window.api.getFundamentalsRadar(),
  )
  const data = radar.error ? null : radar.data
  const [showModal, setShowModal] = useState(false)


  if (data === undefined) {
    return (
      // About the loaded card's height: the column below does not jump when
      // the Riot round-trip ends.
      <section className="flex min-h-[22rem] items-center gap-2 border-t border-rule p-2 text-sm text-ink-low">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t('dashboard.radar.loading')}
      </section>
    )
  }
  if (!data) return null

  const reference = currentReference()
  const points = buildFundamentalsRadar(data.recent, data.snapshot, radarAxesForRole(role), reference ? { table: reference, role } : null)
    .map((p) => ({ ...p, label: t(`dashboard.radar.axis.${p.key}`, { defaultValue: p.label }) }))
  const score = overallRadarScore(points)

  const ranked = points.filter((p) => p.recentScore != null).sort((x, y) => (x.recentScore ?? 0) - (y.recentScore ?? 0))
  const weakest = ranked[0] ?? null

  return (
    <>
      <section className="space-y-3 border-t border-rule pt-4" aria-label={t('dashboard.radar.title')}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="t-section">{t('dashboard.radar.title')}</h2>
          {score !== null && <span className="text-xs text-ink-low">{t('dashboard.radar.score', { score })}</span>}
        </div>
        {reference && points.some((p) => p.scale === 'percentile') && <p className="text-xs text-ink-low" title={t('refonte.reference.help')}>{t('dashboard.radar.percentileOf', { label: t(`refonte.reference.${reference.source}`) })}</p>}
        <FundamentalsRadarChart points={points} />
        {/* The exact values, not just the shape. */}
        <ul className="text-[13px] font-medium">
          {points.map((p) => (
            <li key={p.key} className="flex items-baseline justify-between gap-3 py-0.5">
              <span className="text-ink">{p.label}</span>
              <span className={cn('tabular-nums', weakest && p.key === weakest.key ? 'text-grave' : 'text-ink-hi')}>{p.recentScore ?? '—'}</span>
            </li>
          ))}
        </ul>
        {weakest && <p className="text-xs text-ink-low">{t('dashboard.radar.weakest', { axis: weakest.label, score: weakest.recentScore })}</p>}
        <div className="flex items-center gap-4 text-xs text-ink-low">
          <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-ink-hi" />{t('dashboard.radar.recentLabel', { count: data.recentGameCount })}</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-0 w-4 border-t border-dashed border-field" />{t('dashboard.radar.snapshotLabel', { count: data.snapshotGameCount })}</span>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="text-sm font-medium text-ink hover:text-ink-hi hover:underline">{t('dashboard.radar.fullBreakdown')}</button>
      </section>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('dashboard.radar.modalTitle')}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {points.map((p) => {
              const diff = p.recentScore != null && p.snapshotScore != null ? p.recentScore - p.snapshotScore : null
              return (
                <div key={p.key} className="rounded-lg border border-hextech-border-dim bg-hextech-elevated p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-hextech-text-bright">{p.label}</span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-hextech-text-dim">
                        {fmtNum(p.snapshotRaw)}{p.unit} → <span className="text-hextech-text-bright">{fmtNum(p.recentRaw)}{p.unit}</span>
                      </span>
                      {diff !== null && (
                        <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold', diff >= 0 ? 'bg-hextech-green/15 text-hextech-green' : 'bg-hextech-red/15 text-hextech-red')}>
                          {diff >= 0 ? `+${diff}` : diff} pts
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-hextech-elevated">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-slate-500/40" style={{ width: `${p.snapshotScore ?? 0}%` }} />
                    <div
                      className={cn('absolute inset-y-0 left-0 rounded-full', (p.recentScore ?? 0) >= 75 ? 'bg-hextech-green' : (p.recentScore ?? 0) >= 50 ? 'bg-hextech-gold' : 'bg-hextech-red')}
                      style={{ width: `${p.recentScore ?? 0}%`, opacity: 0.9 }}
                    />
                  </div>
                  {p.recentParts && (
                    <p className="mt-1.5 font-mono text-[10px] text-hextech-text-dim">
                      {p.recentParts
                        .map((part) => `${t(`dashboard.radar.parts.${part.key}`)} ${fmtNum(Math.round(part.value))}${part.weight === 1 ? '' : ` × ${nf(part.weight)}`}`)
                        .join(' + ')}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          <DialogFooter>
            <Button onClick={() => setShowModal(false)}>{t('common.close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function fmtNum(v: number | null): string {
  // Large values (gold, XP) read better as whole numbers: 6 277 g, not 6 277.4.
  return v != null ? v.toLocaleString(appLocale(), { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }) : '—'
}

function MistakeFrequencyCard({ onViewAll }: { onViewAll: () => void }) {
  const { t } = useTranslation()
  const { data: rows } = useCachedQuery<MistakeTopTagEntry[]>('games:mistake-top-7d', () => window.api.getMistakeTopTags({ days: 7 }))
  const progress = useProgress({}).data ?? null
  const tracked = progress?.mistakes.filter((m) => m.games > 0).slice(0, 5) ?? []
  // Mean gold cost per mistake (Engine's contract): from the Lab's occurrences, by tag.
  const occ = useCachedQuery<Awaited<ReturnType<typeof window.api.getMistakeOccurrences>>>('games:occ-30', () => window.api.getMistakeOccurrences({ days: 30 })).data
  const costBySlug = new Map((occ ? rankMistakes(occ, 'all') : []).map((r) => [r.slug, r.avgGold]))
  const costKnown = tracked.some((m) => costBySlug.get(m.tagSlug) != null)
  const top = (rows ?? []).slice(0, 5)
  if (tracked.length === 0 && top.length === 0) return null

  return (
    <section aria-label={t('dashboard.mistakes.title')}>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="t-section">{tracked.length > 0 ? t('dashboard.mistakes.recurring') : t('dashboard.mistakes.title')}
          {progress && tracked.length > 0 && <span className="ml-3 text-sm font-normal text-ink-low">{t('dashboard.mistakes.lastN', { count: progress.window })}</span>}</h2>
        <button type="button" onClick={onViewAll} className="text-sm font-medium text-ink hover:text-ink-hi hover:underline">{t('dashboard.mistakes.viewAll')}</button>
      </div>
      <DataTable>
        {tracked.length > 0 ? (
          <>
            <thead><tr><Th>{t('dashboard.mistakes.error')}</Th><Th align="right">{t('dashboard.mistakes.games')}</Th><Th align="right">{t('dashboard.mistakes.perGame')}</Th><Th align="right">{t('dashboard.mistakes.base')}</Th>{costKnown && <Th align="right">{t('dashboard.mistakes.cost')}</Th>}<Th>{t('dashboard.mistakes.trend')}</Th></tr></thead>
            <tbody>
              {tracked.map((m) => {
                const w = trendWord(m.trend)
                return (
                  <Tr key={m.tagSlug}>
                    <Td strong>{m.label}</Td>
                    <Td numeric>{m.gamesWith} / {m.games}</Td>
                    <Td numeric strong>{m.perGame != null ? nf(m.perGame, 1) : '—'}</Td>
                    <Td numeric>{m.trend.previous != null ? nf(m.trend.previous, 1) : '—'}</Td>
                    {costKnown && <Td numeric strong>{costBySlug.get(m.tagSlug) != null ? formatGold(-(costBySlug.get(m.tagSlug) as number)) : '—'}</Td>}
                    <Td><span className="flex items-center gap-3"><Sparkline series={m.series} />{w ? <span className={cn('text-[13px] font-medium', w.tone === 'win' ? 'text-win' : w.tone === 'grave' ? 'text-grave' : 'text-ink')}>{t(`dashboard.mistakes.trendWord.${w.key}`)}</span> : <span className="text-xs text-ink-low">—</span>}</span></Td>
                  </Tr>
                )
              })}
            </tbody>
          </>
        ) : (
          <>
            <thead><tr><Th>{t('dashboard.mistakes.error')}</Th><Th align="right">{t('dashboard.mistakes.count')}</Th></tr></thead>
            <tbody>
              {top.map((entry) => (<Tr key={entry.tag.id}><Td strong>{entry.tag.label}</Td><Td numeric strong>{entry.count}</Td></Tr>))}
            </tbody>
          </>
        )}
      </DataTable>
    </section>
  )
}

/** « Progrès » (right column): the best mistake going down, and the weekly review streak. */
function ProgressBlock() {
  const { t } = useTranslation()
  const progress = useProgress({}).data ?? null
  const streak = useCachedQuery<{ weeks: number; minPerWeek: number; thisWeek: number } | null>('games:review-streak', async () => (window.api.reviewStreakGet ? await window.api.reviewStreakGet() : null)).data ?? null
  const better = (progress?.mistakes ?? []).filter((m) => m.trend.better && m.trend.previous != null && m.trend.recent != null).sort((a, b) => (b.trend.previous! - b.trend.recent!) - (a.trend.previous! - a.trend.recent!))[0]
  if (!better && !(streak && streak.weeks > 0)) return null
  return (
    <section className="space-y-2 border-t border-rule pt-4" aria-label={t('dashboard.progress.title')}>
      <h2 className="t-section">{t('dashboard.progress.title')}</h2>
      {better && (
        <div>
          <p className="text-sm text-ink">{better.label}</p>
          <p className="t-key tabular-nums text-win">{nf(better.trend.previous!, 1)} {'\u2192'} {nf(better.trend.recent!, 1)} <span className="text-sm font-normal text-ink-low">{t('dashboard.progress.perGame', { count: progress!.window })}</span></p>
        </div>
      )}
      {streak && streak.weeks > 0 && <p className="text-sm text-ink-low">{t('dashboard.progress.streak', { count: streak.weeks, min: streak.minPerWeek })}</p>}
    </section>
  )
}

/* ─── Stat helpers ─── */

interface StatDiffItem {
  label: string
  prev: number
  curr: number
  diff: number
  higherIsBetter: boolean
  format: (v: number) => string
}

const KEY_STATS: Array<{ label: string; path: (s: any) => number | null; higherIsBetter?: boolean; format?: (v: number) => string }> = [
  { label: 'CS/min', path: (s) => s.economy.csPerMin, higherIsBetter: true },
  { label: 'Gold/min', path: (s) => s.economy.goldPerMin, higherIsBetter: true },
  { label: 'Win Rate', path: (s) => s.meta.winRate, higherIsBetter: true, format: (v) => `${v}%` },
  { label: 'Kill Part.', path: (s) => s.combat.killParticipation, higherIsBetter: true, format: (v) => `${v}%` },
  { label: 'DMG/min', path: (s) => s.combat.damagePerMin, higherIsBetter: true },
  { label: 'Vision/min', path: (s) => s.vision.visionScorePerMin, higherIsBetter: true },
  { label: 'Gold Diff @15', path: (s) => s.laning.goldDiff15, higherIsBetter: true },
  { label: 'CS Diff @15', path: (s) => s.laning.csDiff15, higherIsBetter: true },
  { label: 'Solo Kills', path: (s) => s.combat.soloKills, higherIsBetter: true },
  { label: 'Wards Destroyed', path: (s) => s.vision.wardsDestroyed, higherIsBetter: true },
]

function computeStatDiffs(snapshots: any[]): StatDiffItem[] {
  if (snapshots.length < 2) return []
  const prev = snapshots[snapshots.length - 2].stats
  const curr = snapshots[snapshots.length - 1].stats

  const diffs: StatDiffItem[] = []
  for (const stat of KEY_STATS) {
    const pv = stat.path(prev)
    const cv = stat.path(curr)
    if (pv == null || cv == null) continue
    diffs.push({
      label: stat.label,
      prev: pv,
      curr: cv,
      diff: cv - pv,
      higherIsBetter: stat.higherIsBetter ?? true,
      format: stat.format ?? ((v) => (typeof v === 'number' ? nf(v) : String(v))),
    })
  }
  // Rank by relative change so a +40 gold/min doesn't always beat a +1.0 CS/min.
  const rel = (d: StatDiffItem) => Math.abs(d.diff) / Math.max(Math.abs(d.prev), 1)
  return diffs.sort((a, b) => rel(b) - rel(a)).slice(0, 5)
}

/** Bar fills for the before/after gauge: both values on one shared scale
 *  that also covers 0, so negative stats (gold diff) still read correctly. */
export function comparisonFills(prev: number, curr: number): { prevFill: number; currFill: number } {
  const lo = Math.min(0, prev, curr)
  const hi = Math.max(0, prev, curr)
  const span = hi - lo || 1
  const pad = span * 0.15
  const toPct = (v: number) => Math.round(((v - lo + pad) / (span + pad * 2)) * 100)
  return { prevFill: toPct(prev), currFill: toPct(curr) }
}

/* ─── Sub-components ─── */

function timeAgo(iso: string, t: (k: string, o?: any) => string): string {
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  const h = Math.floor(ms / 3_600_000)
  if (h < 1) return t('dashboard.lastGame.justNow')
  if (h < 24) return t('dashboard.lastGame.hoursAgo', { count: h })
  return t('dashboard.lastGame.daysAgo', { count: Math.floor(h / 24) })
}

function LastGameCard({ game, onViewDetails, onReview }: { game: RecentGame; onViewDetails: () => void; onReview: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const minutes = game.duration / 60
  const cspm = minutes > 0 ? game.cs / minutes : 0
  const needsReview = game.reviewStatus && game.reviewStatus !== 'reviewed'
  // The moments with their gold swing, the gold curve and the clip (Engine's contract), else the plain mistake list.
  const { rows, block, loading } = useMomentRows(game.localId, t)
  const topKeys = new Set(topMoments(block?.moments ?? [], block?.top).map((m) => m.key))
  const shown = (block ? rows.filter((r) => topKeys.has(r.key)) : rows.slice().sort((x, y) => severityRank(y.level) - severityRank(x.level) || x.tSec - y.tSec).slice(0, 3).sort((x, y) => x.tSec - y.tSec))
  const progress = useProgress({}).data ?? null
  const ind = (k: string) => progress?.indicators.find((i) => i.key === k)
  const figures = progress ? [
    { label: t('dashboard.fig.csPerMin'), value: nf(cspm, 1), base: formatIndicator('csPerMin', ind('csPerMin')?.base?.median) },
    ...(ind('goldDiff15')?.last != null ? [{ label: t('dashboard.fig.gold15'), value: formatIndicator('goldDiff15', ind('goldDiff15')!.last), base: formatIndicator('goldDiff15', ind('goldDiff15')?.base?.median) }] : []),
    ...(ind('score')?.last != null ? [{ label: t('dashboard.fig.score'), value: formatIndicator('score', ind('score')!.last), base: formatIndicator('score', ind('score')?.base?.median) }] : []),
  ].map((f) => ({ ...f, base: f.base === '—' ? null : f.base })) : undefined
  const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
  return (
    <ScoreBand
      win={game.win}
      champion={<><ChampName id={game.champion} />{game.opponentChampion && <span className="font-normal text-ink-low"> {t('dashboard.lastGame.vs')} <ChampName id={game.opponentChampion} /></span>}</>}
      kills={game.kills} deaths={game.deaths} assists={game.assists}
      csPerMin={cspm} duration={formatGameTime(game.duration)} figures={figures}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-low">
        <span>{t('dashboard.lastGame.title')} · {timeAgo(game.gameEndAt, t)}{game.offSession && ` · ${t('history.offSession.badge')}`}</span>
        <span className="flex items-center gap-3">
          {needsReview && <Button size="sm" onClick={onReview}>{t('dashboard.lastGame.toReview')}</Button>}
          <Button size="sm" variant="outline" onClick={onViewDetails}>{t('dashboard.lastGame.viewDetails')}</Button>
        </span>
      </div>
      {(game as { partialReplay?: boolean }).partialReplay
        ? <div className="mb-2 space-y-1"><PartialBadge /><PartialNote /></div>
        : block
        ? <GoldCurve curve={block.goldCurve} markers={rows.map((r) => ({ tSec: r.tSec, level: r.level, label: r.label }))} className="mb-2" />
        : (
          // No timeline (yet): the curve's place stays, with a plain word on why (V-12), never a silent gap.
          <div className="mb-2 rounded-md border border-dashed border-rule px-3 py-4" role="status">
            <svg viewBox="0 0 520 28" className="h-7 w-full" aria-hidden><line x1="0" x2="520" y1="14" y2="14" stroke="var(--rule-strong)" strokeWidth="1" strokeDasharray="4 4" /></svg>
            <p className="mt-1 text-center text-xs text-ink-low">{game.localId && loading ? t('dashboard.lastGame.curveLoading') : t('dashboard.lastGame.curveNone')}</p>
          </div>
        )}
      {shown.length > 0 && (
        <ul>{shown.map((m) => (
          <li key={m.key}>
            <AnnotatedLine time={clock(m.tSec)} level={m.level} fact={m.label}
              consequence={<span className="flex items-center gap-4">{m.gold != null && <span>{formatGold(m.gold)}</span>}<span className="text-ink">{t('moments.clip')}</span></span>}
              onOpen={() => navigate(m.clip ?? '/review')} />
          </li>
        ))}</ul>
      )}
    </ScoreBand>
  )
}

function StatDiffsCard({ diffs, onViewAll }: { diffs: StatDiffItem[]; onViewAll: () => void }) {
  const { t } = useTranslation()
  return (
    <section className={cn(panelClass, 'p-5 lg:p-6')}>
      <div className="flex flex-col justify-between gap-2 border-b border-hextech-border-dim/50 pb-4 sm:flex-row sm:items-center">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-hextech-text-bright">
            <TrendingUp className="h-4 w-4 text-hextech-green" />
            {t('dashboard.statDiffs.title')}
          </h3>
          <p className="mt-0.5 text-xs text-hextech-text">{t('dashboard.statDiffs.vsSnap')}</p>
        </div>
        <button onClick={onViewAll} className="flex items-center gap-1 self-start text-xs font-semibold text-hextech-gold hover:text-hextech-gold-bright sm:self-center">
          {t('statsAvg.tabs.progression')}
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {diffs.map((item) => {
          const good = item.higherIsBetter ? item.diff > 0 : item.diff < 0
          const bad = item.higherIsBetter ? item.diff < 0 : item.diff > 0
          const { prevFill, currFill } = comparisonFills(item.prev, item.curr)
          return (
            <div key={item.label} className={cn('rounded-xl border p-3.5', good ? 'border-hextech-green/20 bg-hextech-green/[0.04]' : 'border-hextech-border-dim/50 bg-hextech-black/40')}>
              <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
                <div className="text-xs font-bold text-hextech-text-bright md:col-span-3">{item.label}</div>
                <div className="md:col-span-5">
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-hextech-elevated">
                    <div
                      className={cn('absolute inset-y-0 left-0 rounded-full transition-all duration-500', good ? 'bg-gradient-to-r from-hextech-green/50 to-hextech-green' : bad ? 'bg-gradient-to-r from-hextech-red/50 to-hextech-red' : 'bg-hextech-text-dim')}
                      style={{ width: `${currFill}%`, opacity: 0.9 }}
                    />
                    {/* The previous snapshot on top, see-through (it dims what it covers), with a mark at its end: the
                        gain shows bright past the mark, a drop shows as a grey stretch past the current bar. */}
                    <div className="absolute inset-y-0 left-0 rounded-l-full border-r-2 border-hextech-text-bright bg-slate-400/25" style={{ width: `${prevFill}%`, boxShadow: 'inset 0 0 0 999px rgb(0 0 0 / 0.35)' }} />
                  </div>
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-hextech-text-dim">
                    <span>{t('dashboard.statDiffs.prev')}</span>
                    <span className="text-hextech-text">{t('dashboard.statDiffs.now')}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 font-mono tabular-nums md:col-span-4 md:justify-end">
                  <span className="text-xs text-hextech-text-dim line-through">{item.format(item.prev)}</span>
                  <span className="text-hextech-text-dim">→</span>
                  <span className="text-sm font-bold text-hextech-text-bright">{item.format(item.curr)}</span>
                  <span className={cn(
                    'min-w-[68px] rounded-md border px-2 py-1 text-right text-xs font-bold',
                    good ? 'border-hextech-green/30 bg-hextech-green/15 text-hextech-green' : bad ? 'border-hextech-red/30 bg-hextech-red/15 text-hextech-red' : 'border-hextech-border-dim text-hextech-text-dim',
                  )}>
                    {item.diff > 0 ? '▲ +' : item.diff < 0 ? '▼ ' : ''}{nf(item.diff, 1)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
