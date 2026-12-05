/**
 * 05/12 (user: « si l'enregistrement fait partie d'une session, il faut dire à quelle session elle appartient (session
 * solo ou session d'équipe, les 2), le nom de la session et le numéro de game »): the sessions a recorded game belongs to.
 *  - solo: the local session holding the game (this PC's database), its date, and the game's number in it;
 *  - team: each team session of my groups holding the same Riot match (team_session_games under RLS), its title (the
 *    calendar event's), its date, and the game's number in it (games ordered by their start).
 */
import { z } from 'zod'
import { validatedHandle, id as idSchema } from './validate'
import { getPrisma } from '../database'
import { getSupabase, isCloudConfigured } from '../cloud/supabase'
import type { RecordingSessionContext } from '../../../src/lib/recordingSessionContext'
import { OFF_SESSION_OBJECTIVE_ID } from '../offSessionGames'

export type { RecordingSessionContext }

async function teamSessionsOf(matchId: string): Promise<RecordingSessionContext['team']> {
  if (!isCloudConfigured() || !/^[A-Z0-9]{2,6}_[0-9]{4,20}$/.test(matchId)) return []
  const sb = getSupabase()
  const { data: rows } = await sb.from('team_session_games').select('session_id').eq('match_id', matchId).limit(10)
  const ids = [...new Set(((rows ?? []) as Array<{ session_id: string }>).map((r) => r.session_id))]
  if (ids.length === 0) return []
  const [{ data: sessions }, { data: games }] = await Promise.all([
    sb.from('team_sessions').select('id, event_title, event_kind, event_starts_at, started_at, created_at').in('id', ids),
    sb.from('team_session_games').select('session_id, match_id, created_at, start:match_json->info->gameStartTimestamp').in('session_id', ids),
  ])
  const out: RecordingSessionContext['team'] = []
  for (const s of (sessions ?? []) as Array<{ id: string; event_title: string | null; event_kind: string | null; event_starts_at: string | null; started_at: string | null; created_at: string }>) {
    const list = ((games ?? []) as Array<{ session_id: string; match_id: string; created_at: string; start: number | null }>)
      .filter((g) => g.session_id === s.id)
      .sort((a, b) => (Number(a.start) || Date.parse(a.created_at)) - (Number(b.start) || Date.parse(b.created_at)))
    const i = list.findIndex((g) => g.match_id === matchId)
    if (i < 0) continue
    out.push({ sessionId: s.id, title: s.event_title, kind: s.event_kind, date: s.event_starts_at ?? s.started_at ?? s.created_at, gameNumber: i + 1, games: list.length })
  }
  return out
}

export async function recordingSessionContext(gameId: string): Promise<RecordingSessionContext> {
  const prisma = getPrisma()
  const game = await prisma.game.findUnique({ where: { id: gameId }, select: { sessionId: true, matchId: true } })
  if (!game) return { solo: null, team: [] }
  let solo: RecordingSessionContext['solo'] = null
  const session = await prisma.session.findUnique({ where: { id: game.sessionId }, select: { id: true, date: true, autoStarted: true, objectiveId: true } })
  // 05/12 (user: « pourquoi ça a tagué session solo ? ça a été dans une session d'équipe »): a game played outside any
  // session sits in the off-session container (objectiveId '__review_only__', offSessionGames.ts), which is no session.
  if (session && session.objectiveId !== OFF_SESSION_OBJECTIVE_ID) {
    const list = await prisma.game.findMany({ where: { sessionId: session.id }, select: { id: true }, orderBy: { gameEndAt: 'asc' } })
    const i = list.findIndex((g) => g.id === gameId)
    if (i >= 0) solo = { sessionId: session.id, date: session.date.toISOString(), gameNumber: i + 1, games: list.length, auto: session.autoStarted }
  }
  const team = await teamSessionsOf(game.matchId).catch(() => [])
  return { solo, team }
}

export function registerRecordingContextHandlers(): void {
  validatedHandle('recording:session-context', z.tuple([idSchema]), (_e, gameId: string) => recordingSessionContext(gameId))
}
