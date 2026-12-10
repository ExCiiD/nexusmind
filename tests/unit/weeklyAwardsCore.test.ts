import { describe, it, expect } from 'vitest'
// 05/12: holders and week results carry their week's ranking (race); the older assertions compare the rest.
const withoutRace = <T>(v: T): T => JSON.parse(JSON.stringify(v, (k, x) => (k === 'race' ? undefined : x)))
import {
  RESULT_REFERENCE,
  mvpTeamGames,
  resultPercentile,
  sessionGameScores,
  BACKFILL_WEEKS,
  BASELINE_MAX_AGE_MS,
  DAY_MS,
  FINALIZE_GRACE_MS,
  HOUR_MS,
  MVP_MIN_GAMES,
  MVP_MIN_TOGETHER,
  ROLE_NORMS,
  ROLE_WEIGHTS,
  SCORE_ROLES,
  awardTotals,
  buildWeeklyAwards,
  addictedRace,
  awardSetsAndStreaks,
  comboOf,
  ADDICTED_MIN_GAMES,
  grinderRace,
  grinderWeek,
  lobbyPercentile,
  mvpRace,
  pendingWeeks,
  raceLeader,
  resolveWinner,
  scoreGame,
  scoreLobby,
  shiftWeekKey,
  streakEnding,
  teamGamesOnly,
  toScoreRole,
  weekKeyOf,
  weekRange,
  weekResultOf,
  weekStartFromKey,
  weekStartOf,
  zonedTime,
  AWARD_WEEK_TZ,
  rosterKey,
  encodeStoredRace,
  decodeStoredRace,
  storedWeekCurrent,
  type AwardRaceEntry,
  type LobbyPlayer,
  type RankPoint,
  type ScoreRole,
  type WeekResult,
} from '../../src/lib/weeklyAwardsCore'
import { ladderScore, type QueueRank } from '../../src/lib/rankCore'

// Thursday 19 November 2026, 15:00 in AWARD_WEEK_TZ (Paris): current week 2026-11-16.
const NOW = zonedTime(2026, 10, 19, 15, 0).getTime()

describe('weeks', () => {
  it('start on Monday 00:00 (Paris), Sunday night belongs to the week before', () => {
    expect(weekStartOf(zonedTime(2026, 10, 19, 15)).getTime()).toBe(zonedTime(2026, 10, 16).getTime())
    expect(weekStartOf(zonedTime(2026, 10, 16, 0, 0, 0)).getTime()).toBe(zonedTime(2026, 10, 16).getTime())
    expect(weekKeyOf(zonedTime(2026, 10, 22, 23, 59, 59))).toBe('2026-11-16')
    expect(weekKeyOf(zonedTime(2026, 10, 23, 0, 0, 0))).toBe('2026-11-23')
  })

  it('are named by their Monday and shift by calendar weeks', () => {
    expect(weekKeyOf(NOW)).toBe('2026-11-16')
    expect(weekStartFromKey('2026-11-16').getTime()).toBe(zonedTime(2026, 10, 16).getTime())
    expect(shiftWeekKey('2026-11-16', -1)).toBe('2026-11-09')
    expect(shiftWeekKey('2026-12-28', 1)).toBe('2027-01-04')
    expect(shiftWeekKey('2027-01-04', -2)).toBe('2026-12-21')
    expect(() => weekStartFromKey('16/11/2026')).toThrow(/Invalid week key/)
  })

  it('keep their Monday across a daylight-saving change', () => {
    // Europe moves clocks on Sunday 29 March 2026: shifting stays on Mondays
    // whatever the machine's time zone.
    expect(shiftWeekKey('2026-03-23', 1)).toBe('2026-03-30')
    expect(shiftWeekKey('2026-03-30', -1)).toBe('2026-03-23')
    const { start, end } = weekRange('2026-03-23')
    expect(weekKeyOf(end)).toBe('2026-03-30')
    expect(end).toBe(zonedTime(2026, 2, 30).getTime())
    expect(Math.abs(end - start - 7 * DAY_MS)).toBeLessThanOrEqual(HOUR_MS)
  })

  it('list the completed weeks the history lacks, finalizable after the grace period', () => {
    const none = new Set<string>()
    expect(pendingWeeks(NOW, none)).toEqual([
      { key: '2026-10-19', finalizable: true },
      { key: '2026-10-26', finalizable: true },
      { key: '2026-11-02', finalizable: true },
      { key: '2026-11-09', finalizable: true },
    ])
    expect(pendingWeeks(NOW, none)).toHaveLength(BACKFILL_WEEKS)
    expect(pendingWeeks(NOW, new Set(['2026-10-19', '2026-11-02'])).map((w) => w.key)).toEqual(['2026-10-26', '2026-11-09'])
    // Monday 01:00: last week ended an hour ago, still in its grace period.
    const mondayNight = zonedTime(2026, 10, 16, 1, 0).getTime()
    expect(pendingWeeks(mondayNight, none).pop()).toEqual({ key: '2026-11-09', finalizable: false })
    const afterGrace = weekStartFromKey('2026-11-16').getTime() + FINALIZE_GRACE_MS
    expect(pendingWeeks(afterGrace, none).pop()).toEqual({ key: '2026-11-09', finalizable: true })
  })
})

