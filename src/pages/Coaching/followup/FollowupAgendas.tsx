import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { GripVertical, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AgendaCandidate, AgendaItem, AttendanceRow, PlanningSession, TrackedKpi } from './followupTypes'
import { loadAttendance } from './useTeamFollowup'
import { FitList, KindChip, KpiCurve, Panel, useDayMonth } from './followupUi'
import { AgendaRow, LineComposer, useSessionLine, type FollowupCtx } from './followupShared'

type CandidateFilter = 'all' | 'vod' | 'point' | 'resource'
type Draft = Omit<AgendaItem, 'id'> & { id?: string }

/** Ordres du jour (maquette 45-coach-4-ordres-du-jour): the Planning's sessions | the agenda, attendance, « À ajouter ». */
export function FollowupAgendas({ ctx, eventId, onPick }: { ctx: FollowupCtx; eventId: string | null; onPick: (id: string) => void }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const sessions = [...ctx.data.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const selected = sessions.find((s) => s.eventId === eventId) ?? sessions.find((s) => new Date(s.startsAt).getTime() >= Date.now()) ?? sessions[0] ?? null

  if (sessions.length === 0) {
    return (
      <Panel title={t('followup.agenda.sessions')} className="md:min-h-0 md:flex-1" testId="followup-agendas">
        <p className="text-[13px] text-ink">{t('followup.empty.sessionWhy')}</p>
        <Button size="sm" variant="outline" className="mt-2 h-8 self-start" onClick={() => navigate('/management?tab=planning')}>{t('followup.empty.openPlanning')}</Button>
      </Panel>
    )
  }

  const day = (s: PlanningSession) => {
    const d = new Date(s.startsAt).toLocaleDateString(i18n.language, { weekday: 'short', day: '2-digit', month: '2-digit' })
    return d.charAt(0).toUpperCase() + d.slice(1)
  }
  return (
    <div className="grid gap-3 md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.3fr)]" data-testid="followup-agendas">
      <Panel grow title={t('followup.agenda.sessions')} className="md:min-h-0">
        <FitList more={(n) => <button type="button" className="hover:text-ink" onClick={() => navigate('/management?tab=planning')}>{t('followup.agenda.moreSessions', { n })}</button>}>
          {sessions.map((s) => {
            const on = s.eventId === selected?.eventId
            return (
              <button key={s.eventId} type="button" onClick={() => onPick(s.eventId)} aria-current={on || undefined}
                className={cn('flex w-full items-center gap-2 border-b border-rule py-2 pr-1 text-left', on ? 'border-l-2 border-l-[var(--series-gold)] pl-2' : 'pl-0 hover:bg-raised')}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-ink-hi">{day(s)}</span>
                  <span className="block truncate text-[12px] text-ink-low">{[s.title, s.kind].filter(Boolean).join(' · ')}</span>
                </span>
                <StatePill s={s} />
              </button>
            )
          })}
        </FitList>
      </Panel>
      <div className="flex min-h-0 flex-col gap-3">
        {selected && <AgendaEditor key={selected.eventId} ctx={ctx} session={selected} />}
        {selected && <Attendance ctx={ctx} session={selected} />}
        {selected && ctx.canEdit && <Candidates ctx={ctx} session={selected} />}
      </div>
    </div>
  )
}

function StatePill({ s }: { s: PlanningSession }) {
  const { t } = useTranslation()
  const label = s.state === 'ready' && s.visibleToPlayers ? t('followup.agenda.state.readyVisible') : t(`followup.agenda.state.${s.state}`)
  return <span className={cn('inline-flex h-6 shrink-0 items-center rounded-full border px-2.5 text-[12px] font-medium', s.state === 'ready' ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule-strong text-ink')}>{label}</span>
}

/** Saves the whole agenda at each change (order, items, visibility): what the players see is always what is on screen. */
function useAgendaDraft(ctx: FollowupCtx, session: PlanningSession) {
  const agenda = ctx.data.agendas[session.eventId]
  const [items, setItems] = useState<Draft[]>(agenda?.items ?? [])
  const [visible, setVisible] = useState(agenda?.visibleToPlayers ?? false)
  useEffect(() => { setItems(agenda?.items ?? []); setVisible(agenda?.visibleToPlayers ?? false) }, [agenda])
  const save = (next: Draft[], vis = visible) => {
    setItems(next); setVisible(vis)
    void ctx.f.run('teamFollowupSaveAgenda', ctx.groupId, session.eventId, { items: next, visibleToPlayers: vis })
  }
  return { items, visible, save, agenda }
}

function AgendaEditor({ ctx, session }: { ctx: FollowupCtx; session: PlanningSession }) {
  const { t } = useTranslation()
  const line = useSessionLine()
  const { items, visible, save } = useAgendaDraft(ctx, session)
  const [drag, setDrag] = useState<number | null>(null)
  const [texting, setTexting] = useState(false)
  const can = ctx.canEdit && ctx.f.can('teamFollowupSaveAgenda')
  const total = items.reduce((n, it) => n + (it.minutes ?? 0), 0)
  const move = (from: number, to: number) => {
    if (from === to) return
    const next = [...items]
    const [it] = next.splice(from, 1)
    next.splice(to, 0, it)
    save(next)
  }
  return (
    <Panel grow={!ctx.canEdit} className={!ctx.canEdit ? 'min-[1200px]:flex-initial' : undefined} title={t('followup.agenda.title', { session: line(session) })} meta={t('followup.agenda.playersSee')} testId="followup-agenda-editor"
      action={total > 0 && <span className="text-[12px] text-ink-low">{t('followup.agenda.total', { n: total })}</span>}>
      {items.length === 0 && <p className="py-1 text-[13px] text-ink">{t('followup.agenda.emptyFor')}</p>}
      <div className="max-h-[14rem] overflow-y-auto">
        {items.map((it, i) => (
          <div key={it.id ?? `new-${i}`} draggable={can} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag != null) move(drag, i); setDrag(null) }} onDragEnd={() => setDrag(null)} className={cn(drag === i && 'opacity-50')}>
            <AgendaRow item={{ ...it, id: it.id ?? '' }}
              lead={<span className="w-4 shrink-0 text-[12px] tabular-nums text-ink-low">{i + 1}</span>}
              trail={can && (
                <span className="flex shrink-0 items-center gap-1">
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('followup.agenda.remove')} onClick={() => save(items.filter((_, k) => k !== i))}><X className="h-3.5 w-3.5" /></Button>
                  <span className="flex h-7 w-7 cursor-grab items-center justify-center rounded-md border border-rule text-ink-low" aria-hidden><GripVertical className="h-3.5 w-3.5" /></span>
                </span>
              )} />
          </div>
        ))}
      </div>
      {texting && can && (
        <LineComposer placeholder={t('followup.agenda.textPlaceholder')} action={t('common.add')}
          onSubmit={async (label) => { save([...items, { kind: 'text', label, refId: null, minutes: null }]); setTexting(false); return true }} />
      )}
      {/* Rev. 3 (45-staff-4): the other staff see whether it is visible, without the controls. */}
      {!ctx.canEdit && visible && (
        <div className="mt-2 flex justify-end"><span className="inline-flex h-7 items-center rounded-full border border-[var(--series-gold)] px-3 text-[12px] font-medium text-ink-hi">{t('followup.agenda.visibleToggle')} ✓</span></div>
      )}
      {ctx.canEdit && (
        <div className="mt-2 flex items-center gap-2">
          {!texting && <Button size="sm" variant="outline" className="h-8" disabled={!can} onClick={() => setTexting(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t('followup.agenda.addText')}</Button>}
          <button type="button" role="switch" aria-checked={visible} disabled={!can} onClick={() => save(items, !visible)}
            className={cn('ml-auto h-8 rounded-full border px-3 text-[12px] font-medium disabled:opacity-50', visible ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule-strong text-ink-low')}>
            {t('followup.agenda.visibleToggle')}{visible ? ' ✓' : ''}
          </button>
        </div>
      )}
    </Panel>
  )
}

function Attendance({ ctx, session }: { ctx: FollowupCtx; session: PlanningSession }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  // Staff only (Back: followupAttendance), loaded for the session on screen.
  const [fetched, setFetched] = useState<AttendanceRow[] | null>(null)
  useEffect(() => {
    let alive = true
    setFetched(null)
    void loadAttendance(ctx.groupId, session.eventId, ctx.nameOf).then((r) => { if (alive) setFetched(r) })
    return () => { alive = false }
  }, [ctx.groupId, session.eventId, ctx.nameOf])
  const rows = ctx.data.attendance[session.eventId] ?? fetched ?? []
  const rates = ctx.data.openRates
  const openRate: TrackedKpi | null = rates && rates.some((r) => r != null)
    ? { id: 'open-rate', key: 'open-rate', label: t('followup.attendance.openRate'), sources: [], format: 'pct', decimals: 0, better: 'up', target: 100, weekly: rates, pointSetWeek: null }
    : null
  if (rows.length === 0) return null
  const yes = (v: boolean | null) => (v == null ? <span className="text-ink-low">—</span> : v ? <span className="text-win">✓ {t('followup.yes')}</span> : <span className="text-grave">{t('followup.notYet')}</span>)
  return (
    // Read-only staff (rev. 3): no « À ajouter » below, the card takes the room left.
    <Panel grow={!ctx.canEdit} title={t('followup.attendance.title', { date: dm(session.startsAt) })} meta={t('followup.attendance.meta')} className={'hidden min-[1200px]:flex'} testId="followup-attendance">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="t-colhead text-left [&>th]:px-2 [&>th]:py-1 [&>th]:font-medium">
            <th>{t('followup.attendance.player')}</th><th>{t('followup.attendance.agenda')}</th><th>{t('followup.attendance.resource')}</th><th>{t('followup.attendance.sheets')}</th><th>{t('followup.attendance.presence')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className="border-t border-rule [&>td]:px-2 [&>td]:py-1">
              <td><b className="font-semibold text-ink-hi">{r.name}</b> {r.lane && <span className="text-[12px] text-ink-low">{r.lane}</span>}</td>
              <td>{yes(r.agendaOpened)}</td>
              <td>{yes(r.resourcesSeen)}</td>
              <td className="tabular-nums text-ink">{r.sheets.done}/{r.sheets.total}</td>
              <td className="tabular-nums text-ink">{r.presence.done}/{r.presence.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!ctx.canEdit && openRate && (
        <div className="mt-3 flex min-h-[8rem] flex-1 flex-col border-t border-rule pt-2" data-testid="followup-open-rate">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[14px] font-semibold text-ink-hi">{t('followup.attendance.openRate')}</span>
            <span className="text-[14px] font-semibold tabular-nums text-[var(--series-gold)]">{openRate.weekly[openRate.weekly.length - 1] ?? '—'}{openRate.weekly[openRate.weekly.length - 1] != null ? '\u202f%' : ''}</span>
          </div>
          <KpiCurve kpi={openRate} className="min-h-[6rem]" />
        </div>
      )}
    </Panel>
  )
}

function Candidates({ ctx, session }: { ctx: FollowupCtx; session: PlanningSession }) {
  const { t } = useTranslation()
  const [pick, setPick] = useState<CandidateFilter>('all')
  const { items, save } = useAgendaDraft(ctx, session)
  const inAgenda = new Set(items.map((it) => `${it.kind}:${it.refId}`))
  const list = ctx.data.candidates.filter((c) => (pick === 'all' || c.kind === pick) && !inAgenda.has(`${c.kind}:${c.refId}`))
  const add = (c: AgendaCandidate) => save([...items, { kind: c.kind, label: c.label, refId: c.refId, minutes: c.kind === 'resource' ? null : 5 }])
  return (
    <Panel grow title={t('followup.candidates.title')} meta={t('followup.candidates.meta')} className="md:min-h-0" testId="followup-candidates"
      action={(['all', 'vod', 'point', 'resource'] as const).map((p) => (
        <button key={p} type="button" onClick={() => setPick(p)} aria-pressed={pick === p}
          className={cn('h-7 rounded-full border px-3 text-[12px] font-medium', pick === p ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule-strong text-ink-low hover:text-ink')}>
          {t(`followup.candidates.filter.${p}`)}
        </button>
      ))}>
      {list.length === 0 ? <p className="text-[13px] text-ink">{t('followup.candidates.none')}</p> : (
        <FitList more={(n) => t('followup.candidates.more', { n })}>
          {list.map((c) => (
            <div key={`${c.kind}:${c.refId}`} className="flex min-h-[3.25rem] items-center gap-3 border-b border-rule py-1.5">
              <KindChip kind={c.kind} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] text-ink-hi">{c.label}</span>
                <span className="block text-[12px] text-ink-low">{c.meta}</span>
              </span>
              <Button size="sm" variant="outline" className="h-8" onClick={() => add(c)} disabled={!ctx.f.can('teamFollowupSaveAgenda')}><Plus className="mr-1 h-3.5 w-3.5" />{t('common.add')}</Button>
            </div>
          ))}
        </FitList>
      )}
    </Panel>
  )
}
