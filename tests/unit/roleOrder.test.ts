import { describe, expect, it } from 'vitest'
import { compareRoles, laneOf, roleRank, sortByRole } from '../../src/lib/roleOrder'
import { compareByRole } from '../../src/lib/championRoles'

describe('laneOf / roleRank', () => {
  it('reads our roles, Riot roles, short forms, any case', () => {
    expect(['TOP', 'jungle', 'MIDDLE', 'BOTTOM', 'UTILITY'].map(laneOf)).toEqual(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
    expect(['bot', 'Sup', 'JGL', 'adc', 'Mid'].map(laneOf)).toEqual(['ADC', 'SUPPORT', 'JUNGLE', 'ADC', 'MID'])
  })
  it('a player without a role goes after Support', () => {
    expect(roleRank('SUPPORT')).toBe(4)
    expect(roleRank(null)).toBe(5)
    expect(roleRank('')).toBe(5)
    expect(roleRank('FILL')).toBe(5)
    expect(compareRoles('UTILITY', undefined)).toBeLessThan(0)
  })
})

describe('sortByRole', () => {
  const rows = [
    { id: 'adc', role: 'BOTTOM' }, { id: 'none', role: null }, { id: 'top', role: 'TOP' }, { id: 'g-mid', role: 'MID', guest: true },
    { id: 'sup', role: 'UTILITY' }, { id: 'mid', role: 'MIDDLE' }, { id: 'g-top', role: 'TOP', guest: true }, { id: 'jgl', role: 'JUNGLE' },
  ]
  it('Top, Jungle, Mid, ADC, Support, no role; then guests in the same order', () => {
    expect(sortByRole(rows, { isGuest: (r) => !!r.guest }).map((r) => r.id)).toEqual(['top', 'jgl', 'mid', 'adc', 'sup', 'none', 'g-top', 'g-mid'])
  })
  it('keeps the incoming order on ties, does not touch the input, reads another field', () => {
    const two = [{ id: 'a', lane: 'TOP' }, { id: 'b', lane: 'TOP' }, { id: 'c', lane: 'JUNGLE' }]
    expect(sortByRole(two, { roleOf: (r) => r.lane }).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(rows[0].id).toBe('adc')
  })
  it('compareByRole follows the same order (Riot spellings too)', () => {
    expect([{ role: 'UTILITY' }, { role: 'MIDDLE' }, { role: null }, { role: 'TOP' }].sort(compareByRole).map((r) => r.role)).toEqual(['TOP', 'MIDDLE', 'UTILITY', null])
  })
})
