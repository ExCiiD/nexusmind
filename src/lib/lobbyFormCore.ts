/**
 * Team Lobby v2 (v2/27-lobby-desktop.png, docs/contracts/refonte-v2-data.md § 6): under each player card, the
 * champions played most, the last 5 results and the KDA, in the team's games (games played together), plus the
 * team's form (« 7 victoires sur les 10 dernières parties ensemble »).
 *
 * A team game: ranked flex (440) of the current season, at least `minTogether` players of the group (members and
 * guests) on the same side, 5 min or more. The players are matched on the puuid only. Pure: the loading is in
 * lobbyFormData.ts, shared by the desktop and the web.
 */
import type { RosterEntry } from './trials'

export const LOBBY_QUEUE = 440
export const LOBBY_MIN_TOGETHER = 3
export const LOBBY_RECENT = 5
export const LOBBY_TEAM_RECENT = 10
/** The KDA reads the player's last this many team games. */
export const LOBBY_KDA_GAMES = 20
export const LOBBY_TOP_CHAMPIONS = 3

export type Result = 'W' | 'L'

export interface LobbyPlayerForm {
  /** RosterEntry.key (stats player key: the puuid when known). */
  key: string
  kind: 'member' | 'guest'
  userId: string | null
  guestId: string | null
  /** 30/11 (trial file « Équipe » tab): their match ids, newest first. */
  matchIds: string[]
  /** Team games of the season for this player. */
  games: number
  /**
   * Most played first; ties: the one played most recently (04/12/2026: alphabetical ties showed Ambessa · Caitlyn for a
   * player whose 25 champions were all played once). Data Dragon ids (MonkeyKing for Wukong).
   */
  champions: Array<{ champion: string; games: number; wins: number }>
  /** The last LOBBY_RECENT team games, newest first. */
  lastResults: Result[]
  /** (kills + assists) / max(1, deaths) over the last LOBBY_KDA_GAMES team games, 1 decimal. Null without a game. */
  kda: number | null
  kills: number
  deaths: number
  assists: number
}

export interface LobbyForm {
  players: LobbyPlayerForm[]
  /** Season team games; `lastResults` and `matchIds`: the last LOBBY_TEAM_RECENT, newest first (same order). */
  team: { games: number; wins: number; lastResults: Result[]; matchIds: string[] }
  /** Roster entries without a verified Riot account: their card shows no figures. */
  unresolved: Array<{ kind: 'member' | 'guest'; userId: string | null; guestId: string | null }>
  /** Team synergy (« Stats nuit »): each pair of followed players (RosterEntry keys, a < b) in the season's team games, most games first. */
  pairs: Array<{ a: string; b: string; games: number; wins: number; winRate: number | null }>
  fetchedAt: string
}

interface Body {
  metadata?: { matchId?: string }
  info?: {
    queueId?: number; gameDuration?: number; gameEndTimestamp?: number; gameStartTimestamp?: number
    participants?: Array<{ puuid?: string; teamId?: number; win?: boolean; championName?: string; kills?: number; deaths?: number; assists?: number }>
  }
}

type Participant = NonNullable<NonNullable<Body['info']>['participants']>[number]

export function seasonStartMs(now = Date.now()): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

/** The roster entries the Lobby can follow: a puuid the server verified (member) or resolved (guest). */
export function followedPlayers(roster: readonly RosterEntry[]): Array<RosterEntry & { puuid: string; key: string }> {
  const seen = new Set<string>()
  return roster.filter((r): r is RosterEntry & { puuid: string; key: string } => {
    if (!r.puuid || !r.key || seen.has(r.puuid)) return false
    if (r.kind === 'guest' && r.puuidStatus !== 'verified') return false
    seen.add(r.puuid)
    return true
  })
}

