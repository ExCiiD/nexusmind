// Files a finished series in the journal of group A (lot 6), through the Edge Function draft-record. The worker holds no
// service key: it sends a dedicated secret (DRAFT_RECORD_SECRET, 32 characters or more, here and in the function), and
// the function calls public.record_draft_series with its own service role. The database refuses a second filing.
import type { RecordPayload } from './record'

export interface RecordSyncEnv {
  AUTH_MODE?: string
  SUPABASE_URL?: string
  DRAFT_RECORD_SECRET?: string
}

export type RecordRequest =
  | { kind: 'call'; url: string; init: RequestInit }
  /** local test mode: nothing to call, the room files it in its own state only */
  | { kind: 'skip' }
  /** real mode without the address or the secret: a failure, never a silent success */
  | { kind: 'misconfigured' }

export function buildRecordRequest(env: RecordSyncEnv, payload: RecordPayload): RecordRequest {
  if (env.AUTH_MODE === 'test') return { kind: 'skip' }
  if (!env.SUPABASE_URL || !env.DRAFT_RECORD_SECRET || env.DRAFT_RECORD_SECRET.length < 32) return { kind: 'misconfigured' }
  return {
    kind: 'call',
    url: `${env.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/draft-record`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-draft-record-secret': env.DRAFT_RECORD_SECRET },
      body: JSON.stringify(payload),
    },
  }
}

/** The Edge Function's answer: 200 filed, 409 already filed (also a success), anything else a failure. */
export const recordSucceeded = (status: number): boolean => status === 200 || status === 409
