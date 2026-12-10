// Supabase Edge Function: team-rofl-purge (Cyber RF4, 10/12/2026; migrations 20261210234600 and 20261210234700).
// Called once a day by pg_cron through pg_net (private.call_team_rofl_purge), with the shared secret in x-purge-secret.
// Deletes the team .rofl replays older than 30 days or of a past patch, the files whose row is gone (deleted game,
// session or group) and the rows whose file never arrived. Files through the Storage API first, then the rows.
// Deployed with verify_jwt = false (no user calls it); the secret is TEAM_ROFL_PURGE_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { currentPatchOf, purgePlan, secretMatches, type PurgeCandidate } from './purgeCore.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!secretMatches(req.headers.get('x-purge-secret'), Deno.env.get('TEAM_ROFL_PURGE_SECRET'))) return json(401, { error: 'unauthorized' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // The current patch from Data Dragon (public, no key). Unknown → only the age and orphan rules apply.
  let patch: string | null = null
  try {
    const res = await fetch('https://ddragon.leagueoflegends.com/api/versions.json', { signal: AbortSignal.timeout(10_000) })
    if (res.ok) patch = currentPatchOf(await res.json())
  } catch { /* age and orphans only */ }

  const { data, error } = await admin.rpc('team_rofl_purge_candidates', { p_current_patch: patch })
  if (error) return json(500, { error: 'candidates_failed' })
  const { fileBatches, rowIds } = purgePlan((data ?? []) as PurgeCandidate[])

  let files = 0
  for (const batch of fileBatches) {
    const { data: removed, error: rmErr } = await admin.storage.from('team-rofls').remove(batch)
    if (rmErr) return json(500, { error: 'storage_remove_failed', files })
    files += removed?.length ?? 0
  }
  let rows = 0
  for (let i = 0; i < rowIds.length; i += 100) {
    const { count, error: delErr } = await admin.from('team_session_rofls').delete({ count: 'exact' }).in('session_game_id', rowIds.slice(i, i + 100))
    if (delErr) return json(500, { error: 'rows_delete_failed', files, rows })
    rows += count ?? 0
  }
  return json(200, { patch, files, rows })
})
