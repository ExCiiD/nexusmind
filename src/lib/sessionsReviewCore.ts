/**
 * « Bilan des sessions » (02/12, Chief → Back): the average of EVERY team session sheet of a group, collective and per
 * player, over a period and a source. docs/contracts/bilan-sessions.md.
 *
 * Pure, shared by the desktop and the web. It runs the sheets' own builders (teamCollectiveStatsCore.buildSessionCollective,
 * playerSessionStatsCore.buildPlayerSessionStats) once over all the games kept, so every figure is computed exactly as on
 * a sheet, then:
 *  - every event behind a count (deaths, fights, setups, crossmap examples, player deaths / kills / objectives, bad wards)
 *    is tagged with its session, its game number IN that session and its date;
 *  - every section carries its coverage: how many sessions and games it is computed on (a game without the block does not
 *    count; a section with no game is null, never 0).
 * No Riot call: the stored match and timeline summary only.
 */
import { buildSessionCollective, type SessionCollective, type DeathEvent, type FightItem, type LostFightItem, type SetupItem, type GameCollective, type GoldLead } from './teamCollectiveStatsCore'
import {
  buildPlayerSessionStats,
  type ObjectiveEvent, type PlayerEvent, type PlayerGameStats, type PlayerSessionTotals, type RadarAxis, type Highlights,
} from './playerSessionStatsCore'
import type { CrossmapExample } from './objectiveRuleFigures'
import type { RiotIdMember } from './teamSessionStatsCore'
import type { DatedSessionGame, GameSource } from './collectiveStatsCore'
import { splitStartMs } from './collectiveStatsCore'
import { guestIdOfKey } from './sessionRosterCore'

export type ReviewSource = 'all' | GameSource
export type ReviewPeriod = 'all' | '30d' | 'split'
export interface SessionsReviewOptions {
  source: ReviewSource; period: ReviewPeriod; refresh?: boolean
  /**
   * v2 Stats collectives (10/12): the page's shared filters, keyed by the review's player id (user id or guest:<id>):
   * « compter les sessions d'équipe non planifiées » (default true), « min du roster » over the players still counted,
   * the role chosen per player, the players « Joueurs » unchecked.
   */
  unplanned?: boolean
  minTogether?: number
  roles?: Record<string, string>
  excluded?: string[]
}

/** A team session of the group (team_sessions), as the review lists it. */
export interface ReviewSessionMeta {
  id: string
  title: string | null
  /** The calendar event's kind (scrim, tournament, training…), null when unknown. */
  eventKind: string | null
  /** The event's start, else the session's start, else its creation (ms). */
  startsAt: number | null
  /** 10/12: an unplanned team session (team_sessions.unplanned; false when the column is not there yet). */
  unplanned?: boolean
}

/** How many sessions and games a figure is computed on. */
export interface Coverage { sessions: number; games: number }

/** Where an event happened: the session, the game's number in it (G1, G2…), its id and date. */
export interface GameRef { sessionId: string; gameIndex: number; gameId: string; playedAt: number | null }

export type ReviewDeathEvent = Omit<DeathEvent, 'gameIndex'> & GameRef
export type ReviewFight = FightItem & GameRef
/** 05/12: a lost teamfight or skirmish of a counted game (« À revoir »). */
export type ReviewLostFight = LostFightItem & GameRef
export type ReviewSetup = SetupItem & GameRef
export type ReviewCrossmapExample = Omit<CrossmapExample, 'gameId'> & GameRef
export type ReviewPlayerEvent = Omit<PlayerEvent, 'gameIndex' | 'gameId'> & GameRef
export type ReviewObjectiveEvent = ObjectiveEvent & GameRef
export interface ReviewBadWard extends GameRef { tSec: number; play: 'objective' | 'tower' | 'fight'; playAtSec: number }

export interface ReviewSession extends ReviewSessionMeta {
  /** Games of this session in the review (remakes included, flagged in `games`). */
  games: number
  sources: GameSource[]
}

