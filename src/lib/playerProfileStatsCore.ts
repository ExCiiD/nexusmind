/**
 * A player's profile stats (07/12/2026, DECISIONS 07/12 « Profil joueur »): every tournament they played and every scrim,
 * all teams together. The server keeps ONE row per player and team game with that player's figures only
 * (public.player_competitive_games, 20261207190000_player_competitive_profile.sql) and serves them to whoever may see
 * the profile (get_player_competitive_profile). Everything else is computed here, pure, no IO:
 *  - the per-game metrics are the app's usual ones (CS/min, gold/min, damage/min, damage share, KP, vision/min, KDA);
 *  - the MVP score is weeklyAwardsCore's: the server gives the player's lobby percentiles on the six stats, read here
 *    with the same role weights, spread, win bonus and same-result reference (scoreLobby → resultPercentile);
 *  - filters (period, team), champion pool, matchups, per-role lines, a monthly trend, the tournaments and their totals.
 */
import { ROLE_SPREAD, ROLE_WEIGHTS, SCORE_METRICS, WIN_BONUS, resultPercentile, type ScoreRole } from './weeklyAwardsCore'

export type CompetitiveKind = 'scrim' | 'tournament'
export type ProfileRole = ScoreRole
export const PROFILE_ROLES: readonly ProfileRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

export interface LobbyPct { kda: number; kp: number; damage: number; gold: number; cs: number; vision: number }

/** One game of the player (their figures only). */
export interface CompetitiveGame {
  id: string
  kind: CompetitiveKind
  groupId: string | null
  groupName: string | null
  tournamentId: string | null
  tournamentMatchId: string | null
  /** ms */
  playedAt: number
  durationSec: number
  champion: string | null
  role: ProfileRole | null
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  gold: number
  damage: number
  vision: number
  wardsPlaced: number
  controlWards: number
  teamKills: number
  teamDamage: number
  opponentChampion: string | null
  pct: LobbyPct | null
}

export interface ProfileTournamentMatch {
  id: string
  playedAt: number | null
  opponent: string | null
  phase: string | null
  bo: string | null
  result: 'win' | 'loss' | 'forfeit_win' | 'forfeit_loss' | null
  ourScore: number | null
  theirScore: number | null
}

export interface ProfileTournament {
  tournamentId: string | null
  groupId: string | null
  name: string
  color: string | null
  groupName: string | null
  kind: 'regular' | 'oneshot' | null
  status: 'planned' | 'ongoing' | 'finished' | 'cancelled' | null
  startsOn: string | null
  endsOn: string | null
  finishedOn: string | null
  placeFrom: number | null
  placeTo: number | null
  gamesPlayed: number
  gamesTotal: number
  matches: ProfileTournamentMatch[]
}

export interface CompetitiveProfile {
  player: { displayName: string | null; riotId: string | null } | null
  games: CompetitiveGame[]
  tournaments: ProfileTournament[]
}

// ── Parsing (the RPC's JSON, never trusted blindly) ──────────────────────────────────────────────────────────────

const num = (v: unknown, max = 2_000_000_000): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0)
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown, max = 120): string | null => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null)
const time = (v: unknown): number | null => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null }
const pick = <T extends string>(v: unknown, list: readonly T[]): T | null => (list as readonly unknown[]).includes(v) ? (v as T) : null

function parsePct(v: unknown): LobbyPct | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const out = {} as LobbyPct
  for (const m of SCORE_METRICS) {
    const x = numOrNull(o[m])
    if (x === null || x < 0 || x > 1) return null
    out[m] = x
  }
  return out
}

export function parseGame(v: unknown): CompetitiveGame | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = str(o.id, 64)
  const playedAt = time(o.playedAt)
  const kind = pick(o.kind, ['scrim', 'tournament'] as const)
  if (!id || playedAt === null || !kind) return null
  return {
    id, kind, playedAt,
    groupId: str(o.groupId, 64), groupName: str(o.groupName), tournamentId: str(o.tournamentId, 64), tournamentMatchId: str(o.tournamentMatchId, 64),
    durationSec: num(o.durationSec, 20000), champion: str(o.champion, 40), role: pick(o.role, PROFILE_ROLES), win: o.win === true,
    kills: num(o.kills), deaths: num(o.deaths), assists: num(o.assists), cs: num(o.cs), gold: num(o.gold), damage: num(o.damage),
    vision: num(o.vision), wardsPlaced: num(o.wardsPlaced), controlWards: num(o.controlWards), teamKills: num(o.teamKills),
    teamDamage: num(o.teamDamage), opponentChampion: str(o.opponentChampion, 40), pct: parsePct(o.pct),
  }
}

