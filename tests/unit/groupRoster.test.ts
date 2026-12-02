import { describe, it, expect, vi } from 'vitest'
import { checkRosterRoles, fromGroupRosterRows, rolesFromLegacy, type GroupRosterRow } from '../../src/lib/tryoutsLogic'
import { listGroupRoster, listRoster, setRosterRoles } from '../../src/lib/tryoutsCore'

const P = (c: string) => c.repeat(30)
const row = (over: Partial<GroupRosterRow>): GroupRosterRow => ({
  kind: 'member', user_id: 'u1', guest_id: null, display_name: 'A', riot_id: 'A#EUW', puuid: P('a'), puuid_status: 'verified',
  roles: ['sub'], is_captain: false, lane: null, platform: null, merge_candidate_user_id: null, trial_id: null, ...over,
})

describe('rolesFromLegacy (same rule as the migration)', () => {
  it('seat, extra staff roles, lineup, sub for one who plays with no place', () => {
    expect(rolesFromLegacy({ role: 'owner', alsoPlays: true })).toEqual(['owner', 'sub'])
    expect(rolesFromLegacy({ role: 'owner', alsoPlays: false })).toEqual(['owner'])
    expect(rolesFromLegacy({ role: 'coach', staffRoles: ['analyst'] })).toEqual(['coach', 'analyst'])
    expect(rolesFromLegacy({ role: 'player', staffRoles: ['coach'], lineup: 'starter' })).toEqual(['coach', 'starter'])
    expect(rolesFromLegacy({ role: 'player' })).toEqual(['sub'])
  })
})

describe('fromGroupRosterRows', () => {
  it('maps the roles, plays, the verified puuid only for members, and sorts starters, subs, tryouts, then staff', () => {
    const list = fromGroupRosterRows([
      row({ user_id: 'staff', roles: ['coach'], display_name: 'Coach', puuid: null, puuid_status: null }),
      row({ user_id: 'unverified', roles: ['analyst', 'sub'], display_name: 'Sub', puuid: P('x'), puuid_status: 'conflict' }),
      row({ kind: 'guest', user_id: null, guest_id: 'g1', roles: ['tryout'], display_name: 'Try', puuid: P('t'), puuid_status: null, lane: 'MID', merge_candidate_user_id: 'u9', trial_id: 't1' }),
      row({ user_id: 'starter', roles: ['starter'], display_name: 'Star', is_captain: true }),
    ])
    expect(list.map((e) => e.displayName)).toEqual(['Star', 'Sub', 'Try', 'Coach'])
    expect(list[0]).toMatchObject({ roles: ['starter'], plays: true, lineup: 'starter', isCaptain: true, key: P('a') })
    expect(list[1]).toMatchObject({ roles: ['analyst', 'sub'], plays: true, puuid: null, key: 'rid:a#euw' })
    expect(list[2]).toMatchObject({ kind: 'guest', plays: true, lane: 'MID', mergeCandidateUserId: 'u9', trialId: 't1', puuid: P('t') })
    expect(list[3]).toMatchObject({ roles: ['coach'], plays: false, lineup: null })
  })
})

describe('checkRosterRoles (the server checks it again)', () => {
  const member = { kind: 'member' as const, currentRoles: ['sub'] }
  it('accepts cumulative roles, in canonical order', () => {
    expect(checkRosterRoles(['sub', 'analyst'], member, true)).toEqual({ ok: true, roles: ['analyst', 'sub'] })
  })
  it('refuses what the server refuses', () => {
    expect(checkRosterRoles(['starter', 'sub'], member, true)).toMatchObject({ code: 'INVALID' })
    expect(checkRosterRoles(['captain'], member, true)).toMatchObject({ code: 'INVALID' })
    expect(checkRosterRoles([], member, true)).toMatchObject({ code: 'NO_ROLE' })
    expect(checkRosterRoles(['owner'], member, true)).toMatchObject({ code: 'OWNER_FIXED' })
    expect(checkRosterRoles(['sub'], { kind: 'member', currentRoles: ['owner'] }, true)).toMatchObject({ code: 'OWNER_FIXED' })
    expect(checkRosterRoles(['sub', 'coach'], member, false)).toMatchObject({ code: 'FORBIDDEN' })
    expect(checkRosterRoles(['analyst'], { kind: 'guest', currentRoles: [] }, true)).toMatchObject({ code: 'INVALID' })
    expect(checkRosterRoles([], { kind: 'guest', currentRoles: ['sub'] }, false)).toEqual({ ok: true, roles: [] })
  })
})

