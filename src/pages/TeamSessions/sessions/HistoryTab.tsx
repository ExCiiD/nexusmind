/**
 * Lot 20 « Historique » (46-sessions-coach-1-historique, joueur-1-historique, vide): the band (sessions by kind, V–D
 * record WITHOUT percentage, session objectives held, reviews done), the sessions grouped by week on the left (staff:
 * selection with Review faite, Exporter, Supprimer; player: « Ta fiche › »), the chosen session's preview on the right
 * (score, games, session objectives, notes or « Ta fiche », its moments to rewatch, « Ouvrir la fiche »). A meeting
 * shows its summary in the preview. No average and no curve here: they live in Stats collectives.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, Loader2, Minus, PenLine, Target, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { formatPlayed, groupByWeek, type WeekGroup } from '@/lib/teamSessionHistoryView'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import { invalidateGroupSessions } from '@/lib/groupQueries'
import { DeleteSessionsDialog, deleteInChunks, type DeleteTarget } from '@/components/TeamSession/DeleteSessionsDialog'
import { historyApi } from '../historyContract'
import { mySheetHref, sessionHref } from '../sessionLinks'
import { FitList } from '@/pages/Coaching/followup/followupUi'
import { ExampleTag, MomentLine, Panel, ResultChip, UnplannedBadge, momentTone, useDay, useShortDate, useTime } from './sessionsUi'
import { MeetingView } from './MeetingView'
import { MOMENT_KINDS, bandOf, cutsClientSide, mineFirst, type SessionsBand } from './sessionsView'
import { canMarkReviews, forgetDetails, markReviewsDone, useDetail, useMySessionStats } from './useSessionsData'
import type { SessionsCtx } from './sessionsCtx'
import { nf } from '@/lib/format'

export function HistoryTab({ ctx, selectedId, onSelect, afterChange }: {
  ctx: SessionsCtx
  selectedId: string | null
  onSelect: (id: string) => void
  /** After a deletion or « Review faite »: the page reloads the list and the review. */
  afterChange: () => void
}) {
  const rows = ctx.rows
  // The server's summary covers the whole period; 7 days is cut here, so the band is counted on the rows.
  const band = useMemo<SessionsBand | null>(() => {
    if (ctx.listState !== 'ready') return null
    const s = ctx.page?.summary
    if (s && !cutsClientSide(ctx.period)) {
      return { sessions: s.sessions, byKind: { ...s.byKind, meeting: s.meetings.count }, wins: s.wins, losses: s.losses, objectivesHeld: s.objectivesHeld,
        objectivesTotal: s.objectivesTotal, reviewable: s.reviewed + s.withoutReview, reviewed: s.reviewed }
    }
    return bandOf(rows)
  }, [ctx.listState, ctx.page, ctx.period, rows])
  const selected = rows.find((r) => r.sessionId === selectedId) ?? rows[0] ?? null
  const empty = ctx.listState === 'ready' && rows.length === 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="sessions-history">
      <Band band={band} empty={empty} />
      {empty && <EmptyBanner ctx={ctx} />}
      {/* Audit v2 (07/12): two equal columns under 1200 px (the preview was ~300 px, everything cut). From 1200 px the list
          takes the height its sessions need and the period's moments fill the rest of the column (the card was empty). */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2 min-[1200px]:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)]">
        {empty ? <GhostList /> : (
          <div className="flex min-h-0 min-w-0 flex-col gap-3">
            <SessionsList ctx={ctx} selectedId={selected?.sessionId ?? null} onSelect={onSelect} afterChange={afterChange} capped={ctx.moments.length > 0} />
            {ctx.moments.length > 0 && <PeriodMoments ctx={ctx} />}
          </div>
        )}
        {empty ? <GhostPreview /> : selected ? <SessionPreview ctx={ctx} row={selected} /> : <Panel title=" "><Loader2 className="h-4 w-4 animate-spin text-brand" /></Panel>}
      </div>
    </div>
  )
}

/* ── The band ── */

function Tile({ label, value, foot, footTone }: { label: string; value: string; foot?: string; footTone?: string }) {
  return (
    <div className="min-w-0 border-b border-r border-rule px-3.5 py-2 lg:border-b-0 [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0">
      <p className="truncate text-[12px] text-ink-low">{label}</p>
      <p className="font-condensed text-[24px] font-bold leading-7 tabular-nums text-ink-hi">{value}</p>
      <p className={cn('truncate text-[12px]', footTone ?? 'text-ink-low')} title={foot}>{foot ?? ' '}</p>
    </div>
  )
}

