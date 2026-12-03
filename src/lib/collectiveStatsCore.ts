/**
 * Lot 13 · Stats collectives (01/12, docs/contracts/lot13-stats-collectives.md, maquette v2/38). Pure, shared by the
 * desktop and the web: the SAME aggregator as today (scoutingCore.aggregateMatchLike) on the games of a period and a
 * source, plus what the redesign reads around it:
 *  - the previous window of the same length (7 d → the 7 d before, 30 d → the 30 d before, Split → none);
 *  - the team KPIs (WR, games per source, KDA, gold/min, vision per game), for both windows;
 *  - 8 rolling weeks, for the team and each player (WR, KDA; gold/min and vision for the team);
 *  - per role, the reference medians of the 6 tinted columns, from the engine's frozen rank reference (current season
 *    only, never an invented number);
 *  - 02/12 (decision): the team session sheets' figures the page does not show yet, over every session game of the
 *    period and source (the same builders as the sheets: teamCollectiveStatsCore, playerSessionStatsCore);
 *  - 02/12 (decision): « Exclure les flex », the same shape without the flex games, from the games already loaded.
 */
import { memberMatcher, type MemberAccount } from './memberMatch'
import { aggregateMatchLike, type MatchLike } from './scoutingCore'
import { normalizeRole } from './teamIdentity'
import { referenceMedian, type RankReferenceTable } from './rankReferenceCore'
import type { SynergyPlayerStats } from './synergyStats'
import { buildSessionCollective, type SessionCollective } from './teamCollectiveStatsCore'
import { RADAR_AXES, buildPlayerSessionStats, type PlayerGameInput, type PlayerSessionTotals, type RadarAxisKey } from './playerSessionStatsCore'
import type { RiotIdMember } from './teamSessionStatsCore'

export type CollectiveSource = 'all' | 'flex' | 'scrim' | 'tournament'
/** Lot 20 (03/12): « Saison » joins the list (the same periods as Sessions d'équipe). */
export type CollectivePeriod = '7d' | '30d' | 'split' | 'season'
export type GameSource = 'flex' | 'scrim' | 'tournament'

export interface CollectiveStatsOptions {
  source: CollectiveSource
  period: CollectivePeriod
  minTogether?: number
  refresh?: boolean
}

/** A team game with its date and source. `playedAt` ms, null for an imported game without date. */
export interface DatedMatch extends MatchLike {
  /** The Riot match id when known (flex): a game listed twice counts once. */
  matchId?: string
  playedAt: number | null
  source: GameSource
}

export interface Window { from: number; to: number }

export interface TeamKpis {
  games: number; wins: number; losses: number
  winRate: number | null
  kda: number | null
  perGame: { kills: number; deaths: number; assists: number; wardsPlaced: number; wardsKilled: number } | null
  goldPerMin: number | null
  damagePerMin: number | null
  visionPerGame: number | null
  sources: Record<GameSource, number>
}

export interface PlayerWeek { from: number; to: number; games: number; wins: number; winRate: number | null; kda: number | null }
export interface TeamWeek extends PlayerWeek { goldPerMin: number | null; visionPerGame: number | null }

export interface CollectivePlayer extends SynergyPlayerStats {
  visionPerMin: number | null
  avgDurationSec: number | null
  previous: SynergyPlayerStats | null
  weeks: PlayerWeek[]
  guestId: string | null
}

export type RefRole = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
export interface RoleReference {
  kda: number | null; csPerMin: number | null; goldPerMin: number | null
  damagePerMin: number | null; kp: number | null; visionPerMin: number | null
}
export interface TeamReference {
  source: string; labelKey: string; season: number; games: number
  roles: Record<RefRole, RoleReference | null>
}

/** A team session game (team_session_games) with its date and source, as the sheets read it. */
export interface DatedSessionGame { playedAt: number | null; source: GameSource; sessionId: string; input: PlayerGameInput }