describe('weeks in one time zone (04/12)', () => {
  it('are the same whatever the PC clock: Paris weeks', () => {
    expect(AWARD_WEEK_TZ).toBe('Europe/Paris')
    // Sunday 22 November, 22:00 in Paris (21:00 UTC; Monday 01:00 on a PC set to Mauritius): still the week of the 16th.
    expect(weekKeyOf(Date.UTC(2026, 10, 22, 21, 0))).toBe('2026-11-16')
    // Monday 23 November, 00:30 in Paris (Sunday 23:30 UTC): the new week.
    expect(weekKeyOf(Date.UTC(2026, 10, 22, 23, 30))).toBe('2026-11-23')
    expect(weekStartFromKey('2026-11-23').getTime()).toBe(Date.UTC(2026, 10, 22, 23, 0))
  })

  it('start at Paris midnight in summer time too', () => {
    // CET (UTC+1) until Sunday 29 March 2026, CEST (UTC+2) after.
    expect(weekStartFromKey('2026-03-23').getTime()).toBe(Date.UTC(2026, 2, 22, 23, 0))
    expect(weekStartFromKey('2026-03-30').getTime()).toBe(Date.UTC(2026, 2, 29, 22, 0))
    expect(weekRange('2026-03-23').end - weekRange('2026-03-23').start).toBe(7 * DAY_MS - HOUR_MS)
    expect(weekStartOf(Date.UTC(2026, 9, 25, 12)).toISOString()).toBe('2026-10-18T22:00:00.000Z')
  })

  it('zonedTime reads a wall-clock time of the zone', () => {
    expect(zonedTime(2026, 10, 19, 15).toISOString()).toBe('2026-11-19T14:00:00.000Z')
    expect(zonedTime(2026, 6, 1, 0, 0, 0, 'Indian/Mauritius').toISOString()).toBe('2026-06-30T20:00:00.000Z')
  })
})

describe('stored weeks and their roster (04/12)', () => {
  it('fingerprints a roster whatever its order and repeats', () => {
    expect(rosterKey(['pb', 'pa', 'pb', ''])).toBe('pa,pb')
    expect(rosterKey([])).toBe('')
  })

  it('reads back the 04/12 object and the older bare ranking', () => {
    const race = [{ memberId: 'm1', value: 61.2, games: 4 }]
    expect(decodeStoredRace(encodeStoredRace({ race, roster: 'pa,pb', source: 'shared' }))).toEqual({ race, roster: 'pa,pb', source: 'shared' })
    expect(decodeStoredRace(JSON.stringify(race))).toEqual({ race, roster: null, source: 'local' })
    expect(decodeStoredRace('not json')).toEqual({ race: [], roster: null, source: 'local' })
    expect(decodeStoredRace(null)).toEqual({ race: [], roster: null, source: 'local' })
    expect(decodeStoredRace(JSON.stringify({ race: [{ memberId: 1 }], roster: 3, source: 'x' }))).toEqual({ race: [], roster: null, source: 'local' })
  })

  it('computes a week again when its roster is not today\'s, never a shared one', () => {
    expect(storedWeekCurrent({ roster: 'pa,pb', source: 'local' }, 'pa,pb')).toBe(true)
    // The week of 23/11 frozen without a player who joined since: computed again.
    expect(storedWeekCurrent({ roster: 'pa,pb', source: 'local' }, 'pa,pb,pc')).toBe(false)
    // Stored before 04/12: the roster is unknown, computed again.
    expect(storedWeekCurrent({ roster: null, source: 'local' }, 'pa')).toBe(false)
    // The group could not be read: nothing to compare with, kept.
    expect(storedWeekCurrent({ roster: 'pa', source: 'local' }, null)).toBe(true)
    // The group's result is final.
    expect(storedWeekCurrent({ roster: 'pa', source: 'shared' }, 'pa,pb')).toBe(true)
  })
})

describe('lobbyPercentile', () => {
  it('reads 0 for the lowest, 1 for the highest, ties count half', () => {
    expect(lobbyPercentile(5, [1, 2, 3])).toBe(1)
    expect(lobbyPercentile(0, [1, 2, 3])).toBe(0)
    expect(lobbyPercentile(2, [1, 3])).toBe(0.5)
    expect(lobbyPercentile(2, [2, 2])).toBe(0.5)
    expect(lobbyPercentile(2, [1, 2, 3, 4])).toBe(0.375)
    expect(lobbyPercentile(2, [])).toBe(0.5)
  })
})

const MINUTES = 30

/** A player at their role's median on every stat once normalized: kills and
 *  damage proportional to the role's KP and damage share (so every player
 *  of a team has the same ratio to their norm), deaths that make the KDA the
 *  norm, per-minute stats = norm. `boost` multiplies their stats. */
function medianPlayer(puuid: string, teamId: number, role: ScoreRole, win: boolean, boost = 1): LobbyPlayer {
  const n = ROLE_NORMS[role]
  return {
    puuid,
    teamId,
    role,
    win,
    kills: 100 * n.kp * boost,
    deaths: (100 * n.kp) / n.kda,
    assists: 0,
    damage: n.damage * 10_000 * boost,
    gold: n.gold * MINUTES * boost,
    cs: n.cs * MINUTES * boost,
    vision: n.vision * MINUTES * boost,
  }
}

function medianLobby(): LobbyPlayer[] {
  return [
    ...SCORE_ROLES.map((r) => medianPlayer(`blue-${r}`, 100, r, true)),
    ...SCORE_ROLES.map((r) => medianPlayer(`red-${r}`, 200, r, false)),
  ]
}