export interface ReviewGame extends GameRef {
  source: GameSource
  win: boolean
  remake: boolean
  durationSec: number
  side: 'blue' | 'red'
  timeline: GameCollective['timeline']
  /** The game's gold lead at 10 / 15 / 20 min (the sheet's per-game row); null without a timeline. */
  goldLead: GoldLead | null
  /** The game's stored summary has the block (a block with zero items is still « present »). */
  blocks: { conversion: boolean; setup: boolean; deaths: boolean; lostFights?: boolean }
}

/** The team sheet summed over the period: SessionCollective without its per-game list (`games` below). */
export type ReviewTeamFigures = Omit<SessionCollective, 'games' | 'objectives'> & {
  objectives: Omit<SessionCollective['objectives'], 'dragonsByType' | 'elder'> & {
    /** Null when no game has a timeline (the types and the elder come from the events only). */
    dragonsByType: SessionCollective['objectives']['dragonsByType'] | null
    elder: SessionCollective['objectives']['elder'] | null
  }
}

export interface ReviewTeam {
  figures: ReviewTeamFigures
  /** Coverage of each section (remakes are out of all of them). */
  n: {
    counted: Coverage
    objectives: Coverage
    /** Dragon types and elder: games with a timeline. */
    objectivesTimeline: Coverage
    goldLead: Coverage
    conversion: Coverage
    /** 05/12: games whose summary carries the fight block (lost fights known). */
    lostFights: Coverage
    setup: Coverage
    deaths: Coverage
    rules: Coverage
    kp: Coverage
  }
  events: {
    deaths: ReviewDeathEvent[]
    fights: ReviewFight[]
    /** 05/12: lost teamfights and skirmishes; games whose summary has no fight block give none (see n.lostFights). */
    lostFights: ReviewLostFight[]
    setups: ReviewSetup[]
    /** Crossmap examples of every game (the engine keeps up to 2 per verdict and per game). */
    crossmap: ReviewCrossmapExample[]
  }
}

export interface ReviewPlayer {
  /** The sheets' key: the member's user id, or `guest:<id>` (guests and trials). */
  memberId: string
  guestId: string | null
  displayName: string
  role: string
  /** The player sheet summed over the period (same aggregation as a session sheet's total). */
  total: PlayerSessionTotals
  radar: RadarAxis[]
  highlights: Highlights
  /** The games this player played, in the review's order, with the timeline state of each (« sans timeline : … »). */
  games: Array<GameRef & { timeline: PlayerGameStats['timelineStatus'] }>
  n: {
    counted: Coverage
    timeline: Coverage
    vsOpponent: Coverage
    lane: Coverage
    objectives: Coverage
    rules: Coverage
    wards: Coverage
  }
  events: {
    deaths: ReviewPlayerEvent[]
    kills: ReviewPlayerEvent[]
    objectives: ReviewObjectiveEvent[]
    crossmap: ReviewCrossmapExample[]
    badWards: ReviewBadWard[]
  }
}

export interface SessionsReview {
  source: ReviewSource
  period: ReviewPeriod
  /** ms, end excluded; `from` null for « all ». */
  window: { from: number | null; to: number }
  fetchedAt: string
  /** The sessions counted (at least one game in the period and source), oldest first. */
  sessions: ReviewSession[]
  games: ReviewGame[]
  /** Null when no game is usable. */
  team: ReviewTeam | null
  players: ReviewPlayer[]
}

const DAY = 86_400_000

export function reviewWindow(period: ReviewPeriod, now: number): { from: number | null; to: number } {
  const to = now + 1
  if (period === 'all') return { from: null, to }
  if (period === 'split') return { from: splitStartMs(now), to }
  return { from: to - 30 * DAY, to }
}

