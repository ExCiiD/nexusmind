import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'

/**
 * POV of each player for the games of a team session, published on YouTube (03/12/2026, piste 1 of
 * docs/prod/RAPPORT_REPLAYS_COACH_03-12.md, migration 20261203160000_session_povs.sql). Shared by the desktop and
 * the web. The RLS is the guard: a player writes only their own row, only while their consent for the group is on; the
 * staff reads them all.
 */

export interface SessionPovConsent {
  /** Publish my POV of this group's team session games (off by default). */
  enabled: boolean
  /** With the sound (on by default, DECISIONS 03/12): the voice of the team leaves with the video. */
  audio: boolean
}

export interface SessionPov {
  sessionGameId: string
  userId: string
  youtubeVideoId: string
  /** Same convention as eventSync: video time = game time - offset. Null when unknown. */
  videoOffsetSec: number | null
  withAudio: boolean
  updatedAt: string
}

/** A YouTube video id (11 characters), the only part of a link that is stored and reused. */
export const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

/** The video id of a YouTube link (watch, youtu.be, embed, shorts), or null. */
export function youtubeIdOf(url: string | null | undefined): string | null {
  const id = (url ?? '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)?.[1] ?? null
  return id && YOUTUBE_ID_RE.test(id) ? id : null
}

/** Where to open a POV for a moment of the game: game time (vodSeekSec, already 10 s before) minus the offset. */
export function povStartSec(vodSeekSec: number, videoOffsetSec: number | null): number {
  const t = vodSeekSec - (videoOffsetSec ?? 0)
  return Number.isFinite(t) ? Math.max(0, Math.round(t)) : 0
}

/** The in-app player (youtube-nocookie, allowed by the CSP frame-src) at that moment. Throws on a bad id. */
export function povEmbedUrl(videoId: string, startSec: number): string {
  if (!YOUTUBE_ID_RE.test(videoId)) throw new Error('INVALID')
  return `https://www.youtube-nocookie.com/embed/${videoId}?start=${Math.max(0, Math.round(startSec))}&autoplay=1&rel=0`
}

/** The same moment on youtube.com (the « Ouvrir sur YouTube » fallback). Throws on a bad id. */
export function povWatchUrl(videoId: string, startSec: number): string {
  if (!YOUTUBE_ID_RE.test(videoId)) throw new Error('INVALID')
  return `https://www.youtube.com/watch?v=${videoId}&t=${Math.max(0, Math.round(startSec))}s`
}

/** My consent for a group (no sharing row yet: the defaults, off with sound). */
export async function getPovConsent(sb: SupabaseClient, groupId: string, myUserId: string): Promise<SessionPovConsent> {
  const { data, error } = await sb.from('group_sharing').select('share_session_povs, session_pov_audio')
    .eq('group_id', groupId).eq('user_id', myUserId).maybeSingle()
  if (error) fail(error, 'load consent')
  const row = data as { share_session_povs?: boolean; session_pov_audio?: boolean } | null
  return { enabled: row?.share_session_povs ?? false, audio: row?.session_pov_audio ?? true }
}

/** Changes my consent for a group. Turning it off forgets the links already published there (database trigger). */
export async function setPovConsent(sb: SupabaseClient, groupId: string, myUserId: string, patch: Partial<SessionPovConsent>): Promise<void> {
  const row: Record<string, unknown> = { group_id: groupId, user_id: myUserId }
  if (patch.enabled !== undefined) row.share_session_povs = patch.enabled
  if (patch.audio !== undefined) row.session_pov_audio = patch.audio
  if (Object.keys(row).length === 2) return
  const { error } = await sb.from('group_sharing').upsert(row, { onConflict: 'group_id,user_id' })
  if (error) fail(error, 'save consent')
}

/** The groups where I publish my session POV, with the sound choice (desktop: which games to send). */
export async function myPovGroups(sb: SupabaseClient, myUserId: string): Promise<Map<string, SessionPovConsent>> {
  const { data, error } = await sb.from('group_sharing').select('group_id, share_session_povs, session_pov_audio')
    .eq('user_id', myUserId).eq('share_session_povs', true)
  if (error) fail(error, 'load consents')
  return new Map(((data ?? []) as Array<{ group_id: string; share_session_povs: boolean; session_pov_audio: boolean }>)
    .map((r) => [r.group_id, { enabled: r.share_session_povs, audio: r.session_pov_audio }]))
}

/** The team session games of a match, with their group (RLS: only my groups' sessions come back). */
export async function sessionGamesOfMatch(sb: SupabaseClient, matchId: string): Promise<Array<{ sessionGameId: string; groupId: string }>> {
  const { data, error } = await sb.from('team_session_games').select('id, team_sessions!inner(group_id)').eq('match_id', matchId)
  if (error) fail(error, 'load session games')
  return ((data ?? []) as unknown as Array<{ id: string; team_sessions: { group_id: string } | Array<{ group_id: string }> }>).map((r) => ({
    sessionGameId: r.id,
    groupId: Array.isArray(r.team_sessions) ? r.team_sessions[0]?.group_id : r.team_sessions.group_id,
  })).filter((r) => !!r.groupId)
}

/** Publishes (or replaces) my POV of a session game. */
export async function publishPov(sb: SupabaseClient, myUserId: string, pov: { sessionGameId: string; youtubeVideoId: string; videoOffsetSec: number | null; withAudio: boolean }): Promise<void> {
  if (!YOUTUBE_ID_RE.test(pov.youtubeVideoId)) throw new Error('INVALID')
  const offset = pov.videoOffsetSec != null && Number.isFinite(pov.videoOffsetSec) && Math.abs(pov.videoOffsetSec) <= 600
    ? Math.round(pov.videoOffsetSec * 100) / 100 : null
  const { error } = await sb.from('team_session_game_povs').upsert({
    session_game_id: pov.sessionGameId, user_id: myUserId, youtube_video_id: pov.youtubeVideoId,
    video_offset_sec: offset, with_audio: pov.withAudio,
  }, { onConflict: 'session_game_id,user_id' })
  if (error) fail(error, 'publish pov')
}

/** Every POV of a session's games I may read (the staff: all of them; a player: their own). */
export async function listSessionPovs(sb: SupabaseClient, sessionId: string): Promise<SessionPov[]> {
  const { data: games, error: gErr } = await sb.from('team_session_games').select('id').eq('session_id', sessionId)
  if (gErr) fail(gErr, 'load session games')
  const ids = ((games ?? []) as Array<{ id: string }>).map((g) => g.id)
  if (ids.length === 0) return []
  const { data, error } = await sb.from('team_session_game_povs')
    .select('session_game_id, user_id, youtube_video_id, video_offset_sec, with_audio, updated_at').in('session_game_id', ids)
  if (error) fail(error, 'load povs')
  return ((data ?? []) as Array<{ session_game_id: string; user_id: string; youtube_video_id: string; video_offset_sec: number | string | null; with_audio: boolean; updated_at: string }>)
    .filter((r) => YOUTUBE_ID_RE.test(r.youtube_video_id))
    .map((r) => ({
      sessionGameId: r.session_game_id, userId: r.user_id, youtubeVideoId: r.youtube_video_id,
      videoOffsetSec: r.video_offset_sec == null ? null : Number(r.video_offset_sec), withAudio: r.with_audio, updatedAt: r.updated_at,
    }))
}

/** Takes my POV off a session game (the video stays on my channel). */
export async function deleteMyPov(sb: SupabaseClient, myUserId: string, sessionGameId: string): Promise<void> {
  const { error } = await sb.from('team_session_game_povs').delete().eq('session_game_id', sessionGameId).eq('user_id', myUserId)
  if (error) fail(error, 'delete pov')
}