describe('scoreLobby', () => {
  it('gives the same score to median players of every role (45, 55 in a win)', () => {
    const lobby = medianLobby()
    for (const r of SCORE_ROLES) {
      expect(scoreLobby(lobby, `blue-${r}`, MINUTES)).toBe(55)
      expect(scoreLobby(lobby, `red-${r}`, MINUTES)).toBe(45)
    }
  })

  it('weights add up to 1 for every role', () => {
    for (const row of Object.values(ROLE_WEIGHTS)) {
      expect(Object.values(row).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
    }
  })

  it('ranks the best of the lobby near 100 and the worst near 0, in every role', () => {
    const scores: Record<string, { best: number; worst: number }> = {}
    for (const r of SCORE_ROLES) {
      const best = medianLobby().map((p) => (p.puuid === `blue-${r}` ? medianPlayer(p.puuid, 100, r, true, 2) : p))
      const worst = medianLobby().map((p) => (p.puuid === `red-${r}` ? medianPlayer(p.puuid, 200, r, false, 0.5) : p))
      scores[r] = { best: scoreLobby(best, `blue-${r}`, MINUTES)!, worst: scoreLobby(worst, `red-${r}`, MINUTES)! }
      expect(scores[r].best).toBeGreaterThanOrEqual(95)
      expect(scores[r].worst).toBeLessThanOrEqual(5)
    }
    // Roles whose stats spread less are stretched up to the ends of the scale.
    expect(scores.SUPPORT).toEqual({ best: 100, worst: 0 })
    expect(scores.JUNGLE).toEqual({ best: 100, worst: 0 })
  })

  it('judges a support on vision, not on CS', () => {
    const lobby = medianLobby()
    const farming = lobby.map((p) => (p.puuid === 'red-SUPPORT' ? { ...p, cs: p.cs * 5 } : p))
    const warding = lobby.map((p) => (p.puuid === 'red-SUPPORT' ? { ...p, vision: p.vision * 2 } : p))
    expect(scoreLobby(farming, 'red-SUPPORT', MINUTES)).toBe(45)
    expect(scoreLobby(warding, 'red-SUPPORT', MINUTES)).toBeGreaterThan(60)
  })

  it('compares a stat to the role norm, so a support never wins on raw gold', () => {
    // Same raw gold for everybody: the support is far above its norm.
    const lobby = medianLobby().map((p) => ({ ...p, gold: 400 * MINUTES }))
    const support = scoreLobby(lobby, 'red-SUPPORT', MINUTES)!
    const adc = scoreLobby(lobby, 'red-ADC', MINUTES)!
    expect(support).toBeGreaterThan(45)
    expect(adc).toBeLessThan(45)
  })

  it('is null for a player not in the lobby or alone', () => {
    expect(scoreLobby(medianLobby(), 'nobody', MINUTES)).toBeNull()
    expect(scoreLobby([medianPlayer('solo', 100, 'MID', true)], 'solo', MINUTES)).toBeNull()
    expect(scoreLobby(medianLobby(), 'blue-MID', 0)).toBeNull()
  })

  it('reads a player with no position against all roles', () => {
    const lobby = medianLobby().map((p) => (p.puuid === 'red-MID' ? { ...p, role: null } : p))
    const s = scoreLobby(lobby, 'red-MID', MINUTES)
    expect(s).not.toBeNull()
    expect(s!).toBeGreaterThanOrEqual(0)
    expect(s!).toBeLessThanOrEqual(90)
  })
})

const POSITION: Record<ScoreRole, string> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MIDDLE', ADC: 'BOTTOM', SUPPORT: 'UTILITY' }

/** A match-v5 body from a lobby. */
function matchOf(lobby: LobbyPlayer[], over: Record<string, unknown> = {}): any {
  return {
    metadata: { matchId: 'EUW1_7000000001' },
    info: {
      queueId: 420,
      gameDuration: MINUTES * 60,
      gameCreation: 1_763_550_000_000,
      gameStartTimestamp: 1_763_550_060_000,
      gameEndTimestamp: 1_763_551_860_000,
      participants: lobby.map((p) => ({
        puuid: p.puuid,
        teamId: p.teamId,
        teamPosition: p.role ? POSITION[p.role] : '',
        individualPosition: 'Invalid',
        win: p.win,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        totalDamageDealtToChampions: p.damage,
        goldEarned: p.gold,
        totalMinionsKilled: p.cs,
        neutralMinionsKilled: 0,
        visionScore: p.vision,
        gameEndedInEarlySurrender: false,
      })),
      ...over,
    },
  }
}

describe('scoreGame', () => {
  it('reads a ranked match-v5 body', () => {
    expect(scoreGame(matchOf(medianLobby()), 'blue-SUPPORT')).toEqual({
      matchId: 'EUW1_7000000001',
      queueId: 420,
      playedAt: 1_763_550_060_000,
      durationSec: 1800,
      role: 'SUPPORT',
      win: true,
      // 06/12: the MVP's score is the raw lobby score read against the wins.
      score: resultPercentile(55, true),
      raw: 55,
    })
    expect(scoreGame(matchOf(medianLobby(), { queueId: 440 }), 'red-TOP')).toMatchObject({ raw: 45, score: resultPercentile(45, false) })
  })

  it('counts Solo/Duo and Flex only', () => {
    for (const queueId of [400, 450, 700, 1700, 0]) {
      const s = scoreGame(matchOf(medianLobby(), { queueId }), 'blue-MID')
      expect(s?.queueId).toBe(queueId)
      expect(s?.score).toBeNull()
    }
  })

  it('never counts a remake', () => {
    expect(scoreGame(matchOf(medianLobby(), { gameDuration: 210 }), 'blue-MID')?.score).toBeNull()
    const surrendered = matchOf(medianLobby())
    for (const p of surrendered.info.participants) p.gameEndedInEarlySurrender = true
    expect(scoreGame(surrendered, 'blue-MID')?.score).toBeNull()
  })

  it('reads old durations in milliseconds and falls back to the creation time', () => {
    const s = scoreGame(matchOf(medianLobby(), { gameDuration: 1_800_000, gameStartTimestamp: undefined }), 'red-JUNGLE')
    expect(s?.durationSec).toBe(1800)
    expect(s?.playedAt).toBe(1_763_550_000_000)
    expect(s?.raw).toBe(45)
  })

  it('is null for a player not in the game or an unreadable body', () => {
    expect(scoreGame(matchOf(medianLobby()), 'someone-else')).toBeNull()
    expect(scoreGame(null, 'blue-MID')).toBeNull()
    expect(scoreGame({ info: { participants: 'x' } }, 'blue-MID')).toBeNull()
  })

  it('maps Riot positions to roster roles', () => {
    expect(toScoreRole('UTILITY')).toBe('SUPPORT')
    expect(toScoreRole('BOTTOM')).toBe('ADC')
    expect(toScoreRole('MIDDLE')).toBe('MID')
    expect(toScoreRole('JUNGLE')).toBe('JUNGLE')
    expect(toScoreRole('Invalid')).toBeNull()
    expect(toScoreRole('')).toBeNull()
    expect(toScoreRole(undefined)).toBeNull()
  })
})

describe('teamGamesOnly (#46: the MVP counts team games only)', () => {
  const g = (puuid: string, matchId: string, win: boolean, score = 60) => ({ puuid, matchId, win, score })

  it('a game counts when 3 players of the roster played it on the same side', () => {
    expect(MVP_MIN_TOGETHER).toBe(3)
    const games = [g('a', 'M1', true), g('b', 'M1', true), g('c', 'M1', true), g('a', 'M2', true), g('b', 'M2', true)]
    expect(teamGamesOnly(games).map((x) => `${x.puuid}:${x.matchId}`)).toEqual(['a:M1', 'b:M1', 'c:M1'])
  })

  it('Solo/Duo games alone never count, so no MVP without team games (the reported bug: MVP four weeks running)', () => {
    const solo = Array.from({ length: 8 }, (_, i) => g('a', `S${i}`, i % 2 === 0, 90))
    expect(teamGamesOnly(solo)).toEqual([])
    expect(mvpRace(teamGamesOnly(solo).map((x) => ({ memberId: x.puuid, score: x.score })))).toEqual([])
  })

  it('roster players on opposite sides of one game are not a team game', () => {
    const games = [g('a', 'M1', true), g('b', 'M1', true), g('c', 'M1', false), g('d', 'M1', false)]
    expect(teamGamesOnly(games)).toEqual([])
  })

  it('the MVP is the best average over the team games', () => {
    const games = [
      ...['M1', 'M2', 'M3'].flatMap((m) => [g('a', m, true, 80), g('b', m, true, 50), g('c', m, true, 40)]),
      g('b', 'SOLO', true, 100), g('b', 'SOLO2', true, 100), // b's solo games do not lift b
    ]
    const race = mvpRace(teamGamesOnly(games).map((x) => ({ memberId: x.puuid, score: x.score })))
    expect(race[0]).toMatchObject({ memberId: 'a', value: 80, games: 3 })
    expect(race.find((r) => r.memberId === 'b')).toMatchObject({ value: 50, games: 3 })
  })
})

describe('mvpRace', () => {
  const games = (memberId: string, ...scores: Array<number | null>) => scores.map((score) => ({ memberId, score }))

  it('averages the counted games, qualified players first', () => {
    const race = mvpRace([
      ...games('a', 70, 80),
      ...games('b', 60, 61, 62),
      ...games('c', 50, 55, 52, 58, null),
    ])
    expect(race).toEqual([
      { memberId: 'b', value: 61, games: 3 },
      { memberId: 'c', value: 53.8, games: 4 },
      { memberId: 'a', value: 75, games: 2 },
    ])
    expect(raceLeader('mvp', race)?.memberId).toBe('b')
  })

  it('gives a tie to the player with more games', () => {
    const race = mvpRace([...games('few', 60, 60, 60), ...games('many', 58, 62, 60, 60)])
    expect(race.map((e) => e.memberId)).toEqual(['many', 'few'])
  })

  it(`has no leader below ${MVP_MIN_GAMES} games`, () => {
    expect(raceLeader('mvp', mvpRace(games('a', 90, 95)))).toBeNull()
    expect(raceLeader('mvp', [])).toBeNull()
  })
})

const rank = (tier: QueueRank['tier'], division: QueueRank['division'], lp: number) => ladderScore({ tier, division, lp })

describe('grinderWeek', () => {
  const { start, end } = weekRange('2026-11-16')
  const at = (dayOffset: number, hour = 12) => start + dayOffset * DAY_MS + hour * HOUR_MS
  const point = (t: number, ladder: number, games: number): RankPoint => ({ at: t, ladder, games })

  it('counts from the last reading before the week, across divisions and tiers', () => {
    const points = [
      point(at(-1), rank('GOLD', 'I', 80), 100),
      point(at(2), rank('PLATINUM', 'IV', 15), 104),
      point(at(5), rank('PLATINUM', 'IV', 60), 110),
    ]
    expect(grinderWeek(points, start, end)).toEqual({ lp: 80, games: 10 })
  })

  it("starts from the week's first reading without a recent one before", () => {
    expect(grinderWeek([point(at(1), 1000, 50), point(at(4), 1090, 56)], start, end)).toEqual({ lp: 90, games: 6 })
    const stale = point(start - BASELINE_MAX_AGE_MS - HOUR_MS, 500, 20)
    expect(grinderWeek([stale, point(at(1), 1000, 50), point(at(4), 1090, 56)], start, end)).toEqual({ lp: 90, games: 6 })
    const recent = point(start - BASELINE_MAX_AGE_MS + HOUR_MS, 980, 48)
    expect(grinderWeek([recent, point(at(1), 1000, 50), point(at(4), 1090, 56)], start, end)).toEqual({ lp: 110, games: 8 })
  })

  it('is null without a reading in the week', () => {
    expect(grinderWeek([point(at(-2), 1000, 10)], start, end)).toBeNull()
    expect(grinderWeek([point(end + HOUR_MS, 1000, 10)], start, end)).toBeNull()
    expect(grinderWeek([], start, end)).toBeNull()
  })

  it('counts LP lost and decay', () => {
    expect(grinderWeek([point(at(-1), 2900, 300), point(at(3), 2850, 300)], start, end)).toEqual({ lp: -50, games: 0 })
  })

  it('restarts after a ranked reset (fewer games than before)', () => {
    const points = [
      point(at(-1), rank('DIAMOND', 'II', 40), 400),
      point(at(1), rank('EMERALD', 'I', 10), 5),
      point(at(3), rank('EMERALD', 'I', 70), 9),
    ]
    expect(grinderWeek(points, start, end)).toEqual({ lp: 60, games: 4 })
  })

  it('reads points in any order', () => {
    const points = [point(at(5), 1200, 30), point(at(-1), 1000, 20), point(at(2), 1100, 25)]
    expect(grinderWeek(points, start, end)).toEqual({ lp: 200, games: 10 })
  })
})

describe('grinderRace', () => {
  it('sorts by LP then games, leaves out idle players, needs +1 LP to lead', () => {
    const race = grinderRace([
      { memberId: 'a', lp: 40, games: 5 },
      { memberId: 'b', lp: 40, games: 9 },
      { memberId: 'c', lp: 0, games: 0 },
      { memberId: 'd', lp: -20, games: 3 },
    ])
    expect(race).toEqual([
      { memberId: 'b', value: 40, games: 9 },
      { memberId: 'a', value: 40, games: 5 },
      { memberId: 'd', value: -20, games: 3 },
    ])
    expect(raceLeader('grinder', race)?.memberId).toBe('b')
    expect(raceLeader('grinder', grinderRace([{ memberId: 'a', lp: 0, games: 4 }]))).toBeNull()
    expect(raceLeader('grinder', grinderRace([{ memberId: 'a', lp: 1, games: 1 }]))?.value).toBe(1)
  })
})

const ROSTER = [
  { id: 'm-top', puuid: 'p-top' },
  { id: 'm-jg', puuid: 'p-jg' },
  { id: 'm-mid', puuid: 'p-mid' },
  { id: 'm-adc', puuid: 'p-adc' },
  { id: 'm-sup', puuid: null },
]

const result = (kind: WeekResult['kind'], weekKey: string, memberId: string | null, value = 60, games = 5): WeekResult => ({
  kind,
  weekKey,
  memberId,
  puuid: memberId ? ROSTER.find((m) => m.id === memberId)?.puuid ?? null : null,
  value: memberId ? value : null,
  games: memberId ? games : null,
})

const noRace: Record<'mvp' | 'grinder', AwardRaceEntry[]> = { mvp: [], grinder: [] }

describe('history', () => {
  it('finds the winner on the roster by member, else by PUUID', () => {
    expect(resolveWinner({ memberId: 'm-mid', puuid: 'p-mid' }, ROSTER)).toBe('m-mid')
    expect(resolveWinner({ memberId: 'old-id', puuid: 'p-mid' }, ROSTER)).toBe('m-mid')
    expect(resolveWinner({ memberId: 'gone', puuid: 'p-gone' }, ROSTER)).toBeNull()
    expect(resolveWinner({ memberId: null, puuid: null }, ROSTER)).toBeNull()
  })

  it('counts a streak of consecutive weeks, broken by a week lost or missing', () => {
    const history = [
      result('mvp', '2026-10-19', 'm-mid'),
      result('mvp', '2026-10-26', 'm-adc'),
      result('mvp', '2026-11-02', 'm-mid'),
      result('mvp', '2026-11-09', 'm-mid'),
      result('grinder', '2026-11-09', 'm-mid'),
    ]
    expect(streakEnding(history, 'mvp', 'm-mid', '2026-11-09', ROSTER)).toBe(2)
    expect(streakEnding(history, 'mvp', 'm-adc', '2026-10-26', ROSTER)).toBe(1)
    expect(streakEnding(history, 'grinder', 'm-mid', '2026-11-09', ROSTER)).toBe(1)
    expect(streakEnding(history, 'mvp', 'm-top', '2026-11-09', ROSTER)).toBe(0)
    const gap = [result('mvp', '2026-10-26', 'm-mid'), result('mvp', '2026-11-09', 'm-mid')]
    expect(streakEnding(gap, 'mvp', 'm-mid', '2026-11-09', ROSTER)).toBe(1)
  })

  it('totals completed weeks per member, zeros included', () => {
    const totals = awardTotals([
      result('mvp', '2026-10-26', 'm-mid'),
      result('mvp', '2026-11-02', 'm-mid'),
      result('grinder', '2026-11-02', 'm-top'),
      result('grinder', '2026-11-09', null),
      { ...result('mvp', '2026-11-09', 'gone'), puuid: 'p-gone' },
    ], ROSTER)
    expect(totals).toEqual({
      'm-top': { mvp: 0, grinder: 1, addicted: 0 },
      'm-jg': { mvp: 0, grinder: 0, addicted: 0 },
      'm-mid': { mvp: 2, grinder: 0, addicted: 0 },
      'm-adc': { mvp: 0, grinder: 0, addicted: 0 },
      'm-sup': { mvp: 0, grinder: 0, addicted: 0 },
    })
  })

  it("builds a week's result from its ranking", () => {
    const race = mvpRace([{ memberId: 'm-adc', score: 70 }, { memberId: 'm-adc', score: 64 }, { memberId: 'm-adc', score: 61 }])
    expect(withoutRace(weekResultOf('mvp', '2026-11-09', race, ROSTER))).toEqual({
      kind: 'mvp', weekKey: '2026-11-09', memberId: 'm-adc', puuid: 'p-adc', value: 65, games: 3,
    })
    expect(withoutRace(weekResultOf('grinder', '2026-11-09', [], ROSTER))).toEqual({
      kind: 'grinder', weekKey: '2026-11-09', memberId: null, puuid: null, value: null, games: null,
    })
  })
})

describe('buildWeeklyAwards', () => {
  // 05/12 (user: frames in real time): a qualified leader of the current week takes the frame, live; last week's
  // winner keeps it only while nobody qualifies (here the MVP race leader has 2 games of the 3 needed).
  it("shows the live leaders, and last week's winners with their streak while nobody qualifies", () => {
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [
        result('mvp', '2026-10-26', 'm-mid', 58, 6),
        result('mvp', '2026-11-02', 'm-mid', 63, 4),
        result('mvp', '2026-11-09', 'm-mid', 66.2, 7),
        result('grinder', '2026-11-02', 'm-top', 120, 14),
        result('grinder', '2026-11-09', 'm-adc', 85, 11),
      ],
      race: { mvp: [{ memberId: 'm-jg', value: 70, games: 2 }], grinder: [{ memberId: 'm-top', value: 50, games: 6 }] },
    })
    expect(withoutRace(awards.holders)).toEqual([
      { kind: 'mvp', memberId: 'm-mid', weekStart: zonedTime(2026, 10, 9).toISOString(), live: false, value: 66.2, games: 7, streak: 3 },
      { kind: 'grinder', memberId: 'm-top', weekStart: zonedTime(2026, 10, 16).toISOString(), live: true, value: 50, games: 6, streak: 1 },
    ])
    expect(awards.totals['m-mid']).toEqual({ mvp: 3, grinder: 0, addicted: 0 })
    expect(awards.totals['m-top']).toEqual({ mvp: 0, grinder: 1, addicted: 0 })
    expect(awards.race.mvp).toEqual([{ memberId: 'm-jg', value: 70, games: 2 }])
    expect(awards.computedAt).toBe(new Date(NOW).toISOString())
  })

  it("falls back to the current week's qualified leader, live", () => {
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [result('mvp', '2026-11-09', null), result('grinder', '2026-11-09', null)],
      race: {
        mvp: [{ memberId: 'm-jg', value: 71.5, games: 3 }, { memberId: 'm-top', value: 60, games: 8 }],
        grinder: [{ memberId: 'm-adc', value: 45, games: 6 }],
      },
    })
    expect(withoutRace(awards.holders)).toEqual([
      { kind: 'mvp', memberId: 'm-jg', weekStart: zonedTime(2026, 10, 16).toISOString(), live: true, value: 71.5, games: 3, streak: 1 },
      { kind: 'grinder', memberId: 'm-adc', weekStart: zonedTime(2026, 10, 16).toISOString(), live: true, value: 45, games: 6, streak: 1 },
    ])
    expect(Object.values(awards.totals).every((t) => t.mvp === 0 && t.grinder === 0)).toBe(true)
  })

  it('gives no frame to a leader who does not qualify yet', () => {
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [],
      race: { mvp: mvpRace([{ memberId: 'm-jg', score: 90 }, { memberId: 'm-jg', score: 88 }]), grinder: grinderRace([{ memberId: 'm-adc', lp: 0, games: 3 }]) },
    })
    expect(awards.holders).toEqual([])
    expect(awards.race.mvp).toEqual([{ memberId: 'm-jg', value: 89, games: 2 }])
  })

  it("passes the frame on when last week's winner left the roster", () => {
    const left = { ...result('mvp', '2026-11-09', 'gone'), puuid: 'p-gone' }
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [left],
      race: { mvp: [{ memberId: 'm-top', value: 58, games: 5 }, { memberId: 'gone', value: 80, games: 9 }], grinder: [] },
    })
    expect(withoutRace(awards.holders)).toEqual([
      { kind: 'mvp', memberId: 'm-top', weekStart: zonedTime(2026, 10, 16).toISOString(), live: true, value: 58, games: 5, streak: 1 },
    ])
    expect(awards.race.mvp.map((e) => e.memberId)).toEqual(['m-top'])
  })

  it('follows a player added back under a new member id', () => {
    const roster = ROSTER.map((m) => (m.id === 'm-mid' ? { id: 'm-mid-2', puuid: 'p-mid' } : m))
    const awards = buildWeeklyAwards({
      now: NOW,
      roster,
      history: [result('mvp', '2026-11-02', 'm-mid'), result('mvp', '2026-11-09', 'm-mid')],
      race: noRace,
    })
    expect(awards.holders[0]).toMatchObject({ kind: 'mvp', memberId: 'm-mid-2', live: false, streak: 2 })
    expect(awards.totals['m-mid-2'].mvp).toBe(2)
  })

  it('ignores results of the current week and later', () => {
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [result('mvp', '2026-11-16', 'm-top'), result('mvp', '2026-11-23', 'm-top')],
      race: noRace,
    })
    expect(awards.holders).toEqual([])
    expect(awards.totals['m-top'].mvp).toBe(0)
  })
})

