import { describe, it, expect, vi, beforeEach } from 'vitest'
import { buildSessionsReview, filterReviewGames, reviewWindow, type ReviewSessionMeta } from '../../src/lib/sessionsReviewCore'
import { loadSessionsReview, resetSessionsReviewCacheForTests } from '../../src/lib/collectiveStatsData'
import { PLAYERS_BLOCK_VERSION, TEAM_TIMELINE_VERSION } from '../../src/lib/teamTimelineCore'
import type { DatedSessionGame, GameSource } from '../../src/lib/collectiveStatsCore'
import type { RiotIdMember } from '../../src/lib/teamSessionStatsCore'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 2, 12)
const P = (c: string) => c.repeat(40)

// Our team = participants 1-5 (blue, 100): 4 members and a guest (trial) keyed guest:<id>.
const members: RiotIdMember[] = [
  ...[1, 2, 3, 4].map((i) => ({ userId: `u${i}`, riotId: `P${i}#EUW`, displayName: `P${i}`, puuid: P(String(i)) })),
  { userId: 'guest:gu5', riotId: 'P5#EUW', displayName: 'Trial', puuid: P('5'), guestId: 'gu5' },
]

function participants(win: boolean) {
  return Array.from({ length: 10 }, (_, i) => ({
    participantId: i + 1, teamId: i < 5 ? 100 : 200, win: i < 5 ? win : !win, puuid: P(String(i + 1)),
    riotIdGameName: `P${i + 1}`, riotIdTagline: 'EUW', championName: 'Aatrox', teamPosition: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][i % 5],
    kills: 2, assists: 3, deaths: 1, goldEarned: 10000, visionScore: 20, totalDamageDealtToChampions: 10000, totalMinionsKilled: 150,
  }))
}

/** A timeline where our P1 dies alone at 5:00 (positions: P1 far from the others). */
function timeline() {
  const players = Array.from({ length: 10 }, (_, i) => ({
    pid: i + 1, teamId: (i < 5 ? 100 : 200) as 100 | 200,
    xp: Array.from({ length: 31 }, () => 0), gold: Array.from({ length: 31 }, () => 1000),
    ...(i < 5 ? { x: Array.from({ length: 31 }, () => (i === 0 ? 9000 : 1000)), y: Array.from({ length: 31 }, () => (i === 0 ? 9000 : 1000)) } : {}),
  }))
  return {
    version: TEAM_TIMELINE_VERSION, events: [], goldDiffByMinute: [],
    players: { v: PLAYERS_BLOCK_VERSION, players, kills: [{ t: 300_000, killer: 6, victim: 1, assists: [], x: 9000, y: 9000 }], objectives: [] },
  }
}

function sg(id: string, sessionId: string, daysAgo: number | null, source: GameSource, opts: { win?: boolean; tl?: boolean; duration?: number } = {}): DatedSessionGame {
  const playedAt = daysAgo == null ? null : NOW - daysAgo * DAY
  return {
    playedAt, source, sessionId,
    input: {
      id, matchId: `EUW1_${id}`, ourTeamId: 100, timelineSummary: opts.tl ? timeline() : null,
      matchJson: { info: { queueId: source === 'flex' ? 440 : 0, gameDuration: opts.duration ?? 1800, gameStartTimestamp: playedAt, participants: participants(opts.win ?? true), teams: [] } },
    },
  }
}

const meta: ReviewSessionMeta[] = [
  { id: 'sA', title: 'Scrim vs X', eventKind: 'scrim', startsAt: NOW - 40 * DAY },
  { id: 'sB', title: 'Flex', eventKind: 'flex', startsAt: NOW - 5 * DAY },
  { id: 'sC', title: 'Tournoi', eventKind: 'tournament', startsAt: NOW - 2 * DAY },
]
const all = [
  sg('a1', 'sA', 40, 'scrim'), sg('a2', 'sA', 40, 'scrim', { win: false }),
  sg('b2', 'sB', 5, 'flex', { tl: true }), sg('b1', 'sB', 5.1, 'flex'),
  sg('c1', 'sC', 2, 'tournament', { tl: true }), sg('c2', 'sC', 2, 'tournament', { duration: 200 }), // c2: a remake
]

describe('Bilan des sessions: filters', () => {
  it('« all » keeps every game (undated too), 30 j and Split by date, source by game', () => {
    expect(reviewWindow('all', NOW).from).toBeNull()
    expect(reviewWindow('split', NOW).from).toBe(Date.UTC(2026, 0, 1))
    const undated = sg('x', 'sA', null, 'scrim')
    expect(filterReviewGames([...all, undated], { source: 'all', period: 'all' }, NOW)).toHaveLength(7)
    expect(filterReviewGames([...all, undated], { source: 'all', period: '30d' }, NOW).map((g) => g.input.id)).toEqual(['b2', 'b1', 'c1', 'c2'])
    expect(filterReviewGames(all, { source: 'scrim', period: 'all' }, NOW).map((g) => g.sessionId)).toEqual(['sA', 'sA'])
  })
})

