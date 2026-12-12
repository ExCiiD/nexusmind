import { useEffect, useState, useMemo } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildPersonalSource } from '@/lib/statsExport/sources/personal'
import { roleWord } from '@/lib/statsExport/fmt'
import { championDisplayName } from '@/lib/championDisplay'
import { useInsightGames } from '@/pages/DetailedStats/StatsInsightsTab'
import { ChampName } from '@/components/ChampName'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useLocalizedFundamental } from '@/lib/constants/useFundamentals'
import { formatKDA, formatGameTime } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import { BarChart3, ChevronDown, ChevronLeft, ChevronRight, FileText, Play, Swords, Trash2, User, Users } from 'lucide-react'
import { Chip } from '@/components/ui/chip'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { MiniTimeline } from '@/components/ui/mini-timeline'
import { useMomentRows } from '@/hooks/useGameMoments'
import { formatGold } from '@/lib/momentView'
import { SeverityGlyph } from '@/components/ui/severity-glyph'
import { SEVERITY_ORDER } from '@/lib/severity'
import { ShareSessionButton } from '@/components/Share/ShareSessionButton'
import { useUserStore } from '@/store/useUserStore'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/data-state'
import { wrText } from '@/lib/winrate'
import { outcomeCounts } from '@/lib/gameResult'
import { outcomeChip, outcomeOf, outcomeShort, outcomeTitle } from '@/lib/gameOutcomeView'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { HISTORY_KEY, fetchHistory } from '@/lib/pageQueries'
import { invalidateCached } from '@/lib/queryCache'
import { levelOfGame } from '@/lib/reviewLevelView'
import type { ReviewLevel } from '@/lib/reviewStatusCore'
import { parseObjectives } from '@/lib/customObjectives'
import { nf, fmtDate } from '@/lib/format'
import { PartialBadge } from '@/components/ui/partial-badge'
import { soloGameRank } from '@/components/Session/SoloPlayerSheet'
import { laneLabel } from '@/lib/laneLabel'
import { useCollab } from '@/hooks/useCollab'
import { filterGroupsByKind, groupHistory, type HistoryGroupOf, type HistoryKindFilter, type TeamSessionRef } from './historyGrouping'
import { invalidateTeamSessionsOfMatch, useTeamSessionOfMatch } from './useTeamSessionOfMatch'
import { UnplannedSwitchDialog } from './UnplannedSwitchDialog'
import { unplannedErrorKey, unplannedJoinedAt } from '@/components/TeamSession/UnplannedTeamPrompt'
import { effectiveRoles } from '@/lib/permissions'
import { withinUnplannedWindow } from '@/lib/unplannedTeamSessionCore'
import { useToast } from '@/hooks/useToast'
import { sessionHref } from '@/pages/TeamSessions/sessionLinks'

const NO_HISTORY: any[] = []

/** Sessions (and day groups) per page. */
const GROUPS_PAGE_SIZE = 8
const NO_SESSIONS: SessionSummary[] = []
/** Collapsed groups are remembered on this device (everything is open by default). */
const COLLAPSED_KEY = 'history_collapsed_groups'

/** The container of the games played outside a session (electron/main/offSessionGames.ts, contract account-region.md). */
const OFF_SESSION_OBJECTIVE_ID = '__review_only__'
/** An entry of games played outside a session: flagged by the server, or the off-session container. */
// 20/11: a session with written objectives and no fundamental has no objectiveId either: it is a real session.
const isOffSession = (s: { offSession?: boolean; objectiveId: string | null; customObjectives?: unknown }) =>
  s.offSession === true || s.objectiveId === OFF_SESSION_OBJECTIVE_ID || (!s.objectiveId && parseObjectives(s.customObjectives).length === 0)

export interface SessionSummary {
  id: string
  /** Games recorded without an active session (decision of 20/11/2026): one entry per day, no objective. */
  offSession?: boolean
  objectiveId: string
  /** 20/11: the written objectives (JSON or array, Back-end). */
  customObjectives?: unknown
  subObjective: string | null
  customNote: string | null
  status: string
  date: string
  aiSummary: string | null
  sessionConclusion: string | null
  /** 10/12: the unplanned team session it was turned into (null: solo). */
  teamSessionId?: string | null
  gamesPlayed: number
  reviewsCompleted: number
  wins: number
  losses: number
  objectiveSuccessRate: number | null
  avgKDA: number
  avgCSPerMin: number
  games: GameEntry[]
}

interface GameEntry {
  id: string
  matchId: string
  champion: string
  opponentChampion: string | null
  reviewStatus: 'pending' | 'to_be_reviewed' | 'reviewed'
  reviewLevel?: ReviewLevel
  watchedSec?: number
  role: string
  kills: number
  deaths: number
  assists: number
  cs: number
  visionScore: number
  duration: number
  win: boolean
  gameEndAt: string
  accountName?: string
  accountProfileIconId?: number
  review: ReviewEntry | null
}

