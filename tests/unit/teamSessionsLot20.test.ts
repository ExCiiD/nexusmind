import { describe, expect, it } from 'vitest'
import {
  bandOf, filterMoments, lostFightsMissing, inPeriod, listPeriodOf, matchIdsOf, mineFirst, momentsOf, periodStartMs, reviewPeriodOf, MOMENT_KINDS,
} from '../../src/pages/TeamSessions/sessions/sessionsView'
import type { SessionsReview } from '../../src/lib/sessionsReviewCore'
import type { TeamSessionHistoryRow } from '../../src/lib/teamSessionHistory'

const NOW = Date.UTC(2026, 11, 3, 12)
const DAY = 86_400_000

const row = (p: Partial<TeamSessionHistoryRow>): TeamSessionHistoryRow => ({
  sessionId: 's', calendarEventId: 'e', kind: 'scrim', title: 't', opponent: null, startsAt: new Date(NOW - DAY).toISOString(), endsAt: new Date(NOW).toISOString(),
  format: null, games: [], wins: 0, losses: 0, playedSec: 0, objectives: { total: 0, held: 0, judged: 0 }, hasNotes: false, review: 'none', ...p,
})

const ref = (sessionId: string, gameIndex: number) => ({ sessionId, gameIndex, gameId: `${sessionId}-g${gameIndex}`, playedAt: NOW - DAY })
const death = (sessionId: string, gameIndex: number, atSec: number, early: boolean, isolated: boolean | null) => ({
  ...ref(sessionId, gameIndex), matchId: `M-${sessionId}-${gameIndex}`, atSec, tMs: atSec * 1000, clock: '', x: 1000, y: 2000, zone: 'bot-river' as const,
  early, isolated, reason: isolated ? ('alone' as const) : null, otherChampion: 'Vi', assisters: 1, vodSeekSec: atSec - 10,
})

function review(): SessionsReview {
  return {
    source: 'all', period: 'split', window: { from: null, to: NOW }, fetchedAt: '',
    sessions: [
      { id: 'old', title: 'Old', eventKind: 'scrim', startsAt: NOW - 9 * DAY, games: 1, sources: ['scrim'] },
      { id: 'new', title: 'New', eventKind: 'scrim', startsAt: NOW - DAY, games: 2, sources: ['scrim'] },
    ],
    games: [{ ...ref('new', 1), source: 'scrim', win: true, remake: false, durationSec: 1800, side: 'red', timeline: 'ready', goldLead: null, blocks: { conversion: true, setup: true, deaths: true } }],
    team: {
      figures: {} as never, n: {} as never,
      events: {
        deaths: [],
        fights: [
          { ...ref('new', 2), atSec: 900, kills: 3, deaths: 0, objective: null, delaySec: null, objectives: [], enemyCampsTaken: 0, platesTaken: 0, converted: false },
          { ...ref('new', 2), atSec: 1000, kills: 3, deaths: 0, objective: 'dragon', delaySec: 20, objectives: ['dragon'], enemyCampsTaken: 0, platesTaken: 0, converted: true },
        ],
        setups: [
          { ...ref('new', 1), kind: 'baron', atSec: 1325, wardsPlaced: 0, wardsCleared: 0, wardsKnown: true, outcome: 'lost', prio: null },
          { ...ref('new', 1), kind: 'dragon', atSec: 600, wardsPlaced: 3, wardsCleared: 1, wardsKnown: true, outcome: 'taken', prio: null },
        ],
        crossmap: [{ ...ref('new', 1), atSec: 1327, kind: 'baron', verdict: 'no-trade', reason: null, value: null, objectiveValue: null }],
      },
    },
    players: [
      { memberId: 'u-adc', guestId: null, displayName: 'Rook', role: 'ADC', total: {} as never, radar: [], highlights: {} as never, games: [], n: {} as never,
        events: { deaths: [death('new', 1, 760, true, true), death('old', 1, 1500, false, true), death('new', 2, 1600, false, false)], kills: [], objectives: [], crossmap: [], badWards: [] } },
      { memberId: 'me', guestId: null, displayName: 'Nyra', role: 'MID', total: {} as never, radar: [], highlights: {} as never, games: [], n: {} as never,
        events: { deaths: [death('new', 2, 300, true, null)], kills: [], objectives: [], crossmap: [], badWards: [] } },
    ],
  } as unknown as SessionsReview
}

describe('Lot 20 · periods', () => {
  it('maps the shared period list onto the APIs and cuts 7 days here', () => {
    expect(listPeriodOf('7d')).toBe('30d')
    expect(listPeriodOf('split')).toBe('season')
    expect(reviewPeriodOf('season')).toBe('split')
    expect(periodStartMs('7d', NOW)).toBe(NOW - 7 * DAY)
    expect(inPeriod(new Date(NOW - 8 * DAY).toISOString(), '7d', NOW)).toBe(false)
    expect(inPeriod(new Date(NOW - 8 * DAY).toISOString(), '30d', NOW)).toBe(true)
    expect(inPeriod(null, '7d', NOW)).toBe(false)
  })
})

