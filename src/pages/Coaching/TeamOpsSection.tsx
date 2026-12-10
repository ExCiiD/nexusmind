import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Film, ListTodo, Loader2, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleChip } from '@/components/ui/game-controls'
import { DatePickerChip } from '@/components/ui/date-picker'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { collabErrorKey, type Group } from '@/lib/collab'
import { isLegacyStaff } from '@/lib/permissions'
import type { Task } from '@/lib/teamOps'
import type { NameOf } from '@/hooks/useCollab'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTasks } from '@/lib/groupQueries'
import { TaskRequestDetails, useMarkTasksOpened } from '@/components/team/TaskRequestDetails'
import { LineArt } from '@/components/art/LineArt'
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
  // Audit v2 (07/12): the assignment menu closes on a click outside it, on Échap and once the task is added.
  const assignRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = () => { if (assignRef.current?.open) assignRef.current.open = false }
    const onDown = (e: PointerEvent) => { if (assignRef.current && !assignRef.current.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && assignRef.current?.open) { close(); assignRef.current.querySelector('summary')?.focus() } }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [])

  // Perf gain 3: the group's tasks, cached per group (shared with My space). A change here refetches every copy.
  const tasksQ = useCachedResource<Task[]>(groupKey(groupId, 'tasks'), () => window.api.tasksList(groupId))
  const items: Task[] | null = tasksQ.data ?? (tasksQ.failed ? NO_TASKS : null)
  // 05/12: the tasks assigned to me that I see here count as opened (no Discord reminder).
  useMarkTasksOpened(items, myUserId)
  const tasksError = tasksQ.error
  useEffect(() => { if (tasksError) toast({ title: t(collabErrorKey(tasksError)), variant: 'destructive' }) }, [tasksError]) // eslint-disable-line react-hooks/exhaustive-deps
  const reloadTasks = tasksQ.load
  // 10/12: a task a player completed by sending a review (Partager › Envoyer au coach) links to it.
  const [reviewOfTask, setReviewOfTask] = useState<Map<string, string>>(new Map())
  const doneKey = (items ?? []).filter((x) => x.status === 'done').map((x) => x.id).join(',')
  useEffect(() => {
    if (!doneKey || !window.api.sharedReviewsList) return
    let alive = true
    window.api.sharedReviewsList(groupId)
      .then((list) => { if (alive) setReviewOfTask(new Map(list.filter((r) => r.taskId).map((r) => [r.taskId!, r.id]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [groupId, doneKey])
  const load = useCallback(async () => { invalidateGroupTasks(groupId); await reloadTasks() }, [groupId, reloadTasks])

  const create = async () => {
    if (!title.trim()) return
    setCreating(true)
    try {
      // One task per person: each ticks their own. No one picked = one unassigned task.
      const targets: Array<string | null> = assignees.length ? assignees : [null]
      for (const id of targets) await window.api.tasksCreate(groupId, { title: title.trim(), assigneeId: id, dueDate: due || null })
      setTitle(''); setAssignees([]); setDue('')
      if (assignRef.current) assignRef.current.open = false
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

  // 02/12 (Management made friendlier): the tasks grouped by urgency (late, this week, later, no due date, done), each
  // with its owner's initials and a due badge; the week's progress on top; the composer on one line, Enter adds.
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const dayOf = (iso: string) => { const d = new Date(iso); d.setHours(0, 0, 0, 0); return Math.round((d.getTime() - today.getTime()) / 86_400_000) }
  const groupsOf = (list: Task[]) => {
    const open = list.filter((x) => x.status !== 'done')
    return [
      { id: 'late', rows: open.filter((x) => x.dueDate && dayOf(x.dueDate) < 0) },
      { id: 'week', rows: open.filter((x) => x.dueDate && dayOf(x.dueDate) >= 0 && dayOf(x.dueDate) <= 7) },
      { id: 'later', rows: open.filter((x) => x.dueDate && dayOf(x.dueDate) > 7) },
      { id: 'noDate', rows: open.filter((x) => !x.dueDate) },
      { id: 'done', rows: list.filter((x) => x.status === 'done') },
    ].filter((g) => g.rows.length > 0)
  }
  const done = (items ?? []).filter((x) => x.status === 'done').length
  const total = items?.length ?? 0
  const dueBadge = (tsk: Task) => {
    if (!tsk.dueDate) return null
    const d = dayOf(tsk.dueDate)
    const label = tsk.status === 'done' ? new Date(tsk.dueDate).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
      : d === 0 ? t('teamOps.due.today') : d === 1 ? t('teamOps.due.tomorrow') : d < 0 ? t('teamOps.due.late', { count: -d }) : new Date(tsk.dueDate).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
    return <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[11.5px] font-medium tabular-nums', tsk.status === 'done' ? 'border-rule text-ink-low' : d < 0 ? 'border-fatale/60 text-fatale' : d <= 1 ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule text-ink')}>{label}</span>
  }
  const initials = (id: string) => (nameOf(id) || '?').split(/[\s_-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  const allGroups = groupsOf(items ?? [])
  const openGroups = allGroups.filter((g) => g.id !== 'done')
  const doneRows = allGroups.find((g) => g.id === 'done')?.rows ?? []
  const doneGroup = doneRows.length > 0 ? { id: 'done', rows: [...doneRows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) } : null
  const renderGroup = (g: { id: string; rows: Task[] }) => (
    <section key={g.id} aria-label={t(`teamOps.group.${g.id}`)}>
      <h4 className={cn('mb-1.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide', g.id === 'late' ? 'text-fatale' : 'text-ink-low')}>
        {t(`teamOps.group.${g.id}`)} <span className="rounded-full bg-raised px-1.5 text-[11px] text-ink">{g.rows.length}</span>
      </h4>
      <ul className="overflow-hidden rounded-lg border border-rule">
        {g.rows.map((tsk) => {
          const canToggle = isStaff || tsk.assigneeId === myUserId
          const isDone = tsk.status === 'done'
          return (
            <li key={tsk.id} className="group flex items-start gap-3 border-b border-rule px-3 py-2 last:border-b-0 hover:bg-raised">
              <button type="button" aria-pressed={isDone} aria-label={isDone ? t('teamOps.reopen') : t('teamOps.markDone')} disabled={!canToggle} onClick={() => canToggle && toggleStatus(tsk)}
                className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors disabled:cursor-default', isDone ? 'border-win bg-win text-ground' : 'border-rule-strong hover:border-[var(--series-gold)]')}>
                {isDone && <Check className="h-3 w-3" aria-hidden />}
              </button>
              <div className="min-w-0 flex-1">
                {/* Audit 10/12 (Divers): long titles wrap on two lines instead of being cut. */}
                <span title={tsk.title} className={cn('line-clamp-2 break-words text-[14px]', isDone ? 'text-ink-low line-through' : 'text-ink-hi')}>{tsk.title}</span>
                <TaskRequestDetails task={tsk} myUserId={myUserId} />
                {reviewOfTask.has(tsk.id) && (
                  <Link to={`/coaching?tab=vod&vodView=shared&shared=${reviewOfTask.get(tsk.id)}`} className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-link hover:underline" data-testid="task-shared-review">
                    <Film className="h-3 w-3" aria-hidden />{t('sharedReviews.openFromTask')}
                  </Link>
                )}
              </div>
              {dueBadge(tsk)}
              {tsk.assigneeId
                ? <span title={nameOf(tsk.assigneeId)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[color-mix(in_oklab,var(--series-gold)_45%,var(--rule))] bg-raised text-[11px] font-bold text-ink-hi">{initials(tsk.assigneeId)}</span>
                : <span title={t('teamOps.unassigned', { defaultValue: 'Unassigned' })} className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-dashed border-rule text-[11px] text-ink-low">?</span>}
              {isStaff && <Button aria-label={t('common.delete')} size="sm" variant="ghost" className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(tsk.id)}><Trash2 className="h-3.5 w-3.5 text-ink-low" /></Button>}
            </li>
          )
        })}
      </ul>
    </section>
  )

  return (
    <div className="space-y-4">
      {total > 0 && (
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={t('teamOps.progress', { done, total })}>
            <div className="h-full rounded-full bg-[var(--series-gold)] transition-[width] duration-500" style={{ width: `${(done / total) * 100}%` }} />
          </div>
          <span className="shrink-0 text-[13px] text-ink-low"><b className="text-ink-hi">{done}</b> / {total} {t('teamOps.doneShort')}</span>
        </div>
      )}
      {isStaff && (
        <form className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[color-mix(in_oklab,var(--series-gold)_45%,var(--rule))] p-2" onSubmit={(e) => { e.preventDefault(); void create() }}>
          <Plus className="ml-1 h-4 w-4 text-[var(--series-gold)]" aria-hidden />
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="h-9 min-w-[12rem] flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0" placeholder={t('teamOps.taskTitlePlaceholder', { defaultValue: 'e.g. Prep scouting for Rival' })} aria-label={t('teamOps.newTask')} />
          <details ref={assignRef} className="relative">
            <summary className="flex h-8 w-48 cursor-pointer list-none items-center justify-between rounded-full border border-rule bg-raised px-3 text-[13px] text-ink-hi">
              <span className="truncate">{assignees.length === 0 ? t('teamOps.unassigned', { defaultValue: 'Unassigned' }) : t('teamOps.assignedCount', { count: assignees.length })}</span>
            </summary>
            {/* 06/12 (« formulaires génériques »): who gets the task, as toggle chips. */}
            <div className="absolute right-0 z-dropdown mt-1 flex max-h-64 w-72 flex-wrap content-start gap-1.5 overflow-auto rounded-md border border-rule-strong bg-surface p-2 shadow-menu" role="group" aria-label={t('teamOps.assignees', { defaultValue: 'Assignees' })}>
              <ToggleChip pressed={members.length > 0 && assignees.length === members.length} onPressedChange={(on) => setAssignees(on ? members.map((m) => m.userId) : [])} className="w-full">
                {t('teamOps.everyone')}
              </ToggleChip>
              {members.map((m) => (
                <ToggleChip key={m.userId} pressed={assignees.includes(m.userId)}
                  onPressedChange={(on) => setAssignees((cur) => on ? [...cur, m.userId] : cur.filter((x) => x !== m.userId))}>
                  {(m.displayName || m.riotId || m.userId).split('#')[0]}
                </ToggleChip>
              ))}
            </div>
          </details>
          {/* Audit v2 (07/12): the shared date chip (the native input showed « mm/dd/yyyy »). */}
          <DatePickerChip value={due} onChange={setDue} label={t('teamOps.dueLabel')} pressed={!!due} drop="down" align="end" className="h-8" />
          <Button type="submit" size="sm" disabled={!title.trim() || creating}>
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('common.add')}
          </Button>
        </form>
      )}
      {items === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-ink-low" />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-rule px-4 py-6 text-center">
          <LineArt id="empty-tasks" size={88} />
          <p className="text-sm text-ink-low">{t('teamOps.noTasks', { defaultValue: 'No tasks yet.' })}</p>
        </div>
      ) : (
        // Final check 10/12 (F5, « pas de vide »): from 1280 px two columns — what is left to do on the left; each member's
        // load and the tasks done (most recent first) on the right — instead of one list over an empty bottom.
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
          <div className="min-w-0 space-y-4">
            {openGroups.length === 0 && <p className="rounded-lg border border-rule px-4 py-3 text-sm text-ink-low">{t('teamOps.allDone')}</p>}
            {openGroups.map(renderGroup)}
          </div>
          <div className="min-w-0 space-y-4">
            <MemberLoad items={items} members={members} nameOf={nameOf} initials={initials} dayOf={dayOf} />
            {doneGroup && renderGroup(doneGroup)}
          </div>
        </div>
      )}
    </div>
  )
}

/** Final check 10/12 (F5): each member's open / late / done tasks, the heaviest first, and the unassigned ones. */
function MemberLoad({ items, members, nameOf, initials, dayOf }: {
  items: Task[]; members: Group['members']; nameOf: NameOf; initials: (id: string) => string; dayOf: (iso: string) => number
}) {
  const { t } = useTranslation()
  const countOf = (list: Task[]) => {
    const open = list.filter((x) => x.status !== 'done')
    return { open: open.length, late: open.filter((x) => x.dueDate && dayOf(x.dueDate) < 0).length, done: list.length - open.length }
  }
  const rows = members.map((m) => ({ id: m.userId, name: (m.displayName || m.riotId || nameOf(m.userId) || m.userId).split('#')[0], ...countOf(items.filter((x) => x.assigneeId === m.userId)) }))
    .sort((a, b) => b.open - a.open || b.done - a.done || a.name.localeCompare(b.name))
  const unassigned = countOf(items.filter((x) => !x.assigneeId))
  const max = Math.max(1, ...rows.map((r) => r.open + r.done), unassigned.open + unassigned.done)
  const bar = (c: { open: number; late: number; done: number }) => (
    <span className="flex h-2 w-24 shrink-0 overflow-hidden rounded-full bg-raised" aria-hidden>
      {c.late > 0 && <span className="h-full bg-fatale" style={{ width: `${(c.late / max) * 100}%` }} />}
      {c.open - c.late > 0 && <span className="h-full bg-[var(--series-gold)]" style={{ width: `${((c.open - c.late) / max) * 100}%` }} />}
      {c.done > 0 && <span className="h-full bg-win/70" style={{ width: `${(c.done / max) * 100}%` }} />}
    </span>
  )
  const summary = (c: { open: number; late: number; done: number }) => c.open + c.done === 0
    ? t('teamOps.load.none')
    : [t('teamOps.load.open', { count: c.open }), c.late > 0 ? t('teamOps.load.late', { count: c.late }) : null, t('teamOps.load.done', { count: c.done })].filter(Boolean).join(' · ')
  return (
    <section aria-label={t('teamOps.load.title')}>
      <h4 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-low">{t('teamOps.load.title')}</h4>
      <ul className="overflow-hidden rounded-lg border border-rule">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 border-b border-rule px-3 py-1.5 last:border-b-0">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[color-mix(in_oklab,var(--series-gold)_45%,var(--rule))] bg-raised text-[11px] font-bold text-ink-hi">{initials(r.id)}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] text-ink-hi">{r.name}</span>
            <span className={cn('shrink-0 text-[12px] tabular-nums', r.late > 0 ? 'text-fatale' : 'text-ink-low')}>{summary(r)}</span>
            {bar(r)}
          </li>
        ))}
        {unassigned.open + unassigned.done > 0 && (
          <li className="flex items-center gap-3 px-3 py-1.5">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-dashed border-rule text-[11px] text-ink-low">?</span>
            <span className="min-w-0 flex-1 truncate text-[14px] text-ink-hi">{t('teamOps.unassigned')}</span>
            <span className="shrink-0 text-[12px] tabular-nums text-ink-low">{summary(unassigned)}</span>
            {bar(unassigned)}
          </li>
        )}
      </ul>
    </section>
  )
}
