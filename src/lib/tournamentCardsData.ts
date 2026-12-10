/**
 * Tournament cards on Supabase (20261207150000_tournament_cards.sql), the same calls for the desktop's main process
 * (electron/main/ipc/tournamentCards.ipc.ts) and the web (web/src/tournamentCardsWeb.ts). The rules are in
 * tournamentCardsCore.ts. A missing table or function (migration not applied) reads as « not ready » (null / []).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { notReady } from './tournamentsCore'
import {
  buildPlayerStats, parseCard, pickMvp,
  type AwardPayload, type PlayerTournamentStats, type TournamentCard, type TournamentGameInput, type TournamentRosterEntry,
} from './tournamentCardsCore'

/** What the manager's dialog shows at the close: everyone's stats and the computed MVP. */
export interface TournamentCardsProposal {
  tournamentId: string
  /** The cards were already given (the dialog only shows them). */
  awarded: boolean
  stats: PlayerTournamentStats[]
  autoMvpUserId: string | null
}

export interface TournamentCardsApi {
  /** The close's proposal; null while the server has not the cards' tables. */
  tournamentCardsProposal: (tournamentId: string) => Promise<TournamentCardsProposal | null>
  /** Gives the cards (the tournament's managers, once). Returns how many. Errors: FORBIDDEN, INVALID, DUPLICATE, LIMIT. */
  tournamentCardsAward: (tournamentId: string, payload: AwardPayload) => Promise<number>
  /** A player's cards (the trophy room's rule): FORBIDDEN when private. [] before the migration. */
  tournamentCardsOfPlayer: (userId: string) => Promise<TournamentCard[]>
  /** The group's cards (its members read them). [] before the migration. */
  tournamentCardsOfGroup: (groupId: string) => Promise<TournamentCard[]>
  /** My card's first view (the reveal plays once). */
  tournamentCardSeen: (cardId: string) => Promise<void>
  /** The server has the cards' tables (the migration is applied): the screens hide the cards until then. */
  tournamentCardsReady: () => Promise<boolean>
}

type PgError = { message: string; code?: string } | null
function fail(e: { message: string; code?: string }, fallback: string): never {
  const hit = ['FORBIDDEN', 'NOT_FOUND', 'INVALID', 'DUPLICATE', 'LIMIT'].find((c) => e.message?.includes(c))
  if (hit) throw new Error(hit)
  if (e.code === '42501') throw new Error('FORBIDDEN')
  throw new Error(e.message || fallback)
}
const check = (error: PgError, what: string) => { if (error) fail(error, what) }

const chunks = <T>(xs: readonly T[], n = 100): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

/**
 * The tournament's games and players, read like the server counts them (private.tournament_match_games): the custom
 * games (queueId 0) of the sessions of the tournament's matches; the players from tournament_player_records.
 */
