/**
 * The team stats of one trial player (30/11, docs/contracts/tryouts.md « Stats d'équipe d'une fiche », design
 * v2/35-fiche-essai-stats.png, DIRECTION.md « Lot 10 »). Pure: the SAME aggregator as the team stats page
 * (scoutingCore.aggregateMatchLike), so every field (Games, WR, K/D/A, KDA, CS, CS/M, Gold, G/M, Dmg, Dmg/M, Tank,
 * %Tank, KP%, %Gold, %Dmg, Eff., XP/M, VS, WP, WK, Pink) is computed exactly as there:
 *  - the player's row over their games with the team in the window, and per source;
 *  - one row per game (the same aggregator on that game alone), in date order, for the sparkline;
 *  - the comparison base: the starter of the same role over the same window (5 games at least), else the roster's
 *    players of that role over the last 30 days, else none. Never the all-role team average;
 *  - each starter's % Gold and % Dmg over the window (the scatter plot).
 *
 * One difference with the team page: no filter on an assigned role (a player on trial is tried at several roles).
 */
import { aggregateMatchLike, matchLikeFromCustom, matchLikeFromRiot } from './scoutingCore'
import type { SynergyPlayerStats } from './synergyStats'

export type TeamGameSource = 'flex' | 'scrim' | 'tournament'
export type TrialRoleKey = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'

/** One account of a player: puuid for Riot games, game name and display name for the scrim / tournament rows. */
export interface StatsIdentity {
  puuid: string | null
  ign: string | null
  displayName: string
}

export interface TrialTeamPlayer extends StatsIdentity {
  /** The id the row gets (RosterEntry key, or the trial file id). */
  id: string
  /** 12/12: the accounts the staff linked to this player (comptes reliés), counted as them. */
  alts?: StatsIdentity[]
}

export interface CustomGameRow { durationSec: number; participantsJson: string; gameType: string; gameDate?: string | Date | null }

export interface TeamGames {
  /** Riot match bodies (flex 440, custom games 0 counted as scrims). */
  riot: readonly unknown[]
  /** The group's scrim and tournament rows (team_custom_games). */
  customs: ReadonlyArray<CustomGameRow>
}

export interface PerGameRow {
  /** Riot match id, or 'custom:<n>' for a scrim / tournament row. */
  matchId: string
  /** ms; null for a row without date. */
  playedAt: number | null
  source: TeamGameSource
  win: boolean
  /** The game's duration in seconds (VS/min = values.averages.visionScore / (durationSec / 60)). */
  durationSec: number
  /** The table fields of that game alone (same aggregator: gamesPlayed 1). */
  values: SynergyPlayerStats
}

export interface TrialReference {
  /** 'starter': the starter of the role over the same window · 'roleRoster': the roster's players of that role over
   *  the last 30 days (no starter, or under REFERENCE_MIN_GAMES games) · 'none': nothing to compare with. */
  kind: 'starter' | 'roleRoster' | 'none'
  role: TrialRoleKey | null
  /** The starter's display name (kind 'starter'), else null. */
  displayName: string | null
  /** Players pooled (1 for a starter). */
  players: number
  games: number
  stats: SynergyPlayerStats | null
  /** Mean game duration (s) over the reference's games, null without games. */
  avgDurationSec: number | null
  window: { from: number; to: number } | null
}

export interface StarterPoint {
  /** RosterEntry key or team roster id. */
  id: string
  displayName: string
  role: TrialRoleKey
  games: number
  goldPct: number | null
  damagePct: number | null
}

export interface TrialTeamStats {
  /** The table row over the window, null without a team game. */
  stats: SynergyPlayerStats | null
  /** The games averaged, per source: « Moyenne de N parties : … flex · … scrim · … tournoi ». */
  sources: Record<TeamGameSource, number>
  /** Wins per source (« 4 flex · 75 % »). */
  sourceWins: Record<TeamGameSource, number>
  games: number
  /** Mean game duration (s) over the averaged games, null without games. */
  avgDurationSec: number | null
  /** The window read: the trial period when set, else the current season (ms, end exclusive). */
  window: { from: number; to: number }
  perGame: PerGameRow[]
  reference: TrialReference
  starters: StarterPoint[]
}

/** The reference needs this many games of the starter in the window. */
export const REFERENCE_MIN_GAMES = 5
export const ROLE_FALLBACK_DAYS = 30

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

function isMe(x: any, who: readonly StatsIdentity[]): boolean {
  return who.some((p) => (p.puuid && x?.puuid === p.puuid)
    || (!x?.puuid && !!x?.playerName && (norm(x.playerName) === norm(p.ign) || norm(x.playerName) === norm(p.displayName))))
}

interface Game { key: string; playedAt: number | null; source: TeamGameSource; durationSec: number; participants: any[]; champion: string }

