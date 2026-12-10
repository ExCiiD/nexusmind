import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { AvailabilityException, AvailabilityRule, CalendarEvent } from '@/lib/calendar'
import { KIND_STYLE } from '@/lib/planningView'
import { invalidateGroupCalendar } from '@/lib/groupQueries'
import { formatTime } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import type { NameOf } from '@/hooks/useCollab'
import { checkRequest, gridKindLabel, lot25ErrorKey, type EventRequestV2, type RequestCheck } from '@/lib/planningStaffView'

/**
 * Lot 25 « Demandes » (maquette v2/51-planning-9): the staff's column of pending requests, the oldest first — who asks,
 * the type, the slot, the reason, the check (« Kael dispo · aucun conflit », « chevauche le Créneau SoloQ », « jour de
 * Repos ») and three actions: Confirmer (placed as asked), Modifier (« Placer la demande », the form pre-filled), Refuser.
 */
export function RequestsColumn({ groupId, requests, events, rules, exceptions, starterIds, nameOf, focusId, onPlace, onChanged, onClose }: {
  groupId: string
  requests: EventRequestV2[]
  events: CalendarEvent[]
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  starterIds: string[]
  nameOf: NameOf
  focusId: string | null
  onPlace: (r: EventRequestV2) => void
  onChanged: () => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const [busy, setBusy] = useState<string | null>(null)
  const [declining, setDeclining] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const short = (id: string | null | undefined) => nameOf(id).split('#')[0]

  const when = (r: EventRequestV2) => {
    if (!r.preferredStart) return t('planning.requests.noSlot')
    const s = new Date(r.preferredStart)
    const day = s.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
    const cap = day.charAt(0).toUpperCase() + day.slice(1)
    return `${cap} · ${formatTime(s, clock)}${r.preferredEnd ? ` – ${formatTime(new Date(r.preferredEnd), clock)}` : ''}`
  }
  const checkLine = (c: RequestCheck): { text: string; cls: string } => {
    switch (c.kind) {
      case 'ok': return { text: c.free.length ? t('planning.requests.check.ok', { names: c.free.join(', ') }) : t('planning.requests.check.okNobody'), cls: 'text-win' }
      case 'overlap': return { text: t('planning.requests.check.overlap', { title: c.title }), cls: 'text-grave' }
      case 'rest': return { text: t('planning.requests.check.rest', { free: c.free, total: c.total }), cls: 'text-grave' }
      case 'busy': return { text: t('planning.requests.check.busy', { names: c.who.join(', ') }), cls: 'text-grave' }
      default: return { text: t('planning.requests.check.noSlot'), cls: 'text-ink-low' }
    }
  }

  const run = async (id: string, job: () => Promise<unknown>, done: string) => {
    setBusy(id)
    try {
      await job()
      invalidateGroupCalendar(groupId)
      toast({ title: done, variant: 'gold' })
      onChanged()
    } catch (err) {
      toast({ title: t(lot25ErrorKey(err)), variant: 'destructive' })
      onChanged()
    } finally {
      setBusy(null)
    }
  }
  /** Confirmer: the event as asked (the people asked for, else the requester). */
  const confirm = (r: EventRequestV2) => run(r.id, async () => {
    const ids = r.attendeeUserIds?.length ? r.attendeeUserIds : r.requestedBy ? [r.requestedBy] : []
    const event = {
      kind: r.kind ?? 'other', oneOnOneKind: r.kind === 'one_on_one' ? r.oneOnOneKind ?? 'coaching' : null, title: r.eventName,
      startsAt: r.preferredStart!, endsAt: r.preferredEnd!, notes: r.notes ?? null, attendeeScope: 'custom' as const, attendeeUserIds: ids,
    }
    if (window.api.calendarScheduleRequest) return window.api.calendarScheduleRequest(r.id, event)
    await window.api.calendarCreateEvent(groupId, event)
    return window.api.calendarSetRequestStatus(r.id, 'accepted')
  }, t('planning.requests.placed', { name: short(r.requestedBy) }))
  const decline = (r: EventRequestV2) => run(r.id, async () => {
    const why = reason.trim() || null
    if (window.api.calendarDeclineRequest) await window.api.calendarDeclineRequest(r.id, why)
    else await window.api.calendarSetRequestStatus(r.id, 'declined')
    setDeclining(null)
    setReason('')
  }, t('planning.requests.declined', { name: short(r.requestedBy) }))

  // Audit v2 (07/12): Échap closes the column (not while typing, nor under an open dialog — the dialog takes it).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    // Audit v2: no frame of its own — it sits in the Planning's side panel, which has one (it was a frame in a frame).
    <section className="flex min-h-full flex-col" data-testid="requests-column">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-rule pb-2">
        <h3 className="min-w-0 truncate font-condensed text-lg font-extrabold uppercase text-ink-hi">
          {t('planning.requests.column')} <span className="font-sans text-xs font-normal normal-case text-ink">{requests.length} · {t('planning.requests.oldestFirst')}</span>
        </h3>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="shrink-0 rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-4 w-4" /></button>
      </div>
      {requests.length === 0 ? <p className="text-xs text-ink-low">{t('planning.requests.none')}</p> : (
        <ul className="space-y-3">
          {requests.map((r) => {
            const c = checkRequest(r, events, rules, exceptions, starterIds, short)
            const line = checkLine(c)
            const label = r.kind ? gridKindLabel({ kind: r.kind, oneOnOneKind: r.oneOnOneKind ?? null, match: undefined }, t).full : null
            const accent = (KIND_STYLE[r.kind ?? 'other'] ?? KIND_STYLE.other).accent
            return (
              <li key={r.id} data-request={r.id} className={cn('rounded-lg border p-3', focusId === r.id ? 'border-brand bg-brand/[0.06]' : 'border-rule')}>
                <div className="flex items-center gap-2">
                  <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-rule-strong text-[9px] font-bold text-ink">{short(r.requestedBy).slice(0, 2).toUpperCase()}</span>
                  <b className="min-w-0 truncate text-sm text-ink-hi">{short(r.requestedBy)}</b>
                  {label && <span className="ml-auto shrink-0 whitespace-nowrap rounded border px-1.5 text-[11px] font-semibold" style={{ borderColor: accent, color: accent }}>{label}</span>}
                </div>
                <p className="mt-1.5 text-xs font-bold tabular-nums text-ink-hi">{when(r)}</p>
                {r.eventName && !label && <p className="mt-0.5 truncate text-xs text-ink-hi">{r.eventName}</p>}
                {r.notes && <p className="mt-1 line-clamp-2 text-xs text-ink">« {r.notes} »</p>}
                <p className={cn('mt-1 text-xs font-semibold', line.cls)}>{line.text}</p>
                {declining === r.id ? (
                  <div className="mt-2 space-y-1.5">
                    <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus
                      placeholder={t('planning.requests.declineWhy')} aria-label={t('planning.requests.declineWhy')}
                      className="h-8 w-full rounded-md border border-rule bg-ground px-2 text-xs text-ink-hi outline-none focus:border-brand" />
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => { void decline(r) }}>{t('planning.requests.decline')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setDeclining(null); setReason('') }}>{t('common.cancel')}</Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex gap-1.5">
                    <Button size="sm" className="h-7 px-2.5 text-xs" disabled={busy === r.id || c.kind === 'noSlot'} onClick={() => { void confirm(r) }}>{t('planning.requests.confirm')}</Button>
                    <Button size="sm" variant="outline" className="h-7 border-brand/60 px-2.5 text-xs text-brand" disabled={busy === r.id} onClick={() => onPlace(r)}>{t('planning.requests.edit')}</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" disabled={busy === r.id} onClick={() => setDeclining(r.id)}>{t('planning.requests.decline')}</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-auto pt-4 text-xs text-ink-low">{t('planning.requests.columnFoot')}</p>
    </section>
  )
}
