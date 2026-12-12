/**
 * Team-play grid and player evaluations on the desktop (12/12, docs/notes/eval-joueurs/): the shared core
 * (src/lib/teamEvalCore.ts), the same calls as the web. The rights are the server's (RLS of 20261220100000).
 */
import { getSupabase, requireSessionUserId } from './supabase'
import * as core from '../../../src/lib/teamEvalCore'
import type { EvalScore, NewEvalRound, TeamGrid } from '../../../src/lib/teamEval'
import type { TrialRole } from '../../../src/lib/trials'

export const teamGridGet = (groupId: string) => core.getTeamGrid(getSupabase(), groupId)
export const teamGridSave = (groupId: string, grid: TeamGrid) => core.saveTeamGrid(getSupabase(), groupId, grid)
export const playerEvalsList = (groupId: string, playerIds: string[]) => core.listPlayerEvals(getSupabase(), groupId, playerIds)
export const playerEvalCreate = (groupId: string, input: NewEvalRound) => core.createPlayerEval(getSupabase(), groupId, input)
export const playerEvalUpdate = (roundId: string, patch: { visible?: boolean; note?: string | null; lane?: TrialRole | null }) => core.updatePlayerEval(getSupabase(), roundId, patch)
export const playerEvalScoresSet = (roundId: string, scores: EvalScore[]) => core.setPlayerEvalScores(getSupabase(), roundId, scores)
export const playerEvalDelete = (roundId: string) => core.deletePlayerEval(getSupabase(), roundId)
export const myTeamEvals = async (groupId: string) => core.myTeamEvals(getSupabase(), groupId, await requireSessionUserId())
