import { sb, currentUserId } from './supabase'
import { getTeamLabPeerDetection, loadTeamLab, reviewTeamLabDetection, setTeamLabPeerDetection } from '@/lib/teamMistakeLabCore'
import type { TeamMistakeLabApi } from '@/lib/teamMistakeLab'

/** 05/12/2026 · Team Mistake Lab on the web: reads only (the games are sent by each player's desktop app). */
export const teamMistakeLabWebApi: TeamMistakeLabApi = {
  teamLabLoad: async (groupId, days) => loadTeamLab(sb, groupId, days, await currentUserId().catch(() => null)),
  teamLabSync: async () => ({ sent: 0 }),
  // 11/12: corrections and the setting work from the web too (they are server calls).
  teamLabReview: (groupId, matchId, slug, t, v) => reviewTeamLabDetection(sb, groupId, matchId, slug, t, v),
  teamLabPeerGet: async () => getTeamLabPeerDetection(sb, await currentUserId().catch(() => null)),
  teamLabPeerSet: (allow) => setTeamLabPeerDetection(sb, allow),
}
