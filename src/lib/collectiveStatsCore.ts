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
import { REMAKE_MAX_SEC } from './gameResult'
import { referenceMedian, type RankReferenceTable } from './rankReferenceCore'
import type { SynergyPlayerStats } from './synergyStats'
import { buildSessionCollective, type SessionCollective } from './teamCollectiveStatsCore'
import { RADAR_AXES, buildPlayerSessionStats, type PlayerGameInput, type PlayerSessionTotals, type RadarAxisKey } from './playerSessionStatsCore'
import type { RiotIdMember } from './teamSessionStatsCore'
import type { TeamGameTimeline } from './analyst'
import { filterRecords, recordOfGame, rolesPlayed, type RecapFilters, type TeamGameRecord } from './teamRecapCore'

export type CollectiveSource = 'all' | 'flex' | 'scrim' | 'tournament'
/** Lot 20 (03/12): « Saison » joins the list (the same periods as Sessions d'équipe). */
export type CollectivePeriod = '7d' | '30d' | 'split' | 'season'
export type GameSource = 'flex' | 'scrim' | 'tournament'

export interface CollectiveStatsOptions {
  source: CollectiveSource
  period: CollectivePeriod
  minTogether?: number
  refresh?: boolean
  /**
   * v2 (10/12), the page's shared filters, applied to every figure: « compter les sessions d'équipe non planifiées »
   * (default true), the role chosen per player (row id → role; absent = every role) and the rows « Joueurs » unchecked
   * (they no longer count toward « min du roster »).
   */
  unplanned?: boolean
  roles?: Record<string, string>
  excluded?: string[]
}