/** The session sheets' team figures summed over the period (SessionCollective without its per-game list). */
export type SheetTeamFigures = Omit<SessionCollective, 'games' | 'kp'>
/** One player's session-sheet totals over the period, without what the table already shows (`base`). */
export interface SheetPlayerFigures {
  /** The sheets' key: the member's user id, or `guest:<id>`. */
  sheetMemberId: string
  /** The row of `players` it is (by verified puuid), null when the player is not in the table. */
  memberId: string | null
  displayName: string
  role: string
  gamesCounted: number
  total: Omit<PlayerSessionTotals, 'base' | 'diffSeries'>
  /**
   * Lot 20 (03/12): the player's Empreinte, raw values per axis (the mean of the games against a lane opponent, as the
   * sheet's radar reads them); an axis unknown in every game is null. Absent on a figure built before.
   */
  radarRaw?: Record<RadarAxisKey, number | null> | null
}
export interface SessionSheets {
  sessions: number
  games: number
  team: SheetTeamFigures | null
  players: SheetPlayerFigures[]
}

export interface CollectiveStats {
  matchCount: number
  candidateCount: number
  membersResolved: number
  membersWithGames: number
  fetchedAt: number
  source: CollectiveSource
  period: CollectivePeriod
  window: Window
  previousWindow: Window | null
  sources: Record<GameSource, number>
  team: TeamKpis
  previousTeam: TeamKpis | null
  weeks: TeamWeek[]
  players: CollectivePlayer[]
  reference: TeamReference | null
  /** 02/12: the session sheets' figures over the period and source; null when no session game is in it. */
  sessionSheets: SessionSheets | null
  /**
   * Lot 20 (03/12): the same figures over the PREVIOUS_SESSIONS team sessions just before the window (same source), for
   * « vs les 4 sessions d'avant »; null without an earlier session.
   */
  previousSessionSheets?: SessionSheets | null
  /** 02/12, source « all » only: the same shape without the flex games (« Exclure les flex »), no extra request. */
  withoutFlex: CollectiveStats | null
}

export interface CollectiveMember {
  id: string; displayName: string; ign: string | null; role: string; puuid: string | null; guestId?: string | null
  /** 02/12: the tag of the main Riot ID and the linked accounts known (memberMatch.ts). */
  tagLine?: string | null
  accounts?: readonly MemberAccount[] | null
}

const DAY = 86_400_000
export const WEEKS = 8
const PERIOD_DAYS: Record<Exclude<CollectivePeriod, 'split' | 'season'>, number> = { '7d': 7, '30d': 30 }

/** Current season start (1 January UTC): « Split » until the engine has split dates. */
/** Lot 20: the sessions « vs les 4 sessions d'avant » compares with. */
export const PREVIOUS_SESSIONS = 4

export function splitStartMs(now: number): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

export function periodWindows(period: CollectivePeriod, now: number): { window: Window; previous: Window | null } {
  const to = now + 1
  // « Saison » and « Split » start on the season start until the engine has split dates.
  if (period === 'split' || period === 'season') return { window: { from: splitStartMs(now), to }, previous: null }
  const len = PERIOD_DAYS[period] * DAY
  return { window: { from: to - len, to }, previous: { from: to - 2 * len, to: to - len } }
}

/** 8 rolling weeks, oldest first, the last one ending now. */
export function weekWindows(now: number): Window[] {
  const to = now + 1
  return Array.from({ length: WEEKS }, (_, i) => ({ from: to - (WEEKS - i) * 7 * DAY, to: to - (WEEKS - 1 - i) * 7 * DAY }))
}

/** The oldest date the games must reach: the previous window or the 8 weeks, whichever starts first (season floor). */
export function loadFrom(period: CollectivePeriod, now: number): number {
  const { window, previous } = periodWindows(period, now)
  return Math.max(splitStartMs(now), Math.min(previous?.from ?? window.from, window.from, weekWindows(now)[0].from))
}

export const inWindow = (m: DatedMatch, w: Window) => m.playedAt != null && m.playedAt >= w.from && m.playedAt < w.to
const ofSource = (m: DatedMatch, s: CollectiveSource) => s === 'all' || m.source === s

