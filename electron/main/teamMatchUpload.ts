/**
 * The team copy of a game the app read itself (League client, or a .rofl imported in Scrim stats): the team session
 * games of this match whose body is still empty get it. Never throws.
 */
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { setOurTeamId } from '../../src/lib/teamSessionsCore'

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
  } catch (err) {
    console.warn('[main] uploadTeamMatchJson failed:', (err as Error)?.message)
  }
  return filled
}
