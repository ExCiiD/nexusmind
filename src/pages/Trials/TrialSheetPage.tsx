/**
 * Essais › a trial player's sheet (DECISIONS 03/12): /trial/:groupId/:candidateId?view=general|sessions&game=N.
 * - « Fiche générale » (default): the player's individual sheet over ALL the team sessions of the trial, the same
 *   presentation as a session sheet (Empreinte, stats, prio / crossmap, deaths…). The trial's sessions are joined into one
 *   (lib/trialSessionsCore combinedTrialDetail: the session history's own whole-session builder) and the timeline
 *   figures go through the same assembly as a session's (combinePlayerSessionStats) — no second calculation.
 * - « Détails des sessions »: the sessions, each opening the player's sheet of that session, and its games' sheets.
 */
import { useMemo } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildSheetSource } from '@/lib/statsExport/sources/screens'
import { roleWord } from '@/lib/statsExport/fmt'
import { championDisplayName } from '@/lib/championDisplay'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ErrorState } from '@/components/ui/data-state'
import { GameFilter } from '@/components/TeamSession/GameFilter'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { PlayerSheet } from '@/components/TeamSession/PlayerSheet'
import type { IndivState } from '@/components/TeamSession/PlayerIndivBlocks'
import { TrialSessionList, useTrialSessions } from '@/components/Trials/TrialSessionsTab'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { combinePlayerSessionStats, type PlayerSessionStats } from '@/lib/playerSessionStatsCore'
import { buildPlayerStatsSheet } from '@/lib/playerStatsSheetCore'
import { parseGameParam, selectGame } from '@/lib/teamSessionHistoryView'
import { TRIAL_PLAYER_KEY, combinedTrialDetail } from '@/lib/trialSessionsCore'
import type { TrialCandidate } from '@/lib/trials'
import type { SharedRosterMember } from '@/lib/team'
import { fmtDate } from '@/lib/format'
import { historyApi } from '@/pages/TeamSessions/historyContract'
import { PlayerAccountsButton, canLinkAccounts } from '@/components/team/StaffLinkedAccounts'
import { useCollab } from '@/hooks/useCollab'
import { invalidateGroupTryouts } from '@/lib/groupQueries'

type Tab = 'general' | 'sessions'

