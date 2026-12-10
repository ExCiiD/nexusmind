import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { computeMoodDeclineAlert } from '@/lib/wellbeingCore'
import { playsInGroup } from '@/lib/permissions'
import type { Group } from '@/lib/collab'
import type { Task } from '@/lib/teamOps'
import type { WellbeingCheckin } from '@/lib/wellbeing'
import type { TrialCandidate } from '@/lib/trials'
import type { TabSignal } from '@/components/team/TeamSection'

/**
 * Refonte Management + Planning (05/12, DECISIONS: « prend trop de place pour rien, il y a des doublons »): the
 * cockpit's five tiles are gone; what they said now marks the tabs, subtly — Planning a dot when an event is coming
 * this week (red when players are missing), Tâches the open tasks (red when some are late), Bien-être the players whose
 * mood is going down, Essais the trials running. Same reads (and cache keys) as the tabs, so opening one costs nothing.
 * Audit v2 (07/12): the Planning left Management (06/12): its « next event » signal (two reads) is no longer computed.
 */
export function useManagementSignals(group: Group | null, show: { enabled: boolean; wellbeing: boolean; trials: boolean }): Partial<Record<string, TabSignal>> {
  const { t } = useTranslation()
  const on = show.enabled && !!group
  const gid = group?.id ?? ''
  const playerIds = (group?.members ?? []).filter(playsInGroup).map((m) => m.userId).sort().join(',')

  const tasks = useCachedResource<Task[]>(on ? groupKey(gid, 'tasks') : null, () => window.api.tasksList(gid)).data ?? null
  const wellbeing = useCachedResource<WellbeingCheckin[]>(on && show.wellbeing ? groupKey(gid, `wellbeing:${playerIds}`) : null,
    () => window.api.wellbeingListForGroup(playerIds ? playerIds.split(',') : [])).data ?? null
  const trials = useCachedQuery<TrialCandidate[] | null>(on && show.trials ? `mgmt:trials:${gid}` : null, async () => (window.api.trialsList ? await window.api.trialsList(gid).catch(() => []) : null)).data ?? null

  const declining = useMemo(() => {
    if (!wellbeing) return 0
    const by = new Map<string, WellbeingCheckin[]>()
    for (const r of wellbeing) by.set(r.userId, [...(by.get(r.userId) ?? []), r])
    return [...by.values()].filter((rows) => computeMoodDeclineAlert(rows)).length
  }, [wellbeing])

  if (!on) return {}
  const out: Partial<Record<string, TabSignal>> = {}
  const today = new Date().toISOString().slice(0, 10)
  const open = (tasks ?? []).filter((x) => x.status !== 'done')
  const late = open.filter((x) => x.dueDate && x.dueDate.slice(0, 10) < today)
  if (open.length) {
    out.teamOps = { tone: late.length ? 'alert' : 'info', count: open.length,
      title: `${t('mgmt.signals.tasks', { count: open.length })}${late.length ? ` · ${t('mgmt.cockpit.late', { count: late.length })}` : ''}` }
  }
  if (show.wellbeing && declining) out.wellbeing = { tone: 'alert', count: declining, title: t('mgmt.cockpit.moodDown', { count: declining }) }
  const running = trials ? trials.filter((c) => c.status === 'invited' || c.status === 'trialing').length : 0
  if (show.trials && running) out.trials = { tone: 'info', count: running, title: t('mgmt.cockpit.trialsRunning', { count: running }) }
  return out
}
