-- 11/12/2026 (audit beta.2, open point of the privacy policy): the invite attempts (public.access_invite_attempts: a
-- salted hash of the IP, ok or refused, the time) are kept 30 days, then deleted. They only serve the per-IP and global
-- limits of redeem-invite and redeem-invite-link, which look back one hour. Scheduled daily, OFF until
-- 20261211140100_invite_attempts_purge_on.sql (same pattern as the other purges). Re-runnable. Written, NOT applied.
-- Rollback: supabase/rollback/20261211140000_rollback.sql. Tests: scripts/test-invite-attempts-purge.mjs.
begin;

create index if not exists access_invite_attempts_created_idx on public.access_invite_attempts (created_at);

create or replace function private.invite_attempts_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.invite_attempts_purge_enabled() from public, anon, authenticated;

/** Deletes the attempts older than 30 days at p_now; returns how many. */
create or replace function private.purge_invite_attempts(p_now timestamptz default now())
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.access_invite_attempts where created_at < p_now - interval '30 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function private.purge_invite_attempts(timestamptz) from public, anon, authenticated;

/** What pg_cron runs: nothing while OFF. */
create or replace function private.run_invite_attempts_purge()
returns integer language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.invite_attempts_purge_enabled() then return 0; end if;
  return private.purge_invite_attempts(now());
end;
$$;
revoke all on function private.run_invite_attempts_purge() from public, anon, authenticated;

-- Daily at 04:40 UTC where pg_cron exists (returns at once while OFF).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'invite-attempts-purge') then
      perform cron.unschedule('invite-attempts-purge');
    end if;
    perform cron.schedule('invite-attempts-purge', '40 4 * * *', 'select private.run_invite_attempts_purge()');
  end if;
end
$cron$;

commit;