function Band({ band, empty }: { band: SessionsBand | null; empty: boolean }) {
  const { t } = useTranslation()
  const b = band
  const kinds = b ? (['scrim', 'tournament', 'flex', 'meeting'] as const).filter((k) => b.byKind[k] > 0).map((k) => t(`sessionsPage.band.kind.${k}`, { count: b.byKind[k] })).join(' · ') : ''
  const none = empty || !b
  return (
    <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded-lg border border-rule bg-surface lg:grid-cols-4" role="group" aria-label={t('sessionsPage.band.label')} data-testid="sessions-band">
      <Tile label={t('sessionsPage.band.sessions')} value={b ? String(b.sessions) : '—'} foot={kinds || undefined} />
      <Tile label={t('sessionsPage.band.record')} value={none || !b || b.wins + b.losses === 0 ? '—' : t('sessionsPage.band.recordValue', { wins: b.wins, losses: b.losses })} foot={none || !b || b.wins + b.losses === 0 ? undefined : t('sessionsPage.band.recordFoot', { pct: Math.round((b.wins / (b.wins + b.losses)) * 100) })} />
      <Tile label={t('sessionsPage.band.objectives')} value={none || !b || !b.objectivesTotal ? '—' : t('sessionsPage.band.objectivesValue', { held: b.objectivesHeld, total: b.objectivesTotal })} />
      <Tile label={t('sessionsPage.band.reviews')} value={none || !b ? '—' : `${b.reviewed} / ${b.reviewable}`}
        foot={b && b.reviewable > b.reviewed ? t('sessionsPage.band.withoutReview', { count: b.reviewable - b.reviewed }) : undefined} footTone="text-brand" />
    </div>
  )
}

function EmptyBanner({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 flex-col gap-3 rounded-lg border border-dashed border-brand/60 bg-brand/5 px-3.5 py-3 lg:flex-row lg:items-center" data-testid="sessions-empty">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink-hi">{t('sessionsPage.empty.title', { period: t(`sessionsPage.periodIn.${ctx.period}`) })}</p>
        <p className="mt-0.5 text-[12px] leading-5 text-ink">{t('sessionsPage.empty.body')}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        {ctx.period !== 'season' && <button type="button" onClick={() => ctx.setPeriod('season')} className="h-8 rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('sessionsPage.empty.season')}</button>}
        <Link to="/planning" className="inline-flex h-8 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on">{t('sessionsPage.empty.planning')}</Link>
      </div>
    </div>
  )
}

/* ── The list ── */

function RowCheckbox({ checked, indeterminate, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={indeterminate && !checked ? 'mixed' : checked} aria-label={label} onClick={onChange}
      className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
        checked || indeterminate ? 'border-brand bg-brand' : 'border-ink-low hover:border-brand/70')}>
      {indeterminate && !checked && <span aria-hidden className="h-0.5 w-2 rounded bg-brand-on" />}
      {checked && <Check className="h-3 w-3 text-brand-on" aria-hidden />}
    </button>
  )
}

