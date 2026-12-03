/**
 * 03/12/2026 · POV of the team session games (piste 1 of docs/prod/RAPPORT_REPLAYS_COACH_03-12.md, migration
 * 20261203160000_session_povs.sql): which team session games a recording belongs to, among the groups where the player
 * publishes their POV, and the publication of the link once the video is on YouTube. Never throws.
 */
import { getPrisma } from './database'
import { getSessionUserId, getSupabase, isCloudConfigured } from './cloud/supabase'
import { myPovGroups, publishPov, sessionGamesOfMatch, youtubeIdOf } from '../../src/lib/sessionPovsCore'

export interface SessionPovTargets {
  /** audio: that group's choice ('none': no video with sound is linked there, Cyber PV3). */
  sessionGames: Array<{ sessionGameId: string; groupId: string; audio: 'all' | 'none' }>
  /** 'none' as soon as one of these groups asked for no sound (the stricter choice wins). */
  audio: 'all' | 'none'
}

/**
 * The recording's match, then its team session games in the groups where I publish my POV; null when none. Throws when
 * they could not be read (the upload queue then waits instead of dropping the item, Cyber PV4).
 */
export async function readSessionPovTargets(recordingId: string): Promise<SessionPovTargets | null> {
  if (!isCloudConfigured()) return null
  const me = await getSessionUserId()
  if (!me) return null
  const prisma = getPrisma()
  const rec = await prisma.recording.findUnique({ where: { id: recordingId }, select: { gameId: true } })
  const game = rec?.gameId ? await prisma.game.findUnique({ where: { id: rec.gameId }, select: { matchId: true } }) : null
  if (!game?.matchId) return null
  const sb = getSupabase()
  const [games, consents] = await Promise.all([sessionGamesOfMatch(sb, game.matchId), myPovGroups(sb, me)])
  const sessionGames = games
    .filter((g) => consents.get(g.groupId)?.enabled)
    .map((g) => ({ ...g, audio: consents.get(g.groupId)?.audio === false ? 'none' as const : 'all' as const }))
  if (sessionGames.length === 0) return null
  const audio = sessionGames.every((g) => g.audio === 'all') ? 'all' : 'none'
  return { sessionGames, audio }
}

/** readSessionPovTargets, null when they could not be read. */
export async function sessionPovTargets(recordingId: string): Promise<SessionPovTargets | null> {
  try {
    return await readSessionPovTargets(recordingId)
  } catch (err) {
    console.warn('[pov] targets not read:', (err as Error)?.message)
    return null
  }
}

/** The recording's offset from the game clock, when it is plausible (eventSync's 10 min window). */
async function offsetOf(recordingId: string): Promise<number | null> {
  const rec = await getPrisma().recording.findUnique({ where: { id: recordingId }, select: { startOffsetSec: true } })
  const o = rec?.startOffsetSec
  return typeof o === 'number' && Number.isFinite(o) && Math.abs(o) <= 600 ? o : null
}

/**
 * The video is on YouTube: its link is published on every team session game of this recording where I still publish my
 * POV (consent read again now: it may have been turned off during the upload). `withAudio`: the sound was kept (true
 * when unknown, as for a video uploaded before); a video with sound is never linked in a group that asked for none
 * (Cyber PV3).
 */
export async function publishSessionPovs(recordingId: string, videoUrl: string, withAudio: boolean): Promise<number> {
  const videoId = youtubeIdOf(videoUrl)
  const me = await getSessionUserId()
  if (!videoId || !me) return 0
  const targets = await sessionPovTargets(recordingId)
  if (!targets) return 0
  const offset = await offsetOf(recordingId).catch(() => null)
  let published = 0
  for (const g of targets.sessionGames) {
    if (withAudio && g.audio === 'none') continue
    try {
      await publishPov(getSupabase(), me, { sessionGameId: g.sessionGameId, youtubeVideoId: videoId, videoOffsetSec: offset, withAudio })
      published++
    } catch (err) {
      console.warn('[pov] not published:', (err as Error)?.message)
    }
  }
  return published
}
