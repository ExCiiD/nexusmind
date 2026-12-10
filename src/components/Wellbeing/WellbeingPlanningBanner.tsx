import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, HeartPulse } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { collabErrorKey } from '@/lib/collab'
import { cn } from '@/lib/utils'
import type { CalendarEvent } from '@/lib/calendar'
import type { AppNotification } from '@/lib/notifications'
import type { WellbeingEventAlert } from '@/lib/wellbeing'
import { lowSuggestionsToShow, wellbeingSnoozeKey, SNOOZE_MS } from '@/lib/wellbeingBannerCore'

const POLL_MS = 5 * 60_000

const readSnoozes = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(wellbeingSnoozeKey) ?? '{}') as Record<string, number> } catch { return {} } }
const writeSnoozes = (v: Record<string, number>) => { try { localStorage.setItem(wellbeingSnoozeKey, JSON.stringify(v)) } catch { /* private mode */ } }

/**
 * 07/12 (Bien-être : alertes sur le planning), above the week for the staff:
 *   - a low state (2 or less) declared today by a player who shares wellbeing with the group: « {joueur} a {état} faible
 *     déclaré aujourd'hui. Il faudrait peut-être décaler {l'événement} ou baisser le rythme de la semaine. », with
 *     « Ouvrir l'événement » (to move it) and « Plus tard » (4 h);
 *   - a scrim that will be cancelled without the player's answer: « Annulation prévue à HH:MM », with « Garder le scrim ».
* The states shown come from the staff's own notifications, which the server writes only when the player shares.
 */
export function WellbeingPlanningBanner({ groupId, alerts, events, nameOf, onOpenEvent, onChanged }: {
  groupId: string
  alerts: WellbeingEventAlert[]
  events: CalendarEvent[]
  nameOf: (userId: string) => string
  onOpenEvent: (eventId: string) => void
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [notes, setNotes] = useState<AppNotification[]>([])
  const [snoozes, setSnoozes] = useState(readSnoozes)
  const [busy, setBusy] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // The popover closes on a click outside or Escape (like the Planning legend).
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const load = useCallback(async () => {
    const list = await window.api.notificationsList?.().catch(() => [] as AppNotification[]) ?? []
    setNotes(list.filter((n) => n.type === 'wellbeing_low_suggestion'))
  }, [])
  useRealtimeRefresh(['notifications'], load, POLL_MS)

  const low = useMemo(() => lowSuggestionsToShow(notes, groupId, snoozes, Date.now()), [notes, groupId, snoozes])
  const planned = alerts.filter((a) => a.outcome === null && a.autoCancel && !a.keptBy && a.deadlineAt)
  if (!low.length && !planned.length) return null

  const stateList = (states: unknown) => (Array.isArray(states) ? states : [])
    .map((s: { state?: string; value?: number }) => t(`wellbeingAlerts.state.${s.state}`, { defaultValue: s.state ?? '' }))
    .join(t('wellbeingAlerts.and'))
  const titleOf = (id: string) => events.find((e) => e.id === id)?.title
  const time = (iso: string) => new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { weekday: 'long' })

  const snooze = (id: string) => {
    const next = { ...readSnoozes(), [id]: Date.now() + SNOOZE_MS }
    writeSnoozes(next)
    setSnoozes(next)
  }
  const keep = async (a: WellbeingEventAlert) => {
    if (!window.api.wellbeingKeepScrim) return
    setBusy(a.id)
    try {
      await window.api.wellbeingKeepScrim(a.id)
      toast({ title: t('wellbeingAlerts.banner.kept'), variant: 'gold' })
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(null) }
  }

  // Audit v2 B6: ONE compact row (about 36 px) — the most urgent alert, the count, « Voir » — the rest and every action
  // in a popover, so the week keeps its height.
  type Item = { key: string; urgent: boolean; text: string; actions: React.ReactNode }
  const items: Item[] = [
    ...planned.map((a) => ({
      key: `cancel-${a.id}`, urgent: true,
      text: t('wellbeingAlerts.banner.cancelPlanned', { title: titleOf(a.eventId) ?? t('wellbeingAlerts.theScrim'), time: time(a.deadlineAt!), name: nameOf(a.userId) }),
      actions: (<>
        <Button size="sm" className="h-7 text-xs" disabled={busy === a.id} onClick={() => { void keep(a) }}>{t('wellbeingAlerts.banner.keep')}</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setOpen(false); onOpenEvent(a.eventId) }}>{t('wellbeingAlerts.banner.open')}</Button>
      </>),
    })),
    ...low.map((n) => {
      const eventId = typeof n.data.eventId === 'string' ? n.data.eventId : null
      const eventTitle = typeof n.data.eventTitle === 'string' ? n.data.eventTitle : null
      const at = typeof n.data.scheduledAt === 'string' ? n.data.scheduledAt : null
      return {
        key: `low-${n.id}`, urgent: false,
        text: `${t('wellbeingAlerts.banner.low', { name: String(n.data.playerName ?? '?'), states: stateList(n.data.states) })} ${eventTitle && at
          ? t('wellbeingAlerts.banner.lowMoveEvent', { title: eventTitle, day: day(at) })
          : t('wellbeingAlerts.banner.lowLighten')}`,
        actions: (<>
          {eventId && <Button size="sm" className="h-7 text-xs" onClick={() => { setOpen(false); onOpenEvent(eventId) }}>{t('wellbeingAlerts.banner.openToMove')}</Button>}
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => snooze(n.id)}>{t('wellbeingAlerts.banner.later')}</Button>
        </>),
      }
    }),
  ]
  const first = items[0]
  const Icon = first.urgent ? AlertTriangle : HeartPulse
  return (
    <div ref={box} className="relative" data-testid="wellbeing-banner">
      <div className={cn('flex h-9 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-sm',
        first.urgent ? 'border-fatale/60 bg-fatale/[0.08]' : 'border-brand/60 bg-brand/[0.06]')}>
        <Icon className={cn('h-4 w-4 shrink-0', first.urgent ? 'text-fatale' : 'text-brand')} aria-hidden />
        <span className="shrink-0 font-semibold text-ink-hi">{t('wellbeingAlerts.banner.title', { count: items.length })}</span>
        <span className="min-w-0 flex-1 truncate text-ink" title={first.text}>{first.text}</span>
        <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {t('wellbeingAlerts.banner.see')}
        </Button>
      </div>
      {open && (
        <div role="dialog" aria-label={t('wellbeingAlerts.banner.title', { count: items.length })} data-testid="wellbeing-banner-popover"
          className="absolute right-0 top-full z-popover mt-1.5 w-[min(560px,calc(100vw-2rem))] space-y-2 rounded-lg border border-rule bg-raised p-3 shadow-xl">
          {items.map((it) => (
            <div key={it.key} className="space-y-1.5 border-b border-rule pb-2 last:border-b-0 last:pb-0">
              <p className="flex items-start gap-2 text-sm text-ink">
                {it.urgent ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-fatale" aria-hidden /> : <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />}
                <span>{it.text}</span>
              </p>
              <div className="flex justify-end gap-1.5">{it.actions}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
