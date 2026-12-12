import { describe, expect, it } from 'vitest'
import { withLinkedGuestAccounts } from '../../src/lib/guestDetectData'
import type { GuestPlayer } from '../../src/lib/trials'

const P = (c: string) => c.repeat(30)
const guest = (id: string, puuid: string): GuestPlayer => ({ id, groupId: 'g', displayName: id, gameName: id, tagLine: 'EUW', platform: 'EUW1', puuid, puuidStatus: 'verified', source: 'riot_id', lane: 'ADC', lineup: null, mergeCandidateUserId: null, mergedUserId: null, mergedAt: null, createdBy: null, createdAt: '', updatedAt: '' })
const link = (puuid: string, o: Record<string, unknown>) => ({ id: puuid, groupId: 'g', targetUserId: null, targetGuestId: null, gameName: 'Smurf', tagLine: 'EUW', platform: 'KR', puuid, status: 'verified', source: 'riot_id', sourceSessionId: null, linkedBy: null, linkedAt: '', ...o }) as never

describe('withLinkedGuestAccounts (comptes reliés par le staff, 12/12)', () => {
  it('adds one entry per verified linked account, with the guest\'s id and the account\'s puuid and platform', () => {
    const out = withLinkedGuestAccounts([guest('gu1', P('a')), guest('gu2', P('b'))], [link(P('z'), { targetGuestId: 'gu1' }), link(P('y'), { targetGuestId: 'gu1', status: 'pending' }), link(P('x'), { targetUserId: 'u1' })])
    expect(out.map((g) => [g.id, g.puuid, g.platform])).toEqual([['gu1', P('a'), 'EUW1'], ['gu2', P('b'), 'EUW1'], ['gu1', P('z'), 'KR']])
  })
  it('never duplicates an account that is already a guest', () => {
    expect(withLinkedGuestAccounts([guest('gu1', P('a')), guest('gu2', P('b'))], [link(P('b'), { targetGuestId: 'gu1' })])).toHaveLength(2)
  })
})
