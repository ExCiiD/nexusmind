/**
 * 05/12 (DECISIONS « Demandes de POV et de review », migration 20261205170000): the YouTube video of one of my games is
 * shared with my staff (public.game_vod_links: they read it only while my « share my reviews » consent is on for their
 * group), so the coach's diagnostics show it and their POV request of that game closes by itself. Only the video's
 * 11-character id and the match id leave this PC. Best effort, never throws; silent before the migration.
 */
import { getPrisma } from './database'
import { getSessionUserId, getSupabase, isCloudConfigured } from './cloud/supabase'
import { publishGameVodLink } from '../../src/lib/teamOpsCore'
import { youtubeIdOf } from '../../src/lib/taskRequestsCore'

/** Shares one recording's video when it is on YouTube and its game is known. */
export async function shareRecordingVod(recordingId: string): Promise<boolean> {
  try {
    if (!isCloudConfigured()) return false
    const uid = await getSessionUserId()
    if (!uid) return false
    const rec = await getPrisma().recording.findUnique({ where: { id: recordingId }, select: { youtubeUrl: true, game: { select: { matchId: true } } } })
    const videoId = youtubeIdOf(rec?.youtubeUrl)
    const matchId = rec?.game?.matchId
    if (!videoId || !matchId || !/^[A-Z0-9]{2,6}_[0-9]{4,20}$/.test(matchId)) return false
    return await publishGameVodLink(getSupabase(), uid, { matchId, youtubeVideoId: videoId, videoOffsetSec: null })
  } catch {
    return false
  }
}

/** At start: the games already on YouTube (the 60 most recent), so the coach sees the videos uploaded before. */
export async function shareExistingVods(): Promise<number> {
  try {
    if (!isCloudConfigured() || !(await getSessionUserId())) return 0
    const recs = await getPrisma().recording.findMany({
      where: { youtubeUrl: { not: null }, gameId: { not: null } }, select: { id: true }, orderBy: { createdAt: 'desc' }, take: 60,
    })
    let n = 0
    for (const r of recs) if (await shareRecordingVod(r.id)) n++
    return n
  } catch {
    return 0
  }
}
