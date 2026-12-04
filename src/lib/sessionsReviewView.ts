/**
 * « Bilan des sessions » (decision 02/12): the average of every team session sheet, shown with the session sheet's own
 * components. The data is back-tryouts' `computeSessionsReview` (docs/contracts/bilan-sessions.md); this file only
 * reshapes it, nothing is recomputed:
 * - every game of the review gets a running number (oldest first) and a name « S3·G2 » (3rd session of the list, its
 *   game 2), so the sheet's lists (deaths, fights, setups, crossmap) can mix sessions;
 * - the team figures become a `SessionCollective` (the shape `CollectiveStatsBlock` reads), the per-game rows rebuilt
 *   from the review's events;
 * - a player becomes a `PlayerSessionStats` (the shape of the player sheet's blocks).
 * A figure without data stays null and reads « — », never 0.
 */
import type { Conversion, DeathBreakdown, GameCollective, SessionCollective, Setup } from './teamCollectiveStatsCore'
import type { PlayerGameStats, PlayerSessionStats } from './playerSessionStatsCore'
import type { CrossmapExample } from './objectiveRuleFigures'
import type { Coverage, ReviewPlayer, SessionsReview } from './sessionsReviewCore'
import { sortByRole } from './roleOrder'

// ── Numbering ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface ReviewNumbering {
  /** Running number of a game (1 = oldest), from its session and its number in the session. */
  num: (sessionId: string, gameIndex: number) => number
  /** « S3·G2 » from the running number. */
  label: (n: number) => string
  /** « S3·G2 » from a game id; null when unknown. */
  labelOfId: (gameId: string | null | undefined) => string | null
  /** The session's number in the list (1 = oldest). */
  sessionNo: (sessionId: string) => number | null
}

export function numberReview(review: Pick<SessionsReview, 'sessions' | 'games'>): ReviewNumbering {
  const sessionNo = new Map(review.sessions.map((s, i) => [s.id, i + 1]))
  const byKey = new Map<string, number>()
  const names = new Map<number, string>()
  const byId = new Map<string, string>()
  review.games.forEach((g, i) => {
    const n = i + 1
    byKey.set(`${g.sessionId}#${g.gameIndex}`, n)
    const name = `S${sessionNo.get(g.sessionId) ?? '?'}·G${g.gameIndex}`
    names.set(n, name)
    byId.set(g.gameId, name)
  })
  return {
    num: (sessionId, gameIndex) => byKey.get(`${sessionId}#${gameIndex}`) ?? 0,
    label: (n) => names.get(n) ?? `G${n}`,
    labelOfId: (id) => (id ? byId.get(id) ?? null : null),
    sessionNo: (id) => sessionNo.get(id) ?? null,
  }
}

// ── Team: the shape of the session sheet's collective block ─────────────────────────────────────────────────────

const zero = () => ({ ours: 0, theirs: 0 })
/** Per-game objectives are not read by the block on a whole-session scope: an empty record keeps the type honest. */
const NO_OBJECTIVES: GameCollective['objectives'] = {
  source: 'match', dragons: zero(), dragonsByType: null, elder: null, grubs: zero(), herald: zero(), baron: zero(), towers: zero(),
  firsts: { blood: null, tower: null, dragon: null, herald: null },
}
const EMPTY_TYPES = { fire: zero(), water: zero(), earth: zero(), air: zero(), hextech: zero(), chemtech: zero(), other: zero() } as SessionCollective['objectives']['dragonsByType']
const emptyPhase = () => ({ isolated: 0, grouped: 0, unknown: 0, fight: 0 })

/** The review's team as the sheet's `SessionCollective`; null without a team (no usable game). */
export function reviewCollective(review: SessionsReview, nb: ReviewNumbering): SessionCollective | null {
  const team = review.team
  if (!team) return null
  const f = team.figures
  const key = (r: { sessionId: string; gameIndex: number }) => nb.num(r.sessionId, r.gameIndex)
  const fights = group(team.events.fights, key)
  const setups = group(team.events.setups, key)
  const deaths = group(team.events.deaths, key)
  const lost = group(team.events.lostFights ?? [], key)
  const games: GameCollective[] = review.games.map((g) => {
    const n = key(g)
    const f1 = fights.get(n) ?? []
    const s1 = setups.get(n) ?? []
    const d1 = deaths.get(n) ?? []
    const { conversion: hasConv, setup: hasSetup, deaths: hasDeaths } = g.blocks
    const items = f1.map(({ atSec, kills, deaths: dd, objective, delaySec, objectives, enemyCampsTaken, platesTaken, converted }) => ({ atSec, kills, deaths: dd, objective, delaySec, objectives, enemyCampsTaken, platesTaken, converted }))
    const sumOf = (pick: (i: (typeof items)[number]) => number | null) => (items.length && items.every((i) => pick(i) != null) ? items.reduce((n, i) => n + (pick(i) ?? 0), 0) : null)
    const fightConversion: Conversion | null = hasConv ? { fightsWon: f1.length, converted: f1.filter((i) => i.converted).length, byObjective: f1.filter((i) => i.objective).length, enemyCampsTaken: sumOf((i) => i.enemyCampsTaken), platesTaken: sumOf((i) => i.platesTaken), items } : null
    const known = s1.some((i) => i.wardsKnown)
    const setup: Setup | null = hasSetup ? { items: s1.map(({ kind, atSec, wardsPlaced, wardsCleared, wardsKnown, outcome, prio, context }) => ({ kind, atSec, wardsPlaced, wardsCleared, wardsKnown, outcome, prio, context })), wardsKnown: known, vision: null } : null
    let dg: DeathBreakdown | null = null
    if (hasDeaths) {
      dg = { early: emptyPhase(), mid: emptyPhase(), late: emptyPhase(), total: d1.length, events: [] }
      for (const e of d1) dg[e.phase][e.zone]++
    }
    return {
      gameId: g.gameId, gameIndex: n, win: g.win, remake: g.remake, durationSec: g.durationSec, side: g.side, timeline: g.timeline,
      objectives: NO_OBJECTIVES, goldLead: g.goldLead, fightConversion, setup, deaths: dg, rules: null, kp: [],
      lostFights: g.blocks.lostFights ? (lost.get(n) ?? []).map(({ sessionId: _s, gameId: _g, gameIndex: _i, playedAt: _p, ...i }) => i) : null,
    }
  })
  const deathsAll: DeathBreakdown | null = f.deaths
    ? { ...f.deaths, events: team.events.deaths.map((e) => ({ gameIndex: key(e), tSec: e.tSec, player: e.player, champion: e.champion, phase: e.phase, zone: e.zone, gameId: e.gameId, matchId: e.matchId, tMs: e.tMs, pid: e.pid, reason: e.reason })) }
    : null
  return {
    ...f,
    games,
    objectives: { ...f.objectives, dragonsByType: f.objectives.dragonsByType ?? EMPTY_TYPES, elder: f.objectives.elder ?? zero() },
    deaths: deathsAll,
  }
}

