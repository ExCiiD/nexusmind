import type { SupabaseClient } from '@supabase/supabase-js'
import type { GameVodLink, NewTaskInput, StaffNote, Task, TaskKind, TaskPayload, TaskStatus } from './teamOps'
import { fail } from './supabaseErrors'
import { povTaskTitle } from './taskRequestsCore'

/** A column, table or function of migration 20261205170000 not there yet: the older behaviour, no error. */
const notMigrated = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42703' || e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST204' || e.code === 'PGRST205' || /column .* does not exist|could not find/i.test(e.message ?? ''))

/**
 * Communication & tasks (E7), same pattern as devPlanCore.ts. Purely
 * server-side — desktop and web call these identically.
 */

interface TaskRow { id: string; group_id: string; title: string; assignee_id: string | null; due_date: string | null; status: TaskStatus; created_by: string; created_at: string; updated_at: string; kind?: TaskKind | null; payload?: TaskPayload | null; opened_at?: string | null }
interface StaffNoteRow { id: string; group_id: string; player_id: string; body: string; created_by: string | null; created_at: string; updated_at: string }

const toTask = (r: TaskRow): Task => ({
  id: r.id, groupId: r.group_id, title: r.title, assigneeId: r.assignee_id, dueDate: r.due_date, status: r.status,
  createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
  kind: r.kind ?? null, payload: r.payload ?? null, openedAt: r.opened_at ?? null,
})
const toStaffNote = (r: StaffNoteRow): StaffNote => ({
  id: r.id, groupId: r.group_id, playerId: r.player_id, body: r.body,
  createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
})

const TASK_COLS = 'id, group_id, title, assignee_id, due_date, status, created_by, created_at, updated_at'

export async function listTasks(sb: SupabaseClient, groupId: string): Promise<Task[]> {
  const read = (cols: string) => sb.from('tasks').select(cols)
    .eq('group_id', groupId).order('status').order('due_date', { ascending: true, nullsFirst: false })
  let { data, error } = await read(`${TASK_COLS}, kind, payload, opened_at`)
  if (notMigrated(error)) ({ data, error } = await read(TASK_COLS))
  if (error) fail(error, 'list tasks')
  return (data as unknown as TaskRow[]).map(toTask)
}

/** 05/12: the staff asks a player for a game's POV (closed by itself once the player shares the video). */
export async function createPovRequest(sb: SupabaseClient, groupId: string, playerId: string, req: { matchId: string; label: string }): Promise<string> {
  const { data, error } = await sb.from('tasks').insert({
    group_id: groupId, title: povTaskTitle(req.label), assignee_id: playerId, kind: 'pov_request',
    payload: { matchId: req.matchId, label: req.label.slice(0, 120) },
  }).select('id').single()
  if (error) fail(error, 'request pov')
  return data.id
}

/** 05/12: a player asks their coach(es) to review a game (public.request_review): how many coaches got it. */
export async function requestReview(sb: SupabaseClient, groupId: string, req: { matchId: string; label: string; message: string }): Promise<number> {
  const { data, error } = await sb.rpc('request_review', { p_group: groupId, p_match_id: req.matchId, p_label: req.label, p_message: req.message })
  if (error) fail(error, 'request review')
  return Number(data ?? 0)
}

/** 05/12: the assignee opened the task. Silent before the migration. */
export async function markTaskOpened(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.rpc('mark_task_opened', { p_task: id })
  if (error && !notMigrated(error)) fail(error, 'mark task opened')
}

/** 05/12: a player's shared game videos for these matches; none before the migration. */
export async function listGameVodLinks(sb: SupabaseClient, playerId: string, matchIds: string[]): Promise<GameVodLink[]> {
  const ids = [...new Set(matchIds.filter(Boolean))].slice(0, 200)
  if (ids.length === 0) return []
  const { data, error } = await sb.from('game_vod_links').select('user_id, match_id, youtube_video_id, video_offset_sec').eq('user_id', playerId).in('match_id', ids)
  if (notMigrated(error)) return []
  if (error) fail(error, 'game videos')
  return ((data ?? []) as Array<{ user_id: string; match_id: string; youtube_video_id: string; video_offset_sec: number | string | null }>).map((r) => ({
    userId: r.user_id, matchId: r.match_id, youtubeVideoId: r.youtube_video_id, videoOffsetSec: r.video_offset_sec == null ? null : Number(r.video_offset_sec),
  }))
}

/** 05/12: shares the video of one of my games with my staff (closes their POV requests of that game). */
export async function publishGameVodLink(sb: SupabaseClient, uid: string, link: { matchId: string; youtubeVideoId: string; videoOffsetSec: number | null }): Promise<boolean> {
  const { error } = await sb.from('game_vod_links').upsert({
    user_id: uid, match_id: link.matchId, youtube_video_id: link.youtubeVideoId,
    video_offset_sec: link.videoOffsetSec == null ? null : Math.max(-600, Math.min(600, Math.round(link.videoOffsetSec * 100) / 100)),
  }, { onConflict: 'user_id,match_id' })
  if (notMigrated(error)) return false
  if (error) fail(error, 'share game video')
  return true
}

export async function createTask(sb: SupabaseClient, groupId: string, input: NewTaskInput): Promise<string> {
  const { data, error } = await sb.from('tasks').insert({
    group_id: groupId, title: input.title, assignee_id: input.assigneeId ?? null, due_date: input.dueDate ?? null,
  }).select('id').single()
  if (error) fail(error, 'create task')
  return data.id
}

export async function setTaskStatus(sb: SupabaseClient, id: string, status: TaskStatus): Promise<void> {
  const { error } = await sb.from('tasks').update({ status }).eq('id', id)
  if (error) fail(error, 'set task status')
}

export async function deleteTask(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('tasks').delete().eq('id', id)
  if (error) fail(error, 'delete task')
}

export async function listStaffNotes(sb: SupabaseClient, groupId: string, playerId: string): Promise<StaffNote[]> {
  const { data, error } = await sb.from('staff_notes')
    .select('id, group_id, player_id, body, created_by, created_at, updated_at')
    .eq('group_id', groupId).eq('player_id', playerId).order('created_at', { ascending: false })
  if (error) fail(error, 'list staff notes')
  return (data as StaffNoteRow[]).map(toStaffNote)
}

export async function addStaffNote(sb: SupabaseClient, groupId: string, playerId: string, body: string): Promise<void> {
  const { error } = await sb.from('staff_notes').insert({ group_id: groupId, player_id: playerId, body })
  if (error) fail(error, 'add staff note')
}

export async function deleteStaffNote(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('staff_notes').delete().eq('id', id)
  if (error) fail(error, 'delete staff note')
}
