import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SummaryAuthors } from '@/components/TeamSession/SummaryAuthors'
import { useTranslation } from 'react-i18next'
import { useScrollMemory } from '@/hooks/useScrollMemory'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, Check, ChevronDown, ClipboardCopy, ExternalLink, Minus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/data-state'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { KIND_STYLE } from '@/lib/planningView'
import { isServerNotReadyError } from '@/lib/matchEventView'
import { formatClock, orderForGame, parseGameParam, selectGame, summaryLines } from '@/lib/teamSessionHistoryView'
import { DuelComparisonTable } from '@/components/TeamSession/DuelComparisonTable'
import { GameFilter } from '@/components/TeamSession/GameFilter'
import { CollectiveStatsBlock, useCollective } from '@/components/TeamSession/CollectiveStats'
import { GamesFrieze } from '@/components/analyst/ObjectivesView'
import type { SynergyPlayerStats } from '@/lib/ipc'
import type { NameOf } from '@/hooks/useCollab'
import { MeetingHistoryView } from './MeetingHistoryView'
import { DeleteNoteButton, TranscriptActions } from '@/components/TeamSession/TranscriptActions'
import { useSessionNavStore } from '@/store/useSessionNavStore'
import { historyApi, type HistoryGame, type HistoryObjective, type SideTotals, type TeamSessionHistoryDetail, type TeamTotals } from './historyContract'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { nf } from '@/lib/format'
import { ChampName } from '@/components/ChampName'
import { championDisplayName } from '@/lib/championDisplay'
import { sortByRole } from '@/lib/roleOrder'
import { PovStrip } from '@/components/TeamSession/sessionPov'
import { SessionReplays } from '@/components/TeamSession/SessionReplays'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { useCollab } from '@/hooks/useCollab'
import { playerSheetHref } from './sessionLinks'
import { LinkUnknownButton, canLinkAccounts } from '@/components/team/StaffLinkedAccounts'
import type { Group } from '@/lib/collab'

const panel = 'rounded-md border border-rule bg-surface p-4'

/**
 * A section of the page (refonte v2 lot 4, v2/10-tel-session-equipe.png): a collapsible block, open at first, its 16/600
 * title in a 40 px row with what it holds on the right; on a phone the long page folds section by section.
 */
