/**
 * Audit v2 B2 (07/12): electron/main/cloud/weeklyAwardsShared.ts backs off per server feature. Today's production has
 * the roster, finished weeks and readings (20261204120000) but not the live race (20261206200000): its « missing »
 * error must stay silent and must not switch the others off.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  /** Tables and functions the fake server lacks. */
  missing: new Set<string>(),
  calls: [] as string[],
}))

vi.mock('../../electron/main/cloud/supabase', () => {
  const answer = (name: string, data: unknown) => {
    h.calls.push(name)
    return h.missing.has(name)
      ? { data: null, error: { code: name.startsWith('submit_') || name === 'weekly_awards_roster' ? 'PGRST202' : '42P01', message: `missing ${name}` } }
      : { data, error: null }
  }
  // A query builder: every filter returns itself, awaiting it answers the table.
  const query = (table: string) => {
    const q: any = {}
    for (const m of ['select', 'eq', 'in', 'gte', 'limit', 'not']) q[m] = () => q
    q.then = (resolve: (v: unknown) => void) => resolve(answer(table, []))
    return q
  }
  const sb = {
    from: (table: string) => query(table),
    rpc: async (fn: string) => answer(fn, fn === 'weekly_awards_roster' ? { players: [], missing: 0 } : fn === 'submit_live_awards' ? null : []),
  }
  return { getSupabase: () => sb, getSessionUserId: async () => 'user-1' }
})

vi.mock('../../src/lib/guestDetectData', () => ({ listTeamGuests: async () => [] }))

import {
  fetchGroupRoster, fetchLiveRaces, fetchSharedReadings, fetchSharedWeeks, resetSharedAwardsForTests, sharedAvailable,
  submitLiveRace, submitSharedWeek,
} from '../../electron/main/cloud/weeklyAwardsShared'

beforeEach(() => {
  resetSharedAwardsForTests()
  h.missing.clear()
  h.calls = []
})

describe('shared weekly awards: back-off per server feature (audit v2 B2)', () => {
  it('a missing live race leaves the roster, the finished weeks and the readings on, silently', async () => {
    h.missing.add('group_live_awards').add('submit_live_awards')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await fetchLiveRaces('g', ['2026-12-07'])).toBeNull()
    expect(await submitLiveRace('g', '2026-12-07', ['p'], 4, {}, Date.now())).toBeNull()
    expect(sharedAvailable('live')).toBe(false)
    for (const f of ['roster', 'weeks', 'readings'] as const) expect(sharedAvailable(f)).toBe(true)

    expect(await fetchGroupRoster('g')).toEqual({ roster: { players: [], missing: 0 }, canonical: true })
    expect(await fetchSharedWeeks('g', ['2026-11-30'])).toEqual([])
    expect(await submitSharedWeek('g', '2026-11-30', ['p'], 4, [])).toEqual([])
    expect(await fetchSharedReadings('g')).toEqual([])
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()

    // The live race is not asked again within the hour.
    h.calls = []
    expect(await fetchLiveRaces('g', ['2026-12-07'])).toBeNull()
    expect(h.calls).not.toContain('group_live_awards')
  })

  it('a missing roster function falls back to the group tables without touching the other features', async () => {
    h.missing.add('weekly_awards_roster')
    expect(await fetchGroupRoster('g')).toEqual({ roster: { players: [], missing: 0 }, canonical: false })
    expect(sharedAvailable('roster')).toBe(false)
    expect(sharedAvailable('weeks')).toBe(true)
    expect(await fetchSharedWeeks('g', ['2026-11-30'])).toEqual([])
  })

  it('any other error is reported and backs nothing off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { getSupabase } = await import('../../electron/main/cloud/supabase')
    const sb = getSupabase() as any
    const rpc = sb.rpc
    sb.rpc = async () => ({ data: null, error: { code: '22023', message: 'BAD_WEEK' } })
    try {
      expect(await submitLiveRace('g', '2026-12-07', ['p'], 4, {}, Date.now())).toBeNull()
    } finally {
      sb.rpc = rpc
    }
    expect(warn).toHaveBeenCalled()
    expect(sharedAvailable('live')).toBe(true)
    warn.mockRestore()
  })
})
