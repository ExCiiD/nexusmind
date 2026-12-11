// Tells Supabase who the holder is after a hand-over (spec 5.4), through the Edge Function draft-holder. The worker
// holds no service key: it sends a dedicated secret AND the new holder's own JWT, and the function checks both.
export interface HolderSyncEnv {
  AUTH_MODE?: string
  SUPABASE_URL?: string
  DRAFT_HOLDER_SECRET?: string
}

export function buildHolderRequest(env: HolderSyncEnv, seriesId: string, holderUid: string, jwt: string | null | undefined): { url: string; init: RequestInit } | null {
  if (env.AUTH_MODE === 'test') return null // local test mode: nothing to call
  if (!env.SUPABASE_URL || !env.DRAFT_HOLDER_SECRET || !jwt) return null
  return {
    url: `${env.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/draft-holder`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}`, 'x-draft-holder-secret': env.DRAFT_HOLDER_SECRET },
      body: JSON.stringify({ seriesId, holderUid }),
    },
  }
}