function parseMatch(v: unknown): ProfileTournamentMatch | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = str(o.id, 64)
  if (!id) return null
  return {
    id, playedAt: time(o.playedAt), opponent: str(o.opponent, 80), phase: str(o.phase, 20), bo: str(o.bo, 4),
    result: pick(o.result, ['win', 'loss', 'forfeit_win', 'forfeit_loss'] as const),
    ourScore: numOrNull(o.ourScore), theirScore: numOrNull(o.theirScore),
  }
}

export function parseTournament(v: unknown): ProfileTournament | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const name = str(o.name, 80)
  if (!name) return null
  return {
    tournamentId: str(o.tournamentId, 64), groupId: str(o.groupId, 64), name,
    color: typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : null,
    groupName: str(o.groupName), kind: pick(o.kind, ['regular', 'oneshot'] as const),
    status: pick(o.status, ['planned', 'ongoing', 'finished', 'cancelled'] as const),
    startsOn: str(o.startsOn, 10), endsOn: str(o.endsOn, 10), finishedOn: str(o.finishedOn, 10),
    placeFrom: numOrNull(o.placeFrom), placeTo: numOrNull(o.placeTo),
    gamesPlayed: num(o.gamesPlayed), gamesTotal: num(o.gamesTotal),
    matches: Array.isArray(o.matches) ? o.matches.map(parseMatch).filter((m): m is ProfileTournamentMatch => m !== null) : [],
  }
}

export function parseProfile(raw: unknown): CompetitiveProfile {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const p = o.player && typeof o.player === 'object' ? (o.player as Record<string, unknown>) : null
  return {
    player: p ? { displayName: str(p.displayName, 64), riotId: str(p.riotId, 64) } : null,
    games: Array.isArray(o.games) ? o.games.map(parseGame).filter((g): g is CompetitiveGame => g !== null) : [],
    tournaments: Array.isArray(o.tournaments) ? o.tournaments.map(parseTournament).filter((t): t is ProfileTournament => t !== null) : [],
  }
}

// ── MVP score (weeklyAwardsCore.scoreLobby + resultPercentile, from the lobby percentiles) ─────────────────────────

const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100

/** The game's MVP score (0–100), exactly as scoreGame computes it from the full match; null without percentiles. */
export function mvpScoreOf(g: Pick<CompetitiveGame, 'pct' | 'role' | 'win'>): number | null {
  if (!g.pct) return null
  const weights = ROLE_WEIGHTS[g.role ?? 'ANY']
  let sum = 0
  for (const m of SCORE_METRICS) if (weights[m] > 0) sum += weights[m] * g.pct[m]
  const statMax = 100 - WIN_BONUS
  const statPart = statMax / 2 + ROLE_SPREAD[g.role ?? 'ANY'] * (statMax * sum - statMax / 2)
  const raw = round1(Math.min(statMax, Math.max(0, statPart)) + (g.win ? WIN_BONUS : 0))
  return resultPercentile(raw, g.win)
}

// ── Aggregates ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface StatLine {
  games: number
  wins: number
  /** 0–100, rounded; null without games. */
  winRate: number | null
  kills: number
  deaths: number
  assists: number
  kda: number | null
  csPerMin: number | null
  goldPerMin: number | null
  damagePerMin: number | null
  /** 0–100 */
  damageShare: number | null
  /** 0–100 */
  kp: number | null
  visionPerMin: number | null
  controlWardsPerGame: number | null
  /** Average MVP score of the games that have one. */
  avgScore: number | null
}