/** The member a participant is (the same rule as aggregateMatchLike: memberMatch.ts). */
function matcher(members: readonly CollectiveMember[]) {
  return memberMatcher(members)
}

/** Our side of a game: the side with at least `minTogether` roster players (aggregateMatchLike's rule), else null. */
function ourSide(m: MatchLike, match: ReturnType<typeof matcher>, minTogether: number): any[] | null {
  if (!m.participants?.length || m.durationSec <= 0) return null
  for (const tid of [100, 200]) {
    const side = m.participants.filter((p: any) => p.teamId === tid)
    if (side.filter((p) => match(p)).length >= minTogether) return side
  }
  return null
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : a > 0 ? a : null)

export function teamKpis(members: readonly CollectiveMember[], matches: readonly DatedMatch[], minTogether: number): TeamKpis {
  const match = matcher(members)
  const s = { games: 0, wins: 0, k: 0, d: 0, a: 0, gold: 0, dmg: 0, vision: 0, wp: 0, wk: 0, min: 0 }
  const sources: Record<GameSource, number> = { flex: 0, scrim: 0, tournament: 0 }
  for (const m of matches) {
    const side = ourSide(m, match, minTogether)
    if (!side) continue
    s.games++
    sources[m.source]++
    if (side.some((p) => p.win)) s.wins++
    s.min += m.durationSec / 60
    for (const p of side) {
      s.k += p.kills ?? 0; s.d += p.deaths ?? 0; s.a += p.assists ?? 0
      s.gold += p.goldEarned ?? 0; s.dmg += p.totalDamageDealtToChampions ?? 0; s.vision += p.visionScore ?? 0
      s.wp += p.wardsPlaced ?? 0; s.wk += p.wardsKilled ?? 0
    }
  }
  const g = s.games
  return {
    games: g, wins: s.wins, losses: g - s.wins,
    winRate: g ? (s.wins / g) * 100 : null,
    kda: g ? ratio(s.k + s.a, s.d) : null,
    perGame: g ? { kills: s.k / g, deaths: s.d / g, assists: s.a / g, wardsPlaced: s.wp / g, wardsKilled: s.wk / g } : null,
    goldPerMin: s.min > 0 ? s.gold / s.min : null,
    damagePerMin: s.min > 0 ? s.dmg / s.min : null,
    visionPerGame: g ? s.vision / g : null,
    sources,
  }
}

/** Per member: the minutes and vision of the games counted for them (aggregateMatchLike's games, role filter included). */
function memberMinutes(members: readonly CollectiveMember[], matches: readonly MatchLike[], minTogether: number): Map<string, { min: number; vision: number; games: number }> {
  const match = matcher(members)
  const out = new Map<string, { min: number; vision: number; games: number }>()
  for (const m of matches) {
    const side = ourSide(m, match, minTogether)
    if (!side) continue
    for (const p of side) {
      const mem = match(p)
      if (!mem) continue
      const played = normalizeRole(p.teamPosition || p.individualPosition)
      const assigned = (mem.role || '').toUpperCase()
      if (assigned && played && played !== assigned) continue
      const acc = out.get(mem.id) ?? { min: 0, vision: 0, games: 0 }
      acc.min += m.durationSec / 60
      acc.vision += p.visionScore ?? 0
      acc.games++
      out.set(mem.id, acc)
    }
  }
  return out
}

type Agg = { players: SynergyPlayerStats[]; matchCount: number; candidateCount: number; membersResolved: number; membersWithGames: number; fetchedAt: number }
const aggregate = (members: readonly CollectiveMember[], matches: readonly MatchLike[], minTogether: number) =>
  aggregateMatchLike({ id: 'team', members: [...members] }, [...matches], minTogether) as unknown as Agg

const REF_ROLES: readonly RefRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

