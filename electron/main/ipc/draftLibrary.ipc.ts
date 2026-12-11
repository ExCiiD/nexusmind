/**
 * Drafter lot 7 (src/lib/draftLibraryCore.ts DraftLibraryApi): the answer library and the compositions of Draft Sim.
 * Every input is checked with zod before it reaches Supabase, with the database's bounds. The database checks every
 * rule again (validators of 20261216000000_draft_answers.sql) and decides the rights (members read, staff write).
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as lib from '../cloud/draftLibrary'

const uuid = z.string().uuid()
const champion = z.string().regex(/^[A-Za-z0-9]{1,32}$/)
const note = z.string().max(200).nullable().optional()
const since = z.string().min(1).max(64)
const synergy = z.object({ champion, note }).strict()
const answer = z.object({ champion, kind: z.enum(['counter', 'ban', 'neutralize']), note, synergies: z.array(synergy).max(5) }).strict()
const threatPatch = z.object({ answers: z.array(answer).max(8), note: z.string().max(200).nullable() }).strict()
const pick = z.object({ champion, kind: z.enum(['flex', 'situational']), links: z.array(champion).max(8) }).strict()
const laneEntry = pick.extend({
  lane: z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']), irreplaceable: z.boolean(), alternatives: z.array(pick).max(4),
}).strict()
const championNote = z.object({ champion, note }).strict()
const compInput = z.object({
  opponentKey: z.string().trim().min(1).max(80).nullable(),
  name: z.string().trim().min(1).max(60),
  note: z.string().max(200).nullable(),
  active: z.boolean(),
  position: z.number().int().min(0).max(999),
  champions: z.array(laneEntry).length(5),
  priorityBans: z.array(championNote).max(5),
  threats: z.array(championNote).max(6),
}).strict()

export function registerDraftLibraryHandlers() {
  validatedHandle('draft-library:load', z.tuple([uuid]), (_e, groupId) => lib.draftLibraryLoad(groupId))
  validatedHandle('draft-library:threat-create', z.tuple([uuid, champion]), (_e, groupId, c) => lib.draftThreatCreate(groupId, c))
  validatedHandle('draft-library:threat-save', z.tuple([uuid, threatPatch, since]), (_e, id, patch, s) => lib.draftThreatSave(id, patch, s))
  validatedHandle('draft-library:threat-delete', z.tuple([uuid]), (_e, id) => lib.draftThreatDelete(id))
  validatedHandle('draft-library:comp-create', z.tuple([uuid, compInput]), (_e, groupId, input) => lib.draftCompositionCreate(groupId, input))
  validatedHandle('draft-library:comp-save', z.tuple([uuid, compInput, since]), (_e, id, input, s) => lib.draftCompositionSave(id, input, s))
  validatedHandle('draft-library:comp-delete', z.tuple([uuid]), (_e, id) => lib.draftCompositionDelete(id))
}
