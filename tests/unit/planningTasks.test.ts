import { describe, it, expect } from 'vitest'
import { myTasksByDay } from '../../src/lib/planningView'
import type { Task } from '../../src/lib/teamOps'

// 10/12/2026: tasks with a due date in the Planning of the person they are assigned to, never in anyone else's.

const task = (id: string, assigneeId: string | null, dueDate: string | null, status: Task['status'] = 'open', title = id): Task => ({
  id, groupId: 'g', title, assigneeId, dueDate, status, createdBy: 'coach', createdAt: '', updatedAt: '',
})
const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']
const tasks = [
  task('mine-tue', 'player', '2026-12-08'),
  task('mine-done', 'player', '2026-12-08', 'done', 'a done one'),
  task('mine-next-week', 'player', '2026-12-15'),
  task('mine-no-date', 'player', null),
  task('theirs', 'other-player', '2026-12-08'),
  task('coach-own', 'coach', '2026-12-10'),
  task('nobody', null, '2026-12-08'),
]

describe('myTasksByDay', () => {
  it('the assignee sees their task on its due day', () => {
    const m = myTasksByDay(tasks, 'player', week)
    expect([...m.keys()]).toEqual(['2026-12-08'])
    expect(m.get('2026-12-08')!.map((x) => x.id)).toEqual(['mine-tue', 'mine-done'])
  })

  it('another member never sees it', () => {
    expect(myTasksByDay(tasks, 'other-player', week).get('2026-12-08')!.map((x) => x.id)).toEqual(['theirs'])
  })

  it('the staff (who created them) sees only the tasks assigned to them, not the players\' ones', () => {
    const m = myTasksByDay(tasks, 'coach', week)
    expect([...m.keys()]).toEqual(['2026-12-10'])
    expect(m.get('2026-12-10')!.map((x) => x.id)).toEqual(['coach-own'])
  })

  it('no due date, no assignee, outside the week or signed out: nothing', () => {
    expect(myTasksByDay(tasks, null, week).size).toBe(0)
    expect(myTasksByDay([task('x', 'p', '2026-12-08T00:00:00Z')], 'p', week).get('2026-12-08')).toHaveLength(1)
    expect(myTasksByDay(tasks, 'player', ['2026-12-01']).size).toBe(0)
    expect(myTasksByDay(null, 'player', week).size).toBe(0)
  })

  it('open tasks come first', () => {
    const m = myTasksByDay([task('b', 'p', '2026-12-09', 'done', 'A'), task('a', 'p', '2026-12-09', 'open', 'Z')], 'p', week)
    expect(m.get('2026-12-09')!.map((x) => x.id)).toEqual(['a', 'b'])
  })
})