export function statLine(games: readonly CompetitiveGame[]): StatLine {
  const n = games.length
  const sum = (f: (g: CompetitiveGame) => number) => games.reduce((s, g) => s + f(g), 0)
  const minutes = sum((g) => g.durationSec) / 60
  const kills = sum((g) => g.kills), deaths = sum((g) => g.deaths), assists = sum((g) => g.assists)
  const wins = games.filter((g) => g.win).length
  const teamKills = sum((g) => g.teamKills), teamDamage = sum((g) => g.teamDamage)
  const scores = games.map(mvpScoreOf).filter((s): s is number => s !== null)
  const perMin = (v: number) => (n && minutes > 0 ? round2(v / minutes) : null)
  return {
    games: n, wins, winRate: n ? Math.round((wins / n) * 100) : null, kills, deaths, assists,
    kda: n ? round2((kills + assists) / Math.max(1, deaths)) : null,
    csPerMin: perMin(sum((g) => g.cs)), goldPerMin: n && minutes > 0 ? Math.round(sum((g) => g.gold) / minutes) : null,
    damagePerMin: n && minutes > 0 ? Math.round(sum((g) => g.damage) / minutes) : null,
    damageShare: teamDamage > 0 ? round1((sum((g) => g.damage) / teamDamage) * 100) : null,
    kp: teamKills > 0 ? round1(((kills + assists) / teamKills) * 100) : null,
    visionPerMin: perMin(sum((g) => g.vision)),
    controlWardsPerGame: n ? round1(sum((g) => g.controlWards) / n) : null,
    avgScore: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  }
}

export interface RoleLine extends StatLine { role: ProfileRole }
/** One line per role played, the most played first. */
export function roleLines(games: readonly CompetitiveGame[]): RoleLine[] {
  return PROFILE_ROLES
    .map((role) => ({ role, ...statLine(games.filter((g) => g.role === role)) }))
    .filter((l) => l.games > 0)
    .sort((a, b) => b.games - a.games || PROFILE_ROLES.indexOf(a.role) - PROFILE_ROLES.indexOf(b.role))
}

export interface ChampionLine { champion: string; games: number; wins: number; winRate: number; kda: number; avgScore: number | null }
/** The champions played, most played first (then win rate). */
export function championPool(games: readonly CompetitiveGame[]): ChampionLine[] {
  const by = new Map<string, CompetitiveGame[]>()
  for (const g of games) if (g.champion) by.set(g.champion, [...(by.get(g.champion) ?? []), g])
  return [...by.entries()].map(([champion, list]) => {
    const l = statLine(list)
    return { champion, games: l.games, wins: l.wins, winRate: l.winRate ?? 0, kda: l.kda ?? 0, avgScore: l.avgScore }
  }).sort((a, b) => b.games - a.games || b.winRate - a.winRate || a.champion.localeCompare(b.champion))
}

export interface MatchupLine { champion: string; opponent: string; games: number; wins: number; winRate: number; avgScore: number | null }
/** A matchup counts from this many games (one game says nothing). */
export const MATCHUP_MIN_GAMES = 2
/** The best and worst matchups (champion vs the champion facing them in their role), MATCHUP_MIN_GAMES or more. */
export function matchups(games: readonly CompetitiveGame[], limit = 3): { best: MatchupLine[]; worst: MatchupLine[] } {
  const by = new Map<string, CompetitiveGame[]>()
  for (const g of games) {
    if (!g.champion || !g.opponentChampion) continue
    const key = `${g.champion}\u0000${g.opponentChampion}`
    by.set(key, [...(by.get(key) ?? []), g])
  }
  const lines: MatchupLine[] = [...by.entries()].filter(([, l]) => l.length >= MATCHUP_MIN_GAMES).map(([key, list]) => {
    const [champion, opponent] = key.split('\u0000')
    const s = statLine(list)
    return { champion, opponent, games: s.games, wins: s.wins, winRate: s.winRate ?? 0, avgScore: s.avgScore }
  })
  // Best: won at least half; worst: won less than half. A matchup is never in both.
  const best = lines.filter((l) => l.winRate >= 50)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games || (b.avgScore ?? 0) - (a.avgScore ?? 0)).slice(0, limit)
  const worst = lines.filter((l) => l.winRate < 50)
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games || (a.avgScore ?? 0) - (b.avgScore ?? 0)).slice(0, limit)
  return { best, worst }
}

export interface TrendPoint { key: string; from: number; games: number; winRate: number | null; kda: number | null; avgScore: number | null }
/** One point per calendar month (UTC) with games, oldest first; the last `months` at most. */
export function monthlyTrend(games: readonly CompetitiveGame[], months = 12): TrendPoint[] {
  const by = new Map<string, CompetitiveGame[]>()
  for (const g of games) {
    const d = new Date(g.playedAt)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    by.set(key, [...(by.get(key) ?? []), g])
  }
  return [...by.keys()].sort().slice(-months).map((key) => {
    const s = statLine(by.get(key)!)
    const [y, m] = key.split('-').map(Number)
    return { key, from: Date.UTC(y, m - 1, 1), games: s.games, winRate: s.winRate, kda: s.kda, avgScore: s.avgScore }
  })
}

