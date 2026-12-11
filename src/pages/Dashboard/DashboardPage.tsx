import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMinWidth } from '@/hooks/useMinWidth'
import { PATTERN_GAMES, PATTERN_MIN_GAMES, biggestProgress, topMistake } from '@/lib/dashboardPatternCore'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Check, Crosshair, Play, Sparkles, Target, X } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import { PartialBadge } from '@/components/ui/partial-badge'
import { RankEmblem } from '@/components/lft/parts'
import { FirstRunDashboard } from './FirstRunDashboard'
import { CoachAdviceBlock, RecentGamesStrip } from './DashboardExtras'
import { useUserStore } from '@/store/useUserStore'
import { useSessionStore } from '@/store/useSessionStore'
import { useGameStore } from '@/store/useGameStore'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useMomentRows, type MomentRow } from '@/hooks/useGameMoments'
import { useCollab } from '@/hooks/useCollab'
import { useLocalizedFundamentalList, useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel } from '@/lib/fundamentals'
import { SNAPSHOTS_KEY, fetchSnapshots } from '@/lib/pageQueries'
import { formatGold, topMoments } from '@/lib/momentView'
import { SEVERITY, SEVERITY_ORDER } from '@/lib/severity'
import { currentReference } from '@/lib/rankReference'
import { buildFundamentalsRadar, radarAxesForRole } from '@/lib/fundamentalsRadarCore'
import { FootprintRadar } from '@/components/Charts/FootprintRadar'
import { APEX_TIERS, DIVISIONS, TIERS, ladderScore, type MemberRankResult, type QueueRank } from '@/lib/rankCore'
import { DDRAGON_BASE } from '@/lib/ddragon'
import { championDisplayName } from '@/lib/championDisplay'
import { laneLabel } from '@/lib/laneLabel'
import { tagLabel } from '@/components/MicroReview/text'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { outcomeCounts } from '@/lib/gameResult'
import { outcomeFill, outcomeLong, outcomeOf, outcomeTitle } from '@/lib/gameOutcomeView'
import type { AssistantInsight, AssistantReport } from '@/components/Assistant/types'
import type { MyNextEvent } from '@/lib/myTeam'
import type { NextScrimAvailability } from '@/lib/dashboardExtrasCore'
import type { DevPlan } from '@/lib/devPlan'
import { FramedTabs } from '@/components/ui/framed-tabs'
import './DashboardPage.css'

const NO_GAMES: RecentGame[] = []
const NO_ROWS: any[] = []
/** Boxes of the session goal (« une case par partie »): at least this many, more if the session is longer. */
const GOAL_TARGET = 5
/** The form bar: the last N results. */
const FORM_GAMES = 10

/** « Dernière partie » comes from the Riot list, which knows nothing of sessions: the local history flags the games
 * played outside one (offSession, contract account-region.md), matched by matchId. */
async function loadDashboardRecentGames(): Promise<RecentGame[]> {
  const [games, local] = await Promise.all([
    window.api.getMatchHistoryWithStatus(FORM_GAMES),
    window.api.getGameHistory(FORM_GAMES).catch(() => [] as any[]),
  ])
  const off = new Set(((local ?? []) as any[]).filter((g) => g?.offSession).map((g) => g.matchId))
  const localId = new Map(((local ?? []) as any[]).map((g) => [g.matchId, g.id ?? g.gameId]))
  return ((games ?? []) as any[]).map((g) => ({ ...g, offSession: off.has(g.matchId), localId: localId.get(g.matchId) as string | undefined }))
}

export interface RecentGame {
  /** The local game row (for its moments), when the history knows it. */
  localId?: string
  /** Played outside a session (decision of 20/11/2026): from getGameHistory's `offSession`, matched by matchId. */
  offSession?: boolean
  partialReplay?: boolean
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
  /** Riot queue id (420 SoloQ, 440 Flex…), and the local row's queue type when the game comes from it. */
  queueId?: number
  queueType?: string
}

/**
 * Tableau de bord, Lot 14 rév. 3, direction A « Cendre et or » (DIRECTION.md; DECISIONS 02/12): the essentials only,
 * on one 1440 × 900 screen. Last game (2/3 width) with rank and the simplified footprint beside it, then the session
 * goal, the next scrim and the weekly review, then the links to the detail. What left the page lives in Analyse
 * (AnalyseFromDashboard), Historique, Labo d'erreurs, Mon plan and the Lobby: nothing was deleted.
 */
