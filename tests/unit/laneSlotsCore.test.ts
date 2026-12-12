import { describe, expect, it } from 'vitest'
import { laneSlots, memberKey, rosterEntryOf, statusOfStatsRow, trialKey } from '../../src/lib/laneSlotsCore'
import type { TeamMember } from '../../src/lib/ipc'
import type { RosterEntry, TrialCandidate } from '../../src/lib/trials'

const m = (id: string, role: string, o: Partial<TeamMember> = {}): TeamMember => ({ id, teamId: 't', displayName: id, role, puuid: null, ...o } as TeamMember)
const e = (name: string, status: RosterEntry['status'], o: Partial<RosterEntry> = {}): RosterEntry =>
  ({ key: null, kind: 'member', userId: `u-${name}`, guestId: null, displayName: name, riotId: null, puuid: null, lineup: null, lane: null, puuidStatus: null, mergeCandidateUserId: null, roles: [], plays: status != null, isCaptain: false, trialId: null, status, ...o } as unknown as RosterEntry)
const trial = (id: string, role: string, status: TrialCandidate['status'] = 'trialing'): TrialCandidate =>
  ({ id, role, status, displayName: id, guest: null, games: [], createdAt: '2026-11-20T00:00:00Z', periodStart: null, periodEnd: null } as unknown as TrialCandidate)

describe('rosterEntryOf', () => {
  it('puuid, then Riot ID, then name', () => {
    const roster = [e('A', 'sub', { puuid: 'p1' }), e('B', 'starter', { riotId: 'Rook#EUW' }), e('Nyra', 'sub')]
    expect(rosterEntryOf(m('x', 'TOP', { puuid: 'p1' }), roster)?.displayName).toBe('A')
    expect(rosterEntryOf(m('x', 'ADC', { ign: 'rook', tagLine: 'euw' }), roster)?.displayName).toBe('B')
    expect(rosterEntryOf(m('nyra', 'MID'), roster)?.displayName).toBe('Nyra')
    expect(rosterEntryOf(m('nobody', 'MID'), roster)).toBeNull()
  })
})

describe('laneSlots', () => {
  const members = [m('kaito', 'TOP'), m('vexa', 'JUNGLE'), m('subMid', 'MIDDLE'), m('nyra', 'MID'), m('rook', 'BOTTOM'), m('lumi', 'UTILITY')]
  const roster = [e('subMid', 'sub'), e('nyra', 'starter'), e('kaito', 'starter'), e('vexa', 'sub')]

  it('five lanes in order; starters first, then subs, then trials; the starter by default', () => {
    const slots = laneSlots(members, roster, [trial('t-mid', 'MID'), trial('t-sup', 'SUPPORT', 'invited')])
    expect(slots.map((s) => s.lane)).toEqual(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
    expect(slots[2].options.filter((o) => !(o.kind === 'member' && o.offRole)).map((o) => [o.key, o.status])).toEqual([[memberKey('nyra'), 'starter'], [memberKey('subMid'), 'sub'], [trialKey('t-mid'), 'trial']])
    expect(slots[2].shown?.key).toBe(memberKey('nyra'))
  })

  it('invents no starter: a lane of subs shows a sub; a team line off the roster is no player (12/12, rosterCore)', () => {
    const slots = laneSlots(members, roster, [])
    expect(slots[1].shown).toMatchObject({ key: memberKey('vexa'), status: 'sub' })
    expect(slots[3].shown).toBeNull()
    expect(slots[3].options.every((o) => o.kind === 'member' && o.offRole)).toBe(true)
  })

  it('12/12: a lane with a trial only is empty by default; any roster player can be picked there, off-role', () => {
    const slots = laneSlots(members, roster, [trial('t-sup', 'SUPPORT')])
    expect(slots[4].shown).toBeNull()
    const picked = laneSlots(members, roster, [], { SUPPORT: memberKey('kaito') })
    expect(picked[4].shown).toMatchObject({ key: memberKey('kaito'), offRole: true, status: 'starter' })
  })

  it('remembers a swap per lane; a lane with only a trial shows it; an empty lane shows nobody', () => {
    const slots = laneSlots([m('kaito', 'TOP')], roster, [trial('t-mid', 'MID')], { TOP: memberKey('gone'), MID: trialKey('t-mid') })
    expect(slots[0].shown?.key).toBe(memberKey('kaito'))
    expect(slots[2].shown).toMatchObject({ kind: 'trial', status: 'trial' })
    expect(slots[4].shown).toBeNull()
  })

  it('a kept or rejected trial is not offered', () => {
    expect(laneSlots([], [], [trial('done', 'TOP', 'kept')])[0].options).toHaveLength(0)
  })
})

describe('statusOfStatsRow', () => {
  const roster = [e('Nyra', 'starter', { userId: 'u-n' }), e('Talon', 'trial', { kind: 'guest', userId: null, guestId: 'gt' }), e('Sub', 'sub', { puuid: 'p-s' }), e('Coach', null)]
  it('trial mark first, then the roster (user id, guest id, puuid, name), else unknown', () => {
    expect(statusOfStatsRow({ memberId: 'x', displayName: 'Nyra' }, roster, true)).toBe('trial')
    expect(statusOfStatsRow({ memberId: 'u-n', displayName: 'renamed' }, roster, false)).toBe('starter')
    expect(statusOfStatsRow({ memberId: 'guest:gt', displayName: 'Talon#7781' }, roster, false)).toBe('trial')
    expect(statusOfStatsRow({ memberId: 'x', displayName: 'other', puuid: 'p-s' }, roster, false)).toBe('sub')
    expect(statusOfStatsRow({ memberId: 'x', displayName: 'coach' }, roster, false)).toBeNull()
    expect(statusOfStatsRow({ memberId: 'x', displayName: 'nobody' }, roster, false)).toBeNull()
  })
})
