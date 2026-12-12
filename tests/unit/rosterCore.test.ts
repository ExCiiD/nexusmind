import { describe, expect, it } from 'vitest'
import { buildRoster, defaultOfLane, playersOfLane } from '../../src/lib/rosterCore'
import type { TeamMember } from '../../src/lib/ipc'
import type { RosterEntry, TrialCandidate } from '../../src/lib/trials'

const tm = (id: string, role: string, o: Partial<TeamMember> = {}): TeamMember => ({ id, teamId: 't', displayName: id, role, puuid: null, ...o } as TeamMember)
const member = (name: string, roles: string[], o: Partial<RosterEntry> = {}): RosterEntry =>
  ({ key: null, kind: 'member', userId: `u-${name}`, guestId: null, displayName: name, riotId: null, puuid: null, lineup: null, lane: null, puuidStatus: null, mergeCandidateUserId: null, roles, plays: true, isCaptain: false, trialId: null, status: null, ...o } as unknown as RosterEntry)
const guest = (name: string, lane: string, roles: string[]): RosterEntry =>
  member(name, roles, { kind: 'guest', userId: null, guestId: `g-${name}`, lane: lane as RosterEntry['lane'], riotId: `${name}#EUW` })
const trial = (id: string, role: string, guestId: string | null, status: TrialCandidate['status'] = 'trialing'): TrialCandidate =>
  ({ id, role, status, displayName: id, guestId, guest: null, userId: null, games: [], createdAt: '2026-11-20T00:00:00Z', periodStart: null, periodEnd: null } as unknown as TrialCandidate)

/** AscendTest on 12/12, as stored in production. */
const ascendTest = () => ({
  entries: [
    member('ExCiiD', ['owner', 'sub'], { riotId: '3XC#AIGRI' }),
    member('Njörd', ['manager', 'starter']),
    member('SuoMa1', ['manager', 'starter']),
    member('AYURA', ['manager', 'starter']),
    member('Coach', ['coach']),
    guest('Gridouu', 'SUPPORT', ['tryout']),
    guest('Sxynix', 'SUPPORT', ['tryout']),
    guest('TFT Gragas', 'TOP', ['tryout']),
  ],
  teamMembers: [tm('t-ex', 'TOP', { ign: '3XC', tagLine: 'AIGRI', displayName: 'ExCiiD' }), tm('t-nj', 'JUNGLE', { displayName: 'Njörd' }), tm('t-su', 'MID', { displayName: 'SuoMa1' }), tm('t-ay', 'ADC', { displayName: 'AYURA' }), tm('t-tg', 'TOP', { ign: 'TFT Gragas', tagLine: 'EUW', displayName: 'TFT Gragas' })],
  trials: [trial('tr-tg', 'TOP', 'g-TFT Gragas'), trial('tr-gr', 'SUPPORT', 'g-Gridouu', 'rejected'), trial('tr-sx', 'SUPPORT', 'g-Sxynix')],
})

