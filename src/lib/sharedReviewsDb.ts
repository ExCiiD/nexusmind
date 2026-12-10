/**
 * Supabase side of « Envoyer au coach » (10/12/2026, migration 20261210214500_shared_reviews.sql). Purely server-side,
 * same pattern as teamOpsCore.ts: the desktop main process and the web app call these identically. The table is read
 * under RLS (the sender, the group's staff); sending and taking back go through public.share_review / unshare_review.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CoachNoteInput, SharedReviewCoachNote, SharedReview, SharedReviewInput, SharedReviewMeta, SharedReviewNote, SharedReviewSource, ShareReviewResult } from './sharedReviews'
import { fail } from './supabaseErrors'

interface Row {
  id: string; group_id: string; sender_id: string; source: SharedReviewSource; local_ref: string; title: string
  youtube_video_id: string; video_start: number | null; notes: SharedReviewNote[] | null; analysis: string | null
  match_id: string | null; meta: SharedReviewMeta | null; task_id: string | null; created_at: string; updated_at: string
}

const COLS = 'id, group_id, sender_id, source, local_ref, title, youtube_video_id, video_start, notes, analysis, match_id, meta, task_id, created_at, updated_at'

const notMigrated = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205' || /could not find|does not exist/i.test(e.message ?? ''))

/** The server's SQLSTATE → the code the UI turns into a message (src/lib/sharedReviewsCore.ts shareErrorKey). */
function failShare(error: { code?: string; message: string }, what: string): never {
  if (notMigrated(error)) throw new Error('NOT_MIGRATED')
  if (error.code === '54000') throw new Error('RATE_LIMITED')
  if (error.code === 'P0002') throw new Error(/task/i.test(error.message) ? 'TASK_NOT_OPEN' : 'NOT_FOUND')
  if (error.code === '22023') throw new Error('INVALID')
  fail(error, what)
}

const toReview = (r: Row): SharedReview => ({
  id: r.id, groupId: r.group_id, senderId: r.sender_id, source: r.source, localRef: r.local_ref, title: r.title,
  youtubeVideoId: r.youtube_video_id, videoStart: r.video_start, notes: Array.isArray(r.notes) ? r.notes : [],
  analysis: r.analysis ?? '', matchId: r.match_id, meta: r.meta, taskId: r.task_id, createdAt: r.created_at, updatedAt: r.updated_at,
})

export async function shareReview(sb: SupabaseClient, input: SharedReviewInput): Promise<ShareReviewResult> {
  const { data, error } = await sb.rpc('share_review', {
    p_group: input.groupId, p_task: input.taskId, p_source: input.source, p_local_ref: input.localRef, p_title: input.title,
    p_video: input.youtubeVideoId, p_start: input.videoStart, p_notes: input.notes, p_analysis: input.analysis,
    p_match_id: input.matchId, p_meta: input.meta,
  })
  if (error) failShare(error, 'share review')
  const r = (data ?? {}) as { id?: string; created?: boolean; taskDone?: boolean; notified?: number }
  return { id: String(r.id ?? ''), created: !!r.created, taskDone: !!r.taskDone, notified: Number(r.notified ?? 0) }
}

export async function listSharedReviews(sb: SupabaseClient, groupId: string): Promise<SharedReview[]> {
  const { data, error } = await sb.from('shared_reviews').select(COLS).eq('group_id', groupId).order('created_at', { ascending: false }).limit(200)
  if (notMigrated(error)) return []
  if (error) fail(error, 'shared reviews')
  return ((data ?? []) as Row[]).map(toReview)
}

export async function listMySharedReviews(sb: SupabaseClient, uid: string, source: SharedReviewSource, localRef: string): Promise<Array<Pick<SharedReview, 'id' | 'groupId' | 'taskId' | 'updatedAt'>>> {
  const { data, error } = await sb.from('shared_reviews').select('id, group_id, task_id, updated_at')
    .eq('sender_id', uid).eq('source', source).eq('local_ref', localRef)
  if (notMigrated(error)) return []
  if (error) fail(error, 'my shared reviews')
  return ((data ?? []) as Array<{ id: string; group_id: string; task_id: string | null; updated_at: string }>)
    .map((r) => ({ id: r.id, groupId: r.group_id, taskId: r.task_id, updatedAt: r.updated_at }))
}

export async function unshareReview(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.rpc('unshare_review', { p_id: id })
  if (error) failShare(error, 'unshare review')
}

// ── 10/12: the coach's notes ─────────────────────────────────────────────────────────────────────────────────────
interface NoteRow { id: string; review_id: string; author_id: string; sec: number; kind: 'moment' | 'mistake' | null; note: string; created_at: string; updated_at: string }

export async function listCoachNotes(sb: SupabaseClient, reviewIds: string[]): Promise<SharedReviewCoachNote[]> {
  const ids = [...new Set(reviewIds.filter(Boolean))].slice(0, 200)
  if (ids.length === 0) return []
  const { data, error } = await sb.from('shared_review_notes').select('id, review_id, author_id, sec, kind, note, created_at, updated_at').in('review_id', ids).order('sec')
  if (notMigrated(error)) return []
  if (error) fail(error, 'coach notes')
  return ((data ?? []) as NoteRow[]).map((r) => ({ id: r.id, reviewId: r.review_id, authorId: r.author_id, sec: r.sec, kind: r.kind ?? null, note: r.note, createdAt: r.created_at, updatedAt: r.updated_at }))
}

export async function addCoachNote(sb: SupabaseClient, reviewId: string, input: CoachNoteInput): Promise<string> {
  const { data, error } = await sb.rpc('add_shared_review_note', { p_review: reviewId, p_sec: Math.max(0, Math.floor(input.sec)), p_kind: input.kind, p_note: input.note })
  if (error) failShare(error, 'add coach note')
  return String(data ?? '')
}

export async function updateCoachNote(sb: SupabaseClient, id: string, input: CoachNoteInput): Promise<void> {
  const { error } = await sb.rpc('update_shared_review_note', { p_id: id, p_sec: Math.max(0, Math.floor(input.sec)), p_kind: input.kind, p_note: input.note })
  if (error) failShare(error, 'update coach note')
}

export async function deleteCoachNote(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.rpc('delete_shared_review_note', { p_id: id })
  if (error) failShare(error, 'delete coach note')
}