/** The games kept: in the window (a game without date only for « all »), of the source. */
export function filterReviewGames(games: readonly DatedSessionGame[], opts: { source: ReviewSource; period: ReviewPeriod }, now: number): DatedSessionGame[] {
  const w = reviewWindow(opts.period, now)
  return games.filter((g) => (opts.source === 'all' || g.source === opts.source)
    && (w.from == null || (g.playedAt != null && g.playedAt >= w.from && g.playedAt < w.to)))
}

function coverage(refs: Array<GameRef | undefined>): Coverage {
  const ok = refs.filter((r): r is GameRef => !!r)
  return { sessions: new Set(ok.map((r) => r.sessionId)).size, games: ok.length }
}

export function buildSessionsReview(
  all: readonly DatedSessionGame[], members: readonly RiotIdMember[], meta: readonly ReviewSessionMeta[],
  opts: { source: ReviewSource; period: ReviewPeriod; now: number },
): SessionsReview {
  const kept = filterReviewGames(all, opts, opts.now)
  const metaById = new Map(meta.map((m) => [m.id, m]))
  const startOf = (g: DatedSessionGame) => g.playedAt ?? metaById.get(g.sessionId)?.startsAt ?? 0
  // Sessions in date order, games in order inside each: the global order the builders number (1..n).
  const bySession = new Map<string, DatedSessionGame[]>()
  for (const g of [...kept].sort((a, b) => startOf(a) - startOf(b))) bySession.set(g.sessionId, [...(bySession.get(g.sessionId) ?? []), g])
  const sessionOrder = [...bySession.keys()].sort((a, b) => startOf(bySession.get(a)![0]) - startOf(bySession.get(b)![0]))
  const ordered: DatedSessionGame[] = []
  const refByIndex = new Map<number, GameRef>()
  const refById = new Map<string, GameRef>()
  for (const sid of sessionOrder) {
    bySession.get(sid)!.forEach((g, i) => {
      ordered.push(g)
      const ref: GameRef = { sessionId: sid, gameIndex: i + 1, gameId: g.input.id, playedAt: g.playedAt }
      refByIndex.set(ordered.length, ref)
      refById.set(g.input.id, ref)
    })
  }
  const window = reviewWindow(opts.period, opts.now)
  const base = { source: opts.source, period: opts.period, window, fetchedAt: new Date(opts.now).toISOString() }
  if (ordered.length === 0) return { ...base, sessions: [], games: [], team: null, players: [] }

  const inputs = ordered.map((g) => g.input)
  const collective = buildSessionCollective(inputs, [...members])
  const sourceOf = new Map(ordered.map((g) => [g.input.id, g.source]))

  const games: ReviewGame[] = (collective?.games ?? []).map((g) => ({
    ...refByIndex.get(g.gameIndex)!, source: sourceOf.get(g.gameId) ?? 'scrim',
    win: g.win, remake: g.remake, durationSec: g.durationSec, side: g.side, timeline: g.timeline,
    goldLead: g.goldLead, blocks: { conversion: g.fightConversion != null, setup: g.setup != null, deaths: g.deaths != null, lostFights: g.lostFights != null },
  }))
  const sessions: ReviewSession[] = sessionOrder.map((id) => {
    const list = bySession.get(id)!
    const m = metaById.get(id)
    return {
      id, title: m?.title ?? null, eventKind: m?.eventKind ?? null, startsAt: m?.startsAt ?? startOf(list[0]) ?? null,
      games: list.length, sources: [...new Set(list.map((g) => g.source))],
    }
  })

  return { ...base, sessions, games, team: collective ? reviewTeam(collective, refByIndex) : null, players: reviewPlayers(inputs, members, refByIndex, refById) }
}

