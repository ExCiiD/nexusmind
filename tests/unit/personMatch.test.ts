import { describe, expect, it } from 'vitest'
import { fullerRiotId, samePerson, splitRiotId } from '../../src/lib/personMatch'
import { laneSlots } from '../../src/lib/laneSlotsCore'
import { buildLaneCandidates } from '../../src/lib/draftLineupCore'
import type { TeamMember } from '../../src/lib/ipc'
import type { RosterEntry, TrialCandidate } from '../../src/lib/trials'

describe('samePerson', () => {
  it('guest id first, then puuid', () => {
    expect(samePerson({ guestId: 'g1', name: 'A' }, { guestId: 'g1', name: 'B' })).toBe(true)
    expect(samePerson({ guestId: 'g1', name: 'A' }, { guestId: 'g2', name: 'A' })).toBe(false)
    expect(samePerson({ puuid: 'p', riotId: 'X#1' }, { puuid: 'p', riotId: 'Y#2' })).toBe(true)
  })
  it('Riot ID without case or accents; a bare name matches a full Riot ID of that name; two tags must agree', () => {
    expect(samePerson({ riotId: 'Njörd#EUW' }, { riotId: 'njord#euw' })).toBe(true)
    expect(samePerson({ name: 'Gridouu' }, { riotId: 'Gridouu#BAKA' })).toBe(true)
    expect(samePerson({ riotId: 'Gridouu#BAKA' }, { riotId: 'Gridouu#EUW' })).toBe(false)
    expect(samePerson({ name: 'Gridouu' }, { name: 'Sxynix' })).toBe(false)
  })
  it('splits and picks the fuller label', () => {
    expect(splitRiotId(' Sxynix#King ')).toEqual({ name: 'sxynix', tag: 'king' })
    expect(splitRiotId('Gridouu')).toEqual({ name: 'gridouu', tag: null })
    expect(fullerRiotId('Gridouu', 'Gridouu#BAKA')).toBe('Gridouu#BAKA')
  })
})

describe('the beta.35 Support picker: 4 entries for 2 people', () => {
  const pool = (n: number) => Array.from({ length: n }, (_, i) => ({ championKey: `C${i}`, role: 'SUPPORT', tier: 'comfort' })) as TeamMember['champPool']
  const members = [
    { id: 'm-sx', teamId: 't', displayName: 'Sxynix', ign: 'Sxynix', tagLine: 'King', role: 'SUPPORT', puuid: null, champPool: pool(3) },
    { id: 'm-gr', teamId: 't', displayName: 'Gridouu', ign: null, tagLine: null, role: 'UTILITY', puuid: null, champPool: [] },
  ] as unknown as TeamMember[]
  const entry = (name: string, riotId: string | null): RosterEntry => ({ key: null, kind: 'guest', userId: null, guestId: null, displayName: name, riotId, puuid: null, lineup: null, lane: 'SUPPORT', status: 'trial', roles: ['tryout'], plays: true } as unknown as RosterEntry)
  const roster = [entry('Sxynix', 'Sxynix#King'), entry('Gridouu', null)]
  const trial = (id: string, gameName: string, tagLine: string, since: string): TrialCandidate =>
    ({ id, role: 'SUPPORT', status: 'trialing', displayName: gameName, guestId: `g-${id}`, guest: { id: `g-${id}`, gameName, tagLine, puuid: null }, games: [], createdAt: since, periodStart: since, periodEnd: null } as unknown as TrialCandidate)
  const trials = [trial('t-gr', 'Gridouu', 'BAKA', '2026-12-01T10:00:00Z'), trial('t-sx', 'Sxynix', 'King', '2026-11-29T10:00:00Z')]

  it('one entry per person: the roster pool, the trial dates and games, the trial badge, the full Riot ID', () => {
    const support = laneSlots(members, roster, trials)[4]
    expect(support.options).toHaveLength(2)
    expect(support.options.map((o) => [o.kind, o.name, o.status, o.kind === 'member' ? o.candidate?.id : null])).toEqual([
      // 12/12 (rosterCore): trials in the trials picker's order, most recent first.
      ['member', 'Gridouu#BAKA', 'trial', 't-gr'],
      ['member', 'Sxynix#King', 'trial', 't-sx'],
    ])
    expect(support.options[1].kind === 'member' && support.options[1].member.champPool?.length).toBe(3)
  })

  it('a slot remembered on the trial entry finds the merged person', () => {
    expect(laneSlots(members, roster, trials, { SUPPORT: 'trial:t-gr' })[4].shown?.name).toBe('Gridouu#BAKA')
  })
})

describe('Draft Sim lineup: the same person once', () => {
  it('a member « Gridouu », the roster guest « Gridouu#BAKA » and the trial file: one candidate, full Riot ID, trial file joined', () => {
    const c = buildLaneCandidates(
      [{ id: 'm-gr', displayName: 'Gridouu', role: 'UTILITY', ign: null, tagLine: null, puuid: null }],
      [{ guestId: 'g-gr', userId: null, puuid: null, riotId: 'Gridouu#BAKA', displayName: 'Gridouu#BAKA', lane: 'SUPPORT', status: 'trial', roles: ['tryout'], trialId: 't-gr' }],
      [{ id: 't-gr', displayName: 'Gridouu', role: 'SUPPORT', guestId: 'g-gr' }],
    )
    expect(c.SUPPORT.map((x) => [x.key, x.name, x.trialId])).toEqual([['m:m-gr', 'Gridouu#BAKA', 't-gr']])
  })
})
