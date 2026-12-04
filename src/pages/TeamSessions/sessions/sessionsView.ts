/**
 * Lot 20 (03/12) « Sessions d'équipe » : ce qui s'est passé, session par session. Pure helpers of the page:
 * - the period list shared with Stats collectives (7 j, 30 j, Split, Saison) mapped onto the APIs' own periods;
 * - the top band (sessions, V–D record WITHOUT percentage, session objectives held, reviews) from the rows;
 * - the moments to rewatch, read from Engine's figures as they are (no second computation): our deaths (player
 *   events: early / isolated as the player sheet groups them), fights won without conversion (fightConversion items),
 *   objectives lost (setup items, with the crossmap verdict when Engine gave one for that objective);
 * - 05/12: the teamfights and skirmishes lost (review.team.events.lostFights, Engine's grouping of 15 s / 3 000 u).
 */
import type { HistoryPeriod, SessionKind, TeamSessionHistoryRow } from '@/lib/teamSessionHistory'
import type { ReviewPeriod, ReviewPlayerEvent, SessionsReview } from '@/lib/sessionsReviewCore'
import type { LostFightItem, SetupKind, SetupPrio } from '@/lib/teamCollectiveStatsCore'
import type { DeathReason, MapZone } from '@/lib/playerSessionStatsCore'
import type { CrossVerdict } from '@/lib/microReview/objectiveRules'

export const SESSIONS_PERIODS = ['7d', '30d', 'split', 'season'] as const
export type SessionsPeriod = (typeof SESSIONS_PERIODS)[number]

const DAY = 86_400_000
/** Same as the review (Jan 1st UTC): the split and the season start together until Riot splits the year again. */
const yearStart = (now: number) => Date.UTC(new Date(now).getUTCFullYear(), 0, 1)

/** The history list knows 30 days and the season: 7 days reads 30 days and keeps the last week. */
export const listPeriodOf = (p: SessionsPeriod): HistoryPeriod => (p === '7d' || p === '30d' ? '30d' : 'season')
export const reviewPeriodOf = (p: SessionsPeriod): ReviewPeriod => (p === '7d' || p === '30d' ? '30d' : 'split')
export function periodStartMs(p: SessionsPeriod, now: number): number {
  if (p === '7d') return now - 7 * DAY
  if (p === '30d') return now - 30 * DAY
  return yearStart(now)
}
/** Narrower than what the API returned (7 days only today): the rows and the moments are cut here. */
export const cutsClientSide = (p: SessionsPeriod) => p === '7d'

export const inPeriod = (iso: string | number | null, p: SessionsPeriod, now: number) => {
  if (!cutsClientSide(p)) return true
  if (iso == null) return false
  const ms = typeof iso === 'number' ? iso : Date.parse(iso)
  return ms >= periodStartMs(p, now)
}

export interface SessionsBand {
  sessions: number
  byKind: Record<SessionKind, number>
  wins: number
  losses: number
  objectivesHeld: number
  objectivesTotal: number
  /** Sessions with games (a meeting has no review to do). */
  reviewable: number
  reviewed: number
}

/** The band over the rows given (the page passes the server's summary when it covers the whole period). */
export function bandOf(rows: readonly TeamSessionHistoryRow[]): SessionsBand {
  const byKind: Record<SessionKind, number> = { flex: 0, scrim: 0, tournament: 0, meeting: 0, other: 0 }
  const band: SessionsBand = { sessions: rows.length, byKind, wins: 0, losses: 0, objectivesHeld: 0, objectivesTotal: 0, reviewable: 0, reviewed: 0 }
  for (const r of rows) {
    byKind[r.kind] = (byKind[r.kind] ?? 0) + 1
    band.wins += r.wins
    band.losses += r.losses
    band.objectivesHeld += r.objectives.held
    band.objectivesTotal += r.objectives.total
    if (r.kind !== 'meeting') {
      band.reviewable++
      if (r.review === 'done') band.reviewed++
    }
  }
  return band
}

// ── Moments ─────────────────────────────────────────────────────────────────────────────────────────────────

export const MOMENT_KINDS = ['isolated', 'early', 'teamfight', 'skirmish', 'fight', 'objective'] as const
export type MomentKind = (typeof MOMENT_KINDS)[number]

export interface Moment {
  id: string
  kind: MomentKind
  sessionId: string
  gameId: string
  /** G1, G2… in its session. */
  gameIndex: number
  playedAt: number | null
  atSec: number
  /** Where « Revoir » starts: Engine's vodSeekSec for a death, 10 s before otherwise. */
  seekSec: number
  /** The player's memberId for a death; null: the team. */
  memberId: string | null
  playerName: string | null
  side: 'blue' | 'red' | null
  death?: { champion: string | null; killer: string | null; assisters: number; zone: MapZone | null; reason: DeathReason | null; early: boolean; x: number | null; y: number | null }
  fight?: { kills: number; deaths: number; enemyCampsTaken: number | null; platesTaken: number | null }
  objective?: { kind: SetupKind; verdict: CrossVerdict | null; wardsPlaced: number; wardsCleared: number; wardsKnown: boolean; prio: SetupPrio | null }
  /** 05/12: a teamfight or a skirmish we lost (its time is its first kill). */
  lost?: Pick<LostFightItem, 'type' | 'kills' | 'deaths' | 'lanes' | 'involvedOurs' | 'involvedTheirs' | 'lostBy' | 'enemyPlates' | 'enemyObjective' | 'x' | 'y'>
}

/** Seconds of lead before a moment that has no Engine seek time (same as VOD_LEAD_SEC). */
const LEAD_SEC = 10
/** A crossmap verdict belongs to the lost objective of the same game and kind taken within this many seconds. */
const SAME_OBJECTIVE_SEC = 5