/** The games of `who` (one player, or several pooled) in the window: Riot first, a scrim found on both counted once. */
function gamesOf(who: readonly StatsIdentity[], games: TeamGames, window: { from: number; to: number } | null): Game[] {
  const inWindow = (t: number | null) => !window || t === null || (t >= window.from && t < window.to)
  const out: Game[] = []
  const seen = new Set<string>()
  for (const m of games.riot as any[]) {
    const id = m?.metadata?.matchId
    const parts = m?.info?.participants
    if (!id || seen.has(id) || !Array.isArray(parts)) continue
    const me = parts.find((x: any) => isMe(x, who))
    if (!me) continue
    const t = Number(m.info.gameEndTimestamp) || Number(m.info.gameStartTimestamp) || null
    if (!inWindow(t)) continue
    seen.add(id)
    const like = matchLikeFromRiot(m)
    out.push({ key: id, playedAt: t, source: m.info.queueId === 0 ? 'scrim' : 'flex', durationSec: like.durationSec, participants: like.participants, champion: me.championName ?? '' })
  }
  const riotCustomKeys = new Set(out.filter((g) => g.source === 'scrim').map((g) => `${g.durationSec}|${g.champion}`))
  games.customs.forEach((c, i) => {
    const like = matchLikeFromCustom(c)
    const me = like.participants.find((x: any) => isMe(x, who))
    if (!me) return
    const t = c.gameDate ? Date.parse(String(c.gameDate)) : null
    if (!inWindow(Number.isFinite(t) ? t : null)) return
    if (riotCustomKeys.has(`${like.durationSec}|${me.championName ?? ''}`)) return
    out.push({ key: `custom:${i}`, playedAt: Number.isFinite(t) ? t : null, source: c.gameType === 'tournament' ? 'tournament' : 'scrim', durationSec: like.durationSec, participants: like.participants, champion: me.championName ?? '' })
  })
  return out.sort((a, b) => (a.playedAt ?? 0) - (b.playedAt ?? 0))
}

/** The team page's row for `who` over `games` (several accounts pool into one row: same member id). */
function rowOf(id: string, displayName: string, who: readonly StatsIdentity[], games: readonly Game[]): SynergyPlayerStats | null {
  if (games.length === 0) return null
  const team = { id: 'trial', members: who.map((p) => ({ id, displayName, ign: p.ign, role: '', puuid: p.puuid })) }
  const agg = aggregateMatchLike(team, games.map((g) => ({ durationSec: g.durationSec, participants: g.participants })), 1) as { players: SynergyPlayerStats[] }
  return agg.players.find((p) => p.memberId === id) ?? null
}

const zero = (): Record<TeamGameSource, number> => ({ flex: 0, scrim: 0, tournament: 0 })
const meanDuration = (gs: readonly Game[]) => (gs.length ? gs.reduce((s, g) => s + g.durationSec, 0) / gs.length : null)

export interface TeamRosterRef extends StatsIdentity {
  id: string
  role: TrialRoleKey
  status: 'starter' | 'substitute' | 'trial' | string
}

export function trialTeamStats(
  player: TrialTeamPlayer,
  /** The trial player's team games. */
  own: TeamGames,
  opts: {
    window?: { from: number; to: number }
    /** The role tried (trial_candidates.role). */
    role?: TrialRoleKey | null
    /** The group's published roster (team_rosters): starters and subs with their role. */
    roster?: readonly TeamRosterRef[]
    /** The roster players' team games (their flex games together and the group's scrim / tournament rows). */
    rosterGames?: TeamGames
    now?: number
  } = {},
): TrialTeamStats {
  const now = opts.now ?? Date.now()
  const window = opts.window ?? { from: Date.UTC(new Date(now).getUTCFullYear(), 0, 1), to: now + 1 }
  const who: StatsIdentity[] = [player, ...(player.alts ?? [])]
  const games = gamesOf(who, own, window)
  const stats = rowOf(player.id, player.displayName, who, games)
  const sources = zero()
  const sourceWins = zero()
  const perGame: PerGameRow[] = []
  for (const g of games) {
    const values = rowOf(player.id, player.displayName, who, [g])
    if (!values) continue
    sources[g.source]++
    if (values.wins > 0) sourceWins[g.source]++
    perGame.push({ matchId: g.key, playedAt: g.playedAt, source: g.source, win: values.wins > 0, durationSec: g.durationSec, values })
  }

  const mine = new Set(who.map((x) => x.puuid).filter(Boolean))
  const roster = (opts.roster ?? []).filter((r) => !r.puuid || !mine.has(r.puuid))
  const rosterGames = opts.rosterGames ?? { riot: [], customs: [] }
  const role = opts.role ?? null
  let reference: TrialReference = { kind: 'none', role, displayName: null, players: 0, games: 0, stats: null, avgDurationSec: null, window: null }
  if (role) {
    const starter = roster.find((r) => r.role === role && r.status === 'starter')
    const starterGames = starter ? gamesOf([starter], rosterGames, window) : []
    const starterRow = starter ? rowOf(starter.id, starter.displayName, [starter], starterGames) : null
    if (starter && starterRow && starterRow.gamesPlayed >= REFERENCE_MIN_GAMES) {
      reference = { kind: 'starter', role, displayName: starter.displayName, players: 1, games: starterRow.gamesPlayed, stats: starterRow, avgDurationSec: meanDuration(starterGames), window }
    } else {
      const same = roster.filter((r) => r.role === role)
      const last30 = { from: now - ROLE_FALLBACK_DAYS * 86_400_000, to: now + 1 }
      const pooledGames = same.length ? gamesOf(same, rosterGames, last30) : []
      const pooled = same.length ? rowOf('ref', role, same, pooledGames) : null
      if (pooled) reference = { kind: 'roleRoster', role, displayName: null, players: same.length, games: pooled.gamesPlayed, stats: pooled, avgDurationSec: meanDuration(pooledGames), window: last30 }
    }
  }

  const starters: StarterPoint[] = roster.filter((r) => r.status === 'starter').map((r) => {
    const row = rowOf(r.id, r.displayName, [r], gamesOf([r], rosterGames, window))
    return { id: r.id, displayName: r.displayName, role: r.role, games: row?.gamesPlayed ?? 0, goldPct: row?.shares.goldPct ?? null, damagePct: row?.shares.damagePct ?? null }
  })

  return { stats, sources, sourceWins, games: stats?.gamesPlayed ?? 0, avgDurationSec: meanDuration(games), window, perGame, reference, starters }
}
