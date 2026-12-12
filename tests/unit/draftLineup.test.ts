import { describe, expect, it } from 'vitest'
import { buildLaneCandidates, laneOf, parseLineup, resolveLineup } from '@/lib/draftLineupCore'

const members = [
  { id: 'a', displayName: 'Kaito', role: 'TOP', ign: 'Kaito', tagLine: 'EUW', puuid: 'p-a' },
  { id: 'b', displayName: 'Mira', role: 'TOP', ign: 'Mira', tagLine: 'EUW', puuid: 'p-b' },
  { id: 'c', displayName: 'Nyra', role: 'MID', puuid: 'p-c' },
  { id: 'd', displayName: 'Rook', role: 'BOTTOM' },
  { id: 'e', displayName: 'Vexa', role: 'JUNGLE', puuid: 'p-e' },
]
const roster = [
  { puuid: 'p-a', riotId: 'Kaito#EUW', status: 'starter' as const, roles: ['starter'] },
  { puuid: 'p-b', riotId: 'Mira#EUW', status: 'sub' as const, roles: ['sub'] },
  { puuid: 'p-c', riotId: 'Nyra#EUW', roles: ['owner', 'starter'] }, // older build: status read from the roles
  { puuid: 'p-e', riotId: 'Vexa#EUW', status: 'sub' as const, roles: ['sub'] },
  { guestId: 'g1', puuid: 'p-g', riotId: 'Gridouu#EUW', displayName: 'Gridouu', lane: 'SUPPORT', status: 'trial' as const, roles: ['tryout'], trialId: 't9' },
  { userId: 'u-coach', puuid: 'p-k', riotId: 'Coach#EUW', displayName: 'Coach', lane: null, status: null, roles: ['coach'] },
]
const trials = [
  { id: 't1', displayName: 'Brisk#EUW', role: 'TOP' },
  { id: 't2', displayName: 'Nyra', role: 'MID' },
  { id: 't9', displayName: 'Gridouu', role: 'SUPPORT', guestId: 'g1' },
]

describe('draft lineup', () => {
  it('maps Riot positions to lanes', () => {
    expect(laneOf('MIDDLE')).toBe('MID')
    expect(laneOf('UTILITY')).toBe('SUPPORT')
    expect(laneOf('bottom')).toBe('ADC')
    expect(laneOf('FILL')).toBeNull()
  })

  it('lists every player once (12/12: rosterCore): own players of the lane first, then the others off-role; no staff', () => {
    const c = buildLaneCandidates(members, roster, trials)
    const own = (l: keyof typeof c) => c[l].filter((x) => !x.offRole)
    expect(own('TOP').map((x) => [x.name, x.status])).toEqual([['Kaito', 'starter'], ['Mira', 'sub'], ['Brisk#EUW', 'trial']])
    expect(own('MID').map((x) => x.key)).toEqual(['m:c'])
    expect(own('SUPPORT')).toEqual([{ key: 'g:g1', name: 'Gridouu', lane: 'SUPPORT', status: 'trial', memberId: null, trialId: 't9' }])
    // Every other player can be picked on a lane (12/12: drafts with different people), marked off-role.
    expect(c.SUPPORT.filter((x) => x.offRole).map((x) => x.name)).toContain('Kaito')
    // In a group, a team line the roster does not know is no player; the staff is none either.
    expect(c.ADC.filter((x) => !x.offRole)).toEqual([])
    expect(Object.values(c).flat().map((x) => x.name)).not.toContain('Coach')
    // Without a group roster, the team's players are its starters.
    expect(buildLaneCandidates(members, [], []).ADC[0]).toMatchObject({ name: 'Rook', status: 'starter' })
  })

  it('preselects the starter, else the sub; a lane with a trial only stays empty; keeps any saved pick', () => {
    const c = buildLaneCandidates(members, roster, trials)
    const def = resolveLineup(c, null)
    expect(def.TOP?.name).toBe('Kaito')
    expect(def.JUNGLE?.name).toBe('Vexa') // no starter: the sub
    expect(def.SUPPORT).toBeNull() // a trial is placed by the staff only
    expect(def.ADC).toBeNull() // nobody in the lane: nobody from another lane
    expect(resolveLineup(c, { SUPPORT: 'g:g1' }).SUPPORT?.name).toBe('Gridouu')
    expect(resolveLineup(c, { SUPPORT: 'm:b' }).SUPPORT).toMatchObject({ name: 'Mira', offRole: true })
    expect(resolveLineup(c, { TOP: 't:t1', JUNGLE: 'm:e' }).TOP?.name).toBe('Brisk#EUW')
    expect(resolveLineup(c, { TOP: 'm:gone' }).TOP?.name).toBe('Kaito')
  })

  it('reads a stored lineup defensively', () => {
    expect(parseLineup('{"TOP":"m:b","MID":3,"ADC":""}')).toEqual({ TOP: 'm:b', ADC: '' })
    expect(parseLineup('not json')).toBeNull()
    expect(parseLineup(null)).toBeNull()
  })
})
