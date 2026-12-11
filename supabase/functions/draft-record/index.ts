// Supabase Edge Function: draft-record (Drafter Ascend, lot 6). WRITTEN, NOT DEPLOYED.
// The ascend-draft worker calls it when a series is filed in the journal of group A (the holder's « Ranger dans le
// journal », or the automatic filing 24 h after the last game, spec 5.8). The worker holds no service key: it sends
//   - x-draft-record-secret: a dedicated secret of 32 characters or more (DRAFT_RECORD_SECRET, here and in the worker),
//     compared in constant time.
// One action only: public.record_draft_series(seriesId, games), which validates every game, writes all of them or none,
// and refuses a second filing of the series. Rate limited. Deploy with verify_jwt = false (there is no user token here,
// the secret is the proof). The error text of the database is never sent back.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { RateLimiter, parseBody, secretMatches, statusOfRpcError } from './core.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const limiter = new RateLimiter()

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!secretMatches(req.headers.get('x-draft-record-secret'), Deno.env.get('DRAFT_RECORD_SECRET'))) return json(401, { error: 'unauthorized' })

  const body = parseBody(await req.text())
  if (!body) return json(400, { error: 'bad_request' })
  if (!limiter.allow(body.seriesId, Date.now())) return json(429, { error: 'rate_limited' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await admin.rpc('record_draft_series', { p_series: body.seriesId, p_games: body.games })
  if (error) return json(statusOfRpcError(error.message), { error: 'rejected' })
  return json(200, { ok: true, ...(data as Record<string, unknown> | null) })
})
