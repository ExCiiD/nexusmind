/**
 * Stats collectives. Lot 13 (maquette v2/38) then Lot 20 rév. 2 (DIRECTION « Lot 20 » + « Révision 2 », maquettes
 * v2/46-stats-*): « où on en est dans le temps », three tabs (`view`) under ONE filter bar (source, period, Joueurs):
 *  - Stats: 5 team KPIs and the players table (best / worst highlighted), foldable into one line of chips (« Joueurs et
 *    KPI »); the lower panel: « Qui porte l'équipe » or the player's detail (CollectiveDetail: « Liste + fiche »,
 *    « Stats détaillées »);
 *  - Fiches de session: the recap (CollectiveRecap), no curve;
 *  - Objectifs: the tiles, the gold gap, the frieze (TeamObjectivesTab) and, beside them, the preparation per objective and
 *    the crossmap (CollectiveObjectivesAside).
 * « Joueurs » (CollectivePlayersMenu) decides who counts: an unchecked player leaves the team's averages, computed again
 * from the rows already there (collectiveRecapCore, no second aggregator), and stays visible, greyed.
 * The page never scrolls (1024 / 1440 / 1920): each tab's content scrolls in its own panel.
 *
 * Data: computeCollectiveStats (docs/contracts/lot13-stats-collectives.md) when the build has it; else the endpoints the
 * tabs used before, and then no delta, curve or period filter: never a made-up value. Cached per filter.
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronRight, ChevronUp, Loader2, RefreshCw, X } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { useCollab } from '@/hooks/useCollab'
import { compareByRole } from '@/lib/championRoles'
import type { Team } from '@/lib/ipc'
import { riotErrorText } from '@/lib/riotErrors'
import { useGuestMarks } from '@/components/team/GuestMark'
import { useBackgroundJobsStore } from '@/store/useBackgroundJobsStore'
import { samePerson } from '@/lib/personMatch'
import { useTeamSection } from '@/components/team/TeamSection'
import { canWriteTryouts } from '@/lib/tryoutsView'
import { TeamObjectivesTab } from '@/components/analyst/TeamObjectivesTab'
import { ImportSlotContext, ImportedGamesButton, ImportedGamesDrawer, useImportedGames, useImporter } from './CollectiveImports'
import { useRosterEntries } from '@/components/team/PlayerStatusBadge'
import { statusOfStatsRow } from '@/lib/laneSlotsCore'
import { guestIdOfStatsRow } from '@/lib/guestMarkCore'
import {
  fromCollective, kpiDelta, sortPlayers, teamExtremes, teamTotals, weeklyTrend, weeklyWinRates,
  type SortKey, type StatsPeriod, type StatsSource, type StatsWeek, type ViewStats,
} from '@/lib/collectiveStatsView'
import { countedTotals, countedWeeks, sheetOf } from '@/lib/collectiveRecapCore'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CarryPanel, Delta, KpiStrip, PlayerCards, PlayersTable, ExtremesLegend, type Kpi } from './CollectiveStatsParts'
import { PlayersMenu, entryOfRow, useCountedPlayers } from './CollectivePlayersMenu'
import { DetailedStats, KpiBand, ListAndSheet, type DetailView } from './CollectiveDetail'
import { SheetsRecap } from './CollectiveRecap'
import { ObjectivesAside } from './CollectiveObjectivesAside'
import { ReviewCentre, useSessionsReview } from '@/pages/TeamSessions/SessionsReviewPage'
import { reviewPlayers } from '@/lib/sessionsReviewView'
import { EmptyState } from '@/components/ui/data-state'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { teamRecap, type TeamGameRecord } from '@/lib/teamRecapCore'
import { COLLECTIVE_MIN_KEY, COLLECTIVE_UNPLANNED_KEY, collectiveExcludedKey, collectiveRolesKey } from '@/lib/collectiveFilterStore'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildCollectiveSource } from '@/lib/statsExport/sources/collective'
import { championDisplayName } from '@/lib/championDisplay'
import { FirstRunInvite, GamesCoverage, GamesFriezeV2, ObjectiveWinrates, RecapView, useGameLinks } from './CollectiveTeamViews'

type Stats = ViewStats
/**
 * v2 (10/12): « Récap » (the team's own figures), « Parties » (every game played together: the team sheet and the
 * frieze; it replaced « Fiches de session »), « Joueurs » (the players table, the old « Stats »), « Fiche joueur », « Objectifs ».
 */
export type CollectiveView = 'recap' | 'games' | 'stats' | 'player' | 'objectives'
type GamesPanel = 'sheet' | 'frieze'
const GAMES_PANEL_KEY = 'ascend.collective.gamesPanel'
/** « compter les sessions d'équipe non planifiées » (on by default: they are games played together; off = only planned ones). */
const UNPLANNED_KEY = COLLECTIVE_UNPLANNED_KEY
const rolesKey = collectiveRolesKey
const excludedKey = collectiveExcludedKey
const readJson = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fallback } catch { return fallback } }
/** The shared filters' part of a cache key (same choice = same key). */
const filtersPart = (unplanned: boolean, roles: Record<string, string>, excluded: readonly string[]) =>
  `${unplanned ? 'u1' : 'u0'}|${Object.entries(roles).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(',')}|${[...excluded].sort().join(',')}`
const SOURCES: StatsSource[] = ['all', 'flex', 'scrim', 'tournament']
const PERIODS: StatsPeriod[] = ['7d', '30d', 'split', 'season']
/** « Au moins X joueurs du roster » (restored 04/12): a game counts when X roster players play it together. 2 to 5 (IPC). */
const MIN_CHOICES = [2, 3, 4, 5] as const
const MIN_KEY = COLLECTIVE_MIN_KEY
/** The lower panel's tabs: « Qui porte l'équipe », the player's detail. */
type Lower = 'carry' | 'detail'
const LOWER_KEY = 'ascend.collective.lower'
const FOLD_KEY = 'ascend.collective.folded'
const DETAIL_KEY = 'ascend.collective.detailView'
const readKey = <T extends string>(k: string, ok: readonly T[], fallback: T): T => { try { const v = localStorage.getItem(k) as T | null; return v && ok.includes(v) ? v : fallback } catch { return fallback } }
const writeKey = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private window */ } }
const CACHE = 'nexusmind:collectiveStats:'
const cacheKey = (teamId: string, source: StatsSource, min: number, period: StatsPeriod) => `${CACHE}${teamId}:${source}:${source === 'scrim' || source === 'tournament' ? 0 : min}:${period}`
const readCache = (k: string): Stats | null => { try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) as Stats : null } catch { return null } }
const writeCache = (k: string, s: Stats) => { try { localStorage.setItem(k, JSON.stringify(s)) } catch { /* full or private */ } }
/** The combined stats the old Dashboard cached (per min. together): read once so the page opens filled. */
const legacyCombined = (teamId: string, min: number): Stats | null => {
  try { const all = JSON.parse(localStorage.getItem(`nexusmind:combinedStats:${teamId}`) ?? '{}') as Record<string, Stats>; return all[String(min)] ?? null } catch { return null }
}

