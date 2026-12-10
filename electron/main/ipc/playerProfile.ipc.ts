/**
 * A player's profile stats (07/12/2026, src/lib/playerProfileData.ts). Who may read them is the server's
 * (get_player_competitive_profile); this handler validates the shape, then calls the shared data layer, the same call
 * as the web.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase } from '../cloud/supabase'
import * as data from '../../../src/lib/playerProfileData'

export function registerPlayerProfileHandlers(): void {
  validatedHandle('player-profile:competitive', z.tuple([z.string().uuid()]), (_e, userId) => data.competitiveProfile(getSupabase(), userId))
}