/** The team crossmap examples of every game, in the sheet's shape (each knows its game id: the list names it). */
export function reviewCrossmapExamples(review: SessionsReview): CrossmapExample[] {
  return (review.team?.events.crossmap ?? []).map(({ gameId, atSec, kind, verdict, reason, value, objectiveValue }) => ({ gameId, atSec, kind, verdict, reason, value, objectiveValue }))
}

function group<T>(items: readonly T[], key: (x: T) => number): Map<number, T[]> {
  const out = new Map<number, T[]>()
  for (const x of items) { const k = key(x); out.set(k, [...(out.get(k) ?? []), x]) }
  return out
}

// ── Player: the shape of the player sheet's blocks ──────────────────────────────────────────────────────────────

/**
 * One player of the review as the sheet's `PlayerSessionStats` (whole-session scope). The blocks read `total`,
 * `radar`, `highlights`, the event lists, and from the games only their timeline state (« sans timeline : … ») and
 * their objective events: the games are the player's games of the review, numbered like the rest of the page.
 */
export function reviewIndiv(p: ReviewPlayer, nb: ReviewNumbering): PlayerSessionStats {
  const ev = p.events
  const deathEvents = p.n.timeline.games > 0 ? ev.deaths.map((e) => ({ ...e, gameIndex: nb.num(e.sessionId, e.gameIndex) })) : null
  const killEvents = p.n.timeline.games > 0 ? ev.kills.map((e) => ({ ...e, gameIndex: nb.num(e.sessionId, e.gameIndex) })) : null
  const objByGame = group(ev.objectives, (e) => nb.num(e.sessionId, e.gameIndex))
  const games = p.games.map((g) => {
    const n = nb.num(g.sessionId, g.gameIndex)
    const list = objByGame.get(n) ?? []
    return {
      gameId: g.gameId, gameIndex: n, timelineStatus: g.timeline,
      objectives: { byKind: [], events: list.map(({ sessionId: _s, gameIndex: _g, gameId: _i, playedAt: _p, ...e }) => e) },
    } as unknown as PlayerGameStats
  })
  return {
    source: 'team', memberId: p.memberId, displayName: p.displayName, role: p.role, gamesCounted: p.n.counted.games,
    games, total: p.total, radar: p.radar, highlights: p.highlights,
    deathEvents: deathEvents as PlayerSessionStats['deathEvents'], killEvents: killEvents as PlayerSessionStats['killEvents'],
    avg30d: null, unavailableGames: [],
  }
}

// ── Lists, filters, coverage ────────────────────────────────────────────────────────────────────────────────────

/** Members first (by lane), then guests and trials (by lane); only players with at least `minGames` counted games. */
export function reviewPlayers(players: readonly ReviewPlayer[], minGames: number): ReviewPlayer[] {
  const kept = players.filter((p) => p.n.counted.games >= minGames).sort((a, b) => a.displayName.localeCompare(b.displayName))
  return sortByRole(kept, { isGuest: (p) => p.guestId != null })
}

/** A total per game of a section; null without a game in it (never 0 made up). */
export const perGameOf = (total: number | null | undefined, cov: Coverage): number | null => (total == null || cov.games === 0 ? null : total / cov.games)

/** The sessions of the review, newest first, each with its number and its games' names. */
export function sessionsNewestFirst(review: SessionsReview, nb: ReviewNumbering) {
  return review.sessions
    .map((s) => ({ ...s, no: nb.sessionNo(s.id) ?? 0, results: review.games.filter((g) => g.sessionId === s.id) }))
    .sort((a, b) => b.no - a.no)
}
