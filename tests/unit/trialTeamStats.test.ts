import { describe, it, expect, vi, beforeEach } from 'vitest'
import { REFERENCE_MIN_GAMES, trialTeamStats, type TeamRosterRef } from '../../src/lib/trialTeamStatsCore'
import { linkedIdentities, loadTrialCompare, loadTrialTeamStats, trialWindow } from '../../src/lib/trialTeamStatsData'
import { resetLobbyFormCacheForTests } from '../../src/lib/lobbyFormData'
import { aggregateMatchLike, matchLikeFromRiot } from '../../src/lib/scoutingCore'

const P = (c: string) => c.repeat(30)
const NOW = Date.UTC(2026, 10, 30, 12)
const DAY = 86_400_000
const WINDOW = { from: Date.UTC(2026, 10, 18), to: Date.UTC(2026, 11, 3) }

function part(puuid: string, over: Record<string, unknown> = {}) {
  return {
    puuid, teamId: 100, win: true, championName: 'Jinx', teamPosition: 'BOTTOM', kills: 5, deaths: 2, assists: 7,
    totalMinionsKilled: 200, neutralMinionsKilled: 10, goldEarned: 11000, totalDamageDealtToChampions: 20000, totalDamageTaken: 15000,
    timeCCingOthers: 20, visionScore: 30, wardsPlaced: 12, wardsKilled: 3, detectorWardsPurchased: 2, champExperience: 14000, ...over,
  }
}
let n = 0
/** A team game: the trial player (t), the ADC starter (a) when `withStarter`, a mid starter (m), and an enemy. */
function body(queueId: number, at: number, mine: Record<string, unknown> = {}, opts: { withTrial?: boolean; withStarter?: boolean; duration?: number } = {}) {
  n++
  const parts = [
    ...(opts.withTrial === false ? [] : [part(P('t'), mine)]),
    ...(opts.withStarter ? [part(P('a'), { totalDamageDealtToChampions: 15000, goldEarned: 10000 })] : []),
    part(P('m'), { championName: 'Ahri', teamPosition: 'MIDDLE', totalDamageDealtToChampions: 25000, goldEarned: 12000 }),
    part(P('x'), { teamId: 200, win: false }),
  ]
  return { metadata: { matchId: `EUW1_${n}` }, info: { queueId, gameDuration: opts.duration ?? 1800, gameEndTimestamp: at, participants: parts } }
}
const player = { id: 'c1', displayName: 'Talon', ign: 'Talon', puuid: P('t') }
const at = (d: number) => Date.UTC(2026, 10, d, 20)
const ROSTER: TeamRosterRef[] = [
  { id: 'r-adc', displayName: 'Rook', ign: 'Rook', puuid: P('a'), role: 'ADC', status: 'starter' },
  { id: 'r-mid', displayName: 'Nyra', ign: 'Nyra', puuid: P('m'), role: 'MID', status: 'starter' },
  { id: 'r-adc2', displayName: 'Sub', ign: 'Sub', puuid: P('s'), role: 'ADC', status: 'substitute' },
]

