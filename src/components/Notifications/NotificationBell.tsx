import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useCollab } from '@/hooks/useCollab'
import { Bell, ExternalLink } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { AppNotification } from '@/lib/notifications'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { useToast } from '@/hooks/useToast'

/** Task I: every 2 min while visible, plus on focus; paused when hidden (useVisiblePolling). */
const POLL_MS = 120_000

/** Routes that exist on the desktop app; anything else (e.g. `/scrims`, web-only) opens the web app instead. */
const DESKTOP_ROUTES = ['/review', '/session', '/coaching', '/management', '/planning', '/settings']

/**
 * Server notifications still link to '/coaching' (set by the database
 * triggers). Since the section was split, part of them belong to Management or, since 06/12, to the Planning page:
 * open the page and tab that holds what they talk about.
 */
const COACHING_LINK_BY_TYPE: Partial<Record<AppNotification['type'], string>> = {
  calendar_event_request: '/planning',
  event_declined: '/planning',
  event_confirmed: '/planning',
  // Lot 25: the staff placed or declined my request.
  event_request_accepted: '/planning',
  event_request_declined: '/planning',
  // Lot 26: a tournament's weekly reminder and a match result to give.
  tournament_week_reminder: '/planning?tab=tournois',
  tournament_result_question: '/planning',
  task_assigned: '/management?tab=teamOps',
  wellbeing_alert: '/management?tab=wellbeing',
  weekly_load_alert: '/management?tab=wellbeing',
  objective_assigned: '/management?tab=overview',
  objective_overdue: '/management?tab=overview',
  player_inactive: '/coaching?tab=players',
  dev_plan_period_ending: '/coaching?tab=players',
}

export function linkOf(n: AppNotification): string | null {
  // Lot 26: the result question opens on its match.
  if (n.type === 'tournament_result_question' && typeof (n.data as Record<string, unknown> | null)?.matchId === 'string' && /^[0-9a-f-]{36}$/.test((n.data as Record<string, string>).matchId)) {
    return `/planning?tournamentResult=${(n.data as Record<string, string>).matchId}`
  }
  // 12/12: « Compte relié par le staff » opens my accounts (Paramètres on the desktop, Compte on the web).
  if (n.type === 'staff_account_linked') return window.api.cloudOpenWeb ? '/settings?section=comptes' : '/account'
  // 07/12: the week's tournament reminder opens the Planning's « Tournois » tab, whatever link the server stored.
  if (n.type === 'tournament_week_reminder') return '/planning?tab=tournois'
  // 07/12: a wellbeing alert opens its event in the Planning.
  if (n.type.startsWith('wellbeing_') && n.type !== 'wellbeing_alert') {
    const ev = (n.data as Record<string, unknown> | null)?.eventId
    return typeof ev === 'string' && /^[0-9a-f-]{36}$/.test(ev) ? `/planning?event=${ev}` : '/planning'
  }
  if (n.link === '/coaching') return COACHING_LINK_BY_TYPE[n.type] ?? n.link
  return n.link
}

/** `data` stores raw values (ISO dates, ids); format the ones shown in text before interpolating. */
export function renderParams(data: Record<string, unknown>, locale: string, roleName: (r: string) => string, none: string): Record<string, unknown> {
  const out = { ...data }
  // #39 (staff_roles_changed, member_staff_roles_changed): role lists as words ("Coach, Analyst").
  const list = (v: unknown): string => {
    const names = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(roleName) : []
    return names.length === 0 ? none : names.join(', ')
  }
  if ('roles' in out) out.rolesText = list(out.roles)
  if ('added' in out) out.addedText = list(out.added)
  if ('removed' in out) out.removedText = list(out.removed)
  // 07/12: wellbeing states named to the staff (only when the player shares), e.g. « humeur (0) ».
  if (Array.isArray(out.states)) {
    out.statesText = (out.states as Array<{ state?: unknown; value?: unknown }>)
      .map((s) => `${roleName(`wellbeing:${String(s.state)}`)} (${String(s.value)})`).join(', ')
  }
  for (const k of ['cancelAt', 'deadlineAt'] as const) {
    if (typeof out[k] === 'string') {
      const d = new Date(out[k] as string)
      if (!Number.isNaN(d.getTime())) out[`${k}Text`] = d.toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    }
  }
  if (typeof out.scheduledAt === 'string') {
    const d = new Date(out.scheduledAt)
    if (!Number.isNaN(d.getTime())) out.scheduledAt = d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
  }
  // An absence may come with its reason (event_declined).
  const [open, close] = locale.startsWith('fr') ? ['« ', ' »'] : ['“', '”']
  out.noteSuffix = typeof out.note === 'string' && out.note ? ` — ${open}${out.note}${close}` : ''
  return out
}

