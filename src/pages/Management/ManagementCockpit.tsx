import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, HeartPulse, ListTodo, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { computeMoodDeclineAlert } from '@/lib/wellbeingCore'
import { playsInGroup } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { Task } from '@/lib/teamOps'
import type { WellbeingCheckin } from '@/lib/wellbeing'
import type { TrialCandidate } from '@/lib/trials'
import type { MyNextEvent } from '@/lib/myTeam'
import type { NextScrimAvailability } from '@/lib/dashboardExtrasCore'

type TabId = 'planning' | 'wellbeing' | 'teamOps' | 'trials' | 'groups'

/** « dans 3 h », « demain », « dans 4 jours » (the locale's own words). */
function relativeIn(iso: string, lang: string): string {
  const min = Math.round((Date.parse(iso) - Date.now()) / 60_000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (Math.abs(min) < 60) return rtf.format(min, 'minute')
  if (Math.abs(min) < 36 * 60) return rtf.format(Math.round(min / 60), 'hour')
  return rtf.format(Math.round(min / 1440), 'day')
}

/**
 * Management › the cockpit (02/12, user: « plus fancy, donner envie aux managers, leur faciliter la tâche »): what needs
 * the staff now, one tile each, a click opens its tab — the next event and who is available, the open and late tasks,
 * the players whose mood is going down, the trials running, the roster. Same reads (and cache keys) as the tabs, so
 * opening a tab afterwards costs nothing.
 */
export function ManagementCockpit({ group, onTab, show }: { group: Group; onTab: (tab: TabId) => void; show: { wellbeing: boolean; trials: boolean } }) {
  const { t, i18n } = useTranslation()
  const players = (group.members ?? []).filter(playsInGroup)
  const playerIds = players.map((m) => m.userId).sort().join(',')

  const next = useCachedQuery<MyNextEvent | null>('mgmt:next-event', async () => (window.api.myNextEvent ? await window.api.myNextEvent().catch(() => null) : null)).data ?? null
  const scrim = useCachedQuery<NextScrimAvailability | null>(`mgmt:next-scrim:${group.id}`, async () => (window.api.dashboardNextScrim ? await window.api.dashboardNextScrim(group.id).catch(() => null) : null)).data ?? null
  const tasks = useCachedResource<Task[]>(groupKey(group.id, 'tasks'), () => window.api.tasksList(group.id)).data ?? null
  const wellbeing = useCachedResource<WellbeingCheckin[]>(show.wellbeing ? groupKey(group.id, `wellbeing:${playerIds}`) : null,
    () => window.api.wellbeingListForGroup(playerIds ? playerIds.split(',') : [])).data ?? null
  const trials = useCachedQuery<TrialCandidate[] | null>(show.trials ? `mgmt:trials:${group.id}` : null, async () => (window.api.trialsList ? await window.api.trialsList(group.id).catch(() => []) : null)).data ?? null

  const today = new Date().toISOString().slice(0, 10)
  const open = (tasks ?? []).filter((x) => x.status !== 'done')
  const late = open.filter((x) => x.dueDate && x.dueDate.slice(0, 10) < today)
  const declining = useMemo(() => {
    if (!wellbeing) return null
    const by = new Map<string, WellbeingCheckin[]>()
    for (const r of wellbeing) by.set(r.userId, [...(by.get(r.userId) ?? []), r])
    return [...by.values()].filter((rows) => computeMoodDeclineAlert(rows)).length
  }, [wellbeing])
  const running = trials ? trials.filter((c) => c.status === 'invited' || c.status === 'trialing').length : null
  const event = scrim ? { title: scrim.event.opponentName ? t('mgmt.cockpit.vs', { name: scrim.event.opponentName }) : scrim.event.title, at: scrim.event.startsAt } : next ? { title: next.title, at: next.startsAt } : null

  const tiles: Array<{ id: TabId; icon: LucideIcon; label: string; value: string; sub: string; tone?: 'alert' | 'good' }> = [
    {
      id: 'planning', icon: CalendarDays, label: t('mgmt.cockpit.next'),
      value: event ? relativeIn(event.at, i18n.language) : '—',
      sub: event ? [event.title, scrim ? t('mgmt.cockpit.available', { available: scrim.available, total: scrim.total }) : null].filter(Boolean).join(' · ') : t('mgmt.cockpit.noEvent'),
      tone: scrim && scrim.available < scrim.total ? 'alert' : undefined,
    },
    {
      id: 'teamOps', icon: ListTodo, label: t('mgmt.cockpit.tasks'),
      value: tasks ? String(open.length) : '…',
      sub: tasks ? (late.length ? t('mgmt.cockpit.late', { count: late.length }) : open.length ? t('mgmt.cockpit.onTime') : t('mgmt.cockpit.allDone')) : '',
      tone: late.length ? 'alert' : tasks && open.length === 0 ? 'good' : undefined,
    },
    ...(show.wellbeing ? [{
      id: 'wellbeing' as const, icon: HeartPulse, label: t('mgmt.cockpit.wellbeing'),
      value: declining == null ? '…' : String(declining),
      sub: declining == null ? '' : declining ? t('mgmt.cockpit.moodDown', { count: declining }) : t('mgmt.cockpit.moodOk'),
      tone: declining ? 'alert' as const : declining === 0 ? 'good' as const : undefined,
    }] : []),
    ...(show.trials ? [{
      id: 'trials' as const, icon: UserPlus, label: t('mgmt.cockpit.trials'),
      value: running == null ? '…' : String(running),
      sub: running == null ? '' : running ? t('mgmt.cockpit.trialsRunning', { count: running }) : t('mgmt.cockpit.noTrial'),
    }] : []),
    {
      id: 'groups', icon: Users, label: t('mgmt.cockpit.roster'),
      value: String(players.length),
      sub: t('mgmt.cockpit.members', { count: group.members?.length ?? 0 }),
    },
  ]

  return (
    <ul className="mg-cockpit grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5 max-xl:gap-2" aria-label={t('mgmt.cockpit.label')}>
      {tiles.map(({ id, icon: Icon, label, value, sub, tone }) => (
        <li key={id}>
          <button type="button" onClick={() => onTab(id)} className={cn('mg-tile group flex h-full w-full flex-col gap-0.5 px-3.5 py-2 text-left', tone === 'alert' && 'mg-tile-alert', tone === 'good' && 'mg-tile-good')}>
            <span className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-ink-low">
              <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--series-gold)]" aria-hidden /><span className="truncate">{label}</span>
            </span>
            <span className="mg-num truncate text-[22px] font-extrabold leading-none text-ink-hi">{value}</span>
            <span className={cn('truncate text-[12.5px] leading-snug', tone === 'alert' ? 'text-grave' : tone === 'good' ? 'text-win' : 'text-ink-low')}>{sub}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
