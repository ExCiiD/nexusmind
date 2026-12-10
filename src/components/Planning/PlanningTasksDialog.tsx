import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ListTodo } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DoneCheck } from '@/components/ui/game-controls'
import { TaskRequestDetails } from '@/components/team/TaskRequestDetails'
import { cn } from '@/lib/utils'
import type { Task } from '@/lib/teamOps'

/**
 * 10/12/2026 (user request): my tasks due on a Planning day, opened from the day's « tâches » chip (WeekGrid). Only
 * mine (planningView.myTasksByDay). Each one can be ticked done here; « Toutes mes tâches » opens the full list.
 */
export function PlanningTasksDialog({ day, tasks, myUserId, onOpenChange, onToggle }: {
  day: Date | null
  tasks: Task[]
  myUserId: string | null | undefined
  onOpenChange: (open: boolean) => void
  onToggle: (task: Task) => void
}) {
  const { t, i18n } = useTranslation()
  const date = day?.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }) ?? ''
  return (
    <Dialog open={!!day} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="planning-tasks">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ListTodo className="h-5 w-5 text-link" aria-hidden />{t('planning.tasks.title', { count: tasks.length })}</DialogTitle>
          <DialogDescription>{t('planning.tasks.due', { date })}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-start gap-2.5 rounded-lg border border-rule bg-ground/40 px-3 py-2">
              <DoneCheck checked={task.status === 'done'} onCheckedChange={() => onToggle(task)}
                label={t(task.status === 'done' ? 'planning.tasks.reopen' : 'planning.tasks.markDone', { title: task.title })} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className={cn('break-words text-sm', task.status === 'done' ? 'text-ink-low line-through' : 'text-ink-hi')}>{task.title}</p>
                <TaskRequestDetails task={task} myUserId={myUserId} />
              </div>
            </li>
          ))}
        </ul>
        <Link to="/management?tab=teamOps" onClick={() => onOpenChange(false)} className="self-start text-sm font-semibold text-link hover:underline">
          {t('planning.tasks.all')}
        </Link>
      </DialogContent>
    </Dialog>
  )
}
