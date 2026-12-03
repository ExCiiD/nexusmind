import { describe, expect, it } from 'vitest'
import { numberReview, perGameOf, reviewCollective, reviewIndiv, reviewPlayers, sessionsNewestFirst } from '../../src/lib/sessionsReviewView'
import type { ReviewPlayer, SessionsReview } from '../../src/lib/sessionsReviewCore'

const cov = (sessions: number, games: number) => ({ sessions, games })
const game = (sessionId: string, gameIndex: number, o: Partial<SessionsReview['games'][number]> = {}) => ({
  sessionId, gameIndex, gameId: `${sessionId}-${gameIndex}`, playedAt: null, source: 'scrim' as const, win: true, remake: false, durationSec: 1800, side: 'blue' as const, timeline: 'ready' as const,
  goldLead: null, blocks: { conversion: true, setup: false, deaths: true }, ...o,
})
const ref = (sessionId: string, gameIndex: number) => ({ sessionId, gameIndex, gameId: `${sessionId}-${gameIndex}`, playedAt: null })
const phase = () => ({ isolated: 0, grouped: 0, unknown: 0 })

function review(): SessionsReview {
  return {
    source: 'all', period: 'all', window: { from: null, to: 1 }, fetchedAt: '',
    sessions: [
      { id: 'a', title: 'Scrim A', eventKind: 'scrim', startsAt: 1, games: 2, sources: ['scrim'] },
      { id: 'b', title: null, eventKind: null, startsAt: 2, games: 2, sources: ['scrim'] },
    ],
    games: [game('a', 1), game('a', 2, { timeline: 'no-timeline', blocks: { conversion: false, setup: false, deaths: false } }), game('b', 1), game('b', 2, { win: false })],
    team: {
      figures: {
        gamesCounted: 4, remakes: 0, gamesWithTimeline: 3,
        objectives: { dragons: { ours: 6, theirs: 2 }, dragonsByType: null, elder: null, grubs: { ours: 9, theirs: 3 }, herald: { ours: 2, theirs: 1 }, baron: { ours: 3, theirs: 1 }, towers: { ours: 30, theirs: 12 },
          firsts: { blood: { us: 3, them: 1, games: 4 }, tower: { us: 2, them: 2, games: 4 }, dragon: { us: 3, them: 1, games: 4 }, herald: { us: 2, them: 1, games: 3 } } },
        goldLead: { avgAt10: 300, avgAt15: 800, avgAt20: null, ahead15: 2, lostWhileAhead: 0, gamesJudged: 3 },
        fightConversion: { fightsWon: 2, converted: 1, ratePct: 50, byObjective: 1, enemyCampsTaken: null, platesTaken: null },
        setup: null,
        deaths: { early: { isolated: 1, grouped: 0, unknown: 0 }, mid: { isolated: 0, grouped: 1, unknown: 0 }, late: phase(), total: 2 },
        rules: null, kp: [], bySide: { blue: { games: 3, wins: 3 }, red: { games: 1, wins: 0 } }, byDuration: { short: { games: 0, wins: 0 }, medium: { games: 4, wins: 3 }, long: { games: 0, wins: 0 } },
      },
      n: { counted: cov(2, 4), objectives: cov(2, 4), objectivesTimeline: cov(2, 3), goldLead: cov(2, 3), conversion: cov(2, 3), setup: cov(0, 0), deaths: cov(2, 3), rules: cov(0, 0), kp: cov(2, 4) },
      events: {
        deaths: [{ ...ref('a', 1), tSec: 300, player: 'Kaito', champion: 'Ornn', phase: 'early', zone: 'isolated' }, { ...ref('b', 2), tSec: 1000, player: 'Nyra', champion: 'Azir', phase: 'mid', zone: 'grouped' }],
        fights: [{ ...ref('b', 1), atSec: 600, kills: 3, deaths: 0, objective: 'dragon', delaySec: 30, objectives: ['dragon'], enemyCampsTaken: 1, platesTaken: null, converted: true }, { ...ref('b', 1), atSec: 900, kills: 2, deaths: 1, objective: null, delaySec: null, objectives: [], enemyCampsTaken: 0, platesTaken: null, converted: false }],
        setups: [], crossmap: [],
      },
    },
    players: [],
  } as unknown as SessionsReview
}

describe('numberReview', () => {
  it('numbers every game across sessions and names it S·G', () => {
    const nb = numberReview(review())
    expect(nb.num('b', 2)).toBe(4)
    expect(nb.label(3)).toBe('S2·G1')
    expect(nb.labelOfId('a-2')).toBe('S1·G2')
    expect(nb.labelOfId(null)).toBeNull()
  })
})

