import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Megaphone, X } from 'lucide-react'
import { useCollab } from '@/hooks/useCollab'
import { undismissedFor } from '@/lib/announcementsCore'
import type { Announcement, AnnouncementDismissal } from '@/lib/announcements'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'

/** Task I: every 10 min while visible, plus on focus; paused when hidden (useVisiblePolling). */
const POLL_MS = 600_000
const MAX_VISIBLE = 5

async function fetchGroupAnnouncements(groupId: string): Promise<[string, Announcement[]]> {
  try { return [groupId, await window.api.announcementsList(groupId)] }
  catch { return [groupId, []] }
}

type Visible = Announcement & { groupName: string }

/**
 * Phase 2 (Planning rework, docs/PLAN_GESTION_EQUIPE.md §9): a persistent
 * bubble per undismissed announcement, mounted once at the app-shell level
 * (App.tsx / WebLayout.tsx) so it's visible from anywhere, not just the
 * Planning tab.
 *
 * Three failure modes this is deliberately built against:
 *   1. Never re-stack a duplicate on a poll tick — a bubble's only "hide"
 *      signal is dismissal (server-persisted `announcement_dismissals` +
 *      an optimistic local set to close the gap before the next poll
 *      round-trips), never a local "already shown this session" flag that
 *      a remount could forget. The list is also deduplicated by id, so one
 *      announcement read through two groups shows once (review v2, V-9).
 *   2. Dismissal survives app restarts — same write-through-to-server
 *      pattern as any other table write, read back on every load.
 *   3. Never blocks interactive UI — fixed corner stack, the container is
 *      `pointer-events-none` so only the cards themselves (which opt back
 *      into `pointer-events-auto`) can be clicked.
 *
 * On a phone (review v2, V-10) nothing opens by itself: a one-line pill above the tab bar names the newest
 * announcement, and a tap opens them all in a bottom sheet.
 */
export function AnnouncementBubbleStack() {
  const { t, i18n } = useTranslation()
  const { available, groups, myUserId } = useCollab()
  const [byGroup, setByGroup] = useState<Map<string, Announcement[]>>(new Map())
  const [dismissals, setDismissals] = useState<AnnouncementDismissal[]>([])
  const [dismissedLocally, setDismissedLocally] = useState<Set<string>>(new Set())
  const [sheetOpen, setSheetOpen] = useState(false)

  const load = useCallback(async () => {
    if (!available || groups.length === 0) return
    const [lists, myDismissals] = await Promise.all([
      Promise.all(groups.map((g) => fetchGroupAnnouncements(g.id))),
      window.api.announcementsListMyDismissals().catch(() => []),
    ])
    setByGroup(new Map(lists))
    setDismissals(myDismissals ?? [])
  }, [available, groups])

  // Realtime: a new or edited announcement reloads; the 10 min poll only while Realtime is not live.
  useRealtimeRefresh(['announcements'], load, POLL_MS, { enabled: available && groups.length > 0 })

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const seen = new Set<string>()
  const visible: Visible[] = !available || !myUserId ? [] : groups.flatMap((g) => {
    const items = byGroup.get(g.id) ?? []
    return undismissedFor(items, dismissals, myUserId)
      .filter((a) => !dismissedLocally.has(a.id))
      .map((a) => ({ ...a, groupName: g.name }))
  }).filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true))).slice(0, MAX_VISIBLE)

  useEffect(() => { if (visible.length === 0) setSheetOpen(false) }, [visible.length])

  if (visible.length === 0) return null

  const dismiss = (id: string) => {
    setDismissedLocally((prev) => new Set(prev).add(id))
    window.api.announcementsDismiss(id).catch(() => {})
  }
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })

  const card = (a: Visible) => (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        {groups.length > 1 && <p className="truncate text-xs font-medium text-ink-low">{a.groupName}</p>}
        <p className="text-sm font-semibold text-ink-hi">{a.title}</p>
        <p className="mt-0.5 whitespace-pre-wrap text-[13px] text-ink">{a.body}</p>
        <p className="mt-1 text-xs text-ink-low">{when(a.createdAt)}</p>
      </div>
      <button type="button" onClick={() => dismiss(a.id)} aria-label={t('announcements.dismissOne', { title: a.title })}
        className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )

  const first = visible[0]
  return (
    <>
      {/* Desktop and tablet: the corner stack. */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-40 hidden w-80 flex-col gap-2 md:flex" data-testid="announcement-stack">
        {visible.map((a) => (
          <div key={a.id} className="pointer-events-auto rounded-lg border border-rule-strong bg-surface p-3 shadow-menu">{card(a)}</div>
        ))}
      </div>

      {/* Phone: one line above the tab bar; the sheet opens on a tap only. */}
      <button type="button" onClick={() => setSheetOpen(true)} aria-haspopup="dialog" aria-expanded={sheetOpen}
        className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-4 right-4 z-30 flex min-h-10 items-center gap-2 rounded-full border border-rule-strong bg-surface px-4 text-left shadow-menu md:hidden"
        data-testid="announcement-pill">
        <Megaphone className="h-4 w-4 shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink-hi">{first.title}</span>
        {visible.length > 1 && <span className="shrink-0 text-xs font-medium text-ink-low">+{visible.length - 1}</span>}
      </button>
      {sheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden" data-testid="announcement-sheet">
          <button type="button" aria-label={t('announcements.closeSheet')} className="absolute inset-0 bg-black/60" onClick={() => setSheetOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label={t('announcements.sheetTitle')}
            className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-xl border-t border-rule bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 shadow-menu">
            <div className="flex items-center justify-between py-2">
              <span className="text-base font-semibold text-ink-hi">{t('announcements.sheetTitle')}</span>
              <button type="button" onClick={() => setSheetOpen(false)} aria-label={t('announcements.closeSheet')}
                className="-mr-2 flex h-10 w-10 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <ul className="divide-y divide-rule">
              {visible.map((a) => <li key={a.id} className="py-3">{card(a)}</li>)}
            </ul>
          </div>
        </div>
      )}
    </>
  )
}
