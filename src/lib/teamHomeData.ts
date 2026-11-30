/**
 * Loading of the web home v2 team blocks (teamHomeCore.ts, docs/contracts/refonte-v2-data.md § 7), shared by the
 * desktop and the web.
 *
 * - Team form: the Lobby form (lobbyFormData.ts, cached 5 min per group), its last 10 team games.
 * - Mistakes: the players' synced games and mistakes (`sync_records`) of those team games. RLS decides what the viewer
 *   reads (each player's sharing consent, own rows always): `coverage` says how many players' games were readable, so
 *   the screen never presents a partial count as the whole team's. No new right, no migration.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllPages, type PageResult } from './supabasePages'
import { loadLobbyForm, type LobbyFormDeps } from './lobbyFormData'
import { costliestTeamMistake, type CostliestTeamMistake, type TeamMistakeOccurrence } from './teamHomeCore'
import type { Result } from './lobbyFormCore'

export interface TeamHome {
  form: { games: number; wins: number; losses: number; lastResults: Result[] }
  costliestMistake: CostliestTeamMistake | null
  /** Players of the team games whose synced games the viewer could read, out of the players followed. */
  coverage: { playersRead: number; players: number }
  fetchedAt: string
}

const IN_CHUNK = 100

export async function loadTeamHome(sb: SupabaseClient, groupId: string, deps: LobbyFormDeps, opts: { refresh?: boolean } = {}): Promise<TeamHome> {
  const lobby = await loadLobbyForm(sb, groupId, deps, opts)
  const matchIds = lobby.team.matchIds
  const userIds = lobby.players.filter((p) => p.kind === 'member' && p.userId).map((p) => p.userId as string)
  const form = {
    games: lobby.team.lastResults.length,
    wins: lobby.team.lastResults.filter((r) => r === 'W').length,
    losses: lobby.team.lastResults.filter((r) => r === 'L').length,
    lastResults: lobby.team.lastResults,
  }
  if (matchIds.length === 0 || userIds.length === 0) {
    return { form, costliestMistake: null, coverage: { playersRead: 0, players: userIds.length }, fetchedAt: new Date().toISOString() }
  }

  type GameRow = { user_id: string; id: string | null; matchId: string | null }
  const games = await pages<GameRow>((from, to) => sb.from('sync_records').select('user_id, id:data->>id, matchId:data->>matchId')
    .in('user_id', userIds).eq('table_name', 'Game').eq('deleted', false).in('data->>matchId', matchIds).order('seq').range(from, to))
  const gameById = new Map(games.filter((g) => g.id && g.matchId).map((g) => [`${g.user_id}|${g.id}`, g]))
  const gameIds = [...new Set(games.map((g) => g.id).filter((id): id is string => !!id))]

  type MistakeRow = { user_id: string; gameId: string | null; tagId: string | null; gold: unknown }
  type TagRow = { user_id: string; id: string | null; slug: string | null; label: string | null }
  const mistakes: MistakeRow[] = []
  for (let i = 0; i < gameIds.length; i += IN_CHUNK) {
    const chunk = gameIds.slice(i, i + IN_CHUNK)
    mistakes.push(...await pages<MistakeRow>((from, to) => sb.from('sync_records').select('user_id, gameId:data->>gameId, tagId:data->>tagId, gold:data->gold')
      .in('user_id', userIds).eq('table_name', 'Mistake').eq('deleted', false).in('data->>gameId', chunk).order('seq').range(from, to)))
  }
  const tagIds = [...new Set(mistakes.map((m) => m.tagId).filter((id): id is string => !!id))]
  const tags: TagRow[] = []
  for (let i = 0; i < tagIds.length; i += IN_CHUNK) {
    const chunk = tagIds.slice(i, i + IN_CHUNK)
    tags.push(...await pages<TagRow>((from, to) => sb.from('sync_records').select('user_id, id:data->>id, slug:data->>slug, label:data->>label')
      .in('user_id', userIds).eq('table_name', 'MistakeTag').eq('deleted', false).in('data->>id', chunk).order('seq').range(from, to)))
  }
  const tagOf = new Map(tags.filter((t) => t.id && t.slug).map((t) => [`${t.user_id}|${t.id}`, { slug: t.slug as string, label: t.label || (t.slug as string) }]))

  const occurrences: TeamMistakeOccurrence[] = []
  for (const m of mistakes) {
    const game = m.gameId ? gameById.get(`${m.user_id}|${m.gameId}`) : undefined
    const tag = m.tagId ? tagOf.get(`${m.user_id}|${m.tagId}`) : undefined
    if (!game?.matchId || !tag) continue
    const gold = typeof m.gold === 'number' ? m.gold : typeof m.gold === 'string' && m.gold.trim() !== '' ? Number(m.gold) : null
    occurrences.push({ matchId: game.matchId, userId: m.user_id, tagSlug: tag.slug, label: tag.label, gold: Number.isFinite(gold) ? gold : null })
  }
  return {
    form,
    costliestMistake: costliestTeamMistake(matchIds, occurrences, new Set(games.map((g) => g.matchId).filter((id): id is string => !!id))),
    coverage: { playersRead: new Set(games.map((g) => g.user_id)).size, players: userIds.length },
    fetchedAt: new Date().toISOString(),
  }
}

async function pages<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const res = await fetchAllPages<T>(page, { max: 20000 })
  if (res.error) throw new Error(res.error.message)
  return res.data ?? []
}
