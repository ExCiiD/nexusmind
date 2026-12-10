import { describe, expect, it } from 'vitest'
import type { Group } from '../../src/lib/collab'
import type { Tournament, TournamentMatch } from '../../src/lib/tournaments'
import {
  boOf, bracketConfig, branches, canManageTournaments, isActiveTournament, missingFields, sortTournaments, canSetReminder, initialsOf, opggPlayerUrl, ourMatches, parseOpggMulti, poolRecord,
  prefillNext, reminderState, roundMenu, safeOpgg, stageFromMenu, stageLabel, weekKeyOf,
} from '../../src/lib/tournamentView'

const T = (over: Partial<Tournament> = {}): Tournament => ({
  id: 't1', groupId: 'g', seriesId: null, name: 'Ligue Nova · Div 2', color: '#e0607a', logoPath: null, kind: 'regular', format: 'pools_double',
  bracketSize: 8, teamCount: null, boByPhase: null, importSource: null, grandFinalReset: false, thirdPlaceMatch: false, startsOn: '2026-10-05', endsOn: '2026-12-20', gamesPerWeek: 1, defaultBo: 'bo3',
  reminderWeekday: 1, reminderHour: 10, status: 'ongoing', finalPlaceFrom: null, finalPlaceTo: null, finishedAt: null, ...over,
})
const M = (id: string, over: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id, tournamentId: 't1', calendarEventId: null, stage: null, opponentTeamId: null, bo: 'bo3', playedAt: null, ourScore: null, theirScore: null,
  result: null, resultSource: null, resultSetBy: null, askedLeadAt: null, askedManagerAt: null, ...over,
})
const group = (myRole: Group['myRole'], extra: Partial<Group> = {}): Group => ({
  id: 'g', name: 'SLAY', kind: 'team', myRole, myStaffRoles: [], members: [
    { userId: 'mira', role: 'manager', isCaptain: false, displayName: 'Mira', riotId: null, joinedAt: '' },
    { userId: 'kael', role: 'coach', isCaptain: false, displayName: 'Kael', riotId: null, joinedAt: '' },
  ], sharing: { shareReviews: true, shareStats: true, shareTeam: true, shareWellbeing: false }, ...extra,
} as unknown as Group)
const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}(${Object.values(o).join(',')})` : k)

describe('Lot 26 · tournaments, rights and identity', () => {
  it('lets owner, managers and the head coach manage, not the assistant coach nor a player', () => {
    expect(canManageTournaments(group('owner'))).toBe(true)
    expect(canManageTournaments(group('manager'))).toBe(true)
    expect(canManageTournaments(group('coach'))).toBe(true)
    expect(canManageTournaments(group('coach', { myCoachLevel: 'assistant' }))).toBe(false)
    expect(canManageTournaments(group('player'))).toBe(false)
  })

  it('gives the reminder to the referent manager, else the managers, else the owner (P9)', () => {
    expect(canSetReminder(group('manager', { referentManager: 'mira' }), 'mira')).toBe(true)
    expect(canSetReminder(group('owner', { referentManager: 'mira' }), 'me')).toBe(false)
    expect(canSetReminder(group('manager', { referentManager: null }), 'x')).toBe(true)
    expect(canSetReminder(group('owner', { members: [] } as Partial<Group>), 'me')).toBe(true)
  })

  it('writes the pill initials', () => {
    expect(initialsOf('Ligue Nova · Div 2')).toBe('LN')
    expect(initialsOf('Nova Open #5')).toBe('NO')
    expect(initialsOf('Hextech')).toBe('H')
  })
})

describe('Lot 26 · tournaments, our path', () => {
  const cfg = bracketConfig(T())
  it('names the stages and builds the round menu of the bracket', () => {
    expect(cfg).toEqual({ format: 'double', size: 8, grandFinalReset: false, thirdPlaceMatch: false })
    expect(stageLabel(cfg, { phase: 'upper', roundFromEnd: 1 }, t)).toBe('tournament.round.semi · tournament.stage.upper')
    expect(stageLabel(cfg, { phase: 'lower', roundFromEnd: 3 }, t)).toBe('tournament.round.tour(1) · tournament.stage.lower')
    expect(stageLabel(cfg, { phase: 'pool', pool: 'B' }, t)).toBe('tournament.stage.poolNamed(B)')
    expect(roundMenu(cfg, true).map((x) => x.key)).toEqual(['pool', '2', '1', '0'])
    expect(stageFromMenu(cfg, 1, 'upper')).toEqual({ phase: 'upper', roundFromEnd: 1 })
    expect(stageFromMenu(bracketConfig(T({ format: 'single_elim' })), 0, 'lower')).toEqual({ phase: 'single', roundFromEnd: 0 })
  })

  it('pre-fills the next match: the pool, the first bracket match once qualified, then what our last result leads to', () => {
    expect(prefillNext(T(), [M('p1', { stage: { phase: 'pool' }, result: 'win' })]).stage).toEqual({ phase: 'pool' })
    const quarter = M('q', { stage: { phase: 'upper', roundFromEnd: 2 } })
    expect(prefillNext(T(), [M('p1', { stage: { phase: 'pool' }, result: 'win' }), quarter]).stage).toEqual({ phase: 'upper', roundFromEnd: 2 })
    const won = { ...quarter, result: 'win' as const }
    expect(prefillNext(T(), [won]).stage).toEqual({ phase: 'upper', roundFromEnd: 1 })
    const lost = { ...quarter, result: 'loss' as const }
    // A quarter lost in the upper bracket drops to the lower bracket's first round (« Tour 1 », the user's example).
    expect(prefillNext(T(), [lost]).stage).toEqual({ phase: 'lower', roundFromEnd: 3 })
    expect(prefillNext(T({ format: 'single_elim' }), [M('f', { stage: { phase: 'single', roundFromEnd: 0 }, result: 'loss' })]).end).toEqual({ kind: 'out', placeFrom: 2, placeTo: 2 })
    expect(branches(T(), { phase: 'upper', roundFromEnd: 1 })).toEqual({
      win: { kind: 'match', stage: { phase: 'upper', roundFromEnd: 0 } },
      loss: { kind: 'match', stage: { phase: 'lower', roundFromEnd: 2 } },
    })
  })

  it('sorts our matches by date and counts the pool', () => {
    const events = new Map([['e1', { startsAt: '2026-11-21T19:00:00Z' }]])
    const list = [M('b', { playedAt: '2026-11-28T19:00:00Z' }), M('a', { calendarEventId: 'e1' }), M('c')]
    expect(ourMatches({ matches: list }, 't1', events).map((m) => m.id)).toEqual(['a', 'b', 'c'])
    const pool = [M('1', { stage: { phase: 'pool' }, result: 'win' }), M('2', { stage: { phase: 'pool' }, result: 'forfeit_loss' }), M('3', { stage: { phase: 'pool' } })]
    expect(poolRecord(pool)).toEqual({ wins: 1, losses: 1, played: 2, total: 3 })
  })
})

describe('Lot 26 · tournaments, the weekly reminder', () => {
  const monday10 = new Date(2026, 10, 30, 10, 30) // Monday 30 November 2026
  it('keys the week by its Monday', () => {
    expect(weekKeyOf(new Date(2026, 11, 6, 22))).toBe('2026-11-30')
    expect(weekKeyOf(monday10)).toBe('2026-11-30')
  })
  it('is due after its day and hour, not when skipped or already on the Planning', () => {
    const b = { weeks: [], matches: [] }
    expect(reminderState(T(), b, new Map(), monday10)).toBe('due')
    expect(reminderState(T({ reminderHour: 11 }), b, new Map(), monday10)).toBe('later')
    expect(reminderState(T(), { weeks: [{ tournamentId: 't1', weekKey: '2026-11-30', state: 'skipped' }], matches: [] }, new Map(), monday10)).toBe('skipped')
    const placed = { weeks: [], matches: [M('m', { calendarEventId: 'e' })] }
    expect(reminderState(T(), placed, new Map([['e', { startsAt: new Date(2026, 11, 3, 20).toISOString() }]]), monday10)).toBe('scheduled')
    expect(reminderState(T({ kind: 'oneshot' }), b, new Map(), monday10)).toBe('off')
    expect(reminderState(T({ endsOn: '2026-11-01' }), b, new Map(), monday10)).toBe('off')
  })
})

describe('Lot 26 · tournaments, OP.GG', () => {
  it('reads a multi-search link, roles in order, a sixth name as sub', () => {
    const p = parseOpggMulti('https://www.op.gg/multisearch/euw?summoners=Fenrir%23IW1,Skoll%23IW2,Hati%23IW3,Garm%23IW4,Vali%23IW5,Sub%23IW6')
    expect(p?.region).toBe('euw')
    expect(p?.players.map((x) => x.role)).toEqual(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'SUB'])
    expect(p?.players[0].riotId).toBe('Fenrir#IW1')
    expect(parseOpggMulti('https://evil.example/multisearch/euw?summoners=a')).toBeNull()
    expect(parseOpggMulti('pas un lien')).toBeNull()
  })
  it('only keeps https op.gg addresses', () => {
    expect(safeOpgg('https://www.op.gg/multisearch/euw?summoners=a')).toContain('op.gg')
    expect(safeOpgg('javascript:alert(1)')).toBeNull()
    expect(safeOpgg('http://op.gg/x')).toBeNull()
    expect(opggPlayerUrl('Fenrir#IW1')).toBe('https://op.gg/lol/summoners/euw/Fenrir-IW1')
  })
})

describe('Tournois v2: drafts, team count, formats per phase', () => {
  it('a draft reads as a single-elimination bracket of 8 until it is completed', () => {
    const draft = T({ format: null, bracketSize: null, gamesPerWeek: null, reminderWeekday: null, reminderHour: null })
    expect(bracketConfig(draft)).toMatchObject({ format: 'single', size: 8 })
    expect(missingFields(draft)).toEqual(['format', 'gamesPerWeek', 'reminder'])
    expect(missingFields(T())).toEqual([])
    expect(missingFields(T({ kind: 'oneshot', format: 'league', bracketSize: null, teamCount: null }))).toEqual(['teams'])
    expect(missingFields(T({ format: 'double_elim', bracketSize: null }))).toEqual(['teams'])
  })
  it('the team count gives the bracket and its byes; 2 teams is a single final', () => {
    expect(bracketConfig(T({ teamCount: 5, bracketSize: 8 }))).toMatchObject({ format: 'double', size: 8, teamCount: 5 })
    expect(bracketConfig(T({ teamCount: 3, bracketSize: null }))).toMatchObject({ size: 4, teamCount: 3 })
    expect(bracketConfig(T({ format: 'double_elim', teamCount: 2, bracketSize: 2 }))).toMatchObject({ format: 'single', size: 2 })
  })
  it('each match takes its phase format', () => {
    const t = T({ boByPhase: { pool: 'bo1', bracket: 'bo3', final: 'bo5' }, defaultBo: 'bo3' })
    expect(boOf(t, { phase: 'pool' })).toBe('bo1')
    expect(boOf(t, { phase: 'upper', roundFromEnd: 2 })).toBe('bo3')
    expect(boOf(t, { phase: 'grand_final', fromLower: true, reset: false })).toBe('bo5')
    expect(boOf(T({ defaultBo: 'bo1' }), { phase: 'pool' })).toBe('bo1')
  })
  it('active first by start, then the past ones, last finished first', () => {
    const list = [
      T({ id: 'a', status: 'finished', endsOn: '2026-10-01' }), T({ id: 'b', status: 'ongoing', startsOn: '2026-11-01' }),
      T({ id: 'c', status: 'planned', startsOn: '2026-10-15' }), T({ id: 'd', status: 'cancelled', endsOn: '2026-11-20' }),
    ]
    const { active, past } = sortTournaments(list)
    expect(active.map((x) => x.id)).toEqual(['c', 'b'])
    expect(past.map((x) => x.id)).toEqual(['d', 'a'])
    expect(isActiveTournament({ status: 'finished' })).toBe(false)
  })
})
