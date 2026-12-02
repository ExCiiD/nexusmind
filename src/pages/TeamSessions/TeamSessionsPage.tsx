import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, Check, ChevronRight, Filter, Hourglass, Loader2, Radio, RefreshCw, Trash2, X } from 'lucide-react'
import type { TeamSession } from '@/lib/teamSessions'
import { NoGroupNotice, TeamSectionHeader, useTeamSection } from '@/components/team/TeamSection'
import { Segmented } from '@/components/analyst/shared'
import { EmptyState, ErrorState } from '@/components/ui/data-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { wrText } from '@/lib/winrate'
import { isServerNotReadyError } from '@/lib/matchEventView'
import { formatPlayed, groupByWeek, type WeekGroup } from '@/lib/teamSessionHistoryView'
import { initialsOf } from '@/lib/playerCard'
import { historyApi, type HistoryPeriod, type TeamSessionHistoryPage, type TeamSessionHistoryRow } from './historyContract'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupSessions } from '@/lib/groupQueries'
import { DeleteSessionsDialog, deleteInChunks, type DeleteTarget } from '@/components/TeamSession/DeleteSessionsDialog'
import { MIN_GAMES, ReviewCentre, useSessionsReview, type ReviewTab } from './SessionsReviewPage'
import { numberReview, sessionsNewestFirst } from '@/lib/sessionsReviewView'
import type { ReviewPeriod, ReviewSource } from '@/lib/sessionsReviewCore'

export const SESSION_TYPES = ['all', 'flex', 'scrim', 'tournament', 'meeting'] as const
export type SessionTypeFilter = (typeof SESSION_TYPES)[number]
export const SESSION_PERIODS = ['30d', 'season', 'all'] as const satisfies readonly HistoryPeriod[]

interface PageFilters { type: SessionTypeFilter; period: HistoryPeriod; tab: ReviewTab; player: string | null; min: number }
type FilterPatch = Partial<{ type: SessionTypeFilter; period: HistoryPeriod; tab: ReviewTab; player: string | null; min: number }>
const DEFAULTS: Record<string, string> = { type: 'all', period: '30d', tab: 'team', min: '1' }

/** The page's filters, kept in the URL (`?type=scrim&period=season&tab=player&player=…&min=3`). */
function useHistoryFilters(): [PageFilters, (patch: FilterPatch) => void] {
  const [params, setParams] = useSearchParams()
  const rawType = params.get('type') as SessionTypeFilter | null
  const rawPeriod = params.get('period') as HistoryPeriod | null
  const type = rawType && SESSION_TYPES.includes(rawType) ? rawType : 'all'
  const period = rawPeriod && (SESSION_PERIODS as readonly string[]).includes(rawPeriod) ? rawPeriod : '30d'
  const tab: ReviewTab = params.get('tab') === 'player' ? 'player' : 'team'
  const minRaw = Number(params.get('min'))
  const min = (MIN_GAMES as readonly number[]).includes(minRaw) ? minRaw : 1
  const set = useCallback((patch: FilterPatch) => {
    setParams((p) => {
      const n = new URLSearchParams(p)
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === '' || String(v) === DEFAULTS[k]) n.delete(k)
        else n.set(k, String(v))
      }
      return n
    }, { replace: true })
  }, [setParams])
  return [{ type, period, tab, player: params.get('player'), min }, set]
}

/** The list's filters in the review's words (« Saison » is the split there; meetings have no game figures). */
const reviewSourceOf = (type: SessionTypeFilter): ReviewSource => (type === 'scrim' || type === 'tournament' || type === 'flex' ? type : 'all')
const reviewPeriodOf = (period: HistoryPeriod): ReviewPeriod => (period === 'season' ? 'split' : period === '30d' ? '30d' : 'all')

/** A row's page: by its slot, or by its id when the slot was deleted after the session started. */
export const sessionHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>): string =>
  row.eventDeleted || !row.calendarEventId ? `/team-sessions/${encodeURIComponent(row.sessionId)}` : `/team-session/${encodeURIComponent(row.calendarEventId)}`

