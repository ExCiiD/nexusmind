import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildSheetSource } from '@/lib/statsExport/sources/screens'
import { roleWord } from '@/lib/statsExport/fmt'
import { useTranslation } from 'react-i18next'
import { useScrollMemory } from '@/hooks/useScrollMemory'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/data-state'
import { KIND_STYLE, kindTint } from '@/lib/planningView'
import { isServerNotReadyError } from '@/lib/matchEventView'
import { buildPlayerStatsSheet } from '@/lib/playerStatsSheetCore'
import { formatClock, parseGameParam, selectGame } from '@/lib/teamSessionHistoryView'
import { GameFilter } from '@/components/TeamSession/GameFilter'
import { PlayerSheet } from '@/components/TeamSession/PlayerSheet'
import type { IndivState } from '@/components/TeamSession/PlayerIndivBlocks'
import { useSessionNavStore } from '@/store/useSessionNavStore'
import { cn } from '@/lib/utils'
import { historyApi, type PlayerSessionStats, type TeamSessionHistoryDetail } from './historyContract'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { fmtDate } from '@/lib/format'
import { championDisplayName } from '@/lib/championDisplay'
import { sortByRole } from '@/lib/roleOrder'
import { useCollab } from '@/hooks/useCollab'
import { PovSheetProvider } from '@/components/TeamSession/sessionPov'
import { playerSheetHref, sessionHref } from './sessionLinks'
import { LinkUnknownButton, canLinkAccounts } from '@/components/team/StaffLinkedAccounts'
import { unknownSheetRows } from '@/lib/staffLinkedAccountsCore'


/**
 * Player sheet of a finished team session (docs/DESIGN_STATE.md § 24.1): /team-session/:calendarEventId/player/:userId?game=N,
 * or /team-sessions/:sessionId/player/:userId for a session with no slot (unplanned team session, slot deleted; 10/12).
 * Reads the session history detail (the same call as the session page) and hands it to buildPlayerStatsSheet
 * (docs/contracts/player-session-stats.md). The Riot timeline figures of one game come from teamSessionPlayerStats, when deployed.
 */