describe('Addicted, award sets and streaks per award (30/11)', () => {
  it('addictedRace: most games played, then more ranked games, then member id; nobody without a game', () => {
    expect(addictedRace([
      { memberId: 'm-b', played: 9, ranked: 2 }, { memberId: 'm-a', played: 9, ranked: 5 },
      { memberId: 'm-c', played: 9, ranked: 5 }, { memberId: 'm-d', played: 0, ranked: 0 },
    ])).toEqual([
      { memberId: 'm-a', value: 9, games: 5 }, { memberId: 'm-c', value: 9, games: 5 }, { memberId: 'm-b', value: 9, games: 2 },
    ])
  })

  it('needs ADDICTED_MIN_GAMES games to win', () => {
    expect(raceLeader('addicted', [{ memberId: 'm-a', value: ADDICTED_MIN_GAMES - 1, games: 0 }])).toBeNull()
    expect(raceLeader('addicted', [{ memberId: 'm-a', value: ADDICTED_MIN_GAMES, games: 0 }])?.memberId).toBe('m-a')
  })

  it('comboOf: the combo frame of two or three awards', () => {
    expect(comboOf(['mvp'])).toBeNull()
    expect(comboOf(['mvp', 'grinder'])).toBe('mvp+grinder')
    expect(comboOf(['addicted', 'mvp'])).toBe('mvp+addicted')
    expect(comboOf(['grinder', 'addicted'])).toBe('grinder+addicted')
    expect(comboOf(['mvp', 'grinder', 'addicted'])).toBe('all')
  })

  it('one player can hold the three awards: set, combo, streaks per award and the longest (the flame)', () => {
    const awards = buildWeeklyAwards({
      now: NOW,
      roster: ROSTER,
      history: [
        result('mvp', '2026-11-02', 'm-mid'), result('mvp', '2026-11-09', 'm-mid'),
        result('grinder', '2026-11-09', 'm-mid', 40, 10),
        result('addicted', '2026-10-26', 'm-mid', 20, 8), result('addicted', '2026-11-02', 'm-mid', 18, 6), result('addicted', '2026-11-09', 'm-mid', 25, 9),
      ],
      race: { mvp: [], grinder: [], addicted: [] },
    })
    expect(awards.holders.map((h) => [h.kind, h.memberId, h.streak])).toEqual([['mvp', 'm-mid', 2], ['grinder', 'm-mid', 1], ['addicted', 'm-mid', 3]])
    expect(awards.sets['m-mid']).toEqual({ kinds: ['mvp', 'grinder', 'addicted'], combo: 'all' })
    expect(awards.sets['m-top']).toEqual({ kinds: [], combo: null })
    expect(awards.streaks['m-mid']).toEqual({ byKind: { mvp: 2, grinder: 1, addicted: 3 }, longest: { kind: 'addicted', weeks: 3 } })
    expect(awards.streaks['m-top']).toEqual({ byKind: { mvp: 0, grinder: 0, addicted: 0 }, longest: null })
    expect(awards.totals['m-mid']).toEqual({ mvp: 2, grinder: 1, addicted: 3 })
  })

  it('a live Addicted leader of the current week; an older caller without the Addicted race still works', () => {
    const live = buildWeeklyAwards({
      now: NOW, roster: ROSTER, history: [],
      race: { mvp: [], grinder: [], addicted: [{ memberId: 'm-jg', value: 6, games: 2 }] },
    })
    expect(withoutRace(live.holders)).toEqual([{ kind: 'addicted', memberId: 'm-jg', weekStart: zonedTime(2026, 10, 16).toISOString(), live: true, value: 6, games: 2, streak: 1 }])
    expect(live.sets['m-jg']).toEqual({ kinds: ['addicted'], combo: null })
    const older = buildWeeklyAwards({ now: NOW, roster: ROSTER, history: [], race: { mvp: [], grinder: [] } })
    expect(older.race.addicted).toEqual([])
  })

  it('equal streaks: the longest goes by MVP, Grinder, Addicted order', () => {
    const { streaks } = awardSetsAndStreaks([
      { kind: 'addicted', memberId: 'm-a', weekStart: '', live: false, value: 6, games: 1, streak: 2, race: [] },
      { kind: 'grinder', memberId: 'm-a', weekStart: '', live: false, value: 30, games: 9, streak: 2, race: [] },
    ], [{ id: 'm-a', puuid: null }])
    expect(streaks['m-a'].longest).toEqual({ kind: 'grinder', weeks: 2 })
  })
})

