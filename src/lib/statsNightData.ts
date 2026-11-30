/**
 * « Stats nuit » on the web: the player's judged objectives from their synced reviews (`sync_records` Review, Game,
 * Session), own user id filtered explicitly (RLS also lets a player read what the group shares). The desktop reads
 * the same rows from its local database (electron/main/refonteData.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllPages, type PageResult } from './supabasePages'
import type { ReviewedObjectives } from './statsNightCore'

/** The off-session container (electron/main/offSessionGames.ts): its games have no session objective. */
export const OFF_SESSION_OBJECTIVE = '__review_only__'

const IN_CHUNK = 100

async function pages<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const res = await fetchAllPages<T>(page, { max: 20000 })
  if (res.error) throw new Error(res.error.message)
  return res.data ?? []
}

/** Parses Review.customObjectiveResults (JSON text or array). */
export function customResultsOf(raw: unknown): Array<{ result: string }> {
  let v: unknown = raw
  if (typeof raw === 'string') { try { v = JSON.parse(raw) } catch { return [] } }
  return Array.isArray(v) ? v.filter((x): x is { result: string } => !!x && typeof (x as { result?: unknown }).result === 'string') : []
}

export async function loadObjectivesFromSync(sb: SupabaseClient, userId: string, sinceIso: string): Promise<ReviewedObjectives[]> {
  type ReviewRow = { gameId: string | null; objectiveRespected: unknown; custom: unknown }
  type GameRow = { id: string | null; gameEndAt: string | null; sessionId: string | null }
  type SessionRow = { id: string | null; objectiveId: string | null }
  // The column list is built at run time: the typed builder cannot infer the rows, they are typed by each call.
  const base = (table: string, cols: string): any => sb.from('sync_records').select(cols).eq('user_id', userId).eq('table_name', table).eq('deleted', false)
  const reviews = await pages<ReviewRow>((from, to) => base('Review', 'gameId:data->>gameId, objectiveRespected:data->objectiveRespected, custom:data->customObjectiveResults').order('seq').range(from, to))
  const gameIds = [...new Set(reviews.map((r) => r.gameId).filter((id): id is string => !!id))]
  const games: GameRow[] = []
  for (let i = 0; i < gameIds.length; i += IN_CHUNK) {
    const chunk = gameIds.slice(i, i + IN_CHUNK)
    games.push(...await pages<GameRow>((from, to) => base('Game', 'id:data->>id, gameEndAt:data->>gameEndAt, sessionId:data->>sessionId').in('data->>id', chunk).order('seq').range(from, to)))
  }
  const sessionIds = [...new Set(games.map((g) => g.sessionId).filter((id): id is string => !!id))]
  const sessions: SessionRow[] = []
  for (let i = 0; i < sessionIds.length; i += IN_CHUNK) {
    const chunk = sessionIds.slice(i, i + IN_CHUNK)
    sessions.push(...await pages<SessionRow>((from, to) => base('Session', 'id:data->>id, objectiveId:data->>objectiveId').in('data->>id', chunk).order('seq').range(from, to)))
  }
  const gameById = new Map(games.filter((g) => g.id).map((g) => [g.id as string, g]))
  const objectiveOf = new Map(sessions.filter((s) => s.id).map((s) => [s.id as string, s.objectiveId]))
  const since = Date.parse(sinceIso)
  const out: ReviewedObjectives[] = []
  for (const r of reviews) {
    const g = r.gameId ? gameById.get(r.gameId) : undefined
    const at = g?.gameEndAt ? Date.parse(g.gameEndAt) : NaN
    if (!g || !Number.isFinite(at) || at < since) continue
    const objective = g.sessionId ? objectiveOf.get(g.sessionId) : null
    const hasFundamental = !!objective && objective !== OFF_SESSION_OBJECTIVE
    out.push({
      playedAt: at,
      objectiveRespected: hasFundamental && typeof r.objectiveRespected === 'boolean' ? r.objectiveRespected : null,
      custom: customResultsOf(r.custom),
    })
  }
  return out
}