export async function cardsProposal(sb: SupabaseClient, tournamentId: string): Promise<TournamentCardsProposal | null> {
  const awardedQ = await sb.from('tournament_card_awards').select('tournament_id').eq('tournament_id', tournamentId).maybeSingle()
  if (notReady(awardedQ.error)) return null
  check(awardedQ.error, 'read the award')
  const [recQ, matchQ, teamQ] = await Promise.all([
    sb.from('tournament_player_records').select('player_key, user_id, puuid, display_name, games_played, games_total').eq('tournament_id', tournamentId),
    sb.from('tournament_matches').select('calendar_event_id, opponent_team_id, played_at').eq('tournament_id', tournamentId),
    sb.from('tournament_teams').select('id, name').eq('tournament_id', tournamentId),
  ])
  check(recQ.error, 'read the records'); check(matchQ.error, 'read the matches'); check(teamQ.error, 'read the teams')
  const roster: TournamentRosterEntry[] = (recQ.data ?? [])
    .filter((r: any) => typeof r.puuid === 'string' && r.puuid)
    .map((r: any) => ({ playerKey: r.player_key, userId: r.user_id ?? null, puuid: r.puuid, displayName: r.display_name ?? null, gamesPlayed: r.games_played ?? 0, gamesTotal: r.games_total ?? 0 }))
  const teamName = new Map((teamQ.data ?? []).map((t: any) => [t.id as string, t.name as string]))
  const byEvent = new Map<string, { opponent: string | null; playedAt: string | null }>()
  for (const m of matchQ.data ?? []) {
    if (m.calendar_event_id) byEvent.set(m.calendar_event_id, { opponent: m.opponent_team_id ? teamName.get(m.opponent_team_id) ?? null : null, playedAt: m.played_at ?? null })
  }
  const games: TournamentGameInput[] = []
  const events = [...byEvent.keys()]
  for (const part of chunks(events)) {
    const sQ = await sb.from('team_sessions').select('id, calendar_event_id').in('calendar_event_id', part)
    check(sQ.error, 'read the sessions')
    const sessionEvent = new Map((sQ.data ?? []).map((s: any) => [s.id as string, s.calendar_event_id as string]))
    for (const ids of chunks([...sessionEvent.keys()])) {
      const gQ = await sb.from('team_session_games').select('session_id, match_json, our_team_id').in('session_id', ids).eq('status', 'fetched')
      check(gQ.error, 'read the games')
      for (const g of gQ.data ?? []) {
        const info = (g.match_json as { info?: { queueId?: unknown } } | null)?.info
        if (!info || info.queueId !== 0) continue
        const m = byEvent.get(sessionEvent.get(g.session_id) ?? '')
        games.push({ matchJson: g.match_json, ourTeamId: g.our_team_id === 100 || g.our_team_id === 200 ? g.our_team_id : null, opponent: m?.opponent ?? null, playedAt: m?.playedAt ?? null })
      }
    }
  }
  const stats = buildPlayerStats(games, roster)
  return { tournamentId, awarded: !!awardedQ.data, stats, autoMvpUserId: pickMvp(stats)?.userId ?? null }
}

export async function awardCards(sb: SupabaseClient, tournamentId: string, payload: AwardPayload): Promise<number> {
  const { data, error } = await sb.rpc('award_tournament_cards', {
    p_tournament: tournamentId,
    p: {
      mvp_user_id: payload.mvpUserId, auto_mvp_user_id: payload.autoMvpUserId, mvp_champion: payload.mvpChampion,
      players: payload.players.map((p) => ({ user_id: p.userId, stats: p.stats })),
    },
  })
  check(error, 'award the cards')
  return typeof data === 'number' ? data : 0
}

const parsed = (rows: unknown): TournamentCard[] => (Array.isArray(rows) ? rows : []).map(parseCard).filter((c): c is TournamentCard => !!c)

export async function cardsOfPlayer(sb: SupabaseClient, userId: string): Promise<TournamentCard[]> {
  const { data, error } = await sb.rpc('get_player_tournament_cards', { p_user: userId })
  if (notReady(error)) return []
  check(error, 'read the cards')
  return parsed(data)
}

export async function cardsOfGroup(sb: SupabaseClient, groupId: string): Promise<TournamentCard[]> {
  const { data, error } = await sb.from('tournament_cards').select('*').eq('group_id', groupId).order('finished_on', { ascending: false }).limit(500)
  if (notReady(error)) return []
  check(error, 'read the cards')
  return parsed(data)
}

export async function cardSeen(sb: SupabaseClient, cardId: string): Promise<void> {
  const { error } = await sb.rpc('mark_tournament_card_seen', { p_card: cardId })
  if (notReady(error)) return
  check(error, 'mark the card seen')
}

/** The cards' tables are there (a zero-row read; « not ready » before the migration). Any other error reads as ready. */
export async function cardsReady(sb: SupabaseClient): Promise<boolean> {
  const { error } = await sb.from('tournament_card_awards').select('tournament_id', { head: true, count: 'exact' }).limit(0)
  return !notReady(error)
}
