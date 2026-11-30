import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckSquare, ListTodo, Loader2, Plus, Square, Trash2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import { isLegacyStaff } from '@/lib/permissions'
import type { Task } from '@/lib/teamOps'
import type { NameOf } from '@/hooks/useCollab'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTasks } from '@/lib/groupQueries'
const NO_TASKS: Task[] = []

interface Props { groups: Group[]; myUserId: string; nameOf: NameOf }

/** E7 (docs/PLAN_GESTION_EQUIPE.md): assignable to-do tasks, shared
 *  desktop/web. Announcements moved into Planning in Phase 2 of the
 *  Planning rework (§9) — see AnnouncementBubbleStack.tsx. */
export function TeamOpsSection({ groups, myUserId, nameOf }: Props) {
  const { t } = useTranslation()
  const groupId = groups[0]?.id ?? null
  const group = groups.find((g) => g.id === groupId)
  const isStaff = !!group && isLegacyStaff(group.myRole, group.myStaffRoles)

  if (groups.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ListTodo className="h-5 w-5 text-hextech-gold" />{t('teamOps.title', { defaultValue: 'Tasks' })}
          </CardTitle>
        </div>
        <CardDescription>{t('teamOps.desc', { defaultValue: "Assignable to-do tasks for the group." })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {groupId && <TasksPanel groupId={groupId} isStaff={isStaff} myUserId={myUserId} nameOf={nameOf} members={group?.members ?? []} />}
      </CardContent>
    </Card>
  )
}

function TasksPanel({ groupId, isStaff, myUserId, nameOf, members }: {
  groupId: string; isStaff: boolean; myUserId: string; nameOf: NameOf; members: Group['members']
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [title, setTitle] = useState('')
  const [assignees, setAssignees] = useState<string[]>([])
  const [due, setDue] = useState('')
  const [creating, setCreating] = useState(false)

  // Perf gain 3: the group's tasks, cached per group (shared with My space). A change here refetches every copy.
  const tasksQ = useCachedResource<Task[]>(groupKey(groupId, 'tasks'), () => window.api.tasksList(groupId))
  const items: Task[] | null = tasksQ.data ?? (tasksQ.failed ? NO_TASKS : null)
  const tasksError = tasksQ.error
  useEffect(() => { if (tasksError) toast({ title: t(collabErrorKey(tasksError)), variant: 'destructive' }) }, [tasksError]) // eslint-disable-line react-hooks/exhaustive-deps
  const reloadTasks = tasksQ.load
  const load = useCallback(async () => { invalidateGroupTasks(groupId); await reloadTasks() }, [groupId, reloadTasks])

  const create = async () => {
    if (!title.trim()) return
    setCreating(true)
    try {
      // One task per person: each ticks their own. No one picked = one unassigned task.
      const targets: Array<string | null> = assignees.length ? assignees : [null]
      for (const id of targets) await window.api.tasksCreate(groupId, { title: title.trim(), assigneeId: id, dueDate: due || null })
      setTitle(''); setAssignees([]); setDue('')
      await load()
    } catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
    finally { setCreating(false) }
  }

  const toggleStatus = async (tsk: Task) => {
    try { await window.api.tasksSetStatus(tsk.id, tsk.status === 'done' ? 'open' : 'done'); await load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }
  const remove = async (id: string) => {
    try { await window.api.tasksDelete(id); await load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }

  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-1.5 text-sm font-medium text-hextech-text-bright">
        <ListTodo className="h-4 w-4 text-hextech-gold" />{t('teamOps.tasks', { defaultValue: 'Tasks' })}
      </h4>
      {isStaff && (
        <div className="flex flex-wrap gap-2 rounded-lg border border-hextech-border-dim p-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="flex-1 min-w-[10rem]" placeholder={t('teamOps.taskTitlePlaceholder', { defaultValue: 'e.g. Prep scouting for Rival' })} />
          <details className="relative">
            <summary className="flex h-9 w-52 cursor-pointer list-none items-center justify-between rounded-md border border-hextech-border-field bg-hextech-elevated px-3 text-sm text-hextech-text-bright">
              <span className="truncate">{assignees.length === 0 ? t('teamOps.unassigned', { defaultValue: 'Unassigned' }) : t('teamOps.assignedCount', { count: assignees.length })}</span>
            </summary>
            <div className="absolute z-20 mt-1 max-h-64 w-64 overflow-auto rounded-md border border-rule-strong bg-surface p-1 shadow-menu">
              <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-ink-hi hover:bg-raised">
                <input type="checkbox" checked={members.length > 0 && assignees.length === members.length} onChange={(e) => setAssignees(e.target.checked ? members.map((m) => m.userId) : [])} />
                {t('teamOps.everyone')}
              </label>
              {members.map((m) => (
                <label key={m.userId} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-ink hover:bg-raised">
                  <input type="checkbox" checked={assignees.includes(m.userId)} onChange={(e) => setAssignees((cur) => e.target.checked ? [...cur, m.userId] : cur.filter((x) => x !== m.userId))} />
                  {m.displayName || m.riotId || m.userId}
                </label>
              ))}
            </div>
          </details>
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-40" />
          <Button size="sm" aria-label={t('common.add')} onClick={create} disabled={!title.trim() || creating}>
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          </Button>
        </div>
      )}
      {items === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-hextech-text-dim" />
      ) : items.length === 0 ? (
        <p className="text-xs text-hextech-text-dim">{t('teamOps.noTasks', { defaultValue: 'No tasks yet.' })}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((tsk) => {
            const canToggle = isStaff || tsk.assigneeId === myUserId
            return (
              <li key={tsk.id} className="flex items-center justify-between gap-2 text-sm text-hextech-text">
                <button className="flex items-center gap-2 text-left disabled:cursor-default" disabled={!canToggle} onClick={() => canToggle && toggleStatus(tsk)}>
                  {tsk.status === 'done' ? <CheckSquare className="h-4 w-4 text-hextech-green" /> : <Square className="h-4 w-4 text-hextech-text-dim" />}
                  <span className={tsk.status === 'done' ? 'line-through text-hextech-text-dim' : ''}>{tsk.title}</span>
                  {tsk.assigneeId && <span className="text-xs text-hextech-text-dim">— {nameOf(tsk.assigneeId)}</span>}
                  {tsk.dueDate && <span className="text-xs text-hextech-text-dim">· {new Date(tsk.dueDate).toLocaleDateString(i18n.language)}</span>}
                </button>
                {isStaff && <Button aria-label={t('common.delete')} size="sm" variant="ghost" onClick={() => remove(tsk.id)}><Trash2 className="h-3.5 w-3.5 text-hextech-text-dim" /></Button>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
