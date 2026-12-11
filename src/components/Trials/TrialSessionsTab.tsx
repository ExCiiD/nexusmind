/**
 * Essais › a trial player's team sessions (DECISIONS 03/12).
 * - In the trial file (« Sessions d'équipe » tab): the way to the « Fiche générale » (the average of the trial's
 *   sessions, pages/Trials/TrialSheetPage) and the list of the sessions.
 * - The list: date, opponent or title, games, champions, W/L, newest first. A row opens the player's individual sheet
 *   of that session directly; its game chips open the sheet of one game (?game=N), the same sheet as from the session.
 * The matching is the Stats collectives one (lib/trialSessionsCore); cut by the trial's period when it has one.
 */
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRight, LayoutDashboard, Loader2 } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { fmtDate } from '@/lib/format'
import type { TeamSessionHistoryDetail, TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import type { TrialCandidate } from '@/lib/trials'
import { trialIdentity, trialSessions, trialWindow, type TrialSessionRow } from '@/lib/trialSessionsCore'
import { cn } from '@/lib/utils'
import { playerSheetHref } from '@/pages/TeamSessions/sessionLinks'

const PAGE = 50
const MAX_PAGES = 6
const PARALLEL = 4

/** The group's team sessions with games inside the window (the history pages, newest first, until the window's start). */
async function loadSessions(groupId: string, range: { from: number; to: number } | null): Promise<TeamSessionHistoryDetail[]> {
  const rows: TeamSessionHistoryRow[] = []
  let before: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await window.api.teamSessionHistoryList(groupId, { kind: 'all', period: range ? 'all' : 'season', limit: PAGE, before })
    rows.push(...page.sessions)
    const last = page.sessions[page.sessions.length - 1]
    if (!page.hasMore || !last || (range && Date.parse(last.startsAt) < range.from)) break
    before = last.startsAt
  }
  const wanted = rows.filter((r) => !r.meeting && r.games.length > 0 && (!range || (Date.parse(r.startsAt) >= range.from && Date.parse(r.startsAt) < range.to)))
  const details: TeamSessionHistoryDetail[] = []
  for (let i = 0; i < wanted.length; i += PARALLEL) {
    const batch = await Promise.all(wanted.slice(i, i + PARALLEL).map((r) => window.api.teamSessionHistoryDetail(r.sessionId).catch(() => null)))
    for (const d of batch) if (d) details.push(d)
  }
  return details
}

/** The trial player's sessions (one cache entry per file and period, shared by the file and the general sheet). */
export function useTrialSessions(groupId: string | null, candidate: TrialCandidate | null) {
  const period = candidate ? trialWindow(candidate.periodStart, candidate.periodEnd) : null
  const q = useCachedQuery<TeamSessionHistoryDetail[]>(
    groupId && candidate ? `trials:sessions:${groupId}:${candidate.id}:${candidate.periodStart ?? ''}:${candidate.periodEnd ?? ''}` : null,
    () => loadSessions(groupId!, period),
  )
  const details = q.data ?? []
  const rows: TrialSessionRow[] = candidate ? trialSessions(details, trialIdentity(candidate), period) : []
  return { details, rows, period, loading: q.data === undefined && !q.error, error: q.error }
}

/** The « : » of a guest key stays as is: the route does not decode %3A, so `guest%3A…` would find nobody. */
export const sessionSheetPath = (r: Pick<TrialSessionRow, 'sessionId' | 'calendarEventId' | 'eventDeleted' | 'memberId'>, game?: number) =>
  playerSheetHref(r, r.memberId, game || null).replace(/%3A/gi, ':')