/** Square checkbox of the list's selection (same look as the solo history's). */
function RowCheckbox({ checked, indeterminate, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={indeterminate && !checked ? 'mixed' : checked} aria-label={label} onClick={onChange}
      className={cn('flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
        checked || indeterminate ? 'border-hextech-gold bg-hextech-gold' : 'border-white/30 bg-black/40 hover:border-hextech-gold/60')}>
      {indeterminate && !checked && <span aria-hidden className="h-0.5 w-2.5 rounded bg-black" />}
      {checked && <Check className="h-3 w-3 text-black" aria-hidden />}
    </button>
  )
}

interface Selection { checked: boolean; onToggle: () => void }


/**
 * « Sessions d'équipe » (02/12, user decision: one page with « Bilan des sessions »). Header and the shared filters (type,
 * period, min games, refresh), the 64 px summary band, the review's tabs Collectif / Individuel in the centre (scrolling
 * inside) and the sessions list in a sticky right column: grouped by week, each row with its games, score, win rate and
 * review, a checkbox for the staff's bulk deletion; a row opens the session's page as before (/team-session/:eventId).
 * Data: teamSessionHistoryList (docs/contracts/team-session-history.md) and computeSessionsReview (bilan-sessions.md).
 */
export function TeamSessionsPage() {
  const { t, i18n } = useTranslation()
  const section = useTeamSection()
  const { available, loading, group } = section
  const [filters, setFilters] = useHistoryFilters()
  const groupId = group?.id ?? null

  const [more, setMore] = useState(false)
  const [moreFailed, setMoreFailed] = useState(false)

  // Perf gain 3: cached per group and filter; coming back shows the list at once and refreshes behind.
  // The method is read inside the fetcher, not held: window.api may hand out a new function on each read.
  const hasList = !!historyApi().teamSessionHistoryList
  const pageQ = useCachedResource<TeamSessionHistoryPage>(
    groupId && hasList ? groupKey(groupId, `sessions:${filters.type}:${filters.period}`) : null,
    () => historyApi().teamSessionHistoryList!(groupId!, { kind: filters.type, period: filters.period }))
  const page = pageQ.data ?? null
  const state: 'loading' | 'ready' | 'error' | 'unavailable' = !hasList ? 'unavailable'
    : moreFailed ? 'error'
    : page ? 'ready'
    : pageQ.failed ? (isServerNotReadyError(pageQ.error) ? 'unavailable' : 'error')
    : 'loading'
  const retry = () => { setMoreFailed(false); void pageQ.load() }
  const meetings = filters.type === 'meeting'
  const review = useSessionsReview(meetings ? null : groupId, reviewSourceOf(filters.type), reviewPeriodOf(filters.period))
  // « S3 » of the review's game labels (« S3·G2 ») on the list's rows.
  const reviewNo = useMemo(() => {
    if (!review.data) return new Map<string, number>()
    return new Map(sessionsNewestFirst(review.data, numberReview(review.data)).map((x) => [x.id, x.no]))
  }, [review.data])
  const refreshing = review.status === 'loading' || pageQ.loading
  const refresh = () => { setMoreFailed(false); void pageQ.load(); if (!meetings) void review.reload(true) }

  const loadMore = async () => {
    const list = historyApi().teamSessionHistoryList
    if (!groupId || !page || !list) return
    setMore(true)
    try {
      const last = page.sessions[page.sessions.length - 1]
      const next = await list(groupId, { kind: filters.type, period: filters.period, before: last?.startsAt ?? null })
      pageQ.set({ ...page, sessions: [...page.sessions, ...next.sessions], hasMore: next.hasMore })
    } catch {
      setMoreFailed(true)
    } finally {
      setMore(false)
    }
  }

  // Staff only (page.canDelete): the server checks again. Ids that left the list (filter change) drop out of the selection.
  const canDelete = !!page?.canDelete
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<DeleteTarget[] | null>(null)
  const rows = useMemo(() => page?.sessions ?? [], [page])
  const picked = useMemo(() => rows.filter((r) => selected.has(r.sessionId)), [rows, selected])
  const toggle = (id: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allPicked = rows.length > 0 && picked.length === rows.length
  const toggleAll = () => setSelected(allPicked ? new Set() : new Set(rows.map((r) => r.sessionId)))
  const selectionOf = (id: string): Selection | undefined => (canDelete ? { checked: selected.has(id), onToggle: () => toggle(id) } : undefined)
  const openDelete = () => {
    const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
    setDialog(picked.map((r) => ({ sessionId: r.sessionId, title: r.title, when: day(r.startsAt) })))
  }
  const runDelete = (ids: string[]) => deleteInChunks(ids, (chunk) => historyApi().teamSessionHistoryDelete!(chunk))
  const afterDelete = (deleted: string[]) => {
    setDialog(null)
    if (deleted.length === 0) return
    const gone = new Set(deleted)
    setSelected((cur) => new Set([...cur].filter((id) => !gone.has(id))))
    if (groupId) invalidateGroupSessions(groupId)
    void pageQ.load()
    if (!meetings) void review.reload(true)
  }

  const weeks = useMemo(() => (page ? groupByWeek(page.sessions, new Date()) : []), [page])
  // A live session of this group: a « Session en cours › » banner to its host page (/team-session/:calendarEventId).
  const [live, setLive] = useState<TeamSession[]>([])
  useEffect(() => {
    if (!available) { setLive([]); return undefined }
    let alive = true
    window.api.teamSessionLiveCached?.().then((x) => { if (alive) setLive(x ?? []) }).catch(() => {})
    const off = window.api.onTeamSessionLive?.((x) => setLive(x ?? []))
    return () => { alive = false; off?.() }
  }, [available])
  const liveHere = live.filter((x) => x.groupId === groupId)
  const s = page?.summary
  // The centre and the list take what is left of the page (each scrolls inside, the page does not).
  const fill = useViewportFill([page, filters.tab, state, review.status, liveHere.length])
  const counted = review.data?.team?.n.counted ?? null

  const listColumn = state === 'unavailable' ? (
    <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('teamSessions.notDeployed')} />
  ) : state === 'error' ? (
    <ErrorState title={t('teamSessions.loadFailed')} cause={t('teamSessions.loadFailedCause')} onRetry={retry} />
  ) : state === 'loading' || !page || !s ? (
    <ListSkeleton />
  ) : s.sessions === 0 ? (
    filters.type !== 'all' ? (
      <EmptyState icon={Filter} title={t('teamSessions.emptyType.title')}
        action={{ label: t('teamSessions.emptyType.showAll'), onClick: () => setFilters({ type: 'all' }) }} />
    ) : (
      <div className="p-6 text-center">
        <CalendarDays className="mx-auto mb-2 h-6 w-6 text-hextech-gold" aria-hidden />
        <p className="text-sm text-hextech-text-bright">{t('teamSessions.empty.title')}</p>
        <p className="mt-1 text-xs text-hextech-text-dim">{t('teamSessions.empty.hint')}</p>
        <Link to="/management?tab=planning" className="mt-3 inline-block text-sm font-medium text-hextech-gold hover:text-hextech-gold-bright">
          {t('teamSessions.empty.openPlanning')}
        </Link>
      </div>
    )
  ) : (
    <>
      {weeks.map((w) => <WeekBlock key={w.start.toISOString()} week={w} selectionOf={selectionOf} reviewNo={reviewNo} />)}
      {page.hasMore && (
        <div className="flex justify-center py-2">
          <Button variant="outline" size="sm" disabled={more} onClick={() => { void loadMore() }}>
            {more && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {t('teamSessions.showOlder')}
          </Button>
        </div>
      )}
    </>
  )

  return (
    <div className="w-full max-w-[1600px] space-y-3 py-3">
      <TeamSectionHeader title={t('teamSessions.title')} subtitle={t('teamSessions.subtitle')} section={section} />

      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
      ) : !available || !group ? (
        <NoGroupNotice />
      ) : (
        <>
          {liveHere.map((x) => (
            <Link key={x.id} to={`/team-session/${encodeURIComponent(x.calendarEventId)}`} data-live-session
              className="flex h-10 items-center gap-2 rounded-lg border border-fatale/40 bg-fatale/10 px-3.5 text-sm font-semibold text-ink-hi hover:bg-fatale/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              <Radio className="h-4 w-4 text-fatale" aria-hidden />{t('teamSessions.liveBanner')}<ChevronRight className="h-4 w-4 text-ink-low" aria-hidden />
            </Link>
          ))}
          <div className="flex flex-wrap items-center gap-2" data-review-filters>
            <Segmented label={t('teamSessions.filters.type')} value={filters.type} onChange={(type) => setFilters({ type })}
              options={SESSION_TYPES.map((id) => ({ id, label: t(`teamSessions.type.${id}`) }))} />
            <Segmented label={t('teamSessions.filters.period')} value={filters.period} onChange={(period) => setFilters({ period })}
              options={SESSION_PERIODS.map((id) => ({ id, label: t(`teamSessions.period.${id}`) }))} />
            {!meetings && (
              <label className="flex items-center gap-1.5 rounded-md border border-rule-strong px-2 py-1 text-xs text-ink">
                {t('sessionsReview.minGames')}
                <select value={filters.min} onChange={(e) => setFilters({ min: Number(e.target.value) })} className="bg-transparent text-xs text-ink-hi">
                  {MIN_GAMES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <span className="ml-auto flex items-center gap-3">
              {counted && counted.games > 0 && <span className="text-xs text-ink-low" data-review-coverage>{t('sessionsReview.counted', { what: `${t('sessionsReview.sessionsN', { count: counted.sessions })} · ${t('sessionsReview.gamesN', { count: counted.games })}` })}</span>}
              <Button size="sm" variant="outline" onClick={refresh} disabled={refreshing}>
                {refreshing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                {review.status === 'loading' && review.progress ? t('sessionsReview.progress', { done: review.progress.done, total: review.progress.total }) : t('sessionsReview.refresh')}
              </Button>
            </span>
          </div>

          {state === 'ready' && s && s.sessions > 0 && (meetings ? <MeetingTiles summary={s} /> : <SummaryTiles summary={s} />)}

          <div ref={fill.ref} style={fill.style} className="grid items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] min-[1700px]:grid-cols-[minmax(0,1fr)_26rem]">
            <ReviewCentre groupId={group.id} review={review} tab={filters.tab} playerId={filters.player} min={filters.min}
              onTab={(tab) => setFilters({ tab })} onPlayer={(player) => setFilters({ player })}
              empty={meetings ? <p className="rounded-lg border border-rule bg-surface px-3.5 py-3 text-sm text-ink-low">{t('teamSessions.meetingNoReview')}</p> : undefined} />
            <aside className="flex min-h-0 flex-col rounded-lg border border-rule bg-surface lg:sticky lg:top-0 lg:h-full" aria-label={t('sessionsReview.sessionsTitle')} data-review-sessions>
              <div className="flex h-10 shrink-0 items-center gap-2 border-b border-rule px-3">
                {state === 'ready' && canDelete && rows.length > 0 && (
                  <RowCheckbox checked={allPicked} indeterminate={picked.length > 0} onChange={toggleAll} label={t('teamSessions.delete.selectAll')} />
                )}
                <p className="text-xs font-semibold text-ink-hi">{t('sessionsReview.sessionsTitle')} <span className="font-normal text-ink-low">· {rows.length}{page?.hasMore ? '+' : ''}</span></p>
                {state === 'ready' && canDelete && rows.length > 0 && <span className="ml-auto text-[11px] text-ink-low">{t('teamSessions.delete.selectAll')}</span>}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">{listColumn}</div>
            </aside>
          </div>
        </>
      )}

      {picked.length > 0 && (
        <div role="toolbar" aria-label={t('teamSessions.delete.bar')} className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-hextech-border-dim bg-hextech-dark/95 px-4 py-2.5 shadow-2xl backdrop-blur">
          <span className="text-sm font-medium text-hextech-text-bright">{t('teamSessions.delete.selected', { count: picked.length })}</span>
          <div className="h-4 w-px bg-hextech-border-dim" />
          <button onClick={openDelete}
            className="flex items-center gap-1.5 rounded border border-fatale/40 bg-fatale/10 px-2.5 py-1.5 text-xs font-medium text-fatale transition-colors hover:bg-fatale/20">
            <Trash2 className="h-3.5 w-3.5" aria-hidden />{t('teamSessions.delete.button', { count: picked.length })}
          </button>
          <button onClick={() => setSelected(new Set())} aria-label={t('teamSessions.delete.clear')} className="ml-1 text-hextech-text-dim/60 transition-colors hover:text-hextech-text-dim"><X className="h-4 w-4" /></button>
        </div>
      )}
      <DeleteSessionsDialog targets={dialog} run={runDelete} onClose={afterDelete} />
    </div>
  )
}

/**
 * The element runs from where it starts down to the window's bottom (the page's 12 px and the layout's 16 px of padding), so the page does not scroll:
 * the centre and the list scroll inside. Under 1024 px the page flows (one long column scrolls better).
 */
function useViewportFill(deps: unknown[], min = 360) {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const fit = () => setHeight(window.innerWidth < 1024 ? null : Math.max(min, Math.floor(window.innerHeight - el.getBoundingClientRect().top - 28)))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measured when the content above changes
  }, deps)
  return { ref, style: height ? { height } : undefined }
}

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-busy>
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[68px] animate-pulse rounded-lg bg-hextech-elevated/60" />)}
    </div>
  )
}