describe('buildRoster · AscendTest', () => {
  const r = buildRoster(ascendTest())

  it('a trial on top is not the top starter (rule 3)', () => {
    expect(r.byLane.TOP.starter).toBeNull()
    expect(r.byLane.TOP.trials.map((p) => p.name)).toEqual(['TFT Gragas'])
    expect(r.byLane.TOP.trials[0]).toMatchObject({ status: 'trial', teamMemberId: 't-tg', trialId: 'tr-tg' })
  })

  it('the support lane holds its trial only: no sub of another lane fills it, nobody is shown by default (rule 4)', () => {
    expect(r.byLane.SUPPORT.starter).toBeNull()
    expect(r.byLane.SUPPORT.subs).toEqual([])
    expect(r.byLane.SUPPORT.trials.map((p) => p.name)).toEqual(['Sxynix'])
    expect(defaultOfLane(r.byLane.SUPPORT)).toBeNull()
  })

  it('a rejected trial with an old tryout role is no player any more (rule 5); the staff is no player', () => {
    expect(r.players.map((p) => p.name)).not.toContain('Gridouu')
    expect(r.players.map((p) => p.name)).not.toContain('Coach')
  })

  it('the lineup lane wins over the profile; the profile fills a missing lane (rule 2)', () => {
    const withProfile = buildRoster({ ...ascendTest(), profileLaneOf: (p) => (p.userId === 'u-ExCiiD' ? 'JUNGLE' : null) })
    expect(withProfile.players.find((p) => p.name === 'ExCiiD')).toMatchObject({ lane: 'TOP', laneSource: 'lineup', status: 'sub' })
    const noLane = buildRoster({ ...ascendTest(), teamMembers: ascendTest().teamMembers.filter((m) => m.id !== 't-ex'), profileLaneOf: (p) => (p.userId === 'u-ExCiiD' ? 'jungle' : null) })
    expect(noLane.players.find((p) => p.name === 'ExCiiD')).toMatchObject({ lane: 'JUNGLE', laneSource: 'profile' })
    expect(noLane.byLane.JUNGLE.starter?.name).toBe('Njörd')
    expect(noLane.byLane.JUNGLE.subs.map((p) => p.name)).toEqual(['ExCiiD'])
  })

  it('no lineup and no profile: unplaced, never a guessed lane', () => {
    const r2 = buildRoster({ ...ascendTest(), teamMembers: [] , trials: [] })
    expect(r2.unplaced.map((p) => p.name)).toEqual(['AYURA', 'Njörd', 'SuoMa1', 'ExCiiD'])
  })

  it('every lane in order, starters first', () => {
    expect(r.lanes.map((l) => [l.lane, l.starter?.name ?? null])).toEqual([['TOP', null], ['JUNGLE', 'Njörd'], ['MID', 'SuoMa1'], ['ADC', 'AYURA'], ['SUPPORT', null]])
    expect(playersOfLane(r.byLane.TOP).map((p) => p.status)).toEqual(['sub', 'trial'])
  })
})

describe('buildRoster · rules', () => {
  it('two starters on a lane: one stays, the other reads as sub, a conflict is reported (rule 1)', () => {
    const r = buildRoster({ entries: [member('A', ['starter']), member('B', ['starter'])], teamMembers: [tm('a', 'MID', { displayName: 'A' }), tm('b', 'MID', { displayName: 'B' })] })
    expect(r.byLane.MID.starter?.name).toBe('A')
    expect(r.byLane.MID.subs.map((p) => p.name)).toEqual(['B'])
    expect(r.conflicts).toEqual([{ kind: 'twoStarters', lane: 'MID', kept: 'u:u-A', demoted: ['u:u-B'] }])
  })

  it('a trial the staff placed starter is the starter, still flagged trial; a plain starter beats it', () => {
    const placed = buildRoster({ entries: [guest('T', 'ADC', ['starter', 'tryout'])], trials: [trial('x', 'ADC', 'g-T')] })
    expect(placed.byLane.ADC.starter).toMatchObject({ name: 'T', isTrial: true })
    const both = buildRoster({ entries: [guest('T', 'ADC', ['starter', 'tryout']), guest('S', 'ADC', ['starter'])], trials: [trial('x', 'ADC', 'g-T')] })
    expect(both.byLane.ADC.starter?.name).toBe('S')
    expect(both.byLane.ADC.trials.map((p) => p.name)).toEqual(['T'])
  })

  it('an open trial file of nobody in the roster is listed on its role', () => {
    const r = buildRoster({ entries: [member('A', ['starter'])], trials: [trial('Solo', 'JUNGLE', null, 'invited')] })
    expect(r.byLane.JUNGLE.trials.map((p) => p.id)).toEqual(['t:Solo'])
  })

  it('a team without a group: its members, one starter per lane', () => {
    const r = buildRoster({ entries: [], teamMembers: [tm('a', 'TOP'), tm('b', 'TOP'), tm('c', 'MIDDLE')] })
    expect(r.byLane.TOP.starter?.id).toBe('m:a')
    expect(r.byLane.TOP.subs.map((p) => p.id)).toEqual(['m:b'])
    expect(r.byLane.MID.starter?.id).toBe('m:c')
  })
})
