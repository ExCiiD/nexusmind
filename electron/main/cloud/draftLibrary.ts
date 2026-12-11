/**
 * Drafter lot 7, desktop side: the answer library and the compositions of Draft Sim (src/lib/draftLibraryCore.ts) on the
 * signed-in user's own Supabase client. Rights are the database's (draft_answers, draft_compositions policies).
 */
import { getSupabase } from './supabase'
import * as core from '../../../src/lib/draftLibraryCore'
import type { DraftAnswer, DraftCompositionInput } from '../../../src/lib/draftLibraryCore'

export const draftLibraryLoad = (groupId: string) => core.loadDraftLibrary(getSupabase(), groupId)
export const draftThreatCreate = (groupId: string, champion: string) => core.createThreat(getSupabase(), groupId, champion)
export const draftThreatSave = (id: string, patch: { answers: DraftAnswer[]; note: string | null }, since: string) => core.saveThreat(getSupabase(), id, patch, since)
export const draftThreatDelete = (id: string) => core.deleteThreat(getSupabase(), id)
export const draftCompositionCreate = (groupId: string, input: DraftCompositionInput) => core.createComposition(getSupabase(), groupId, input)
export const draftCompositionSave = (id: string, input: DraftCompositionInput, since: string) => core.saveComposition(getSupabase(), id, input, since)
export const draftCompositionDelete = (id: string) => core.deleteComposition(getSupabase(), id)
