import { describe, expect, it, vi } from 'vitest'
import {
  applyImport, bracketProxyGet, fillRosters, mergePlayers, fetchImport, guessOurTeam, reachableTeams, importSourceOf, importedSettings, parseImportLink, planImport, readImportSource,
  toPlayers, type BracketGet, type ImportedBracket,
} from '../../src/lib/bracketImportCore'
import { handleBracket, routeBracket } from '../../cloudflare/riot-proxy/src/bracketRoute'
import type { TournamentMatch, TournamentOtherMatch, TournamentTeam } from '../../src/lib/tournaments'

// ── Fixtures: the shapes read on api.leamateur.pro on 05/12/2026 (trimmed), personal fields included on purpose ──────

const leaTeam = (id: number, name: string) => ({ id, ownerId: 9, name, abbreviation: name.slice(0, 3), hashtag: '#X', logo: 'https://x/l.png', contact: 'captain#1234' })
const cal = (id: number, a: [number, string, number], b: [number, string, number], played = true, playoffsGameId: number | null = null) => ({
  id, isPlayed: played, date: '2026-10-12T19:00:00.000Z', roundId: 1, playoffsGameId, updateClassification: true,
  calendarTeam: [{ calendarId: id, teamId: a[0], score: a[2], left: 1, team: leaTeam(a[0], a[1]) }, { calendarId: id, teamId: b[0], score: b[2], left: 0, team: leaTeam(b[0], b[1]) }],
})
const LEA_TOURNAMENT = {
  id: 21, name: 'OUATventure Saison 23', start: '2026-10-12T00:00:00.000Z', end: '2026-12-20T00:00:00.000Z', information: '<p>…</p>', regulationsLink: 'https://docs',
  division: [
    { id: 139, name: 'Division 1', playoffsId: 182, group: [
      { id: 477, name: '1A', round: [{ id: 1, weekNumber: 1, calendar: [cal(1, [1, 'Ascend Esport', 2], [2, 'Iron Wolves', 0]), cal(2, [3, 'Valkyr', 1], [4, 'Mistral', 2])] }] },
      { id: 478, name: '1B', round: [{ id: 2, weekNumber: 1, calendar: [cal(3, [5, 'Kitsune GG', 2], [6, 'Aurora Five', 1]), cal(4, [1, 'Ascend Esport', 0], [6, 'Aurora Five', 0], false)] }] },
    ] },
    { id: 140, name: 'Division 2', playoffsId: null, group: [] },
  ],
}
// 6 teams in a bracket of 8: two byes in round 1.
const po = (id: number, round: number, parts: Array<[number, string, string, boolean]>, state = 'DONE', totalGames = 3, calendarId: number | null = null) => ({
  id, nextMatchId: null, tournamentRoundText: String(round), state, totalGames, calendarId, playoffsId: 182, startTime: '2026-12-01T19:00:00.000Z',
  participants: parts.map(([pid, name, resultText, isWinner]) => ({ id: pid, name, resultText, isWinner, status: null, picture: 'https://x' })),
})
const LEA_PLAYOFFS = [
  po(10, 1, [[1, 'Ascend Esport', '0', true]], 'WALK_OVER'),
  po(11, 1, [[3, 'Valkyr', '2', true], [4, 'Mistral', '1', false]]),
  po(12, 1, [[5, 'Kitsune GG', '0', true]], 'WALK_OVER'),
  po(13, 1, [[6, 'Aurora Five', '2', true], [2, 'Iron Wolves', '0', false]]),
  po(14, 2, [[1, 'Ascend Esport', '2', true], [3, 'Valkyr', '1', false]]),
  po(15, 2, [[5, 'Kitsune GG', '2', true], [6, 'Aurora Five', '0', false]]),
  po(16, 3, [[1, 'Ascend Esport', '', false], [5, 'Kitsune GG', '', false]], 'SCHEDULED', 5),
]
const LEA_ROSTER = { data: leaTeam(1, 'x'), players: [
  { userId: 1, user: { nickname: 'n1', position: 'Top', summonerName: 'Kaito#EUW', twitter: 'tw', twitch: null, avatar: 'a' } },
  { userId: 2, user: { nickname: 'n2', position: 'Adc', summonerName: 'Rook #EUW', twitter: null } },
  { userId: 3, user: { nickname: 'n3', position: 'Mid', summonerName: 'no tag' } },
] }

const leaGet: BracketGet = async (path) => {
  if (path === '/leamateur/calendar/byTournament/21') return { data: LEA_TOURNAMENT, contentRange: null }
  if (path === '/leamateur/playoffs/182') return { data: LEA_PLAYOFFS, contentRange: null }
  if (/^\/leamateur\/team\/\d+$/.test(path)) return { data: LEA_ROSTER, contentRange: null }
  throw new Error(`unexpected ${path}`)
}