export function TrialSessionList({ rows, details, period }: { rows: TrialSessionRow[]; details: TeamSessionHistoryDetail[]; period: { from: number; to: number } | null }) {
  const { t } = useTranslation()
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-rule bg-surface/40 p-4">
        <p className="text-sm font-semibold text-ink-hi">{period ? t('tryouts.sessions.noneDuring') : t('tryouts.sessions.none')}</p>
        <p className="mt-1 text-xs text-ink-low">{t('tryouts.sessions.noneHint')}</p>
      </div>
    )
  }
  const byId = new Map(details.map((d) => [d.header.sessionId, d]))
  return (
    <ul className="divide-y divide-rule rounded-lg border border-rule" aria-label={t('tryouts.tabs.sessions')}>
      {rows.map((r) => {
        // The games of the session the player played (« dans une session, ses fiches par partie »).
        const played = (byId.get(r.sessionId)?.games ?? []).filter((g) => g.players.some((p) => p.memberId === r.memberId))
        return (
          <li key={r.sessionId} className="grid min-h-[44px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pr-2">
            <Link to={sessionSheetPath(r)}
              className="grid min-w-0 grid-cols-[56px_minmax(0,1fr)_auto_auto_16px] items-center gap-3 px-3 py-1.5 text-sm transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              <span className="tabular-nums text-ink-low">{fmtDate(r.startsAt, { day: 'numeric', month: 'short' })}</span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-medium text-ink-hi">{r.opponent ? t('tryouts.sessions.vs', { name: r.opponent }) : r.title}</span>
                <span className="block truncate text-xs text-ink-low">{t(`teamSessions.type.${r.kind}`, { defaultValue: r.kind })} · {t('tryouts.sessions.games', { count: r.games })}</span>
              </span>
              <span className="flex items-center gap-1" aria-label={r.champions.join(', ')}>
                {r.champions.slice(0, 4).map((c) => <ChampName key={c} id={c} size={22} className="rounded" />)}
              </span>
              <span className="w-14 text-right font-semibold tabular-nums">
                <span className="text-win">{r.wins}{t('teamSessions.winShort')}</span>
                <span className="text-ink-low"> – </span>
                <span className={cn(r.losses > 0 ? 'text-fatale' : 'text-ink-low')}>{r.losses}{t('teamSessions.lossShort')}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-ink-low" aria-hidden />
            </Link>
            {played.length > 1 && (
              <span className="flex gap-1" aria-label={t('tryouts.sessions.perGame')}>
                {played.map((g) => (
                  <Link key={g.gameId} to={sessionSheetPath(r, g.index)} title={t('tryouts.sessions.gameSheet', { n: g.index })}
                    className={cn('rounded border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                      g.win === true ? 'border-win/50 text-win' : g.win === false ? 'border-fatale/50 text-fatale' : 'border-rule text-ink-low')}>
                    G{g.index}
                  </Link>
                ))}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The trial file's tab: the way to the general sheet, then the sessions. */
export function TrialSessionsTab({ groupId, candidate }: { groupId: string; candidate: TrialCandidate }) {
  const { t } = useTranslation()
  const { details, rows, period, loading } = useTrialSessions(groupId, candidate)
  if (loading) return <p className="flex items-center gap-2 py-4 text-sm text-ink-low" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('tryouts.sessions.loading')}</p>
  const games = rows.reduce((n, r) => n + r.games, 0)
  return (
    <div className="space-y-2">
      {rows.length > 0 && (
        <Link to={`/trial/${encodeURIComponent(groupId)}/${encodeURIComponent(candidate.id)}`}
          className="flex items-center gap-3 rounded-lg border border-brand/50 bg-[color-mix(in_srgb,var(--series-gold)_8%,transparent)] px-3 py-2 text-sm hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          <LayoutDashboard className="h-4 w-4 text-brand" aria-hidden />
          <span className="font-semibold text-ink-hi">{t('tryouts.sheet.open')}</span>
          <span className="text-xs text-ink-low">{t('tryouts.sheet.summary', { sessions: rows.length, games })}</span>
          <ChevronRight className="ml-auto h-4 w-4 text-ink-low" aria-hidden />
        </Link>
      )}
      <TrialSessionList rows={rows} details={details} period={period} />
    </div>
  )
}
