import { describe, expect, it } from 'vitest'
import { isStaffXpServerMissing } from '../../src/lib/staffXpCore'

// Counter-audit N20 (10/12): before 20261206180000_staff_xp_server, a group action pays nothing: said once, no warning.
describe('staff XP: a server without it', () => {
  it('a missing table or function is « not yet », any other error is a real failure', () => {
    expect(isStaffXpServerMissing({ code: 'PGRST205', message: "Could not find the table 'public.staff_xp_ledger'" })).toBe(true)
    expect(isStaffXpServerMissing({ code: 'PGRST202', message: 'Could not find the function public.my_xp' })).toBe(true)
    expect(isStaffXpServerMissing({ code: '42P01', message: 'relation "staff_xp_ledger" does not exist' })).toBe(true)
    expect(isStaffXpServerMissing({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isStaffXpServerMissing(new Error('fetch failed'))).toBe(false)
  })
})