describe('links', () => {
  it('reads Leamateur and Toornament tournament links (https only)', () => {
    expect(parseImportLink('https://lol.leamateur.pro/tournaments/21')).toEqual({ provider: 'leamateur', tournamentId: '21', url: 'https://lol.leamateur.pro/tournaments/21' })
    expect(parseImportLink(' https://play.toornament.com/fr/tournaments/4537963264447029248/stages/ ')?.tournamentId).toBe('4537963264447029248')
    expect(parseImportLink('http://lol.leamateur.pro/tournaments/21')).toBeNull()
    expect(parseImportLink('https://lol.leamateur.pro/play-off')).toBeNull()
    expect(parseImportLink('https://evil.example/tournaments/21')).toBeNull()
    expect(parseImportLink('https://lol.leamateur.pro.evil.example/tournaments/21')).toBeNull()
    expect(parseImportLink('not a link')).toBeNull()
  })
  it('stores and reads back the source (provider, division, our team)', () => {
    const src = importSourceOf({ provider: 'leamateur', tournamentId: '21', divisionId: '139', url: 'https://lol.leamateur.pro/tournaments/21' }, '1')
    expect(src).toEqual({ provider: 'leamateur', url: 'https://lol.leamateur.pro/tournaments/21', externalId: '21-139-1' })
    expect(readImportSource(src)).toEqual({ link: parseImportLink(src!.url!), divisionId: '139', ourTeamKey: '1' })
    const to = importSourceOf({ provider: 'toornament', tournamentId: '453796326444702924', divisionId: null, url: 'https://play.toornament.com/en_US/tournaments/453796326444702924/' }, null)
    expect(to!.externalId).toBe('453796326444702924-0')
    expect(importSourceOf({ provider: 'manual', tournamentId: '', divisionId: null, url: '' }, null)).toBeNull()
    expect(readImportSource(to)?.ourTeamKey).toBeNull()
    expect(readImportSource({ provider: 'other', url: 'https://lol.leamateur.pro/tournaments/21', externalId: '99-1-1' })).toBeNull()
  })
})

describe('Leamateur', () => {
  it('maps a division: pools, the playoffs (byes left out), the formats, the rosters without personal data', async () => {
    const asked: string[] = []
    const b = await fetchImport(async (p, r) => { asked.push(p); return leaGet(p, r) }, parseImportLink('https://lol.leamateur.pro/tournaments/21')!, { groupName: 'Ascend Esport' })
    expect(b).toMatchObject({ name: 'OUATventure Saison 23 · Division 1', startsOn: '2026-10-12', endsOn: '2026-12-20', format: 'pools_single', teamCount: 6, divisionId: '139' })
    expect(b.divisions).toEqual([{ id: '139', name: 'Division 1' }, { id: '140', name: 'Division 2' }])
    expect(b.boByPhase).toEqual({ bracket: 'bo3', final: 'bo5' })
    expect(b.matches.filter((m) => m.stage.phase === 'pool')).toHaveLength(4)
    expect(b.matches.find((m) => m.key === 'lea:4')).toMatchObject({ done: false, scoreA: null })
    const bracket = b.matches.filter((m) => m.stage.phase === 'single')
    expect(bracket.map((m) => m.stage)).toEqual([
      { phase: 'single', roundFromEnd: 2 }, { phase: 'single', roundFromEnd: 2 }, { phase: 'single', roundFromEnd: 1 }, { phase: 'single', roundFromEnd: 1 }, { phase: 'single', roundFromEnd: 0 },
    ])
    expect(bracket.at(-1)).toMatchObject({ done: false, bo: 'bo5', scoreA: null })
    expect(b.teams).toHaveLength(6)
    // DECISIONS 06/12: our team (named like the group) is in the final against Kitsune GG: only that roster is read.
    expect(b.rostersFor).toBe('1')
    expect(asked.filter((p) => p.startsWith('/leamateur/team/'))).toEqual(['/leamateur/team/5'])
    expect(b.teams.find((t) => t.key === '5')!.players).toEqual([{ riotId: 'Kaito#EUW', role: 'TOP' }, { riotId: 'Rook#EUW', role: 'ADC' }])
    expect(b.teams.filter((t) => t.players.length)).toHaveLength(1)
    expect(JSON.stringify(b)).not.toMatch(/captain|twitter|nickname|ownerId|avatar/)
    // Our team unknown: no roster at all.
    const none = await fetchImport(leaGet, parseImportLink('https://lol.leamateur.pro/tournaments/21')!)
    expect(none.teams.every((t) => t.players.length === 0)).toBe(true)
  })
  it('a division without playoffs is a league; a bad answer is IMPORT_INVALID', async () => {
    const b = await fetchImport(leaGet, parseImportLink('https://lol.leamateur.pro/tournaments/21')!, { divisionId: '140' })
    expect(b).toMatchObject({ format: 'league', matches: [], teamCount: 2 })
    const bad: BracketGet = async () => ({ data: { id: 'x' }, contentRange: null })
    await expect(fetchImport(bad, parseImportLink('https://lol.leamateur.pro/tournaments/21')!)).rejects.toThrow('IMPORT_INVALID')
  })
  it('a roster that fails to load leaves the team without players', async () => {
    const get: BracketGet = async (p) => (p.startsWith('/leamateur/team/') ? Promise.reject(new Error('IMPORT_FAILED')) : leaGet(p))
    const b = await fetchImport(get, parseImportLink('https://lol.leamateur.pro/tournaments/21')!, { ourTeamKey: '1' })
    expect(b.teams.every((t) => t.players.length === 0)).toBe(true)
    expect(b.rostersMissing).toBe(1)
  })
})

// ── Toornament (viewer v2 shapes; double elimination: group 1 winner, 2 loser, 3 grand final) ────────────────────────

