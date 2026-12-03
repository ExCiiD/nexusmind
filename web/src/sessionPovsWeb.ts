import { sb, currentUserId } from './supabase'
import * as core from '@/lib/sessionPovsCore'
import type { SessionPovsApi } from '@/lib/sessionPovs'

/** 03/12/2026 · POV of the team session games on the web: the same core as the desktop (electron/main/ipc/sessionPovs.ipc.ts). */
export const sessionPovsWebApi: SessionPovsApi = {
  povConsentGet: async (groupId) => core.getPovConsent(sb, groupId, await currentUserId()),
  povConsentSet: async (groupId, patch) => core.setPovConsent(sb, groupId, await currentUserId(), patch),
  povsOfSession: (sessionId) => core.listSessionPovs(sb, sessionId),
  povDeleteMine: async (sessionGameId) => core.deleteMyPov(sb, await currentUserId(), sessionGameId),
}