// 05/12: the card explains a holder's value and shows how far the others are.
describe('award ranking of the holder\'s week', () => {
  it('keeps the stored ranking on the holder and gives each gap', async () => {
    const { buildWeeklyAwards, awardRaceRows, weekKeyOf, shiftWeekKey } = await import('../../src/lib/weeklyAwardsCore')
    const now = Date.parse('2026-12-05T12:00:00Z')
    const last = shiftWeekKey(weekKeyOf(now), -1)
    const roster = [{ id: 'k', puuid: 'pk' }, { id: 'a', puuid: 'pa' }, { id: 'n', puuid: 'pn' }]
    const race = [{ memberId: 'k', value: 48.5, games: 3 }, { memberId: 'p:pa', value: 44.7, games: 3 }, { memberId: 'n', value: 37.2, games: 2 }, { memberId: 'gone', value: 30, games: 3 }]
    const out = buildWeeklyAwards({
      now, roster, race: { mvp: [], grinder: [] },
      history: [{ kind: 'mvp', weekKey: last, memberId: 'k', puuid: 'pk', value: 48.5, games: 3, race }],
    })
    const mvp = out.holders.find((h) => h.kind === 'mvp')!
    expect(mvp.race.map((e) => e.memberId)).toEqual(['k', 'a', 'n'])
    const rows = awardRaceRows(mvp)
    expect(rows.map((r) => [r.memberId, r.gap, r.qualified, r.holder])).toEqual([['k', 0, true, true], ['a', 3.8, true, false], ['n', 11.3, false, false]])
  })
})