const T = 'tournaments/111111111111111111'
const ids = (n: number) => String(1000 + n)
const tMatch = (n: number, stage: string, group: string, round: string, a: string | null, b: string | null, sa: number | null, sb: number | null, status = 'completed', type = 'duel') => ({
  id: ids(n), stage_id: stage, group_id: group, round_id: round, number: 1, type, status, scheduled_datetime: '2026-12-12T14:00:00+01:00', played_at: null,
  opponents: [{ number: 1, participant: a ? { id: a, name: 'x', custom_fields: {} } : null, score: sa, result: null, forfeit: false }, { number: 2, participant: b ? { id: b, name: 'y' } : null, score: sb, result: null, forfeit: false }],
})
const TO: Record<string, unknown> = {
  [`/toornament/${T}`]: { id: '111111111111111111', name: 'Nova Open', full_name: 'Nova Open #6', scheduled_date_start: '2026-12-12', scheduled_date_end: '2026-12-13', contact: 'orga@example.com' },
  [`/toornament/${T}/stages`]: [{ id: '1', number: 1, name: 'Poules', type: 'pools', settings: {} }, { id: '2', number: 2, name: 'Playoffs', type: 'double_elimination', settings: { size: 4 } }],
  [`/toornament/${T}/groups`]: [{ id: '10', stage_id: '1', number: 1, name: 'A' }, { id: '20', stage_id: '2', number: 1, name: 'WB' }, { id: '21', stage_id: '2', number: 2, name: 'LB' }, { id: '22', stage_id: '2', number: 3, name: 'GF' }],
  [`/toornament/${T}/rounds`]: [
    { id: '100', stage_id: '1', group_id: '10', number: 1 }, { id: '200', stage_id: '2', group_id: '20', number: 1 }, { id: '201', stage_id: '2', group_id: '20', number: 2 },
    { id: '210', stage_id: '2', group_id: '21', number: 1 }, { id: '211', stage_id: '2', group_id: '21', number: 2 }, { id: '220', stage_id: '2', group_id: '22', number: 1 },
  ],
  [`/toornament/${T}/matches`]: [
    tMatch(1, '1', '10', '100', 'p1', 'p2', 1, 0), tMatch(2, '2', '20', '200', 'p1', 'p3', 2, 1), tMatch(3, '2', '20', '200', 'p2', 'p4', 0, 2),
    tMatch(4, '2', '20', '201', 'p1', 'p4', null, null, 'pending'), tMatch(5, '2', '21', '210', 'p3', 'p2', 2, 0), tMatch(6, '2', '22', '220', null, null, null, null, 'pending'),
    tMatch(7, '2', '21', '211', 'p3', null, null, null, 'pending', 'bye'),
  ],
}
const participants = Array.from({ length: 52 }, (_, i) => ({ id: i < 4 ? `p${i + 1}` : `9${i}`, name: i === 0 ? 'Ascend Esport' : `Team ${i}`, lineup: i === 0 ? [{ name: 'Kaito#EUW' }, { name: 'Vexa # EUW' }, { name: 'no tag' }] : [], custom_fields: { email: 'x@y' } }))
const toGet = vi.fn<BracketGet>(async (path, range) => {
  if (path === `/toornament/${T}/participants`) {
    const [from, to] = range!.split('=')[1].split('-').map(Number)
    return { data: participants.slice(from, to + 1).map((p) => ({ ...p, id: p.id.replace(/^p/, '') ? p.id : p.id })).map((p) => ({ ...p, id: /^p\d$/.test(p.id) ? String(Number(p.id.slice(1)) + 500) : p.id })), contentRange: `participants ${from}-${Math.min(to, 51)}/52` }
  }
  const data = TO[path]
  if (data === undefined) throw new Error(`unexpected ${path}`)
  const fixIds = (x: unknown): unknown => JSON.parse(JSON.stringify(x).replace(/"p(\d)"/g, (_, d) => `"${Number(d) + 500}"`))
  return { data: fixIds(data), contentRange: range ? `${range.split('=')[0]} 0-${(data as unknown[]).length - 1}/${(data as unknown[]).length}` : null }
})

describe('Toornament', () => {
  it('maps pools and a double elimination; pages the participants; a bye is no match', async () => {
    // Seen from p4 (key 504), whose next match is against Ascend Esport (501): only Ascend's lineup is kept.
    const b = await fetchImport(toGet, parseImportLink(`https://play.toornament.com/fr/${T}/`)!, { ourTeamKey: '504' })
    expect(b.teams.filter((t) => t.players.length).map((t) => t.key)).toEqual(['501'])
    expect(b).toMatchObject({ name: 'Nova Open #6', startsOn: '2026-12-12', endsOn: '2026-12-13', format: 'pools_double', teamCount: 4 })
    expect(b.teams).toHaveLength(52)
    expect(toGet.mock.calls.filter(([p]) => p.endsWith('/participants')).map(([, r]) => r)).toEqual(['participants=0-49', 'participants=50-99'])
    expect(b.teams[0]).toMatchObject({ name: 'Ascend Esport', players: [{ riotId: 'Kaito#EUW', role: 'TOP' }, { riotId: 'Vexa#EUW', role: 'JUNGLE' }] })
    expect(b.matches.map((m) => [m.key, m.stage])).toEqual([
      ['to:1001', { phase: 'pool', pool: 'A' }], ['to:1002', { phase: 'upper', roundFromEnd: 1 }], ['to:1003', { phase: 'upper', roundFromEnd: 1 }],
      ['to:1004', { phase: 'upper', roundFromEnd: 0 }], ['to:1005', { phase: 'lower', roundFromEnd: 1 }],
    ])
    expect(b.matches.find((m) => m.key === 'to:1004')).toMatchObject({ done: false, scoreA: null, playedAt: '2026-12-12T14:00:00+01:00' })
    expect(JSON.stringify(b)).not.toMatch(/orga@|x@y/)
  })
  it('a tournament with only a swiss stage is IMPORT_UNSUPPORTED', async () => {
    const get: BracketGet = async (p, r) => (p.endsWith('/stages') ? { data: [{ id: '1', number: 1, name: 'S', type: 'swiss' }], contentRange: null } : toGet(p, r))
    await expect(fetchImport(get, parseImportLink(`https://play.toornament.com/fr/${T}/`)!)).rejects.toThrow('IMPORT_UNSUPPORTED')
  })
})

