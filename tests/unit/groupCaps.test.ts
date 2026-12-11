import { describe, expect, it, vi } from 'vitest'
import { collabErrorKey } from '../../src/lib/collab'
import { tryoutsErrorKey } from '../../src/lib/tryoutsView'
import { listTeamLinks, teamLinkUsage } from '../../src/lib/teamLinkCore'
import fr from '../../src/i18n/locales/fr.json'
import en from '../../src/i18n/locales/en.json'

// Lot 1 of docs/notes/SPEC_STRUCTURES_11-12.md (migrations 20261212100000 and 20261212100100): the server refuses
// with GROUP_FULL, the app shows one clear message, the DevAdmin tab reads the group's counts from the server.
describe('group caps (11/12)', () => {
  it('maps GROUP_FULL to its message, on the roster, guest and trial paths and on joining by code', () => {
    expect(tryoutsErrorKey(new Error("Error invoking remote method 'rosterSetRoles': Error: GROUP_FULL"))).toBe('tryouts.errors.GROUP_FULL')
    expect(collabErrorKey(new Error('GROUP_FULL'))).toBe('coaching.errors.GROUP_FULL')
    for (const l of [fr, en] as Array<Record<string, any>>) {
      expect(l.tryouts.errors.GROUP_FULL).toMatch(/8/)
      expect(l.coaching.errors.GROUP_FULL).toBe(l.tryouts.errors.GROUP_FULL)
    }
  })
  it('uses the server counts, full roles and caps 8 / 5 / 3 / 5 of the team link', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ groupId: 'g', name: 'X', joined: { coach: 1, sub: 3 }, pending: {},
      caps: { players: 8, starters: 5, subs: 3, staff: 5 }, counts: { players: 3, starters: 0, subs: 3, staff: 0 },
      full: { coach: false, manager: false, analyst: false, starter: false, sub: true }, overLimit: [], members: [] }], error: null })
    const [l] = await listTeamLinks({ rpc } as never)
    expect(l.caps).toEqual({ players: 8, starters: 5, subs: 3, staff: 5 })
    const u = teamLinkUsage(l)
    // The coach owner's seat is not staff on the server: 0, not the link's 1.
    expect([u.players, u.staff, u.full.sub, u.full.starter]).toEqual([3, 0, true, false])
  })
  it('an older server (no counts): the link\'s own seats, with the sub cap', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ groupId: 'g', name: 'X', joined: { sub: 3 }, pending: {}, caps: {}, members: [] }], error: null })
    const [l] = await listTeamLinks({ rpc } as never)
    expect(l.caps).toEqual({ players: 8, starters: 5, subs: 3, staff: 5 })
    expect([l.counts, l.full, l.overLimit]).toEqual([null, null, []])
    expect(teamLinkUsage(l).full.sub).toBe(true)
  })
})