describe('Lot 20 · band', () => {
  it('counts the V–D record, the objectives and the reviews of sessions with games only', () => {
    const b = bandOf([
      row({ kind: 'scrim', wins: 2, losses: 1, objectives: { total: 3, held: 2, judged: 3 }, review: 'done', games: [{ gameId: 'a', win: true, durationSec: 1 }] }),
      row({ kind: 'flex', wins: 1, losses: 1, review: 'pending' }),
      row({ kind: 'meeting', review: 'done' }),
    ])
    expect(b).toMatchObject({ sessions: 3, wins: 3, losses: 2, objectivesHeld: 2, objectivesTotal: 3, reviewable: 2, reviewed: 1 })
    expect(b.byKind).toMatchObject({ scrim: 1, flex: 1, meeting: 1 })
  })
})

describe('Lot 20 · moments from Engine', () => {
  const list = momentsOf(review())
  it('keeps early deaths, isolated deaths after 14:00, unconverted fights and lost objectives, nothing else', () => {
    expect(list.map((m) => m.kind).sort()).toEqual(['early', 'early', 'fight', 'isolated', 'objective'])
    expect(list.some((m) => m.death && m.atSec === 1600)).toBe(false) // a grouped death after 14:00 is not a moment
    expect(list.some((m) => m.fight && m.atSec === 1000)).toBe(false) // a converted fight neither
  })
  it('gives a lost objective the crossmap verdict Engine read for it', () => {
    const o = list.find((m) => m.kind === 'objective')!
    expect(o.objective).toMatchObject({ kind: 'baron', verdict: 'no-trade', wardsKnown: true, wardsPlaced: 0 })
    expect(o.seekSec).toBe(1315)
    expect(o.side).toBe('red')
  })
  it('uses Engine\'s seek time for a death and orders the latest session first, game by game', () => {
    const d = list.find((m) => m.kind === 'early' && m.memberId === 'u-adc')!
    expect(d.seekSec).toBe(750)
    expect(d.death).toMatchObject({ killer: 'Vi', assisters: 1, zone: 'bot-river' })
    expect(list[list.length - 1].sessionId).toBe('old')
    expect(list.filter((m) => m.sessionId === 'new').map((m) => m.gameIndex)).toEqual([1, 1, 2, 2])
  })
  it('filters by session, game, player or the team, and kind', () => {
    const all = new Set(MOMENT_KINDS)
    expect(filterMoments(list, { sessionId: 'new', gameIndex: 2, player: null, kinds: all })).toHaveLength(2)
    expect(filterMoments(list, { sessionId: null, gameIndex: null, player: 'team', kinds: all }).every((m) => m.memberId == null)).toBe(true)
    expect(filterMoments(list, { sessionId: null, gameIndex: null, player: 'me', kinds: all })).toHaveLength(1)
    expect(filterMoments(list, { sessionId: null, gameIndex: null, player: null, kinds: new Set(['objective'] as const) })).toHaveLength(1)
  })
  it('puts my moments first for a player', () => {
    expect(mineFirst(list, 'me')[0].memberId).toBe('me')
    expect(mineFirst(list, null)).toEqual(list)
  })
  it('reads the match ids of the games from the deaths (the recordings\' key)', () => {
    expect(matchIdsOf(review())).toMatchObject({ 'new-g1': 'M-new-1', 'old-g1': 'M-old-1' })
    expect(momentsOf(null)).toEqual([])
  })
})

describe('05/12 · lost teamfights and skirmishes', () => {
  const withLost = (): SessionsReview => {
    const r = review() as unknown as { games: Array<Record<string, unknown>>; team: { events: Record<string, unknown> } }
    r.games.push({ ...ref('old', 1), source: 'scrim', win: false, remake: false, durationSec: 1700, side: 'blue', timeline: 'ready', goldLead: null, blocks: { conversion: true, setup: true, deaths: true } })
    r.games[0].blocks = { conversion: true, setup: true, deaths: true, lostFights: true }
    r.team.events.lostFights = [
      { ...ref('new', 1), startSec: 1215, atSec: 1240, type: 'teamfight', kills: 2, deaths: 4, lanes: ['top', 'jungle', 'mid', 'bot'], involvedOurs: 5, involvedTheirs: 5, lostBy: 'objective', enemyPlates: 0, enemyObjective: true, x: 9800, y: 4400 },
      { ...ref('new', 1), startSec: 610, atSec: 618, type: 'skirmish', kills: 2, deaths: 2, lanes: ['mid', 'jungle'], involvedOurs: 2, involvedTheirs: 3, lostBy: 'plates', enemyPlates: 2, enemyObjective: false, x: null, y: null },
    ]
    return r as unknown as SessionsReview
  }
  it('gives each lost fight its kind, its first kill as its time and Revoir 10 s before', () => {
    const lost = momentsOf(withLost()).filter((m) => m.lost)
    expect(lost.map((m) => m.kind)).toEqual(['skirmish', 'teamfight'])
    const tf = lost.find((m) => m.kind === 'teamfight')!
    expect(tf).toMatchObject({ atSec: 1215, seekSec: 1205, memberId: null })
    expect(tf.lost).toMatchObject({ lostBy: 'objective', x: 9800, y: 4400, involvedOurs: 5 })
    expect(lost[0].lost?.x).toBeNull()
  })
  it('counts the games without the block as « à ré-extraire », not zero fights', () => {
    expect(lostFightsMissing(withLost())).toBe(1)
    expect(lostFightsMissing(withLost(), 'new')).toBe(0)
    expect(lostFightsMissing(review())).toBe(1)
    expect(lostFightsMissing(null)).toBe(0)
  })
})