// ── 06/12: score compared to the same result, team games only ──────────────

describe('resultPercentile', () => {
  it('reads a raw score against the games of the same result', () => {
    // The knots themselves: every 5th percentile.
    expect(resultPercentile(RESULT_REFERENCE.loss[15], false)).toBe(75)
    expect(resultPercentile(RESULT_REFERENCE.win[18], true)).toBe(90)
    // The same raw score reads far higher in a loss than in a win.
    expect(resultPercentile(48.5, false)).toBeGreaterThan(70)
    expect(resultPercentile(48.5, true)).toBeLessThan(25)
    // A median performance reads about 50 in either result.
    expect(resultPercentile(38.3, false)).toBeGreaterThan(45)
    expect(resultPercentile(61.4, true)).toBeLessThan(55)
  })

  it('stays within 0–100 and rises with the score', () => {
    expect(resultPercentile(-5, false)).toBe(0)
    expect(resultPercentile(0, true)).toBe(0)
    expect(resultPercentile(100, true)).toBe(100)
    expect(resultPercentile(95, false)).toBe(100)
    let prev = -1
    for (let raw = 0; raw <= 100; raw += 0.5) {
      const p = resultPercentile(raw, true)
      expect(p).toBeGreaterThanOrEqual(prev)
      prev = p
    }
  })

  it('has 21 increasing knots per result', () => {
    for (const k of ['win', 'loss'] as const) {
      expect(RESULT_REFERENCE[k]).toHaveLength(21)
      for (let i = 1; i < 21; i++) expect(RESULT_REFERENCE[k][i]).toBeGreaterThan(RESULT_REFERENCE[k][i - 1])
    }
  })
})

