/**
 * The team copy of a game the app read itself (League client, or a .rofl imported in Scrim stats): the team session
 * games of this match whose body is still empty get it. Never throws.
 */
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { setOurTeamId } from '../../src/lib/teamSessionsCore'

/** This PC's recording of a match, queued as a session POV when a group asks for it (youtubeAutoUpload). Never throws. */
async function queuePovOfMatch(matchId: string): Promise<void> {
  try {
    const { getPrisma } = await import('./database')
    const game = await getPrisma().game.findUnique({ where: { matchId }, select: { id: true } })
    const rec = game ? await getPrisma().recording.findUnique({ where: { gameId: game.id }, select: { id: true } }) : null
    if (!rec) return
    const { queueSessionPov } = await import('./youtubeAutoUpload')
    await queueSessionPov(rec.id)
  } catch { /* the POV is only a convenience */ }
}

/** Fills the empty team session games of this match; returns how many were filled. */
export async function uploadTeamMatchJson(matchId: string, match: unknown, selfTeamId?: 100 | 200): Promise<number> {
  if (!isCloudConfigured()) return 0
  let filled = 0
  try {
    const sb = getSupabase()
    const { data, error } = await sb.from('team_session_games').select('id').eq('match_id', matchId).is('match_json', null)
    if (error || !data?.length) return 0
    for (const row of data as Array<{ id: string }>) {
      // Cyber L1: the update itself re-checks that the row is still empty (a teammate may have filled it meanwhile).
      const { data: updated, error: upErr } = await sb.from('team_session_games')
        .update({ match_json: match, status: 'fetched' }).eq('id', row.id).is('match_json', null).select('id')
      if (upErr) { console.warn('[main] team match upload failed:', upErr.message); continue }
      if (!updated?.length) continue
      filled++
      // The uploader played in this team game: its side is ours (the client's raw puuids rarely match the roster).
      if (selfTeamId) await setOurTeamId(sb, row.id, selfTeamId).catch(() => {})
    }
    console.log(`[main] data of ${matchId} uploaded to ${filled} team game(s)`)
    // 03/12: the session game exists now: this PC's recording of it may go up as the player's POV.
    if (filled > 0) void queuePovOfMatch(matchId)
    // 06/12: the weekly MVP counts team session games: the live race is computed again and published to the group.
    if (filled > 0) void import('./weeklyAwards').then((m) => m.refreshAwardsAfterTeamGame()).catch(() => {})
  } catch (err) {
    console.warn('[main] uploadTeamMatchJson failed:', (err as Error)?.message)
  }
  return filled
}
