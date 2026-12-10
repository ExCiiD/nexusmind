import { describe, it, expect } from 'vitest'
import { isReassessmentTask, REASSESS_EVERY_DAYS, reassessmentDue, reassessmentTaskTitle, snoozeUntil } from '../../src/lib/reassessmentCore'

const DAY = 86_400_000
const split = Date.UTC(2027, 0, 1)
const base = { splitStart: split, coachRequests: 0 }

describe('full reassessment reminder (DECISIONS 10/12)', () => {
  it('a coach request comes first, even when snoozed or just done', () => {
    expect(reassessmentDue({ ...base, coachRequests: 1, lastFullAt: split + DAY, now: split + 2 * DAY, snoozedUntil: split + 9 * DAY })).toBe('coach')
  })
  it('a new split: the last full one is from before it', () => {
    expect(reassessmentDue({ ...base, lastFullAt: split - 10 * DAY, now: split + DAY })).toBe('split')
    expect(reassessmentDue({ ...base, lastFullAt: split + DAY, now: split + 2 * DAY })).toBeNull()
  })
  it('6 weeks without one', () => {
    const last = split + DAY
    expect(reassessmentDue({ ...base, lastFullAt: last, now: last + (REASSESS_EVERY_DAYS - 1) * DAY })).toBeNull()
    expect(reassessmentDue({ ...base, lastFullAt: last, now: last + REASSESS_EVERY_DAYS * DAY })).toBe('sixWeeks')
  })
  it('never done; « Plus tard » puts the offer off a week', () => {
    expect(reassessmentDue({ ...base, lastFullAt: null, now: split })).toBe('never')
    const now = split + 60 * DAY
    expect(reassessmentDue({ ...base, lastFullAt: split + DAY, now, snoozedUntil: snoozeUntil(now) })).toBeNull()
    expect(reassessmentDue({ ...base, lastFullAt: split + DAY, now: snoozeUntil(now), snoozedUntil: snoozeUntil(now) })).toBe('sixWeeks')
  })
  it('the request task is a plain task recognised by its payload', () => {
    expect(isReassessmentTask({ request: 'reassessment' })).toBe(true)
    expect(isReassessmentTask({ matchId: 'EUW1_1' })).toBe(false)
    expect(isReassessmentTask(null)).toBe(false)
    expect(reassessmentTaskTitle('fr').length).toBeLessThanOrEqual(200)
    expect(reassessmentTaskTitle('en')).toMatch(/^Redo/)
  })
})
