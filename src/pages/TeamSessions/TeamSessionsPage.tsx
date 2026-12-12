import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildTeamSessionsSource } from '@/lib/statsExport/sources/screens'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronRight, Hourglass, Loader2, Radio, RefreshCw, X } from 'lucide-react'
import type { TeamSession } from '@/lib/teamSessions'
import type { GroupFundamental } from '@/lib/teamSessions'
import { NoGroupNotice, TeamSectionHeader, useTeamSection } from '@/components/team/TeamSection'
import { Segmented } from '@/components/analyst/shared'
import { EmptyState, ErrorState } from '@/components/ui/data-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { isServerNotReadyError } from '@/lib/matchEventView'
import { effectiveRoles, isLegacyStaff } from '@/lib/permissions'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { getAllFundamentalsForGroup } from '@/lib/fundamentals'
import { useRecordings } from '@/components/TeamSession/PlayerTimelineBlocks'
import { historyApi, type TeamSessionHistoryPage } from './historyContract'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupSessions } from '@/lib/groupQueries'
import { useSessionsReview } from './SessionsReviewPage'
import type { ReviewSource } from '@/lib/sessionsReviewCore'
import { individualHref, statsHref, teamSessionPageHref } from './sessionLinks'
import { HistoryTab } from './sessions/HistoryTab'
import { MomentsBarFilters, MomentsTab } from './sessions/MomentsTab'
import { ReviewsNotesTab } from './sessions/ReviewsNotesTab'
import type { SessionsCtx, SessionsTab } from './sessions/sessionsCtx'
import { forgetDetails } from './sessions/useSessionsData'
import { canDismissMoment, hideDismissed, playedGamesOf, removedMoments, useDismissals } from './sessions/dismissals'
import {
  SESSIONS_PERIODS, inPeriod, listPeriodOf, matchIdsOf, momentsOf, reviewPeriodOf, type MomentKind, type SessionsPeriod,
} from './sessions/sessionsView'

export { sessionHref } from './sessionLinks'

export const SESSION_TYPES = ['all', 'flex', 'scrim', 'tournament', 'meeting'] as const
export type SessionTypeFilter = (typeof SESSION_TYPES)[number]
const PAGE_TABS = ['history', 'moments', 'reviews'] as const

/** The review's source for the type filter (meetings have no game figures). */
const reviewSourceOf = (type: SessionTypeFilter): ReviewSource => (type === 'scrim' || type === 'tournament' || type === 'flex' ? type : 'all')

/** The page's filters, kept in the URL (`?tab=moments&type=scrim&period=30d&s=<session>`). */
function usePageParams() {
  const [params, setParams] = useSearchParams()
  const rawType = params.get('type') as SessionTypeFilter | null
  const rawPeriod = params.get('period') as SessionsPeriod | null
  const rawTab = params.get('tab')
  const type: SessionTypeFilter = rawType && SESSION_TYPES.includes(rawType) ? rawType : 'all'
  const period: SessionsPeriod = rawPeriod && (SESSIONS_PERIODS as readonly string[]).includes(rawPeriod) ? rawPeriod : 'split'
  const tab = (PAGE_TABS as readonly string[]).includes(rawTab ?? '') ? (rawTab as (typeof PAGE_TABS)[number]) : 'history'
  const set = useCallback((patch: Record<string, string | null>) => setParams((cur) => {
    const n = new URLSearchParams(cur)
    for (const [k, v] of Object.entries(patch)) {
      const def = k === 'type' ? 'all' : k === 'period' ? 'split' : k === 'tab' ? 'history' : null
      if (v == null || v === '' || v === def) n.delete(k); else n.set(k, v)
    }
    return n
  }, { replace: true }), [setParams])
  return { type, period, tab, selected: params.get('s'), set, search: params }
}

/** The player sheet's old address (Sessions d'équipe › Fiche individuelle): Stats collectives › Fiche joueur since 03/12. */
export function IndividualRedirect() {
  const { memberId } = useParams<{ memberId?: string }>()
  return <Navigate to={individualHref(memberId ?? null)} replace />
}