// ── Players, our team, settings ─────────────────────────────────────────────────────────────────────────────────

describe('helpers', () => {
  it('keeps valid Riot IDs, the declared role once, then the order, a sixth as SUB', () => {
    expect(toPlayers([{ riotId: 'A#1', position: 'Mid' }, { riotId: 'B#1', position: 'Mid' }, { riotId: 'a#1' }, { riotId: 'C#1' }, { riotId: 'D#1' }, { riotId: 'E#1' }, { riotId: 'F#1' }]))
      .toEqual([{ riotId: 'A#1', role: 'MID' }, { riotId: 'B#1', role: 'TOP' }, { riotId: 'C#1', role: 'JUNGLE' }, { riotId: 'D#1', role: 'ADC' }, { riotId: 'E#1', role: 'SUPPORT' }, { riotId: 'F#1', role: 'SUB' }])
  })
  it('guesses our team from the group name', () => {
    const teams = [{ key: '1', name: 'Ascend Esport', players: [] }, { key: '2', name: 'Valkyr', players: [] }]
    expect(guessOurTeam(teams, 'Ascend Esport')).toBe('1')
    expect(guessOurTeam(teams, 'ascend')).toBe('1')
    expect(guessOurTeam(teams, 'Nova')).toBeNull()
  })
  it('settings for the dialog', async () => {
    const b = await fetchImport(leaGet, parseImportLink('https://lol.leamateur.pro/tournaments/21')!)
    expect(importedSettings(b)).toEqual({ name: b.name, startsOn: '2026-10-12', endsOn: '2026-12-20', format: 'pools_single', teamCount: 6, boByPhase: { bracket: 'bo3', final: 'bo5' } })
  })
})

// ── The plan and its writes ─────────────────────────────────────────────────────────────────────────────────────

const team = (id: string, name: string, players: TournamentTeam['players'] = []): TournamentTeam => ({ id, tournamentId: 't', name, opponentKey: null, opggUrl: null, players, poolName: null, seed: null })
const ourMatch = (over: Partial<TournamentMatch>): TournamentMatch => ({
  id: 'm', tournamentId: 't', calendarEventId: null, stage: null, opponentTeamId: null, bo: 'bo3', playedAt: null, ourScore: null, theirScore: null,
  result: null, resultSource: null, resultSetBy: null, askedLeadAt: null, askedManagerAt: null, ...over,
})

describe('planImport / applyImport', () => {
  it('a first import: teams (not ours), our path with its results, the other matches', async () => {
    const b = await fetchImport(leaGet, parseImportLink('https://lol.leamateur.pro/tournaments/21')!)
    const plan = planImport({ teams: [], matches: [], others: [] }, b, '1')
    expect(plan.teams.map((t) => t.input.name)).toEqual(['Iron Wolves', 'Valkyr', 'Mistral', 'Kitsune GG', 'Aurora Five'])
    expect(plan.ourMatches).toHaveLength(4) // 2 pool games, the round 2 win, the final
    expect(plan.ourMatches[0]).toMatchObject({ opponentKey: '2', result: { result: 'win', our: 2, their: 0 } })
    expect(plan.ourMatches[1]).toMatchObject({ opponentKey: '6', result: null }) // not played
    expect(plan.otherMatches).toHaveLength(5)

    const api = {
      tournamentSaveTeam: vi.fn(async (_t: string, id: string | null, input: { name: string }) => id ?? `team-${input.name}`),
      tournamentSaveMatch: vi.fn(async (_t: string, id: string | null, _input: unknown) => id ?? 'new-match'),
      tournamentSaveOtherMatch: vi.fn(async (_t: string, _id: string | null, _input: unknown) => 'om'),
      tournamentSetResult: vi.fn(async () => {}),
    }
    const res = await applyImport(api, 't', plan, [], b)
    expect(res).toEqual({ teams: 5, matches: 9, skipped: 0 })
    expect(api.tournamentSaveMatch.mock.calls[0][2]).toMatchObject({ stage: { phase: 'pool', pool: '1A' }, opponentTeamId: 'team-Iron Wolves', playedAt: '2026-10-12T19:00:00.000Z' })
    expect(api.tournamentSetResult).toHaveBeenCalledWith('new-match', 'win', 2, 0)
    expect(api.tournamentSaveOtherMatch.mock.calls[0][2]).toMatchObject({ teamAId: 'team-Valkyr', teamBId: 'team-Mistral', scoreA: 1, scoreB: 2 })
  })

  it('a refresh: same teams untouched, a given result never overwritten, a placed match keeps its slot, unchanged others skipped', async () => {
    const b = await fetchImport(leaGet, parseImportLink('https://lol.leamateur.pro/tournaments/21')!, { ourTeamKey: '1' })
    const roster = b.teams.find((t) => t.key === '5')!.players
    const teams = [team('iw', 'iron wolves', roster), team('va', 'Valkyr', []), team('mi', 'Mistral', roster)]
    const matches = [ourMatch({ id: 'pool1', stage: { phase: 'pool', pool: '1A' }, opponentTeamId: 'iw', result: 'loss', resultSource: 'manager', calendarEventId: 'ev1' })]
    const others: TournamentOtherMatch[] = [{ id: 'o1', tournamentId: 't', stage: { phase: 'pool', pool: '1A' }, teamAId: 'mi', teamBId: 'va', scoreA: 2, scoreB: 1, playedAt: null }]
    const plan = planImport({ teams, matches, others }, b, '1')
    expect(plan.teams.find((t) => t.input.name === 'Iron Wolves')).toBeUndefined()
    // Valkyr is out of our path: no roster to add, nothing written. Kitsune GG (our final) comes with its roster.
    expect(plan.teams.find((t) => t.input.name === 'Valkyr')).toBeUndefined()
    expect(plan.teams.find((t) => t.input.name === 'Kitsune GG')!.input.players).toHaveLength(2)
    const pool1 = plan.ourMatches.find((m) => m.id === 'pool1')!
    expect(pool1.result).toBeNull()
    // TV2: the slot, the format and the opponent stay; the empty date is filled.
    expect(pool1.input).toMatchObject({ calendarEventId: 'ev1', bo: 'bo3', playedAt: '2026-10-12T19:00:00.000Z' })
    expect(pool1.keepOpponentId).toBe('iw')
    // The pair flipped: the staff's 2-1 and teams stay, only the empty date is filled (TV1).
    expect(plan.otherMatches.find((m) => m.id === 'o1')).toMatchObject({ input: { scoreA: 2, scoreB: 1, playedAt: '2026-10-12T19:00:00.000Z' }, keepTeamIds: ['mi', 'va'] })
  })

  it('stops at the RPCs limits', () => {
    const many: ImportedBracket['teams'] = Array.from({ length: 130 }, (_, i) => ({ key: String(i), name: `T${i}`, players: [] }))
    const plan = planImport({ teams: [], matches: [], others: [] }, { teams: many, matches: [] }, null)
    expect(plan.teams).toHaveLength(128)
    expect(plan.skipped).toBe(2)
  })
})

