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
import { Panel, useShortDate } from './sessionsUi'
import { MeetingView } from './MeetingView'
import { useDetail, useDetails, useIds } from './useSessionsData'
import type { SessionsCtx } from './sessionsCtx'

/** Details read for the notes and the reviews' authors: the 30 latest sessions that have some. */
const DETAILS_MAX = 30

export function ReviewsNotesTab({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  const short = useShortDate()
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
  const open = meetings.find((r) => r.sessionId === openId) ?? null
  const latest = games[0] ?? null

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-3" data-testid="sessions-reviews">
      {open ? (
        <section className="flex min-h-[30rem] flex-col rounded-lg border border-brand/50 bg-surface px-4 py-3 shadow-2xl lg:col-span-2 lg:min-h-0" aria-label={open.title} data-testid="meeting-panel">
          <MeetingPanel ctx={ctx} row={open} onClose={() => setOpen(null)} />
        </section>
      ) : (
        <>
          <div className="flex min-h-0 flex-col gap-3">
            {ctx.isStaff && (
              <Panel title={t('sessionsPage.reviews.todo')} meta={String(todo.length)} className="max-h-[45%] shrink-0" testId="reviews-todo">
                {todo.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.reviews.todoNone')}</p> : (
                  <ul className="min-h-0 overflow-y-auto">
                    {todo.map((r) => (
                      <li key={r.sessionId} className="flex h-[34px] items-center gap-3 border-b border-rule/70 text-[13px]">
                        <span className="w-[4.2rem] shrink-0 text-[12px] text-ink-low">{short(r.startsAt)}</span>
                        <span className="hidden w-14 shrink-0 text-[12px] text-ink-low min-[1200px]:inline">{t(`teamSessions.type.${r.kind}`)}</span>
                        <span className="min-w-0 flex-1 truncate"><b className="font-semibold text-ink-hi">{r.title}</b> <span className="text-[12px] text-ink-low">· {t('sessionsPage.reviews.games', { count: r.games.length })}</span></span>
                        <Link to={sessionHref(r)} className="inline-flex h-6 shrink-0 items-center rounded border border-brand/70 px-2 text-[12px] font-semibold text-brand hover:bg-brand/10">{t('sessionsPage.reviews.do')}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
            <Panel title={t('sessionsPage.reviews.done')} meta={String(done.length)} className="min-h-[14rem] flex-1 lg:min-h-0" testId="reviews-done">
              {done.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.reviews.doneNone')}</p> : (
                <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
                  {done.map((r) => {
                    const rev = details[r.sessionId]?.reviews.find((x) => x.scope === 'session') ?? details[r.sessionId]?.reviews[0]
                    return (
                      <li key={r.sessionId} className="border-b border-rule/70">
                        <Link to={sessionHref(r)} className="flex h-[46px] items-center gap-3 text-[13px] hover:bg-raised/50">
                          <span className="w-[4.2rem] shrink-0 text-[12px] text-ink-low">{short(r.startsAt)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-ink-hi">{t(`teamSessions.type.${r.kind}`)} {r.title}</span>
                            <span className="block truncate text-[12px] text-ink-low">{rev ? [rev.recordedBy ? ctx.nameOf(rev.recordedBy) : null, rev.summary].filter(Boolean).join(' · ') : ' '}</span>
                          </span>
                          <span className="shrink-0 text-[12px] font-semibold text-brand">{t('sessionsPage.reviews.read')}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
          </div>
          <Panel title={t('sessionsPage.notes.title')} meta={t('sessionsPage.notes.meta', { count: notes.length })} className="min-h-[20rem] lg:min-h-0" testId="session-notes"
            action={ctx.isStaff && latest ? <Link to={`${sessionHref(latest)}?view=notes`} className="inline-flex h-6 items-center whitespace-nowrap rounded border border-brand/70 px-2 text-[12px] font-semibold text-brand hover:bg-brand/10">{t('sessionsPage.notes.add')}</Link> : undefined}>
            {notes.length === 0 ? <p className="text-[13px] text-ink-low">{loadingNotes ? t('sessionsPage.loading') : t('sessionsPage.notes.none')}</p> : (
              <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
                {notes.map((n) => (
                  <li key={n.key} className="border-b border-rule/70">
                    <Link to={`${sessionHref(n.row)}?view=notes`} className="flex h-8 items-center gap-3 text-[13px] hover:bg-raised/50">
                      <span className="w-11 shrink-0 text-[12px] text-ink-low">{short(n.row.startsAt)}</span>
                      <span className="w-16 shrink-0 truncate text-[12px] text-ink-low">{n.who}</span>
                      <span className="min-w-0 flex-1 truncate text-ink-hi">{n.body}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
      <Panel title={t('sessionsPage.meetings.title')} meta={t('sessionsPage.meetings.meta', { count: meetings.length })} className="min-h-[20rem] lg:min-h-0" testId="meeting-list">
        {meetings.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.meetings.none')}</p> : (
          <ul className="min-h-0 flex-1 overflow-y-auto pr-1">
            {meetings.map((r) => <MeetingRow key={r.sessionId} row={r} on={r.sessionId === openId} onOpen={() => setOpen(r.sessionId === openId ? null : r.sessionId)} />)}
          </ul>
        )}
      </Panel>
    </div>
  )
}

function MeetingRow({ row, on, onOpen }: { row: TeamSessionHistoryRow; on: boolean; onOpen: () => void }) {
  const { t } = useTranslation()
  const short = useShortDate()
  const m = row.meeting
  return (
    <li className={cn('border-b border-rule/70', on && 'border-l-2 border-l-brand bg-raised/70')}>
      <button type="button" onClick={onOpen} aria-expanded={on} className="flex w-full items-start gap-3 py-2 pl-1.5 text-left text-[13px] hover:bg-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className="w-11 shrink-0 pt-px text-[12px] text-ink-low">{short(row.startsAt)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink-hi">{row.title}</span>
          <span className={cn('block text-[12px]', m?.summary === 'done' ? 'text-ink-low' : 'text-brand')}>{m?.summary === 'done' ? t('sessionsPage.meetings.summaryDone') : t('sessionsPage.meetings.summaryTodo')}</span>
          {m && <span className="block text-[12px] text-ink-low">{t('sessionsPage.meeting.present', { present: m.present, concerned: m.concerned })}</span>}
        </span>
        <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
      </button>
    </li>
  )
}

function MeetingPanel({ ctx, row, onClose }: { ctx: SessionsCtx; row: TeamSessionHistoryRow; onClose: () => void }) {
  const { detail } = useDetail(row.sessionId)
  return <MeetingView row={row} detail={detail} groupId={ctx.groupId} nameOf={ctx.nameOf} roleOf={ctx.roleOf} canEdit={ctx.isStaff} onClose={onClose} />
}