describe('sessionGameScores (team session games)', () => {
  const custom = (over: Record<string, unknown> = {}) => {
    const m = matchOf(medianLobby(), { queueId: 0, ...over })
    // The roster's players lost their position (the client gave none): their roster lane is used.
    for (const p of m.info.participants) if (['blue-MID', 'blue-ADC', 'blue-SUPPORT', 'red-TOP'].includes(p.puuid)) { p.teamPosition = ''; p.individualPosition = '' }
    return m
  }
  // The whole blue side is the roster (DECISIONS 06/12: a custom game counts only with roster players alone on our side).
  const roster = [
    { puuid: 'blue-TOP', role: 'TOP' as const },
    { puuid: 'blue-JUNGLE', role: 'JUNGLE' as const },
    { puuid: 'blue-MID', role: 'MID' as const },
    { puuid: 'blue-ADC', role: 'ADC' as const },
    { puuid: 'app-sup', role: 'SUPPORT' as const, riotIds: ['Sup#EUW'] },
    { puuid: 'red-TOP', role: 'TOP' as const },
  ]
  const withSup = () => {
    const m = custom()
    const sup = m.info.participants.find((p: any) => p.puuid === 'blue-SUPPORT')
    Object.assign(sup, { puuid: 'lcu-unknown-5', riotIdGameName: 'SUP', riotIdTagline: 'euw' })
    return m
  }

  it("scores the roster's players on the team's side, by roster lane", () => {
    const scores = sessionGameScores({ matchJson: withSup(), ourTeamId: 100 }, roster)
    expect(scores.map((s) => s.puuid).sort()).toEqual(['app-sup', 'blue-ADC', 'blue-JUNGLE', 'blue-MID', 'blue-TOP'])
    // Median players by their roster lane: 55 raw in a win, whatever the role.
    for (const s of scores) expect(s).toMatchObject({ queueId: 0, win: true, score: resultPercentile(55, true) })
  })

  it('finds the side from the roster when it is not stored, and skips Solo/Duo and remakes', () => {
    expect(sessionGameScores({ matchJson: withSup() }, roster)).toHaveLength(5)
    expect(sessionGameScores({ matchJson: matchOf(medianLobby(), { queueId: 420 }), ourTeamId: 100 }, roster)).toEqual([])
    expect(sessionGameScores({ matchJson: custom({ gameDuration: 200 }), ourTeamId: 100 }, roster).every((s) => s.score === null)).toBe(true)
    expect(sessionGameScores({ matchJson: null }, roster)).toEqual([])
  })
})