// ── Cyber review TV1–TV5 (docs/AUDIT_SECURITE.md « Revue Tournois v2 »): regressions ────────────────────────────

describe('Cyber TV1–TV5', () => {
  const imp = (matches: ImportedBracket['matches'], teams: ImportedBracket['teams'] = [{ key: '1', name: 'Ascend', players: [] }, { key: '2', name: 'Valkyr', players: [] }, { key: '3', name: 'Mistral', players: [] }]) => ({ teams, matches })
  const teams = [team('va', 'Valkyr'), team('mi', 'Mistral'), team('as', 'Ascend')]
  const other = (over: Partial<TournamentOtherMatch> = {}): TournamentOtherMatch => ({ id: 'o1', tournamentId: 't', stage: { phase: 'single', roundFromEnd: 1 }, teamAId: 'va', teamBId: 'mi', scoreA: 2, scoreB: 1, playedAt: '2026-12-01T19:00:00Z', ...over })
  const m = (over: Partial<ImportedBracket['matches'][number]>): ImportedBracket['matches'][number] => ({ key: 'k', stage: { phase: 'single', roundFromEnd: 1 }, teamA: '2', teamB: '3', scoreA: null, scoreB: null, playedAt: null, bo: null, done: false, ...over })

  it('TV1: a score the staff set is never cleared nor rewritten by a refresh', () => {
    // The source has no score yet: nothing is written.
    expect(planImport({ teams, matches: [], others: [other()] }, imp([m({})]), '1').otherMatches).toEqual([])
    // The source says 0-2: the staff's 2-1 stays (nothing else to fill).
    expect(planImport({ teams, matches: [], others: [other()] }, imp([m({ scoreA: 0, scoreB: 2, done: true })]), '1').otherMatches).toEqual([])
    // Only an empty date is filled, the scores sent are the staff's.
    const dated = planImport({ teams, matches: [], others: [other({ playedAt: null })] }, imp([m({ scoreA: 0, scoreB: 2, playedAt: '2026-12-02T19:00:00Z' })]), '1').otherMatches
    expect(dated).toEqual([expect.objectContaining({ id: 'o1', input: expect.objectContaining({ scoreA: 2, scoreB: 1, playedAt: '2026-12-02T19:00:00Z' }), keepTeamIds: ['va', 'mi'] })])
    // An empty score is filled, in the stored order of the pair.
    const filled = planImport({ teams, matches: [], others: [other({ teamAId: 'mi', teamBId: 'va', scoreA: null, scoreB: null })] }, imp([m({ scoreA: 2, scoreB: 0, done: true })]), '1').otherMatches
    expect(filled[0].input).toMatchObject({ scoreA: 0, scoreB: 2 })
  })

  it('TV2: our match keeps its slot, date, format, opponent and result; only what is empty is filled', async () => {
    const mine = ourMatch({ id: 'm1', stage: { phase: 'single', roundFromEnd: 1 }, opponentTeamId: null, calendarEventId: 'ev', playedAt: '2026-12-03T18:00:00Z', bo: 'bo5', result: 'win', resultSource: 'manager' })
    const source = imp([m({ teamA: '1', teamB: '2', scoreA: 0, scoreB: 2, done: true, playedAt: '2026-12-09T20:00:00Z', bo: 'bo1' })], [{ key: '1', name: 'Ascend', players: [] }, { key: '2', name: 'Unknown Team', players: [] }])
    const plan = planImport({ teams, matches: [mine], others: [] }, source, '1')
    expect(plan.ourMatches).toEqual([expect.objectContaining({ id: 'm1', result: null, keepOpponentId: null, input: { stage: mine.stage, calendarEventId: 'ev', playedAt: '2026-12-03T18:00:00Z', bo: 'bo5' } })])
    // With every field set, a refresh writes nothing.
    const full = { ...mine, opponentTeamId: 'va' }
    expect(planImport({ teams, matches: [full], others: [] }, imp([m({ teamA: '1', teamB: '2', playedAt: '2026-12-09T20:00:00Z', bo: 'bo1' })]), '1').ourMatches).toEqual([])
    // Applied: an opponent the import cannot resolve never replaces the staff's one.
    const api = { tournamentSaveTeam: vi.fn(async () => 'x'), tournamentSaveMatch: vi.fn(async (_t: string, id: string | null, _i: unknown) => id ?? 'n'), tournamentSaveOtherMatch: vi.fn(async () => 'o'), tournamentSetResult: vi.fn(async () => {}) }
    await applyImport(api, 't', { teams: [], ourMatches: [{ id: 'm1', input: { stage: mine.stage }, opponentKey: '9', keepOpponentId: 'va', result: null }], otherMatches: [], skipped: 0 }, teams, { teams: [] })
    expect(api.tournamentSaveMatch.mock.calls[0][2]).toMatchObject({ opponentTeamId: 'va' })
  })

  it('TV3: an existing roster is kept; imported players are only added (free role, else SUB)', () => {
    expect(mergePlayers([{ riotId: 'A#1', role: 'TOP' }], [{ riotId: 'a#1', role: 'MID' }, { riotId: 'B#1', role: 'TOP' }, { riotId: 'C#1', role: 'MID' }]))
      .toEqual([{ riotId: 'A#1', role: 'TOP' }, { riotId: 'B#1', role: 'SUB' }, { riotId: 'C#1', role: 'MID' }])
    const staffTeam = team('va', 'Valkyr', [{ riotId: 'Staff#EUW', role: 'MID' }])
    const vs = [m({ teamA: '1', teamB: '2' })]
    const plan = planImport({ teams: [staffTeam, team('mi', 'Mistral')], matches: [], others: [] }, imp(vs, [{ key: '1', name: 'Ascend', players: [] }, { key: '2', name: 'Valkyr', players: [{ riotId: 'Other#EUW', role: 'MID' }] }]), '1')
    expect(plan.teams).toEqual([{ id: 'va', key: '2', input: { name: 'Valkyr', opponentKey: null, opggUrl: null, players: [{ riotId: 'Staff#EUW', role: 'MID' }, { riotId: 'Other#EUW', role: 'SUB' }], poolName: null, seed: null } }])
    // Nothing new to add: not written.
    expect(planImport({ teams: [staffTeam], matches: [], others: [] }, imp(vs, [{ key: '2', name: 'Valkyr', players: [{ riotId: 'staff#euw', role: 'TOP' }] }]), '1').teams).toEqual([])
  })

  it('TV4: a body read that times out is a 504 with the CORS headers', async () => {
    const body = new ReadableStream({ pull: () => { throw new DOMException('The operation timed out.', 'TimeoutError') } })
    const res = await handleBracket(new Request('https://proxy.example/bracket/leamateur/tournaments', { headers: { authorization: 'Bearer x' } }), {},
      { verifyUser: async () => ({ sub: 'u' }), fetchUpstream: async () => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }) })
    expect(res.status).toBe(504)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.json()).toEqual({ error: 'upstream_unreachable' })
  })

  it('TV5: past the per-minute limit, the remaining rosters are not asked and are counted', async () => {
    let rosterCalls = 0
    const get: BracketGet = async (p) => {
      if (p.startsWith('/leamateur/team/')) { rosterCalls++; if (rosterCalls > 2) throw new Error('IMPORT_RATE_LIMITED'); return { data: LEA_ROSTER, contentRange: null } }
      return leaGet(p)
    }
    // In the pools only (no bracket yet): our pool's five other teams are reachable.
    const raw = await fetchImport(get, parseImportLink('https://lol.leamateur.pro/tournaments/21')!)
    const pools = { ...raw, matches: raw.matches.filter((x) => x.stage.phase === 'pool'), teams: raw.teams.map((t) => ({ ...t, pool: '1A' })) }
    const b = await fillRosters(get, pools, '1')
    expect(b.rostersMissing).toBe(3)
    expect(b.teams.filter((t) => t.players.length > 0)).toHaveLength(2)
    expect(rosterCalls).toBeLessThanOrEqual(5) // no retry storm
    expect((await fillRosters(leaGet, pools, '1')).rostersMissing).toBe(0)
  })
})