/** A cell of the 64 px summary band (layout audit 02/12). */
function Tile({ label, value, foot, valueClass }: { label: string; value: string; foot?: string; valueClass?: string }) {
  return (
    <div className="h-16 min-w-0 border-r border-rule px-3 py-1.5 last:border-r-0">
      <p className="truncate text-xs text-ink-low">{label}</p>
      <p className={cn('font-condensed text-[22px] font-bold leading-6 tabular-nums text-ink-hi', valueClass)}>{value}</p>
      {foot && <p className="truncate text-[11px] text-ink-low">{foot}</p>}
    </div>
  )
}
const band = 'grid overflow-hidden rounded-lg border border-rule bg-surface grid-cols-2 lg:grid-cols-4'

function SummaryTiles({ summary: s }: { summary: TeamSessionHistoryPage['summary'] }) {
  const { t } = useTranslation()
  const kinds = [
    s.byKind.scrim ? t('teamSessions.tiles.scrims', { count: s.byKind.scrim }) : null,
    s.byKind.tournament ? t('teamSessions.tiles.tournaments', { count: s.byKind.tournament }) : null,
  ].filter(Boolean).join(', ')
  return (
    <div className={band} role="group">
      <Tile label={t('teamSessions.tiles.sessions')} value={String(s.sessions)} foot={kinds ? t('teamSessions.tiles.including', { list: kinds }) : undefined} />
      <Tile
        label={t('teamSessions.tiles.winRate')}
        value={s.winRate == null ? '—' : `${Math.round(s.winRate)} %`}
        valueClass={s.winRate == null ? undefined : wrText(s.winRate, s.games)}
        foot={t('teamSessions.tiles.record', { wins: s.wins, losses: s.losses })}
      />
      <Tile
        label={t('teamSessions.tiles.objectives')}
        value={s.objectivesTotal ? t('teamSessions.tiles.objectivesValue', { held: s.objectivesHeld, total: s.objectivesTotal }) : '—'}
        valueClass={s.objectivesTotal ? wrText((s.objectivesHeld / s.objectivesTotal) * 100, s.objectivesTotal) : undefined}
        foot={s.objectivesTotal && s.objectivesHeld === 0 ? t('teamSessions.tiles.noVerdict') : undefined}
      />
      <Tile
        label={t('teamSessions.tiles.reviews')}
        value={`${s.reviewed} / ${s.sessions}`}
        foot={s.withoutReview ? t('teamSessions.tiles.withoutReview', { count: s.withoutReview }) : undefined}
      />
    </div>
  )
}

