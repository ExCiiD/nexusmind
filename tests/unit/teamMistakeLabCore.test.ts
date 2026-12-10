import { describe, it, expect } from 'vitest'
import {
  TEAM_LAB_MIN_PLAYERS,
  isTeamLabGame,
  majorityWins,
  parseTeamLabRoster,
  payloadSignature,
  playerBreakdown,
  rosterKeysOnSide,
  sideOfMatch,
  teamGames,
  teamLabPayload,
  teamOccurrences,
  teamTrend,
  trendDelta,
  type TeamLabData,
  type TeamLabPlayer,
} from '@/lib/teamMistakeLabCore'
import { rankMistakes } from '@/lib/mistakeInsights'

const P = (n: string) => `puuid-${n}`.padEnd(30, 'x')
const NOW = Date.parse('2026-12-05T20:00:00Z')

/** Five starters (one member with two accounts), one sub, one guest. */
const roster: TeamLabPlayer[] = [
  { key: 'u-top', userId: 'u-top', name: 'Kaito', puuids: [P('top')] },
  { key: 'u-jgl', userId: 'u-jgl', name: 'Vexa', puuids: [P('jgl'), P('jgl-smurf')] },
  { key: 'u-mid', userId: 'u-mid', name: 'Nyra', puuids: [P('mid')] },
  { key: 'u-adc', userId: 'u-adc', name: 'Rook', puuids: [P('adc')] },
  { key: 'u-sup', userId: 'u-sup', name: 'Lumi', puuids: [P('sup')] },
  { key: 'u-sub', userId: 'u-sub', name: 'Oskr', puuids: [P('sub')] },
  { key: 'guest:g1', userId: null, name: 'Brann', puuids: [P('guest')] },
]

const match = (blue: string[], red: string[], winBlue = true, me = blue[0]) => ({
  metadata: { matchId: 'EUW1_7000000001' },
  info: {
    gameStartTimestamp: NOW - 3 * 3600_000,
    gameDuration: 1834,
    participants: [
      ...blue.map((puuid) => ({ puuid, teamId: 100, win: winBlue, championName: puuid === me ? "Kai'Sa" : 'Ahri', teamPosition: puuid === me ? 'BOTTOM' : 'MIDDLE' })),
      ...red.map((puuid) => ({ puuid, teamId: 200, win: !winBlue, championName: 'Garen', teamPosition: 'TOP' })),
    ],
  },
})
const randoms = (n: number, prefix = 'rnd') => Array.from({ length: n }, (_, i) => P(`${prefix}${i}`))

describe('the rule of the 5 players', () => {
  it('counts a game with the five starters on one side', () => {
    const allies = [P('top'), P('jgl'), P('mid'), P('adc'), P('sup')]
    expect(rosterKeysOnSide(allies, roster)).toEqual(['u-adc', 'u-jgl', 'u-mid', 'u-sup', 'u-top'])
    expect(isTeamLabGame(allies, roster)).toBe(true)
  })

  it('counts the subs and the guests (with a verified puuid) like the starters', () => {
    expect(isTeamLabGame([P('top'), P('sub'), P('mid'), P('guest'), P('sup')], roster)).toBe(true)
  })

  it('counts a player on a linked account once, as themselves', () => {
    const allies = [P('top'), P('jgl-smurf'), P('mid'), P('adc'), P('sup')]
    expect(rosterKeysOnSide(allies, roster)).toContain('u-jgl')
    expect(isTeamLabGame(allies, roster)).toBe(true)
  })

  it('never counts a game with four roster players or fewer', () => {
    expect(isTeamLabGame([P('top'), P('jgl'), P('mid'), P('adc'), randoms(1)[0]], roster)).toBe(false)
    expect(isTeamLabGame([P('top'), ...randoms(4)], roster)).toBe(false)
    expect(TEAM_LAB_MIN_PLAYERS).toBe(5)
  })

  it('never counts the same person twice (two accounts of one player on one side)', () => {
    expect(rosterKeysOnSide([P('jgl'), P('jgl-smurf'), P('top'), P('mid'), P('adc')], roster)).toHaveLength(4)
    expect(isTeamLabGame([P('jgl'), P('jgl-smurf'), P('top'), P('mid'), P('adc')], roster)).toBe(false)
  })

  it('only looks at my side: five roster players split across both teams is not a team game', () => {
    const m = match([P('top'), P('jgl'), P('mid'), ...randoms(2)], [P('adc'), P('sup'), ...randoms(3, 'red')], true, P('top'))
    const side = sideOfMatch(m, [P('top')])!
    expect(side.allies).toHaveLength(5)
    expect(isTeamLabGame(side.allies, roster)).toBe(false)
  })
})

