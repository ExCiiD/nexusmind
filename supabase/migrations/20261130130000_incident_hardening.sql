-- Incident of 30/11/2026, prod database frozen ~11 h (docs/audits/INCIDENT_2026-11-30_SUPABASE.md). Database side,
-- 0 € (no compute or add-on change). The cause, a Realtime rejoin loop, is fixed in the apps (src/lib/realtimeCore.ts).
--
-- 1. idle_in_transaction_session_timeout = 60 s for the database (was 0, unlimited): a forgotten transaction can no
--    longer hold locks and a connection for ever. Applies to new sessions. Roles with their own value keep it.
-- 2. public.app_flags: the apps' remote switches, one row per key, readable by everyone (anon included: never put
--    anything sensitive in `note`, Cyber 30/11), written only by the service role or the SQL editor. Row `realtime`: enabled = false closes every Realtime channel of every app at its next
--    read (5 min at most) and the screens poll as without Realtime, without a release. To use it during an incident
--      update public.app_flags set enabled = false, updated_at = now() where key = 'realtime'
-- 3. public.health(): the uptime probe (UptimeRobot, docs in the incident report). Runs a real query through
--    PostgREST, so it fails when the database does. Callable by anon, returns true, reads nothing.
-- 4. private.purge_cron_history(): deletes cron.job_run_details rows older than 7 days (16 k rows on 30/11, never
--    purged, team-session-lifecycle adds 1,440 a day), daily at 04:10 UTC. Supabase's own recommendation.
--
-- Re-runnable. No semicolon inside a comment. Rollback: supabase/rollback/20261130130000_rollback.sql

-- 1.
do $$
begin
  execute format('alter database %I set idle_in_transaction_session_timeout = %L', current_database(), '60s');
end
$$;

-- 2.
create table if not exists public.app_flags (
  key         text primary key check (key ~ '^[a-z_]{1,40}$'),
  enabled     boolean not null default true,
  note        text check (note is null or length(note) <= 500),
  updated_at  timestamptz not null default now()
);
alter table public.app_flags enable row level security;
revoke all on table public.app_flags from public, anon, authenticated;
grant select on table public.app_flags to anon, authenticated;
grant select, insert, update, delete on table public.app_flags to service_role;
drop policy if exists "app_flags_read" on public.app_flags;
create policy "app_flags_read" on public.app_flags for select to anon, authenticated using (true);
insert into public.app_flags (key, enabled, note)
values ('realtime', true, 'false = every app closes its Realtime channels and polls (incident 30/11)')
on conflict (key) do nothing;

-- 3.
create or replace function public.health()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select true
$$;
revoke all on function public.health() from public;
grant execute on function public.health() to anon, authenticated, service_role;

-- 4.
create or replace function private.purge_cron_history()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  n bigint;
begin
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function private.purge_cron_history() from public, anon, authenticated, service_role;

select cron.unschedule('cron-history-purge') where exists (select 1 from cron.job where jobname = 'cron-history-purge');
select cron.schedule('cron-history-purge', '10 4 * * *', 'select private.purge_cron_history()');