function WeekBlock({ week, selectionOf, reviewNo }: { week: WeekGroup<TeamSessionHistoryRow>; selectionOf: (id: string) => Selection | undefined; reviewNo: Map<string, number> }) {
  const { t, i18n } = useTranslation()
  // « 17 – 23 nov. » / « Nov 17 – 23 », the month once when both days share it.
  // formatRange is in every Chromium the app runs on, not yet in this TypeScript lib.
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }) as Intl.DateTimeFormat & { formatRange: (a: Date, b: Date) => string }
  const range = fmt.formatRange(week.start, week.end)
  const title = week.weeksAgo === 0 ? t('teamSessions.week.this') : week.weeksAgo === 1 ? t('teamSessions.week.last') : t('teamSessions.week.of')
  return (
    <section aria-label={`${title} · ${range}`}>
      <h2 className="sticky top-0 z-[1] border-b border-rule bg-surface px-3 py-1 text-[11px] font-medium text-ink-low">{title} · {range}</h2>
      <ul className="divide-y divide-rule/70">{week.rows.map((r) => (r.kind === 'meeting' && r.meeting ? <MeetingRow key={r.sessionId} row={r} select={selectionOf(r.sessionId)} /> : <SessionRow key={r.sessionId} row={r} select={selectionOf(r.sessionId)} no={reviewNo.get(r.sessionId) ?? null} />))}</ul>
    </section>
  )
}