type Row = Stats['players'][number]

export function CollectiveStatsTab({ team, view = 'recap' }: { team: Team; view?: CollectiveView }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { myUserId } = useCollab()
  const [source, setSource] = useState<StatsSource>('all')
  const [period, setPeriod] = useState<StatsPeriod>('30d')
  const [minTogether, setMinState] = useState<number>(() => Number(readKey(MIN_KEY, MIN_CHOICES.map(String), '3')))
  const setMinTogether = (n: number) => { setMinState(n); writeKey(MIN_KEY, String(n)) }
  const [stats, setStats] = useState<Stats | null>(null)
  // No column by default: the lane order (DECISIONS 02/12); a header click sorts.
  const [sortKey, setSortKey] = useState<SortKey | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [phoneTable, setPhoneTable] = useState(false)
  const [lower, setLowerState] = useState<Lower>(() => readKey<Lower>(LOWER_KEY, ['carry', 'detail'], 'carry'))
  const setLower = (k: Lower) => { setLowerState(k); writeKey(LOWER_KEY, k) }
  const [folded, setFoldedState] = useState(() => readKey(FOLD_KEY, ['1', '0'], '0') === '1')
  const setFolded = (v: boolean) => { setFoldedState(v); writeKey(FOLD_KEY, v ? '1' : '0') }
  const [detailView, setDetailViewState] = useState<DetailView>(() => readKey<DetailView>(DETAIL_KEY, ['list', 'detailed'], 'list'))
  const setDetailView = (v: DetailView) => { setDetailViewState(v); writeKey(DETAIL_KEY, v) }
  const guestMarks = useGuestMarks(team.groupId)
  const rosterEntries = useRosterEntries(team.groupId)
  // v2 (10/12): the shared filters, set in any tab and read by all (kept per team).
  const [unplanned, setUnplannedState] = useState(() => readKey(UNPLANNED_KEY, ['1', '0'], '1') === '1')
  const setUnplanned = (v: boolean) => { setUnplannedState(v); writeKey(UNPLANNED_KEY, v ? '1' : '0') }
  const [roles, setRolesState] = useState<Record<string, string>>(() => readJson(rolesKey(team.id), {}))
  const setRole = (memberId: string, role: string | null) => setRolesState((r) => {
    const next = { ...r }
    if (role) next[memberId] = role; else delete next[memberId]
    writeKey(rolesKey(team.id), JSON.stringify(next))
    return next
  })
  // The rows « Joueurs » leaves out of « min du roster »: the user's choice, kept as row ids (never derived from a result).
  const [excluded, setExcluded] = useState<string[]>(() => readJson(excludedKey(team.id), []))
  const [gamesPanel, setGamesPanelState] = useState<GamesPanel>(() => readKey<GamesPanel>(GAMES_PANEL_KEY, ['sheet', 'frieze'], 'sheet'))
  const setGamesPanel = (v: GamesPanel) => { setGamesPanelState(v); writeKey(GAMES_PANEL_KEY, v) }
  const key = `${cacheKey(team.id, source, minTogether, period)}|${filtersPart(unplanned, roles, excluded)}`
  // 03/12: « Fiche joueur », the player sheet that was Sessions d'équipe › Fiche individuelle, over the same source and
  // period (the review reads 30 days or the season); the player is in the URL (?player=<user id | guest:id>).
  const [params, setParams] = useSearchParams()
  const pickPlayer = useCallback((id: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', 'player'); n.set('player', id); return n }, { replace: true }), [setParams])
  const visited = useRef<string | null>(null)
  const lot13 = typeof window.api.computeCollectiveStats === 'function'
  // 02/12: the compute is a background job (useBackgroundJobsStore.runStats): the user can leave the page, the global
  // indicator shows it, a second click while it runs starts nothing; the result is saved and shown when it lands.
  const live = useBackgroundJobsStore((st) => st.statsLive[key])
  const liveJob = useBackgroundJobsStore((st) => st.jobs.find((j) => j.kind === 'stats' && j.scoutId === key))
  const runStats = useBackgroundJobsStore((st) => st.runStats)
  const cancelJob = useBackgroundJobsStore((st) => st.cancelJob)
  const loading = live?.status === 'running'
  const progress = liveJob && liveJob.total > 0 ? { done: liveJob.done, total: liveJob.total } : null
  useEffect(() => { if (live?.status === 'done' && live.result) setStats(live.result as Stats) }, [live?.status, live?.finishedAt, live?.result])

  const compute = useCallback((refresh = false) => {
    const teamId = team.id
    void runStats({
      key,
      // 10/12: « Annuler » stops the main-process work too (electron/main/cancellableWork.ts).
      workKey: `collective:${teamId}`,
      label: t('team.collective.jobLabel', { name: team.name }),
      run: async (report) => {
        const off = window.api.onCollectiveStatsProgress?.((pr) => { if (pr.teamId === teamId) report(pr.done, pr.total) })
        try {
          let res: Stats
          // A build without the call, or an answer without rows (an older backend behind it): the per-source calls.
          const lot13Res = window.api.computeCollectiveStats ? await window.api.computeCollectiveStats(teamId, { source, period, minTogether, refresh, unplanned, roles, excluded }) : null
          if (lot13Res && Array.isArray(lot13Res.players) && lot13Res.team) {
            res = fromCollective(lot13Res)
          } else if (source === 'all') {
            const opts = { minTogether, source, period } as { minTogether?: number }
            res = await window.api.computeCombinedStats(teamId, opts)
          } else if (source === 'flex') res = await window.api.computeTeamSynergyStats(teamId, { minTogether })
          else res = await window.api.computeCustomStats(teamId, source)
          // Saved here, not in the page: the result is kept even when it lands after the page was left.
          writeCache(key, res)
          return res
        } finally { off?.() }
      },
      onDone: ({ error }) => {
        if (error) toast({ title: t('team.stats.failed', { defaultValue: 'Failed to compute stats' }), description: riotErrorText(error, t), variant: 'destructive' })
      },
    })
  }, [source, minTogether, period, team.id, team.name, key, toast, t, runStats, unplanned, roles, excluded])

  // Open on the cached result of this filter; a filter never computed computes at once, except on the first visit
  // (a flex compute reads Riot: the user starts it).
  useEffect(() => {
    const cached = readCache(key) ?? (source === 'all' && key.endsWith(`|${filtersPart(true, {}, [])}`) ? legacyCombined(team.id, minTogether) : null)
    // v2: a change of the shared filters keeps the figures on screen while they are computed again (in memory).
    const filtersOnly = visited.current != null && visited.current.split('|')[0] === key.split('|')[0]
    if (cached || !filtersOnly) setStats(cached)
    const first = visited.current == null
    visited.current = key
    if (!cached && !first) void compute()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per filter
  }, [key])

  const markOf = useCallback((p: { memberId: string; guestId?: string | null }) => guestMarks.markOf(p.guestId ?? guestIdOfStatsRow(p.memberId, team.members ?? [], rosterEntries)), [guestMarks, team.members, rosterEntries])
  // One row per person (beta.35 duplicates): a trial player listed as a member and as a guest keeps the row with the most
  // games (shared matcher: guest id, puuid, Riot ID / name). Every row stays: the menu decides who counts, not who shows.
  const rows = useMemo(() => {
    if (!stats) return [] as Row[]
    const once: Row[] = []
    for (const p of [...stats.players].sort((a, b) => b.gamesPlayed - a.gamesPlayed)) {
      const keys = { guestId: p.guestId ?? null, puuid: (p as { puuid?: string | null }).puuid ?? null, name: p.displayName }
      if (!once.some((q) => samePerson({ guestId: q.guestId ?? null, puuid: (q as { puuid?: string | null }).puuid ?? null, name: q.displayName }, keys))) once.push(p)
    }
    return once.sort(compareByRole)
  }, [stats])
  const isGuest = useCallback((p: { memberId: string; guestId?: string | null }) => !!markOf(p), [markOf])
  const sel = useCountedPlayers(team.groupId, rows, team.members ?? [], isGuest)
  const counted = useMemo(() => rows.filter((p) => sel.counted(p)), [rows, sel])
  const out = useMemo(() => rows.filter((p) => !sel.counted(p)), [rows, sel])
  // Export des stats (12/12): built from this view only (the counted players, the games the filters keep), same rights.
  const exportSource = useMemo(() => {
    if (!stats || stats.matchCount === 0) return null
    const lang = exportLang(i18n.language)
    const periodWord = t(`team.lot20.periods.${period}`)
    const filters = [
      { label: t('statsExport.filter.source'), value: t(`team.collective.sources.${source}`) },
      { label: t('statsExport.filter.period'), value: periodWord },
      ...(source === 'scrim' || source === 'tournament' ? [] : [{ label: t('statsExport.filter.min'), value: String(minTogether) }]),
      { label: t('statsExport.filter.players'), value: `${counted.length} / ${rows.length}` },
    ]
    return buildCollectiveSource({ stats: { ...stats, players: counted }, teamName: team.name, teamTag: team.tag ?? undefined, filters, period: periodWord, champName: championDisplayName }, t, lang)
  }, [stats, counted, rows.length, source, period, minTogether, team.name, team.tag, t, i18n.language])
  // v2: the players seen at several roles in the team games (the role filter is offered for them only).
  const multiRole = rows.filter((p) => (stats?.rolesPlayed?.[p.memberId]?.length ?? 0) >= 2 || !!roles[p.memberId])
  const onPlayers = (next: string[] | null) => {
    sel.set(next)
    const keep = new Set(next ?? [])
    const ids = next == null ? [] : sel.entries.filter((e) => e.memberId && e.entry.key && !keep.has(e.entry.key)).map((e) => e.memberId as string).sort()
    setExcluded(ids)
    writeKey(excludedKey(team.id), JSON.stringify(ids))
  }
  // The same filters for the player sheet (the review's ids: user id, or guest:<id>).
  const reviewIdOf = (memberId: string) => {
    const p = rows.find((r) => r.memberId === memberId)
    const e = p ? entryOfRow(p, team.members ?? [], rosterEntries) : null
    return e?.userId ?? (e?.guestId ? `guest:${e.guestId}` : p?.guestId ? `guest:${p.guestId}` : null)
  }
  const reviewFilters = {
    unplanned, minTogether: source === 'scrim' || source === 'tournament' ? 1 : minTogether,
    roles: Object.fromEntries(Object.entries(roles).map(([id, r]) => [reviewIdOf(id), r]).filter(([id]) => !!id)) as Record<string, string>,
    excluded: excluded.map(reviewIdOf).filter((x): x is string => !!x),
  }
  const review = useSessionsReview(view === 'player' ? team.groupId ?? null : null, source, period === '7d' || period === '30d' ? '30d' : 'split', view === 'player' ? reviewFilters : undefined)
  // v2: an event of the frieze opens this PC's recording, else a teammate's YouTube POV (their user ids), else the game.
  const povOwners = (r: TeamGameRecord) => r.roster.map((x) => reviewIdOf(x.memberId)).filter((x): x is string => !!x && !x.startsWith('guest:'))
  const memberName = (memberId: string) => rows.find((p) => p.memberId === memberId)?.displayName ?? null
  const isMeMember = (memberId: string) => !!myUserId && reviewIdOf(memberId) === myUserId
  const links = useGameLinks(povOwners, { nameOf: memberName, isMe: isMeMember })
  const me = useCallback((p: Row) => {
    if (!myUserId) return false
    const e = entryOfRow(p, team.members ?? [], rosterEntries)
    return e?.userId === myUserId
  }, [myUserId, team.members, rosterEntries])
  const nameOf = (p: Row) => (me(p) ? t('team.lot20.you') : p.displayName)
  const roleOf = (p: { role: string }) => t(`team.pool.board.role.${(p.role || '').toUpperCase()}`, { defaultValue: p.role })

  const weeklyOf = stats?.weekly ? (p: { memberId: string }): StatsWeek[] | undefined => stats.weekly?.players[p.memberId] : null
  const trendOf = (p: { memberId: string }) => (weeklyOf ? weeklyTrend(weeklyOf(p)) : null)
  const tableRows = sortPlayers(counted, sortKey, sortDir, trendOf)
  const tableOut = sortPlayers(out, sortKey, sortDir, trendOf)
  const extremes = teamExtremes(counted)
  // The backend's team figures stand while the menu counts exactly the members it computed them for; any other choice
  // reads the checked rows (collectiveRecapCore.countedTotals).
  const backendSet = rows.filter((p) => !markOf(p))
  const exact = counted.length === backendSet.length && backendSet.every((p) => counted.includes(p))
  const recount = stats && stats.matchCount > 0 ? countedTotals(counted, stats.matchCount) : { now: null, before: null }
  const totals = stats && stats.matchCount > 0 ? (exact ? teamTotals(backendSet, stats.matchCount, stats.team?.wins ?? null) : recount.now) : null
  const selected = rows.find((p) => p.memberId === selectedId) ?? (rows.find((p) => me(p)) ?? counted[0] ?? rows[0] ?? null)
  const selectRow = (id: string) => { setSelectedId(id); setLower('detail') }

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
  const tk = exact ? stats?.teamKpis ?? null : null
  const kWr = tk ? tk.winRate : totals?.winRate ?? null
  const kKda = tk?.kda ?? totals?.kda ?? null
  const kPer = tk?.perGame ?? (totals ? { kills: totals.kills, deaths: totals.deaths, assists: totals.assists, wardsPlaced: totals.wardsPlaced, wardsKilled: totals.wardsKilled } : null)
  const kGm = tk?.goldPerMin ?? totals?.goldPerMin ?? null
  const kDm = tk?.damagePerMin ?? totals?.damagePerMin ?? null
  const kVs = tk?.visionPerGame ?? totals?.visionScore ?? null
  const before = exact ? null : recount.before
  const cWeeks = exact ? null : countedWeeks(counted)
  const wrSpark = exact ? (teamWeeks ? weeklyWinRates(teamWeeks) : null) : cWeeks ? cWeeks.map((w) => (w.games > 0 ? (w.wins / w.games) * 100 : null)) : null
  const vsBefore = t(`team.collective.kpi.vsBefore${period === '7d' ? '7' : ''}`)
  const kpis: Kpi[] = totals ? [
    {
      id: 'wr', big: true, label: t('team.collective.kpi.wr'), value: kWr == null ? '—' : `${Math.round(kWr)} %`,
      sub: tk ? t('team.collective.kpi.record', { wins: tk.wins, losses: tk.losses }) : totals.wins != null ? t('team.collective.kpi.record', { wins: totals.wins, losses: totals.games - totals.wins }) : t('team.collective.kpi.wrPooled'),
      delta: exact
        ? (prev && prev.matchCount > 0 && kWr != null ? <Delta value={kpiDelta(kWr, stats?.previousKpis?.winRate ?? (prev.wins / prev.matchCount) * 100)} digits={0} unit=" pts" suffix={vsBefore} /> : null)
        : (before ? <Delta value={kpiDelta(kWr, before.winRate)} digits={0} unit=" pts" suffix={vsBefore} /> : null),
      spark: wrSpark,
    },
    {
      id: 'games', label: t('team.collective.kpi.games'), value: String(stats!.matchCount),
      sub: stats!.sources ? t('team.collective.kpi.sources', stats!.sources) : undefined,
      bar: stats!.sources ? [{ n: stats!.sources.flex, label: 'flex' }, { n: stats!.sources.scrim, label: 'scrim' }, { n: stats!.sources.tournament, label: 'tournament' }] : undefined,
    },
    {
      id: 'kda', label: t('team.collective.kpi.kda'), value: kKda == null ? '—' : nf(kKda, 1),
      sub: kPer ? t('team.collective.kpi.kdaSub', { k: nf(kPer.kills, 1), d: nf(kPer.deaths, 1), a: nf(kPer.assists, 1) }) : undefined,
      delta: exact ? (prev ? <Delta value={kpiDelta(kKda, prev.kda)} /> : null) : before ? <Delta value={kpiDelta(kKda, before.kda)} /> : null,
      spark: exact ? (teamWeeks && teamWeeks.some((w) => w.kda != null) ? teamWeeks.map((w) => (w.games > 0 ? w.kda ?? null : null)) : null) : cWeeks ? cWeeks.map((w) => (w.games > 0 ? w.kda : null)) : null,
    },
    {
      id: 'gm', label: t('team.collective.kpi.gm'), value: kGm == null ? '—' : nf(Math.round(kGm)),
      sub: kDm == null ? undefined : t('team.collective.kpi.dmgm', { v: nf(Math.round(kDm)) }),
      delta: exact ? (prev ? <Delta value={kpiDelta(kGm, prev.goldPerMin)} digits={0} /> : null) : before ? <Delta value={kpiDelta(kGm, before.goldPerMin)} digits={0} /> : null,
      spark: exact && teamWeeks && teamWeeks.some((w) => w.goldPerMin != null) ? teamWeeks.map((w) => (w.games > 0 ? w.goldPerMin ?? null : null)) : null,
    },
    {
      id: 'vs', label: t('team.collective.kpi.vs'), value: kVs == null ? '—' : nf(kVs, 1),
      sub: kPer ? t('team.collective.kpi.wards', { wp: nf(kPer.wardsPlaced, 1), wk: nf(kPer.wardsKilled, 1) }) : undefined,
      delta: exact ? (prev ? <Delta value={kpiDelta(kVs, prev.visionScore)} /> : null) : before ? <Delta value={kpiDelta(kVs, before.visionScore)} /> : null,
      spark: exact && teamWeeks && teamWeeks.some((w) => w.visionScore != null) ? teamWeeks.map((w) => (w.games > 0 ? w.visionScore ?? null : null)) : null,
    },
  ] : []
  const phoneKpis = kpis.filter((k) => k.id !== 'gm')

  // ── Header controls (02/12: imports in the page; Lot 20: Parties importées · Importer for the staff, Actualiser) ────
  const imported = useImportedGames(team.id)
  const [drawer, setDrawer] = useState(false)
  // A new or deleted game changes the figures: read them again, in the background.
  const afterImport = () => { void imported.reload(); compute(true) }
  const importer = useImporter(team, afterImport)
  const teamSection = useTeamSection()
  const myGroup = teamSection.groups.find((g) => g.id === team.groupId) ?? teamSection.group
  const staff = !!myGroup && canWriteTryouts(myGroup.myRole, myGroup.myStaffRoles)
  const importSlot = useContext(ImportSlotContext)
  const isImported = source === 'scrim' || source === 'tournament'
  const refresh = (
    <button type="button" onClick={() => { void compute(true) }} disabled={loading || (!isImported && (team.members ?? []).length < minTogether)}
      className="flex h-7 items-center gap-1.5 rounded-md border border-rule-strong px-2.5 text-xs font-medium text-ink-hi hover:bg-raised disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
      {/* Under 1280 px, the icon alone at rest (4 tabs share the row); the progress always reads. */}
      <span className={cn(!loading && 'sr-only xl:not-sr-only')}>{loading ? (progress ? t('team.collective.progress', { done: progress.done, total: progress.total }) : t('team.collective.computing')) : stats ? t('team.stats.refresh', { defaultValue: 'Refresh' }) : t('team.collective.compute')}</span>
    </button>
  )
  // 10/12 « chargement infini »: a running compute can be stopped from here (and from the jobs indicator).
  const cancelBtn = loading && liveJob ? (
    <button type="button" onClick={() => cancelJob(liveJob.id)} data-testid="collective-cancel"
      className="flex h-7 items-center gap-1 rounded-md px-2 text-xs text-ink-low hover:bg-raised hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
      <X className="h-3.5 w-3.5" aria-hidden />{t('team.collective.cancel')}
    </button>
  ) : null
  const headerControls = (
    <span className="flex items-center gap-2" data-import-controls>
      {staff && <ImportedGamesButton count={imported.games?.length ?? null} onOpen={() => setDrawer(true)} />}
      {staff && importer.button}
      {refresh}
      {cancelBtn}
      <ExportMenu source={exportSource} compact />
    </span>
  )

  // ── Filter bar (one for the three tabs) ──────────────────────────────────────────────────────────────────────
  const seg = (on: boolean) => cn('h-8 px-2.5 text-xs font-medium transition-colors xl:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')
  const filters = (
    <div className="flex shrink-0 flex-wrap items-center gap-2 xl:flex-nowrap" data-filter-bar>
      <div role="group" aria-label={t('team.collective.source')} className="flex overflow-hidden rounded-md border border-rule">
        {SOURCES.map((s) => <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)} className={seg(source === s)}>{t(`team.collective.sources.${s}`)}</button>)}
      </div>
      {lot13 && (
        <div role="group" aria-label={t('team.collective.period')} className="flex overflow-hidden rounded-md border border-rule">
          {PERIODS.map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={seg(period === p)}>{t(`team.lot20.periods.${p}`)}</button>)}
        </div>
      )}
      {/* Imported scrims and tournaments are the team's own games: the threshold only filters flex (the cache key says so too). */}
      {!isImported && (
        // Audit 10/12 (I-10.5): the app's own select (it was a native one).
        <Select value={String(minTogether)} onValueChange={(v) => setMinTogether(Number(v))} disabled={loading}>
          <SelectTrigger aria-label={t('team.collective.minTogetherHint', { n: minTogether })} title={t('team.collective.minTogetherHint', { n: minTogether })} data-min-together
            className="h-8 w-auto gap-1.5 rounded-md border-rule bg-transparent px-2 text-xs font-normal text-ink shadow-none">
            {/* A div (the trigger clamps its direct spans, which would undo the responsive label); the number alone, the list says it in full. */}
            <div className="flex items-center gap-1.5"><span className="xl:hidden">{t('team.collective.minTogetherShort')}</span><span className="hidden xl:inline">{t('team.collective.minTogether')}</span>
              <b className="font-semibold tabular-nums text-ink-hi">{minTogether}</b></div>
          </SelectTrigger>
          <SelectContent className="min-w-[11rem]">
            {MIN_CHOICES.map((n) => <SelectItem key={n} value={String(n)} className="text-xs">{t('team.v2.minChoice', { count: n })}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      <PlayersMenu entries={sel.entries} keys={sel.keys} isDefault={sel.isDefault} onChange={onPlayers}
        badge={[Object.keys(roles).length ? t('team.v2.badgeRole', { count: Object.keys(roles).length }) : null, unplanned ? null : t('team.v2.badgePlanned')].filter(Boolean).join(' · ') || null}
        roleOf={(memberId) => {
          const p = memberId ? multiRole.find((x) => x.memberId === memberId) : null
          if (!p) return null
          // Audit 10/12 (I-10.5): every role in view, the counted one lit (it was a native select).
          const current = roles[p.memberId] ?? ''
          const choices = [{ id: '', label: t('team.v2.allRoles') }, ...(stats?.rolesPlayed?.[p.memberId] ?? []).map((r) => ({ id: r.role, label: `${roleOf(r)} · ${r.games}` }))]
          return (
            <>
              <span className="shrink-0 text-ink-low">{t('team.v2.roleLabel')}</span>
              <span role="radiogroup" aria-label={t('team.v2.roleOf', { name: p.displayName })} title={t('team.v2.roleHint', { name: p.displayName })} className="flex min-w-0 flex-wrap overflow-hidden rounded-md border border-rule">
                {choices.map((c) => (
                  <button key={c.id || 'all'} type="button" role="radio" aria-checked={current === c.id} disabled={loading} onClick={() => setRole(p.memberId, c.id || null)}
                    className={cn('h-6 whitespace-nowrap px-2 text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link disabled:opacity-60', current === c.id ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>
                    {c.label}
                  </button>
                ))}
              </span>
            </>
          )
        }}
        footer={(
          // Audit 10/12 (I-10.5): the app's switch (it was a native checkbox).
          <label htmlFor="collective-unplanned" className="flex cursor-pointer items-start gap-2.5 text-xs text-ink" data-unplanned>
            <span className="min-w-0 flex-1"><span className="font-semibold text-ink-hi">{t('team.v2.unplanned')}</span><span className="block text-[11px] leading-snug text-ink-low">{t('team.v2.unplannedHint')}</span></span>
            <Switch id="collective-unplanned" checked={unplanned} onCheckedChange={setUnplanned} disabled={loading} aria-label={t('team.v2.unplanned')} className="mt-0.5" />
          </label>
        )} />
      <span className="ml-auto flex items-center gap-2">
        {!importSlot && headerControls}
        {updated && <span className="text-xs text-ink-low md:hidden">{t('team.collective.updated', { when: updated })}</span>}
      </span>
    </div>
  )
  const importParts = (
    <>
      {importSlot && createPortal(headerControls, importSlot)}
      {importer.banner}
      <ImportedGamesDrawer open={drawer} onOpenChange={setDrawer} games={imported.games} onDeleted={afterImport} staff={staff} />
    </>
  )
  const computingLine = loading && stats && (
    <p className="flex shrink-0 items-center gap-2 text-xs text-ink-low" role="status"><Loader2 className="h-3.5 w-3.5 animate-spin" />{progress ? t('team.collective.progressKeep', { done: progress.done, total: progress.total }) : t('team.collective.computingKeep')}</p>
  )
  /** Each tab's content: the rest of the height, scrolling inside (relative keeps absolute descendants in it). */
  const panel = (children: ReactNode, attr?: string) => (
    <div className="relative min-h-0 flex-1 overflow-y-auto" data-tab-panel={attr} data-frieze-host>{children}</div>
  )
  const page = (children: ReactNode, extra?: ReactNode) => (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-collective data-view={view}>
      {filters}
      {importParts}
      {computingLine}
      {children}
      {extra}
    </div>
  )

  // ── Objectifs: the tiles' detail, with or without the stats (the session sheets fill the right column) ────────
  // v2: Objectifs reads the page's games (every game played together, after the shared filters) once they are computed;
  // a result cached before v2 has none and the tab lists the team sessions' games as before.
  const cantCompute = !isImported && (team.members ?? []).length < minTogether
  const invite = (stale: boolean, className?: string) => <FirstRunInvite onRefresh={() => { void compute(true) }} loading={loading} disabled={cantCompute} stale={stale} className={className} />
  if (view === 'objectives' && (stats || !lot13)) {
    const recs = stats?.games
    const byKey = new Map((recs ?? []).map((r) => [r.key, r]))
    return page(panel(
      team.groupId
        ? <TeamObjectivesTab groupId={team.groupId} page={{ source, period }}
            aside={<ObjectivesAside team={(stats?.allSheets ?? stats?.sessionSheets)?.team ?? null} />}
            records={recs}
            // Audit 10/12 (I-10.7): never the old « Écart d'or moyen » curve (moved to Récap): the winrates, or the invitation.
            lead={{ label: t('team.v2.wrAndGold'), node: recs ? <ObjectiveWinrates recap={teamRecap(recs)} /> : invite(!!stats, 'h-full min-h-[18rem]') }}
            onOpenGame={recs ? (id) => { const r = byKey.get(id); if (r) links.openGame(r) } : undefined}
            onOpenEvent={recs ? (id, at) => { const r = byKey.get(id); if (r) void links.openEvent(r, at) } : undefined} />
        : <p className="text-sm text-ink-low">{t('team.noGroup')}</p>,
      'objectives',
    ), links.sheet)
  }

  // ── Fiche joueur: a player's team sheet over the sessions of the filters (it scrolls inside, the page never does) ──
  if (view === 'player') {
    // Audit v2 (10/12): a link to a player with no sheet here (a trial candidate with no game with the team over these
    // sessions) said so nowhere and showed the first player's sheet. Now it says it, and offers the team's sheets.
    const wanted = params.get('player')
    const missing = !!wanted && !!review.data && !reviewPlayers(review.data.players, 1).some((p) => p.memberId === wanted)
    const wantedName = missing
      ? rosterEntries.find((r) => (wanted.startsWith('guest:') ? r.guestId === wanted.slice(6) : r.userId === wanted))?.displayName ?? null
      : null
    return page(
      <div className="flex min-h-0 flex-1 flex-col" data-tab-panel="player">
        {team.groupId && missing
          ? <EmptyState className="m-auto max-w-lg" title={wantedName ? t('team.collective.noSheetFor', { name: wantedName }) : t('team.collective.noSheet')}
              description={t('team.collective.noSheetBody')}
              action={{ label: t('team.collective.noSheetBack'), onClick: () => setParams((p) => { const n = new URLSearchParams(p); n.delete('player'); return n }, { replace: true }) }} />
          : team.groupId
          ? <ReviewCentre groupId={team.groupId} review={review} tab="player" single min={1} playerId={params.get('player') ?? (staff ? null : myUserId ?? null)} onTab={() => undefined} onPlayer={pickPlayer} />
          : <p className="text-sm text-ink-low">{t('team.noGroup')}</p>}
      </div>,
    )
  }

  // ── States ───────────────────────────────────────────────────────────────────────────────────────────────────
  if (!stats) {
    return page(
      loading ? (
        <div className="rounded-lg border border-dashed border-rule-strong p-8 text-center" data-state="computing">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand" /><p className="mt-3 text-sm text-ink">{t('team.collective.computingLong')}</p>
        </div>
      ) : <div className="min-h-0 flex-1 overflow-y-auto">{invite(false, 'min-h-full')}</div>,
    )
  }
  if (stats.matchCount === 0 && (view === 'stats' || view === 'recap' || view === 'games')) {
    return page(
      <div className="mx-auto max-w-md rounded-lg border border-dashed border-rule-strong p-6" data-state="source-empty">
        <p className="text-sm font-semibold text-ink-hi">{t(`team.collective.noneTitle.${source}`)}</p>
        <p className="mt-1 text-xs text-ink-low">{isImported ? t('team.collective.noneImported') : t('team.collective.noneFlex', { n: minTogether })}</p>
        {isImported && staff && <button type="button" onClick={() => setDrawer(true)} className="mt-3 text-xs font-semibold text-link hover:underline">{t('team.collective.imports.title')} ›</button>}
      </div>,
    )
  }

  // The player's team sheet: the « Fiche joueur » tab of this page (03/12; it was Sessions d'équipe › Fiche individuelle).
  const openTeamSheet = (p: Row) => {
    const e = entryOfRow(p, team.members ?? [], rosterEntries)
    // The review's player id: the user id, or guest:<id>.
    const who = e?.userId ?? (e?.guestId ? `guest:${e.guestId}` : p.guestId ? `guest:${p.guestId}` : p.memberId)
    pickPlayer(who)
  }
  const countedSheets = counted.map((p) => sheetOf(stats.sessionSheets, p)).filter((s): s is NonNullable<typeof s> => !!s)

  // A result computed before v2 has no per-game records: the team figures ask for one refresh.
  const needsRefresh = !stats.games
  const refreshHint = needsRefresh && (
    <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-brand/40 bg-brand/[0.06] px-4 py-2.5" data-state="needs-refresh">
      <p className="min-w-0 flex-1 text-xs text-ink">{t('team.v2.needsRefresh')}</p>
      <button type="button" onClick={() => compute(true)} disabled={loading} className="h-8 rounded-md bg-brand px-3 text-xs font-semibold text-ground hover:brightness-110 disabled:opacity-60">{t('team.stats.refresh', { defaultValue: 'Refresh' })}</button>
    </div>
  )
  const records: TeamGameRecord[] = stats.games ?? []

  // ── Récap (v2): the team's own figures ───────────────────────────────────────────────────────────────────────
  if (view === 'recap') {
    // Audit 10/12 (I-10.7): figures from before v2 have no games: the KPI band, then the invitation (not empty cards).
    if (needsRefresh) {
      return page(panel(
        <div className="flex min-h-full flex-col gap-3"><div className="hidden md:block"><KpiStrip kpis={kpis} /></div>{invite(true, 'flex-1')}</div>,
        'recap',
      ))
    }
    return page(panel(
      <RecapView recap={teamRecap(records)} kpis={<div className="hidden md:block"><KpiStrip kpis={kpis} /></div>} sourceHint={refreshHint || undefined} />,
      'recap',
    ))
  }

  // ── Parties (v2): every game played together; the team sheet over all of them, or the frieze ─────────────────
  if (view === 'games') {
    return page(
      <div className="flex min-h-0 flex-1 flex-col gap-2" data-tab-panel="games">
        {gamesPanel === 'sheet' && refreshHint}
        <div className="flex shrink-0 flex-wrap items-end gap-x-3 border-b border-rule">
          <div role="tablist" aria-label={t('team.v2.tabs.games')} className="flex items-center gap-1">
            {(['sheet', 'frieze'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={gamesPanel === k} onClick={() => setGamesPanel(k)}
                className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', gamesPanel === k ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                {t(`team.v2.gamesPanel.${k}`)}
              </button>
            ))}
          </div>
          {!needsRefresh && <span className="ml-auto pb-1.5"><GamesCoverage records={records} /></span>}
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto" data-games-scroll data-frieze-host>
          {gamesPanel === 'sheet'
            ? (
              <SheetsRecap
                sheets={stats.allSheets ?? stats.sessionSheets} previous={stats.allSheets ? stats.sessionSheets : null} rows={[...counted, ...out]}
                radarBefore={stats.allSheets && stats.previousAllSheets?.team?.gamesCounted && (period === '7d' || period === '30d')
                  ? { sheets: stats.previousAllSheets, label: t(`team.v2.periodBefore_${period}`) } : null}
                counted={(p) => sel.counted(p)} nameOf={nameOf} roleOf={roleOf}
                onWiden={period !== 'season' ? () => setPeriod('season') : undefined}
                onPlan={() => navigate('/planning')} canPlan={staff}
                onOpenSessions={() => navigate('/team-sessions')}
                allGames={!!stats.allSheets}
              />
            )
            : needsRefresh ? invite(true, 'min-h-full') : <GamesFriezeV2 records={records} povOwners={povOwners} nameOf={memberName} isMe={isMeMember} />}
        </div>
      </div>,
    )
  }

  // ── Stats ────────────────────────────────────────────────────────────────────────────────────────────────────
  const table = (
    <PlayersTable
      rows={tableRows} guests={tableOut} totals={totals}
      sortKey={sortKey} sortDir={sortDir} onSort={onSort}
      markOf={markOf} weeklyOf={weeklyOf}
      statusOf={(p) => statusOfStatsRow(p, rosterEntries, markOf(p)?.kind === 'trial')}
      extremes={extremes}
      selectedId={lower === 'detail' ? selected?.memberId ?? null : null} onSelect={selectRow}
      outOf={(p) => !sel.counted(p)} nameOf={(p) => nameOf(p as Row)}
      teamLabel={t('team.lot20.teamRow', { count: counted.length })}
    />
  )
  const foldButton = (
    <button type="button" onClick={() => setFolded(!folded)} aria-expanded={!folded}
      className="flex h-7 items-center gap-1 rounded-md border border-rule px-2 text-xs text-ink hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
      {folded ? t('team.lot20.unfold') : t('team.lot20.fold')}{folded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronUp className="h-3.5 w-3.5" aria-hidden />}
    </button>
  )
  // Folded (rév. 2): the KPIs fold too, into the card's title; one chip per player opens his detail.
  const foldedCard = (
    <section aria-label={t('team.lot20.foldedTitle')} className="shrink-0 rounded-lg border border-rule bg-surface px-3.5 py-2.5" data-folded>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{t('team.lot20.foldedTitle')}</h3>
        <span className="text-xs text-ink-low">
          {t('team.lot20.foldedTeam')}{' '}
          <b className="text-ink-hi">{kWr == null ? '—' : `${Math.round(kWr)} %`}</b> WR · KDA <b className="text-ink-hi">{kKda == null ? '—' : nf(kKda, 1)}</b> · <b className="text-ink-hi">{kGm == null ? '—' : nf(Math.round(kGm))}</b> gold/min · vision <b className="text-ink-hi">{kVs == null ? '—' : nf(kVs, 1)}</b>
        </span>
        <span className="ml-auto flex items-center gap-2"><span className="hidden text-xs text-ink-low lg:inline">{t('team.lot20.chipHint')}</span>{foldButton}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...tableRows, ...tableOut].map((p) => {
          const on = lower === 'detail' && selected?.memberId === p.memberId
          const isOut = !sel.counted(p)
          return (
            <button key={p.memberId} type="button" onClick={() => selectRow(p.memberId)} aria-pressed={on}
              className={cn('flex h-8 items-baseline gap-2 rounded-md border px-2.5 pt-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'border-brand/70 bg-brand/10' : 'border-rule hover:border-rule-strong', isOut && 'opacity-55')}
              title={isOut ? t('team.lot20.outOfAverage') : undefined}>
              <span className="font-semibold text-ink-hi">{nameOf(p)}</span>
              <span className="text-[10.5px] text-ink-low">{roleOf(p)}</span>
              <span className={cn('tabular-nums', on ? 'font-semibold text-ink-hi' : 'text-ink')}>{Math.round(p.winRate)} %</span>
              <span className="tabular-nums text-ink-low">KDA {nf(p.averages.kda, 2)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
  const lowerTitle = (k: Lower) => (k === 'carry' ? t('team.lot20.carry') : selected ? (me(selected) ? t('team.lot20.detailMe') : t('team.collective.detailOf', { name: selected.displayName })) : t('team.collective.detailTitle'))
  const isMe = !!selected && me(selected)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-collective data-view="stats">
      {filters}
      {importParts}
      {computingLine}

      {/* Desktop and tablet: one screen; the lower panel takes the rest and scrolls inside */}
      <div className="hidden min-h-0 flex-1 flex-col gap-3 md:flex">
        {folded ? foldedCard : (
          <>
            <KpiStrip kpis={kpis} />
            <div className="shrink-0 space-y-1.5">
              <div className="flex items-center justify-between gap-x-4">
                <h3 className="flex items-baseline gap-3 font-display text-base font-bold text-ink-hi">
                  {t('team.collective.players')}
                  <span className="hidden font-sans text-xs font-normal text-ink-low xl:inline">{t('team.collective.playersHint')}</span>
                </h3>
                <span className="flex items-center gap-3">
                  <ExtremesLegend />
                  {updated && <span className="hidden text-[11px] text-ink-low xl:inline">{t('team.collective.updated', { when: updated })}</span>}
                  {foldButton}
                </span>
              </div>
              {table}
            </div>
          </>
        )}
        <section className="flex min-h-[128px] flex-1 flex-col xl:min-h-[200px]" data-lower-panel>
          <div className="flex shrink-0 flex-wrap items-end gap-x-3 border-b border-rule">
            <div role="tablist" aria-label={t('team.collective.lowerPanel')} className="flex items-center gap-1">
              {(['carry', 'detail'] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={lower === k} onClick={() => setLower(k)}
                  className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', lower === k ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                  {lowerTitle(k)}
                </button>
              ))}
            </div>
            <span className="ml-auto flex items-center gap-3 pb-1">
              {lower === 'carry' ? <span className="text-xs text-ink-low">{t('team.lot20.carryHint')}</span> : (
                <>
                  <span className="hidden text-xs text-ink-low lg:inline">{t('team.lot20.detailHint')}</span>
                  <div role="tablist" aria-label={t('team.lot20.detailViews')} className="flex overflow-hidden rounded-md border border-rule">
                    {(['list', 'detailed'] as const).map((v) => (
                      <button key={v} type="button" role="tab" aria-selected={detailView === v} onClick={() => setDetailView(v)}
                        className={cn('h-7 px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', detailView === v ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>
                        {v === 'list' ? t('team.lot20.listAndSheet') : t('team.lot20.detailedStats')}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </span>
          </div>
          {/* The content scrolls in its own box: it never pushes the page, the panel keeps the height left. */}
          <div className="relative mt-3 min-h-0 flex-1 overflow-y-auto" data-lower-scroll>
            {lower === 'carry' && (
              <div className="rounded-lg border border-rule bg-surface px-4 py-3"><CarryPanel members={counted} bare /></div>
            )}
            {lower === 'detail' && selected && (
              <div className={cn('flex flex-col gap-3', detailView === 'list' ? 'h-full min-h-[400px]' : 'min-h-full')} data-player-detail>
                <KpiBand p={selected} team={counted.includes(selected) ? counted : [...counted, selected]} />
                {detailView === 'list'
                  ? <ListAndSheet p={selected} weeks={weeklyOf?.(selected)} sheets={stats.sessionSheets} previous={stats.previousSessionSheets} teamSheets={countedSheets} me={isMe} onOpenSheet={() => openTeamSheet(selected)} />
                  : <DetailedStats p={selected} team={counted.includes(selected) ? counted : [...counted, selected]} sheets={stats.sessionSheets} />}
              </div>
            )}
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
            <PlayerCards rows={[...tableRows, ...tableOut]} markOf={markOf} weeklyOf={weeklyOf} onSelect={(id) => setSelectedId(id)} />
            <button type="button" onClick={() => setPhoneTable(true)} className="flex items-center gap-1 text-sm font-semibold text-link">
              {t('team.collective.fullTable')}<ChevronRight className="h-4 w-4" />
            </button>
            <p className="text-[11px] text-ink-low">{t('team.collective.fullTableHint')}</p>
          </>
        )}
        {selectedId && selected && (
          <div className="space-y-3">
            <KpiBand p={selected} team={counted} />
            <ListAndSheet p={selected} weeks={weeklyOf?.(selected)} sheets={stats.sessionSheets} previous={stats.previousSessionSheets} teamSheets={countedSheets} me={isMe} onOpenSheet={() => openTeamSheet(selected)} />
          </div>
        )}
      </div>
    </div>
  )
}
