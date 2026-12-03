import { describe, it, expect } from 'vitest'
import { devPlanPhase } from '../../src/lib/devPlanCore'

const axis = { id: 'a1' } as never
const checkin = { id: 'c1' } as never
const today = new Date(2026, 11, 3, 15, 0) // 03/12/2026, local time

describe('devPlanPhase (expired plans, 03/12)', () => {
  it('a plan without an end date stays current', () => {
    expect(devPlanPhase({ periodEnd: null, axes: [], checkins: [] }, today)).toBe('current')
  })
  it('a plan ending today or later is current', () => {
    expect(devPlanPhase({ periodEnd: '2026-12-03', axes: [axis], checkins: [] }, today)).toBe('current')
    expect(devPlanPhase({ periodEnd: '2027-01-10', axes: [], checkins: [] }, today)).toBe('current')
  })
  it('a past plan with content is ended', () => {
    expect(devPlanPhase({ periodEnd: '2026-12-02', axes: [axis], checkins: [] }, today)).toBe('ended')
    expect(devPlanPhase({ periodEnd: '2026-11-01', axes: [], checkins: [checkin] }, today)).toBe('ended')
  })
  it('a past plan without axes nor check-ins is endedEmpty', () => {
    expect(devPlanPhase({ periodEnd: '2026-11-30', axes: [], checkins: [] }, today)).toBe('endedEmpty')
  })
  it('reads the date part of an ISO time and ignores a malformed date', () => {
    expect(devPlanPhase({ periodEnd: '2026-11-30T23:00:00Z', axes: [axis], checkins: [] }, today)).toBe('ended')
    expect(devPlanPhase({ periodEnd: 'soon', axes: [], checkins: [] }, today)).toBe('current')
  })
})
