import { sb, currentUserId } from './supabase'
import * as core from '@/lib/teamEvalCore'
import type { TeamEvalApi } from '@/lib/teamEval'

/** Team-play grid and player evaluations on the web (12/12): the same core as the desktop (electron/main/cloud/teamEval.ts). */
export const teamEvalWebApi: TeamEvalApi = {
  teamGridGet: (groupId) => core.getTeamGrid(sb, groupId),
  teamGridSave: (groupId, grid) => core.saveTeamGrid(sb, groupId, grid),
  playerEvalsList: (groupId, ids) => core.listPlayerEvals(sb, groupId, ids),
  playerEvalCreate: (groupId, input) => core.createPlayerEval(sb, groupId, input),
  playerEvalUpdate: (roundId, patch) => core.updatePlayerEval(sb, roundId, patch),
  playerEvalScoresSet: (roundId, scores) => core.setPlayerEvalScores(sb, roundId, scores),
  playerEvalDelete: (roundId) => core.deletePlayerEval(sb, roundId),
  myTeamEvals: async (groupId) => core.myTeamEvals(sb, groupId, await currentUserId()),
}
