/**
 * 03/12/2026 · POV of the team session games (src/lib/sessionPovsCore.ts, migration 20261203160000_session_povs.sql).
 * The rights are checked by the RLS; these handlers only validate the shapes. Turning the consent on queues nothing by
 * itself: the next games of a session go up (youtubeAutoUpload.queueSessionPov).
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, requireSessionUserId } from '../cloud/supabase'
import * as core from '../../../src/lib/sessionPovsCore'

const uuid = z.string().uuid()

export function registerSessionPovsHandlers(): void {
  validatedHandle('povs:consent-get', z.tuple([uuid]), async (_e, groupId) => core.getPovConsent(getSupabase(), groupId, await requireSessionUserId()))
  validatedHandle('povs:consent-set', z.tuple([uuid, z.object({ enabled: z.boolean().optional(), audio: z.boolean().optional() }).strict()]),
    async (_e, groupId, patch) => core.setPovConsent(getSupabase(), groupId, await requireSessionUserId(), patch))
  validatedHandle('povs:session', z.tuple([uuid]), (_e, sessionId) => core.listSessionPovs(getSupabase(), sessionId))
  validatedHandle('povs:delete-mine', z.tuple([uuid]), async (_e, sessionGameId) => core.deleteMyPov(getSupabase(), await requireSessionUserId(), sessionGameId))
}