export function DashboardPage() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const activeSession = useSessionStore((s) => s.activeSession)
  const loadActiveSession = useSessionStore((s) => s.loadActiveSession)
  const stats = useGameStore((s) => s.stats)
  const loadStats = useGameStore((s) => s.loadStats)
  // Cached (useCachedQuery): back on the dashboard, the last data shows at once and refreshes behind.
  const recentQuery = useCachedQuery<RecentGame[]>('games:dashboard-recent', loadDashboardRecentGames)
  const recentGames = recentQuery.data ?? NO_GAMES
  // 03/12: under 1280 px the secondary blocks move into tabs (SecondaryTabs).
  const wide = useMinWidth(1280)

  useEffect(() => {
    loadActiveSession()
    loadStats()
  }, [loadActiveSession, loadStats])

  if (!user) return null
  // Before the first game (Lot 8, mock-up 32): the three-step frame, until a game exists.
  if (recentQuery.data !== undefined && recentQuery.data.length === 0 && stats !== null && stats.totalGames === 0 && !activeSession) return <FirstRunDashboard name={user.displayName || user.summonerName} />

  const name = user.displayName || user.summonerName
  const lastGame = recentGames[0] ?? null
  // 11/12: remakes (and customs without a Riot result) are out of the form's winrate (gameResult.ts).
  const formCounts = outcomeCounts(recentGames)
  const formWr = formCounts.winrate

  return (
    <div
      className="dash-v3 flex flex-col gap-3.5 pt-2 lg:h-full lg:max-xl:gap-2.5 xl:min-h-[620px]"
    >
      {/* 03/12: no background image of its own any more — the page shows the theme's (its colour, or the image chosen
          in Personnalisation). */}
      {/* 02/12: the links to the detail sit on the header line (the strip of last games needed the row). */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
        <h1 className="dash-h1">{t('dashboard.v3.hello')} <span className="dash-name">{name}</span></h1>
        <p className="mt-1.5 text-sm text-ink-low">
          {activeSession && <>{t('dashboard.v3.subtitle.session', { count: activeSession.games.length })}{formWr !== null && ' · '}</>}
          {formWr !== null && t('dashboard.v3.subtitle.form', { winrate: formWr, count: formCounts.wins + formCounts.losses })}
        </p>
        </div>
        {/* Audit v2 (07/12): from 1024 to 1279 px the page fits the window; these three links (also in the sidebar) leave
            room for the tabs below. */}
        <nav aria-label={t('dashboard.v3.links.label')} className="flex flex-wrap gap-x-6 gap-y-1 pb-0.5 text-[13.5px] text-ink-low lg:max-xl:hidden">
          <Link to="/stats" className="hover:text-ink-hi hover:underline">{t('dashboard.v3.links.analyse')}</Link>
          <Link to="/team" className="hover:text-ink-hi hover:underline">{t('dashboard.v3.links.collective')}</Link>
          <Link to="/stats/mistakes" className="hover:text-ink-hi hover:underline">{t('dashboard.v3.links.lab')}</Link>
        </nav>
      </header>

      {/* 02/12 (beta.33 feedback « un peu vide, image mal cadrée »): no forced row ratios any more. The rank card takes
          its content's height and the footprint the rest of the column (its radar grows with it); the last game holds
          its content together on the left, the champion framed on the right. */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] lg:gap-x-[18px]">
        <div className="flex min-h-0 flex-col gap-3.5 lg:max-xl:gap-2.5">
          <LastGameBlock game={lastGame} loading={recentQuery.data === undefined} />
          {wide ? <RecentGamesStrip games={recentGames} /> : <SecondaryTabs games={recentGames} />}
        </div>
        <div className="flex min-h-0 flex-col gap-3.5">
          <RankBlock games={recentGames} />
          <FootprintBlock role={user.mainRole} />
          <PatternBlock games={recentGames} role={user.mainRole} />
        </div>
      </div>

      {/* 02/12: « Conseils du coach » joins this row only when the staff left advice (no empty box otherwise).
          03/12: under 1280 px these blocks are the tabs under the last game (no page scroll at 1024 × 768). */}
      {wide && (
        <div className="dash-bottom grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:flex lg:gap-[18px]">
          <GoalBlock />
          <NextEventBlock />
          <CoachAdviceBlock />
          <WeekBlock />
        </div>
      )}
    </div>
  )
}

/* ─── Under 1280 px: the secondary blocks as one row of tabs (03/12, no page scroll at 1024 × 768) ─── */

type SecondaryTab = 'recent' | 'goal' | 'next' | 'coach' | 'week'
const SECONDARY_KEY = 'ascend_dash_secondary_tab'

function SecondaryTabs({ games }: { games: RecentGame[] }) {
  const { t } = useTranslation()
  const [tab, setTabState] = useState<SecondaryTab>(() => {
    try { const v = localStorage.getItem(SECONDARY_KEY); return v === 'goal' || v === 'next' || v === 'coach' || v === 'week' ? v : 'recent' } catch { return 'recent' }
  })
  const setTab = (v: SecondaryTab) => { setTabState(v); try { localStorage.setItem(SECONDARY_KEY, v) } catch { /* convenience */ } }
  const [hasCoach, setHasCoach] = useState(false)
  const tabs: Array<{ id: SecondaryTab; label: string }> = [
    { id: 'recent', label: t('dashboard.v3.recent.title') },
    { id: 'goal', label: t('dashboard.v3.goal.title') },
    { id: 'next', label: t('dashboard.v3.next.scrim') },
    ...(hasCoach ? [{ id: 'coach' as const, label: t('dashboard.v3.coach.title') }] : []),
    { id: 'week', label: t('dashboard.v3.week.title') },
  ]
  const shown: SecondaryTab = tab === 'coach' && !hasCoach ? 'recent' : tab
  // Every block stays mounted (its data loads once); only the picked one shows.
  // Audit v2 (07/12): the tabs take the room left under the last game (whose height no longer follows the tab) and
  // scroll inside it if a block is taller, never the page.
  const pane = (id: SecondaryTab, node: ReactNode) => <div role="tabpanel" id={`dash-sec-${id}`} aria-labelledby={`dash-sec-tab-${id}`} hidden={shown !== id} className="min-h-full flex-col [&:not([hidden])]:flex [&>section]:flex-1">{node}</div>
  return (
    <div className="flex min-h-0 flex-col gap-2 lg:flex-1">
      {/* DECISIONS 10/12 « Onglets »: the shared framed tabs, not pills. */}
      <FramedTabs wrap label={t('dashboard.v3.secondary')} value={shown} onChange={setTab} className="self-start"
        items={tabs.map((x) => ({ ...x, domId: `dash-sec-tab-${x.id}`, controls: `dash-sec-${x.id}` }))} />
      <div className="relative min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {pane('recent', <RecentGamesStrip games={games} />)}
        {pane('goal', <GoalBlock />)}
        {pane('next', <NextEventBlock />)}
        {pane('coach', <CoachAdviceBlock onAvailable={setHasCoach} />)}
        {pane('week', <WeekBlock />)}
      </div>
    </div>
  )
}

/* ─── Shared pieces ─── */

function Block({ title, icon, link, className, children, label }: { title: string; icon?: ReactNode; link?: { to: string; text: string }; className?: string; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label ?? title} className={cn('dash-panel flex min-h-0 flex-col gap-2.5 px-[18px] py-3.5', className)}>
      <div className="dash-bh flex items-center gap-2">
        <h2 className="dash-title">{icon}{title}</h2>
        {link && <Link to={link.to} className="dash-link ml-auto">{link.text}</Link>}
      </div>
      {children}
    </section>
  )
}