// ── The proxy call (app side) ───────────────────────────────────────────────────────────────────────────────────

describe('bracketProxyGet', () => {
  const ok = (body: unknown, headers: Record<string, string> = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers }))
  it('calls the Worker with the token and the Range, returns Content-Range', async () => {
    const f = ok([1], { 'content-range': 'matches 0-0/1' })
    const r = await bracketProxyGet('https://proxy.example/', 'tok', '/toornament/tournaments/12/matches', 'matches=0-127', f as never)
    expect(r).toEqual({ data: [1], contentRange: 'matches 0-0/1' })
    expect(f).toHaveBeenCalledWith('https://proxy.example/bracket/toornament/tournaments/12/matches', { headers: { Authorization: 'Bearer tok', Range: 'matches=0-127' } })
  })
  it('refuses what the Worker would refuse, and names its errors', async () => {
    await expect(bracketProxyGet('', 'tok', '/leamateur/tournaments', null)).rejects.toThrow('NOT_CONFIGURED')
    await expect(bracketProxyGet('https://p', null, '/leamateur/tournaments', null)).rejects.toThrow('LOGIN_REQUIRED')
    await expect(bracketProxyGet('https://p', 't', '/leamateur/auth/login', null)).rejects.toThrow('IMPORT_FAILED')
    await expect(bracketProxyGet('https://p', 't', '/leamateur/team/1?x=1', null)).rejects.toThrow('IMPORT_FAILED')
    await expect(bracketProxyGet('https://p', 't', '/toornament/tournaments/1/matches', 'matches=0-127, 0-1')).rejects.toThrow('IMPORT_FAILED')
    for (const [status, code] of [[401, 'LOGIN_REQUIRED'], [404, 'NOT_FOUND'], [429, 'IMPORT_RATE_LIMITED'], [503, 'NOT_CONFIGURED'], [500, 'IMPORT_FAILED']] as const) {
      await expect(bracketProxyGet('https://p', 't', '/leamateur/tournaments', null, (async () => new Response('{}', { status })) as never)).rejects.toThrow(code)
    }
  })
})

