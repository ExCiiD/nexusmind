import { sb } from './supabase'
import * as data from '@/lib/playerProfileData'
import type { PlayerProfileApi } from '@/lib/playerProfileData'

/** A player's profile stats on the web, the same data layer as the desktop (electron/main/ipc/playerProfile.ipc.ts). */
export const playerProfileWebApi: PlayerProfileApi = {
  playerCompetitiveProfile: (userId) => data.competitiveProfile(sb, userId),
}