describe('trialTeamStats', () => {
  beforeEach(() => { n = 0 })

  it('is the same row as the team stats page for the same player and games', () => {
    const games = [body(440, at(20)), body(440, at(21), { win: false, kills: 1, deaths: 6 }), body(440, at(22), { championName: 'Kaisa' })]
    const out = trialTeamStats(player, { riot: games, customs: [] }, { window: WINDOW, now: NOW })
    const team = aggregateMatchLike({ id: 't', members: [{ id: 'c1', displayName: 'Talon', ign: 'Talon', role: '', puuid: P('t') }] }, games.map(matchLikeFromRiot), 1) as { players: unknown[] }
    expect(out.stats).toEqual(team.players[0])
    expect(out).toMatchObject({ games: 3, sources: { flex: 3, scrim: 0, tournament: 0 }, sourceWins: { flex: 2, scrim: 0, tournament: 0 } })
  })

  it('one row per game in date order (the sparkline), each the same aggregator on that game alone; the window applies', () => {
    const out = trialTeamStats(player, { riot: [body(440, at(22), { kills: 9 }), body(440, at(20), { kills: 1 }), body(440, at(10))], customs: [] }, { window: WINDOW, now: NOW })
    expect(out.perGame.map((g) => [g.matchId, g.values.averages.kills, g.values.gamesPlayed])).toEqual([['EUW1_2', 1, 1], ['EUW1_1', 9, 1]])
    expect(out.games).toBe(2)
  })

  it('the game duration in seconds on each per-game row and as a mean beside the averages and the reference', () => {
    const out = trialTeamStats(player, { riot: [body(440, at(20), {}, { duration: 1500 }), body(440, at(21), {}, { duration: 2100 })], customs: [] }, { window: WINDOW, now: NOW })
    expect(out.perGame.map((g) => g.durationSec)).toEqual([1500, 2100])
    expect(out.avgDurationSec).toBe(1800)
    // VS/min straight from the row: 30 vision over 25 minutes.
    expect(out.perGame[0].values.averages.visionScore / (out.perGame[0].durationSec / 60)).toBeCloseTo(1.2)
    const starterGames = Array.from({ length: REFERENCE_MIN_GAMES }, (_, i) => body(440, at(19 + i), {}, { withTrial: false, withStarter: true, duration: 1200 + i * 300 }))
    const ref = trialTeamStats(player, { riot: [], customs: [] }, { window: WINDOW, role: 'ADC', roster: ROSTER, rosterGames: { riot: starterGames, customs: [] }, now: NOW })
    expect(ref.reference).toMatchObject({ kind: 'starter', avgDurationSec: 1800 })
    expect(ref.avgDurationSec).toBeNull()
    expect(trialTeamStats(player, { riot: [], customs: [] }, { now: NOW }).reference.avgDurationSec).toBeNull()
  })

  it('scrim and tournament rows by name, Riot custom games as scrims, a scrim on both counted once', () => {
    const row = (gameType: string, durationSec: number, champ: string, name = 'talon', day = 21) => ({
      gameType, durationSec, gameDate: new Date(at(day)).toISOString(), participantsJson: JSON.stringify([
        { playerName: name, teamId: 100, win: true, championName: champ, kills: 3, deaths: 3, assists: 3 },
        { playerName: 'Enemy', teamId: 200, win: false, championName: 'Zed', kills: 3, deaths: 3, assists: 3 },
      ]),
    })
    const riotScrim = body(0, at(21), { championName: 'Azir' }, { duration: 2000 })
    const out = trialTeamStats(player, { riot: [body(440, at(20)), riotScrim, riotScrim], customs: [
      row('scrim', 2000, 'Azir'), row('scrim', 1700, 'Jinx'), row('tournament', 1900, 'Jinx'), row('scrim', 1800, 'Jinx', 'someone else'), row('scrim', 1800, 'Jinx', 'talon', 5),
    ] }, { window: WINDOW, now: NOW })
    expect(out.sources).toEqual({ flex: 1, scrim: 2, tournament: 1 })
    expect(out.perGame.map((g) => g.source)).toEqual(['flex', 'scrim', 'scrim', 'tournament'])
  })

  it('reference: the starter of the role over the same window, with their game count', () => {
    const starterGames = Array.from({ length: REFERENCE_MIN_GAMES }, (_, i) => body(440, at(19 + i), {}, { withTrial: false, withStarter: true }))
    const out = trialTeamStats(player, { riot: [body(440, at(20))], customs: [] }, {
      window: WINDOW, role: 'ADC', roster: ROSTER, rosterGames: { riot: starterGames, customs: [] }, now: NOW,
    })
    expect(out.reference).toMatchObject({ kind: 'starter', role: 'ADC', displayName: 'Rook', players: 1, games: 5, window: WINDOW })
    // Rook does 15 000 of the side's 40 000 damage: 37.5 %.
    expect(out.reference.stats?.shares.damagePct).toBeCloseTo(37.5)
  })

  it('a starter under 5 games: the roster players of that role over 30 days (pooled); none: no comparison; never all roles', () => {
    const few = [body(440, NOW - 2 * DAY, {}, { withTrial: false, withStarter: true })]
    const fallback = trialTeamStats(player, { riot: [], customs: [] }, { window: WINDOW, role: 'ADC', roster: ROSTER, rosterGames: { riot: few, customs: [] }, now: NOW })
    expect(fallback.reference).toMatchObject({ kind: 'roleRoster', role: 'ADC', displayName: null, players: 2, games: 1 })
    const none = trialTeamStats(player, { riot: [], customs: [] }, { window: WINDOW, role: 'SUPPORT', roster: ROSTER, rosterGames: { riot: few, customs: [] }, now: NOW })
    expect(none.reference).toMatchObject({ kind: 'none', stats: null, games: 0 })
    expect(trialTeamStats(player, { riot: [], customs: [] }, { now: NOW }).reference.kind).toBe('none')
  })

  it('each starter with their % Gold and % Dmg over the window (the scatter)', () => {
    const games = [body(440, at(20), {}, { withTrial: false, withStarter: true })]
    const out = trialTeamStats(player, { riot: [], customs: [] }, { window: WINDOW, roster: ROSTER, rosterGames: { riot: games, customs: [] }, now: NOW })
    expect(out.starters.map((s) => [s.id, s.role, s.games, Math.round(s.goldPct ?? -1), Math.round(s.damagePct ?? -1)]))
      .toEqual([['r-adc', 'ADC', 1, 45, 38], ['r-mid', 'MID', 1, 55, 63]])
  })
})

