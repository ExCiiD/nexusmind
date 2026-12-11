import { sb, currentUserId } from './supabase'
import * as data from '@/lib/draftPrepData'
import type { DraftPrepApi } from '@/lib/draftPrep'

/**
 * Drafter lot 11, web side: the preparations of Draft Sim on the web's Supabase client, same module as the desktop
 * (electron/main/cloud/draftPrep.ts). Spread into the web's window.api (web/src/api.ts).
 */
export const draftPrepWebApi: DraftPrepApi = {
  draftPrepList: (groupId) => data.listPreps(sb, groupId),
  draftPrepCreate: (groupId, input) => data.createPrep(sb, groupId, input),
  draftPrepUpdate: (id, input, expected) => data.updatePrep(sb, id, input, expected),
  draftPrepSetActive: (id, active) => data.setPrepActive(sb, id, active),
  draftPrepDelete: (id) => data.deletePrep(sb, id),
  draftPrepSuggestions: (groupId) => data.listSuggestions(sb, groupId),
  draftPrepSuggest: async (groupId, prepId, input) => data.suggest(sb, groupId, prepId, await currentUserId(), input),
  draftPrepKeepSuggestion: (id) => data.keepSuggestion(sb, id),
  draftPrepDropSuggestion: (id) => data.dropSuggestion(sb, id),
  draftPrepEvents: (groupId) => data.listPrepEvents(sb, groupId),
}
