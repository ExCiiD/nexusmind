import { describe, expect, it } from 'vitest'
import { buildGuestMarks, guestIdOfStatsRow, membersThenGuests } from '../../src/lib/guestMarkCore'
import type { GuestPlayer, TrialCandidate } from '../../src/lib/trials'

const guest = (id: string, over: Partial<GuestPlayer> = {}): GuestPlayer => ({
  id, groupId: 'g', displayName: id, gameName: id, tagLine: 'EUW', platform: 'EUW1', puuid: null, puuidStatus: null,
  source: 'riot_id', lane: null, lineup: null, mergeCandidateUserId: null, mergedUserId: null, ...over,
} as GuestPlayer)
const trial = (id: string, guestId: string | null, status: TrialCandidate['status'], updatedAt = '2026-11-20'): TrialCandidate => ({
  id, groupId: 'g', displayName: id, role: 'ADC', userId: null, status, periodStart: null, periodEnd: null, notes: null, guestId, guest: null,
  decidedAt: null, games: [], evaluations: [], createdBy: null, createdAt: updatedAt, updatedAt,
})

describe('buildGuestMarks', () => {
  const guests = [guest('Talon'), guest('Mira'), guest('Orion'), guest('Gone', { mergedUserId: 'u1' })]
  const trials = [trial('t1', 'Talon', 'trialing'), trial('t2', 'Orion', 'kept'), trial('t3', 'Mira', 'rejected')]

  it('marks an active trial « Essai » with its file, every other guest « Invité », never a merged one', () => {
    const m = buildGuestMarks(guests, trials)
    expect(m.get('Talon')).toEqual({ kind: 'trial', guestId: 'Talon', candidateId: 't1', name: 'Talon#EUW' })
    expect(m.get('Orion')?.kind).toBe('guest')
    expect(m.get('Mira')?.kind).toBe('guest')
    expect(m.has('Gone')).toBe(false)
  })

  it('reads every guest « Invité » for a viewer who may not read the trials', () => {
    expect(buildGuestMarks(guests, null).get('Talon')?.kind).toBe('guest')
  })

  it('an invited file counts as a trial too', () => {
    expect(buildGuestMarks([guest('Brisk')], [trial('t4', 'Brisk', 'invited')]).get('Brisk')?.candidateId).toBe('t4')
  })
})

describe('guestIdOfStatsRow', () => {
  const roster = [
    { key: 'pu-talon', kind: 'guest' as const, guestId: 'g-talon', puuid: 'pu-talon', riotId: 'Talon#7781' },
    { key: 'mira#euw', kind: 'guest' as const, guestId: 'g-mira', puuid: null, riotId: 'Mira#EUW' },
    { key: 'pu-rook', kind: 'member' as const, guestId: null, puuid: 'pu-rook', riotId: 'Rook#EUW' },
  ]
  const members = [
    { id: 'm-talon', puuid: 'pu-talon', ign: 'Talon', tagLine: '7781' },
    { id: 'm-mira', puuid: null, ign: 'Mira', tagLine: 'EUW' },
    { id: 'm-rook', puuid: 'pu-rook', ign: 'Rook', tagLine: 'EUW' },
  ]

  it('reads a web « guest:<id> » row directly', () => {
    expect(guestIdOfStatsRow('guest:abc', [], [])).toBe('abc')
  })

  it('finds a desktop team member who is a roster guest, by puuid or Riot ID', () => {
    expect(guestIdOfStatsRow('m-talon', members, roster)).toBe('g-talon')
    expect(guestIdOfStatsRow('m-mira', members, roster)).toBe('g-mira')
    expect(guestIdOfStatsRow('m-rook', members, roster)).toBeNull()
    expect(guestIdOfStatsRow('unknown', members, roster)).toBeNull()
  })
})

describe('membersThenGuests', () => {
  it('keeps each group in order, members first', () => {
    expect(membersThenGuests(['a', 'G1', 'b', 'G2'], (x) => x.startsWith('G'))).toEqual(['a', 'b', 'G1', 'G2'])
  })
})

import { defaultEventGuestIds, eventGuests, placeGuestsInSlots } from '../../src/lib/guestMarkCore'
import { guestIsEventPlayer } from '../../src/lib/tryoutsLogic'

describe('eventGuests / defaultEventGuestIds (Planning, decision 2)', () => {
  const guests = [guest('Talon'), guest('Mira', { lane: 'SUPPORT' }), guest('Lost'), guest('Saphir'), guest('Gone', { lane: 'TOP', mergedUserId: 'u' })]
  const trials = [trial('t1', 'Talon', 'trialing'), trial('t3', 'Saphir', 'invited'), trial('t4', 'Lost', 'rejected')]
  trials[1].role = 'MID'

  it('lists active trials and guests with a lane, in lane order, with their mark', () => {
    const list = eventGuests(guests, trials, guestIsEventPlayer)
    expect(list.map((g) => [g.guestId, g.role, g.kind])).toEqual([['Saphir', 'MID', 'trial'], ['Talon', 'ADC', 'trial'], ['Mira', 'SUPPORT', 'guest']])
  })

  it('ticks them for « Tous les joueurs » and « Toute l’équipe », not for the staff', () => {
    const list = eventGuests(guests, trials, guestIsEventPlayer)
    expect(defaultEventGuestIds('all_players', list)).toHaveLength(3)
    expect(defaultEventGuestIds('whole_team', list)).toHaveLength(3)
    expect(defaultEventGuestIds('all_staff', list)).toEqual([])
  })
})

describe('placeGuestsInSlots', () => {
  const slot = (role: string, userId: string | null = null) => ({ role, userId, name: userId, available: null as boolean | null, guestId: null as string | null })
  it('puts each saved guest back in an empty slot of its role, never over a player', () => {
    const list = [{ guestId: 'gt', name: 'Talon#7781', role: 'ADC', kind: 'trial' as const }, { guestId: 'gm', name: 'Mira#EUW', role: 'SUPPORT', kind: 'guest' as const }]
    const out = placeGuestsInSlots([slot('TOP', 'u1'), slot('ADC'), slot('SUPPORT', 'u5')], ['gt', 'gm'], list)
    expect(out.map((s) => s.guestId)).toEqual([null, 'gt', null])
    expect(out[1].name).toBe('Talon#7781')
  })
})