/** The medians of the 6 tinted columns per role, from the season's reference table; null without a table. */
export function teamReference(table: RankReferenceTable | null): TeamReference | null {
  if (!table) return null
  const roles = {} as Record<RefRole, RoleReference | null>
  for (const r of REF_ROLES) {
    const v = {
      kda: referenceMedian(table, r, 'kda'), csPerMin: referenceMedian(table, r, 'csm'), goldPerMin: referenceMedian(table, r, 'goldm'),
      damagePerMin: referenceMedian(table, r, 'dmgm'), kp: referenceMedian(table, r, 'kp'), visionPerMin: referenceMedian(table, r, 'vspm'),
    }
    roles[r] = Object.values(v).some((x) => x != null) ? v : null
  }
  return { source: table.source, labelKey: table.labelKey, season: table.season, games: table.games, roles }
}

/** The session sheets' figures over these games (the sheets' own builders), the players tied to the table's rows. */
export function sessionSheets(games: readonly DatedSessionGame[], sheetMembers: readonly RiotIdMember[], rows: readonly CollectiveMember[]): SessionSheets | null {
  if (games.length === 0) return null
  const ordered = [...games].sort((a, b) => (a.playedAt ?? 0) - (b.playedAt ?? 0))
  const inputs = ordered.map((g) => g.input)
  const team = buildSessionCollective(inputs, [...sheetMembers])
  const rowByPuuid = new Map(rows.filter((r) => r.puuid).map((r) => [r.puuid as string, r.id]))
  const rowByGuest = new Map(rows.filter((r) => r.guestId).map((r) => [r.guestId as string, r.id]))
  const sheetById = new Map(sheetMembers.map((m) => [m.userId, m]))
  const players = buildPlayerSessionStats(inputs, [...sheetMembers]).filter((p) => p.source === 'team' && p.gamesCounted > 0).map((p) => {
    const m = sheetById.get(p.memberId)
    const { base: _base, diffSeries: _series, ...total } = p.total
    const raw = Object.fromEntries(RADAR_AXES.map((k) => [k, p.radar.find((a) => a.key === k)?.playerRaw ?? null])) as Record<RadarAxisKey, number | null>
    return {
      sheetMemberId: p.memberId,
      memberId: (m?.puuid && rowByPuuid.get(m.puuid)) || (m?.guestId && rowByGuest.get(m.guestId)) || null,
      displayName: p.displayName, role: p.role, gamesCounted: p.gamesCounted, total,
      radarRaw: p.radar.length ? raw : null,
    }
  })
  let teamFigures: SheetTeamFigures | null = null
  if (team) { const { games: _g, kp: _kp, ...rest } = team; teamFigures = rest }
  return { sessions: new Set(ordered.map((g) => g.sessionId)).size, games: ordered.length, team: teamFigures, players }
}

