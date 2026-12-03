import { describe, expect, it } from 'vitest'
import { advicePoints, dueLabel, nextVisibleAgenda } from '@/lib/dashboardCoachCore'

const point = (id: string, status: string, dueOn: string | null, updatedAt = '2026-12-01T10:00:00Z') =>
  ({ id, groupId: 'g', title: id, status, dueOn, kpiKey: null, createdBy: null, createdAt: updatedAt, updatedAt, lastNewsAt: null, lastNewsKind: null, staleDays: null }) as never
const session = (eventId: string, startsAt: string, agendaState: string, agendaId: string | null = 'a-' + eventId) =>
  ({ eventId, title: eventId, kind: 'scrim', startsAt, endsAt: new Date(Date.parse(startsAt) + 3 * 3600_000).toISOString(), agendaId, agendaState, visibleToPlayers: agendaState === 'ready' }) as never

describe('Conseils du coach (Lot 19)', () => {
  it('keeps 2 open points, the nearest deadline first, no deadline last', () => {
    const out = advicePoints([point('later', 'todo', '2026-12-10'), point('done', 'reached', '2026-12-04'), point('soon', 'in_progress', '2026-12-05'), point('none', 'todo', null), point('dropped', 'dropped', '2026-12-04')])
    expect(out.map((p: { id: string }) => p.id)).toEqual(['soon', 'later'])
    expect(advicePoints([point('none', 'todo', null), point('x', 'todo', '2026-12-09')]).map((p: { id: string }) => p.id)).toEqual(['x', 'none'])
  })

  it("names the next session with an agenda the players can see, today's as « ce soir »", () => {
    const now = new Date(2026, 11, 3, 15, 0)
    const tonight = new Date(2026, 11, 3, 20, 0).toISOString()
    const tomorrow = new Date(2026, 11, 4, 20, 0).toISOString()
    const r = nextVisibleAgenda([session('draft', tonight, 'draft'), session('tomorrow', tomorrow, 'ready'), session('tonight', tonight, 'ready')], now)
    expect(r).toMatchObject({ session: { eventId: 'tonight' }, today: true })
    expect(nextVisibleAgenda([session('tomorrow', tomorrow, 'ready')], now)).toMatchObject({ today: false })
    expect(nextVisibleAgenda([session('none', tonight, 'empty', null)], now)).toBeNull()
    expect(dueLabel('2026-12-10')).toBe('10/12')
  })
})
