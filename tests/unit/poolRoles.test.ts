import { beforeEach, describe, expect, it } from 'vitest'
import { poolRolesToKeep, TEAM_GAME_MATES } from '../../src/lib/poolRolesDetect'
import { extraLanesOf, manualPoolRoles, setManualPoolRoles } from '../../src/lib/poolRolesCore'
import { laneSlots, memberKey } from '../../src/lib/laneSlotsCore'
import type { ChampionPoolEntry, TeamMember } from '../../src/lib/ipc'

// The unit tests run without a DOM: a small in-memory localStorage for the manual roles.
const store = new Map<string, string>()
;(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)) }, removeItem: (k: string) => { store.delete(k) }, clear: () => store.clear() }

// 11/12 bug: « ExCiiD a fait des games supports mais je ne peux pas le choisir dans support dans Champion Pool ».
const ME = 'me'.padEnd(30, 'x')
const MATES = ['a', 'b', 'c', 'd'].map((x) => x.padEnd(30, 'x'))
const game = (role: string, allies: string[], teamPosition = role) => ({
  info: { participants: [
    { puuid: ME, teamId: 100, teamPosition },
    ...allies.map((p) => ({ puuid: p, teamId: 100, teamPosition: 'TOP' })),
    ...MATES.filter((p) => !allies.includes(p)).map((p) => ({ puuid: p, teamId: 200, teamPosition: 'TOP' })),
  ] },
})

describe('poolRolesToKeep (auto-fill)', () => {
  it('keeps the main role, and a role played in a team game (2+ teammates on my side)', () => {
    const keep = poolRolesToKeep([game('JUNGLE', []), game('UTILITY', MATES.slice(0, TEAM_GAME_MATES))], ME, 'JUNGLE', new Set(MATES))
    expect([...keep].sort()).toEqual(['JUNGLE', 'SUPPORT'])
  })
  it('a soloQ off-role game (one teammate at most on my side) is not a team game', () => {
    const keep = poolRolesToKeep([game('MIDDLE', MATES.slice(0, 1)), game('BOTTOM', [])], ME, 'JUNGLE', new Set(MATES))
    expect([...keep]).toEqual(['JUNGLE'])
  })
  it('teammates on the enemy side do not count', () => {
    expect([...poolRolesToKeep([game('UTILITY', [])], ME, 'JUNGLE', new Set(MATES))]).toEqual(['JUNGLE'])
  })
  it('the roles the staff added by hand are kept', () => {
    expect([...poolRolesToKeep([], ME, 'JUNGLE', new Set(), ['TOP'])].sort()).toEqual(['JUNGLE', 'TOP'])
  })
})

describe('extra lanes of a member (Champion Pool)', () => {
  beforeEach(() => localStorage.clear())
  const entry = (role: string): ChampionPoolEntry => ({ championKey: 'Lulu', role, tier: 'comfort' } as ChampionPoolEntry)
  it('the lanes of their pool entries and the lanes added by hand, never the main one', () => {
    expect(extraLanesOf({ role: 'JUNGLE', champPool: [entry('JUNGLE'), entry('SUPPORT')] })).toEqual(['SUPPORT'])
    expect(extraLanesOf({ role: 'JUNGLE', champPool: [] }, ['TOP', 'JUNGLE'])).toEqual(['TOP'])
  })
  it('the manual roles are remembered per member', () => {
    setManualPoolRoles('m1', ['SUPPORT', 'TOP'])
    expect(manualPoolRoles('m1')).toEqual(['TOP', 'SUPPORT'])
    expect(manualPoolRoles('m2')).toEqual([])
  })
})

