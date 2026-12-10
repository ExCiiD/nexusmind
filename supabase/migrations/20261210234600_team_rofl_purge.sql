-- Server purge of the team .rofl replays (Cyber RF4, 10/12/2026; table and bucket: 20261210234500_team_session_rofls.sql).
-- WRITTEN, NOT APPLIED. Re-runnable. Rollback: supabase/rollback/20261210234600_rollback.sql.
--
-- The apps already delete a replay once a newer client is seen; this makes the 30 days a server promise (privacy
-- policy) whoever opens the app, and cleans what no app can reach any more:
--   - a replay older than 30 days;
--   - a replay of a past patch (current patch passed by the Edge Function, read from Data Dragon's versions list);
--   - a file without its row (its game, session or group was deleted: the rows cascade, the files stay) after 1 h;
--   - a row whose file never arrived (failed upload) after 1 day.
-- A file can only be deleted through the Storage API: pg_cron calls the Edge Function team-rofl-purge (pg_net), which
-- asks public.team_rofl_purge_candidates what to delete, removes the files, then the rows.
--
-- Daily job, OFF until private.team_rofl_purge_enabled() answers true: 20261210234700_team_rofl_purge_on.sql turns it
-- on, applied with the privacy policy line. Before turning it on (dashboard, once):
--   - Vault secrets « project_url » (https://<ref>.supabase.co) and « team_rofl_purge_secret » (a random string);
--   - the same string as the Edge Function secret TEAM_ROFL_PURGE_SECRET; deploy team-rofl-purge with verify_jwt = false.
begin;

create or replace function private.team_rofl_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.team_rofl_purge_enabled() from public, anon, authenticated;

-- « 16.23 » older than « 16.24 » (major.minor, numbers). False when either is not a patch.
create or replace function private.team_rofl_patch_older(p_a text, p_b text)
returns boolean language sql immutable set search_path = ''
as $$
  select case when coalesce(p_a, '') ~ '^[0-9]{1,3}\.[0-9]{1,3}' and coalesce(p_b, '') ~ '^[0-9]{1,3}\.[0-9]{1,3}'
    then (split_part(p_a, '.', 1)::int, split_part(p_a, '.', 2)::int) < (split_part(p_b, '.', 1)::int, split_part(p_b, '.', 2)::int)
    else false end
$$;
revoke all on function private.team_rofl_patch_older(text, text) from public, anon, authenticated;

-- What to delete now: file names (null for a row without file) and the rows' session games (null for an orphan file).
-- Service role only (the Edge Function); empty while the purge is off. p_now: for the tests.
create or replace function public.team_rofl_purge_candidates(p_current_patch text default null, p_now timestamptz default null)
returns table (name text, session_game_id uuid, reason text)
language sql stable security definer set search_path = ''
as $$
  with n as (select coalesce(p_now, now()) as now)
  select o.name, r.session_game_id,
    case when r.id is null then 'orphan' when r.created_at < n.now - interval '30 days' then 'age' else 'patch' end
  from storage.objects o
  cross join n
  left join public.team_session_rofls r on o.name = r.group_id::text || '/' || r.session_game_id::text || '.rofl'
  where private.team_rofl_purge_enabled() and o.bucket_id = 'team-rofls'
    and ((r.id is null and o.created_at < n.now - interval '1 hour')
      or r.created_at < n.now - interval '30 days'
      or private.team_rofl_patch_older(r.patch, p_current_patch))
  union all
  select null, r.session_game_id, 'no-file'
  from public.team_session_rofls r
  cross join n
  where private.team_rofl_purge_enabled() and r.created_at < n.now - interval '1 day'
    and not exists (select 1 from storage.objects o where o.bucket_id = 'team-rofls' and o.name = r.group_id::text || '/' || r.session_game_id::text || '.rofl')
$$;
revoke all on function public.team_rofl_purge_candidates(text, timestamptz) from public, anon, authenticated;
grant execute on function public.team_rofl_purge_candidates(text, timestamptz) to service_role;

-- The job's body: calls the Edge Function when the purge is on and pg_net and the two Vault secrets exist. Never fails.
create or replace function private.call_team_rofl_purge()
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not private.team_rofl_purge_enabled() then return; end if;
  if to_regclass('vault.decrypted_secrets') is null or not exists (select 1 from pg_extension where extname = 'pg_net') then return; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'project_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'team_rofl_purge_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    using v_url || '/functions/v1/team-rofl-purge',
      jsonb_build_object('Content-Type', 'application/json', 'x-purge-secret', v_secret),
      '{}'::jsonb;
end
$$;
revoke all on function private.call_team_rofl_purge() from public, anon, authenticated;

commit;

-- Scheduled where pg_cron exists (daily, 04:10 UTC; returns at once while off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('team-rofl-purge', '10 4 * * *', 'select private.call_team_rofl_purge()');
  end if;
end
$cron$;