describe('trialWindow', () => {
  it('the trial period, end day included, else the current season', () => {
    expect(trialWindow('2026-11-18', '2026-12-02', NOW)).toEqual({ from: Date.UTC(2026, 10, 18), to: Date.UTC(2026, 11, 3) })
    expect(trialWindow('2026-11-18', null, NOW)).toEqual({ from: Date.UTC(2026, 10, 18), to: NOW + 1 })
    expect(trialWindow(null, null, NOW)).toEqual({ from: Date.UTC(2026, 0, 1), to: NOW + 1 })
  })
})

describe('loadTrialTeamStats', () => {
  beforeEach(() => { n = 0; resetLobbyFormCacheForTests() })

  function sbWith(tables: Record<string, unknown>) {
    const from = vi.fn((table: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order', 'limit', 'in']) c[m] = vi.fn(() => c)
      c.maybeSingle = vi.fn(() => Promise.resolve({ data: tables[table] ?? null, error: null }))
      c.then = (resolve: (v: unknown) => void) => resolve({ data: tables[`${table}[]`] ?? tables[table] ?? [], error: null })
      return c
    })
    return { from, rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } }) } as never
  }

  it('a guest: the games found with the team, in the trial period, bodies from the cache only', async () => {
    const g1 = body(440, at(20))
    const sb = sbWith({
      trial_candidates: { id: 'c1', group_id: 'g1', user_id: null, guest_id: 'gu1', display_name: 'Talon', role: 'ADC', period_start: '2026-11-18', period_end: '2026-12-02' },
      group_guest_players: { display_name: 'Talon', game_name: 'Talon', puuid: P('t'), puuid_status: 'verified' },
      'group_guest_games[]': [{ match_id: 'EUW1_1', played_at: '2026-11-20T20:00:00Z' }],
      'group_members[]': [],
      team_rosters: [], team_scouting: [], team_custom_games: [],
    })
    const bodies = vi.fn(async (ids: string[]) => new Map(ids.filter((id) => id === 'EUW1_1').map((id) => [id, g1] as [string, unknown])))
    const out = await loadTrialTeamStats(sb, 'c1', { bodies, lobby: { listIds: vi.fn(async () => []), bodies: vi.fn(async () => new Map()) }, now: () => NOW })
    expect(bodies).toHaveBeenCalledWith(['EUW1_1'])
    expect(out).toMatchObject({ games: 1, window: { from: Date.UTC(2026, 10, 18), to: Date.UTC(2026, 11, 3) }, reference: { kind: 'none', role: 'ADC' } })
    expect(out.perGame).toHaveLength(1)
  })

  it('Comparer (12/12): one window for everyone, one bodies call, files I cannot read and unknown roster rows left out', async () => {
    const inside = body(440, at(20))
    const outside = body(440, at(2))
    const sb = sbWith({
      'trial_candidates[]': [{ id: 'c1', user_id: null, guest_id: 'gu1', display_name: 'Talon' }],
      'group_guest_players[]': [{ id: 'gu1', display_name: 'Talon', game_name: 'Talon', puuid: P('t'), puuid_status: 'verified' }],
      'group_guest_games[]': [{ guest_id: 'gu1', match_id: 'EUW1_1' }, { guest_id: 'gu1', match_id: 'EUW1_2' }],
      'group_members[]': [], team_rosters: [], team_scouting: [], team_custom_games: [],
    })
    const bodies = vi.fn(async () => new Map<string, unknown>([['EUW1_1', inside], ['EUW1_2', outside]]))
    const window = { from: Date.UTC(2026, 10, 15), to: NOW }
    const out = await loadTrialCompare(sb, 'g1', [{ kind: 'trial', candidateId: 'c1' }, { kind: 'trial', candidateId: 'hidden' }, { kind: 'roster', rosterId: 'gone' }], window,
      { bodies, lobby: { listIds: vi.fn(async () => []), bodies: vi.fn(async () => new Map()) }, now: () => NOW })
    expect(bodies).toHaveBeenCalledTimes(1)
    expect(out.window).toEqual(window)
    expect(out.players).toHaveLength(1)
    expect(out.players[0]).toMatchObject({ key: 't:c1', displayName: 'Talon', games: 1, sources: { flex: 1, scrim: 0, tournament: 0 } })
  })

  it('NOT_FOUND when RLS hides the trial file (a player)', async () => {
    await expect(loadTrialTeamStats(sbWith({}), 'c1', { bodies: vi.fn(), lobby: { listIds: vi.fn(), bodies: vi.fn() } })).rejects.toThrow('NOT_FOUND')
  })
})