export function TrialSheetPage() {
  const { t, i18n } = useTranslation()
  const { groupId = '', candidateId = '' } = useParams<{ groupId: string; candidateId: string }>()
  const [params, setParams] = useSearchParams()
  // `view`, not `tab`: the player sheet inside keeps its own ?tab= (Laning, Combat…).
  const tab: Tab = params.get('view') === 'sessions' ? 'sessions' : 'general'
  // 12/12: « Relier un compte » (the staff): an account seen in the group's sessions, or a Riot ID, counts for this candidate.
  const { groups, nameOf } = useCollab()
  const linkGroup = useMemo(() => { const g = groups.find((x) => x.id === groupId); return g && canLinkAccounts(g) ? g : null }, [groups, groupId])

  // The trial files: the same cache entry as the Essais page (TryoutsView).
  const filesQ = useCachedResource<{ list: TrialCandidate[]; roster: SharedRosterMember[] }>(groupId ? groupKey(groupId, 'trials') : null, async () => {
    const [list, shared] = await Promise.all([window.api.trialsList(groupId), window.api.teamGetShared(groupId).catch(() => ({ roster: [] as SharedRosterMember[] }))])
    return { list, roster: shared.roster }
  })
  const candidate = filesQ.data?.list.find((c) => c.id === candidateId) ?? null
  const { details, rows, period, loading, error } = useTrialSessions(groupId || null, candidate)

  const combined = useMemo(() => combinedTrialDetail(details, rows), [details, rows])
  const indexOf = useMemo(() => new Map(combined.games.map((g) => [g.gameId, g.index])), [combined])
  // The timeline figures of each session (the session sheet's own call), joined by the same assembly.
  const statsQ = useCachedQuery<PlayerSessionStats | null>(
    rows.length ? `trials:sheet-stats:${groupId}:${candidateId}:${rows.map((r) => r.sessionId).join(',')}` : null,
    async () => {
      const get = historyApi().teamSessionPlayerStats
      if (!get) return null
      const mine = await Promise.all(rows.map(async (r) => (await get(r.sessionId).catch(() => [] as PlayerSessionStats[])).find((p) => p.memberId === r.memberId) ?? null))
      return combinePlayerSessionStats(mine.filter((s): s is PlayerSessionStats => !!s).reverse(), TRIAL_PLAYER_KEY, (id) => indexOf.get(id))
    },
  )
  const indivState: IndivState = !historyApi().teamSessionPlayerStats ? 'unavailable' : statsQ.error ? 'error' : statsQ.data === undefined ? 'loading' : 'ready'

  const gameIndex = parseGameParam(params.get('game'), combined.games)
  const sheet = useMemo(() => buildPlayerStatsSheet(combined, TRIAL_PLAYER_KEY, gameIndex), [combined, gameIndex])
  const sel = useMemo(() => selectGame(combined, gameIndex), [combined, gameIndex])
  const gameMatchIds = useMemo(() => Object.fromEntries(combined.games.map((g) => [g.gameId, g.matchId])), [combined])
  const set = (patch: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(patch)) { if (v == null) n.delete(k); else n.set(k, v) }
    return n
  }, { replace: true })

  const back = (
    <Link to="/management?tab=trials" className="flex h-7 shrink-0 items-center rounded-full border border-hextech-border-dim px-3 text-xs text-hextech-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
      ← {t('tryouts.sheet.back')}
    </Link>
  )
  if (filesQ.data === undefined || (candidate && loading)) {
    return (
      <div className="w-full space-y-3 py-4" aria-busy role="status" aria-label={t('tryouts.sessions.loading')}>
        <div className="h-10 animate-pulse rounded-lg bg-hextech-elevated/60" />
        <div className="h-64 animate-pulse rounded-lg bg-hextech-elevated/60" />
      </div>
    )
  }
  if (!candidate || error) {
    return (
      <div className="w-full space-y-3 py-4">
        {back}
        <ErrorState title={t('tryouts.sheet.notFound')} cause={t('tryouts.sheet.notFoundCause')} />
      </div>
    )
  }

  const name = candidate.guest ? `${candidate.guest.gameName}#${candidate.guest.tagLine}` : candidate.displayName
  const wins = rows.reduce((n, r) => n + r.wins, 0), losses = rows.reduce((n, r) => n + r.losses, 0), games = rows.reduce((n, r) => n + r.games, 0)
  const periodText = candidate.periodStart || candidate.periodEnd
    ? `${candidate.periodStart ? fmtDate(candidate.periodStart) : '…'} → ${candidate.periodEnd ? fmtDate(candidate.periodEnd) : '…'}`
    : t('tryouts.sheet.season')

  return (
    <div className="w-full space-y-3 pb-3 pt-1 animate-fade-in">
      <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
        {back}
        <h1 className="font-condensed text-[26px] font-extrabold uppercase leading-none tracking-[0.02em] text-ink-hi">{name}</h1>
        <span className="rounded border border-hextech-gold/70 px-1.5 text-[11px] font-bold text-hextech-gold">{candidate.role === 'SUPPORT' ? 'SUP' : candidate.role === 'JUNGLE' ? 'JGL' : candidate.role}</span>
        {/* 03/12 (no page scroll): the two views sit on the title line. */}
        {/* DECISIONS 10/12 « Onglets »: the shared framed tabs, not pills. */}
        <FramedTabs label={t('tryouts.sheet.tabs')} value={tab} className="shrink-0" onChange={(id) => set({ view: id === 'general' ? null : id, game: null })}
          items={[{ id: 'general' as Tab, label: t('tryouts.sheet.general') }, { id: 'sessions' as Tab, label: t('tryouts.sheet.sessions') }]} />
        <p className="min-w-0 flex-1 truncate text-[13px] text-ink-low">
          {[t('tryouts.sheet.trial', { period: periodText }), t('tryouts.sheet.summary', { sessions: rows.length, games }), `${wins} ${t('teamSessions.winShort')} – ${losses} ${t('teamSessions.lossShort')}`].join(' · ')}
        </p>
        {/* Export des stats (12/12): the candidate's games of the trial (stats only, no staff note), the last button. */}
        <div className="ml-auto flex items-center gap-2">
          {linkGroup && (candidate.userId || candidate.guestId) && (
            <PlayerAccountsButton group={linkGroup} nameOf={nameOf} label={t('staffLinks.trialButton')} seenFirst
              entry={{ userId: candidate.userId, guestId: candidate.guestId, displayName: candidate.displayName, kind: candidate.guestId && !candidate.userId ? 'guest' : 'member', riotId: candidate.guest ? `${candidate.guest.gameName}#${candidate.guest.tagLine}` : null }}
              onChanged={() => { invalidateGroupTryouts(groupId); void filesQ.load() }} />
          )}
          {tab === 'general' && combined.games.length > 0 && <GameFilter inline allLabel={t('tryouts.sheet.allGames')} games={combined.games} value={gameIndex} onPick={(i) => set({ game: i == null ? null : String(i) })} />}
          <ExportMenu source={rows.length ? buildSheetSource(sheet, name, roleWord(candidate.role), t('statsExport.title.trial'), periodText, 'trials', t, exportLang(i18n.language), championDisplayName) : null} />
        </div>
      </header>

      {tab === 'sessions' ? (
        <TrialSessionList rows={rows} details={details} period={period} />
      ) : rows.length === 0 ? (
        <TrialSessionList rows={[]} details={[]} period={period} />
      ) : (
        <PlayerSheet sheet={sheet} name={name} role={candidate.role} teamPlayers={sel.players} indiv={statsQ.data ?? null} indivState={indivState}
          onPickGame={(i) => set({ game: String(i) })} gameMatchIds={gameMatchIds} />
      )}
    </div>
  )
}
