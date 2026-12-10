import { sb, currentUserId } from './supabase'
import { loadTeamLab } from '@/lib/teamMistakeLabCore'
import type { TeamMistakeLabApi } from '@/lib/teamMistakeLab'

/** 05/12/2026 · Team Mistake Lab on the web: reads only (the games are sent by each player's desktop app). */
export const teamMistakeLabWebApi: TeamMistakeLabApi = {
  teamLabLoad: async (groupId, days) => loadTeamLab(sb, groupId, days, await currentUserId().catch(() => null)),
  teamLabSync: async () => ({ sent: 0 }),
}