describe('comptes reliés par le staff (12/12)', () => {
  beforeEach(() => { n = 0 })
  it('a game played on a linked account counts as the player', () => {
    const onAlt = body(440, at(21), { puuid: P('z') })
    const own = body(440, at(20))
    const out = trialTeamStats({ ...player, alts: [{ puuid: P('z'), ign: 'Smurf', displayName: 'Talon' }] }, { riot: [own, onAlt], customs: [] }, { window: WINDOW, now: NOW })
    expect(out.games).toBe(2)
    expect(trialTeamStats(player, { riot: [own, onAlt], customs: [] }, { window: WINDOW, now: NOW }).games).toBe(1)
  })
  it('linkedIdentities: verified links of the guest and the member, the own account left out', () => {
    const link = (puuid: string | null, o: Record<string, unknown>) => ({ id: puuid ?? 'x', groupId: 'g', targetUserId: null, targetGuestId: null, gameName: 'Smurf', tagLine: 'EUW', platform: 'EUW1', puuid, status: 'verified', source: 'riot_id', sourceSessionId: null, linkedBy: null, linkedAt: '', ...o }) as never
    const links = [link(P('z'), { targetGuestId: 'gu1' }), link(P('y'), { targetUserId: 'u1' }), link(P('w'), { targetUserId: 'u1', status: 'pending' }), link(P('t'), { targetGuestId: 'gu1' })]
    expect(linkedIdentities(links, [{ guestId: 'gu1' }, { userId: 'u1' }], 'Talon', P('t')).map((i) => i.puuid)).toEqual([P('z'), P('y')])
  })
})