function timeAgo(iso: string, t: (k: string, o?: any) => string): string {
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  const min = Math.floor(ms / 60_000)
  if (min < 60) return min < 2 ? t('dashboard.lastGame.justNow') : t('dashboard.v3.minutesAgo', { count: min })
  const h = Math.floor(min / 60)
  if (h < 24) return t('dashboard.lastGame.hoursAgo', { count: h })
  return t('dashboard.lastGame.daysAgo', { count: Math.floor(h / 24) })
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
const severityRank = (l: string) => 4 - SEVERITY_ORDER.indexOf(l as (typeof SEVERITY_ORDER)[number])

/* ─── 1. Dernière partie ─── */

function LastGameBlock({ game, loading }: { game: RecentGame | null; loading: boolean }) {
  const { t } = useTranslation()
  if (!game) {
    return (
      <section aria-label={t('dashboard.v3.last.title')} className="dash-panel flex min-h-[220px] flex-col justify-center gap-2 p-6">
        <p className="dash-kicker">{t('dashboard.v3.last.title')}</p>
        <p className="text-sm text-ink-low">{loading ? '…' : t('dashboard.v3.last.none')}</p>
      </section>
    )
  }
  return <LastGameCard game={game} />
}

function LastGameCard({ game }: { game: RecentGame }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { rows, block, loading } = useMomentRows(game.localId, t)
  // The moments the engine ranks first (gold swing, clip), else the three worst mistakes in order of time.
  const shown: MomentRow[] = useMemo(() => {
    if (block) {
      const keys = new Set(topMoments(block.moments ?? [], block.top).map((m) => m.key))
      return rows.filter((r) => keys.has(r.key))
    }
    return rows.slice().sort((x, y) => severityRank(y.level) - severityRank(x.level) || x.tSec - y.tSec).slice(0, 3).sort((x, y) => x.tSec - y.tSec)
  }, [rows, block])
  const minutes = game.duration / 60
  const cspm = minutes > 0 ? game.cs / minutes : 0
  const kda = (game.kills + game.assists) / Math.max(1, game.deaths)
  const takeaway = takeawayOf(rows, t)
  const reviewHref = game.localId ? `/review?gameId=${game.localId}` : '/review'
  const lane = laneLabel(game.role)

  return (
    // 02/12 (beta.33 « un peu vide, image mal cadrée »): the art is a band at the top that takes whatever height the row
    // gives (the champion's face framed, never an over-zoom of the armour); the result and K/D/A sit on its lower edge;
    // the takeaway, the 3 moments and « Revoir la partie » follow right under, together.
    <section aria-label={t('dashboard.v3.last.title')} className="dash-panel dash-corners relative flex min-h-[420px] flex-1 flex-col overflow-hidden lg:min-h-0 lg:max-xl:flex-none">
      <div className="dash-hero relative flex min-h-[150px] flex-1 flex-col justify-between gap-3 px-5 pb-2 pt-4 sm:px-[26px] sm:pt-[18px]">
        <ChampionArt champion={game.champion} />
        <div className="relative flex flex-wrap items-center gap-3">
          {(() => { const o = outcomeOf(game); return (
            <span className={cn('rounded border px-2.5 py-0.5 text-[13.5px] font-bold', o === 'win' ? 'border-win text-win' : o === 'loss' ? 'border-fatale text-fatale' : 'border-rule-strong text-ink-low')} title={outcomeTitle(t, o)}>
              {o === 'win' ? t('scoreBand.win') : o === 'loss' ? t('scoreBand.loss') : outcomeLong(t, o)}
            </span>
          ) })()}
          <span className="flex items-center gap-2 text-sm text-ink">
            <ChampName id={game.champion} size={26} className="rounded-full" />
            <span>{[championDisplayName(game.champion), lane, timeAgo(game.gameEndAt, t)].filter(Boolean).join(' · ')}</span>
            {game.offSession && <span className="text-ink-low">· {t('history.offSession.badge')}</span>}
          </span>
        </div>
        <div className="relative">
        <p className="dash-kicker">{t('dashboard.v3.last.title')}</p>
        <div className="flex items-baseline gap-1.5 text-ink-hi" aria-label={`${game.kills} / ${game.deaths} / ${game.assists}`}>
          <b className="dash-num text-[56px] font-extrabold leading-[0.85] sm:text-[68px]">{game.kills}</b>
          <i className="dash-num text-[34px] not-italic text-ink-low sm:text-[40px]" aria-hidden>/</i>
          <b className="dash-num text-[56px] font-extrabold leading-[0.85] text-fatale sm:text-[68px]">{game.deaths}</b>
          <i className="dash-num text-[34px] not-italic text-ink-low sm:text-[40px]" aria-hidden>/</i>
          <b className="dash-num text-[56px] font-extrabold leading-[0.85] sm:text-[68px]">{game.assists}</b>
          <span className="ml-3.5 text-[13.5px] font-medium leading-snug text-ink">KDA {nf(kda, 1)}<br />{nf(cspm, 1)} CS/min</span>
        </div>
        </div>
      </div>
      <div className="relative flex shrink-0 flex-col gap-2.5 px-5 pb-4 pt-1 sm:px-[26px] sm:pb-[18px]">
        {takeaway && <p className="max-w-[560px] text-[15px] text-ink-hi">{takeaway}</p>}

        <div className="space-y-3">
          {game.partialReplay
            ? <p className="flex flex-wrap items-center gap-2 text-sm text-ink-low"><PartialBadge />{t('partialReplay.lastGame')}</p>
            : shown.length > 0 ? (
              <ul className="dash-moments -ml-3 max-w-[580px] rounded-md px-3 py-0.5">
                {shown.map((m, i) => {
                  const sev = SEVERITY[m.level]
                  return (
                    <li key={m.key} style={{ '--i': i } as React.CSSProperties} className="grid grid-cols-[40px_24px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-rule py-1.5 first:border-t-0 sm:grid-cols-[44px_26px_minmax(0,1fr)_auto_auto]">
                      <span className="text-sm tabular-nums text-ink-low">{clock(m.tSec)}</span>
                      <span className="dash-num text-[17px] font-extrabold" style={{ color: sev.color }} aria-label={t(`severity.${m.level}`, { defaultValue: m.level })}>{sev.glyph}</span>
                      <span className="truncate text-[14.5px] text-ink-hi" title={m.label}>{m.label}</span>
                      <span className={cn('hidden text-sm tabular-nums sm:inline', m.gold != null && m.gold > 0 ? 'text-win' : 'text-ink')}>{m.gold != null ? formatGold(m.gold) : ''}</span>
                      <button type="button" className="dash-clip" onClick={() => navigate(m.clip ?? reviewHref)} title={m.clip ? undefined : t('dashboard.v3.last.noClip')}>
                        <Play className="h-2.5 w-2.5 fill-current" aria-hidden />{t('moments.clip')}
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-low" role="status">{game.localId && loading ? t('dashboard.v3.last.loadingMoments') : t('dashboard.v3.last.noMoments')}</p>
            )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" className="dash-primary" onClick={() => navigate(reviewHref)}>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden />{t('dashboard.v3.last.rewatch')}
            </button>
            <Link to={`/stats/${game.matchId}`} className="dash-link">{t('dashboard.v3.last.details')}</Link>
            {/* 1024-1279 px: the « Tes dernières parties » tab under the card links to the history already. */}
            <Link to="/history" className="dash-link lg:max-xl:hidden">{t('dashboard.v3.last.allGames')}</Link>
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * The champion's art for the last-game card: Data Dragon's « centered » splash (the champion in the middle of the
 * frame), aimed at the face and upper body (center 20 %), in the right part of the card; the regular splash if the
 * centered one is missing. Same host as before (CSP unchanged).
 */
function ChampionArt({ champion }: { champion: string }) {
  const centered = `${DDRAGON_BASE}/cdn/img/champion/centered/${champion}_0.jpg`
  const fallback = `${DDRAGON_BASE}/cdn/img/champion/splash/${champion}_0.jpg`
  const [failed, setFailed] = useState<string | null>(null)
  const src = failed === champion ? fallback : centered
  return <img className="dash-splash" src={src} alt="" aria-hidden draggable={false} onError={() => setFailed(champion)} />
}

/** The one sentence to keep: the costliest mistake, else the best moment. */
function takeawayOf(rows: readonly MomentRow[], t: (k: string, o?: any) => string): string | null {
  const worst = rows.filter((r) => r.kind === 'mistake').sort((a, b) => (a.gold ?? 0) - (b.gold ?? 0) || severityRank(b.level) - severityRank(a.level))[0]
  if (worst) return worst.gold != null && worst.gold < 0
    ? t('dashboard.v3.last.takeawayWorst', { label: worst.label, time: clock(worst.tSec), gold: formatGold(worst.gold) })
    : t('dashboard.v3.last.takeawayWorstNoGold', { label: worst.label, time: clock(worst.tSec) })
  const best = rows.filter((r) => r.kind === 'good').sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0))[0]
  return best ? t('dashboard.v3.last.takeawayBest', { label: best.label, time: clock(best.tSec) }) : null
}

/* ─── 2. Rang SoloQ ─── */

const LP_DAY_KEY = 'ascend:dashboard-lp-day'

/** LP won or lost today: the first reading of the day is kept on this device (a convenience, never synced). */
function lpToday(rank: QueueRank | null): number | null {
  if (!rank) return null
  const score = ladderScore(rank)
  const day = new Date().toDateString()
  try {
    const raw = JSON.parse(localStorage.getItem(LP_DAY_KEY) ?? 'null') as { day: string; score: number } | null
    if (!raw || raw.day !== day || typeof raw.score !== 'number') {
      localStorage.setItem(LP_DAY_KEY, JSON.stringify({ day, score }))
      return null
    }
    return score - raw.score || null
  } catch {
    return null
  }
}

/** The next step up: the division above, the tier above from division I, null from Master up. */
function nextStep(rank: QueueRank): { tier: (typeof TIERS)[number]; division: string | null } | null {
  if (APEX_TIERS.has(rank.tier) || !rank.division) return null
  const d = DIVISIONS.indexOf(rank.division)
  if (d < DIVISIONS.length - 1) return { tier: rank.tier, division: DIVISIONS[d + 1] }
  const next = TIERS[TIERS.indexOf(rank.tier) + 1]
  return next ? { tier: next, division: APEX_TIERS.has(next) ? null : 'IV' } : null
}

function RankBlock({ games }: { games: RecentGame[] }) {
  const { t } = useTranslation()
  const query = useCachedQuery<MemberRankResult | null>('rank:mine', async () => (window.api.myRank ? await window.api.myRank() : null))
  const result = query.data
  const solo = result?.status === 'ok' ? result.ranks.solo : null
  const delta = useMemo(() => lpToday(solo), [solo])
  const tierName = (tier: string) => t(`team.lft.tiers.${tier}`)
  const next = solo ? nextStep(solo) : null
  const form = [...games].slice(0, FORM_GAMES).reverse()
  const flex = result?.status === 'ok' ? result.ranks.flex : null
  // The current streak: the latest games with the same result as the last one.
  // 11/12: the streak reads the games with a result only (a remake neither breaks nor extends it).
  const decided = games.filter((g) => { const o = outcomeOf(g); return o === 'win' || o === 'loss' })
  const streak = decided.length ? { win: decided[0].win, count: decided.findIndex((g) => g.win !== decided[0].win) === -1 ? decided.length : decided.findIndex((g) => g.win !== decided[0].win) } : null

  return (
    // 07/12 (audit B5): never squeezed below its content (shrink-0); the season facts sit beside the emblem, so the card
    // stays short and the footprint under it gets the rest of the column.
    <Block title={t('dashboard.v3.rank.title')} link={{ to: '/stats?tab=gagner', text: t('dashboard.v3.analyseLink') }} className="shrink-0">
      {result === undefined ? <p className="text-sm text-ink-low">…</p>
        : solo ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="dash-emblem-glow shrink-0"><RankEmblem tier={solo.tier} width={58} /></div>
              <div className="shrink-0">
                <p className="dash-num text-2xl font-extrabold text-ink-hi">{tierName(solo.tier)}{solo.division ? ` ${solo.division}` : ''}</p>
                <p className="text-sm text-ink-low">
                  <b className="dash-num text-lg font-extrabold text-ink-hi">{solo.lp}</b> LP
                  {delta != null && <em className={cn('ml-1.5 font-semibold not-italic', delta > 0 ? 'text-win' : 'text-fatale')}>{t('dashboard.v3.rank.today', { delta: `${delta > 0 ? '+' : '−'}${Math.abs(delta)}` })}</em>}
                </p>
              </div>
              {/* 02/12: compact facts instead of an empty box: the season record, the current streak, the Flex rank. */}
              <p className="flex w-full flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-ink-low xl:ml-auto xl:w-auto xl:min-w-0 xl:flex-col xl:items-end xl:text-right">
                {solo.wins + solo.losses > 0 && <span>{t('dashboard.v3.rank.season', { wins: solo.wins, losses: solo.losses, winrate: Math.round((solo.wins / (solo.wins + solo.losses)) * 100) })}</span>}
                {streak && streak.count >= 2 && <span className={streak.win ? 'text-win' : 'text-fatale'}>{t(streak.win ? 'dashboard.v3.rank.winStreak' : 'dashboard.v3.rank.lossStreak', { count: streak.count })}</span>}
                {flex && <span>{t('dashboard.v3.rank.flex', { rank: `${tierName(flex.tier)}${flex.division ? ` ${flex.division}` : ''}`, lp: flex.lp })}</span>}
              </p>
            </div>
            {next && <div className="dash-lpbar h-1.5 shrink-0 rounded-[3px] bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={solo.lp}><i style={{ width: `${Math.min(100, Math.max(2, solo.lp))}%` }} /></div>}
          </>
        ) : (
          <p className="text-sm text-ink-low">{result?.status === 'ok' ? t('dashboard.v3.rank.unranked') : t('dashboard.v3.rank.unavailable')}</p>
        )}
      <div className="flex items-center justify-between gap-3 text-[12.5px] text-ink-low">
        <span>{solo && next ? t('dashboard.v3.rank.toNext', { lp: Math.max(0, 100 - solo.lp), next: `${tierName(next.tier)}${next.division ? ` ${next.division}` : ''}` }) : ''}</span>
        {form.length > 0 && (
          <span className="flex gap-[3px]" role="img" aria-label={t('dashboard.v3.rank.form', { count: form.length, wins: outcomeCounts(form).wins })}>
            {form.map((g) => { const o = outcomeOf(g); return <i key={g.matchId} className={cn('h-3.5 w-[9px] rounded-sm', outcomeFill(o))} title={outcomeTitle(t, o)} /> })}
          </span>
        )}
      </div>
    </Block>
  )
}

/* ─── 3. Empreinte (recent 15 filled gold vs last 40 dashed — DECISIONS 02/12; weakest axis named; values on hover or tap) ─── */

function FootprintBlock({ role }: { role: string | null }) {
  const { t } = useTranslation()
  const radar = useCachedQuery<{ recent: any; recentGameCount?: number; snapshot: any; snapshotGameCount?: number } | null>('games:radar', () => window.api.getFundamentalsRadar())
  const data = radar.error ? null : radar.data
  const counts = { recent: data?.recentGameCount || 15, older: data?.snapshotGameCount || 40 }
  const points = useMemo(() => {
    if (!data) return []
    const reference = currentReference()
    return buildFundamentalsRadar(data.recent, data.snapshot, radarAxesForRole(role), reference ? { table: reference, role } : null)
      .map((p) => ({ ...p, label: t(`dashboard.radar.axis.${p.key}`, { defaultValue: p.label }) }))
  }, [data, role, t])
  const weakest = points.filter((p) => p.recentScore != null).sort((x, y) => (x.recentScore ?? 0) - (y.recentScore ?? 0))[0] ?? null
  const [active, setActive] = useState<string | null>(null)
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches

  return (
    <Block title={t('dashboard.v3.print.title')} link={{ to: '/stats?tab=profil', text: t('dashboard.v3.print.detail') }} className="min-h-[340px] flex-1 lg:min-h-[210px]">
      {data === undefined ? <p className="text-sm text-ink-low">{t('dashboard.radar.loading')}</p>
        : points.length < 3 ? <p className="text-sm text-ink-low">{t('dashboard.v3.print.none')}</p>
          : (
            // 03/12: full screen (≥ 1600 px) puts the legend beside the radar, so the card has no empty sides.
            // 07/12 (audit B5): from 1280 px too (the two-column layout), so the legend never pushes under the card's edge.
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 xl:flex-row xl:items-center">
              {/* The SVG fills this box and keeps its ratio, so the shape sits centred both ways whatever the card height. */}
              <div className="relative min-h-[200px] flex-1 self-stretch lg:min-h-[150px] xl:min-h-[120px]">
                <FootprintRadar points={points} counts={counts} weakest={weakest?.key ?? null} active={active} onActive={setActive} />
              </div>
              <div className="flex flex-col items-center gap-1 text-center xl:w-[190px] xl:shrink-0 xl:items-start xl:gap-2.5 xl:text-left">
                <p className="flex items-center gap-4 text-[12px] text-ink-low xl:flex-col xl:items-start xl:gap-1.5" aria-hidden>
                  <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[var(--series-gold)] bg-[color-mix(in_srgb,var(--series-gold)_30%,transparent)]" />{t('dashboard.v3.print.legend', { count: counts.recent })}</span>
                  <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t border-dashed border-[var(--text-low)]" />{t('dashboard.v3.print.legend', { count: counts.older })}</span>
                </p>
                {weakest && (
                  <p className="text-[13.5px] text-ink-low">
                    {t('dashboard.v3.print.weakestLead')} <b className="font-semibold text-grave">{weakest.label}</b>. {touch ? t('dashboard.v3.print.hintTap') : t('dashboard.v3.print.hintHover')}
                  </p>
                )}
              </div>
            </div>
          )}
    </Block>
  )
}


/* ─── 3b. Pattern et progression (DECISIONS 03/12) — full screen only (≥ 1600 px); the smaller window keeps its layout ─── */

/** An Empreinte value as the player reads it (« 6,1 », « 412 g », « 54 % »): the raw number, not the 0-100 score. */
const rawOf = (v: number | null | undefined, unit: string) => (v == null ? '—' : `${nf(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 0 : v < 3 ? 2 : 1)}${unit === '%' ? ' %' : unit}`)

function PatternBlock({ games, role }: { games: RecentGame[]; role: string | null }) {
  const { t } = useTranslation()
  const last = games.slice(0, PATTERN_GAMES)
  const ids = useMemo(() => new Set(last.map((g) => g.localId).filter((x): x is string => !!x)), [last])
  const mistakesQ = useCachedQuery('mistakes:dashboard-pattern', () => window.api.getMistakeOccurrences({ days: 90 }))
  const progressQ = useCachedQuery('games:radar-progress', async () => (window.api.getFundamentalsProgress ? window.api.getFundamentalsProgress() : null))
  const top = useMemo(() => (mistakesQ.data ? topMistake(mistakesQ.data, ids) : null), [mistakesQ.data, ids])
  const best = useMemo(() => {
    const d = progressQ.data
    if (!d?.recent || !d.previous) return null
    const reference = currentReference()
    // The Empreinte's own recent / older comparison (same axes, same scales), last 6 games against the 6 before.
    const points = buildFundamentalsRadar(d.recent, d.previous, radarAxesForRole(role), reference ? { table: reference, role } : null)
    const b = biggestProgress(points)
    return b ? { ...b, label: t(`dashboard.radar.axis.${b.key}`, { defaultValue: b.label }) } : null
  }, [progressQ.data, role, t])
  const loading = mistakesQ.data === undefined && !mistakesQ.error
  const tooFew = games.length < PATTERN_MIN_GAMES
  const row = 'flex min-h-[30px] items-baseline gap-2 text-[13.5px]'
  return (
    <Block title={t('dashboard.v3.pattern.title')} className="hidden min-[1600px]:flex">
      {loading ? <p className="text-sm text-ink-low">{t('dashboard.radar.loading')}</p>
        : tooFew || (!top && !best) ? <p className="text-sm text-ink-low">{tooFew ? t('dashboard.v3.pattern.tooFew', { count: PATTERN_MIN_GAMES }) : t('dashboard.v3.pattern.none')}</p>
          : (
            <div className="flex flex-col gap-1">
              {top && (
                <p className={row}>
                  <span className="w-[150px] shrink-0 text-ink-low">{t('dashboard.v3.pattern.mistake')}</span>
                  <b className="min-w-0 truncate font-semibold text-grave">{tagLabel(t, top.slug, top.label)}</b>
                  <span className="shrink-0 tabular-nums text-ink-low">{t('dashboard.v3.pattern.times', { count: top.count, games: last.length })}</span>
                  <Link to={`/stats/mistakes?m=${encodeURIComponent(top.slug)}`} className="dash-link ml-auto shrink-0">{t('dashboard.v3.pattern.toLab')}</Link>
                </p>
              )}
              {best && (
                <p className={row}>
                  <span className="w-[150px] shrink-0 text-ink-low">{t('dashboard.v3.pattern.progress')}</span>
                  <b className="min-w-0 truncate font-semibold text-win">{best.label}</b>
                  <span className="shrink-0 tabular-nums text-ink-low">{t('dashboard.v3.pattern.gain', { older: rawOf(best.snapshotRaw, best.unit), recent: rawOf(best.recentRaw, best.unit) })}</span>
                  <Link to="/stats?tab=profil" className="dash-link ml-auto shrink-0">{t('dashboard.v3.pattern.toPrint')}</Link>
                </p>
              )}
            </div>
          )}
    </Block>
  )
}

/* ─── 4. Ton objectif (one box per game) ─── */

function GoalBlock() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const session = useSessionStore((s) => s.activeSession)
  const all = useLocalizedFundamentalList()
  const ids: string[] = (() => {
    if (!session) return []
    try { return JSON.parse(session.objectiveIds) } catch { return session.objectiveId ? [session.objectiveId] : [] }
  })()
  const goal = ids.map((id) => findFundamentalLabel(id, all)).join(', ')
  const games = session ? [...session.games].sort((a, b) => new Date(a.gameEndAt).getTime() - new Date(b.gameEndAt).getTime()) : []
  const target = Math.max(GOAL_TARGET, games.length)
  const done = games.filter((g) => g.review?.objectiveRespected === true).length
  const coachAxis = useCoachAxis()

  return (
    <Block title={t('dashboard.v3.goal.title')} icon={<Crosshair className="h-4 w-4" aria-hidden />} link={{ to: '/plan', text: t('dashboard.v3.goal.plan') }}>
      {/* 02/12: no session → a compact state with one action (the plan's axis when the coach set one), not a tall empty box. */}
      {!session ? (
        <div className="space-y-1">
          <p className="text-[15px] font-semibold leading-snug text-ink-hi">{coachAxis ? t('dashboard.v3.goal.suggest', { axis: findFundamentalLabel(coachAxis, all) }) : t('dashboard.v3.goal.none')}</p>
          <p className="text-[13px] text-ink-low">{t('dashboard.v3.goal.pitch', { count: GOAL_TARGET })}</p>
        </div>
      )
        : goal ? <p className="text-[16.5px] font-bold leading-snug text-ink-hi">{goal}</p>
          : <p className="text-sm text-ink-low">{t('dashboard.v3.goal.choose')}</p>}
      {session && (
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from({ length: target }, (_, i) => {
            const g = games[i]
            const state = !g ? 'todo' : g.review == null ? 'review' : g.review.objectiveRespected ? 'ok' : 'ko'
            return (
              <span
                key={i}
                title={t(`dashboard.v3.goal.box.${state}`, { n: i + 1 })}
                aria-label={t(`dashboard.v3.goal.box.${state}`, { n: i + 1 })}
                role="img"
                className={cn('grid h-7 w-7 place-items-center rounded-md text-[13px] font-bold',
                  state === 'ok' && 'bg-win text-ground',
                  state === 'ko' && 'border border-fatale text-fatale',
                  state === 'review' && 'border border-field text-ink-low',
                  state === 'todo' && 'border border-dashed border-[var(--dash-bronze)]')}
              >
                {state === 'ok' ? <Check className="h-3.5 w-3.5" aria-hidden /> : state === 'ko' ? <X className="h-3.5 w-3.5" aria-hidden /> : state === 'review' ? '?' : ''}
              </span>
            )
          })}
          <b className="dash-num ml-2 text-lg font-extrabold text-ink-hi" aria-label={t('dashboard.v3.goal.counter', { done, target })}>{done} / {target}</b>
        </div>
      )}
      {session && games.length > 0 && (
        <p className="text-[13px] text-ink-low">{t('dashboard.v3.goal.status', { count: games.length, review: games.filter((g) => g.review == null).length })}</p>
      )}
      <button type="button" className="dash-secondary mt-auto self-start" onClick={() => navigate('/session')}>
        <Play className="h-3 w-3 fill-current" aria-hidden />{session ? t('dashboard.v3.goal.continue') : t('dashboard.v3.goal.start')}
      </button>
    </Block>
  )
}

/* ─── 5. Prochain scrim (RSVP in one click) ─── */

function NextEventBlock() {
  const { t, i18n } = useTranslation()
  const { groups } = useCollab()
  const firstGroup = groups[0]?.id ?? null
  const [next, setNext] = useState<MyNextEvent | null | undefined>(undefined)
  const [scrim, setScrim] = useState<NextScrimAvailability | null>(null)

  const load = useCallback(async () => {
    if (!firstGroup) return
    const api = window.api
    const [n, s] = await Promise.all([
      api.myNextEvent?.().catch(() => null) ?? null,
      api.dashboardNextScrim?.(firstGroup).catch(() => null) ?? null,
    ])
    setNext(n)
    setScrim(s)
  }, [firstGroup])
  useEffect(() => { void load() }, [load])

  // The next scrim first (its opponent and the roster's availability), else the next team event of any kind.
  const shown = scrim
    ? { id: scrim.event.id, kind: 'scrim', startsAt: scrim.event.startsAt, title: scrim.event.title, opponent: scrim.event.opponentName, avail: scrim, myResponse: next?.eventId === scrim.event.id ? next.myResponse : null }
    : next ? { id: next.eventId, kind: next.kind === 'scrim' ? 'scrim' : 'event', startsAt: next.startsAt, title: next.title, opponent: null, avail: null, myResponse: next.myResponse } : null
  const [answer, setAnswer] = useState<{ id: string; status: 'confirmed' | 'declined' } | null>(null)
  const mine = answer && shown && answer.id === shown.id ? answer.status : shown?.myResponse ?? null
  const respond = async (status: 'confirmed' | 'declined') => {
    if (!shown) return
    setAnswer({ id: shown.id, status })
    await window.api.calendarRespond(shown.id, status).catch(() => { setAnswer(null); void load() })
  }
  const when = shown ? new Date(shown.startsAt) : null

  return (
    <Block title={t(`dashboard.v3.next.${shown?.kind ?? 'scrim'}`)} icon={<CalendarDays className="h-4 w-4" aria-hidden />} link={{ to: '/planning', text: t('dashboard.v3.next.planning') }}>
      {!firstGroup ? (
        <p className="text-sm text-ink-low">{t('dashboard.v3.next.noTeam')} <Link to="/team" className="dash-link">{t('dashboard.v3.next.findTeam')}</Link></p>
      ) : !shown || !when ? (
        <p className="text-sm text-ink-low">{next === undefined ? '…' : t('dashboard.v3.next.none')}</p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-center rounded-md border border-[var(--dash-bronze)] bg-raised px-3 py-1">
              <b className="text-xs font-bold text-ink-low">{when.toLocaleDateString(i18n.language, { weekday: 'short' })}</b>
              <span className="dash-num text-[22px] font-extrabold leading-tight text-ink-hi">{when.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div className="min-w-0">
              <b className="dash-num block truncate text-[19px] font-extrabold text-ink-hi">{shown.opponent ? t('dashboard.v3.next.vs', { name: shown.opponent }) : shown.title}</b>
              <small className="block text-[13px] text-ink-low">{relativeIn(when, i18n.language)}</small>
            </div>
          </div>
          {shown.avail && (
            <p className="flex items-center gap-2 text-[13px] text-ink-low">
              <span className="flex gap-[3px]" aria-hidden>
                {Array.from({ length: shown.avail.total }, (_, i) => <i key={i} className={cn('h-2.5 w-2.5 rounded-full', i < shown.avail!.available ? 'bg-win' : 'border border-rule')} />)}
              </span>
              {t('dashboard.v3.next.available', { available: shown.avail.available, total: shown.avail.total })}
            </p>
          )}
          <div className="mt-auto flex flex-wrap gap-2">
            <button type="button" onClick={() => { void respond('confirmed') }} aria-pressed={mine === 'confirmed'}
              className={cn('rounded-md border px-3 py-1.5 text-[13.5px]', mine === 'confirmed' ? 'border-win bg-win/10 font-semibold text-win' : 'border-win/70 font-semibold text-win hover:bg-win/10')}>
              {mine === 'confirmed' && <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden />}{t('planning.match.iWillBeThere')}
            </button>
            <button type="button" onClick={() => { void respond('declined') }} aria-pressed={mine === 'declined'}
              className={cn('rounded-md border px-3 py-1.5 text-[13.5px]', mine === 'declined' ? 'border-fatale bg-fatale/10 font-semibold text-fatale' : 'border-rule text-ink hover:bg-raised')}>
              {mine === 'declined' && <X className="mr-1 inline h-3.5 w-3.5" aria-hidden />}{t('planning.match.iCannot')}
            </button>
          </div>
        </>
      )}
    </Block>
  )
}

/** « dans 2 jours », « dans 3 heures », « dans 20 minutes » (the locale's own wording). */
function relativeIn(when: Date, lang: string): string {
  const min = Math.round((when.getTime() - Date.now()) / 60_000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (Math.abs(min) < 60) return rtf.format(min, 'minute')
  if (Math.abs(min) < 48 * 60) return rtf.format(Math.round(min / 60), 'hour')
  return rtf.format(Math.round(min / 1440), 'day')
}

/* ─── 6. Bilan de la semaine (the assistant): summary, 3 biggest changes, Focus = the coach's tip ─── */

interface StatDiffItem { label: string; prev: number; curr: number; diff: number; higherIsBetter: boolean; pct: boolean }

const KEY_STATS: Array<{ label: string; path: (s: any) => number | null; higherIsBetter?: boolean; pct?: boolean }> = [
  { label: 'CS/min', path: (s) => s.economy.csPerMin },
  { label: 'Gold/min', path: (s) => s.economy.goldPerMin },
  { label: 'Winrate', path: (s) => s.meta.winRate, pct: true },
  { label: 'Kill participation', path: (s) => s.combat.killParticipation, pct: true },
  { label: 'DMG/min', path: (s) => s.combat.damagePerMin },
  { label: 'Vision / min', path: (s) => s.vision.visionScorePerMin },
  { label: 'Gold diff @15', path: (s) => s.laning.goldDiff15 },
  { label: 'CS diff @15', path: (s) => s.laning.csDiff15 },
  { label: 'Solo kills', path: (s) => s.combat.soloKills },
  { label: 'Wards destroyed', path: (s) => s.vision.wardsDestroyed },
]

/** The 3 biggest changes between the last two stat snapshots (DECISIONS 02/12: 3, not 5), by relative change. */
function computeStatDiffs(snapshots: any[]): StatDiffItem[] {
  if (snapshots.length < 2) return []
  const prev = snapshots[snapshots.length - 2].stats
  const curr = snapshots[snapshots.length - 1].stats
  const diffs: StatDiffItem[] = []
  for (const stat of KEY_STATS) {
    let pv: number | null = null
    let cv: number | null = null
    try { pv = stat.path(prev); cv = stat.path(curr) } catch { continue }
    if (pv == null || cv == null) continue
    diffs.push({ label: stat.label, prev: pv, curr: cv, diff: cv - pv, higherIsBetter: stat.higherIsBetter ?? true, pct: !!stat.pct })
  }
  // Relative change, so a +40 gold/min doesn't always beat a +1.0 CS/min.
  const rel = (d: StatDiffItem) => Math.abs(d.diff) / Math.max(Math.abs(d.prev), 1)
  return diffs.filter((d) => d.diff !== 0).sort((a, b) => rel(b) - rel(a)).slice(0, 3)
}

const fmtStat = (v: number, pct: boolean) => (pct ? `${nf(v, 1)} %` : nf(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2))

function WeekBlock() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const fundamentals = useLocalizedFundamentals()
  const objectiveLabel = useCallback((id: string) => fundamentals.flatMap((c) => c.fundamentals).find((f) => f.id === id)?.label ?? id, [fundamentals])
  const report = useCachedQuery<AssistantReport | null>('assistant:weekly', () => window.api.getAssistantReport('weekly', null).catch(() => null)).data
  const { data: snapshots = NO_ROWS } = useCachedQuery<any[]>(SNAPSHOTS_KEY, fetchSnapshots)
  const diffs = computeStatDiffs(snapshots)
  const coach = useCoachAxis()
  const focus: AssistantInsight | null = report?.insights.find((i) => i.focus) ?? report?.insights[0] ?? null
  const focusText = focus ? (() => {
    const params: Record<string, string | number> = { ...focus.params }
    for (const [k, kind] of Object.entries(focus.paramKinds ?? {})) if (kind === 'objective' && typeof params[k] === 'string') params[k] = objectiveLabel(params[k] as string)
    return t(focus.messageKey, params)
  })() : null
  const s = report?.summary

  return (
    <Block title={t('dashboard.v3.week.title')} icon={<Sparkles className="h-4 w-4" aria-hidden />} link={{ to: '/stats?tab=semaine', text: t('dashboard.v3.analyseLink') }} className="md:col-span-2 lg:col-span-1">
      <p className="text-sm text-ink">
        {s && s.games > 0 ? (
          <>
            <b className="font-semibold text-ink-hi">{t('dashboard.v3.week.games', { count: s.games })}</b>
            {t('dashboard.v3.week.summary', { wins: s.wins, winrate: s.winrate ?? 0, reviewed: s.reviewed })}
            {s.previousGames > 0 && s.previousWinrate != null && <> {t('dashboard.v3.week.previous', { winrate: s.previousWinrate })}</>}
          </>
        ) : report === undefined ? '…' : t('dashboard.v3.week.noGames')}
      </p>
      <div className="flex flex-col gap-[3px]">
        <p className="mb-px text-xs text-ink-low">{t('dashboard.v3.week.changes')}</p>
        {diffs.length === 0 ? <p className="text-[13px] text-ink-low">{t('dashboard.v3.week.noChanges')}</p> : diffs.map((d) => {
          const good = d.higherIsBetter ? d.diff > 0 : d.diff < 0
          const gap = d.pct ? `${nf(Math.abs(d.diff), 1)} pts` : fmtStat(Math.abs(d.diff), false)
          return (
            <div key={d.label} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_74px] items-baseline gap-2 text-[13.5px] tabular-nums sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_82px]">
              <span className="truncate text-ink">{d.label}</span>
              <s className="text-ink-low">{fmtStat(d.prev, d.pct)}</s>
              <span className="text-ink-low" aria-hidden>→</span>
              <b className="font-semibold text-ink-hi">{fmtStat(d.curr, d.pct)}</b>
              <em className={cn('text-right font-semibold not-italic', good ? 'text-win' : 'text-fatale')}>{d.diff > 0 ? '▲ +' : '▼ −'}{gap}</em>
            </div>
          )
        })}
      </div>
      {(coach || focusText) && (
        <p className="mt-auto flex items-center gap-1.5 text-[13px] text-ink-low">
          <Target className="h-3.5 w-3.5 shrink-0 text-[var(--dash-gold)]" aria-hidden />
          <span className="min-w-0 line-clamp-2" title={coach ? undefined : focusText ?? undefined}>
            {t('dashboard.v3.week.focus')} {coach ? t('dashboard.v3.week.coachFocus', { axis: objectiveLabel(coach) }) : `« ${focusText} »`}
            {!coach && focus && focus.support > 0 && <>, {t('dashboard.v3.week.support', { count: focus.support })}</>}
          </span>
          <button type="button" className="ml-auto shrink-0 whitespace-nowrap text-[var(--dash-gold)] hover:underline" onClick={() => navigate(coach ? '/plan' : '/session')}>
            {coach ? t('dashboard.v3.goal.plan') : t('dashboard.v3.week.makeGoal')}
          </button>
        </p>
      )}
    </Block>
  )
}

/** The coach's active plan axis (« coach humain d'abord »), from the player's first group that has a plan. */
function useCoachAxis(): string | null {
  const { groups } = useCollab()
  const ids = groups.map((g) => g.id).join(',')
  const [axis, setAxis] = useState<string | null>(null)
  useEffect(() => {
    if (!ids || !window.api.devPlanGetMine) { setAxis(null); return }
    let alive = true
    Promise.all(ids.split(',').map((id) => window.api.devPlanGetMine!(id).catch(() => null)))
      .then((plans) => {
        const plan = plans.find((p): p is DevPlan => !!p)
        if (alive) setAxis(plan?.axes.find((a) => a.status === 'active')?.fundamentalId ?? null)
      })
    return () => { alive = false }
  }, [ids])
  return axis
}
