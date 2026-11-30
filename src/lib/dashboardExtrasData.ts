/**
 * Supabase reads of the v2 Dashboard and progress data, shared by the desktop and the web
 * (docs/contracts/refonte-v2-data.md). The computing is in dashboardExtrasCore.ts and playerProgressCore.ts.
 *
 * The `sync_records` reads (the web's view of the player's own games, reviews and mistakes) filter on the user id
 * explicitly: RLS also lets a player read what their group shares, so it is never trusted alone.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import * as calendar from './calendarCore'
import { getSharedTeam } from './teamCore'
import { readRosterMembers } from './tryoutsCore'
import { nextScrimAvailability, weeklyReviewStreak, type NextScrimAvailability, type ReviewStreak } from './dashboardExtrasCore'
import type { GameMistakes } from './playerProgressCore'
import { fail } from './supabaseErrors'

/** How far ahead the next scrim is looked for. */
export const SCRIM_HORIZON_DAYS = 14

export async function loadNextScrim(sb: SupabaseClient, groupId: string, now = Date.now()): Promise<NextScrimAvailability | null> {
  const to = new Date(now + SCRIM_HORIZON_DAYS * 86_400_000)
  const day = (t: number) => new Date(t).toISOString().slice(0, 10)
  const [events, rules, exceptions, shared, members] = await Promise.all([
    calendar.listEvents(sb, groupId, new Date(now).toISOString(), to.toISOString()),
    calendar.listAvailabilityRules(sb, groupId),
    // From the day before: a local evening slot can be on the previous UTC day.
    calendar.listAvailabilityExceptions(sb, groupId, day(now - 86_400_000), day(to.getTime())),
    getSharedTeam(sb, groupId, { pools: false, drafts: false }).catch(() => ({ roster: [] })),
    readRosterMembers(sb, groupId),
  ])
  return nextScrimAvailability({ events, rules, exceptions, roster: shared.roster, members, now, tzOffsetMin: new Date(now).getTimezoneOffset() })
}

const PAGE = 1000
const IN_CHUNK = 100

/** Every row of one synced table of `userId` (selected columns only), page by page. */
async function syncedRows<T>(sb: SupabaseClient, userId: string, table: string, columns: string, filter?: { column: string; values: string[] }): Promise<T[]> {
  const out: T[] = []
  const chunks = filter ? Array.from({ length: Math.ceil(filter.values.length / IN_CHUNK) }, (_, i) => filter.values.slice(i * IN_CHUNK, (i + 1) * IN_CHUNK)) : [null]
  for (const chunk of chunks) {
    if (chunk && chunk.length === 0) continue
    for (let from = 0; ; from += PAGE) {
      let q = sb.from('sync_records').select(columns).eq('user_id', userId).eq('table_name', table).eq('deleted', false)
      if (chunk && filter) q = q.in(`data->>${filter.column}`, chunk)
      const { data, error } = await q.range(from, from + PAGE - 1)
      if (error) fail(error, `read ${table}`)
      out.push(...((data ?? []) as T[]))
      if (!data || data.length < PAGE) break
    }
  }
  return out
}

/** The weekly review streak from the player's synced games and reviews (the web has no local database). */
export async function loadReviewStreakFromSync(sb: SupabaseClient, userId: string, now = Date.now()): Promise<ReviewStreak> {
  const [games, reviews] = await Promise.all([
    syncedRows<{ id: string | null; reviewActionAt: string | null }>(sb, userId, 'Game', 'id:data->>id, reviewActionAt:data->>reviewActionAt'),
    syncedRows<{ gameId: string | null; createdAt: string | null }>(sb, userId, 'Review', 'gameId:data->>gameId, createdAt:data->>createdAt'),
  ])
  const first = new Map<string, number>()
  const note = (id: string | null, at: string | null) => {
    const t = at ? Date.parse(at) : NaN
    if (!id || !Number.isFinite(t)) return
    first.set(id, Math.min(first.get(id) ?? Infinity, t))
  }
  for (const g of games) note(g.id, g.reviewActionAt)
  for (const r of reviews) note(r.gameId, r.createdAt)
  return weeklyReviewStreak([...first.values()], { now, tzOffsetMin: new Date(now).getTimezoneOffset() })
}

/** The mistakes of the player's synced games among `matchIds`. */
export async function loadMistakesFromSync(sb: SupabaseClient, userId: string, matchIds: string[]): Promise<GameMistakes[]> {
  if (matchIds.length === 0) return []
  const games = await syncedRows<{ id: string | null; matchId: string | null }>(sb, userId, 'Game', 'id:data->>id, matchId:data->>matchId', { column: 'matchId', values: matchIds })
  const gameIds = games.map((g) => g.id).filter((id): id is string => !!id)
  if (gameIds.length === 0) return []
  const [mistakes, tags] = await Promise.all([
    syncedRows<{ gameId: string | null; tagId: string | null }>(sb, userId, 'Mistake', 'gameId:data->>gameId, tagId:data->>tagId', { column: 'gameId', values: gameIds }),
    syncedRows<{ id: string | null; slug: string | null; label: string | null }>(sb, userId, 'MistakeTag', 'id:data->>id, slug:data->>slug, label:data->>label'),
  ])
  const tagById = new Map(tags.filter((t) => t.id && t.slug).map((t) => [t.id as string, { tagSlug: t.slug as string, label: t.label ?? (t.slug as string) }]))
  const byGame = new Map<string, Array<{ tagSlug: string; label: string }>>()
  for (const m of mistakes) {
    const tag = m.tagId ? tagById.get(m.tagId) : undefined
    if (!m.gameId || !tag) continue
    const list = byGame.get(m.gameId) ?? []
    list.push(tag)
    byGame.set(m.gameId, list)
  }
  return games.filter((g) => g.id && g.matchId).map((g) => ({ matchId: g.matchId as string, mistakes: byGame.get(g.id as string) ?? [] }))
}