const badge = 'rounded px-1.5 py-0.5 text-[10px] font-semibold'

function SessionRow({ row, select, no }: { row: TeamSessionHistoryRow; select?: Selection; no: number | null }) {
  const { t, i18n } = useTranslation()
  const start = new Date(row.startsAt)
  const time = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const day = start.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const played = formatPlayed(row.playedSec)
  const decided = row.wins + row.losses
  const wr = decided > 0 ? (row.wins / decided) * 100 : null
  return (
    <li className="flex items-start gap-2 px-3 py-2 hover:bg-raised/60">
      {select && <span className="pt-0.5"><RowCheckbox checked={select.checked} onChange={select.onToggle} label={t('teamSessions.delete.selectRow', { title: row.title })} /></span>}
      <Link to={sessionHref(row)} className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <p className="flex items-baseline gap-1.5">
          <span className="shrink-0 text-[11px] font-semibold text-ink-low">{t(`teamSessions.type.${row.kind}`)}</span>
          <span className="min-w-0 truncate text-[13px] font-semibold text-ink-hi">{row.title}</span>
          {no != null && <span className="ml-auto shrink-0 font-mono text-[10px] text-brand" title={t('teamSessions.reviewNo')}>S{no}</span>}
        </p>
        <p className="text-[11px] text-ink-low">{day} · {time(start)} – {time(new Date(row.endsAt))}{row.format && ` · ${row.format.toUpperCase()}`}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.games.length > 0 ? (
            <>
              <span className="flex gap-0.5">
                {row.games.map((g, i) => (
                  <span key={g.gameId} title={t('teamSessions.gameN', { n: i + 1 })}
                    className={cn('flex h-[18px] w-[18px] items-center justify-center rounded text-[10px] font-bold',
                      g.win === true ? 'bg-win/20 text-win' : g.win === false ? 'bg-fatale/20 text-fatale' : 'bg-raised text-ink-low')}>
                    {g.win === true ? t('teamSessions.winShort') : g.win === false ? t('teamSessions.lossShort') : '?'}
                  </span>
                ))}
              </span>
              <span className="text-xs tabular-nums text-ink">{row.wins} – {row.losses}</span>
              {wr != null && <span className={cn('text-xs font-semibold tabular-nums', wrText(wr, decided))}>{Math.round(wr)} %</span>}
              {played && <span className="text-[11px] text-ink-low">{t('teamSessions.played', { time: played })}</span>}
            </>
          ) : <span className="text-[11px] text-ink-low">{t('teamSessions.noGames')}</span>}
          <span className="ml-auto flex shrink-0 gap-1">
            {row.hasNotes && <span className={cn(badge, 'border border-rule text-ink-low')}>{t('teamSessions.badge.notes')}</span>}
            {row.review === 'done'
              ? <span className={cn(badge, 'bg-win/15 text-win')}>{t('teamSessions.badge.reviewDone')}</span>
              : <span className={cn(badge, 'bg-brand/15 text-brand')}>{t('teamSessions.badge.reviewPending')}</span>}
          </span>
        </div>
      </Link>
    </li>
  )
}