export function lobbyForm(
  roster: readonly RosterEntry[],
  matches: readonly unknown[],
  opts: { minTogether?: number; now?: number } = {},
): LobbyForm {
  const now = opts.now ?? Date.now()
  const since = seasonStartMs(now)
  const min = Math.max(2, opts.minTogether ?? LOBBY_MIN_TOGETHER)
  const players = followedPlayers(roster)
  const byPuuid = new Map(players.map((p) => [p.puuid, p]))

  type Line = { matchId: string; at: number; win: boolean; champion: string; kills: number; deaths: number; assists: number }
  const lines = new Map<string, Line[]>()
  const teamGames: Array<{ matchId: string; at: number; win: boolean }> = []
  const pairs = new Map<string, { a: string; b: string; games: number; wins: number }>()
  const seen = new Set<string>()
  for (const raw of matches) {
    const m = raw as Body | null
    const info = m?.info
    const matchId = m?.metadata?.matchId
    if (!info || !matchId || seen.has(matchId) || info.queueId !== LOBBY_QUEUE || !Array.isArray(info.participants)) continue
    seen.add(matchId)
    if ((info.gameDuration ?? 0) < 300) continue
    const at = Number(info.gameEndTimestamp) || Number(info.gameStartTimestamp) || 0
    if (at < since || at > now) continue
    // The side with the most players of the group.
    const sides = new Map<number, Participant[]>()
    for (const p of info.participants) {
      if (!p?.puuid || !byPuuid.has(p.puuid) || (p.teamId !== 100 && p.teamId !== 200)) continue
      sides.set(p.teamId, [...(sides.get(p.teamId) ?? []), p])
    }
    const ours = [...sides.values()].sort((a, b) => b.length - a.length)[0] ?? []
    if (ours.length < min) continue
    const win = !!ours[0].win
    teamGames.push({ matchId, at, win })
    const keys = [...new Set(ours.map((p) => byPuuid.get(p.puuid as string)?.key).filter((k): k is string => !!k))].sort()
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const k = `${keys[i]}|${keys[j]}`
      const pair = pairs.get(k) ?? { a: keys[i], b: keys[j], games: 0, wins: 0 }
      pair.games++
      if (win) pair.wins++
      pairs.set(k, pair)
    }
    for (const p of ours) {
      const list = lines.get(p.puuid as string) ?? []
      list.push({ matchId, at, win: !!p.win, champion: p.championName ?? '', kills: p.kills ?? 0, deaths: p.deaths ?? 0, assists: p.assists ?? 0 })
      lines.set(p.puuid as string, list)
    }
  }

  const out: LobbyPlayerForm[] = players.map((p) => {
    const games = (lines.get(p.puuid) ?? []).sort((a, b) => b.at - a.at)
    // `games` is newest first: a champion's first line is its most recent game (`recent`, lower = more recent).
    const champs = new Map<string, { champion: string; games: number; wins: number; recent: number }>()
    for (const g of games) {
      if (!g.champion) continue
      const c = champs.get(g.champion) ?? { champion: g.champion, games: 0, wins: 0, recent: champs.size }
      c.games++
      if (g.win) c.wins++
      champs.set(g.champion, c)
    }
    const kdaGames = games.slice(0, LOBBY_KDA_GAMES)
    const sum = (k: 'kills' | 'deaths' | 'assists') => kdaGames.reduce((s, g) => s + g[k], 0)
    const [k, d, a] = [sum('kills'), sum('deaths'), sum('assists')]
    return {
      key: p.key, kind: p.kind, userId: p.userId, guestId: p.guestId,
      games: games.length,
      champions: [...champs.values()].sort((x, y) => y.games - x.games || x.recent - y.recent)
        .slice(0, LOBBY_TOP_CHAMPIONS).map(({ champion, games, wins }) => ({ champion, games, wins })),
      lastResults: games.slice(0, LOBBY_RECENT).map((g) => (g.win ? 'W' : 'L')),
      kda: kdaGames.length ? Math.round(((k + a) / Math.max(1, d)) * 10) / 10 : null,
      kills: k, deaths: d, assists: a,
      matchIds: games.map((g) => g.matchId),
    }
  })
  const recentTeam = teamGames.sort((a, b) => b.at - a.at).slice(0, LOBBY_TEAM_RECENT)
  return {
    players: out,
    team: { games: teamGames.length, wins: teamGames.filter((g) => g.win).length, lastResults: recentTeam.map((g) => (g.win ? 'W' : 'L')), matchIds: recentTeam.map((g) => g.matchId) },
    unresolved: roster.filter((r) => !players.includes(r as never)).map((r) => ({ kind: r.kind, userId: r.userId, guestId: r.guestId })),
    pairs: [...pairs.values()].map((p) => ({ ...p, winRate: p.games ? Math.round((p.wins / p.games) * 1000) / 1000 : null }))
      .sort((x, y) => y.games - x.games || (y.winRate ?? 0) - (x.winRate ?? 0)),
    fetchedAt: new Date(now).toISOString(),
  }
}

/**
 * The match ids worth reading: flex ids listed for at least `minTogether` followed players (a team game is in each of
 * their lists). Cuts the bodies to read without losing a team game.
 */
export function sharedIds(listsByPuuid: ReadonlyMap<string, readonly string[]>, minTogether = LOBBY_MIN_TOGETHER): string[] {
  const count = new Map<string, number>()
  for (const ids of listsByPuuid.values()) for (const id of new Set(ids)) count.set(id, (count.get(id) ?? 0) + 1)
  return [...count.entries()].filter(([, n]) => n >= Math.max(2, minTogether)).map(([id]) => id)
}