describe('laneSlots with extra lanes', () => {
  const m = (id: string, role: string, pool: string[] = []): TeamMember =>
    ({ id, teamId: 't', displayName: id, role, puuid: null, champPool: pool.map((r) => ({ championKey: 'X', role: r, tier: 'comfort' })) } as unknown as TeamMember)
  const members = [m('excid', 'JUNGLE', ['JUNGLE', 'SUPPORT']), m('lumi', 'SUPPORT', ['SUPPORT'])]
  const extra = (x: TeamMember) => extraLanesOf(x)

  it('a member is offered in a lane they played in team games, marked off-role, after its own players', () => {
    const sup = laneSlots(members, [], [], {}, extra)[4]
    expect(sup.options.map((o) => [o.key, o.kind === 'member' && !!o.offRole])).toEqual([[memberKey('lumi'), false], [memberKey('excid'), true]])
    expect(sup.shown?.key).toBe(memberKey('lumi'))
  })
  it('the off-role player shows when chosen; their main lane is unchanged', () => {
    const slots = laneSlots(members, [], [], { SUPPORT: memberKey('excid') }, extra)
    expect(slots[4].shown?.key).toBe(memberKey('excid'))
    expect(slots[1].shown?.key).toBe(memberKey('excid'))
    expect(slots[1].options.filter((o) => o.kind !== 'member' || !o.offRole).map((o) => o.key)).toEqual([memberKey('excid')])
  })
  it('an empty lane stays empty by default (nothing invented), with the off-role player to pick', () => {
    const top = laneSlots([m('excid', 'JUNGLE', ['TOP'])], [], [], {}, extra)[0]
    expect(top.shown).toBeNull()
    expect(top.options.map((o) => o.key)).toEqual([memberKey('excid')])
  })
  it('without extra lanes: the lane\'s own player, then every other player off-role (12/12, drafts with anyone)', () => {
    expect(laneSlots(members, [], [])[4].options.map((o) => [o.key, o.kind === 'member' && !!o.offRole])).toEqual([[memberKey('lumi'), false], [memberKey('excid'), true]])
  })
})

describe('Draft Sim lineup with extra lanes', async () => {
  const { buildLaneCandidates, resolveLineup } = await import('../../src/lib/draftLineupCore')
  const members = [
    { id: 'vexa', displayName: 'Vexa', role: 'JUNGLE' },
    { id: 'lumi', displayName: 'Lumi', role: 'SUPPORT' },
  ]
  const extra = (m: { id: string }) => (m.id === 'vexa' ? (['SUPPORT', 'TOP'] as const) : ([] as const))
  const c = buildLaneCandidates(members, [], [], extra)
  it('the jungler is offered in Support after the lane\'s own player, marked off-role', () => {
    expect(c.SUPPORT.map((x) => [x.key, !!x.offRole])).toEqual([['m:lumi', false], ['m:vexa', true]])
    expect(c.JUNGLE.map((x) => [x.key, !!x.offRole])).toEqual([['m:vexa', false], ['m:lumi', true]])
  })
  it('never picked by default; picked when saved', () => {
    const def = resolveLineup(c, null)
    expect(def.SUPPORT?.key).toBe('m:lumi')
    expect(def.TOP).toBeNull()
    expect(resolveLineup(c, { SUPPORT: 'm:vexa' }).SUPPORT?.lane).toBe('SUPPORT')
  })
})

describe('roles shared with the group (migration 20261211130000)', async () => {
  const { playerKeysOf, groupLanesOf } = await import('../../src/lib/groupPoolRolesCore')
  const PU = 'q'.repeat(40)
  it('a player is named by their puuid, then their Riot ID in lower case', () => {
    expect(playerKeysOf({ puuid: PU, ign: 'ASC Vexa', tagLine: 'EUW' })).toEqual([`puuid:${PU}`, 'riot:asc vexa#euw'])
    expect(playerKeysOf({ puuid: null, ign: 'Vexa', tagLine: '#euw' })).toEqual(['riot:vexa#euw'])
    expect(playerKeysOf({ puuid: 'short', ign: null, tagLine: null })).toEqual([])
  })
  it('the lanes stored under either key, in lane order', () => {
    const map = { [`puuid:${PU}`]: ['SUPPORT' as const], 'riot:asc vexa#euw': ['TOP' as const] }
    expect(groupLanesOf(map, { puuid: PU, ign: 'ASC Vexa', tagLine: 'EUW' })).toEqual(['TOP', 'SUPPORT'])
    expect(groupLanesOf(map, { puuid: null, ign: 'Other', tagLine: 'EUW' })).toEqual([])
    expect(groupLanesOf(null, { puuid: PU })).toEqual([])
  })
  it('a staff member\'s PC sees the role another staff member added (group map), with its own preference', async () => {
    const core = await import('../../src/lib/poolRolesCore')
    ;(globalThis as any).window = { api: { groupPoolRolesGet: async () => ({ [`puuid:${PU}`]: ['SUPPORT'] }) } }
    expect(await core.loadGroupPoolRoles('g1')).toBe(true)
    core.setManualPoolRoles('vexa-local-id-on-this-pc', ['TOP'])
    expect(core.handPoolRoles({ id: 'vexa-local-id-on-this-pc', puuid: PU, ign: 'ASC Vexa', tagLine: 'EUW' })).toEqual(['TOP', 'SUPPORT'])
    delete (globalThis as any).window
  })
})
