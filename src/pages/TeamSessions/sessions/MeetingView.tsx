/**
 * Lot 20 rév. 2 (46-sessions-coach-4-reunion): a meeting's summary — date, time, who was there, who wrote it, the
 * conclusion framed, the agenda from the Planning, the meeting notes with their author (« +N »), the points to work on,
 * then « Modifier » (staff) and « Ouvrir dans le Planning ». Opened from Reviews et notes (panel) and from Historique
 * (the preview). Data: teamSessionHistoryDetail (meeting), followupAgendas for the agenda (Lot 19).
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TeamSessionHistoryDetail, TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import { FitList } from '@/pages/Coaching/followup/followupUi'
import { useMeetingAgenda } from './useSessionsData'
import { useDay, useTime } from './sessionsUi'
import { sessionHref } from '../sessionLinks'

export interface MeetingNote { key: string; author: string; role: string | null; body: string }

export function MeetingView({ row, detail, groupId, nameOf, roleOf, canEdit, onClose, inPreview }: {
  row: TeamSessionHistoryRow
  detail: TeamSessionHistoryDetail | null
  groupId: string
  nameOf: (id: string) => string
  roleOf: (id: string) => string | null
  canEdit: boolean
  onClose?: () => void
  /** Inside Historique's preview: the title is the panel's, the buttons stay. */
  inPreview?: boolean
}) {
  const { t } = useTranslation()
  const day = useDay()
  const time = useTime()
  const m = detail?.meeting ?? null
  const info = row.meeting
  const { agenda, points } = useMeetingAgenda(groupId, row.eventDeleted ? null : row.calendarEventId)
  const people = m?.people ?? []
  const absent = people.filter((p) => p.status === 'absent')
  const author = detail?.reviews.find((r) => r.scope === 'meeting')?.recordedBy ?? m?.organizerId ?? null
  const notes: MeetingNote[] = [
    ...(m?.notes ? [{ key: 'organizer', author: m.organizerId ? nameOf(m.organizerId) : t('sessionsPage.meeting.organizer'), role: m.organizerId ? roleOf(m.organizerId) : null, body: m.notes }] : []),
    ...(detail?.feedback ?? []).map((f, i) => ({ key: `f${i}`, author: nameOf(f.userId), role: roleOf(f.userId), body: f.body })),
  ]
  const items = (agenda?.items ?? []).slice().sort((a, b) => a.position - b.position)
  const pointOf = (id: string | null) => points.find((p) => p.id === id) ?? null
  const linkedPoints = items.filter((it) => it.kind === 'point' && it.pointId).map((it) => pointOf(it.pointId)?.title ?? it.label).filter((x): x is string => !!x)
  const conclusion = m?.summary?.trim() || null
  const planning = row.eventDeleted ? null : `/management?tab=planning&event=${encodeURIComponent(row.calendarEventId)}`
  const itemLabel = (it: (typeof items)[number]) => it.label || (it.kind === 'point' ? pointOf(it.pointId)?.title : null) || t(`followup.kind.${it.kind}`)

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="meeting-view">
      {!inPreview && (
        <div className="flex shrink-0 items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-ink-low">{t('teamSessions.type.meeting')} · {day(row.startsAt)} · {time(row.startsAt)} — {time(row.endsAt)}</p>
            <h2 className="truncate font-condensed text-[22px] font-bold uppercase leading-7 text-ink-hi">{row.title}</h2>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-rule-strong px-2 text-[12px] text-ink hover:text-ink-hi">
              <X className="h-3.5 w-3.5" aria-hidden />{t('sessionsPage.meeting.close')}
            </button>
          )}
        </div>
      )}
      <div className="mt-1 flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[12px]">
        {info && <span className="font-semibold text-ink-hi">{t('sessionsPage.meeting.present', { present: info.present, concerned: info.concerned })}</span>}
        {absent.length > 0 && <span className="min-w-0 truncate text-ink-low">{t('sessionsPage.meeting.absent', { names: absent.map((p) => nameOf(p.userId)).join(', ') })}</span>}
        {author && conclusion && <span className="ml-auto hidden text-ink-low min-[1200px]:inline">{t('sessionsPage.meeting.by', { name: nameOf(author) })}</span>}
      </div>

      {!detail ? (
        <p className="mt-3 text-[13px] text-ink-low">{t('sessionsPage.loading')}</p>
      ) : !conclusion && notes.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-rule-strong px-3.5 py-3">
          <p className="text-[13px] text-ink">{t('sessionsPage.meeting.nothing')}</p>
          {canEdit && <Link to={sessionHref(row)} className="mt-2 inline-flex h-7 items-center rounded-md bg-brand px-2.5 text-[12px] font-semibold text-brand-on">{t('sessionsPage.meeting.writeConclusion')}</Link>}
        </div>
      ) : (
        <>
          {conclusion && (
            <div className="mt-2.5 shrink-0 rounded-lg border border-brand/70 bg-brand/10 px-3 py-2">
              <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.meeting.conclusion')}</p>
              <p className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-5 text-ink-hi min-[1200px]:line-clamp-4">{conclusion}</p>
            </div>
          )}
          {items.length > 0 && (
            <div className="mt-2.5 shrink-0">
              <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.meeting.agenda')} <span className="font-normal text-ink-low">· {t('sessionsPage.meeting.fromPlanning')}</span></p>
              <ul className="mt-1">
                {items.slice(0, 5).map((it, i) => (
                  <li key={it.id} className={cn('h-7 items-center gap-2 border-b border-rule/70 text-[13px]', i >= 2 ? 'hidden min-[1200px]:flex' : 'flex')}>
                    <Check className="h-3.5 w-3.5 shrink-0 text-ink-hi" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-ink-hi">{itemLabel(it)}</span>
                    {it.durationMin != null && <span className="shrink-0 text-[12px] text-ink-low">{t('sessionsPage.meeting.minutes', { count: it.durationMin })}</span>}
                  </li>
                ))}
              </ul>
              {items.length > 2 && <p className="pt-1 text-[12px] text-ink-low min-[1200px]:hidden">{t('sessionsPage.more', { count: items.length - 2 })}</p>}
              {items.length > 5 && <p className="hidden pt-1 text-[12px] text-ink-low min-[1200px]:block">{t('sessionsPage.more', { count: items.length - 5 })}</p>}
            </div>
          )}
          <div className="mt-2.5 flex min-h-[5.5rem] flex-1 flex-col">
            <p className="shrink-0 text-[12px] font-semibold text-brand">{t('sessionsPage.meeting.notes')} <span className="font-normal text-ink-low">· {notes.length}</span></p>
            {notes.length === 0 ? <p className="mt-1 text-[12px] text-ink-low">—</p> : (
              <FitList className="mt-1" more={(n) => t('sessionsPage.meeting.moreNotes', { count: n })}>
                {notes.map((n) => (
                  <div key={n.key} className="flex gap-3 border-b border-rule/70 py-1.5 text-[13px]">
                    <div className="w-20 shrink-0">
                      <p className="truncate font-semibold text-ink-hi">{n.author}</p>
                      {n.role && <p className="truncate text-[11px] text-ink-low">{n.role}</p>}
                    </div>
                    <p className="line-clamp-2 min-w-0 flex-1 text-ink-hi">{n.body}</p>
                  </div>
                ))}
              </FitList>
            )}
          </div>
          {linkedPoints.length > 0 && (
            <div className="mt-2 shrink-0">
              <p className="text-[12px] font-semibold text-brand">{t('sessionsPage.meeting.points')}</p>
              <div className="mt-1 flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
                  {linkedPoints.slice(0, 3).map((p) => <span key={p} className="max-w-[45%] truncate rounded-full border border-brand/70 px-2.5 py-0.5 text-[12px] font-medium text-ink-hi">{p}</span>)}
                </div>
                <Link to="/coaching?tab=followup" className="shrink-0 text-[12px] font-semibold text-brand hover:underline">{t('sessionsPage.meeting.followup')}</Link>
              </div>
            </div>
          )}
        </>
      )}
      <div className={cn('mt-2.5 flex shrink-0 flex-wrap gap-2 border-t border-rule pt-2.5')}>
        {canEdit && <Link to={sessionHref(row)} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('sessionsPage.meeting.edit')}</Link>}
        {planning && <Link to={planning} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('sessionsPage.meeting.openPlanning')}</Link>}
      </div>
    </div>
  )
}