interface ReviewEntry {
  id: string
  freeText: string | null
  aiSummary: string | null
  objectiveRespected: boolean
  timelineNotes: string
  kpiScores: string
}

export interface RiotGameEntry {
  gameId: string | null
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
  accountName: string
  accountProfileIconId?: number
  imported: boolean
  reviewed: boolean
  reviewStatus: 'pending' | 'to_be_reviewed' | 'reviewed'
  reviewLevel?: ReviewLevel
  /** Imported from a .rofl replay: scoreboard only, no timeline (docs: back-import-rofl-30-11). */
  partialReplay?: boolean
}

export function HistoryPage() {
  return (
    // 03/12 (the page never scrolls): the page fills the height; the games list scrolls in its own panel.
    <div className="flex h-full min-h-0 flex-col gap-2 animate-fade-in">
      <PageHeader />
      <HistoryList />
    </div>
  )
}

function PageHeader() {
  const { t, i18n } = useTranslation()
  // Export des stats (12/12): the player's own games, the history the page lists (nobody else's).
  const games = useInsightGames()
  const user = useUserStore((s) => s.user)
  const source = useMemo(() => (games && games.length ? { ...buildPersonalSource({ games, name: user?.summonerName || user?.displayName || '', role: user?.mainRole ? roleWord(user.mainRole) : null, champName: championDisplayName }, t, exportLang(i18n.language)), screen: 'history' as const, title: t('history.title') } : null), [games, user?.summonerName, user?.displayName, user?.mainRole, t, i18n.language])
  return (
    // Layout audit 02/12: the header on one line; the filters and the pagination stay at the top while the list scrolls
    // (a long list is the one legitimate scroll).
    <div className="flex min-h-10 items-baseline gap-3">
      <h1 className="t-page shrink-0">{t('history.title')}</h1>
      <p className="min-w-0 truncate text-sm text-ink-low">{t('history.subtitle')}</p>
      <ExportMenu source={source} className="ml-auto self-center" />
    </div>
  )
}

/* ─── Games Tab: Riot API match history with reviewed/unreviewed tags ─── */

/** Map Riot teamPosition values to short display labels. */
const ROLE_LABELS: Record<string, string> = {
  TOP: 'TOP',
  JUNGLE: 'JGL',
  MIDDLE: 'MID',
  BOTTOM: 'BOT',
  UTILITY: 'SUP',
}
const ALL_ROLES = Object.keys(ROLE_LABELS)