describe('reviewCollective', () => {
  it('rebuilds the sheet games from the events, with the running numbers', () => {
    const r = review()
    const c = reviewCollective(r, numberReview(r))!
    expect(c.games.map((g) => g.gameIndex)).toEqual([1, 2, 3, 4])
    // S2·G1 had the two fights, one converted; a game without timeline has no conversion (not 0).
    expect(c.games[2].fightConversion).toMatchObject({ fightsWon: 2, converted: 1, byObjective: 1, enemyCampsTaken: 1, platesTaken: null })
    expect(c.games[1].fightConversion).toBeNull()
    expect(c.games[0].fightConversion).toMatchObject({ fightsWon: 0, converted: 0 })
    // The deaths list: every death, numbered like the rest.
    expect(c.deaths?.events?.map((e) => e.gameIndex)).toEqual([1, 4])
    expect(c.games[3].deaths?.mid.grouped).toBe(1)
  })

  it('keeps a missing figure missing', () => {
    const r = review()
    const c = reviewCollective(r, numberReview(r))!
    expect(c.goldLead.avgAt20).toBeNull()
    expect(c.games.every((g) => g.goldLead === null)).toBe(true)
    expect(c.setup).toBeNull()
    expect(reviewCollective({ ...r, team: null }, numberReview(r))).toBeNull()
  })

  it('reads the per-game gold lead and blocks (a block with zero items is present)', () => {
    const r = review()
    r.games[0] = { ...r.games[0], goldLead: { at10: 100, at15: 900, at20: null, ahead15: false, lostWhileAhead: false }, blocks: { conversion: true, setup: true, deaths: true } }
    const c = reviewCollective(r, numberReview(r))!
    expect(c.games[0].goldLead?.at15).toBe(900)
    expect(c.games[0].setup).toEqual({ items: [], wardsKnown: false, vision: null })
  })
})

const player = (id: string, role: string, games: number, guestId: string | null = null): ReviewPlayer => ({
  memberId: id, guestId, displayName: id, role, total: {} as ReviewPlayer['total'], radar: [], highlights: {} as ReviewPlayer['highlights'],
  games: [{ ...ref('a', 1), timeline: 'ready' }, { ...ref('a', 2), timeline: 'no-timeline' }],
  n: { counted: cov(1, games), timeline: cov(1, games), vsOpponent: cov(1, games), lane: cov(1, games), objectives: cov(1, games), rules: cov(1, games), wards: cov(0, 0) },
  events: { deaths: [{ ...ref('b', 2), atSec: 60 } as never], kills: [], objectives: [{ ...ref('a', 1), kind: 'dragon', atSec: 400 } as never], crossmap: [], badWards: [] },
})

describe('players', () => {
  it('members by lane, then guests; min games filters', () => {
    const list = [player('g', 'ADC', 4, 'x'), player('s', 'SUPPORT', 6), player('t', 'TOP', 2)]
    expect(reviewPlayers(list, 1).map((p) => p.memberId)).toEqual(['t', 's', 'g'])
    expect(reviewPlayers(list, 3).map((p) => p.memberId)).toEqual(['s', 'g'])
  })

  it('a player as the sheet stats: events numbered, his games with their timeline state', () => {
    const r = review()
    const i = reviewIndiv(player('t', 'TOP', 3), numberReview(r))
    expect(i.deathEvents?.[0].gameIndex).toBe(4)
    expect(i.games.map((g) => [g.gameIndex, g.timelineStatus])).toEqual([[1, 'ready'], [2, 'no-timeline']])
    expect(i.games[0].objectives?.events).toHaveLength(1)
    expect(i.games[1].objectives?.events).toHaveLength(0)
    expect(i.gamesCounted).toBe(3)
  })
})

describe('perGameOf and the sessions list', () => {
  it('a total per game, null without a game', () => {
    expect(perGameOf(12, cov(2, 4))).toBe(3)
    expect(perGameOf(5, cov(0, 0))).toBeNull()
    expect(perGameOf(null, cov(1, 1))).toBeNull()
  })
  it('newest session first, with its games', () => {
    const r = review()
    const s = sessionsNewestFirst(r, numberReview(r))
    expect(s.map((x) => [x.id, x.no, x.results.length])).toEqual([['b', 2, 2], ['a', 1, 2]])
  })
})