function reviewTeam(c: SessionCollective, refOf: Map<number, GameRef>): ReviewTeam {
  const counted = c.games.filter((g) => !g.remake)
  const cov = (pick: (g: GameCollective) => unknown) => coverage(counted.filter((g) => pick(g) != null && pick(g) !== false).map((g) => refOf.get(g.gameIndex)))
  const withTimeline = cov((g) => g.objectives.source === 'timeline' || null)
  const { games: _games, objectives, ...rest } = c
  const tag = <T extends object>(gameIndex: number, item: T) => ({ ...item, ...refOf.get(gameIndex)! })
  return {
    figures: {
      ...rest,
      objectives: {
        ...objectives,
        dragonsByType: withTimeline.games > 0 ? objectives.dragonsByType : null,
        elder: withTimeline.games > 0 ? objectives.elder : null,
      },
    },
    n: {
      counted: cov(() => true), objectives: cov(() => true), objectivesTimeline: withTimeline,
      goldLead: cov((g) => g.goldLead), conversion: cov((g) => g.fightConversion), lostFights: cov((g) => g.lostFights), setup: cov((g) => g.setup),
      deaths: cov((g) => g.deaths), rules: cov((g) => g.rules), kp: cov((g) => (g.kp.length ? true : null)),
    },
    events: {
      deaths: (c.deaths?.events ?? []).map(({ gameIndex, ...e }) => ({ ...e, ...refOf.get(gameIndex)! })),
      fights: counted.flatMap((g) => (g.fightConversion?.items ?? []).map((i) => tag(g.gameIndex, i))),
      lostFights: counted.flatMap((g) => (g.lostFights ?? []).map((i) => tag(g.gameIndex, i))),
      setups: counted.flatMap((g) => (g.setup?.items ?? []).map((i) => tag(g.gameIndex, i))),
      crossmap: counted.flatMap((g) => (g.rules?.crossmap.examples ?? []).map(({ gameId: _id, ...e }) => tag(g.gameIndex, e))),
    },
  }
}

function reviewPlayers(inputs: PlayerGameInputList, members: readonly RiotIdMember[], refOf: Map<number, GameRef>, refById: Map<string, GameRef>): ReviewPlayer[] {
  const out: ReviewPlayer[] = []
  for (const p of buildPlayerSessionStats(inputs, [...members])) {
    if (p.source !== 'team' || p.gamesCounted === 0 || !members.some((m) => m.userId === p.memberId)) continue
    const ref = (g: PlayerGameStats) => refOf.get(g.gameIndex)
    const cov = (pick: (g: PlayerGameStats) => unknown) => coverage(p.games.filter((g) => pick(g) != null).map(ref))
    const ev = (list: PlayerEvent[] | null) => (list ?? []).map(({ gameIndex, gameId, ...e }) => ({ ...e, ...(refOf.get(gameIndex) ?? refById.get(gameId))! }))
    out.push({
      memberId: p.memberId, guestId: guestIdOfKey(p.memberId), displayName: p.displayName, role: p.role,
      total: p.total, radar: p.radar, highlights: p.highlights,
      games: p.games.filter((g) => ref(g)).map((g) => ({ ...ref(g)!, timeline: g.timelineStatus })),
      n: {
        counted: cov(() => true), timeline: cov((g) => (g.timelineStatus === 'ready' ? true : null)), vsOpponent: cov((g) => g.vsOpponent),
        lane: cov((g) => g.laneSummary), objectives: cov((g) => g.objectives), rules: cov((g) => g.objectiveRules), wards: cov((g) => g.wards),
      },
      events: {
        deaths: ev(p.deathEvents),
        kills: ev(p.killEvents),
        objectives: p.games.flatMap((g) => (g.objectives?.events ?? []).map((e) => ({ ...e, ...ref(g)! }))),
        crossmap: p.games.flatMap((g) => (g.objectiveRules?.crossmap.examples ?? []).map(({ gameId: _id, ...e }) => ({ ...e, ...ref(g)! }))),
        badWards: p.games.flatMap((g) => (g.wards?.badExamples ?? []).map((b) => ({ ...b, ...ref(g)! }))),
      },
    })
  }
  return out
}

type PlayerGameInputList = DatedSessionGame['input'][]
