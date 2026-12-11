import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Task } from '@/lib/teamOps'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { groupKey } from '@/lib/groupQueries'
import { useTeamSection } from '@/components/team/TeamSection'

/**
 * Revue UX (DECISIONS 11/12, « Mon coach » seule porte): what the staff asks of me right now — the open objectives
 * assigned to me (every group) and the open tasks assigned to me in the active group. The sidebar's « N du coach »
 * badge and the one-line summaries (Mon espace) count the same thing as Mon plan › Mon coach lists.
 * The tasks share the cache of Management › Tâches and Mon espace (groupKey(…, 'tasks')).
 */
export function useCoachAsks(): { objectives: number; tasks: Task[]; total: number } {
  const { available, group, myUserId } = useTeamSection()
  const [objectives, setObjectives] = useState(0)
  const load = useCallback(async () => {
    if (!available) { setObjectives(0); return }
    const list = await window.api.collabListAssignments?.(undefined, true).catch(() => [])
    setObjectives((list ?? []).length)
  }, [available])
  useEffect(() => { void load() }, [load])
  useSharedDataRefresh(['coaching'], load, { enabled: available })
  const tasksQ = useCachedResource<Task[]>(group ? groupKey(group.id, 'tasks') : null, () => window.api.tasksList(group!.id))
  const tasks = useMemo(() => (tasksQ.data ?? []).filter((x) => x.assigneeId === myUserId && x.status !== 'done'), [tasksQ.data, myUserId])
  return { objectives, tasks, total: objectives + tasks.length }
}