export function collectiveStats(
  members: readonly CollectiveMember[],
  all: readonly DatedMatch[],
  opts: {
    source: CollectiveSource; period: CollectivePeriod; minTogether?: number; now: number; reference?: RankReferenceTable | null
    /** The group's team session games (any date: filtered here) and the sheets' members. */
    sessions?: { games: readonly DatedSessionGame[]; members: readonly RiotIdMember[] }
    /** Internal: the « Exclure les flex » pass does not nest another one. */
    noVariant?: boolean
  },
): CollectiveStats {
  const minTogether = Math.max(1, opts.minTogether ?? 3)
  const { window, previous } = periodWindows(opts.period, opts.now)
  const bySource = all.filter((m) => ofSource(m, opts.source))
  // Split: an imported game without date counts (it is of the season); 7 d / 30 d need a date.
  const current = bySource.filter((m) => inWindow(m, window) || ((opts.period === 'split' || opts.period === 'season') && m.playedAt == null))
  const prev = previous ? bySource.filter((m) => inWindow(m, previous)) : []
  const weeks = weekWindows(opts.now)
  const weekGames = weeks.map((w) => bySource.filter((m) => inWindow(m, w)))

  const agg = aggregate(members, current, minTogether)
  const prevAgg = previous ? aggregate(members, prev, minTogether) : null
  const weekAggs = weekGames.map((g) => aggregate(members, g, minTogether))
  const minutes = memberMinutes(members, current, minTogether)
  const guestOf = new Map(members.map((m) => [m.id, m.guestId ?? null]))

  const players: CollectivePlayer[] = agg.players.map((p) => {
    const mm = minutes.get(p.memberId)
    return {
      ...p,
      visionPerMin: mm && mm.min > 0 ? mm.vision / mm.min : null,
      avgDurationSec: mm && mm.games > 0 ? (mm.min * 60) / mm.games : null,
      previous: prevAgg?.players.find((x) => x.memberId === p.memberId) ?? null,
      weeks: weeks.map((w, i) => {
        const row = weekAggs[i].players.find((x) => x.memberId === p.memberId)
        return { ...w, games: row?.gamesPlayed ?? 0, wins: row?.wins ?? 0, winRate: row ? row.winRate : null, kda: row ? row.averages.kda : null }
      }),
      guestId: guestOf.get(p.memberId) ?? null,
    }
  })

  const team = teamKpis(members, current, minTogether)
  const bySourceSheets = (opts.sessions?.games ?? []).filter((g) => opts.source === 'all' || g.source === opts.source)
  const sheetGames = bySourceSheets.filter((g) => inWindow(g as unknown as DatedMatch, window) || ((opts.period === 'split' || opts.period === 'season') && g.playedAt == null))
  // Lot 20: the sessions just before the window, the latest first (a session is dated by its last game).
  const lastOf = new Map<string, number>()
  for (const g of bySourceSheets) if (g.playedAt != null && g.playedAt < window.from) lastOf.set(g.sessionId, Math.max(lastOf.get(g.sessionId) ?? 0, g.playedAt))
  const before = new Set([...lastOf.entries()].sort((a, b) => b[1] - a[1]).slice(0, PREVIOUS_SESSIONS).map(([id]) => id))
  const previousSheetGames = bySourceSheets.filter((g) => before.has(g.sessionId) && g.playedAt != null && g.playedAt < window.from)
  const withoutFlex = opts.source === 'all' && !opts.noVariant
    ? collectiveStats(members, all.filter((m) => m.source !== 'flex'), {
      ...opts, noVariant: true,
      sessions: opts.sessions ? { members: opts.sessions.members, games: opts.sessions.games.filter((g) => g.source !== 'flex') } : undefined,
    })
    : null
  return {
    matchCount: agg.matchCount, candidateCount: agg.candidateCount, membersResolved: agg.membersResolved,
    membersWithGames: agg.membersWithGames, fetchedAt: opts.now,
    source: opts.source, period: opts.period, window, previousWindow: previous,
    sources: team.sources, team,
    previousTeam: previous ? teamKpis(members, prev, minTogether) : null,
    weeks: weeks.map((w, i) => {
      const k = teamKpis(members, weekGames[i], minTogether)
      return { ...w, games: k.games, wins: k.wins, winRate: k.winRate, kda: k.kda, goldPerMin: k.goldPerMin, visionPerGame: k.visionPerGame }
    }),
    players,
    reference: teamReference(opts.reference ?? null),
    sessionSheets: opts.sessions ? sessionSheets(sheetGames, opts.sessions.members, members) : null,
    previousSessionSheets: opts.sessions ? sessionSheets(previousSheetGames, opts.sessions.members, members) : null,
    withoutFlex,
  }
}

/** The date of a Riot body (end, else start). */
export function riotPlayedAt(body: any): number | null {
  const t = Number(body?.info?.gameEndTimestamp) || Number(body?.info?.gameStartTimestamp) || Number(body?.info?.gameCreation)
  return Number.isFinite(t) && t > 0 ? t : null
}

/** The date of an imported game (gameDate), null when absent or unreadable. */
export function customPlayedAt(g: { gameDate?: string | Date | null }): number | null {
  if (!g.gameDate) return null
  const t = g.gameDate instanceof Date ? g.gameDate.getTime() : Date.parse(String(g.gameDate))
  return Number.isFinite(t) ? t : null
}