/**
 * « Sessions d'équipe » (Lot 20, 03/12, maquettes v2/46-sessions-*): « ce qui s'est passé, session par session ».
 * Tabs Historique · À revoir · Reviews et notes. The player sheet (Fiche individuelle) moved to Stats collectives ›
 * Fiche joueur on 03/12; its old address redirects there (IndividualRedirect). One filter bar: type (with Réunion) and
 * the period list of Stats collectives.
 * An average lives in Stats collectives, an event here: no win rate in %, no curve. A session's own page is unchanged.
 * Data: teamSessionHistoryList (the list), computeSessionsReview (Engine's events behind the moments, the Fiche
 * individuelle), teamSessionHistoryDetail (preview, notes, meetings), followup* (agendas).
 */
export function TeamSessionsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const section = useTeamSection()
  const { available, loading, group, myUserId, nameOf } = section
  const f = usePageParams()
  const tab: SessionsTab = f.tab
  const groupId = group?.id ?? null
  const isStaff = !!group && isLegacyStaff(group.myRole, group.myStaffRoles)
  const isCoach = !!group && effectiveRoles(group.myRole, group.myStaffRoles ?? []).some((r) => r === 'coach' || r === 'owner')
  const meetings = f.type === 'meeting'

  // The list, cached per group, type and API period (7 days reads 30 days and is cut here).
  const listPeriod = listPeriodOf(f.period)
  const hasList = !!historyApi().teamSessionHistoryList
  const pageQ = useCachedResource<TeamSessionHistoryPage>(
    groupId && hasList ? groupKey(groupId, `sessions:${f.type}:${listPeriod}`) : null,
    () => historyApi().teamSessionHistoryList!(groupId!, { kind: f.type, period: listPeriod }))
  const page = pageQ.data ?? null
  const [more, setMore] = useState(false)
  const [moreFailed, setMoreFailed] = useState(false)
  const listState: SessionsCtx['listState'] = !hasList ? 'unavailable'
    : moreFailed ? 'error'
    : page ? 'ready'
    : pageQ.failed ? (isServerNotReadyError(pageQ.error) ? 'unavailable' : 'error')
    : 'loading'
  const loadMore = async () => {
    const list = historyApi().teamSessionHistoryList
    if (!groupId || !page || !list) return
    setMore(true)
    try {
      const last = page.sessions[page.sessions.length - 1]
      const next = await list(groupId, { kind: f.type, period: listPeriod, before: last?.startsAt ?? null })
      pageQ.set({ ...page, sessions: [...page.sessions, ...next.sessions], hasMore: next.hasMore })
    } catch {
      setMoreFailed(true)
    } finally {
      setMore(false)
    }
  }
  const now = useMemo(() => Date.now(), [page]) // eslint-disable-line react-hooks/exhaustive-deps -- one clock per list read
  const rows = useMemo(() => (page?.sessions ?? []).filter((r) => inPeriod(r.startsAt, f.period, now)), [page, f.period, now])

  const exportSource = useMemo(() => (group && rows.length ? buildTeamSessionsSource(rows.map((r) => ({ title: r.title, kind: t(`teamSessions.type.${r.kind}`), opponent: r.opponent, startsAt: r.startsAt, games: r.games.length, wins: r.wins, losses: r.losses, playedSec: r.playedSec, objectivesHeld: r.objectives.held, objectivesTotal: r.objectives.total, review: t(`statsExport.review.${r.review}`) })), page?.summary ?? null, group.name, [{ label: t('statsExport.filter.type'), value: t(`teamSessions.type.${f.type}`) }, { label: t('statsExport.filter.period'), value: t(`sessionsPage.period.${f.period}`) }], t(`sessionsPage.period.${f.period}`), t, exportLang(i18n.language)) : null), [group, rows, page, f.type, f.period, t, i18n.language])

  const review = useSessionsReview(meetings ? null : groupId, reviewSourceOf(f.type), reviewPeriodOf(f.period))
  // 05/12: the moments a member removed (« Ce n'est pas un moment à revoir ») are gone for the whole group.
  const dismissals = useDismissals(meetings ? null : groupId)
  const periodMoments = useMemo(() => momentsOf(review.data).filter((m) => inPeriod(m.playedAt, f.period, now)), [review.data, f.period, now])
  const moments = useMemo(() => hideDismissed(periodMoments, dismissals.removed), [periodMoments, dismissals.removed])
  const removedList = useMemo(() => (isStaff ? removedMoments(periodMoments, dismissals.keys) : []), [isStaff, periodMoments, dismissals.keys])
  const played = useMemo(() => playedGamesOf(review.data, myUserId ?? null), [review.data, myUserId])
  const matchIds = useMemo(() => matchIdsOf(review.data), [review.data])
  const recordings = useRecordings(useMemo(() => [...new Set(moments.map((m) => m.gameId))], [moments]), matchIds)

  // The fundamentals, to name a session's objectives in the preview (as the session's page does).
  const [fundamentals, setFundamentals] = useState<GroupFundamental[]>([])
  const baseCategories = useLocalizedFundamentals()
  const allFundamentals = useMemo(() => getAllFundamentalsForGroup(fundamentals, baseCategories), [fundamentals, baseCategories])
  useEffect(() => {
    if (!groupId) return
    window.api.groupFundamentalsList?.(groupId).then(setFundamentals).catch(() => setFundamentals([]))
  }, [groupId])

  // A live session of this group: « Session en cours › » to its host page.
  const [live, setLive] = useState<TeamSession[]>([])
  useEffect(() => {
    if (!available) { setLive([]); return undefined }
    let alive = true
    window.api.teamSessionLiveCached?.().then((x) => { if (alive) setLive(x ?? []) }).catch(() => {})
    const off = window.api.onTeamSessionLive?.((x) => setLive(x ?? []))
    return () => { alive = false; off?.() }
  }, [available])
  const liveHere = live.filter((x) => x.groupId === groupId)

  const refreshing = review.status === 'loading' || pageQ.loading
  const refresh = () => { setMoreFailed(false); forgetDetails(); void pageQ.load(); if (!meetings) void review.reload(true) }
  const afterChange = () => { if (groupId) invalidateGroupSessions(groupId); refresh() }

  const ctx = useMemo<SessionsCtx | null>(() => {
    if (!group) return null
    const short = (iso: string | number) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
    const rowOf = (id: string) => (page?.sessions ?? []).find((r) => r.sessionId === id) ?? null
    const reviewPlayers = review.data?.players ?? []
    return {
      groupId: group.id, me: myUserId ?? null, isStaff, isCoach, canDelete: !!page?.canDelete, nameOf,
      roleOf: (id) => {
        const m = group.members.find((x) => x.userId === id)
        const staff = m ? effectiveRoles(m.role, m.staffRoles ?? []).find((r) => r !== 'player') : undefined
        if (staff) return t(`coaching.roles.${staff}`)
        const lane = reviewPlayers.find((p) => p.memberId === id)?.role
        return lane ? t(`team.pool.board.role.${lane.toUpperCase()}`, { defaultValue: lane }) : m ? t('coaching.roles.player') : null
      },
      objectiveLabel: (id) => allFundamentals.find((x) => x.id === id)?.label ?? t('teamSessions.objectiveUnknown'),
      period: f.period, rows, page, listState, review: review.data, reviewLoading: review.status === 'loading' || (review.status === 'idle' && !meetings),
      moments, recordings,
      dismissals: dismissals.available ? {
        can: (m) => canDismissMoment(m, { me: myUserId ?? null, isStaff, played }),
        dismiss: dismissals.dismiss, undo: dismissals.undo,
        removed: removedList, restore: isStaff ? dismissals.restore : null,
      } : undefined,
      sessionShort: (id) => {
        const r = rowOf(id)
        if (r) return `${t(`teamSessions.type.${r.kind}`)} ${short(r.startsAt)}`
        const s = review.data?.sessions.find((x) => x.id === id)
        return s ? `${s.eventKind ? t(`teamSessions.type.${s.eventKind}`, { defaultValue: s.title ?? '' }) : s.title ?? ''} ${s.startsAt ? short(s.startsAt) : ''}`.trim() : ''
      },
      rowOf,
      openMoments: (patch: { session?: string | null; game?: number | null; player?: string | null; kinds?: MomentKind[] }) => f.set({
        tab: 'moments', ms: patch.session ?? null, g: patch.game != null ? String(patch.game) : null, p: patch.player ?? null, k: patch.kinds ? patch.kinds.join(',') : null, m: null,
      }),
      setPeriod: (p: SessionsPeriod) => f.set({ period: p }),
      loadMore: () => { void loadMore() }, loadingMore: more, refresh,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMore / refresh read the latest state when called
  }, [group, myUserId, isStaff, isCoach, page, nameOf, t, i18n.language, allFundamentals, f.period, rows, listState, review.data, review.status, meetings, moments, recordings, more, dismissals.available, dismissals.dismiss, dismissals.undo, dismissals.restore, removedList, played])

  const tabs: Array<{ id: SessionsTab; label: string }> = [
    { id: 'history', label: t('sessionsPage.tabs.history') },
    { id: 'moments', label: t('sessionsPage.tabs.moments') },
    { id: 'reviews', label: t('sessionsPage.tabs.reviews') },
  ]
  const goTab = (id: SessionsTab) => {
    const keep = new URLSearchParams()
    for (const k of ['type', 'period']) { const v = f.search.get(k); if (v) keep.set(k, v) }
    if (id !== 'history') keep.set('tab', id)
    navigate(`/team-sessions${keep.size ? `?${keep}` : ''}`)
  }

  return (
    <div className="flex w-full flex-col gap-3 py-3 lg:h-full" data-testid="team-sessions-page">
      <TeamSectionHeader title={t('teamSessions.title')} subtitle={t('sessionsPage.subtitle')} section={section} />

      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
      ) : !available || !group || !ctx ? (
        <NoGroupNotice />
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-rule">
            <div role="tablist" aria-label={t('teamSessions.title')} className="-mx-1 flex max-w-full items-end gap-1 overflow-x-auto px-1">
              {tabs.map((x) => (
                <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => goTab(x.id)}
                  className={cn('-mb-px h-10 shrink-0 whitespace-nowrap border-b-2 px-3 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                    tab === x.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink hover:text-ink-hi')}>
                  {x.label}
                </button>
              ))}
            </div>
            <span className="mb-2 flex items-center gap-3">
              <Link to={statsHref()} className="text-[13px] font-semibold text-brand hover:underline">{t('sessionsPage.toStats')}</Link>
              {/* Export des stats (12/12): the sessions of the period as listed (same rights), the last button of the row. */}
              <ExportMenu source={exportSource} />
            </span>
          </div>

          {liveHere.map((x) => (
            <Link key={x.id} to={teamSessionPageHref(x)} data-live-session
              className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-fatale/40 bg-fatale/10 px-3.5 text-sm font-semibold text-ink-hi hover:bg-fatale/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              <Radio className="h-4 w-4 text-fatale" aria-hidden />{t('teamSessions.liveBanner')}<ChevronRight className="h-4 w-4 text-ink-low" aria-hidden />
            </Link>
          ))}

          <div className="flex shrink-0 flex-wrap items-center gap-2" data-review-filters>
            <Segmented label={t('teamSessions.filters.type')} value={f.type} onChange={(type) => f.set({ type, ms: null, g: null, m: null })}
              options={SESSION_TYPES.map((id) => ({ id, label: t(`teamSessions.type.${id}`) }))} />
            <Segmented label={t('teamSessions.filters.period')} value={f.period} onChange={(period) => f.set({ period, ms: null, g: null, m: null })}
              options={SESSIONS_PERIODS.map((id) => ({ id, label: t(`sessionsPage.period.${id}`) }))} />
            {tab === 'moments' && <MomentsBarFilters ctx={ctx} />}
            <Button size="sm" variant="outline" className="ml-auto" onClick={refresh} disabled={refreshing}>
              {refreshing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
              {review.status === 'loading' && review.progress ? t('sessionsReview.progress', { done: review.progress.done, total: review.progress.total }) : t('sessionsReview.refresh')}
            </Button>
            {/* 10/12 « chargement infini »: the review's load can be stopped (src/lib/cancellable.ts). */}
            {review.status === 'loading' && (
              <Button size="sm" variant="ghost" onClick={review.cancel} title={t('sessionsReview.cancelHint')} data-testid="review-cancel">
                <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />{t('sessionsReview.cancel')}
              </Button>
            )}
          </div>

          {listState === 'unavailable' ? (
            <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('teamSessions.notDeployed')} />
          ) : listState === 'error' ? (
            <ErrorState title={t('teamSessions.loadFailed')} cause={t('teamSessions.loadFailedCause')} onRetry={refresh} />
          ) : tab === 'history' ? (
            <HistoryTab ctx={ctx} selectedId={f.selected} onSelect={(id) => f.set({ s: id })} afterChange={afterChange} />
          ) : tab === 'moments' ? (
            <MomentsTab ctx={ctx} />
          ) : (
            <ReviewsNotesTab ctx={ctx} />
          )}
        </>
      )}
    </div>
  )
}
