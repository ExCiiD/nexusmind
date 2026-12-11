/**
 * Drafter lot 11, desktop side: the preparations of Draft Sim (src/lib/draftPrepData.ts) on the signed-in user's own
 * Supabase client. Rights are the database's (draft_preps, draft_prep_suggestions policies, keep_prep_suggestion).
 */
import { getSupabase, requireSessionUserId } from './supabase'
import * as data from '../../../src/lib/draftPrepData'
import type { DraftPrepInput, PrepSuggestionInput } from '../../../src/lib/draftPrep'

export const draftPrepList = (groupId: string) => data.listPreps(getSupabase(), groupId)
export const draftPrepCreate = (groupId: string, input: DraftPrepInput) => data.createPrep(getSupabase(), groupId, input)
export const draftPrepUpdate = (id: string, input: DraftPrepInput, expected: string) => data.updatePrep(getSupabase(), id, input, expected)
export const draftPrepSetActive = (id: string, active: boolean) => data.setPrepActive(getSupabase(), id, active)
export const draftPrepDelete = (id: string) => data.deletePrep(getSupabase(), id)
export const draftPrepSuggestions = (groupId: string) => data.listSuggestions(getSupabase(), groupId)
export const draftPrepSuggest = async (groupId: string, prepId: string, input: PrepSuggestionInput) =>
  data.suggest(getSupabase(), groupId, prepId, await requireSessionUserId(), input)
export const draftPrepKeepSuggestion = (id: string) => data.keepSuggestion(getSupabase(), id)
export const draftPrepDropSuggestion = (id: string) => data.dropSuggestion(getSupabase(), id)
export const draftPrepEvents = (groupId: string) => data.listPrepEvents(getSupabase(), groupId)
