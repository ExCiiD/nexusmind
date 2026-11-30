/**
 * The player's sessions on the web (sessionUnitsCore.ts, decision of 30/11), from their synced rows (`sync_records`
 * Session, Game, Review), own user id filtered explicitly (RLS also lets a player read what the group shares).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllPages, type PageResult } from './supabasePages'
import { buildSessionUnits, summarizeSessionUnits, type SessionUnitSummary } from './sessionUnitsCore'

async function pages<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const res = await fetchAllPages<T>(page, { max: 20000 })
  if (res.error) throw new Error(res.error.message)
  return res.data ?? []
}

export async function loadSessionSummaryFromSync(sb: SupabaseClient, userId: string, now = Date.now()): Promise<SessionUnitSummary> {
  // The column list is built at run time: rows are typed by each call.
  const base = (table: string, cols: string): any => sb.from('sync_records').select(cols).eq('user_id', userId).eq('table_name', table).eq('deleted', false)
  type S = { id: string | null; objectiveId: string | null; date: string | null; status: string | null }
  type G = { id: string | null; sessionId: string | null; gameEndAt: string | null; reviewActionAt: string | null }
  type R = { gameId: string | null }
  const [sessions, games, reviews] = await Promise.all([
    pages<S>((from, to) => base('Session', 'id:data->>id, objectiveId:data->>objectiveId, date:data->>date, status:data->>status').order('seq').range(from, to)),
    pages<G>((from, to) => base('Game', 'id:data->>id, sessionId:data->>sessionId, gameEndAt:data->>gameEndAt, reviewActionAt:data->>reviewActionAt').order('seq').range(from, to)),
    pages<R>((from, to) => base('Review', 'gameId:data->>gameId').order('seq').range(from, to)),
  ])
  const withReview = new Set(reviews.map((r) => r.gameId).filter(Boolean))
  const tz = new Date(now).getTimezoneOffset()
  const units = buildSessionUnits(
    sessions.filter((s) => s.id && s.date).map((s) => ({ id: s.id as string, objectiveId: s.objectiveId, date: s.date as string, status: s.status ?? 'completed' })),
    games.filter((g) => g.id && g.gameEndAt).map((g) => ({ id: g.id as string, sessionId: g.sessionId, gameEndAt: g.gameEndAt as string, reviewed: !!g.reviewActionAt || withReview.has(g.id) })),
    tz,
  )
  return summarizeSessionUnits(units, { now, tzOffsetMin: tz })
}