describe('sideOfMatch', () => {
  const five = [P('adc'), P('top'), P('jgl'), P('mid'), P('sup')]
  it('finds my side, my champion, my role, the result and the date', () => {
    const side = sideOfMatch(match(five, randoms(5, 'red'), false, P('adc')), [P('adc')])!
    expect(side.puuid).toBe(P('adc'))
    expect(side.allies).toEqual([...five].sort())
    expect(side.win).toBe(false)
    expect(side.champion).toBe("Kai'Sa")
    expect(side.role).toBe('BOTTOM')
    expect(side.durationSec).toBe(1834)
    expect(side.playedAt).toBe(new Date(NOW - 3 * 3600_000).toISOString())
  })
  it('answers null when I did not play the game, or the side is not five players', () => {
    expect(sideOfMatch(match(five, randoms(5, 'red')), [P('nobody')])).toBeNull()
    expect(sideOfMatch(match(five.slice(0, 4), randoms(5, 'red'), true, P('adc')), [P('adc')])).toBeNull()
    expect(sideOfMatch(null, [P('adc')])).toBeNull()
  })
})

describe('teamLabPayload', () => {
  const five = [P('adc'), P('top'), P('jgl'), P('mid'), P('sup')]
  const side = sideOfMatch(match(five, randoms(5, 'red'), true, P('adc')), [P('adc')])!
  const occ = [
    { tag: { id: 't1', slug: 'caught-out', label: 'Caught out alone', category: 'macro' }, gameTimeSec: 900.4, severity: 3, tier: 'fatal' as const, gold: 1240, garbageTime: false, autoDetected: true, recordingId: 'rec1' },
    { tag: { id: 't2', slug: 'forgot-trinket', label: 'Forgot trinket', category: 'vision' }, gameTimeSec: 120, severity: 9, tier: null, gold: null, garbageTime: true, autoDetected: false, recordingId: null },
  ]

  it('sends the minimal lines of a team game, sorted by game time, clamped', () => {
    const p = teamLabPayload('EUW1_7000000001', side, roster, occ, true, NOW)!
    expect(p.game).toMatchObject({ matchId: 'EUW1_7000000001', puuid: P('adc'), champion: 'KaiSa', role: 'BOTTOM', win: true, durationSec: 1834, hasVideo: true })
    expect(p.mistakes.map((m) => m.slug)).toEqual(['forgot-trinket', 'caught-out'])
    expect(p.mistakes[0]).toEqual({ slug: 'forgot-trinket', label: 'Forgot trinket', category: 'vision', gameTimeSec: 120, severity: 3, tier: null, gold: null, garbageTime: true, autoDetected: false, hasVideo: false })
    expect(p.mistakes[1]).toMatchObject({ gameTimeSec: 900, tier: 'fatal', gold: 1240, autoDetected: true, hasVideo: true })
    // No free text: the note never leaves the PC.
    expect(JSON.stringify(p)).not.toContain('note')
  })

  it('sends nothing for a game that is not a team game, a bad match id or a game out of the window', () => {
    const solo = sideOfMatch(match([P('adc'), ...randoms(4)], randoms(5, 'red'), true, P('adc')), [P('adc')])!
    expect(teamLabPayload('EUW1_7000000001', solo, roster, occ, true, NOW)).toBeNull()
    expect(teamLabPayload('not a match', side, roster, occ, true, NOW)).toBeNull()
    expect(teamLabPayload('EUW1_7000000001', { ...side, playedAt: new Date(NOW - 130 * 86_400_000).toISOString() }, roster, occ, true, NOW)).toBeNull()
  })

  it('sends a team game with no mistake (it replaces older lines)', () => {
    expect(teamLabPayload('EUW1_7000000001', side, roster, [], false, NOW)?.mistakes).toEqual([])
  })

  it('the signature changes with the content only', () => {
    const a = teamLabPayload('EUW1_7000000001', side, roster, occ, true, NOW)!
    const b = teamLabPayload('EUW1_7000000001', side, roster, [...occ].reverse(), true, NOW)!
    expect(payloadSignature(a)).toBe(payloadSignature(b))
    expect(payloadSignature(a)).not.toBe(payloadSignature(teamLabPayload('EUW1_7000000001', side, roster, occ.slice(0, 1), true, NOW)!))
  })
})