/** Notifications grouped by day: today, yesterday, this week, older (newest first inside each). */
function dayGroups(items: AppNotification[]): Array<{ key: 'today' | 'yesterday' | 'week' | 'older'; items: AppNotification[] }> {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const today = startOfDay(new Date())
  const DAY = 86_400_000
  const keyOf = (n: AppNotification): 'today' | 'yesterday' | 'week' | 'older' => { const d = startOfDay(new Date(n.createdAt)); return d >= today ? 'today' : d >= today - DAY ? 'yesterday' : d >= today - 6 * DAY ? 'week' : 'older' }
  const order = ['today', 'yesterday', 'week', 'older'] as const
  return order.map((key) => ({ key, items: items.filter((n) => keyOf(n) === key) })).filter((g) => g.items.length > 0)
}

export function canNavigateHere(link: string): boolean {
  if (!window.api.cloudOpenWeb) return true // we are the web app: every link is one of our own routes
  return DESKTOP_ROUTES.some((r) => link === r || link.startsWith(`${r}?`) || link.startsWith(`${r}#`))
}

/**
 * W5 notifications. Polling (not Realtime) to match the rest of the app's
 * sync model (SyncIndicator polls too) — one new table/trigger surface is
 * enough risk for this pass; Realtime push is a clean follow-up.
 */
