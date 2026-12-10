/**
 * Lot 20 « Reviews et notes » (46-sessions-coach-3-reviews-notes, -4-reunion): reviews to do (staff, « Faire »),
 * reviews done (« Lire › »), the session notes (« + Note » for the staff) and the meeting summaries. A summary opens
 * a panel over the two first columns; the meetings stay listed with the open one highlighted. A player has no reviews
 * to do and adds no note.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import { sessionHref } from '../sessionLinks'
import { MenuFilter, Panel, useShortDate } from './sessionsUi'
import { SessionPreview } from './HistoryTab'
import { useMinWidth } from '@/hooks/useMinWidth'
import { MeetingView } from './MeetingView'
import { useDetail, useDetails, useIds } from './useSessionsData'
import type { SessionsCtx } from './sessionsCtx'

/** Details read for the notes and the reviews' authors: the 30 latest sessions that have some. */
const DETAILS_MAX = 30

export function ReviewsNotesTab({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  const short = useShortDate()
  const wide = useMinWidth(1280)
  const [params, setParams] = useSearchParams()
  const openId = params.get('ev')
  const setOpen = (id: string | null) => setParams((cur) => { const n = new URLSearchParams(cur); if (id) n.set('ev', id); else n.delete('ev'); return n }, { replace: true })

  const games = ctx.rows.filter((r) => r.kind !== 'meeting' && r.games.length > 0)
  const todo = games.filter((r) => r.review !== 'done')
  const done = games.filter((r) => r.review === 'done')
  const meetings = ctx.rows.filter((r) => r.kind === 'meeting')
  const ids = useIds(ctx.rows.filter((r) => r.kind !== 'meeting' && (r.hasNotes || r.review === 'done')).slice(0, DETAILS_MAX).map((r) => r.sessionId))
  const details = useDetails(ids)
  const notes = useMemo(() => ctx.rows.flatMap((r) => {
    const d = details[r.sessionId]
    if (!d) return []
    return [
      ...(d.scrimNotes?.reviewNotes ? [{ key: `${r.sessionId}:staff`, row: r, who: t('sessionsPage.preview.staffNote'), body: d.scrimNotes.reviewNotes }] : []),
      ...d.feedback.map((f, i) => ({ key: `${r.sessionId}:${i}`, row: r, who: ctx.nameOf(f.userId), body: f.body })),
    ]
  }), [ctx, details, t])
  const loadingNotes = ids.some((id) => !details[id])
  // Audit v2 (07/12): two columns (three were ~240 px at 1024, everything cut, and 70-85 % empty from 1440): the reviews
  // and the notes on the left, the meetings on the right with the chosen one (the latest by default) read under the list.
  const open = meetings.find((r) => r.sessionId === openId) ?? meetings[0] ?? null
  const latest = games[0] ?? null

  // From 1280 px (audit v2 follow-up): the three short lists side by side on top, sized to their rows; under them the
  // session a review is about (the latest one, or the one clicked) and the meeting summary, which fill the height.
  const picked = games.find((r) => r.sessionId === params.get('rs')) ?? done[0] ?? todo[0] ?? null
  const pick = (id: string) => setParams((cur) => { const n = new URLSearchParams(cur); n.set('rs', id); return n }, { replace: true })
  const pickable = wide

  const todoPanel = (className: string) => (
    <Panel title={t('sessionsPage.reviews.todo')} meta={String(todo.length)} className={className} testId="reviews-todo">
      {todo.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.reviews.todoNone')}</p> : (
        <ul className="min-h-0 overflow-y-auto">
          {todo.map((r) => (
            <li key={r.sessionId} className={cn('flex h-[34px] items-center gap-3 border-b border-rule/70 pl-1 text-[13px]', pickable && r.sessionId === picked?.sessionId && 'border-l-2 border-l-brand bg-raised/70')}>
              <button type="button" disabled={!pickable} onClick={() => pick(r.sessionId)} aria-pressed={pickable ? r.sessionId === picked?.sessionId : undefined}
                className="flex h-full min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                <span className="w-[4.2rem] shrink-0 text-[12px] text-ink-low">{short(r.startsAt)}</span>
                <span className="hidden w-14 shrink-0 text-[12px] text-ink-low min-[1200px]:inline">{t(`teamSessions.type.${r.kind}`)}</span>
                <span className="min-w-0 flex-1 truncate" title={r.title}><b className="font-semibold text-ink-hi">{r.title}</b> <span className="text-[12px] text-ink-low">· {t('sessionsPage.reviews.games', { count: r.games.length })}</span></span>
              </button>
              <Link to={sessionHref(r)} className="inline-flex h-6 shrink-0 items-center rounded border border-brand/70 px-2 text-[12px] font-semibold text-brand hover:bg-brand/10">{t('sessionsPage.reviews.do')}</Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
  const donePanel = (className: string) => (
    <Panel title={t('sessionsPage.reviews.done')} meta={String(done.length)} className={className} testId="reviews-done">
      {done.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.reviews.doneNone')}</p> : (
        <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
          {done.map((r) => {
            const rev = details[r.sessionId]?.reviews.find((x) => x.scope === 'session') ?? details[r.sessionId]?.reviews[0]
            return (
              <li key={r.sessionId} className={cn('flex h-[46px] items-center gap-3 border-b border-rule/70 pl-1 text-[13px]', pickable && r.sessionId === picked?.sessionId && 'border-l-2 border-l-brand bg-raised/70')}>
                <button type="button" disabled={!pickable} onClick={() => pick(r.sessionId)} aria-pressed={pickable ? r.sessionId === picked?.sessionId : undefined}
                  className="flex h-full min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                  <span className="w-[4.2rem] shrink-0 text-[12px] text-ink-low">{short(r.startsAt)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink-hi" title={`${t(`teamSessions.type.${r.kind}`)} ${r.title}`}>{t(`teamSessions.type.${r.kind}`)} {r.title}</span>
                    <span className="block truncate text-[12px] text-ink-low" title={rev?.summary ?? undefined}>{rev ? [rev.recordedBy ? ctx.nameOf(rev.recordedBy) : null, rev.summary].filter(Boolean).join(' · ') : ' '}</span>
                  </span>
                </button>
                <Link to={sessionHref(r)} className="shrink-0 text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.reviews.read')}</Link>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
  const notesPanel = (className: string) => (
    <Panel title={t('sessionsPage.notes.title')} meta={t('sessionsPage.notes.meta', { count: notes.length })} className={className} testId="session-notes"
      action={ctx.isStaff && latest ? <Link to={`${sessionHref(latest)}?view=notes`} className="inline-flex h-6 items-center whitespace-nowrap rounded border border-brand/70 px-2 text-[12px] font-semibold text-brand hover:bg-brand/10">{t('sessionsPage.notes.add')}</Link> : undefined}>
      {notes.length === 0 ? <p className="text-[13px] text-ink-low">{loadingNotes ? t('sessionsPage.loading') : t('sessionsPage.notes.none')}</p> : (
        <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
          {notes.map((n) => (
            <li key={n.key} className="border-b border-rule/70">
              <Link to={`${sessionHref(n.row)}?view=notes`} className="flex min-h-8 items-start gap-3 py-1.5 text-[13px] hover:bg-raised/50" title={n.body}>
                <span className="w-11 shrink-0 text-[12px] leading-5 text-ink-low">{short(n.row.startsAt)}</span>
                <span className="w-16 shrink-0 truncate text-[12px] leading-5 text-ink-low">{n.who}</span>
                <span className="line-clamp-2 min-w-0 flex-1 leading-5 text-ink-hi">{n.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
  const meetingList = (className: string) => (
    <Panel title={t('sessionsPage.meetings.title')} meta={t('sessionsPage.meetings.meta', { count: meetings.length })} className={className} testId="meeting-list">
      {meetings.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.meetings.none')}</p> : (
        <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
          {meetings.map((r) => <MeetingRow key={r.sessionId} row={r} on={r.sessionId === open?.sessionId} onOpen={() => setOpen(r.sessionId)} />)}
        </ul>
      )}
    </Panel>
  )
  const reader = (className: string, selector: boolean) => open && (
    <section className={cn('relative flex min-h-[30rem] flex-col overflow-y-auto rounded-lg border border-rule bg-surface px-4 py-3 lg:min-h-0', className)} aria-label={open.title} data-testid="meeting-panel">
      {selector && meetings.length > 1 && (
        <div className="mb-2 shrink-0 [@media(min-height:1000px)]:hidden">
          <MenuFilter label={t('sessionsPage.meetings.title')} value={open.sessionId} onChange={(id) => setOpen(id)}
            options={meetings.map((r) => ({ id: r.sessionId, label: `${short(r.startsAt)} · ${r.title}` }))} />
        </div>
      )}
      <MeetingPanel ctx={ctx} row={open} />
    </section>
  )

  if (wide) {
    const top = [ctx.isStaff ? 'todo' : null, 'done', 'notes', open ? null : 'meetings'].filter(Boolean)
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="sessions-reviews">
        <div className={cn('grid max-h-[40%] shrink-0 gap-3', top.length >= 4 ? 'grid-cols-4' : top.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
          {ctx.isStaff && todoPanel('min-h-0')}
          {donePanel('min-h-0')}
          {notesPanel('min-h-0')}
          {!open && meetingList('min-h-0')}
        </div>
        <div className={cn('grid min-h-0 flex-1 gap-3', picked && open ? 'grid-cols-2' : 'grid-cols-1')}>
          {picked && <SessionPreview ctx={ctx} row={picked} hideNotes />}
          {open && (
            <div className="flex min-h-0 min-w-0 flex-col gap-3">
              {/* The list only on tall screens; on a 900 px screen the reader's menu picks the meeting. */}
              {meetingList('hidden max-h-[30%] shrink-0 [@media(min-height:1000px)]:flex')}
              {reader('flex-1', true)}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2" data-testid="sessions-reviews">
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        {ctx.isStaff && todoPanel('max-h-[30%] shrink-0')}
        {donePanel('min-h-[10rem] lg:max-h-[30%] lg:min-h-0 lg:shrink-0')}
        {notesPanel('min-h-[14rem] flex-1 lg:min-h-0')}
      </div>
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        {meetingList(open ? 'max-h-[40%] shrink-0' : 'min-h-[14rem] flex-1 lg:min-h-0')}
        {reader('flex-1', false)}
      </div>
    </div>
  )
}

function MeetingRow({ row, on, onOpen }: { row: TeamSessionHistoryRow; on: boolean; onOpen: () => void }) {
  const { t } = useTranslation()
  const short = useShortDate()
  const m = row.meeting
  return (
    <li className={cn('border-b border-rule/70', on && 'border-l-2 border-l-brand bg-raised/70')}>
      {/* One line per meeting (audit v2): the chosen one is read under the list. */}
      <button type="button" onClick={onOpen} aria-pressed={on} className="flex h-9 w-full items-center gap-3 pl-1.5 text-left text-[13px] hover:bg-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className="w-11 shrink-0 text-[12px] text-ink-low">{short(row.startsAt)}</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-ink-hi" title={row.title}>{row.title}</span>
        <span className={cn('shrink-0 text-[12px]', m?.summary === 'done' ? 'text-ink-low' : 'text-brand')}>{m?.summary === 'done' ? t('sessionsPage.meetings.summaryDone') : t('sessionsPage.meetings.summaryTodo')}</span>
        {m && <span className="hidden shrink-0 text-[12px] text-ink-low min-[1200px]:inline">{t('sessionsPage.meeting.present', { present: m.present, concerned: m.concerned })}</span>}
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
      </button>
    </li>
  )
}

function MeetingPanel({ ctx, row }: { ctx: SessionsCtx; row: TeamSessionHistoryRow }) {
  const { detail } = useDetail(row.sessionId)
  return <MeetingView row={row} detail={detail} groupId={ctx.groupId} nameOf={ctx.nameOf} roleOf={ctx.roleOf} canEdit={ctx.isStaff} />
}
