/**
 * A player's profile stats on Supabase (20261207190000_player_competitive_profile.sql), the same call for the desktop's
 * main process (electron/main/ipc/playerProfile.ipc.ts) and the web (web/src/playerProfileWeb.ts). The rules are in
 * playerProfileStatsCore.ts. A missing function (migration not applied) reads as « not ready » (null).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { notReady } from './tournamentsCore'
import { parseProfile, type CompetitiveProfile } from './playerProfileStatsCore'

export interface PlayerProfileApi {
  /** A player's tournaments and scrims (their figures only). Errors: FORBIDDEN (not their mate, profile not public).
   *  null while the server has not the function. */
  playerCompetitiveProfile: (userId: string) => Promise<CompetitiveProfile | null>
}

export async function competitiveProfile(sb: SupabaseClient, userId: string): Promise<CompetitiveProfile | null> {
  const { data, error } = await sb.rpc('get_player_competitive_profile', { p_user: userId })
  if (notReady(error)) return null
  if (error) {
    if (error.code === '42501' || error.message?.includes('FORBIDDEN')) throw new Error('FORBIDDEN')
    throw new Error(error.message || 'get player competitive profile')
  }
  return parseProfile(data)
}
