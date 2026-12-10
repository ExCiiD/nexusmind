import { describe, it, expect } from 'vitest'
import {
  UNPLANNED_MIN_TEAMMATES, bestGroup, isSwitchableMatchId, localAfterSwitch, planSwitchToTeam, reportableLiveSessions,
  revertOutcome, shouldAskTeamPrompt, teammatesOnMySide, unplannedKind, createErrorReason, withinUnplannedWindow, UNPLANNED_MAX_AGE_DAYS,
  unplannedServerState,
} from '../../src/lib/unplannedTeamSessionCore'

const match = (rows: Array<[string, number]>) => ({ info: { participants: rows.map(([puuid, teamId]) => ({ puuid, teamId })) } })
const ME = 'me'

describe('teammatesOnMySide (the detection rule)', () => {
  it('counts the group members on my side, me excluded', () => {
    const m = match([[ME, 100], ['a', 100], ['b', 100], ['x', 100], ['y', 100], ['c', 200], ['d', 200]])
    const r = teammatesOnMySide(m, [ME], [ME, 'a', 'b', 'c', 'd'])
    expect(r.count).toBe(2)
    expect(r.teamId).toBe(100)
    expect(r.puuids).toEqual(['a', 'b'])
  })

  it('ignores group members on the other side (same side only)', () => {
    const m = match([[ME, 200], ['a', 100], ['b', 100], ['c', 200]])
    expect(teammatesOnMySide(m, [ME], ['a', 'b', 'c']).count).toBe(1)
  })

  it('finds me through any of my accounts', () => {
    const m = match([['alt', 200], ['a', 200], ['b', 200]])
    expect(teammatesOnMySide(m, [ME, 'alt'], ['a', 'b']).count).toBe(2)
  })

  it('counts a person with two accounts once', () => {
    const m = match([[ME, 100], ['a1', 100], ['a2', 100], ['b', 100]])
    const personOf = (p: string) => (p.startsWith('a') ? 'A' : p)
    expect(teammatesOnMySide(m, [ME], ['a1', 'a2', 'b'], personOf).count).toBe(2)
    expect(teammatesOnMySide(m, [ME], ['a1', 'a2'], personOf).count).toBe(1)
  })

  it('is 0 when I am not in the game or the match is missing', () => {
    expect(teammatesOnMySide(match([['a', 100], ['b', 100]]), [ME], ['a', 'b']).count).toBe(0)
    expect(teammatesOnMySide(null, [ME], ['a']).count).toBe(0)
    expect(teammatesOnMySide({ info: {} }, [ME], ['a']).teamId).toBeNull()
  })
})

describe('shouldAskTeamPrompt', () => {
  const auto = { autoStarted: true, status: 'active', teamSessionId: null, teamPromptAnswer: null }
  it('asks from 2 teammates (3 players of the team) in a running automatic session', () => {
    expect(UNPLANNED_MIN_TEAMMATES).toBe(2)
    expect(shouldAskTeamPrompt(auto, 2)).toBe(true)
    expect(shouldAskTeamPrompt(auto, 4)).toBe(true)
    expect(shouldAskTeamPrompt(auto, 1)).toBe(false)
  })
  it('never asks twice in the same session (answered yes or no), nor once linked', () => {
    expect(shouldAskTeamPrompt({ ...auto, teamPromptAnswer: 'no' }, 3)).toBe(false)
    expect(shouldAskTeamPrompt({ ...auto, teamPromptAnswer: 'yes' }, 3)).toBe(false)
    expect(shouldAskTeamPrompt({ ...auto, teamSessionId: 's1' }, 3)).toBe(false)
  })
  it('only in an automatic session that is still running', () => {
    expect(shouldAskTeamPrompt({ ...auto, autoStarted: false }, 3)).toBe(false)
    expect(shouldAskTeamPrompt({ ...auto, status: 'completed' }, 3)).toBe(false)
    expect(shouldAskTeamPrompt(null, 3)).toBe(false)
  })
})

describe('bestGroup', () => {
  it('picks the group with the most teammates, at the threshold or above', () => {
    expect(bestGroup([{ groupId: 'g1', count: 2 }, { groupId: 'g2', count: 3 }])?.groupId).toBe('g2')
    expect(bestGroup([{ groupId: 'g1', count: 2 }, { groupId: 'g2', count: 2 }])?.groupId).toBe('g1')
    expect(bestGroup([{ groupId: 'g1', count: 1 }])).toBeNull()
  })
})

