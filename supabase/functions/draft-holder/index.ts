// Supabase Edge Function: draft-holder (Drafter Ascend, lot 2 follow-up). WRITTEN, NOT DEPLOYED.
// The ascend-draft worker calls it after a hand-over of the draft (spec 5.4) so the series row says who holds it now.
// The worker holds no service key: it sends
//   - x-draft-holder-secret: a dedicated secret of 32 characters or more (DRAFT_HOLDER_SECRET, here and in the worker),
//     compared in constant time,
//   - Authorization: Bearer <JWT of the person who becomes holder>, whose sub must be the holderUid of the body.
// One action only: public.set_draft_holder(seriesId, holderUid), which itself checks that the series is open and that
// the person is a confirmed member of team A. Rate limited. Deploy with verify_jwt = false (the platform's own JWT
// check expects a user token for this project, here the secret is the first proof and the JWT the second).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { RateLimiter, bearerOf, parseBody, secretMatches, statusOfRpcError, subMatches } from './core.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const limiter = new RateLimiter()

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!secretMatches(req.headers.get('x-draft-holder-secret'), Deno.env.get('DRAFT_HOLDER_SECRET'))) return json(401, { error: 'unauthorized' })

  const body = parseBody(await req.text())
  if (!body) return json(400, { error: 'bad_request' })
  const jwt = bearerOf(req.headers.get('authorization'))
  if (!jwt) return json(401, { error: 'unauthorized' })
  if (!limiter.allow(body.seriesId, Date.now())) return json(429, { error: 'rate_limited' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  // The JWT is verified by Supabase Auth (signature and expiry), then its owner must be the new holder.
  const { data, error: authErr } = await admin.auth.getUser(jwt)
  if (authErr || !subMatches(data.user?.id, body.holderUid)) return json(403, { error: 'forbidden' })

  const { error } = await admin.rpc('set_draft_holder', { p_series: body.seriesId, p_holder: body.holderUid })
  if (error) return json(statusOfRpcError(error.message), { error: 'rejected' })
  return json(200, { ok: true })
})
