import { describe, it, expect } from 'vitest'
import { assignedLabels, isCustomAssignment, resolveAssignInput } from '../../src/components/Coaching/assignedLabel'

const list = [{ id: 'vision_control', label: 'Contrôle de la vision' }, { id: 'wave_management', label: 'Gestion des waves' }]

describe('assigned objective written by the coach (03/12)', () => {
  it('keeps the id of an objective picked from the list while its text is unchanged', () => {
    expect(resolveAssignInput('Contrôle de la vision', list, 'vision_control')).toEqual({ objectiveIds: ['vision_control'], customLabel: null })
    expect(resolveAssignInput('gestion des waves', list, null)).toEqual({ objectiveIds: ['wave_management'], customLabel: null })
  })
  it('turns an edited or written text into a custom objective (3 to 120 characters)', () => {
    expect(resolveAssignInput('Contrôle de la vision au drake', list, 'vision_control')).toEqual({ objectiveIds: [], customLabel: 'Contrôle de la vision au drake' })
    expect(resolveAssignInput('  ', list, null)).toBe('empty')
    expect(resolveAssignInput('ok', list, null)).toBe('tooShort')
    expect((resolveAssignInput('x'.repeat(200), list, null) as { customLabel: string }).customLabel).toHaveLength(120)
  })
  it('shows the written text wherever the objective appears', () => {
    const label = (id: string) => list.find((o) => o.id === id)?.label ?? id
    expect(assignedLabels({ objectiveIds: ['custom'], customLabel: 'Parle en premier au reset' }, label)).toEqual(['Parle en premier au reset'])
    expect(assignedLabels({ objectiveIds: ['vision_control'], customLabel: null }, label)).toEqual(['Contrôle de la vision'])
    expect(isCustomAssignment({ customLabel: ' ' })).toBe(false)
  })
})
