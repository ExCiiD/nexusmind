/**
 * Lot 21 « Replays extérieurs » (03/12, maquettes v2/47-scouting-*): what the screens read from Back's series
 * (src/lib/externalRofl.ts). The player figures and the objectives (drakes, barons, towers), the results by side and
 * by duration come from the engine's sheet as Back built it (sheet.team / sheet.players): nothing recomputed here.
 * Read straight from each game's end-of-game scoreboard: which side won, the champions, K / D / A, and the band's team
 * totals the sheet does not hold (kills, gold, CS, inhibitors: sums of the replay's counters). Pure, tested.
 */
import type { ExternalPlayer, ExternalSeriesView } from '@/lib/externalRofl'
import type { SessionCollective } from '@/lib/teamCollectiveStatsCore'
import type { PlayerSessionStats } from '@/lib/playerSessionStatsCore'

export type Side = 100 | 200
export const ROLE_ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const

/** « name#tag » folded as Back stores the followed team (lower case, no spaces). */
export const riotKeyOf = (p: Pick<ExternalPlayer, 'riotIdGameName' | 'riotIdTagline'>): string | null =>
  p.riotIdGameName ? `${p.riotIdGameName}#${p.riotIdTagline ?? ''}`.replace(/\s+/g, '').toLowerCase() : null

const roleRank = (p: ExternalPlayer) => {
  const i = ROLE_ORDER.indexOf((p.teamPosition || p.individualPosition) as (typeof ROLE_ORDER)[number])
  return i < 0 ? 9 : i
}
export const byRole = (players: readonly ExternalPlayer[]) => [...players].sort((a, b) => roleRank(a) - roleRank(b))

export interface GameRow {
  id: string
  /** The Riot match id read in the replay (its file name), null when absent. */
  matchId: string | null
  /** 1, 2… in the series' order. */
  index: number
  /** The followed team's side; null when it was not recognised (the user picks). */
  side: Side | null
  /** The followed team won; null without a side. */
  win: boolean | null
  durationSec: number
  patch: string
  fileDate: string | null
  ours: ExternalPlayer[]
  theirs: ExternalPlayer[]
  blue: ExternalPlayer[]
  red: ExternalPlayer[]
}

export const patchOf = (gameVersion: string) => gameVersion.split('.').slice(0, 2).join('.')

export function gameRows(view: Pick<ExternalSeriesView, 'games'>): GameRow[] {
  return [...view.games].sort((a, b) => a.position - b.position).map((g, i) => {
    const side = g.ourTeamId
    const blue = byRole(g.players.filter((p) => p.teamId === 100))
    const red = byRole(g.players.filter((p) => p.teamId === 200))
    const ours = side == null ? [] : side === 100 ? blue : red
    const theirs = side == null ? [] : side === 100 ? red : blue
    return {
      id: g.id, matchId: g.matchId, index: i + 1, side, win: side == null ? null : ours.some((p) => p.win), durationSec: Math.round(g.gameLengthMs / 1000),
      patch: patchOf(g.gameVersion), fileDate: g.fileDate, ours, theirs, blue, red,
    }
  })
}

export function seriesScore(rows: readonly GameRow[]): { wins: number; losses: number; unknown: number } {
  return { wins: rows.filter((r) => r.win === true).length, losses: rows.filter((r) => r.win === false).length, unknown: rows.filter((r) => r.win == null).length }
}

/** A team's short name: the tag most of its players share (« AEG »), else null (the screen says « Équipe suivie »). */
export function teamTagOf(players: readonly ExternalPlayer[]): string | null {
  const count = new Map<string, number>()
  for (const p of players) if (p.riotIdTagline) count.set(p.riotIdTagline, (count.get(p.riotIdTagline) ?? 0) + 1)
  const best = [...count].sort((a, b) => b[1] - a[1])[0]
  return best && best[1] >= 3 ? best[0] : null
}

/** How many followed players a game holds on its best side (« 5 / 5 joueurs », « 2 / 5 : remplaçants ? »). */
export function recognised(players: readonly ExternalPlayer[], followed: readonly string[]): { side: Side; found: number } {
  const set = new Set(followed)
  const on = (side: Side) => players.filter((p) => p.teamId === side && set.has(riotKeyOf(p) ?? '')).length
  const blue = on(100), red = on(200)
  return blue >= red ? { side: 100, found: blue } : { side: 200, found: red }
}