// ── Filters ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type ProfilePeriod = '30d' | '90d' | 'season' | 'all'
export const PROFILE_PERIODS: readonly ProfilePeriod[] = ['30d', '90d', 'season', 'all']
const DAY = 86_400_000

/** The period's first instant; the season starts on 1 January (UTC) of the current year. */
export function periodFrom(period: ProfilePeriod, now: number): number {
  if (period === '30d') return now - 30 * DAY
  if (period === '90d') return now - 90 * DAY
  if (period === 'season') return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
  return 0
}

export interface ProfileTeam { key: string; name: string; games: number }
/** The teams the games were played for, most games first. A deleted group keeps its name (key = the name). */
export const teamKeyOf = (g: Pick<CompetitiveGame, 'groupId' | 'groupName'>): string => g.groupId ?? `name:${g.groupName ?? '?'}`
export function teamsOf(games: readonly CompetitiveGame[]): ProfileTeam[] {
  const by = new Map<string, ProfileTeam>()
  for (const g of games) {
    const key = teamKeyOf(g)
    const t = by.get(key) ?? { key, name: g.groupName ?? '?', games: 0 }
    t.games++
    by.set(key, t)
  }
  return [...by.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
}

export function filterGames(games: readonly CompetitiveGame[], f: { kind?: CompetitiveKind; period?: ProfilePeriod; team?: string | null }, now: number): CompetitiveGame[] {
  const from = periodFrom(f.period ?? 'all', now)
  return games.filter((g) => (!f.kind || g.kind === f.kind) && g.playedAt >= from && (!f.team || teamKeyOf(g) === f.team))
}

// ── Tournaments ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface TournamentLine {
  tournament: ProfileTournament
  /** The player's games of it (newest first). */
  games: CompetitiveGame[]
  stats: StatLine
  champions: ChampionLine[]
  /** The team's series: won, lost (forfeits included). */
  seriesWon: number
  seriesLost: number
}

/** Each tournament with the player's games and stats; the order of the server (newest first). */
export function tournamentLines(profile: Pick<CompetitiveProfile, 'games' | 'tournaments'>): TournamentLine[] {
  return profile.tournaments.map((t) => {
    const games = t.tournamentId ? profile.games.filter((g) => g.tournamentId === t.tournamentId).sort((a, b) => b.playedAt - a.playedAt) : []
    return {
      tournament: t, games, stats: statLine(games), champions: championPool(games),
      seriesWon: t.matches.filter((m) => m.result === 'win' || m.result === 'forfeit_win').length,
      seriesLost: t.matches.filter((m) => m.result === 'loss' || m.result === 'forfeit_loss').length,
    }
  })
}

export interface CareerTotals {
  tournaments: number
  finished: number
  titles: number
  podiums: number
  bestPlace: number | null
  gamesPlayed: number
  stats: StatLine
}

/** The career at the top of the Tournois tab: every tournament, every tournament game of the player. */
export function careerTotals(lines: readonly TournamentLine[]): CareerTotals {
  const finished = lines.filter((l) => l.tournament.status === 'finished' && l.tournament.placeFrom !== null)
  // Counter-audit N18: an open range (out in the pools, place not given) is no podium and no best place.
  const places = finished.filter((l) => (l.tournament.placeTo ?? 0) < 512).map((l) => l.tournament.placeFrom!).filter((p) => p > 0)
  return {
    tournaments: lines.length,
    finished: finished.length,
    titles: places.filter((p) => p === 1).length,
    podiums: places.filter((p) => p <= 3).length,
    bestPlace: places.length ? Math.min(...places) : null,
    gamesPlayed: lines.reduce((s, l) => s + l.tournament.gamesPlayed, 0),
    stats: statLine(lines.flatMap((l) => l.games)),
  }
}

/** « 1er », « 3e-4e »… is the screen's; this gives the place's numbers or null. */
export const placeOf = (t: Pick<ProfileTournament, 'placeFrom' | 'placeTo'>): { from: number; to: number } | null =>
  t.placeFrom === null ? null : { from: t.placeFrom, to: t.placeTo ?? t.placeFrom }
