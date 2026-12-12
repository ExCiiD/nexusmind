/**
 * Tryouts, guest players, starters / subs and the team stats selection (29/11/2026, docs/contracts/tryouts.md).
 * The rights are checked server side (RLS and RPCs of 20261129200000_tryouts_guests_lineup): these handlers only
 * validate the shapes. The older trials:* handlers stay in collab.ipc.ts.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as tryouts from '../cloud/tryouts'
import { ROSTER_ROLES, TRIAL_STATUSES, type RosterRole } from '../../../src/lib/trials'

const uuid = z.string().uuid()
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const role = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
const status = z.enum(TRIAL_STATUSES as [string, ...string[]]) as z.ZodType<(typeof TRIAL_STATUSES)[number]>
const lineup = z.enum(['starter', 'sub']).nullable()
/** A Riot ID or an op.gg link (parsed by tryoutsLogic.parseGuestInput in the core). */
const riotInput = z.string().trim().min(3).max(300)
const platform = z.string().trim().min(2).max(5)

const guestInput = z.object({
  input: riotInput,
  platform: platform.nullable().optional(),
  displayName: z.string().trim().max(64).nullable().optional(),
  lane: role.nullable().optional(),
  lineup: lineup.optional(),
})
const guestPatch = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
  input: riotInput.optional(),
  platform: platform.optional(),
  lane: role.nullable().optional(),
  lineup: lineup.optional(),
})
const candidatePatch = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
  role: role.optional(),
  status: status.optional(),
  periodStart: dateOnly.nullable().optional(),
  periodEnd: dateOnly.nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  guestId: uuid.nullable().optional(),
})
const inviteInput = guestInput.extend({
  role,
  status: status.optional(),
  notes: z.string().max(4000).nullable().optional(),
  periodStart: dateOnly.nullable().optional(),
  periodEnd: dateOnly.nullable().optional(),
})
const compareRef = z.union([z.object({ kind: z.literal('trial'), candidateId: uuid }).strict(), z.object({ kind: z.literal('roster'), rosterId: uuid }).strict()])
const soloqOpts = z.object({ offset: z.number().int().min(0).max(1000).optional(), refresh: z.boolean().optional() }).strict().optional()
const lineupTarget = z.union([z.object({ userId: uuid }).strict(), z.object({ guestId: uuid }).strict()])
const statsKeys = z.array(z.string().min(1).max(120)).max(30).nullable()

export function registerTryoutsHandlers() {
  validatedHandle('trials:update', z.tuple([uuid, candidatePatch]), (_e, id, patch) => tryouts.trialsUpdate(id, patch))
  validatedHandle('trials:soloq-games', z.tuple([uuid, z.object({ offset: z.number().int().min(0).max(1000).optional(), refresh: z.boolean().optional() }).strict().optional()]),
    (_e, candidateId, opts) => tryouts.trialsSoloqGames(candidateId, opts ?? {}))
  validatedHandle('trials:team-stats', z.tuple([uuid]), (_e, candidateId) => tryouts.trialsTeamStats(candidateId))
  validatedHandle('trials:compare', z.tuple([uuid, z.array(compareRef).min(1).max(4), z.object({ from: z.number().finite(), to: z.number().finite() }).strict()]),
    (_e, groupId, players, window) => tryouts.trialsCompare(groupId, players, window))
  validatedHandle('roster:soloq-games', z.tuple([uuid, uuid, soloqOpts]), (_e, groupId, rosterId, opts) => tryouts.rosterSoloqGames(groupId, rosterId, opts ?? {}))
  validatedHandle('trials:invite', z.tuple([uuid, inviteInput]), (_e, groupId, input) => tryouts.trialsInvite(groupId, input))

  validatedHandle('roster:list', z.tuple([uuid]), (_e, groupId) => tryouts.rosterList(groupId))
  validatedHandle('roster:group-list', z.tuple([uuid]), (_e, groupId) => tryouts.groupRosterList(groupId))
  validatedHandle('roster:set-roles', z.tuple([uuid, lineupTarget, z.array(z.enum(ROSTER_ROLES as [RosterRole, ...RosterRole[]])).max(7)]),
    (_e, groupId, target, roles) => tryouts.rosterSetRoles(groupId, target, roles))
  validatedHandle('roster:set-lineup', z.tuple([uuid, lineupTarget, lineup]), (_e, groupId, target, value) => tryouts.rosterSetLineup(groupId, target, value))

  validatedHandle('guests:list', z.tuple([uuid]), (_e, groupId) => tryouts.guestsList(groupId))
  validatedHandle('guests:team-list', z.tuple([uuid]), (_e, groupId) => tryouts.teamGuestsList(groupId))
  validatedHandle('guests:add', z.tuple([uuid, guestInput]), (_e, groupId, input) => tryouts.guestAdd(groupId, input))
  validatedHandle('guests:update', z.tuple([uuid, guestPatch]), (_e, guestId, patch) => tryouts.guestUpdate(guestId, patch))
  validatedHandle('guests:remove', z.tuple([uuid]), (_e, guestId) => tryouts.guestRemove(guestId))
  validatedHandle('guests:confirm-merge', z.tuple([uuid, uuid]), (_e, guestId, userId) => tryouts.guestConfirmMerge(guestId, userId))
  validatedHandle('guests:undo-merge', z.tuple([uuid]), (_e, guestId) => tryouts.guestUndoMerge(guestId))
  validatedHandle('guests:resolve', z.tuple([uuid]), (_e, guestId) => tryouts.guestResolve(guestId))
  validatedHandle('guests:games', z.tuple([uuid]), (_e, groupId) => tryouts.guestGamesList(groupId))
  validatedHandle('guests:detect-games', z.tuple([uuid]), (_e, groupId) => tryouts.guestDetectGames(groupId))

  validatedHandle('stats-selection:get', z.tuple([uuid]), (_e, groupId) => tryouts.statsSelectionGet(groupId))
  validatedHandle('stats-selection:set', z.tuple([uuid, statsKeys]), (_e, groupId, keys) => tryouts.statsSelectionSet(groupId, keys))
}