describe('the switch, both ways', () => {
  const end = (iso: string) => new Date(iso)
  it('solo → team: the games, the kind and the times sent to the server', () => {
    const plan = planSwitchToTeam([
      { matchId: 'EUW1_2', queueType: 'custom', gameEndAt: end('2026-12-09T21:00:00Z'), duration: 1800 },
      { matchId: 'EUW1_1', queueType: 'custom', gameEndAt: end('2026-12-09T20:00:00Z'), duration: 1500 },
      { matchId: 'live_123', queueType: 'custom', gameEndAt: end('2026-12-09T22:00:00Z'), duration: 1200 },
    ])
    expect(plan).toEqual({ kind: 'scrim', matchIds: ['EUW1_2', 'EUW1_1'], startedAt: '2026-12-09T19:35:00.000Z', endedAt: '2026-12-09T21:00:00.000Z' })
  })
  it('a session of flex games only is a flex session, a mix is a scrim', () => {
    expect(unplannedKind(['flex', 'flex'])).toBe('flex')
    expect(unplannedKind(['flex', 'custom'])).toBe('scrim')
    expect(unplannedKind([])).toBe('scrim')
  })
  it('no game to send: no switch', () => {
    expect(planSwitchToTeam([])).toBeNull()
    expect(planSwitchToTeam([{ matchId: 'live_1', queueType: 'custom', gameEndAt: new Date(), duration: 60 }])).toBeNull()
    expect(isSwitchableMatchId('EUW1_7')).toBe(true)
    expect(isSwitchableMatchId('bad id')).toBe(false)
  })
  it('the local session links on team, unlinks on solo and is not asked again', () => {
    expect(localAfterSwitch('team', 's1')).toEqual({ teamSessionId: 's1', teamPromptAnswer: 'yes' })
    expect(localAfterSwitch('solo', 's1')).toEqual({ teamSessionId: null, teamPromptAnswer: 'no' })
    expect(localAfterSwitch('team', null)).toEqual({ teamSessionId: null, teamPromptAnswer: 'no' })
  })
  it('team → solo: the server answer', () => {
    expect(revertOutcome(null)).toBe('reverted')
    expect(revertOutcome({ message: 'NOT_FOUND', code: 'P0002' })).toBe('gone')
    expect(revertOutcome({ message: 'FORBIDDEN', code: '42501' })).toBe('forbidden')
    expect(revertOutcome({ message: 'network down' })).toBe('error')
  })
  it('Cyber US1: teammates worked on it → the staff only (its own message, not « forbidden »)', () => {
    expect(revertOutcome({ message: 'STAFF_ONLY', code: '42501' })).toBe('staff-only')
  })
  it('Cyber US2: 14 days back at most, 20 a day', () => {
    expect(UNPLANNED_MAX_AGE_DAYS).toBe(14)
    const now = Date.parse('2026-12-10T12:00:00Z')
    const day = 86_400_000
    expect(withinUnplannedWindow([{ gameEndAt: new Date(now - 13 * day).toISOString(), duration: 1800 }], now)).toBe(true)
    expect(withinUnplannedWindow([{ gameEndAt: new Date(now - 13 * day).toISOString(), duration: 1800 }, { gameEndAt: new Date(now - 15 * day).toISOString(), duration: 1800 }], now)).toBe(false)
    expect(withinUnplannedWindow([], now)).toBe(false)
    expect(createErrorReason('TOO_MANY_SESSIONS')).toBe('too-many')
    expect(createErrorReason('BAD_TIME')).toBe('too-old')
    expect(createErrorReason('boom')).toBe('error')
    expect(createErrorReason('Could not find the function public.create_unplanned_team_session(...) in the schema cache')).toBe('not-available')
  })
  it('I-10.2: the question waits for the server (the probe with no group)', () => {
    expect(unplannedServerState({ code: 'PGRST202', message: 'Could not find the function public.create_unplanned_team_session' })).toBe('missing')
    expect(unplannedServerState({ code: '42883', message: 'function public.create_unplanned_team_session(...) does not exist' })).toBe('missing')
    expect(unplannedServerState({ code: '42501', message: 'FORBIDDEN' })).toBe('ready')
    expect(unplannedServerState({ message: 'TypeError: fetch failed' })).toBe('unknown')
  })
  it('an unplanned live session never takes the games of the generic reporting', () => {
    expect(reportableLiveSessions([{ id: 'a', unplanned: true }, { id: 'b', unplanned: false }, { id: 'c' }]).map((s) => s.id)).toEqual(['b', 'c'])
  })
})
