/**
 * Drafter lot 11 (src/lib/draftPrep.ts DraftPrepApi): the preparations of Draft Sim. Every input is checked with zod
 * before it reaches Supabase, with the database's bounds. The database checks every rule again (validators of
 * 20261217000000_draft_preps.sql) and decides the rights (members read and propose, staff write and keep).
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as prep from '../cloud/draftPrep'

const uuid = z.string().uuid()
const champion = z.string().regex(/^[A-Za-z0-9]{1,32}$/)
const lane = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
const planId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)
const freeList = z.enum(['our_picks', 'their_picks', 'our_bans', 'their_bans'])
const action = z.object({ step: z.number().int().min(0).max(19), kind: z.enum(['ban', 'pick']), team: z.enum(['us', 'them']), champion: champion.nullable() }).strict()
const pickSlot = z.object({ champion, lane: lane.nullable().optional() }).strict().nullable()
const scenario = z.object({
  id: planId,
  name: z.string().trim().min(1).max(60),
  note: z.string().max(200).nullable().optional(),
  side: z.enum(['blue', 'red', 'any']),
  mode: z.enum(['simulation', 'free']),
  actions: z.array(action).length(20).optional(),
  our_picks: z.array(pickSlot).max(5).optional(),
  their_picks: z.array(pickSlot).max(5).optional(),
  our_bans: z.array(champion.nullable()).max(5).optional(),
  their_bans: z.array(champion.nullable()).max(5).optional(),
}).strict()
const threat = z.object({ champion, role: lane.nullable().optional(), priority: z.union([z.literal(1), z.literal(2), z.literal(3)]), note: z.string().max(200).nullable().optional() }).strict()
const planSwitch = z.object({
  at: z.object({ team: z.literal('them'), kind: z.literal('pick'), index: z.number().int().min(1).max(5) }).strict(),
  cases: z.array(z.object({ champion, scenario_id: planId }).strict()).min(1).max(8),
  otherwise: planId.nullable().optional(),
}).strict()
const prepInput = z.object({
  name: z.string().trim().min(1).max(80),
  note: z.string().max(4000).nullable(),
  opponentKey: z.string().trim().min(1).max(80).nullable(),
  opponentName: z.string().trim().max(80).nullable(),
  eventId: uuid.nullable(),
  active: z.boolean(),
  threats: z.array(threat).max(10),
  scenarios: z.array(scenario).max(8),
  switch: planSwitch.nullable(),
}).strict()
const suggestion = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pick'), payload: z.union([
    z.object({ scenario_id: planId, step: z.number().int().min(0).max(19), champion }).strict(),
    z.object({ scenario_id: planId, list: freeList, index: z.number().int().min(0).max(4), champion }).strict(),
  ]) }).strict(),
  z.object({ kind: z.literal('scenario'), payload: z.object({ scenario }).strict() }).strict(),
  z.object({ kind: z.literal('threat'), payload: threat }).strict(),
])
const since = z.string().min(1).max(64)

export function registerDraftPrepHandlers() {
  validatedHandle('draft-prep:list', z.tuple([uuid]), (_e, groupId) => prep.draftPrepList(groupId))
  validatedHandle('draft-prep:create', z.tuple([uuid, prepInput]), (_e, groupId, input) => prep.draftPrepCreate(groupId, input as never))
  validatedHandle('draft-prep:update', z.tuple([uuid, prepInput, since]), (_e, id, input, s) => prep.draftPrepUpdate(id, input as never, s))
  validatedHandle('draft-prep:set-active', z.tuple([uuid, z.boolean()]), (_e, id, active) => prep.draftPrepSetActive(id, active))
  validatedHandle('draft-prep:delete', z.tuple([uuid]), (_e, id) => prep.draftPrepDelete(id))
  validatedHandle('draft-prep:suggestions', z.tuple([uuid]), (_e, groupId) => prep.draftPrepSuggestions(groupId))
  validatedHandle('draft-prep:suggest', z.tuple([uuid, uuid, suggestion]), (_e, groupId, prepId, input) => prep.draftPrepSuggest(groupId, prepId, input as never))
  validatedHandle('draft-prep:keep', z.tuple([uuid]), (_e, id) => prep.draftPrepKeepSuggestion(id))
  validatedHandle('draft-prep:drop', z.tuple([uuid]), (_e, id) => prep.draftPrepDropSuggestion(id))
  validatedHandle('draft-prep:events', z.tuple([uuid]), (_e, groupId) => prep.draftPrepEvents(groupId))
}