function SessionsList({ ctx, selectedId, onSelect, afterChange, capped }: { ctx: SessionsCtx; selectedId: string | null; onSelect: (id: string) => void; afterChange: () => void; capped?: boolean }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const rows = ctx.rows
  const weeks = useMemo(() => groupByWeek(rows, new Date()), [rows])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<DeleteTarget[] | null>(null)
  const [marking, setMarking] = useState(false)
  const pickedRows = rows.filter((r) => picked.has(r.sessionId))
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const all = rows.length > 0 && pickedRows.length === rows.length
  const select = ctx.canDelete

  const exportPicked = async () => {
    const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
    const text = pickedRows.map((r) => [day(r.startsAt), t(`teamSessions.type.${r.kind}`), r.title, r.kind === 'meeting' ? null : `${r.wins}–${r.losses}`,
      r.objectives.total ? t('sessionsPage.list.objectivesText', { held: r.objectives.held, total: r.objectives.total }) : null].filter(Boolean).join(' · ')).join('\n')
    try { await navigator.clipboard.writeText(text); toast({ title: t('sessionsPage.list.exported', { count: pickedRows.length }) }) } catch { toast({ title: t('teamSessions.detail.exportFailed'), variant: 'destructive' }) }
  }
  const reviewPicked = async () => {
    const ids = pickedRows.filter((r) => r.kind !== 'meeting' && r.review !== 'done').map((r) => r.sessionId)
    if (ids.length === 0) return
    setMarking(true)
    const n = await markReviewsDone(ids)
    setMarking(false)
    toast({ title: t('sessionsPage.list.reviewsMarked', { count: n }), variant: n < ids.length ? 'destructive' : undefined })
    afterChange()
  }
  const afterDelete = (deleted: string[]) => {
    setDialog(null)
    if (deleted.length === 0) return
    const gone = new Set(deleted)
    setPicked((cur) => new Set([...cur].filter((id) => !gone.has(id))))
    forgetDetails(deleted)
    invalidateGroupSessions(ctx.groupId)
    afterChange()
  }

  return (
    <Panel title={t('sessionsPage.list.title')} meta={`${rows.length}${ctx.page?.hasMore ? '+' : ''} · ${t(`sessionsPage.period.${ctx.period}`)} · ${t('sessionsPage.list.newestFirst')}`} testId="sessions-list" className={cn('min-h-[24rem] lg:min-h-0', 'flex-1', capped && 'min-[1200px]:max-h-[62%] min-[1200px]:flex-none')}>
      {select && (
        <div className="mb-1.5 hidden h-9 shrink-0 items-center gap-2 rounded-md border border-rule px-2.5 md:flex" role="toolbar" aria-label={t('sessionsPage.list.selection')}>
          <RowCheckbox checked={all} indeterminate={pickedRows.length > 0} onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.sessionId)))} label={t('teamSessions.delete.selectAll')} />
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{pickedRows.length ? t('sessionsPage.list.selected', { count: pickedRows.length }) : <span className="hidden min-[1200px]:inline">{t('teamSessions.delete.selectAll')}</span>}</span>
          {canMarkReviews() && <ToolButton disabled={!pickedRows.length || marking} onClick={() => { void reviewPicked() }}>{t('sessionsPage.list.reviewDone')}</ToolButton>}
          <ToolButton disabled={!pickedRows.length} onClick={() => { void exportPicked() }}>{t('sessionsPage.list.export')}</ToolButton>
          <ToolButton disabled={!pickedRows.length} onClick={() => setDialog(pickedRows.map((r) => ({ sessionId: r.sessionId, title: r.title, when: new Date(r.startsAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) })))}>{t('sessionsPage.list.delete')}</ToolButton>
        </div>
      )}
      <div className="relative max-h-[30rem] min-h-0 flex-1 overflow-y-auto pr-1 lg:max-h-none" data-testid="sessions-rows">
        {ctx.listState === 'loading' && rows.length === 0 ? <Loader2 className="m-3 h-4 w-4 animate-spin text-brand" /> : weeks.map((w) => (
          <WeekBlock key={w.start.toISOString()} week={w} ctx={ctx} selectedId={selectedId} onSelect={onSelect} select={select ? { picked, toggle } : null} />
        ))}
      </div>
      {ctx.page?.hasMore && (
        <div className="flex shrink-0 items-center gap-2 pt-1.5 text-[12px] text-ink-low">
          <button type="button" onClick={ctx.loadMore} disabled={ctx.loadingMore} className="font-medium text-ink hover:text-ink-hi">
            {ctx.loadingMore && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}{t('sessionsPage.list.older')}
          </button>
          {ctx.period !== 'season' && <><span>·</span><button type="button" onClick={() => ctx.setPeriod('season')} className="hover:text-ink-hi">{t('sessionsPage.list.seasonAll')}</button></>}
        </div>
      )}
      <DeleteSessionsDialog targets={dialog} run={(ids) => deleteInChunks(ids, (chunk) => historyApi().teamSessionHistoryDelete!(chunk))} onClose={afterDelete} />
    </Panel>
  )
}