export function NotificationBell() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [unread, setUnread] = useState(0)
  const [busy, setBusy] = useState(false)
  // 12/12 (comptes reliés par le staff): « Refuser » right in the notification, confirmed by a second click.
  const { toast } = useToast()
  const [refuseAsk, setRefuseAsk] = useState<string | null>(null)
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set())
  const refuse = async (n: AppNotification) => {
    const linkId = typeof (n.data as Record<string, unknown> | null)?.linkId === 'string' ? (n.data as Record<string, string>).linkId : null
    const call = (window.api as { staffLinkRefuse?: (id: string) => Promise<{ ok: boolean; error?: string }> }).staffLinkRefuse
    if (!linkId || !call) return
    const r = await call(linkId).catch(() => ({ ok: false, error: 'generic' }))
    setRefuseAsk(null)
    if (r.ok || r.error === 'NOT_FOUND') {
      setRefused((prev) => new Set(prev).add(n.id))
      if (!n.read) { window.api.notificationsMarkRead?.(n.id).catch(() => {}); setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null); setUnread((u) => Math.max(0, u - 1)) }
      toast({ title: t(r.ok ? 'staffLinks.mine.refused' : 'staffLinks.notif.gone') })
    } else toast({ title: t(`staffLinks.errors.${r.error ?? 'generic'}`, { defaultValue: t('staffLinks.errors.generic') }), variant: 'destructive' })
  }
  // Nothing to show when there is no signed-in cloud account (local-only use,
  // or the login screen itself) — same gate as CloudAccountCard / SyncIndicator.
  // Signed in: from the shared collab store (useCollab already follows sign-in / sign-out), not a cloudStatus of its own.
  const { available: signedIn } = useCollab()

  const refreshCount = useCallback(() => {
    window.api.notificationsUnreadCount?.().then(setUnread).catch(() => {})
  }, [])

  // Realtime (docs/contracts/realtime.md): a new notification refreshes the count; the 2 min poll stays while
  // Realtime is not live (before the publication migration), 15 min once it is.
  useRealtimeRefresh(['notifications'], refreshCount, POLL_MS, { enabled: signedIn })

  const openPanel = async () => {
    setOpen(true)
    setItems(null)
    try {
      setItems(await window.api.notificationsList())
    } catch {
      setItems([])
    }
  }

  const markAllRead = async () => {
    setBusy(true)
    try {
      await window.api.notificationsMarkAllRead?.()
      setItems((prev) => prev?.map((n) => ({ ...n, read: true })) ?? null)
      setUnread(0)
    } finally {
      setBusy(false)
    }
  }

  const click = async (n: AppNotification) => {
    if (!n.read) {
      window.api.notificationsMarkRead?.(n.id).catch(() => {})
      setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null)
      setUnread((u) => Math.max(0, u - 1))
    }
    setOpen(false)
    const link = linkOf(n)
    if (!link) return
    if (canNavigateHere(link)) navigate(link)
    else await window.api.cloudOpenWeb?.()
  }

  if (!signedIn) return null

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        title={t('notifications.title')}
        aria-label={unread > 0 ? t('notifications.bellLabel', { count: unread }) : t('notifications.title')}
        className="app-no-drag relative rounded-md p-1.5 text-ink-low transition-colors duration-1 hover:bg-raised hover:text-ink-hi"
      >
        <Bell className="h-3.5 w-3.5" aria-hidden />
        {unread > 0 && (
          <span aria-hidden className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-fatale px-0.5 text-[10px] font-bold leading-none text-ground">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* A panel on the right, over the page dimmed (refonte v2, mock-up 17). */}
        <DialogContent className="!fixed !left-auto !right-0 !top-9 flex h-[calc(100vh-2.25rem)] max-h-[calc(100vh-2.25rem)] w-[420px] max-w-full !translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-r-0 border-l border-rule bg-surface p-0 sm:rounded-none">
          <DialogHeader className="shrink-0 px-6 pb-3 pt-5">
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="t-section">{t('notifications.title')}</DialogTitle>
              {items && items.some((n) => !n.read) && (
                <button type="button" disabled={busy} onClick={markAllRead} className="text-sm font-semibold text-brand hover:underline disabled:text-field">{t('notifications.markAllRead')}</button>
              )}
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6">
            {items === null ? (
              <p className="py-6 text-sm text-ink-low" role="status">{t('common.loading')}</p>
            ) : items.length === 0 ? (
              <p className="py-6 text-sm text-ink-low">{t('notifications.empty')}</p>
            ) : (
              dayGroups(items).map((g) => (
                <section key={g.key} aria-label={t(`notifications.day.${g.key}`)} className="mb-5">
                  <h3 className="mb-1 text-xs font-medium text-ink-low">{t(`notifications.day.${g.key}`)}</h3>
                  <ul>
                    {g.items.map((n) => {
                      const external = n.link ? !canNavigateHere(linkOf(n) ?? n.link) : false
                      const params = renderParams(n.data, i18n.language, (r) => (r.startsWith('wellbeing:') ? t(`wellbeingAlerts.state.${r.slice(10)}`, { defaultValue: r.slice(10) }) : t(`coaching.roles.${r}`, { defaultValue: r })), t('notifications.rolesNone'))
                      return (
                        <li key={n.id} className="border-t border-rule">
                          <button type="button" onClick={() => click(n)} className="flex w-full items-start gap-3 py-3 text-left transition-colors duration-1 hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                            <span aria-hidden className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                            <span className="min-w-0 flex-1">
                              <span className={cn('block text-sm', n.read ? 'text-ink' : 'font-semibold text-ink-hi')}>{t(`notifications.types.${n.type}.title`, params)}</span>
                              <span className="block text-sm text-ink">{t(`notifications.types.${n.type}.body`, params)}</span>
                              <span className="mt-0.5 block text-xs text-ink-low">{new Date(n.createdAt).toLocaleString(i18n.language, g.key === 'today' || g.key === 'yesterday' ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' })}</span>
                            </span>
                            {external && <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />}
                          </button>
                          {n.type === 'staff_account_linked' && (
                            <div className="flex items-center gap-2 pb-3 pl-5">
                              {refused.has(n.id) ? <span className="text-xs text-ink-low">{t('staffLinks.notif.done')}</span> : refuseAsk === n.id ? <>
                                <span className="text-xs text-ink">{t('staffLinks.notif.confirm')}</span>
                                <button type="button" onClick={() => { void refuse(n) }} className="rounded-md border border-grave/60 px-2 py-1 text-xs font-semibold text-grave hover:bg-grave/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('staffLinks.mine.confirm')}</button>
                                <button type="button" onClick={() => setRefuseAsk(null)} className="rounded-md px-2 py-1 text-xs text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('common.cancel')}</button>
                              </> : (
                                <button type="button" onClick={() => setRefuseAsk(n.id)} className="rounded-md border border-rule-strong px-2 py-1 text-xs font-semibold text-ink hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('staffLinks.notif.refuse')}</button>
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
          <div className="shrink-0 border-t border-rule px-6 py-3">
            <button type="button" onClick={() => { setOpen(false); navigate(window.api.cloudOpenWeb ? '/settings?section=notifications' : '/account') }} className="text-sm text-ink hover:text-ink-hi hover:underline">{t('notifications.settingsLink')}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