// ── The Worker route ────────────────────────────────────────────────────────────────────────────────────────────

describe('Worker /bracket route', () => {
  const u = (p: string) => new URL(`https://proxy.example${p}`)
  it('allow-lists the paths, refuses a query, a write, a bad Range', () => {
    expect(routeBracket('GET', u('/bracket/leamateur/team/12'), null)).toEqual({ ok: true, provider: 'leamateur', upstream: 'https://api.leamateur.pro/team/12', range: null })
    expect(routeBracket('GET', u('/bracket/toornament/tournaments/12/matches'), 'matches=0-127')).toMatchObject({ ok: true, upstream: 'https://api.toornament.com/viewer/v2/tournaments/12/matches', range: 'matches=0-127' })
    expect(routeBracket('POST', u('/bracket/leamateur/tournaments'), null)).toMatchObject({ ok: false, status: 405 })
    expect(routeBracket('GET', u('/bracket/leamateur/auth/login'), null)).toMatchObject({ ok: false, status: 403 })
    expect(routeBracket('GET', u('/bracket/leamateur/team/12?admin=1'), null)).toMatchObject({ ok: false, status: 400 })
    expect(routeBracket('GET', u('/bracket/leamateur/team/../user/me'), null)).toMatchObject({ ok: false })
    expect(routeBracket('GET', u('/bracket/other/x'), null)).toMatchObject({ ok: false, status: 404 })
    expect(routeBracket('GET', u('/bracket/toornament/tournaments/12/matches'), 'participants=0-49')).toMatchObject({ ok: false, status: 400 })
    expect(routeBracket('GET', u('/bracket/toornament/tournaments/12/matches'), 'matches=0-500')).toMatchObject({ ok: false, status: 400 })
    expect(routeBracket('GET', u('/bracket/toornament/tournaments/12'), 'matches=0-1')).toMatchObject({ ok: false, status: 400 })
  })

  const user = async () => ({ sub: 'u1' })
  const req = (p: string, headers: Record<string, string> = {}) => new Request(`https://proxy.example${p}`, { headers: { authorization: 'Bearer x', ...headers } })
  it('needs a signed-in account, applies its limit, adds the key server side only', async () => {
    const up = vi.fn(async () => new Response('[{"id":1}]', { status: 206, headers: { 'content-type': 'application/json; charset=utf-8', 'content-range': 'matches 0-0/1', 'set-cookie': 'a=b' } }))
    expect((await handleBracket(req('/bracket/leamateur/tournaments'), {}, { verifyUser: async () => null, fetchUpstream: up })).status).toBe(401)
    expect((await handleBracket(req('/bracket/leamateur/tournaments'), {}, { verifyUser: async () => ({ sub: 'a', is_anonymous: true }), fetchUpstream: up })).status).toBe(401)
    const limited = { BRACKET_LIMITER: { limit: async () => ({ success: false }) } }
    expect((await handleBracket(req('/bracket/leamateur/tournaments'), limited, { verifyUser: user, fetchUpstream: up })).status).toBe(429)
    expect((await handleBracket(req('/bracket/toornament/tournaments/12'), {}, { verifyUser: user, fetchUpstream: up })).status).toBe(503)
    expect(up).not.toHaveBeenCalled()

    const res = await handleBracket(req('/bracket/toornament/tournaments/12/matches', { range: 'matches=0-127', 'x-api-key': 'client-try' }), { TOORNAMENT_API_KEY: 'secret' }, { verifyUser: user, fetchUpstream: up })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('matches 0-0/1')
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(await res.text()).toBe('[{"id":1}]')
    const [url, init] = up.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.toornament.com/viewer/v2/tournaments/12/matches')
    expect(init.headers).toEqual({ accept: 'application/json', 'x-api-key': 'secret', range: 'matches=0-127' })
    expect(init.redirect).toBe('error')
    // Leamateur never receives the key.
    await handleBracket(req('/bracket/leamateur/team/3'), { TOORNAMENT_API_KEY: 'secret' }, { verifyUser: user, fetchUpstream: up })
    expect((up.mock.calls[1] as unknown as [string, RequestInit])[1].headers).toEqual({ accept: 'application/json' })
  })
  it('refuses a non-JSON, too large or failing upstream', async () => {
    const run = (r: Response | Error) => handleBracket(req('/bracket/leamateur/tournaments'), {}, { verifyUser: user, fetchUpstream: async () => { if (r instanceof Error) throw r; return r } })
    expect((await run(new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }))).status).toBe(502)
    expect((await run(new Response('x'.repeat(10), { status: 200, headers: { 'content-type': 'application/json', 'content-length': String(3 * 1024 * 1024) } }))).status).toBe(502)
    expect((await run(new Response('[' + '1,'.repeat(1_100_000) + '1]', { status: 200, headers: { 'content-type': 'application/json' } }))).status).toBe(502)
    expect((await run(new Response('{}', { status: 404 }))).status).toBe(404)
    expect((await run(new Response('{}', { status: 403 }))).status).toBe(502)
    expect((await run(new Error('timeout'))).status).toBe(504)
  })
})