function ToolButton({ children, onClick, disabled }: { children: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="h-6 shrink-0 rounded border border-rule-strong px-2 text-[12px] text-ink hover:text-ink-hi disabled:opacity-40">{children}</button>
}

function WeekBlock({ week, ctx, selectedId, onSelect, select }: {
  week: WeekGroup<TeamSessionHistoryRow>
  ctx: SessionsCtx
  selectedId: string | null
  onSelect: (id: string) => void
  select: { picked: Set<string>; toggle: (id: string) => void } | null
}) {
  const { t, i18n } = useTranslation()
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: '2-digit', month: '2-digit' }) as Intl.DateTimeFormat & { formatRange: (a: Date, b: Date) => string }
  const range = fmt.formatRange(week.start, week.end)
  const title = week.weeksAgo === 0 ? t('sessionsPage.week.this') : week.weeksAgo === 1 ? t('sessionsPage.week.last') : null
  return (
    <div role="group" aria-label={title ? `${title} · ${range}` : range}>
      <h3 className="sticky top-0 z-[1] bg-surface pb-1 pt-1.5 text-[12px] font-semibold text-brand">{title ? `${title} · ${range}` : range}</h3>
      <ul>
        {week.rows.map((r) => <SessionRow key={r.sessionId} row={r} ctx={ctx} on={r.sessionId === selectedId} onSelect={() => onSelect(r.sessionId)}
          select={select ? { checked: select.picked.has(r.sessionId), toggle: () => select.toggle(r.sessionId) } : null} />)}
      </ul>
    </div>
  )
}

