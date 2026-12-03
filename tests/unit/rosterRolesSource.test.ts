/**
 * 03/12 · one source for a player's status (Chief: a player made starter in the Lobby was not counted by the Planning).
 * The Lobby writes the roles (set_roster_roles: group_members.roles, group_guest_players.roles); the published roster
 * (team_rosters.status) was only written at the last publish. Now the screens read the status from the roles, and a
 * role change refreshes the Planning at once.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { fromGroupRosterRows, liveRosterStatus, type GroupRosterRow } from '../../src/lib/tryoutsLogic'
import { planningPlayers, planningStarterIds } from '../../src/lib/planningView'
import { clearQueryCache, getEntry, setCached } from '../../src/lib/queryCache'
import { groupKey, invalidateGroupRoles } from '../../src/lib/groupQueries'

const row = (userId: string, name: string, roles: string[], extra: Partial<GroupRosterRow> = {}): GroupRosterRow => ({
  kind: 'member', user_id: userId, guest_id: null, display_name: name, riot_id: `${name}#EUW`, puuid: null, puuid_status: null,
  roles, is_captain: false, lane: null, platform: null, merge_candidate_user_id: null, trial_id: null, ...extra,
})
const before = [row('u1', 'Alpha', ['starter']), row('u2', 'Bravo', ['starter']), row('me', 'ExCiiD', ['owner', 'sub']), row('coach', 'Coach', ['coach'])]
const after = before.map((r) => (r.user_id === 'me' ? { ...r, roles: ['owner', 'starter'] } : r))

/** The published roster as the last publish wrote it: I am a substitute there. */
const published = [
  { userId: 'u1', puuid: null, ign: 'Alpha', tagLine: 'EUW', status: 'starter', displayName: 'Alpha', role: 'TOP' },
  { userId: 'u2', puuid: null, ign: 'Bravo', tagLine: 'EUW', status: 'starter', displayName: 'Bravo', role: 'JUNGLE' },
  { userId: 'me', puuid: null, ign: 'ExCiiD', tagLine: 'EUW', status: 'substitute', displayName: 'ExCiiD', role: 'MID' },
]

describe('scenario: I make myself starter in the Lobby', () => {
  it('the Planning counts one more starter, from the roles, not from the published roster', () => {
    expect(planningStarterIds(fromGroupRosterRows(before), published)).toHaveLength(2)
    const starters = planningStarterIds(fromGroupRosterRows(after), published)
    expect(starters.sort()).toEqual(['me', 'u1', 'u2'])
    expect(planningPlayers(starters, []).ids).toHaveLength(3)
  })

  it('the shared roster rows (Planning, tryouts, dashboard, trial stats) read the live status', () => {
    const live = liveRosterStatus(published, fromGroupRosterRows(after))
    expect(live.find((r) => r.userId === 'me')?.status).toBe('starter')
    // Someone published as starter whose roles say sub now: sub.
    const demoted = liveRosterStatus(published, fromGroupRosterRows(after.map((r) => (r.user_id === 'u2' ? { ...r, roles: ['sub'] } : r))))
    expect(demoted.find((r) => r.userId === 'u2')?.status).toBe('substitute')
    // A tryout wins over starter / sub, as in the Lobby.
    const trial = liveRosterStatus(published, fromGroupRosterRows(after.map((r) => (r.user_id === 'u1' ? { ...r, roles: ['starter', 'tryout'] } : r))))
    expect(trial.find((r) => r.userId === 'u1')?.status).toBe('trial')
  })

  it('a starter who is not in the published roster is counted too; a guest (no account) is not', () => {
    const roster = fromGroupRosterRows([...after, row('new', 'Newbie', ['starter']), { ...row('', 'Guest', ['starter']), kind: 'guest', user_id: null, guest_id: 'g1' }])
    expect(planningStarterIds(roster, published).sort()).toEqual(['me', 'new', 'u1', 'u2'])
  })

  it('without the group roster (bot service role, older server), the published status is kept', () => {
    expect(liveRosterStatus(published, [])).toEqual(published)
    expect(planningStarterIds(null, published).sort()).toEqual(['u1', 'u2'])
    expect(planningStarterIds([], published).sort()).toEqual(['u1', 'u2'])
  })
})

describe('no restart needed', () => {
  const fresh = (key: string) => (getEntry(key)?.at ?? 0) > 0
  beforeEach(() => {
    clearQueryCache()
    for (const k of ['calendar:planning:2026-11-30', 'roster-all', 'trials-lobby', 'calendar:events']) setCached(groupKey('g1', k), [])
    setCached(groupKey('g2', 'calendar:planning:2026-11-30'), [])
  })

  it('a role change marks the Planning week and the rosters of that group stale (they refetch while open)', () => {
    invalidateGroupRoles('g1')
    expect(fresh(groupKey('g1', 'calendar:planning:2026-11-30'))).toBe(false)
    expect(fresh(groupKey('g1', 'roster-all'))).toBe(false)
    expect(fresh(groupKey('g1', 'trials-lobby'))).toBe(false)
    // Other keys of the group and other groups are left alone.
    expect(fresh(groupKey('g1', 'calendar:events'))).toBe(true)
    expect(fresh(groupKey('g2', 'calendar:planning:2026-11-30'))).toBe(true)
  })
})
