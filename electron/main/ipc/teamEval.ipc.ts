/**
 * Team-play grid and player evaluations (12/12). The rights are checked server side (RLS of
 * 20261220100000_team_eval_grid_player_evals): these handlers only validate the shapes.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as teamEval from '../cloud/teamEval'

const uuid = z.string().uuid()
const lane = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
const familyKey = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/)
const criterionKey = z.string().regex(/^[a-z][a-z0-9_]{1,31}\.[a-z0-9_]{1,32}$/)
const label = z.string().trim().min(1).max(80)
const grid = z.object({
  custom: z.boolean(),
  families: z.array(z.object({ key: familyKey, label: z.string().trim().min(1).max(40), position: z.number().int().min(0).max(999), archived: z.boolean() }).strict()).max(12),
  criteria: z.array(z.object({
    key: criterionKey, family: familyKey, label,
    laneLabels: z.record(lane, label).nullable(),
    lanes: z.array(lane).min(1).max(5).nullable(),
    position: z.number().int().min(0).max(999), archived: z.boolean(),
  }).strict()).max(60),
}).strict()
const score = z.object({ criterion: criterionKey, score: z.number().int().min(1).max(5), note: z.string().max(500).nullable() }).strict()
const newRound = z.object({ playerId: uuid, lane: lane.nullable(), visible: z.boolean(), note: z.string().max(1000).nullable(), scores: z.array(score).max(80) }).strict()
const patch = z.object({ visible: z.boolean().optional(), note: z.string().max(1000).nullable().optional(), lane: lane.nullable().optional() }).strict()

export function registerTeamEvalHandlers(): void {
  validatedHandle('team-grid:get', z.tuple([uuid]), (_e, groupId) => teamEval.teamGridGet(groupId))
  validatedHandle('team-grid:save', z.tuple([uuid, grid]), (_e, groupId, g) => teamEval.teamGridSave(groupId, g))
  validatedHandle('player-evals:list', z.tuple([uuid, z.array(uuid).min(1).max(50)]), (_e, groupId, ids) => teamEval.playerEvalsList(groupId, ids))
  validatedHandle('player-evals:create', z.tuple([uuid, newRound]), (_e, groupId, input) => teamEval.playerEvalCreate(groupId, input))
  validatedHandle('player-evals:update', z.tuple([uuid, patch]), (_e, roundId, p) => teamEval.playerEvalUpdate(roundId, p))
  validatedHandle('player-evals:scores', z.tuple([uuid, z.array(score).max(80)]), (_e, roundId, s) => teamEval.playerEvalScoresSet(roundId, s))
  validatedHandle('player-evals:delete', z.tuple([uuid]), (_e, roundId) => teamEval.playerEvalDelete(roundId))
  validatedHandle('player-evals:mine', z.tuple([uuid]), (_e, groupId) => teamEval.myTeamEvals(groupId))
}