describe('parseTeamLabRoster', () => {
  it('keeps well-formed players and verified-looking puuids only', () => {
    const r = parseTeamLabRoster({ min: 5, me: 'u-top', players: [{ key: 'u-top', userId: 'u-top', name: 'Kaito', puuids: [P('top'), 'bad'] }, { nope: 1 }] })!
    expect(r.me).toBe('u-top')
    expect(r.players).toEqual([{ key: 'u-top', userId: 'u-top', name: 'Kaito', puuids: [P('top')] }])
    expect(parseTeamLabRoster(null)).toBeNull()
  })
})

describe('aggregation', () => {
  const day = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
  const game = (matchId: string, userId: string, d: number, win: boolean) => ({ matchId, userId, champion: 'Ahri', role: 'MIDDLE', win, playedAt: day(d), durationSec: 1800, rosterKeys: [], hasVideo: true })
  const mk = (matchId: string, userId: string, ord: number, slug: string, t = 600, tier: 'fatal' | 'medium' | 'trivial' | null = 'medium') => ({
    matchId, userId, ord, slug, label: slug, category: 'macro', gameTimeSec: t, severity: 2, tier, gold: null, garbageTime: false, autoDetected: true, hasVideo: ord % 2 === 0,
  })
  const data: TeamLabData = {
    available: true,
    roster: { min: 5, me: 'u-mid', players: roster },
    myUserId: 'u-mid',
    myRecordings: { EUW1_1: 'rec-local' },
    vods: [{ userId: 'u-top', matchId: 'EUW1_2', youtubeVideoId: 'abcdefghijk', videoOffsetSec: 12 }],
    games: [
      game('EUW1_1', 'u-mid', 10, true), game('EUW1_1', 'u-top', 10, true),
      game('EUW1_2', 'u-mid', 5, false), game('EUW1_2', 'u-top', 5, false),
      game('EUW1_3', 'u-top', 1, true),
      game('EUW1_4', 'u-top', 40, false),
    ],
    mistakes: [
      mk('EUW1_1', 'u-mid', 0, 'caught-out', 700), mk('EUW1_1', 'u-mid', 1, 'overstay'),
      mk('EUW1_1', 'u-top', 0, 'caught-out', 400),
      mk('EUW1_2', 'u-mid', 0, 'caught-out', 1600, 'fatal'), mk('EUW1_2', 'u-top', 0, 'caught-out', 1500), mk('EUW1_2', 'u-top', 1, 'face-checked', 800, 'trivial'),
      mk('EUW1_4', 'u-top', 0, 'overstay'),
      mk('EUW1_9', 'u-top', 0, 'orphan'), // no game row: never shown
    ],
  }

  it('turns the shared lines into occurrences keyed by team game, with the player and where to rewatch', () => {
    const occ = teamOccurrences(data)
    expect(occ).toHaveLength(7)
    const mineLocal = occ.find((o) => o.matchId === 'EUW1_1' && o.mine && o.tag.slug === 'caught-out')!
    expect(mineLocal.replay).toEqual({ kind: 'local', recordingId: 'rec-local' })
    expect(mineLocal.player.name).toBe('Nyra')
    expect(mineLocal.game.id).toBe('EUW1_1')
    const yt = occ.find((o) => o.matchId === 'EUW1_2' && o.player.userId === 'u-top' && o.tag.slug === 'caught-out')!
    expect(yt.replay).toEqual({ kind: 'youtube', url: 'https://www.youtube.com/watch?v=abcdefghijk&t=1478s' })
    const elsewhere = occ.find((o) => o.matchId === 'EUW1_1' && o.player.userId === 'u-top')!
    expect(elsewhere.replay.kind).toBe('elsewhere')
  })

  it('ranks the team mistakes with the solo Lab rules, per team game', () => {
    const occ = teamOccurrences(data)
    const ranking = rankMistakes(occ)
    expect(ranking[0]).toMatchObject({ slug: 'caught-out', count: 4, games: 2 })
    // The trivial one stays out of « all tiers », as in the solo Lab.
    expect(ranking.find((r) => r.slug === 'face-checked')).toBeUndefined()
  })

  it('lists the team games of the window once each, oldest first', () => {
    const g = teamGames(data.games, 30, NOW)
    expect(g.map((x) => x.matchId)).toEqual(['EUW1_1', 'EUW1_2', 'EUW1_3'])
    expect(g[0].userIds.sort()).toEqual(['u-mid', 'u-top'])
  })

  it('breaks the mistakes down per player, per team game', () => {
    const games = teamGames(data.games, 30, NOW)
    const ids = new Set(games.map((g) => g.matchId))
    const occ = teamOccurrences(data).filter((o) => ids.has(o.matchId))
    const rows = playerBreakdown(occ, data.games, ids, new Map(roster.filter((p) => p.userId).map((p) => [p.userId!, p.name])))
    const nyra = rows.find((r) => r.userId === 'u-mid')!
    const kaito = rows.find((r) => r.userId === 'u-top')!
    expect(nyra).toMatchObject({ games: 2, count: 3, perGame: 1.5, topSlug: 'caught-out', topCount: 2 })
    expect(kaito).toMatchObject({ games: 3, count: 3, perGame: 1, topSlug: 'caught-out' })
    expect(kaito.bySlug).toEqual({ 'caught-out': 2, 'face-checked': 1 })
    expect(rows[0].userId).toBe('u-mid')
  })

  it('follows the evolution game by game, a clean game at 0', () => {
    const games = teamGames(data.games, 30, NOW)
    const pts = teamTrend(teamOccurrences(data), games, ['caught-out'])
    expect(pts.map((p) => [p.label, p.counts['caught-out'], p.total])).toEqual([['#1', 2, 3], ['#2', 2, 3], ['#3', 0, 0]])
    expect(teamTrend(teamOccurrences(data), games, ['caught-out'], 2).map((p) => p.matchId)).toEqual(['EUW1_2', 'EUW1_3'])
  })

  it('keeps the majority result when copies of a match disagree (Cyber LB2), never blocking a copy', () => {
    const copies = [game('EUW1_5', 'u-top', 2, true), game('EUW1_5', 'u-mid', 2, true), game('EUW1_5', 'u-adc', 2, false)]
    expect(majorityWins(copies).get('EUW1_5')).toEqual({ win: true, disputed: true })
    expect(teamGames(copies, 30, NOW)[0]).toMatchObject({ win: true, disputed: true, userIds: ['u-top', 'u-mid', 'u-adc'] })
    expect(majorityWins([game('EUW1_6', 'u-top', 2, false)]).get('EUW1_6')).toEqual({ win: false, disputed: false })
  })

  it('compares the first and second half of the games shown', () => {
    const pts = [3, 3, 1, 1].map((total, i) => ({ label: `#${i + 1}`, matchId: String(i), win: true, counts: {}, total }))
    expect(trendDelta(pts)).toEqual({ before: 3, after: 1 })
    expect(trendDelta(pts.slice(0, 3))).toBeNull()
  })
})