/** 05/12: the games of the review (in a session, or all) whose stored summary has no lost-fights block yet: « à ré-extraire ». */
export function lostFightsMissing(review: SessionsReview | null, sessionId: string | null = null): number {
  if (!review) return 0
  return review.games.filter((g) => (!sessionId || g.sessionId === sessionId) && !g.remake && g.blocks.lostFights !== true).length
}

export function momentsOf(review: SessionsReview | null): Moment[] {
  if (!review) return []
  const sideOf = new Map(review.games.map((g) => [g.gameId, g.side] as const))
  const out: Moment[] = []
  for (const p of review.players) {
    for (const e of p.events.deaths as ReviewPlayerEvent[]) {
      const kind: MomentKind | null = e.early ? 'early' : e.isolated === true ? 'isolated' : null
      if (!kind) continue
      out.push({
        id: `d:${p.memberId}:${e.gameId}:${e.atSec}`, kind, sessionId: e.sessionId, gameId: e.gameId, gameIndex: e.gameIndex, playedAt: e.playedAt,
        atSec: e.atSec, seekSec: e.vodSeekSec, memberId: p.memberId, playerName: p.displayName, side: sideOf.get(e.gameId) ?? null,
        death: { champion: null, killer: e.otherChampion, assisters: e.assisters, zone: e.zone, reason: e.reason, early: e.early, x: e.x, y: e.y },
      })
    }
  }
  const team = review.team
  if (team) {
    for (const f of team.events.fights) {
      if (f.converted) continue
      out.push({
        id: `f:${f.gameId}:${f.atSec}`, kind: 'fight', sessionId: f.sessionId, gameId: f.gameId, gameIndex: f.gameIndex, playedAt: f.playedAt,
        atSec: f.atSec, seekSec: Math.max(0, f.atSec - LEAD_SEC), memberId: null, playerName: null, side: sideOf.get(f.gameId) ?? null,
        fight: { kills: f.kills, deaths: f.deaths, enemyCampsTaken: f.enemyCampsTaken, platesTaken: f.platesTaken },
      })
    }
    // A game whose summary has no fight block gives no lost fight here: « unknown », said apart (lostFightsMissing).
    for (const f of team.events.lostFights ?? []) {
      out.push({
        id: `l:${f.gameId}:${f.startSec}`, kind: f.type === 'teamfight' ? 'teamfight' : 'skirmish', sessionId: f.sessionId, gameId: f.gameId, gameIndex: f.gameIndex, playedAt: f.playedAt,
        atSec: f.startSec, seekSec: Math.max(0, f.startSec - LEAD_SEC), memberId: null, playerName: null, side: sideOf.get(f.gameId) ?? null,
        lost: {
          type: f.type, kills: f.kills, deaths: f.deaths, lanes: f.lanes ?? [], involvedOurs: f.involvedOurs, involvedTheirs: f.involvedTheirs,
          lostBy: f.lostBy, enemyPlates: f.enemyPlates ?? 0, enemyObjective: !!f.enemyObjective, x: f.x ?? null, y: f.y ?? null,
        },
      })
    }
    for (const s of team.events.setups) {
      if (s.outcome !== 'lost') continue
      const cross = team.events.crossmap.find((c) => c.gameId === s.gameId && (c.kind === s.kind || (c.kind === 'dragon' && s.kind === 'elder')) && Math.abs(c.atSec - s.atSec) <= SAME_OBJECTIVE_SEC)
      out.push({
        id: `o:${s.gameId}:${s.kind}:${s.atSec}`, kind: 'objective', sessionId: s.sessionId, gameId: s.gameId, gameIndex: s.gameIndex, playedAt: s.playedAt,
        atSec: s.atSec, seekSec: Math.max(0, s.atSec - LEAD_SEC), memberId: null, playerName: null, side: sideOf.get(s.gameId) ?? null,
        objective: { kind: s.kind, verdict: cross?.verdict ?? null, wardsPlaced: s.wardsPlaced, wardsCleared: s.wardsCleared, wardsKnown: s.wardsKnown, prio: s.prio },
      })
    }
  }
  // The latest session first; inside it, game by game and in game time.
  const start = new Map(review.sessions.map((s) => [s.id, s.startsAt ?? 0]))
  return out.sort((a, b) => (start.get(b.sessionId) ?? b.playedAt ?? 0) - (start.get(a.sessionId) ?? a.playedAt ?? 0)
    || a.gameIndex - b.gameIndex || a.atSec - b.atSec)
}

/** The Riot match id of each game (the recordings' key), from the deaths that carry it. */
export function matchIdsOf(review: SessionsReview | null): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of review?.players ?? []) for (const e of p.events.deaths) if (e.matchId) out[e.gameId] = e.matchId
  return out
}

export interface MomentFilters {
  sessionId: string | null
  gameIndex: number | null
  /** A memberId, 'team' (the team's moments), or null for everyone. */
  player: string | null
  kinds: ReadonlySet<MomentKind>
}

export function filterMoments(list: readonly Moment[], f: MomentFilters): Moment[] {
  return list.filter((m) => (!f.sessionId || m.sessionId === f.sessionId)
    && (f.gameIndex == null || m.gameIndex === f.gameIndex)
    && (f.player == null || (f.player === 'team' ? m.memberId == null : m.memberId === f.player))
    && f.kinds.has(m.kind))
}

/** « Tes moments, puis ceux de l'équipe » (a player's preview): mine first, the order kept inside each part. */
export function mineFirst(list: readonly Moment[], me: string | null): Moment[] {
  if (!me) return [...list]
  return [...list.filter((m) => m.memberId === me), ...list.filter((m) => m.memberId !== me)]
}

export const clockOf = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