export function PlayerSheetPage() {
  const routeParams = useParams<{ calendarEventId: string; sessionId: string; userId: string }>()
  const { myUserId, groups } = useCollab()
  const calendarEventId = routeParams.calendarEventId
  const routeSessionId = routeParams.sessionId
  // A guest's id is « guest:<uuid> »: the link encodes the colon (%3A) and the router may hand it back encoded (03/12).
  const userId = useMemo(() => {
    const raw = routeParams.userId
    if (!raw) return raw
    try { return decodeURIComponent(raw) } catch { return raw }
  }, [routeParams.userId])
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [detail, setDetail] = useState<TeamSessionHistoryDetail | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const [facts, setFacts] = useState<PlayerSessionStats[] | null>(null)
  const [factsState, setFactsState] = useState<IndivState>('loading')
  const [extracting, setExtracting] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const setEndedSessionOpen = useSessionNavStore((s) => s.setEndedSessionOpen)
  // Back from the VOD (« Revoir »): the scroll position comes back once the sheet's figures are there.
  useScrollMemory(detail !== undefined && factsState !== 'loading')
  useEffect(() => { setEndedSessionOpen(true); return () => setEndedSessionOpen(false) }, [setEndedSessionOpen])

  const load = useCallback(async () => {
    const get = historyApi().teamSessionHistoryDetail
    if (!get || (!calendarEventId && !routeSessionId)) { setError('unavailable'); setDetail(null); return }
    try {
      // By the session's id when the address has it (no slot), else through the slot.
      const id = routeSessionId ?? (await window.api.teamSessionGetByEvent(calendarEventId!))?.id ?? null
      if (!id) { setError('notFound'); setDetail(null); return }
      setSessionId(id)
      setDetail(await get(id))
      setError(null)
    } catch (err) {
      setError(isServerNotReadyError(err) ? 'unavailable' : /NOT_FOUND/.test((err as Error)?.message ?? '') ? 'notFound' : 'error')
      setDetail(null)
    }
  }, [calendarEventId, routeSessionId])
  useEffect(() => { void load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['team_sessions', 'team_session_reviews'], load)

  // Timeline figures (isolation, gaps, radar…). Games whose cached timeline lacks the per-player block are extracted
  // automatically once on opening (enrich); `extract` also fetches the timelines that were never cached.
  const loadFacts = useCallback(async (extract: boolean) => {
    const get = historyApi().teamSessionPlayerStats
    if (!sessionId || !get) { setFactsState(get ? 'loading' : 'unavailable'); return }
    try {
      if (extract && detail) {
        const api = window.api as unknown as { teamObjectivesGameTimeline?: (id: string) => Promise<unknown> }
        for (const g of detail.games.filter((x) => x.stats === 'ready' && !x.timeline)) await api.teamObjectivesGameTimeline?.(g.gameId).catch(() => null)
      }
      let rows = await get(sessionId)
      setFacts(rows); setFactsState('ready')
      if (extract || rows.some((r) => r.games.some((g) => g.timelineStatus === 'no-players'))) {
        setExtracting(true)
        rows = await get(sessionId, { enrich: true })
        setFacts(rows)
      }
    } catch (err) { setFactsState(isServerNotReadyError(err) ? 'unavailable' : 'error') } finally { setExtracting(false) }
  }, [sessionId, detail])
  const autoEnriched = useRef(false)
  useEffect(() => { if (sessionId && detail && !autoEnriched.current) { autoEnriched.current = true; void loadFacts(false) } }, [sessionId, detail, loadFacts])

  const gameIndex = detail ? parseGameParam(params.get('game'), detail.games) : null
  const sheet = useMemo(() => (detail && userId ? buildPlayerStatsSheet(detail, userId, gameIndex) : null), [detail, userId, gameIndex])
  const sel = useMemo(() => (detail ? selectGame(detail, gameIndex) : null), [detail, gameIndex])

  // 12/12: this player matches nobody of the group (« non inscrit »): « Relier à… » in the header, for the staff.
  const unknownRows = useMemo(() => unknownSheetRows(detail?.games ?? []), [detail])
  const linkGroup = useMemo(() => {
    const g = groups.find((x) => x.id === detail?.header.groupId)
    return g && canLinkAccounts(g) ? g : null
  }, [groups, detail?.header.groupId])
  const gameMatchIds = useMemo(() => Object.fromEntries((detail?.games ?? []).map((g) => [g.gameId, g.matchId])), [detail])

  const search = (index: number | null) => (index == null ? '' : `?game=${index}`)
  const link = { sessionId: routeSessionId ?? sessionId ?? '', calendarEventId: routeSessionId ? '' : calendarEventId ?? '' }
  const sheetPath = (uid: string, index: number | null = gameIndex) => playerSheetHref(link, uid, index)
  const sessionPath = `${sessionHref(link)}${search(gameIndex)}`
  const pickGame = (index: number | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (index == null) n.delete('game'); else n.set('game', String(index))
    return n
  }, { replace: true })

  const fetchMissing = async () => {
    if (!detail) return
    const api = window.api as unknown as { teamSessionFetchMatch?: (id: string) => Promise<unknown> }
    setFetching(true)
    try {
      for (const g of detail.games.filter((x) => x.stats === 'not-fetched' && (gameIndex == null || x.index === gameIndex))) await api.teamSessionFetchMatch?.(g.gameId).catch(() => null)
      await load()
    } finally { setFetching(false) }
  }

  if (detail === undefined) {
    return (
      <div className="space-y-3 py-4" aria-busy role="status" aria-label={t('playerSheet.loading')}>
        <div className="h-24 animate-pulse rounded-lg bg-hextech-elevated/60" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-md bg-hextech-elevated/60" />)}</div>
        <div className="h-40 animate-pulse rounded-lg bg-hextech-elevated/60" />
      </div>
    )
  }
  if (!detail || !sheet || !sel) {
    return (
      <div className="space-y-3 py-4">
        <Link to="/team-sessions" className="text-sm text-hextech-text-dim hover:text-hextech-gold">← {t('teamSessions.title')}</Link>
        <ErrorState
          title={t('playerSheet.errorTitle', { name: t('playerSheet.player') })}
          cause={t(error === 'unavailable' ? 'teamSessions.notDeployed' : error === 'notFound' ? 'teamSessions.detail.notFound' : 'teamSessions.loadFailedCause')}
          onRetry={error === 'error' ? () => { void load() } : undefined}
        />
      </div>
    )
  }

  const h = detail.header
  const accent = KIND_STYLE[h.kind]?.accent ?? KIND_STYLE.other.accent
  // Name, role and champions come from the whole session so they stay when a single game is picked.
  const all = selectGame(detail, null).players
  const me = all.find((p) => p.memberId === userId) ?? sel.players.find((p) => p.memberId === userId) ?? null
  const name = me?.displayName ?? sheet.line?.displayName ?? t('playerSheet.player')
  const role = me?.role ?? sheet.line?.role ?? ''
  const roster = sortByRole(all.length ? all : sel.players, { isGuest: (x) => x.memberId.startsWith('guest:') })
  const at = roster.findIndex((p) => p.memberId === userId)
  const prev = at > 0 ? roster[at - 1] : null
  const next = at >= 0 && at < roster.length - 1 ? roster[at + 1] : null
  const playedGames = sheet.series.filter((p) => p.played)
  const wins = playedGames.filter((p) => p.win === true).length, losses = playedGames.filter((p) => p.win === false).length
  const seconds = playedGames.reduce((n, p) => n + (p.durationSec ?? 0), 0)
  const indiv = facts?.find((p) => p.memberId === userId) ?? null
  const day = fmtDate(h.startsAt)
  const crumb = 'text-hextech-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link rounded'

  const roleShort = role === 'SUPPORT' ? 'SUP' : role === 'JUNGLE' ? 'JGL' : role
  const context = [
    (me?.byChampion ?? []).slice(0, 3).map((c) => `${championDisplayName(c.championKey)} ×${c.games}`).join(', '),
    t('teamSessions.detail.gamesCount', { count: playedGames.length }),
    `${wins} ${t('teamSessions.winShort')} – ${losses} ${t('teamSessions.lossShort')}`,
    seconds > 0 ? formatClock(seconds) : null,
    day,
  ].filter(Boolean).join(' · ')

  return (
    // Layout audit 02/12 (docs/audits/LAYOUT_ESPACE_02-12.md): max 1280 px, a one-line 40 px header, the sheet in 4 tabs.
    <div className="w-full space-y-3 pb-3 pt-1 animate-fade-in">
      <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="breadcrumb" className="flex h-7 shrink-0 items-center gap-1 rounded-full border border-hextech-border-dim px-3 text-xs">
          <Link to="/team-sessions" className={crumb}>← {t('teamSessions.title')}</Link>
          <span aria-hidden className="text-ink-low">/</span>
          <Link to={sessionPath} className={cn(crumb, 'max-w-[220px] truncate')}>{h.title}</Link>
        </nav>
        <h1 className="font-condensed text-[26px] font-extrabold uppercase leading-none tracking-[0.02em] text-ink-hi">{name}</h1>
        {roleShort && <span className="rounded border border-hextech-gold/70 px-1.5 text-[11px] font-bold text-hextech-gold">{roleShort}</span>}
        <span className="rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: accent, backgroundColor: kindTint(accent, 13) }}>{t(`teamSessions.type.${h.kind}`)}</span>
        <p className="min-w-0 truncate text-[13px] text-ink-low">{context}</p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {detail.games.length > 0 && <GameFilter inline games={detail.games} value={gameIndex} onPick={pickGame} />}
          {prev && <Button variant="outline" size="sm" className="h-7 px-2.5" onClick={() => navigate(sheetPath(prev.memberId))} aria-label={t('playerSheet.prev', { name: prev.displayName })}><ChevronLeft className="mr-0.5 h-3.5 w-3.5" />{prev.displayName}</Button>}
          {next && <Button variant="outline" size="sm" className="h-7 px-2.5" onClick={() => navigate(sheetPath(next.memberId))} aria-label={t('playerSheet.next', { name: next.displayName })}>{next.displayName}<ChevronRight className="ml-0.5 h-3.5 w-3.5" /></Button>}
          {linkGroup && userId && unknownRows.has(userId) && (
            <LinkUnknownButton group={linkGroup} account={unknownRows.get(userId)!} sessionGameId={unknownRows.get(userId)!.sessionGameId}
              busyKeys={unknownRows.get(userId)!.busyKeys} onLinked={() => { void load() }} />
          )}
          {/* Export des stats (12/12): this player's games of the session, as the sheet shows them; the last button. */}
          <ExportMenu source={buildSheetSource(sheet, name, role ? roleWord(role) : null, t('statsExport.title.sessionPlayer'), context, 'sessionSheet', t, exportLang(i18n.language), championDisplayName)} />
        </div>
      </header>

      {/* 03/12: on another player's sheet, « Revoir » opens their POV on YouTube when they published it. */}
      <PovSheetProvider sessionId={sessionId} userId={userId ?? null} myUserId={myUserId ?? null} name={name}>
        <PlayerSheet sheet={sheet} name={name} role={role} teamPlayers={sel.players} indiv={indiv} indivState={factsState} onExtract={() => { void loadFacts(true) }} extracting={extracting} onPickGame={pickGame} gameMatchIds={gameMatchIds}
          onFetch={() => { void fetchMissing() }} fetching={fetching} />
      </PovSheetProvider>
    </div>
  )
}