function Block({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <details open className={cn(panel, 'group')} aria-label={title}>
      <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <h2 className="t-panel">{title}</h2>
        <span className="flex items-center gap-2">
          {right}
          <ChevronDown className="h-4 w-4 text-ink-low transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  )
}

/**
 * The page of a finished team session (docs/DESIGN_STATE.md § 15.2), shown by TeamSessionPage for an `ended`
 * session: header, game filter (`?game=2`), team stats, player stats with their lane duel, the session's objectives,
 * notes and reviews. Data: teamSessionHistoryDetail (docs/contracts/team-session-history.md). Games whose stats or
 * timeline are not cached yet are fetched once (teamSessionFetchMatch, teamObjectivesGameTimeline), then reloaded.
 */
export function TeamSessionHistoryView({ sessionId, calendarEventId, canManage, nameOf, objectiveLabel, onNotHistory }: {
  sessionId: string
  /** Null when the slot was deleted after the session started (opened by its id). */
  calendarEventId: string | null
  canManage: boolean
  nameOf: NameOf
  objectiveLabel: (id: string) => string
  /** This session has no history view (a meeting without its meeting data): the caller shows its own page. */
  onNotHistory?: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const collab = useCollab()
  const myUserIdForPov = collab.myUserId ?? null
  const view: 'collective' | 'team' | 'notes' = params.get('view') === 'team' ? 'team' : params.get('view') === 'notes' ? 'notes' : 'collective'
  const setView = (v: 'collective' | 'team' | 'notes') => setParams((prev) => { const n = new URLSearchParams(prev); n.set('view', v); return n }, { replace: true })
  const [detail, setDetail] = useState<TeamSessionHistoryDetail | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const filled = useRef(false)
  // The sidebar lights « Sessions d'équipe » while a finished session is open.
  const setEndedSessionOpen = useSessionNavStore((s) => s.setEndedSessionOpen)
  useEffect(() => { setEndedSessionOpen(true); return () => setEndedSessionOpen(false) }, [setEndedSessionOpen])

  const load = useCallback(async () => {
    const get = historyApi().teamSessionHistoryDetail
    if (!get) { setError('unavailable'); setDetail(null); return }
    try {
      setDetail(await get(sessionId))
      setError(null)
    } catch (err) {
      setError(isServerNotReadyError(err) ? 'unavailable' : /NOT_FOUND/.test((err as Error)?.message ?? '') ? 'notFound' : 'error')
      setDetail(null)
    }
  }, [sessionId])
  useEffect(() => { void load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['team_sessions', 'team_session_reviews'], load)

  // Games without cached stats or timeline: fetch them once, then reload.
  useEffect(() => {
    if (!detail || filled.current) return
    const missingMatch = detail.games.filter((g) => g.stats === 'not-fetched')
    const missingTimeline = detail.games.filter((g) => g.stats === 'ready' && !g.timeline)
    if (!missingMatch.length && !missingTimeline.length) return
    filled.current = true
    const api = window.api as unknown as { teamSessionFetchMatch?: (id: string) => Promise<unknown>; teamObjectivesGameTimeline?: (id: string) => Promise<unknown> }
    void (async () => {
      for (const g of missingMatch) await api.teamSessionFetchMatch?.(g.gameId).catch(() => null)
      for (const g of missingTimeline) await api.teamObjectivesGameTimeline?.(g.gameId).catch(() => null)
      await load()
    })()
  }, [detail, load])

  // Audit 10/12 (I-10.8): Stats collectives opens a game of the session by its match id (?match=).
  const matchParam = params.get('match')
  const gameIndex = detail ? parseGameParam(params.get('game'), detail.games) ?? (matchParam ? detail.games.find((g) => g.matchId === matchParam)?.index ?? null : null) : null
  const pickGame = (index: number | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    n.delete('match')
    if (index == null) n.delete('game'); else n.set('game', String(index))
    return n
  }, { replace: true })
  // One player sheet for everything individual (/…/player/:userId?game=N): the « Stats indiv » tab, a click on a player row
  // and the legacy ?tab=indiv&player=<id> link all lead there.
  // By its slot, or by the session id when it has none (unplanned, slot deleted): both routes exist since 10/12.
  const sheetPath = (memberId: string) => playerSheetHref({ sessionId, calendarEventId: calendarEventId ?? '' }, memberId, gameIndex)
  const legacyPlayer = params.get('tab') === 'indiv' ? params.get('player') : null
  const navigate = useNavigate()
  useEffect(() => { if (legacyPlayer && detail) navigate(sheetPath(legacyPlayer), { replace: true }) })
  const sel = useMemo(() => (detail ? selectGame(detail, gameIndex) : null), [detail, gameIndex])
  // 12/12 (comptes reliés par le staff): the session's group, when I may link accounts in it (« Relier à… »).
  const linkGroup = useMemo<Group | null>(() => {
    const g = collab.groups.find((x) => x.id === detail?.header.groupId)
    return g && canLinkAccounts(g) ? g : null
  }, [collab.groups, detail?.header.groupId])
  const collective = useCollective(sessionId, detail?.games.filter((g) => g.stats === 'ready' && g.timeline).length ?? 0)
  useScrollMemory(detail !== undefined && collective.state.status !== 'loading')
  const gameMatchIds = useMemo(() => Object.fromEntries((detail?.games ?? []).map((g) => [g.gameId, g.matchId])), [detail])
  const meetingWithoutData = !!detail && detail.header.kind === 'meeting' && !detail.meeting
  useEffect(() => { if (meetingWithoutData) onNotHistory?.() }, [meetingWithoutData, onNotHistory])

  if (detail === undefined) return <div className="space-y-3" aria-busy>{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-raised/60" />)}</div>
  if (!detail || !sel) {
    return (
      <div className="space-y-3">
        <BackLink />
        <ErrorState
          title={t('teamSessions.detail.loadFailed')}
          cause={t(error === 'unavailable' ? 'teamSessions.notDeployed' : error === 'notFound' ? 'teamSessions.detail.notFound' : 'teamSessions.loadFailedCause')}
          onRetry={error === 'error' ? () => { void load() } : undefined}
        />
      </div>
    )
  }

  // § 15.2 bis: a meeting has its own page (attendance, recording, summary, transcript).
  if (detail.header.kind === 'meeting') {
    return detail.meeting
      ? <MeetingHistoryView detail={{ ...detail, meeting: detail.meeting }} calendarEventId={calendarEventId} canManage={canManage} nameOf={nameOf} />
      : null
  }

  const h = detail.header
  const accent = KIND_STYLE[h.kind]?.accent ?? KIND_STYLE.other.accent
  const start = new Date(h.startsAt)
  const time = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const dateLine = `${start.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })} · ${time(start)} – ${time(new Date(h.endsAt))}${h.format ? ` · ${h.format.replace(/^bo/i, 'Bo')}` : ''}`
  const gameLabel = (g: HistoryGame) => `G${g.index} ${g.win === true ? t('teamSessions.winShort') : g.win === false ? t('teamSessions.lossShort') : ''}`.trim()

  const exportSummary = async () => {
    const text = summaryLines(detail, {
      date: dateLine,
      kind: t(`teamSessions.type.${h.kind}`),
      game: (g) => `${gameLabel(g)}${g.durationSec ? ` · ${formatClock(g.durationSec)}` : ''}${g.enemyTeamName ? ` · vs ${g.enemyTeamName}` : ''}`,
      objective: objectiveLabel,
      held: (held) => t(held === true ? 'teamSessions.detail.held' : held === false ? 'teamSessions.detail.notHeld' : 'teamSessions.detail.notJudged'),
      team: t('teamSessions.detail.teamStats'),
    }).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast({ title: t('teamSessions.detail.exported') })
    } catch {
      toast({ title: t('teamSessions.detail.exportFailed'), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-3 animate-fade-in">
      {/* Layout audit 02/12: back link, kind, title, date, staff and score on one line (was a 140 px card), actions on
          the right. */}
      <header className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1">
        <BackLink />
        <span className="text-xs font-semibold" style={{ color: accent }}>{t(`teamSessions.type.${h.kind}`)}</span>
        <h1 className="font-display text-2xl font-bold text-ink-hi">{h.title}</h1>
        <p className="font-display text-2xl tabular-nums text-ink-hi" aria-label={t('teamSessions.detail.score', { wins: h.wins, losses: h.losses })}>
          {h.wins} – {h.losses}
        </p>
        <p className="min-w-0 truncate text-xs tabular-nums text-ink-low">
          {dateLine}
          {h.responsibleUserIds.length > 0 && <> · {t('teamSessions.detail.responsible', { names: h.responsibleUserIds.map((id) => nameOf(id)).join(', ') })}</>}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          {calendarEventId && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/planning?event=${encodeURIComponent(calendarEventId)}`}><CalendarDays className="mr-1.5 h-3.5 w-3.5" />{t('teamSessions.detail.openPlanning')}</Link>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => { void exportSummary() }}>
            <ClipboardCopy className="mr-1.5 h-3.5 w-3.5" />{t('teamSessions.detail.export')}
          </Button>
        </div>
      </header>

      {detail.games.length === 0 ? (
        <p className={cn(panel, 'text-sm text-ink-low')}>{t('teamSessions.detail.noGames')}</p>
      ) : (
        <>
          {/* Tabs: team view (this page) / individual stats (the player sheet) */}
          <div role="tablist" aria-label={t('teamSessions.detail.indiv.tabsLabel')} className="flex gap-1 border-b border-rule">
            {([['team', 'tabTeam'], ['indiv', 'tabIndiv']] as const).map(([id, key]) => (
              <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={id === 'team'} aria-controls="team-panel" disabled={id === 'indiv' && sel.players.length === 0}
                onClick={() => { if (id === 'indiv') navigate(sheetPath(sortByRole(sel.players, { isGuest: (x) => x.memberId.startsWith('guest:') })[0].memberId)) }}
                className={cn('-mb-px rounded-t px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  id === 'team' ? 'border-b-2 border-brand text-ink-hi' : 'text-ink-low hover:text-ink')}>
                {t(`teamSessions.detail.indiv.${key}`)}
              </button>
            ))}
          </div>

          {/* Game filter, and the team view's 3 parts (layout audit 02/12: one long column became 3 views that each fit) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <GameFilter games={detail.games} value={gameIndex} onPick={pickGame} />
            {/* 03/12: the players' POV of each game on YouTube, on this line (hidden until the server has them). */}
            <PovStrip sessionId={sessionId} games={detail.games} myUserId={myUserIdForPov} nameOf={nameOf} />
            {/* DECISIONS 10/12 « Onglets »: the shared framed tabs, not pills. */}
            <FramedTabs label={t('teamSessions.detail.views.label')} value={view} onChange={setView}
              items={(['collective', 'team', 'notes'] as const).map((v) => ({ id: v, label: t(`teamSessions.detail.views.${v}`) }))} />
          </div>

          {/* 10/12: the games' .rofl replays, « Lancer le replay » and the recorded review (hidden on the web). */}
          <SessionReplays sessionId={sessionId} games={detail.games} canManage={canManage} endedAt={h.endsAt} />

          {view !== 'notes' && (sel.game && sel.game.stats !== 'ready' ? (
            <p className={cn(panel, 'text-sm text-ink-low')}>
              {t(sel.game.stats === 'not-fetched' ? 'teamSessions.detail.statsLoading' : sel.game.stats === 'no-side' ? 'teamSessions.detail.statsNoSide' : 'teamSessions.detail.statsError', { n: sel.game.index })}
            </p>
          ) : (
            <>
              <div id="team-panel" role="tabpanel" aria-labelledby="tab-team" className="space-y-3">
                {view === 'collective' && (
                  <CollectiveStatsBlock state={collective.state} gameIndex={gameIndex} onRetry={() => { void collective.reload() }} onExtract={(ids) => { void collective.extract(ids) }} extracting={collective.extracting}
                    matchIdOf={gameMatchIds} roleOf={(id) => sel.players.find((p) => p.memberId === id)?.role}
                    headerAside={canManage && detail ? <SummaryAuthors sessionId={sessionId} games={detail.games} nameOf={nameOf} onReread={() => { void collective.reload() }} /> : undefined} />
                )}
                {view === 'team' && sel.team && <TeamStatsBlock team={sel.team} single={!!sel.game} counted={sel.counted} />}
                {view === 'team' && sel.game?.timeline && <GamesFrieze games={[sel.game.timeline]} pageSize={1} />}
                {view === 'team' && sel.players.length > 0 && <PlayerStatsBlock players={sel.players} duels={sel.duels} whole={!sel.game} sheetPath={sheetPath}
                  unknown={unknownOf(sel.game ? [sel.game] : detail.games)} linkGroup={linkGroup} onLinked={() => { void load() }} />}
              </div>
            </>
          ))}
          {!sel.game && detail.games.some((g) => g.stats === 'error' || g.stats === 'no-side') && (
            <p className="text-xs text-ink-low">
              {detail.games.filter((g) => g.stats === 'error' || g.stats === 'no-side').map((g) => t('teamSessions.detail.statsError', { n: g.index })).join(' · ')}
            </p>
          )}
        </>
      )}

      {(view === 'notes' || detail.games.length === 0) && (
        <div className="grid items-start gap-3 xl:grid-cols-2">
          {detail.objectives.length > 0 && (
            <ObjectivesBlock detail={detail} canManage={canManage} objectiveLabel={objectiveLabel} onChanged={setDetail} />
          )}
          <NotesBlock detail={detail} gameId={sel.game?.gameId ?? null} canManage={canManage} nameOf={nameOf} calendarEventId={calendarEventId} />
        </div>
      )}
    </div>
  )
}

function BackLink() {
  const { t } = useTranslation()
  return (
    <Link to="/team-sessions" className="inline-flex items-center gap-1 text-sm text-ink-low hover:text-brand">
      <ArrowLeft className="h-3.5 w-3.5" />{t('teamSessions.title')}
    </Link>
  )
}

/* ─── Block 1: team stats ─── */

function StatTile({ label, our, enemy, delta, deltaGood }: { label: string; our: string; enemy?: string; delta?: string; deltaGood?: boolean | null }) {
  return (
    <div className="rounded-md border border-rule bg-ground/40 px-3 py-2">
      <p className="text-[10px] font-semibold text-ink-low">{label}</p>
      <p className="mt-0.5 tabular-nums text-lg text-ink-hi tabular-nums">{our}</p>
      <p className="tabular-nums text-[11px] tabular-nums">
        {enemy && <span className="text-ink-low">{enemy}</span>}
        {delta && <span className={cn('ml-1.5', deltaGood == null ? 'text-ink-low' : deltaGood ? 'text-win' : 'text-fatale')}>{delta}</span>}
      </p>
    </div>
  )
}

const kda = (s: SideTotals) => `${s.kills} / ${s.deaths} / ${s.assists}`
const k = (n: number) => (Math.abs(n) >= 1000 ? `${nf((n / 1000), 1)}k` : String(Math.round(n)))
const signed = (n: number, fmt = k) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmt(Math.abs(n))}`

function TeamStatsBlock({ team, single, counted }: { team: TeamTotals; single: boolean; counted: number }) {
  const { t } = useTranslation()
  const o = team.our, e = team.enemy
  const them = (v: string) => t('teamSessions.detail.them', { value: v })
  return (
    <Block title={t('teamSessions.detail.teamStats')} right={!single ? <span className="tabular-nums text-xs text-ink-low">{t('teamSessions.detail.gamesCounted', { count: counted })}</span> : undefined}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="K / D / A" our={kda(o)} enemy={them(kda(e))} delta={signed(o.kills - e.kills, String)} deltaGood={o.kills === e.kills ? null : o.kills > e.kills} />
        <StatTile label={t('teamSessions.detail.gold')} our={k(o.gold)} enemy={them(k(e.gold))} delta={signed(o.gold - e.gold)} deltaGood={o.gold === e.gold ? null : o.gold > e.gold} />
        <StatTile label={t('teamSessions.detail.damage')} our={k(o.damage)} enemy={them(k(e.damage))} delta={signed(o.damage - e.damage)} deltaGood={o.damage === e.damage ? null : o.damage > e.damage} />
        <StatTile label={t('teamSessions.detail.vision')} our={String(Math.round(o.vision))} enemy={them(String(Math.round(e.vision)))} delta={signed(o.vision - e.vision, (n) => String(Math.round(n)))} deltaGood={o.vision === e.vision ? null : o.vision > e.vision} />
        <StatTile label={t(single ? 'teamSessions.detail.duration' : 'teamSessions.detail.avgDuration')} our={formatClock(team.avgDurationSec) ?? '—'} />
      </div>
    </Block>
  )
}

/* ─── Block 2: player stats, with the lane duel ─── */

/** 12/12: an account of our side that matches nobody of the group, with a game it played and who else played it. */
interface UnknownRow { puuid: string; gameName: string; tagLine: string | null; sessionGameId: string; busyKeys: Set<string> }
/** The unknown accounts of these games, by their row key in the players table (the in-game name). Pure. */
function unknownOf(games: readonly HistoryGame[]): Map<string, UnknownRow> {
  const out = new Map<string, UnknownRow>()
  for (const g of games) {
    const unknownKeys = new Set((g.unknown ?? []).map((u) => u.key))
    const busy = g.players.map((p) => p.memberId).filter((k) => !unknownKeys.has(k))
    for (const u of g.unknown ?? []) {
      const row = out.get(u.key) ?? { puuid: u.puuid, gameName: u.gameName, tagLine: u.tagLine, sessionGameId: g.gameId, busyKeys: new Set<string>() }
      for (const k of busy) row.busyKeys.add(k)
      out.set(u.key, row)
    }
  }
  return out
}

function PlayerStatsBlock({ players, duels, whole, sheetPath, unknown, linkGroup, onLinked }: {
  players: SynergyPlayerStats[]; duels: TeamSessionHistoryDetail['games'][number]['duels']; whole: boolean; sheetPath: (memberId: string) => string
  unknown?: Map<string, UnknownRow>; linkGroup?: Group | null; onLinked?: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState<string | null>(null)
  const rows = sortByRole(players, { isGuest: (x) => x.memberId.startsWith('guest:') })
  const cols = ['KDA', 'CS/min', 'Gold/min', 'DMG/min', 'Vision', t('teamSessions.detail.dmgShare'), 'KP']
  return (
    <Block title={t('teamSessions.detail.playerStats')}>
      {/* On a phone the table scrolls sideways, the player column stays (lot 4). */}
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <table className="w-full min-w-[640px] text-xs">
          <thead className="text-[10px] text-ink-low">
            <tr>
              <th className="sticky left-0 z-10 bg-surface px-2 py-1.5 text-left font-semibold">{t('teamSessions.detail.player')}</th>
              <th className="px-2 py-1.5 text-left font-semibold">{t('teamSessions.detail.role')}</th>
              <th className="px-2 py-1.5 text-left font-semibold">{t('teamSessions.detail.champion')}</th>
              {cols.map((c) => <th key={c} className="px-2 py-1.5 text-right font-semibold">{c}</th>)}
              <th className="w-6" />
            </tr>
          </thead>
          <tbody className="divide-y divide-rule/40">
            {rows.map((p) => {
              const duel = duels.find((d) => d.role === p.role)
              const isOpen = open === p.memberId
              const champ = p.byChampion.map((c) => championDisplayName(c.championKey)).join(', ')
              const a = p.averages
              return (
                <Fragment key={p.memberId}>
                  <tr className="cursor-pointer hover:bg-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link"
                    tabIndex={0}
                    // 12/12: a click inside the « Relier à… » panel (rendered on <body>) is not a click on the row.
                    onClick={(e) => { if (e.currentTarget.contains(e.target as Node)) navigate(sheetPath(p.memberId)) }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) navigate(sheetPath(p.memberId)) }}>
                    <td className="sticky left-0 z-10 bg-surface px-2 py-2 font-semibold text-ink-hi">
                      {p.displayName}
                      {whole && !unknown?.has(p.memberId) && <span className="ml-1 font-normal text-ink-low">({t('teamSessions.detail.gamesCount', { count: p.gamesPlayed })})</span>}
                      {unknown?.has(p.memberId) && <>
                        <span className="ml-1 font-normal text-ink-low">{unknown.get(p.memberId)!.tagLine ? `#${unknown.get(p.memberId)!.tagLine} · ` : '· '}{t('staffLinks.unknown.notRegistered')}</span>
                        {linkGroup && <span className="ml-2 inline-block">
                          <LinkUnknownButton group={linkGroup} account={unknown.get(p.memberId)!} sessionGameId={unknown.get(p.memberId)!.sessionGameId} busyKeys={unknown.get(p.memberId)!.busyKeys} onLinked={onLinked} />
                        </span>}
                      </>}
                    </td>
                    <td className="px-2 py-2 text-[11px] font-medium text-ink-low">{p.role === 'MID' ? 'Mid' : p.role === 'JUNGLE' ? 'Jungle' : p.role === 'TOP' ? 'Top' : p.role === 'SUPPORT' ? 'Support' : p.role}</td>
                    <td className="max-w-[140px] truncate px-2 py-1.5 text-ink" title={champ}>{p.byChampion.length === 0 ? '—' : <span className="flex items-center gap-1">{p.byChampion.slice(0, 5).map((c) => <ChampName key={c.championKey} id={c.championKey} size={20} />)}{p.byChampion.length > 5 && <span className="text-xs text-ink-low">+{p.byChampion.length - 5}</span>}</span>}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{nf(a.kda, 2)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{nf(a.csPerMin, 1)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{Math.round(a.goldPerMin)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{Math.round(a.damagePerMin)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{nf(a.visionScore, 1)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{Math.round(p.shares.damagePct)} %</td>
                    <td className="px-2 py-1.5 text-right tabular-nums tabular-nums">{Math.round(p.shares.kpPct)} %</td>
                    <td className="px-1">
                      {duel && (
                        <button type="button" aria-expanded={isOpen} aria-label={t('teamSessions.detail.showDuel', { name: p.displayName })}
                          onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : p.memberId) }}
                          className="rounded p-0.5 text-ink-low hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-180')} />
                        </button>
                      )}
                    </td>
                  </tr>
                  {isOpen && duel && (
                    <tr><td colSpan={cols.length + 4} className="bg-ground/30 p-2"><DuelComparisonTable rows={[duel]} /></td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </Block>
  )
}

/* ─── Block 3: the session's objectives ─── */

function Verdict({ value }: { value: boolean | null | undefined }) {
  const { t } = useTranslation()
  if (value === true) return <span className="inline-flex items-center gap-1 text-win"><Check className="h-3 w-3" />{t('teamSessions.detail.held')}</span>
  if (value === false) return <span className="inline-flex items-center gap-1 text-fatale"><X className="h-3 w-3" />{t('teamSessions.detail.notHeld')}</span>
  return <span className="text-ink-low">{t('teamSessions.detail.notJudged')}</span>
}

/** Staff toggle: held → not held → no verdict → held. */
function VerdictToggle({ value, label, onSet }: { value: boolean | null | undefined; label: string; onSet: (next: boolean | null) => void }) {
  const next = value === true ? false : value === false ? null : true
  return (
    <button type="button" onClick={() => onSet(next)} aria-label={label}
      className={cn('flex h-6 w-6 items-center justify-center rounded border text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
        value === true ? 'border-win/60 bg-win/15 text-win' : value === false ? 'border-fatale/60 bg-fatale/15 text-fatale' : 'border-rule text-ink-low')}>
      {value === true ? <Check className="h-3 w-3" /> : value === false ? <X className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
    </button>
  )
}

function ObjectivesBlock({ detail, canManage, objectiveLabel, onChanged }: {
  detail: TeamSessionHistoryDetail
  canManage: boolean
  objectiveLabel: (id: string) => string
  onChanged: (d: TeamSessionHistoryDetail) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const set = historyApi().teamSessionSetObjectiveResult
  const editable = canManage && !!set
  const noVerdictYet = detail.objectives.every((o) => o.held == null && o.session == null && Object.keys(o.byGame).length === 0)

  const write = async (o: HistoryObjective, gameId: string | null, met: boolean | null) => {
    const before = detail
    const patched: HistoryObjective = gameId == null
      ? { ...o, session: met }
      : { ...o, byGame: Object.fromEntries(Object.entries({ ...o.byGame, [gameId]: met }).filter(([, v]) => v != null)) as Record<string, boolean> }
    onChanged({ ...detail, objectives: detail.objectives.map((x) => (x.objectiveId === o.objectiveId ? patched : x)) })
    try {
      await set!(detail.header.sessionId, o.objectiveId, gameId, met)
    } catch (err) {
      onChanged(before)
      const msg = (err as Error)?.message ?? ''
      toast({
        title: t(/NOT_AVAILABLE/.test(msg) || isServerNotReadyError(err) ? 'teamSessions.detail.verdictNotAvailable' : /FORBIDDEN/.test(msg) ? 'teamSessions.detail.verdictForbidden' : 'teamSessions.loadFailedCause'),
        variant: 'destructive',
      })
    }
  }

  return (
    <Block title={t('teamSessions.detail.objectives')}>
      {noVerdictYet && <p className="text-xs text-ink-low">{t(editable ? 'teamSessions.detail.noVerdictStaff' : 'teamSessions.detail.noVerdict')}</p>}
      <ul className="space-y-2">
        {detail.objectives.map((o) => (
          <li key={o.objectiveId} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="min-w-[180px] flex-1 font-medium text-ink-hi">{objectiveLabel(o.objectiveId)}</span>
            <span className="w-24"><Verdict value={o.held} /></span>
            <span className="flex flex-wrap items-center gap-1.5">
              {detail.games.map((g) => (
                <span key={g.gameId} className="flex items-center gap-1">
                  <span className="tabular-nums text-[10px] text-ink-low">G{g.index}</span>
                  {editable
                    ? <VerdictToggle value={o.byGame[g.gameId]} label={t('teamSessions.detail.setVerdict', { objective: objectiveLabel(o.objectiveId), game: `G${g.index}` })} onSet={(met) => { void write(o, g.gameId, met) }} />
                    : <span className={cn('tabular-nums text-[10px]', o.byGame[g.gameId] === true ? 'text-win' : o.byGame[g.gameId] === false ? 'text-fatale' : 'text-ink-low')}>
                        {o.byGame[g.gameId] === true ? '✓' : o.byGame[g.gameId] === false ? '✗' : '–'}
                      </span>}
                </span>
              ))}
              {editable && (
                <span className="ml-2 flex items-center gap-1">
                  <span className="text-[10px] text-ink-low">{t('teamSessions.detail.wholeShort')}</span>
                  <VerdictToggle value={o.session} label={t('teamSessions.detail.setVerdict', { objective: objectiveLabel(o.objectiveId), game: t('teamSessions.detail.whole') })} onSet={(met) => { void write(o, null, met) }} />
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  )
}

/* ─── Block 4: notes and reviews ─── */

function NotesBlock({ detail, gameId, canManage, nameOf, calendarEventId }: {
  detail: TeamSessionHistoryDetail
  gameId: string | null
  canManage: boolean
  nameOf: NameOf
  calendarEventId: string | null
}) {
  const { t } = useTranslation()
  // 02/12/2026: transcripts and summaries deleted (or transcribed again) here are reflected at once.
  const [edits, setEdits] = useState<Record<string, { transcript?: string | null; summary?: string | null }>>({})
  const merged = detail.reviews.map((r) => ({ ...r, ...edits[r.id] }))
  const reviews = orderForGame(merged.filter((r) => r.summary || r.youtubeUrl || r.transcript || r.status === 'processing'), gameId)
  const edit = (id: string, patch: { transcript?: string | null; summary?: string | null }) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }))
  const notes = detail.scrimNotes
  const hasNotes = !!notes && (!!notes.prepNotes || !!notes.reviewNotes || notes.checklist.length > 0)
  const attendance = Object.entries(detail.attendance)
  const gameOf = (id: string | null) => detail.games.find((g) => g.gameId === id)
  const empty = reviews.length === 0 && detail.feedback.length === 0 && !hasNotes && attendance.length === 0

  return (
    <Block title={t('teamSessions.detail.notes')}>
      {empty ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-low">
          <span>{t('teamSessions.detail.noReview')}</span>
          {canManage && calendarEventId && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/team-session/${encodeURIComponent(calendarEventId)}?final=1`}>{t('teamSessions.detail.doReview')}</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.length > 0 && (
            <div className="space-y-2">
              {reviews.map((r) => {
                const g = gameOf(r.gameId)
                return (
                  <article key={r.id} className="rounded-md border border-rule bg-ground/30 p-3">
                    <p className="text-[11px] font-semibold text-ink-low">
                      {g ? t('teamSessions.detail.gameReview', { n: g.index }) : r.scope === 'meeting' ? t('teamSessions.detail.meetingReview') : t('teamSessions.detail.sessionReview')}
                    </p>
                    {r.summary && (
                      <div className="mt-1 flex items-start gap-2">
                        <p className="flex-1 whitespace-pre-wrap text-sm text-ink">{r.summary}</p>
                        {canManage && (
                          <DeleteNoteButton what={t('notesDelete.summary')} description={t('notesDelete.descTeam')} onDelete={async () => {
                            await window.api.teamSessionReviewUpdate(r.id, { summary: null })
                            edit(r.id, { summary: null })
                          }} />
                        )}
                      </div>
                    )}
                    {r.youtubeUrl && (
                      <a href={r.youtubeUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand hover:underline">
                        {t('teamSessions.detail.watchVod')}<ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {r.transcript && (
                      <details className="mt-1 text-xs text-ink-low">
                        <summary className="cursor-pointer">{t('teamSessions.detail.transcript')}</summary>
                        <p className="mt-1 whitespace-pre-wrap">{r.transcript}</p>
                      </details>
                    )}
                    <TranscriptActions className="mt-1.5" review={r} canManage={canManage} onChanged={(transcript) => edit(r.id, { transcript })} />
                  </article>
                )
              })}
            </div>
          )}

          {detail.feedback.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold text-ink-low">{t('teamSessions.detail.feedback')}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {detail.feedback.map((f) => (
                  <article key={f.userId} className="rounded-md border border-rule bg-ground/30 p-3">
                    <p className="text-xs font-semibold text-ink-hi">{nameOf(f.userId)}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{f.body}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {hasNotes && notes && (
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold text-ink-low">{t('teamSessions.detail.scrimNotes')}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {notes.prepNotes && <article className="rounded-md border border-rule bg-ground/30 p-3"><p className="text-[11px] text-ink-low">{t('teamSessions.detail.prep')}</p><p className="mt-1 whitespace-pre-wrap text-sm">{notes.prepNotes}</p></article>}
                {notes.reviewNotes && <article className="rounded-md border border-rule bg-ground/30 p-3"><p className="text-[11px] text-ink-low">{t('teamSessions.detail.after')}</p><p className="mt-1 whitespace-pre-wrap text-sm">{notes.reviewNotes}</p></article>}
              </div>
              {notes.checklist.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs">
                  {notes.checklist.map((c, i) => (
                    <li key={i} className={cn('flex items-center gap-1.5', c.done ? 'text-ink' : 'text-ink-low')}>
                      {c.done ? <Check className="h-3 w-3 text-win" /> : <Minus className="h-3 w-3" />}{c.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {attendance.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold text-ink-low">{t('teamSessions.detail.attendance')}</h3>
              <p className="text-xs text-ink">
                {attendance.map(([id, here]) => (
                  <span key={id} className={cn('mr-3 inline-flex items-center gap-1', !here && 'text-ink-low line-through')}>{nameOf(id)}</span>
                ))}
              </p>
            </div>
          )}

          {reviews.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-low">
              <span>{t('teamSessions.detail.noReview')}</span>
              {canManage && calendarEventId && (
                <Button asChild size="sm" variant="outline">
                  <Link to={`/team-session/${encodeURIComponent(calendarEventId)}?final=1`}>{t('teamSessions.detail.doReview')}</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Block>
  )
}