function HistoryList() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const navigateToReview = (gameId: string | null) => navigate(gameId ? `/review?gameId=${gameId}` : '/review')
  const user = useUserStore((s) => s.user)
  // Cached (useCachedQuery): back on the page, the list shows at once and refreshes behind.
  const history = useCachedQuery<RiotGameEntry[]>(HISTORY_KEY, fetchHistory)
  const riotGames = history.data ?? NO_HISTORY
  const loading = history.loading
  // The sessions (header summary, sheet, delete) come with their game ids: every game joins its session, the others form a day session of their own.
  const sessionsQ = useCachedQuery<SessionSummary[]>('games:history-sessions', () => window.api.listSessions() as Promise<SessionSummary[]>)
  const sessions = sessionsQ.data ?? NO_SESSIONS
  // The Riot list is the last games only: the games of older sessions come from the sessions themselves, so no session (and no sheet) disappears.
  const games = useMemo(() => mergeSessionGames(riotGames, sessions), [riotGames, sessions])
  const [collapsed, setCollapsed] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]') as string[]) } catch { return new Set() } })
  const toggleCollapsed = (key: string) => setCollapsed((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key); else next.add(key)
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next])) } catch { /* per-viewer convenience only */ }
    return next
  })
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const error = history.error ? ((history.error as any)?.message || t('history.state.unknownCause')) as string : null
  const [page, setPage] = useState(0)

  // Role filter — restore from localStorage, fallback to main-role-only if user has mainRole set
  const [mainRoleOnly, setMainRoleOnly] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('history_filters')
      if (saved) return JSON.parse(saved).mainRoleOnly ?? !!user?.mainRole
    } catch { /* ignore */ }
    return !!user?.mainRole
  })
  const [selectedRoles, setSelectedRoles] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('history_filters')
      if (saved) return JSON.parse(saved).selectedRoles ?? ALL_ROLES
    } catch { /* ignore */ }
    return ALL_ROLES
  })

  // Account filter — null means all accounts shown
  const [selectedAccounts, setSelectedAccounts] = useState<string[] | null>(() => {
    try {
      const saved = localStorage.getItem('history_filters')
      if (saved) return JSON.parse(saved).selectedAccounts ?? null
    } catch { /* ignore */ }
    return null
  })

  // Persist filter state across navigation
  useEffect(() => {
    try {
      localStorage.setItem('history_filters', JSON.stringify({ mainRoleOnly, selectedRoles, selectedAccounts }))
    } catch { /* ignore */ }
  }, [mainRoleOnly, selectedRoles, selectedAccounts])


  const toggleRole = (role: string) => {
    setSelectedRoles((prev) =>
      prev.includes(role)
        ? prev.length === 1 ? prev : prev.filter((r) => r !== role)
        : [...prev, role],
    )
    setPage(0)
  }

  /** All distinct account names present in the loaded games */
  const availableAccounts = useMemo(
    () => [...new Set(games.map((g) => g.accountName).filter((n): n is string => !!n))],
    [games],
  )

  /**
   * Account toggle — isolates on first click (when everything is shown),
   * then adds/removes on subsequent clicks.
   */
  const toggleAccount = (name: string) => {
    setPage(0)
    if (selectedAccounts === null) {
      setSelectedAccounts([name])
      return
    }
    const next = selectedAccounts.includes(name)
      ? selectedAccounts.filter((a) => a !== name)
      : [...selectedAccounts, name]
    setSelectedAccounts(next.length === 0 ? null : next)
  }

  /** Games after applying role + account filters */
  const filteredGames = useMemo(() => {
    let result = games
    if (mainRoleOnly && user?.mainRole) {
      result = result.filter((g) => g.role === user.mainRole)
    } else if (selectedRoles.length < ALL_ROLES.length) {
      result = result.filter((g) => selectedRoles.includes(g.role))
    }
    if (selectedAccounts !== null) {
      result = result.filter((g) => g.accountName && selectedAccounts.includes(g.accountName))
    }
    return result
  }, [games, mainRoleOnly, selectedRoles, selectedAccounts, user?.mainRole])

  // 03/12: the games of my groups' team sessions go under that session (an evening past midnight is no longer cut in two).
  const { groups: myGroups } = useCollab()
  const groupIds = useMemo(() => myGroups.map((g) => g.id), [myGroups])
  const teamOf = useTeamSessionOfMatch(groupIds, filteredGames)
  const allGroups = useMemo(() => groupBySession(filteredGames, sessions, teamOf), [filteredGames, sessions, teamOf])
  // « Tout / Solo / Équipe » (03/12): Solo holds the sessions started by hand and the auto ones.
  const [kindFilter, setKindFilter] = useState<HistoryKindFilter>('all')
  const groups = useMemo(() => filterGroupsByKind(allGroups, kindFilter), [allGroups, kindFilter])
  const groupName = (id: string | undefined) => myGroups.find((g) => g.id === id)?.name ?? null
  const totalPages = Math.ceil(groups.length / GROUPS_PAGE_SIZE)
  const visibleGroups = groups.slice(page * GROUPS_PAGE_SIZE, (page + 1) * GROUPS_PAGE_SIZE)
  const afterDelete = () => { invalidateCached('games:'); void history.reload().catch(() => {}); void sessionsQ.reload().catch(() => {}) }
  // 10/12 « sessions d'équipe non planifiées »: switch a session to team (dialog) or back to solo.
  const { toast } = useToast()
  const { myUserId } = useCollab()
  const [switching, setSwitching] = useState<string | null>(null)
  // Audit I-10.2: the switch shows only once the server has the unplanned team sessions (migration 20261210170000).
  const [unplannedReady, setUnplannedReady] = useState(false)
  useEffect(() => {
    let alive = true
    void window.api.unplannedAvailable?.().then((ok) => { if (alive) setUnplannedReady(!!ok) }).catch(() => {})
    return () => { alive = false }
  }, [])
  const afterSwitch = () => { invalidateTeamSessionsOfMatch(); afterDelete() }
  const toTeam = async (sessionId: string, groupId: string) => {
    const res = await window.api.unplannedToTeam?.(sessionId, groupId)
    if (!res) return
    if (!res.ok) { toast({ title: t(unplannedErrorKey(res)), variant: 'destructive' }); return }
    if (res.teamSessionId) unplannedJoinedAt.set(res.teamSessionId, Date.now())
    setSwitching(null)
    toast({ title: t('history.unplanned.done'), variant: 'gold' })
    afterSwitch()
  }
  const toSolo = async (team: TeamSessionRef) => {
    const res = await window.api.unplannedToSolo?.({ teamSessionId: team.sessionId })
    if (!res) return
    if (!res.ok) { toast({ title: t(unplannedErrorKey(res)), variant: 'destructive' }); return }
    toast({ title: t('history.unplanned.undone') })
    afterSwitch()
  }
  /** Back to solo: its creator, or the group's staff (the server checks again). */
  const canRevert = (team: TeamSessionRef | null): boolean => {
    if (!team?.unplanned || !window.api.unplannedToSolo) return false
    if (team.createdBy && team.createdBy === myUserId) return true
    const g = myGroups.find((x) => x.id === team.groupId)
    return !!g && effectiveRoles(g.myRole, g.myStaffRoles ?? []).some((r) => r === 'owner' || r === 'coach' || r === 'manager')
  }
  /** To team: my own real session (not the off-session container), not already a team one, with games of the last 14 days (Cyber US2). */
  const canSwitch = (g: HistoryGroup): boolean =>
    g.kind !== 'team' && !!g.session && !g.session.offSession && !g.session.teamSessionId && g.games.length > 0 && !!window.api.unplannedToTeam && unplannedReady
    && withinUnplannedWindow(g.games)
  const deleteSessionById = async (id: string) => {
    try { await window.api.deleteSession(id); setSelectedIds((prev) => { const n = new Set(prev); n.delete(id); return n }); afterDelete() } catch (err) { console.error('[history] Failed to delete session:', err) }
  }
  const deleteSelected = async () => {
    if (selectedIds.size === 0) return
    setBulkDeleting(true)
    try { await window.api.bulkDeleteSessions([...selectedIds]); setSelectedIds(new Set()); afterDelete() } catch (err) { console.error('[history] Failed to bulk delete sessions:', err) } finally { setBulkDeleting(false) }
  }
  const toggleSelected = (id: string) => setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const handlePrev = () => setPage((p) => Math.max(0, p - 1))
  const handleNext = () => setPage((p) => Math.min(totalPages - 1, p + 1))

  if (loading) return <SkeletonRows rows={6} />

  if (error) {
    return (
      <ErrorState
        title={t('history.state.gamesErrorTitle')}
        cause={error}
        hint={t('history.state.gamesErrorHint')}
        onRetry={() => { void history.reload().catch(() => {}) }}
      />
    )
  }

  if (games.length === 0) {
    return (
      <EmptyState
        icon={Swords}
        art="empty-games"
        title={t('history.state.gamesEmptyTitle')}
        description={t('history.state.gamesEmptyDesc')}
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="sticky top-0 z-20 -mx-1 space-y-1 bg-[color-mix(in_srgb,var(--ground)_94%,transparent)] px-1 py-1.5 backdrop-blur-sm">
      {/* One filter bar, and the total */}
      <div className="flex flex-wrap items-center gap-2">
        <span role="group" aria-label={t('history.kind.label')} className="mr-2 flex items-center gap-1.5">
          {(['all', 'solo', 'team'] as const).map((k) => <Chip key={k} active={kindFilter === k} onClick={() => { setKindFilter(k); setPage(0) }}>{t(`history.kind.${k}`)}</Chip>)}
        </span>
        {user?.mainRole && (
          <>
            <Chip active={mainRoleOnly} onClick={() => { setMainRoleOnly(true); setPage(0) }}>{t('history.filters.roleOnly', { role: ROLE_LABELS[user.mainRole] ?? user.mainRole })}</Chip>
            <Chip active={!mainRoleOnly} onClick={() => { setMainRoleOnly(false); setPage(0) }}>{t('history.filters.allRoles')}</Chip>
            {!mainRoleOnly && ALL_ROLES.map((role) => <Chip key={role} active={selectedRoles.includes(role)} onClick={() => toggleRole(role)}>{ROLE_LABELS[role]}</Chip>)}
          </>
        )}
        {availableAccounts.length > 1 && (
          <>
            <span className="ml-2 text-xs text-ink-low">{t('history.filters.account')}</span>
            <Chip active={selectedAccounts === null} onClick={() => { setSelectedAccounts(null); setPage(0) }}>{t('history.filters.allAccounts')}</Chip>
            {availableAccounts.map((name) => <Chip key={name} active={selectedAccounts !== null && selectedAccounts.includes(name)} onClick={() => toggleAccount(name)}>{name}</Chip>)}
          </>
        )}
        <span className="ml-auto text-sm tabular-nums text-ink-low">{(() => {
          // 11/12: a custom Riot never returned and a remake are neither V nor D (gameResult.ts).
          const c = outcomeCounts(filteredGames)
          return <>{t('history.filters.total', { count: filteredGames.length, wins: c.wins, losses: c.losses })}{c.noResult > 0 && <> · {t('gameResult.noResult', { count: c.noResult })}</>}</>
        })()}</span>
      </div>

      {/* Pagination header */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-hextech-text-dim">
            {t('history.page', { current: page + 1, total: totalPages })}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={handlePrev} disabled={page === 0} className="h-7 px-2 gap-1 text-xs">
              <ChevronLeft className="h-3 w-3" />
              {t('history.prevPage')}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleNext} disabled={page >= totalPages - 1} className="h-7 px-2 gap-1 text-xs">
              {t('history.nextPage')}
              <ChevronRight className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
      </div>

      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 text-sm" role="status">
          <span className="text-ink">{t('history.group.selected', { count: selectedIds.size })}</span>
          <Button size="sm" variant="destructive" disabled={bulkDeleting} onClick={() => void deleteSelected()}>{t('history.group.deleteSelected')}</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>{t('history.cancelDelete')}</Button>
        </div>
      )}

      {/* The list scrolls here, its column headers fixed. */}
      {/* relative: the rows' sr-only labels (absolute) stay inside this scroll, not the page's. */}
      <div className="relative min-h-0 flex-1 overflow-auto rounded-md" data-testid="history-scroll">
      <DataTable className="[&_td]:px-2 [&_th]:px-2 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-[var(--ground)]">
        <caption className="sr-only">{t('history.tabs.games')}</caption>
        <thead><tr>
          {/* Audit v2 (10/12): every header sits on its data (figures right-aligned like their cells); under 1280 px the
              mini timeline column folds away and the actions turn to icons, so the table fits a 1024 px window. */}
          <Th>{t('history.col.result')}</Th><Th>{t('history.col.champion')}</Th><Th align="right">K/D/A</Th><Th align="right">CS/min</Th><Th align="right">{t('history.col.duration')}</Th>
          <Th>{t('history.col.when')}</Th><Th className="hidden xl:table-cell">{t('history.col.moments')}</Th><Th>{t('history.col.worst')}</Th><Th>{t('history.col.review')}</Th><Th><span className="sr-only">{t('history.col.actions')}</span></Th>
        </tr></thead>
        {visibleGroups.map((g) => {
          const open = !collapsed.has(g.key)
          return (
            <tbody key={g.key}>
              <SessionGroupHeader group={g} open={open} onToggle={() => toggleCollapsed(g.key)} selected={!!g.session && selectedIds.has(g.session.id)} groupName={groupName(g.team?.groupId)}
                onSelect={g.session ? () => toggleSelected(g.session!.id) : undefined} onDelete={g.session ? () => deleteSessionById(g.session!.id) : undefined}
                onToTeam={canSwitch(g) ? () => setSwitching(g.session!.id) : undefined} onToSolo={g.team && canRevert(g.team) ? () => toSolo(g.team!) : undefined} />
              {open && g.games.map((game) => <HistoryGameRow key={game.matchId} game={game} team={g.kind === 'team'} sheetPath={sheetPathOf(g.session, game)} onReview={() => navigateToReview(game.gameId)} onDetails={() => navigate(`/stats/${game.matchId}`)} onDeleted={afterDelete} />)}
            </tbody>
          )
        })}
      </DataTable>
      </div>
      <p className="shrink-0 text-xs text-ink-low">{t('history.filters.hint')}</p>
      {switching && <UnplannedSwitchDialog sessionId={switching} onClose={() => setSwitching(null)} onConfirm={(groupId) => toTeam(switching, groupId)} />}

    </div>
  )
}