function SessionRow({ row, ctx, on, onSelect, select }: { row: TeamSessionHistoryRow; ctx: SessionsCtx; on: boolean; onSelect: () => void; select: { checked: boolean; toggle: () => void } | null }) {
  const { t } = useTranslation()
  const day = useDay()
  const short = useShortDate()
  const meeting = row.kind === 'meeting'
  const played = meeting ? formatPlayed(row.meeting?.durationSec ?? 0) : formatPlayed(row.playedSec)
  const mine = mySheetHref(row, ctx.me)
  const review = meeting
    ? (row.meeting?.summary === 'done' ? { text: t('sessionsPage.list.summaryDone'), tone: 'text-win' } : { text: t('sessionsPage.list.summaryTodo'), tone: 'text-brand' })
    : row.games.length === 0 ? null
    : row.review === 'done' ? { text: t('sessionsPage.list.reviewDoneShort'), tone: 'text-win' } : { text: t('sessionsPage.list.reviewTodo'), tone: 'text-brand' }
  return (
    <li className={cn('flex min-h-10 items-center gap-2 border-b border-rule/70 pl-1.5 pr-1 text-[13px] md:min-h-8 md:py-0.5', on && 'border-l-2 border-l-brand bg-raised/70')} data-session-row={row.sessionId}>
      {select && <span className="hidden md:flex"><RowCheckbox checked={select.checked} onChange={select.toggle} label={t('teamSessions.delete.selectRow', { title: row.title })} /></span>}
      <button type="button" onClick={onSelect} aria-pressed={on} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className="w-10 shrink-0 text-[12px] text-ink-low min-[1200px]:hidden">{short(row.startsAt)}</span>
        <span className="hidden w-[4.6rem] shrink-0 truncate text-[12px] text-ink-low min-[1200px]:inline">{day(row.startsAt)}</span>
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="hidden shrink-0 text-[12px] text-ink-low min-[1200px]:inline">{t(`teamSessions.type.${row.kind}`)}</span>
          {/* I-10.10: no slot, so no title of its own: the badge says what it is (full words on hover). */}
          {row.unplanned
            ? <UnplannedBadge className="self-center" />
            : <span className="min-w-0 line-clamp-2 font-semibold leading-4 text-ink-hi" title={row.title}>{row.title}</span>}
        </span>
        {!meeting && row.games.length > 0 && <span className="w-9 shrink-0 text-right font-condensed text-[15px] font-bold tabular-nums text-ink-hi">{row.wins}–{row.losses}</span>}
        <span className={cn('hidden w-[3.9rem] shrink-0 gap-0.5 min-[1200px]:flex', meeting && 'min-[1200px]:hidden')}>{row.games.slice(0, 3).map((g) => <ResultChip key={g.gameId} win={g.win} />)}</span>
        <span className="hidden w-12 shrink-0 text-[12px] tabular-nums text-ink-low min-[1200px]:inline">{played ?? ''}</span>
        <span className="hidden w-11 shrink-0 items-center gap-0.5 text-[12px] tabular-nums text-ink-low min-[1200px]:flex" title={t('sessionsPage.list.objectivesTitle')}>
          <Target className="h-3 w-3" aria-hidden />{row.objectives.total ? `${row.objectives.held}/${row.objectives.total}` : '—'}
        </span>
        <span className={cn('w-[5.7rem] shrink-0 truncate text-[12px] font-medium', review?.tone)} title={review?.text}>{review?.text ?? ''}</span>
        {ctx.isStaff && <span className="hidden w-7 shrink-0 items-center gap-0.5 text-[12px] text-ink-low min-[1200px]:flex">{row.hasNotes && <PenLine className="h-3 w-3" aria-label={t('sessionsPage.list.hasNotes')} />}</span>}
      </button>
      {!ctx.isStaff && (mine && !meeting ? <Link to={mine} className="w-[3.9rem] shrink-0 text-right text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.list.mySheet')}</Link> : <span className="w-[3.9rem] shrink-0" />)}
    </li>
  )
}

/* ── The period's moments (under the list): by type and by player, each opening « À revoir » filtered ── */

function PeriodMoments({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  const byKind = MOMENT_KINDS.map((k) => ({ k, n: ctx.moments.filter((m) => m.kind === k).length })).filter((x) => x.n > 0)
  const byPlayer = useMemo(() => {
    const map = new Map<string, { id: string; name: string; n: number }>()
    for (const m of ctx.moments) {
      const id = m.memberId ?? 'team'
      const cur = map.get(id) ?? { id, name: m.memberId == null ? t('sessionsPage.team') : m.memberId === ctx.me ? t('sessionsPage.you') : m.playerName ?? '—', n: 0 }
      cur.n++
      map.set(id, cur)
    }
    return [...map.values()].sort((a, b) => b.n - a.n)
  }, [ctx.moments, ctx.me, t])
  const max = Math.max(1, ...byKind.map((x) => x.n), ...byPlayer.map((x) => x.n))
  return (
    <Panel title={t('sessionsPage.periodMoments.title')} meta={t('sessionsPage.periodMoments.meta', { count: ctx.moments.length, period: t(`sessionsPage.period.${ctx.period}`) })}
      className="hidden min-h-[9rem] flex-1 min-[1200px]:flex" testId="period-moments"
      action={<button type="button" onClick={() => ctx.openMoments({})} className="whitespace-nowrap text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.tabs.moments')} ›</button>}>
      {/* Side by side; on a tall screen (1080 px) one under the other, so the panel is not half empty. */}
      <div className="grid min-h-0 flex-1 content-start gap-x-6 gap-y-2 overflow-y-auto pr-1 md:grid-cols-2 [@media(min-height:1000px)]:grid-cols-1">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.periodMoments.byKind')}</p>
          <ul>{byKind.map((x) => <CountRow max={max} key={x.k} label={t(`sessionsPage.kinds.${x.k}`)} n={x.n} tone={momentTone(x.k)} onClick={() => ctx.openMoments({ kinds: [x.k] })} />)}</ul>
        </div>
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.periodMoments.byPlayer')}</p>
          <ul>{byPlayer.map((x) => <CountRow max={max} key={x.id} label={x.name} n={x.n} onClick={() => ctx.openMoments({ player: x.id })} />)}</ul>
        </div>
      </div>
    </Panel>
  )
}

function CountRow({ label, n, max, tone, onClick }: { label: string; n: number; max: number; tone?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex h-7 w-full items-center gap-2 border-b border-rule/70 text-left text-[13px] hover:bg-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className={cn('min-w-0 flex-1 truncate font-medium', tone ?? 'text-ink-hi')}>{label}</span>
        <span aria-hidden className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-rule"><span className="block h-full rounded-full bg-brand/70" style={{ width: `${Math.round((n / max) * 100)}%` }} /></span>
        <span className="w-8 shrink-0 text-right tabular-nums text-ink">{n}</span>
      </button>
    </li>
  )
}

/* ── The preview ── */

/** The chosen session's preview; also used by Reviews et notes (notes hidden there: they are listed above it). */
export function SessionPreview({ ctx, row, hideNotes }: { ctx: SessionsCtx; row: TeamSessionHistoryRow; hideNotes?: boolean }) {
  const { t } = useTranslation()
  const day = useDay()
  const time = useTime()
  const { detail } = useDetail(row.sessionId)
  const meeting = row.kind === 'meeting'
  const meta = `${day(row.startsAt)} · ${time(row.startsAt)} — ${time(row.endsAt)}${row.format ? ` · ${row.format.charAt(0).toUpperCase()}${row.format.slice(1)}` : ''}`
  const head = row.unplanned
    ? <span className="inline-flex items-center gap-2">{t(`teamSessions.type.${row.kind}`)}<UnplannedBadge /></span>
    : `${t(`teamSessions.type.${row.kind}`)} ${row.title}`
  if (meeting) {
    return (
      <Panel title={head} meta={meta} testId="sessions-preview">
        <MeetingView row={row} detail={detail} groupId={ctx.groupId} nameOf={ctx.nameOf} roleOf={ctx.roleOf} canEdit={ctx.isStaff} inPreview />
      </Panel>
    )
  }
  return (
    <Panel title={head} meta={<span title={meta}>{meta}</span>} testId="sessions-preview" className="min-h-[30rem] lg:min-h-0">
      <SessionPreviewBody ctx={ctx} row={row} detail={detail} hideNotes={hideNotes} />
    </Panel>
  )
}

function SessionPreviewBody({ ctx, row, detail, hideNotes }: { ctx: SessionsCtx; row: TeamSessionHistoryRow; detail: ReturnType<typeof useDetail>['detail']; hideNotes?: boolean }) {
  const { t } = useTranslation()
  const short = useShortDate()
  const player = !ctx.isStaff
  const mine = useMySessionStats(player ? row.sessionId : null, ctx.me)
  const sessionReview = detail?.reviews.find((r) => r.scope === 'session' && r.status === 'done') ?? null
  const games = detail?.games ?? []
  const reviewGame = (gameId: string) => ctx.review?.games.find((g) => g.gameId === gameId) ?? null
  const moments = useMemo(() => mineFirst(ctx.moments.filter((m) => m.sessionId === row.sessionId), player ? ctx.me : null), [ctx.moments, row.sessionId, player, ctx.me])
  const mineCount = player ? moments.filter((m) => m.memberId === ctx.me).length : 0
  const notes = [
    ...(detail?.scrimNotes?.reviewNotes ? [{ key: 'review', who: t('sessionsPage.preview.staffNote'), body: detail.scrimNotes.reviewNotes }] : []),
    ...(detail?.feedback ?? []).map((f, i) => ({ key: `f${i}`, who: ctx.nameOf(f.userId), body: f.body })),
  ]
  const sheet = mySheetHref(row, ctx.me)
  const objectives = detail?.objectives ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3">
        <span className="font-condensed text-[34px] font-bold leading-9 tabular-nums text-ink-hi">{row.wins} – {row.losses}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-low" title={sessionReview ? t('sessionsPage.preview.reviewBy', { name: sessionReview.recordedBy ? ctx.nameOf(sessionReview.recordedBy) : '—', date: short(sessionReview.updatedAt) }) : undefined}>
          {sessionReview ? t('sessionsPage.preview.reviewBy', { name: sessionReview.recordedBy ? ctx.nameOf(sessionReview.recordedBy) : '—', date: short(sessionReview.updatedAt) }) : t('sessionsPage.preview.noReview')}
        </span>
        <Link to={sessionHref(row)} className="inline-flex h-8 shrink-0 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90">{t('sessionsPage.preview.open')}</Link>
      </div>

      <table className="mt-2 w-full shrink-0 text-[13px]">
        <thead>
          <tr className="border-b border-rule text-left text-[12px] text-ink-low">
            <th className="py-1 font-normal">{t('sessionsPage.preview.game')}</th>
            <th className="py-1 font-normal" aria-label={t('sessionsPage.preview.result')} />
            <th className="py-1 font-normal">{t('sessionsPage.preview.side')}</th>
            <th className="py-1 font-normal">{t('sessionsPage.preview.duration')}</th>
            <th className="py-1 font-normal">{player ? t('sessionsPage.preview.mySheet') : t('sessionsPage.preview.sheets')}</th>
          </tr>
        </thead>
        <tbody>
          {(detail ? games : row.games.map((g, i) => ({ gameId: g.gameId, index: i + 1, win: g.win, durationSec: g.durationSec }))).slice(0, 5).map((g) => {
            const rg = reviewGame(g.gameId)
            const side = rg?.side ?? null
            const href = player ? (sheet ? `${sheet}?game=${g.index}` : null) : `${sessionHref(row)}?game=${g.index}`
            return (
              <tr key={g.gameId} className="h-8 border-b border-rule/70">
                <td className="font-semibold text-ink-hi">G{g.index}</td>
                <td><ResultChip win={g.win} /></td>
                <td className={side === 'blue' ? 'text-side' : side === 'red' ? 'text-fatale' : 'text-ink-low'}>{side ? t(`sessionsPage.side.${side}`) : '—'}</td>
                <td className="tabular-nums text-ink-hi">{g.durationSec ? `${Math.floor(g.durationSec / 60)}:${String(g.durationSec % 60).padStart(2, '0')}` : '—'}</td>
                <td>{rg && rg.timeline !== 'ready' ? <span className="text-[12px] text-ink-low">{t('sessionsPage.preview.noTimeline')}</span>
                  : href ? <Link to={href} className="text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.preview.openShort')}</Link> : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {objectives.length > 0 && (
        <div className="mt-2 shrink-0">
          <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.preview.objectives')}</p>
          <ul>
            {objectives.slice(0, 3).map((o, i) => {
              const judged = Object.values(o.byGame)
              return (
                <li key={o.objectiveId} className={cn('h-7 items-center gap-2 border-b border-rule/70 text-[13px]', i === 2 ? 'hidden min-[1200px]:flex' : 'flex')}>
                  {o.held === true ? <Check className="h-3.5 w-3.5 shrink-0 text-ink-hi" aria-label={t('sessionsPage.preview.held')} /> : o.held === false ? <X className="h-3.5 w-3.5 shrink-0 text-ink-hi" aria-label={t('sessionsPage.preview.notHeld')} /> : <Minus className="h-3.5 w-3.5 shrink-0 text-ink-low" aria-label={t('sessionsPage.preview.notJudged')} />}
                  <span className="min-w-0 flex-1 truncate text-ink-hi">{ctx.objectiveLabel(o.objectiveId)}</span>
                  <span className="shrink-0 text-[12px] text-ink-low">{judged.length ? t('sessionsPage.preview.heldGames', { held: judged.filter(Boolean).length, total: judged.length }) : '—'}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {player ? (
        <div className="mt-2 shrink-0">
          <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.preview.mySession')}</p>
          <div className="flex h-8 items-center gap-4 text-[13px] text-ink">
            {mine ? (
              <>
                <span>{t('playerSheet.kda')} <b className="text-ink-hi">{nf(mine.total.base.averages.kda, 1)}</b></span>
                <span>{t('playerSheet.csMin')} <b className="text-ink-hi">{nf(mine.total.base.averages.csPerMin, 1)}</b></span>
                <span className="hidden min-[1200px]:inline">{t('sessionsPage.preview.early')} <b className="text-ink-hi">{mine.total.deathsBefore14 ?? '—'}</b></span>
                <span>{t('sessionsPage.preview.isolated')} <b className="text-ink-hi">{mine.total.isolatedDeathsAfter14 ?? '—'}</b></span>
              </>
            ) : <span className="text-ink-low">{t('sessionsPage.preview.notPlayed')}</span>}
            {sheet && <Link to={sheet} className="ml-auto shrink-0 text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.preview.openShort')}</Link>}
          </div>
        </div>
      ) : !hideNotes && notes.length > 0 && (
        <div className="mt-2 hidden shrink-0 min-[1200px]:block">
          <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.preview.notes', { count: notes.length })}</p>
          <ul>
            {notes.slice(0, 2).map((n) => (
              <li key={n.key} className="flex h-7 items-center gap-3 border-b border-rule/70 text-[13px]">
                <span className="w-16 shrink-0 truncate text-[12px] text-ink-low">{n.who}</span>
                <span className="min-w-0 flex-1 truncate text-ink-hi">{n.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-2 flex h-64 min-h-[6rem] flex-1 flex-col lg:h-auto">
        <p className="shrink-0 text-[12px] font-semibold text-brand">
          {player ? t('sessionsPage.preview.myMoments', { mine: mineCount, count: moments.length }) : t('sessionsPage.preview.moments', { count: moments.length })}
        </p>
        {ctx.reviewLoading && moments.length === 0 ? <p className="mt-1 text-[12px] text-ink-low">{t('sessionsPage.loading')}</p>
          : moments.length === 0 ? <p className="mt-1 text-[12px] text-ink-low">{t('sessionsPage.preview.noMoments')}</p> : (
          <FitList className="mt-1" more={(n) => (
            <button type="button" onClick={() => ctx.openMoments({ session: row.sessionId })} className="hover:text-ink-hi">{t('sessionsPage.preview.moreMoments', { count: n })}</button>
          )}>
            {moments.map((m) => (
              <MomentLine key={m.id} m={m} recordingId={ctx.recordings[m.gameId]} where={`G${m.gameIndex}`} compact
                who={m.memberId == null ? t('sessionsPage.team') : m.memberId === ctx.me ? t('sessionsPage.you') : m.playerName ?? '—'} />
            ))}
          </FitList>
        )}
      </div>
    </div>
  )
}

/* ── Empty state: the list and the preview as ghosts, marked « exemple » ── */

function GhostList() {
  const { t } = useTranslation()
  return (
    <div aria-hidden className="pointer-events-none flex min-h-[16rem] flex-col overflow-hidden rounded-lg border border-rule bg-surface px-3.5 py-3 opacity-45 lg:min-h-0">
      <div className="flex items-center gap-2"><span className="font-condensed text-[15px] font-bold uppercase text-ink-hi">{t('sessionsPage.list.title')}</span><ExampleTag /></div>
      <div className="mt-2 flex-1 space-y-0 overflow-hidden">
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} className="flex h-8 items-center gap-3 border-b border-rule/70">
            <span className="h-2.5 w-14 rounded bg-raised" /><span className="h-2.5 flex-1 rounded bg-raised" style={{ maxWidth: `${40 + ((i * 17) % 40)}%` }} />
            <span className="h-2.5 w-8 rounded bg-raised" /><span className="flex gap-0.5"><ResultChip win={i % 3 !== 1} /><ResultChip win={i % 2 === 0} /></span><span className="h-2.5 w-16 rounded bg-raised" />
          </div>
        ))}
      </div>
    </div>
  )
}

function GhostPreview() {
  const { t } = useTranslation()
  return (
    <div aria-hidden className="pointer-events-none flex min-h-[16rem] flex-col overflow-hidden rounded-lg border border-rule bg-surface px-3.5 py-3 opacity-45 lg:min-h-0">
      <div className="flex items-center gap-2"><span className="h-3 w-48 rounded bg-raised" /><span className="ml-auto"><ExampleTag /></span></div>
      <div className="mt-3 flex items-center gap-3"><span className="font-condensed text-[34px] font-bold text-ink-hi">2 – 1</span><span className="h-2.5 w-40 rounded bg-raised" /></div>
      <div className="mt-2 space-y-0">{Array.from({ length: 3 }, (_, i) => <div key={i} className="flex h-8 items-center gap-4 border-b border-rule/70"><span className="text-ink-hi">G{i + 1}</span><ResultChip win={i !== 2} /><span className="h-2.5 w-12 rounded bg-raised" /><span className="h-2.5 w-10 rounded bg-raised" /></div>)}</div>
      <p className="mt-2 text-[12px] font-semibold text-brand">{t('sessionsPage.preview.objectives')}</p>
      {Array.from({ length: 3 }, (_, i) => <div key={i} className="flex h-7 items-center gap-2 border-b border-rule/70"><CalendarDays className="h-3.5 w-3.5 text-ink-low" /><span className="h-2.5 flex-1 rounded bg-raised" /></div>)}
      <p className="mt-2 text-[12px] font-semibold text-brand">{t('sessionsPage.preview.moments', { count: 3 })}</p>
      {Array.from({ length: 3 }, (_, i) => <div key={i} className="flex h-[34px] items-center gap-3 border-b border-rule/70"><span className="h-6 w-16 rounded border border-brand/60" /><span className="h-2.5 flex-1 rounded bg-raised" /></div>)}
    </div>
  )
}

