import { describe, expect, it } from 'vitest'
import { findGuestByRiotId, riotLinkState, showsRiotField, type RiotLinkFlight } from '../../src/lib/riotLinkCore'
import type { GuestPlayer } from '../../src/lib/trials'

const flight = (over: Partial<RiotLinkFlight>): RiotLinkFlight => ({ running: false, resolve: null, gamesFound: null, catchingUp: false, error: null, ...over })
const guest = (over: Partial<GuestPlayer> = {}): GuestPlayer => ({
  id: 'g1', groupId: 'g', displayName: 'Nox', gameName: 'Nox', tagLine: '7712', platform: 'EUW1', puuid: null, puuidStatus: null,
  source: 'riot_id', lane: 'TOP', lineup: null, mergeCandidateUserId: null, mergedUserId: null, ...over,
} as GuestPlayer)

describe('riotLinkState', () => {
  it('reads the 4 states of the maquette', () => {
    expect(riotLinkState(null)).toBe('empty')
    expect(riotLinkState(null, flight({ running: true }))).toBe('checking')
    expect(riotLinkState(guest({ puuid: 'p'.repeat(40), puuidStatus: 'verified' }))).toBe('verified')
    expect(riotLinkState(guest({ puuidStatus: 'not_found' }))).toBe('notFound')
  })

  it('prefers the result of the link in flight over the file not reloaded yet', () => {
    expect(riotLinkState(null, flight({ resolve: 'verified' }))).toBe('verified')
    expect(riotLinkState(null, flight({ resolve: 'member_match' }))).toBe('verified')
    expect(riotLinkState(null, flight({ resolve: 'not_found' }))).toBe('notFound')
    expect(riotLinkState(null, flight({ resolve: 'conflict' }))).toBe('notFound')
    expect(riotLinkState(null, flight({ resolve: 'pending' }))).toBe('pending')
  })

  it('a guest not checked yet is pending', () => {
    expect(riotLinkState(guest())).toBe('pending')
  })
})

describe('showsRiotField', () => {
  it('shows on a name-only file, not on a member file or a found guest', () => {
    expect(showsRiotField({ guestId: null, userId: null, guest: null }, false)).toBe(true)
    expect(showsRiotField({ guestId: null, userId: 'u1', guest: null }, false)).toBe(false)
    expect(showsRiotField({ guestId: 'g1', userId: null, guest: guest({ puuidStatus: 'verified' }) }, false)).toBe(false)
  })

  it('shows to fix an account not found, and stays on a file linked here', () => {
    expect(showsRiotField({ guestId: 'g1', userId: null, guest: guest({ puuidStatus: 'not_found' }) }, false)).toBe(true)
    expect(showsRiotField({ guestId: 'g1', userId: null, guest: guest({ puuidStatus: 'verified' }) }, true)).toBe(true)
  })
})

describe('findGuestByRiotId', () => {
  const list = [guest(), guest({ id: 'g2', gameName: 'Talon', tagLine: '7781', platform: 'KR' }), guest({ id: 'g3', gameName: 'Gone', tagLine: 'EUW', mergedUserId: 'u' })]
  it('matches case-insensitively, on the platform when given, never a merged guest', () => {
    expect(findGuestByRiotId(list, 'nox', '7712', 'EUW1')?.id).toBe('g1')
    expect(findGuestByRiotId(list, 'Talon', '7781', 'EUW1')).toBeNull()
    expect(findGuestByRiotId(list, 'Talon', '7781', null)?.id).toBe('g2')
    expect(findGuestByRiotId(list, 'Gone', 'EUW', null)).toBeNull()
  })
})
