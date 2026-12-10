import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Inbox, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { AppNotification } from '@/lib/notifications'
import { canNavigateHere, linkOf, renderParams } from './NotificationBell'

/**
 * Final check 10/12 (F6, Paramètres › Notifications at 1920: 600 px of background under the preferences): what Ascend
 * actually sent you lately, the bell's list, so the types to mute are picked from real notifications. A click opens it,
 * like in the bell. The list scrolls inside the card when the panel is shorter than it.
 */
export function RecentNotificationsCard({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [items, setItems] = useState<AppNotification[] | null>(null)

  useEffect(() => {
    let alive = true
    Promise.resolve(window.api.notificationsList?.() ?? [])
      .then((l) => { if (alive) setItems(l) })
      .catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [])

  const open = async (n: AppNotification) => {
    if (!n.read) {
      window.api.notificationsMarkRead?.(n.id).catch(() => {})
      setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null)
    }
    const link = linkOf(n)
    if (!link) return
    if (canNavigateHere(link)) navigate(link)
    else await window.api.cloudOpenWeb?.()
  }

  return (
    <Card className={cn('flex min-h-0 flex-col', className)}>
      <CardHeader className="shrink-0">
        <CardTitle className="flex items-center gap-2">
          <Inbox className="h-5 w-5 text-hextech-gold" aria-hidden />{t('notificationPrefs.recent.title')}
        </CardTitle>
        <CardDescription>{t('notificationPrefs.recent.desc')}</CardDescription>
      </CardHeader>
      <CardContent className="relative min-h-0 flex-1 overflow-y-auto">
        {items === null ? (
          <Loader2 className="h-4 w-4 animate-spin text-ink-low" aria-hidden />
        ) : items.length === 0 ? (
          <p className="text-sm text-ink-low">{t('notifications.empty')}</p>
        ) : (
          <ul className="grid gap-x-6 xl:grid-cols-2">
            {items.map((n) => {
              const params = renderParams(n.data, i18n.language, (r) => (r.startsWith('wellbeing:') ? t(`wellbeingAlerts.state.${r.slice(10)}`, { defaultValue: r.slice(10) }) : t(`coaching.roles.${r}`, { defaultValue: r })), t('notifications.rolesNone'))
              const external = n.link ? !canNavigateHere(linkOf(n) ?? n.link) : false
              return (
                <li key={n.id} className="border-t border-rule">
                  <button type="button" onClick={() => { void open(n) }}
                    className="flex w-full items-start gap-3 px-1 py-2.5 text-left transition-colors duration-1 hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    <span aria-hidden className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm', n.read ? 'text-ink' : 'font-semibold text-ink-hi')}>{t(`notifications.types.${n.type}.title`, params)}</span>
                      <span className="block truncate text-xs text-ink">{t(`notifications.types.${n.type}.body`, params)}</span>
                    </span>
                    <span className="shrink-0 pt-0.5 text-xs tabular-nums text-ink-low">{new Date(n.createdAt).toLocaleString(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    {external && <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
