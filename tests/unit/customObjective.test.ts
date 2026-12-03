/**
 * 03/12 « Objectif personnalisé à assigner »: a written objective is stored as objective_ids ['custom'] + custom_label
 * (migration 20261203110000_custom_objective.sql); an objective picked from the list keeps custom_label null.
 */
import { describe, it, expect, vi } from 'vitest'
import { assignObjective, listAssignments } from '../../src/lib/collabCore'

function sbInsert() {
  const insert = vi.fn((row: Record<string, unknown>) => ({
    select: () => ({ single: () => Promise.resolve({ data: { id: 'a1', group_id: 'g', player_id: 'p', assigned_by: 'c', kpi_ids: [], status: 'open', created_at: 't', ...row }, error: null }) }),
  }))
  return { insert, sb: { from: vi.fn(() => ({ insert })) } as never }
}

describe('assignObjective', () => {
  it('a written objective: objective_ids ["custom"] and the trimmed label, whatever ids were sent', async () => {
    const { insert, sb } = sbInsert()
    const a = await assignObjective(sb, 'c', { groupId: 'g', playerId: 'p', objectiveIds: ['wave_management'], customLabel: '  Ward avant chaque objectif  ' })
    expect(insert.mock.calls[0][0]).toMatchObject({ objective_ids: ['custom'], custom_label: 'Ward avant chaque objectif' })
    expect(a).toMatchObject({ objectiveIds: ['custom'], customLabel: 'Ward avant chaque objectif' })
  })

  it('an objective from the list: no custom_label sent, customLabel null on read', async () => {
    const { insert, sb } = sbInsert()
    const a = await assignObjective(sb, 'c', { groupId: 'g', playerId: 'p', objectiveIds: ['tempo', 'vision'], customLabel: '   ' })
    expect(insert.mock.calls[0][0]).toMatchObject({ objective_ids: ['tempo', 'vision'] })
    expect(insert.mock.calls[0][0]).not.toHaveProperty('custom_label')
    expect(a.customLabel).toBeNull()
  })

  it('refuses a label too short or too long, and "custom" without a label', async () => {
    const { insert, sb } = sbInsert()
    await expect(assignObjective(sb, 'c', { groupId: 'g', playerId: 'p', objectiveIds: [], customLabel: 'ab' })).rejects.toThrow('INVALID')
    await expect(assignObjective(sb, 'c', { groupId: 'g', playerId: 'p', objectiveIds: [], customLabel: 'x'.repeat(121) })).rejects.toThrow('INVALID')
    await expect(assignObjective(sb, 'c', { groupId: 'g', playerId: 'p', objectiveIds: ['custom'] })).rejects.toThrow('INVALID')
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('listAssignments', () => {
  it('reads custom_label back', async () => {
    const rows = [{ id: 'a1', group_id: 'g', player_id: 'p', assigned_by: 'c', objective_ids: ['custom'], custom_label: 'Ward', kpi_ids: [], note: null, due_date: null, status: 'open', created_at: 't' }]
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order', 'limit']) q[m] = vi.fn(() => q)
    q.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null })
    const sb = { from: vi.fn(() => q) } as never
    expect((await listAssignments(sb, 'p'))[0]).toMatchObject({ objectiveIds: ['custom'], customLabel: 'Ward' })
  })
})