// ── DECISIONS 06/12 « Confidentialité des tournois »: rosters only for the teams ours can still meet ───────────────

describe('reachableTeams', () => {
  const T = (key: string, pool: string | null = null) => ({ key, name: `T${key}`, players: [{ riotId: `P${key}#EUW`, role: 'TOP' as const }], pool })
  const M = (stage: ImportedBracket['matches'][number]['stage'], a: string | null, b: string | null, sa: number | null = null, sb: number | null = null): ImportedBracket['matches'][number] =>
    ({ key: `${a}-${b}-${JSON.stringify(stage)}`, stage, teamA: a, teamB: b, scoreA: sa, scoreB: sb, playedAt: null, bo: null, done: sa !== null })
  const set = (x: Set<string>) => [...x].sort()

  it('no team of ours: nobody', () => {
    expect(set(reachableTeams({ teams: [T('1'), T('2')], matches: [M({ phase: 'single', roundFromEnd: 0 }, '1', '2')] }, null))).toEqual([])
  })
  it('in the pools: our pool only (by the teams and by the matches), never another pool', () => {
    const teams = [T('1', 'A'), T('2', 'A'), T('3', 'A'), T('4', 'B'), T('5', 'B')]
    const matches = [M({ phase: 'pool', pool: 'A' }, '1', '2', 2, 0), M({ phase: 'pool', pool: 'B' }, '4', '5'), M({ phase: 'pool', pool: 'A' }, '3', '6')]
    expect(set(reachableTeams({ teams, matches }, '1'))).toEqual(['2', '3', '6'])
  })
  it('in a bracket: the current opponent and the match beside ours; then the winner beside; nobody once out', () => {
    const q = (a: string, b: string, sa: number | null = null, sb: number | null = null) => M({ phase: 'single', roundFromEnd: 2 }, a, b, sa, sb)
    const teams = ['1', '2', '3', '4', '5', '6', '7', '8'].map((k) => T(k))
    // Quarter-finals listed top to bottom: 1-2 beside 3-4, 5-6 beside 7-8.
    const pending = [q('1', '2'), q('3', '4'), q('5', '6'), q('7', '8')]
    expect(set(reachableTeams({ teams, matches: pending }, '1'))).toEqual(['2', '3', '4'])
    const played = [q('1', '2', 2, 0), q('3', '4', 0, 2), q('5', '6', 2, 1), q('7', '8')]
    expect(set(reachableTeams({ teams, matches: played }, '1'))).toEqual(['4'])
    expect(set(reachableTeams({ teams, matches: played }, '2'))).toEqual([])
    // The semi drawn: our opponent, and the other semi's two teams.
    const semis = [...played, M({ phase: 'single', roundFromEnd: 1 }, '1', '4'), M({ phase: 'single', roundFromEnd: 1 }, '5', null)]
    expect(set(reachableTeams({ teams, matches: semis }, '1'))).toEqual(['4', '5'])
  })
  it('a double elimination: after the upper final, the lower final; the grand final opponent only', () => {
    const teams = ['1', '2', '3', '4'].map((k) => T(k))
    const matches = [M({ phase: 'upper', roundFromEnd: 0 }, '1', '2', 2, 1), M({ phase: 'lower', roundFromEnd: 0 }, '2', '3')]
    expect(set(reachableTeams({ teams, matches }, '1'))).toEqual(['2', '3'])
    const gf = [...matches, M({ phase: 'grand_final', fromLower: false, reset: false }, '1', '3')]
    expect(set(reachableTeams({ teams, matches: gf }, '1'))).toEqual(['3'])
  })
  it('planImport keeps no roster of a team ours cannot meet', () => {
    const teams = [T('1', 'A'), T('2', 'A'), T('3', 'B')]
    const plan = planImport({ teams: [], matches: [], others: [] }, { teams, matches: [M({ phase: 'pool', pool: 'A' }, '1', '2')] }, '1')
    expect(plan.teams.map((t) => [t.input.name, t.input.players.length])).toEqual([['T2', 1], ['T3', 0]])
    // No team of ours chosen: no roster at all.
    expect(planImport({ teams: [], matches: [], others: [] }, { teams, matches: [] }, null).teams.every((t) => t.input.players.length === 0)).toBe(true)
  })
})