/** A team game with its date and source. `playedAt` ms, null for an imported game without date. */
export interface DatedMatch extends MatchLike {
  /** The Riot match id when known (flex): a game listed twice counts once. */
  matchId?: string
  playedAt: number | null
  source: GameSource
  /**
   * v2: what the per-game figures read. `matchJson` the Riot match (absent for an imported game read from its file),
   * `summary` its timeline summary (teamTimelineCore; null when no timeline could be read), `ourTeamId` our side,
   * `sessionId` / `unplanned` the team session it belongs to.
   */
  raw?: { key: string; matchJson: any | null; summary: TeamGameTimeline | null; ourTeamId: 100 | 200 | null; sessionId: string | null; unplanned: boolean }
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
export interface DatedSessionGame { playedAt: number | null; source: GameSource; sessionId: string; input: PlayerGameInput; /** v2: the session is an unplanned team session. */ unplanned?: boolean }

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
  /** v2 (10/12): every game of the window the filters keep, reduced for the team figures (teamRecapCore). */
  games?: TeamGameRecord[]
  /** v2: the roles each row played in the team games of the window (before the role filter), most played first. */
  rolesPlayed?: Record<string, Array<{ role: string; games: number }>>
  /**
   * v2: the session sheets' figures over EVERY game of the window with a timeline (flex before Ascend included), not
   * only the team sessions' games. `sessions` counts the team sessions among them.
   */
  allSheets?: SessionSheets | null
  /** v2.0 feedback (11/12): the same over the window before (7 d / 30 d), for the team Empreinte's « avant »; null for Split / Saison. */
  previousAllSheets?: SessionSheets | null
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
    // 11/12: remakes count nowhere (gameResult.ts), like the team session sheets.
    if (m.durationSec > 0 && m.durationSec < REMAKE_MAX_SEC) continue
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
    /** v2: the shared filters (CollectiveStatsOptions). */
    unplanned?: boolean
    roles?: Record<string, string>
    excluded?: string[]
  },
): CollectiveStats {
  const minTogether = Math.max(1, opts.minTogether ?? 3)
  const { window, previous } = periodWindows(opts.period, opts.now)
  // v2: every game reduced to its record (our roster with the role played), then the shared filters pick the games.
  const memberOf = matcher(members)
  const recordOf = new Map<DatedMatch, TeamGameRecord>()
  for (const m of all) { const r = toRecord(m, memberOf); if (r) recordOf.set(m, r) }
  const excluded = new Set(opts.excluded ?? [])
  const filters: RecapFilters = { minTogether, counted: (id) => !excluded.has(id), roleOf: opts.roles ?? {}, unplanned: opts.unplanned ?? true }
  const kept = new Set(filterRecords([...recordOf.values()], filters))
  // A game the records could not read (no side) keeps the old rule (aggregateMatchLike decides).
  const keep = (m: DatedMatch) => { const r = recordOf.get(m); return !r || kept.has(r) }
  // aggregateMatchLike drops the games a member played off his assigned role: v2 counts every role, or only the role
  // chosen for that player (10/12, « ExCiiD supp / top »). The row keeps the member's own role for its display.
  const roleMembers = members.map((m) => ({ ...m, role: opts.roles?.[m.id] ?? '' }))
  const ownRole = new Map(members.map((m) => [m.id, m.role]))
  const bySourceAll = all.filter((m) => ofSource(m, opts.source))
  const bySource = bySourceAll.filter(keep)
  // Split: an imported game without date counts (it is of the season); 7 d / 30 d need a date.
  const current = bySource.filter((m) => inWindow(m, window) || ((opts.period === 'split' || opts.period === 'season') && m.playedAt == null))
  const prev = previous ? bySource.filter((m) => inWindow(m, previous)) : []
  const weeks = weekWindows(opts.now)
  const weekGames = weeks.map((w) => bySource.filter((m) => inWindow(m, w)))

  const agg = aggregate(roleMembers, current, minTogether)
  const prevAgg = previous ? aggregate(roleMembers, prev, minTogether) : null
  const weekAggs = weekGames.map((g) => aggregate(roleMembers, g, minTogether))
  const minutes = memberMinutes(roleMembers, current, minTogether)
  const guestOf = new Map(members.map((m) => [m.id, m.guestId ?? null]))

  const players: CollectivePlayer[] = agg.players.map((p) => {
    const mm = minutes.get(p.memberId)
    return {
      ...p,
      role: ownRole.get(p.memberId) ?? p.role,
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
  const bySourceSheets = (opts.sessions?.games ?? []).filter((g) => (opts.source === 'all' || g.source === opts.source) && (filters.unplanned || !g.unplanned))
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
    games: current.map((m) => recordOf.get(m)).filter((r): r is TeamGameRecord => !!r),
    rolesPlayed: rolesPlayed(bySourceAll.filter((m) => inWindow(m, window) || ((opts.period === 'split' || opts.period === 'season') && m.playedAt == null)).map((m) => recordOf.get(m)).filter((r): r is TeamGameRecord => !!r)),
    allSheets: opts.sessions ? allGameSheets(current, opts.sessions.members, members) : null,
    previousAllSheets: opts.sessions && previous ? allGameSheets(prev, opts.sessions.members, members) : null,
    sessionSheets: opts.sessions ? sessionSheets(sheetGames, opts.sessions.members, members) : null,
    previousSessionSheets: opts.sessions ? sessionSheets(previousSheetGames, opts.sessions.members, members) : null,
    withoutFlex,
  }
}

/** v2: each match's record (null without a side), and the matches the shared filters keep (none given = all with a side). */
export function recordsOfMatches(
  members: readonly CollectiveMember[], matches: readonly DatedMatch[],
  filters?: Partial<Pick<RecapFilters, 'minTogether' | 'unplanned'>> & { roles?: Record<string, string>; excluded?: readonly string[] },
): Map<DatedMatch, TeamGameRecord> {
  const memberOf = matcher(members)
  const all = new Map<DatedMatch, TeamGameRecord>()
  for (const m of matches) { const r = toRecord(m, memberOf); if (r) all.set(m, r) }
  if (!filters) return all
  const excluded = new Set(filters.excluded ?? [])
  const kept = new Set(filterRecords([...all.values()], {
    minTogether: filters.minTogether ?? 1, counted: (id) => !excluded.has(id), roleOf: filters.roles ?? {}, unplanned: filters.unplanned ?? true,
  }))
  return new Map([...all].filter(([, r]) => kept.has(r)))
}

/** A game's record (teamRecapCore), our side from `raw.ourTeamId` or the side with the most roster players; null without a side. */
function toRecord(m: DatedMatch, memberOf: (p: any) => { id: string } | null | undefined): TeamGameRecord | null {
  if (!m.participants?.length) return null
  let side = m.raw?.ourTeamId ?? null
  if (!side) {
    const n = (tid: number) => m.participants.filter((p: any) => p.teamId === tid && memberOf(p)).length
    side = n(100) === 0 && n(200) === 0 ? null : n(100) >= n(200) ? 100 : 200
  }
  if (!side) return null
  return recordOfGame({
    key: m.raw?.key ?? m.matchId ?? `${m.source}:${m.playedAt ?? 0}:${m.durationSec}`, matchId: m.matchId ?? m.raw?.summary?.matchId ?? null,
    source: m.source, playedAt: m.playedAt, sessionId: m.raw?.sessionId ?? null, unplanned: !!m.raw?.unplanned,
    participants: m.participants, durationSec: m.durationSec, ourTeamId: side, summary: m.raw?.summary ?? null,
    memberOf: (p) => memberOf(p)?.id ?? null,
  })
}

/** v2: the session sheets' builders over every game with a Riot match and a timeline summary (flex before Ascend too). */
export function allGameSheets(games: readonly DatedMatch[], sheetMembers: readonly RiotIdMember[], rows: readonly CollectiveMember[]): SessionSheets | null {
  const inputs: DatedSessionGame[] = []
  for (const m of games) {
    const r = m.raw
    if (!r?.matchJson || !r.summary || !r.ourTeamId) continue
    inputs.push({ playedAt: m.playedAt, source: m.source, sessionId: r.sessionId ?? `game:${r.key}`, input: { id: r.key, matchId: m.matchId ?? r.key, matchJson: r.matchJson, ourTeamId: r.ourTeamId, timelineSummary: r.summary } })
  }
  const out = sessionSheets(inputs, sheetMembers, rows)
  if (out) out.sessions = new Set(inputs.filter((g) => !g.sessionId.startsWith('game:')).map((g) => g.sessionId)).size
  return out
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
