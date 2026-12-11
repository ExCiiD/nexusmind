import { describe, it, expect } from 'vitest'
import { coachingDefaultTab } from '../../src/pages/Coaching/coachingDefaultTab'

const staffTabs = ['pool', 'draft', 'scouting', 'players', 'followup', 'vod', 'reports'] as const

describe('coachingDefaultTab (11/12)', () => {
  it('coach → reports, analyst → followup, others → first tab', () => {
    expect(coachingDefaultTab(['coach'], staffTabs, 'reports', 'followup')).toBe('reports')
    expect(coachingDefaultTab(['analyst'], staffTabs, 'reports', 'followup')).toBe('followup')
    expect(coachingDefaultTab(['owner'], staffTabs, 'reports', 'followup')).toBe('pool')
    expect(coachingDefaultTab(['player'], ['myPlan', 'team', 'vod'], 'reports', 'followup')).toBe('myPlan')
  })
  it('several roles: the coach wins', () => {
    expect(coachingDefaultTab(['analyst', 'coach'], staffTabs, 'reports', 'followup')).toBe('reports')
    expect(coachingDefaultTab(['player', 'analyst'], staffTabs, 'reports', 'followup')).toBe('followup')
  })
  it('falls back to the first tab when the wanted one is hidden', () => {
    expect(coachingDefaultTab(['coach'], ['vod'], 'reports', 'followup')).toBe('vod')
  })
})