/** The Riot IDs (folded) of one side of a game: « Choisir l'équipe suivie dans G1 ». */
export const sideKeys = (players: readonly ExternalPlayer[], side: Side): string[] =>
  players.filter((p) => p.teamId === side).map(riotKeyOf).filter((k): k is string => !!k)

// ── The objectives band (us / them) ─────────────────────────────────────────────────────────────────────────

export interface BandSide { kills: number; goldPerMin: number; dragons: number | null; barons: number | null; towers: number | null; inhibitors: number; csPerMin: number }
export interface Band { ours: BandSide; theirs: BandSide; games: number }

const stat = (p: ExternalPlayer, k: string) => (Number.isFinite(p.stats[k]) ? p.stats[k] : 0)
const sum = (ps: readonly ExternalPlayer[], k: string) => ps.reduce((n, p) => n + stat(p, k), 0)

/**
 * The band over the games given (the whole series, or one game). Drakes, barons and towers are the engine's
 * (sheet.team: one GameCollective per game, in the series' order); kills, gold, CS and inhibitors are the replay's
 * counters summed per team. A game without a recognised side is left out.
 */
export function bandOf(rows: readonly GameRow[], team: SessionCollective | null, only: number | null = null): Band {
  const kept = rows.filter((r) => r.side != null && (only == null || r.index === only))
  const minutes = kept.reduce((n, r) => n + r.durationSec / 60, 0) || 1
  const side = (pick: (r: GameRow) => ExternalPlayer[], ours: boolean): BandSide => {
    const ps = kept.flatMap(pick)
    const engine = (k: 'dragons' | 'baron' | 'towers') => {
      if (!team) return null
      const games = only == null ? null : team.games.find((g) => g.gameIndex === only)
      const pair = only == null ? team.objectives[k] : games?.objectives[k]
      return pair ? (ours ? pair.ours : pair.theirs) : null
    }
    return {
      kills: sum(ps, 'kills'), goldPerMin: sum(ps, 'goldEarned') / minutes,
      dragons: engine('dragons'), barons: engine('baron'), towers: engine('towers'),
      inhibitors: sum(ps, 'inhibitorKills'), csPerMin: (sum(ps, 'totalMinionsKilled') + sum(ps, 'neutralMinionsKilled')) / minutes,
    }
  }
  return { ours: side((r) => r.ours, true), theirs: side((r) => r.theirs, false), games: kept.length }
}

// ── Players ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The sheet's players in the order of the roles (the engine's figures as they are). */
export function sheetPlayers(players: readonly PlayerSessionStats[]): PlayerSessionStats[] {
  const rank = (role: string) => {
    const r = role.toUpperCase()
    const i = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'].indexOf(r === 'MIDDLE' ? 'MID' : r === 'BOTTOM' ? 'ADC' : r === 'UTILITY' ? 'SUPPORT' : r)
    return i < 0 ? 9 : i
  }
  return [...players].sort((a, b) => rank(a.role) - rank(b.role))
}

/** « Plus décisif » of the preview: the best KDA of the followed team, with its damage share. */
export function decisive(players: readonly PlayerSessionStats[]): PlayerSessionStats | null {
  return [...players].sort((a, b) => b.total.base.averages.kda - a.total.base.averages.kda)[0] ?? null
}

/** One game's line of a followed player (« Par partie »): champion and K / D / A, read from the replay. */
export function perGame(rows: readonly GameRow[], key: string): Array<{ index: number; champion: string; k: number; d: number; a: number } | null> {
  return rows.map((r) => {
    const p = r.ours.find((x) => riotKeyOf(x) === key)
    return p ? { index: r.index, champion: p.championName, k: stat(p, 'kills'), d: stat(p, 'deaths'), a: stat(p, 'assists') } : null
  })
}

/** The followed players' keys in the order of the roles of G1 (the columns of « Par partie »). */
export function followedColumns(rows: readonly GameRow[], followed: readonly string[]): Array<{ key: string; name: string }> {
  const set = new Set(followed)
  const first = rows.find((r) => r.side != null)
  const fromFirst = (first?.ours ?? []).filter((p) => set.has(riotKeyOf(p) ?? '')).map((p) => ({ key: riotKeyOf(p)!, name: p.riotIdGameName ?? '—' }))
  return fromFirst.length ? fromFirst : followed.map((k) => ({ key: k, name: k.split('#')[0] }))
}

export const clockOf = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