describe('Bilan des sessions: shape', () => {
  const r = buildSessionsReview(all, members, meta, { source: 'all', period: 'all', now: NOW })

  it('lists the sessions counted (oldest first) and numbers the games inside each session', () => {
    expect(r.sessions.map((s) => [s.id, s.games, s.title])).toEqual([['sA', 2, 'Scrim vs X'], ['sB', 2, 'Flex'], ['sC', 2, 'Tournoi']])
    expect(r.games.map((g) => [g.sessionId, g.gameIndex, g.gameId])).toEqual([
      ['sA', 1, 'a1'], ['sA', 2, 'a2'], ['sB', 1, 'b1'], ['sB', 2, 'b2'], ['sC', 1, 'c1'], ['sC', 2, 'c2'],
    ])
    expect(r.games.find((g) => g.gameId === 'c2')).toMatchObject({ remake: true, source: 'tournament' })
    // Per-game rows of the sheet's block: the gold lead and which blocks the stored summary has.
    expect(r.games.find((g) => g.gameId === 'b2')).toMatchObject({ goldLead: { at10: 0, at15: 0, ahead15: false }, blocks: { conversion: true, setup: true, deaths: true } })
    expect(r.games.find((g) => g.gameId === 'a1')).toMatchObject({ goldLead: null, blocks: { conversion: false, setup: false, deaths: false } })
  })

  it('every team section says how many sessions and games it is computed on; no data stays null', () => {
    const t = r.team!
    expect(t.n.counted).toEqual({ sessions: 3, games: 5 }) // the remake is out
    expect(t.n.deaths).toEqual({ sessions: 2, games: 2 }) // only b2 and c1 have a timeline
    expect(t.n.objectivesTimeline).toEqual({ sessions: 2, games: 2 })
    expect(t.figures.gamesCounted).toBe(5)
    expect(t.figures.remakes).toBe(1)
    // 03/12: « Préparation objectifs » exists without ward events (it carries the prio); the wards stay unknown, not 0.
    expect(t.n.setup.games).toBe(2)
    expect(t.figures.setup!.byKind.every((k) => k.wardsKnownItems === 0 && k.avgWardsTaken === null && k.avgWardsLost === null)).toBe(true)
    const scrimOnly = buildSessionsReview(all, members, meta, { source: 'scrim', period: 'all', now: NOW })
    expect(scrimOnly.team!.figures.deaths).toBeNull()
    expect(scrimOnly.team!.figures.objectives.dragonsByType).toBeNull()
    expect(scrimOnly.team!.figures.objectives.elder).toBeNull()
  })

  it('each death is listed with its session, its game number in that session, its timer and its player', () => {
    const deaths = r.team!.events.deaths
    expect(deaths).toHaveLength(2)
    expect(deaths[0]).toMatchObject({ sessionId: 'sB', gameIndex: 2, gameId: 'b2', tSec: 300, player: 'P1', phase: 'early', zone: 'isolated' })
    expect(deaths[1]).toMatchObject({ sessionId: 'sC', gameIndex: 1, gameId: 'c1' })
  })

  it('players: members and the trial keyed guest:<id>, with their coverage and their events tagged', () => {
    expect(r.players.map((p) => p.memberId).sort()).toEqual(['guest:gu5', 'u1', 'u2', 'u3', 'u4'])
    const trial = r.players.find((p) => p.memberId === 'guest:gu5')!
    expect(trial.guestId).toBe('gu5')
    const p1 = r.players.find((p) => p.memberId === 'u1')!
    expect(p1.guestId).toBeNull()
    expect(p1.n.counted.sessions).toBe(3)
    expect(p1.n.timeline).toEqual({ sessions: 2, games: 2 })
    expect(p1.games.filter((g) => g.timeline !== 'ready').map((g) => [g.sessionId, g.gameIndex])).toEqual([['sA', 1], ['sA', 2], ['sB', 1], ['sC', 2]])
    expect(p1.events.deaths.map((e) => [e.sessionId, e.gameIndex, e.atSec])).toEqual([['sB', 2, 300], ['sC', 1, 300]])
    expect(p1.total.base).toBeTruthy()
  })

  it('nothing in the period: empty lists, team null', () => {
    const none = buildSessionsReview([], members, meta, { source: 'all', period: '30d', now: NOW })
    expect(none).toMatchObject({ sessions: [], games: [], team: null, players: [] })
  })
})

describe('Bilan des sessions: loader', () => {
  beforeEach(() => resetSessionsReviewCacheForTests())

  it('reads the group once (progress), then every period / source change is computed in memory', async () => {
    const read = vi.fn(async (onProgress: (d: number, t: number) => void) => { onProgress(1, 1); return { games: all, members, sessions: meta } })
    const progress = vi.fn()
    const deps = { read, onProgress: progress, now: () => NOW }
    const a = await loadSessionsReview('grp', { source: 'all', period: 'all' }, deps)
    const b = await loadSessionsReview('grp', { source: 'flex', period: '30d' }, deps)
    expect(a.sessions).toHaveLength(3)
    expect(b.sessions.map((s) => s.id)).toEqual(['sB'])
    expect(read).toHaveBeenCalledTimes(1)
    expect(progress).toHaveBeenCalledWith(1, 1)
    expect(await loadSessionsReview('grp', { source: 'all', period: 'all' }, deps)).toBe(a)
    await loadSessionsReview('grp', { source: 'all', period: 'all', refresh: true }, deps)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('a failed read is not kept', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ games: [], members, sessions: [] })
    await expect(loadSessionsReview('grp', { source: 'all', period: 'all' }, { read, now: () => NOW })).rejects.toThrow('down')
    await expect(loadSessionsReview('grp', { source: 'all', period: 'all' }, { read, now: () => NOW })).resolves.toMatchObject({ team: null })
  })
})