/** One game of the table: result letter (no tinted row), the mini timeline of its moments, its worst moment, review state as a word. */
function HistoryGameRow({ game, team, sheetPath, onReview, onDetails, onDeleted }: { game: RiotGameEntry; /** In a team session: the team tint and edge. */ team?: boolean; /** The game's own sheet (the solo session sheet on that game), when the game belongs to a session. */ sheetPath?: string; onReview: () => void; onDetails: () => void; onDeleted: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const removeGame = async () => {
    if (!game.gameId) return
    try { await window.api.deleteGame(game.gameId); onDeleted() } catch (err) { console.error('[history] Failed to delete game:', err) } finally { setConfirming(false) }
  }
  const { rows, block } = useMomentRows(game.gameId, t)
  const worst = rows.filter((r) => r.kind === 'mistake').sort((x, y) => (x.gold ?? 0) - (y.gold ?? 0) || SEVERITY_ORDER.indexOf(x.level) - SEVERITY_ORDER.indexOf(y.level) || x.tSec - y.tSec)[0]
  const moments = rows
  const level = levelOfGame(game)
  const review = level === 'complete' ? { text: t('history.gamesTab.reviewed'), cls: 'text-win' }
    : level === 'partial' ? { text: t('history.gamesTab.partialShort'), cls: 'text-ink' }
      : game.imported && game.reviewStatus === 'to_be_reviewed' ? { text: t('history.gamesTab.toBeReviewed'), cls: 'text-grave' }
        : game.imported ? { text: t('history.gamesTab.unreviewed'), cls: 'text-grave' }
          : { text: t('history.gamesTab.notImported'), cls: 'text-ink-low' }
  const cspm = game.duration > 0 ? game.cs / (game.duration / 60) : 0
  return (
    <Tr className={team ? TEAM_ROW : undefined} data-team-game={team || undefined}>
      <Td className={cn('w-12', team && TEAM_EDGE)}>{(() => { const o = outcomeOf(game); return <span className={cn('inline-flex h-5 w-5 items-center justify-center rounded border font-mono text-xs font-bold', outcomeChip(o))} title={outcomeTitle(t, o)} data-outcome={o}>{o === 'win' ? t('history.win') : o === 'loss' ? t('history.loss') : outcomeShort(t, o)}</span> })()}</Td>
      {/* Under 1280 px the lane reads short (JGL), so the account name reads whole. */}
      <Td strong className="max-w-[12rem]"><span className="flex min-w-0 items-baseline gap-2"><span className="min-w-0 shrink truncate"><ChampName id={game.champion} /></span><span className="shrink-0 text-xs font-normal text-ink-low"><span className="hidden xl:inline">{laneLabel(game.role)}</span><span className="xl:hidden" title={laneLabel(game.role) ?? undefined}>{ROLE_LABELS[game.role] ?? laneLabel(game.role)}</span></span>{game.partialReplay && <PartialBadge className="shrink-0" />}{game.accountName && <span className="max-w-[4.5rem] shrink-0 truncate text-xs font-normal text-ink-low" title={game.accountName}>{game.accountName}</span>}</span></Td>
      <Td numeric strong>{formatKDA(game.kills, game.deaths, game.assists)}</Td>
      <Td numeric>{nf(cspm, 1)}</Td>
      <Td numeric>{formatGameTime(game.duration)}</Td>
      <Td className="whitespace-nowrap text-ink-low">{fmtDate(game.gameEndAt)}</Td>
      <Td className="hidden xl:table-cell">{game.partialReplay ? <span className="text-xs text-ink-low">—</span> : <MiniTimeline width={112} durationSec={game.duration} moments={moments.map((r) => ({ t: r.tSec, level: r.level, label: r.label }))} />}</Td>
      <Td className="max-w-[10rem] truncate xl:max-w-none">{game.partialReplay ? <span className="text-ink-low">—</span> : worst ? <span className="flex items-center gap-1.5"><SeverityGlyph level={worst.level} size={14} /><span className="min-w-[4.5rem] truncate text-ink xl:shrink-0" title={worst.label}>{worst.label}</span>{worst.gold != null && worst.gold !== 0 && <span className="shrink-0 tabular-nums text-ink-hi">{formatGold(worst.gold)}</span>}</span> : <span className="text-ink-low">{block || rows.length === 0 ? t('history.col.noMistake') : '—'}</span>}</Td>
      <Td className="whitespace-nowrap"><button type="button" onClick={onReview} className={cn('whitespace-nowrap text-[13px] font-medium hover:underline', review.cls)} title={level === 'partial' ? t('history.gamesTab.partialReviewHint') : undefined}>{review.text}</button></Td>
      <Td className="whitespace-nowrap text-right">
        <button type="button" onClick={onReview} title={t('history.col.review')} aria-label={t('history.col.review')} className="mr-2 align-middle text-[13px] font-semibold text-ink-hi hover:underline xl:mr-3"><Play className="inline h-3.5 w-3.5 xl:hidden" aria-hidden /><span className="hidden xl:inline">{t('history.col.review')}</span></button>
        <button type="button" onClick={onDetails} title={t('history.gamesTab.details')} aria-label={t('history.gamesTab.details')} className="mr-2 align-middle text-[13px] xl:mr-3 font-medium text-ink hover:text-ink-hi hover:underline"><BarChart3 className="inline h-3.5 w-3.5 xl:hidden" aria-hidden /><span className="hidden xl:inline">{t('history.gamesTab.details')}</span></button>
        {sheetPath && <button type="button" onClick={() => navigate(sheetPath)} title={t('history.gamesTab.sheetTitle')} aria-label={t('history.gamesTab.sheetTitle')} className="mr-2 align-middle text-[13px] xl:mr-3 font-medium text-ink hover:text-ink-hi hover:underline"><FileText className="inline h-3.5 w-3.5 xl:hidden" aria-hidden /><span className="hidden xl:inline">{t('history.gamesTab.sheet')}</span></button>}
        {game.gameId && (confirming
          ? <><button type="button" onClick={() => void removeGame()} className="mr-2 text-[13px] font-semibold text-fatale hover:underline">{t('history.confirmDelete')}</button><button type="button" onClick={() => setConfirming(false)} className="text-[13px] text-ink-low hover:underline">{t('history.cancelDelete')}</button></>
          : <button type="button" onClick={() => setConfirming(true)} title={t('history.deleteGame')} aria-label={t('history.deleteGame')} className="align-middle text-ink-low hover:text-fatale"><Trash2 className="h-3.5 w-3.5" /></button>)}
      </Td>
    </Tr>
  )
}

/* ─── Sessions: the group a game belongs to ─── */

/** The Riot list plus the games of the sessions it does not reach (older ones), as list entries. */
export function mergeSessionGames(riot: readonly RiotGameEntry[], sessions: readonly SessionSummary[]): RiotGameEntry[] {
  const known = new Set(riot.map((g) => g.gameId).filter((x): x is string => !!x))
  const extra: RiotGameEntry[] = []
  for (const s of sessions) {
    for (const g of s.games) {
      if (known.has(g.id)) continue
      known.add(g.id)
      extra.push({
        gameId: g.id, matchId: g.matchId, champion: g.champion, opponentChampion: g.opponentChampion, role: g.role, kills: g.kills, deaths: g.deaths, assists: g.assists,
        cs: g.cs, visionScore: g.visionScore, duration: g.duration, win: g.win, gameEndAt: g.gameEndAt, accountName: g.accountName ?? '', accountProfileIconId: g.accountProfileIconId,
        imported: true, reviewed: g.reviewStatus === 'reviewed', reviewStatus: g.reviewStatus, reviewLevel: g.reviewLevel,
      })
    }
  }
  return extra.length === 0 ? [...riot] : [...riot, ...extra].sort((a, b) => Date.parse(b.gameEndAt) - Date.parse(a.gameEndAt))
}

/** The game's sheet: the session sheet opened on that game (?game = its rank in the session, as the solo sheet numbers them). */
export function sheetPathOf(session: SessionSummary | null, game: RiotGameEntry): string | undefined {
  if (!session || !game.gameId) return undefined
  const rank = soloGameRank(session.games, game.gameId)
  return rank > 0 ? `/history/session/${encodeURIComponent(session.id)}/stats?game=${rank}` : undefined
}


type HistoryGroup = HistoryGroupOf<RiotGameEntry, SessionSummary>

/**
 * Every game joins its solo session; else its team session (`teamOf`, by match id); the others form « auto » sessions
 * cut at breaks of more than 3 h, not at midnight (03/12, src/pages/History/historyGrouping.ts). Newest first.
 */
export function groupBySession(games: readonly RiotGameEntry[], sessions: readonly SessionSummary[], teamOf?: ReadonlyMap<string, TeamSessionRef>): HistoryGroup[] {
  return groupHistory(games, sessions, isOffSession, teamOf)
}

/** The session's header row: date, goal, reviewed n/N, W/L, review progress; collapse, sheet, share, delete. */
/**
 * 03/12: a team session reads apart at a glance — the tint and the coloured left edge of the tables' « Équipe » row
 * (accent mixed into the box colour: every theme's own tokens), the group icon and the team's name. A solo session keeps
 * its look, with the player icon.
 */
const TEAM_HEAD = 'bg-[color-mix(in_srgb,var(--accent)_16%,var(--raised))]'
const TEAM_ROW = 'bg-[color-mix(in_srgb,var(--accent)_7%,var(--ground))] hover:bg-[color-mix(in_srgb,var(--accent)_12%,var(--raised))]'
const TEAM_EDGE = 'shadow-[inset_3px_0_0_var(--accent)]'

function SessionGroupHeader({ group, open, onToggle, selected, onSelect, onDelete, groupName, onToTeam, onToSolo }: {
  group: HistoryGroup; open: boolean; onToggle: () => void; selected: boolean; onSelect?: () => void; onDelete?: () => void; groupName?: string | null
  /** 10/12: switch this solo / automatic session to an unplanned team session (opens the dialog). */
  onToTeam?: () => void
  /** 10/12: this unplanned team session back to solo (creator or staff). */
  onToSolo?: () => Promise<void>
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [confirmingSolo, setConfirmingSolo] = useState(false)
  const [soloBusy, setSoloBusy] = useState(false)
  const { session, games, auto, team, kind } = group
  const fundamental = useLocalizedFundamental(session?.objectiveId ?? '')
  const written = session ? parseObjectives(session.customObjectives) : []
  // 11/12: customs without a Riot result and remakes are out of the V – D and the rate (gameResult.ts).
  const { wins, losses, winrate } = outcomeCounts(games)
  const reviewed = games.filter((g) => levelOfGame(g) === 'complete').length
  const date = fmtDate(group.day + 'T12:00:00', { day: 'numeric', month: 'short' })
  const title = team
    ? (team.opponent ? t('history.group.vs', { name: team.opponent }) : team.title || (team.unplanned ? t('teamSessions.unplanned.title') : ''))
    : auto
    ? t('history.group.auto', { date: fmtDate(group.day + 'T12:00:00', { day: 'numeric', month: 'numeric' }) })
    : fundamental?.label || written.map((o) => o.text).join(' · ') || t('history.group.session')
  const rate = winrate ?? 0
  return (
    <tr className={cn('border-t border-rule', selected && 'bg-raised', kind === 'team' && 'border-t-2 border-t-brand')} data-group-kind={kind}>
      <td colSpan={10} className={cn('px-2 py-2', kind === 'team' ? cn(TEAM_HEAD, TEAM_EDGE) : 'bg-surface')}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {onSelect && <input type="checkbox" checked={selected} onChange={onSelect} aria-label={t('history.select.session')} className="h-4 w-4 shrink-0" />}
          <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
            {open ? <ChevronDown className="h-4 w-4 shrink-0 text-ink-low" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0 text-ink-low" aria-hidden />}
            {kind === 'team' ? <Users className="h-4 w-4 shrink-0 text-brand" aria-hidden /> : <User className="h-4 w-4 shrink-0 text-ink-low" aria-hidden />}
            <span className={cn('shrink-0 rounded px-1.5 py-px text-[11px] font-bold uppercase tracking-wide', kind === 'team' ? 'bg-brand text-brand-on' : 'border border-rule-strong text-ink-low')}>{t(`history.kind.pill.${kind}`)}</span>
            {kind === 'team' && groupName && <span className="shrink-0 text-sm font-semibold text-brand">{groupName}</span>}
            <span className="truncate text-sm font-semibold text-ink-hi">{title}</span>
          </button>
          {kind === 'team' && <span className="font-condensed text-[17px] font-bold tabular-nums text-ink-hi" aria-label={t('history.group.series', { wins, losses })}>{wins} – {losses}</span>}
          <span className="text-xs text-ink-low">{date}</span>
          <span className="text-xs tabular-nums text-ink">{t('history.group.reviewProgress', { done: reviewed, total: games.length })}</span>
          {kind !== 'team' && games.length > 0 && <span className="text-xs tabular-nums text-ink">{wins} V · {losses} D {winrate !== null && <span className={cn('ml-1', wrText(rate, wins + losses))}>{rate} %</span>}</span>}
          {kind !== 'team' && <span aria-hidden className="relative hidden h-1.5 w-16 bg-rule sm:block"><span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${games.length ? Math.round((reviewed / games.length) * 100) : 0}%` }} /></span>}
          {group.inTeam.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-ink-low">
              <Users className="h-3.5 w-3.5 text-brand" aria-hidden />
              {group.inTeam.map((x) => t('history.group.inTeam', { count: x.count, what: x.team.opponent ? t('history.group.vs', { name: x.team.opponent }) : x.team.title })).join(' · ')}
            </span>
          )}
          <span className="ml-auto flex items-center gap-3">
            {onToTeam && (
              <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onToTeam} title={t('history.unplanned.toTeamTitle')} data-testid="history-to-team">
                <Users className="h-3.5 w-3.5" aria-hidden />{t('history.unplanned.toTeam')}
              </Button>
            )}
            {onToSolo && (confirmingSolo
              ? <span className="flex items-center gap-1" title={t('history.unplanned.toSoloDetail')}><span className="text-xs text-ink-low">{t('history.unplanned.toSoloAsk')}</span><Button size="sm" className="h-6 px-2 text-xs" disabled={soloBusy} onClick={() => { setSoloBusy(true); void onToSolo().finally(() => { setSoloBusy(false); setConfirmingSolo(false) }) }}>{t('history.unplanned.toSoloConfirm')}</Button><Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setConfirmingSolo(false)}>{t('history.unplanned.cancel')}</Button></span>
              : <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setConfirmingSolo(true)} data-testid="history-to-solo"><User className="h-3.5 w-3.5" aria-hidden />{t('history.unplanned.toSolo')}</Button>)}
            {team && (
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => navigate(sessionHref({ sessionId: team.sessionId, calendarEventId: team.calendarEventId ?? '', eventDeleted: team.eventDeleted || !team.calendarEventId }))}>
                {t('history.group.openTeam')}
              </Button>
            )}
            {session && !auto && (
              <ShareSessionButton data={{
                objectiveId: session.objectiveId, subObjective: session.subObjective, customNote: session.customNote, date: session.date,
                wins: session.wins, losses: session.losses, gamesPlayed: session.gamesPlayed, avgKDA: session.avgKDA, avgCSPerMin: session.avgCSPerMin,
                objectiveSuccessRate: session.objectiveSuccessRate, aiSummary: session.aiSummary, sessionConclusion: session.sessionConclusion,
                games: session.games.map((g) => ({ champion: g.champion, opponentChampion: g.opponentChampion, win: g.win, matchId: g.matchId, kills: g.kills, deaths: g.deaths, assists: g.assists, cs: g.cs, visionScore: g.visionScore, duration: g.duration, gameEndAt: g.gameEndAt,
                  review: g.review ? { kpiScores: g.review.kpiScores, freeText: g.review.freeText, aiSummary: g.review.aiSummary, timelineNotes: g.review.timelineNotes } : null })),
              }} />
            )}
            {session && (
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={session.games.length === 0} title={session.games.length === 0 ? t('playerSheet.noGamesTip') : undefined}
                onClick={() => navigate(`/history/session/${encodeURIComponent(session.id)}/stats`)}>{t('playerSheet.myStats')}</Button>
            )}
            {onDelete && (confirming
              ? <span className="flex items-center gap-1"><Button size="sm" variant="destructive" className="h-6 px-2 text-xs" onClick={onDelete}>{t('history.confirmDelete')}</Button><Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setConfirming(false)}>{t('history.cancelDelete')}</Button></span>
              : <button type="button" onClick={() => setConfirming(true)} title={t('history.deleteSession')} aria-label={t('history.deleteSession')} className="text-ink-low hover:text-fatale"><Trash2 className="h-4 w-4" /></button>)}
          </span>
        </div>
        {open && session?.customNote && <p className="mt-1 pl-6 text-xs italic text-ink-low">{session.customNote}</p>}
      </td>
    </tr>
  )
}
