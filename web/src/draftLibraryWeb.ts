import { sb } from './supabase'
import * as core from '@/lib/draftLibraryCore'

/**
 * Drafter lot 7, web side: the answer library and the compositions of Draft Sim on the web's Supabase client, same core
 * as the desktop (electron/main/cloud/draftLibrary.ts). Spread into the web's window.api (web/src/api.ts).
 */
export const draftLibraryWebApi: core.DraftLibraryApi = {
  draftLibraryLoad: (groupId) => core.loadDraftLibrary(sb, groupId),
  draftThreatCreate: (groupId, champion) => core.createThreat(sb, groupId, champion),
  draftThreatSave: (id, patch, since) => core.saveThreat(sb, id, patch, since),
  draftThreatDelete: (id) => core.deleteThreat(sb, id),
  draftCompositionCreate: (groupId, input) => core.createComposition(sb, groupId, input),
  draftCompositionSave: (id, input, since) => core.saveComposition(sb, id, input, since),
  draftCompositionDelete: (id) => core.deleteComposition(sb, id),
}