/* ─── Meetings (§ 15.2 bis) ─── */

function MeetingTiles({ summary }: { summary: TeamSessionHistoryPage['summary'] }) {
  const { t } = useTranslation()
  const m = summary.meetings
  const recorded = m.recordedSec != null ? formatPlayed(m.recordedSec) : null
  return (
    <div className={band} role="group">
      <Tile label={t('teamSessions.meeting.tiles.count')} value={String(m.count)} />
      <Tile label={t('teamSessions.meeting.tiles.attendance')} value={m.averageAttendancePct == null ? '—' : `${Math.round(m.averageAttendancePct)} %`} />
      <Tile label={t('teamSessions.meeting.tiles.summaries')} value={`${m.summariesDone} / ${m.count}`} />
      <Tile label={t('teamSessions.meeting.tiles.recorded')} value={recorded ?? '—'} foot={recorded ? undefined : t('teamSessions.meeting.tiles.recordedSoon')} />
    </div>
  )
}


/** A meeting in the list: the same row, attendance instead of the result, the people concerned instead of the objectives. */
function MeetingRow({ row, select }: { row: TeamSessionHistoryRow; select?: Selection }) {
  const { t, i18n } = useTranslation()
  const m = row.meeting!
  const start = new Date(row.startsAt)
  const time = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const day = start.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const who = m.scope === 'custom' ? t('teamSessions.meeting.people', { count: m.concerned }) : t(`teamSessions.meeting.scope.${m.scope}`)
  return (
    <li className="flex items-start gap-2 px-3 py-2 hover:bg-raised/60">
      {select && <span className="pt-0.5"><RowCheckbox checked={select.checked} onChange={select.onToggle} label={t('teamSessions.delete.selectRow', { title: row.title })} /></span>}
      <Link to={sessionHref(row)} className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <p className="flex items-baseline gap-1.5">
          <span className="shrink-0 text-[11px] font-semibold text-ink-low">{t('teamSessions.type.meeting')}</span>
          <span className="min-w-0 truncate text-[13px] font-semibold text-ink-hi">{row.title}</span>
        </p>
        <p className="text-[11px] text-ink-low">{day} · {time(start)} – {time(new Date(row.endsAt))}{formatPlayed(m.durationSec) && ` · ${formatPlayed(m.durationSec)}`} · {who}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {(m.people ?? []).length > 0 && (
            <span className="flex -space-x-1" aria-hidden>
              {m.people.slice(0, 6).map((p) => (
                <span key={p.userId} title={`${p.name ?? '—'} · ${t(`teamSessions.meeting.status.${p.status}`)}`}
                  className={cn('flex h-[18px] w-[18px] items-center justify-center rounded-full border border-ground text-[8px] font-bold',
                    p.status === 'present' ? 'bg-win/30 text-win' : p.status === 'absent' ? 'bg-fatale/30 text-fatale' : 'bg-raised text-ink-low')}>
                  {initialsOf(p.name ?? '?')}
                </span>
              ))}
            </span>
          )}
          <span className={cn('text-xs', m.concerned && m.present === m.concerned ? 'text-win' : 'text-ink')}>
            {m.concerned ? t('teamSessions.meeting.present', { present: m.present, concerned: m.concerned }) : '—'}
          </span>
          <span className="ml-auto flex shrink-0 gap-1">
            {m.recorded && <span className={cn(badge, 'border border-rule text-ink-low')}>{t('teamSessions.meeting.badge.recorded')}</span>}
            {m.transcript && <span className={cn(badge, 'border border-rule text-ink-low')}>{t('teamSessions.meeting.badge.transcript')}</span>}
            {m.summary === 'done'
              ? <span className={cn(badge, 'bg-win/15 text-win')}>{t('teamSessions.meeting.badge.summaryDone')}</span>
              : <span className={cn(badge, 'bg-brand/15 text-brand')}>{t('teamSessions.meeting.badge.summaryPending')}</span>}
          </span>
        </div>
      </Link>
    </li>
  )
}
