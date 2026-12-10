import { sb } from './supabase'
import * as core from '@/lib/reviewDismissalsCore'

/**
 * « À revoir » : retirer un faux moment, web side (same core as electron/main/ipc/reviewDismissals.ipc.ts).
 * Spread into the web's window.api (web/src/api.ts).
 */
export const reviewDismissalsWebApi = {
  reviewDismissedKeys: (groupId: string) => core.listDismissedKeys(sb, groupId),
  reviewDismissMoment: (input: core.DismissInput) => core.dismissMoment(sb, input),
  reviewDismissUndo: (id: string) => core.undoDismissal(sb, id),
  reviewDismissRestore: (id: string) => core.restoreDismissal(sb, id),
}