describe('02/12: the owner\'s display labels (migration 20261202130000)', () => {
  const ownerRow = { kind: 'member' as const, currentRoles: ['owner', 'sub'] }
  it('the owner ticks coach / analyst on their own line', () => {
    expect(checkRosterRoles(['owner', 'sub', 'coach', 'analyst'], ownerRow, true)).toEqual({ ok: true, roles: ['owner', 'coach', 'analyst', 'sub'] })
  })
  it('a coach cannot add or remove the owner\'s labels, but may move the owner with the labels sent back unchanged', () => {
    expect(checkRosterRoles(['owner', 'sub', 'coach'], ownerRow, false)).toMatchObject({ code: 'INVALID' })
    const labelled = { kind: 'member' as const, currentRoles: ['owner', 'coach', 'sub'] }
    expect(checkRosterRoles(['owner', 'sub'], labelled, false)).toMatchObject({ code: 'INVALID' })
    expect(checkRosterRoles(['owner', 'coach', 'starter'], labelled, false)).toEqual({ ok: true, roles: ['owner', 'coach', 'starter'] })
  })
  it('owner is still never given or taken', () => {
    expect(checkRosterRoles(['coach', 'sub'], { kind: 'member', currentRoles: ['owner', 'coach', 'sub'] }, true)).toMatchObject({ code: 'OWNER_FIXED' })
  })
})

describe('group roster reads and writes', () => {
  it('reads list_group_roster; rosterList is its players', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [row({ roles: ['coach'], user_id: 'c' }), row({ roles: ['starter'], user_id: 's' })], error: null })
    const sb = { rpc } as never
    expect((await listGroupRoster(sb, 'g1')).map((e) => e.userId)).toEqual(['s', 'c'])
    expect((await listRoster(sb, 'g1')).map((e) => e.userId)).toEqual(['s'])
    expect(rpc).toHaveBeenCalledWith('list_group_roster', { p_group: 'g1' })
  })

  it('sends the roles to set_roster_roles and passes the server codes through', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: ['analyst', 'sub'], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'OWNER_FIXED', code: '42501' } })
      .mockResolvedValueOnce({ data: null, error: { message: 'function not found', code: 'PGRST202' } })
    const sb = { rpc } as never
    expect(await setRosterRoles(sb, 'g1', { guestId: 'gu1' }, ['sub'])).toEqual(['analyst', 'sub'])
    expect(rpc).toHaveBeenCalledWith('set_roster_roles', { p_group: 'g1', p_user: null, p_guest: 'gu1', p_roles: ['sub'] })
    await expect(setRosterRoles(sb, 'g1', { userId: 'u1' }, ['owner'])).rejects.toThrow('OWNER_FIXED')
    await expect(setRosterRoles(sb, 'g1', { userId: 'u1' }, ['sub'])).rejects.toThrow('NOT_AVAILABLE')
  })
})

describe('02/12: one player status (docs/contracts/player-status.md)', () => {
  it('starter, sub or trial from the roles; an open trial wins; staff who do not play have none', async () => {
    const { rosterStatusOf } = await import('../../src/lib/tryoutsLogic')
    expect(rosterStatusOf(['owner', 'starter'])).toBe('starter')
    expect(rosterStatusOf(['analyst', 'sub'])).toBe('sub')
    expect(rosterStatusOf(['sub', 'tryout'])).toBe('trial')
    expect(rosterStatusOf(['coach'])).toBeNull()
  })

  it('two trials on Support and no starter anywhere: both stay trials on Support, nothing is filled', () => {
    const list = fromGroupRosterRows([
      row({ kind: 'guest', user_id: null, guest_id: 'gu1', riot_id: 'Gridouu#BAKA', roles: ['tryout'], lane: 'SUPPORT' }),
      row({ kind: 'guest', user_id: null, guest_id: 'gu2', riot_id: 'Sxynix#King', roles: ['tryout'], lane: 'SUPPORT' }),
      row({ user_id: 'u9', riot_id: 'Owner#EUW', roles: ['owner', 'sub'] }),
    ])
    expect(list.map((e) => [e.riotId, e.status, e.lane])).toEqual([
      ['Owner#EUW', 'sub', null], ['Gridouu#BAKA', 'trial', 'SUPPORT'], ['Sxynix#King', 'trial', 'SUPPORT'],
    ])
    expect(list.some((e) => e.status === 'starter')).toBe(false)
  })

  it('a published player takes their roster status, never the starter default', async () => {
    const { publishedStatusOf, rosterEntryOf } = await import('../../src/lib/tryoutsLogic')
    const list = fromGroupRosterRows([
      row({ kind: 'guest', user_id: null, guest_id: 'gu1', riot_id: 'Gridouu#BAKA', puuid: P('g'), roles: ['tryout'], lane: 'SUPPORT' }),
      row({ user_id: 'u1', riot_id: 'Top#EUW', puuid: P('t'), roles: ['starter'] }),
    ])
    expect(publishedStatusOf(rosterEntryOf(list, { ign: 'gridouu', tagLine: 'baka' })?.status)).toBe('trial')
    expect(publishedStatusOf(rosterEntryOf(list, { userId: 'u1' })?.status)).toBe('starter')
    expect(publishedStatusOf(rosterEntryOf(list, { ign: 'Unknown', tagLine: 'X' })?.status)).toBe('substitute')
  })
})