describe('sessionGameScores: which scrims count (DECISIONS 06/12)', () => {
  const custom = () => matchOf(medianLobby(), { queueId: 0 })
  const blue = ['blue-TOP', 'blue-JUNGLE', 'blue-MID', 'blue-ADC', 'blue-SUPPORT']
  const rosterOf = (puuids: string[]) => puuids.map((puuid) => ({ puuid, role: null }))

  it('counts a custom game with five roster players on our side', () => {
    expect(sessionGameScores({ matchJson: custom(), ourTeamId: 100 }, rosterOf(blue))).toHaveLength(5)
  })

  it('counts four roster players when our side has only four', () => {
    const m = custom()
    m.info.participants = m.info.participants.filter((p: any) => p.puuid !== 'blue-SUPPORT')
    expect(sessionGameScores({ matchJson: m, ourTeamId: 100 }, rosterOf(blue))).toHaveLength(4)
  })

  it('drops a custom game with anyone outside the roster on our side, even four roster players', () => {
    expect(sessionGameScores({ matchJson: custom(), ourTeamId: 100 }, rosterOf(blue.slice(0, 4)))).toEqual([])
    // An unknown client puuid with a Riot ID nobody on the roster has is an outside player too.
    const m = custom()
    Object.assign(m.info.participants.find((p: any) => p.puuid === 'blue-SUPPORT'), { puuid: 'lcu-unknown-9', riotIdGameName: 'Ringer', riotIdTagline: 'EUW' })
    expect(sessionGameScores({ matchJson: m, ourTeamId: 100 }, rosterOf(blue))).toEqual([])
  })

  it('drops a custom game with three roster players on our side', () => {
    const m = custom()
    m.info.participants = m.info.participants.filter((p: any) => !['blue-ADC', 'blue-SUPPORT'].includes(p.puuid))
    expect(sessionGameScores({ matchJson: m, ourTeamId: 100 }, rosterOf(blue))).toEqual([])
  })

  it('keeps the rule to custom games: a session Flex with a random still counts', () => {
    expect(sessionGameScores({ matchJson: matchOf(medianLobby(), { queueId: 440 }), ourTeamId: 100 }, rosterOf(blue.slice(0, 3)))).toHaveLength(3)
  })
})

describe('mvpTeamGames', () => {
  const g = (puuid: string, matchId: string, queueId: number, win = true, score: number | null = 50) => ({ puuid, matchId, queueId, win, score })
  it('keeps session games and Flex played together, never Solo/Duo', () => {
    const stored = [
      g('a', 'F1', 440), g('b', 'F1', 440), g('c', 'F1', 440), // a team Flex
      g('a', 'F2', 440), g('b', 'F2', 440), // two only: not a team game
      g('a', 'S1', 420), g('b', 'S1', 420), g('c', 'S1', 420), // Solo/Duo: never
    ]
    const session = [g('a', 'C1', 0), g('b', 'C1', 0), g('a', 'F1', 440), g('d', 'S2', 420)]
    const games = mvpTeamGames(stored, session)
    expect(games.map((x) => `${x.puuid}|${x.matchId}`).sort()).toEqual(['a|C1', 'a|F1', 'b|C1', 'b|F1', 'c|F1'])
  })
})
