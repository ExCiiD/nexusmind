-- Rollback of 20261211140000_invite_attempts_purge.sql. Re-runnable. Attempts already deleted stay deleted.
begin;
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'invite-attempts-purge') then
    perform cron.unschedule('invite-attempts-purge');
  end if;
end
$cron$;
drop function if exists private.run_invite_attempts_purge();
drop function if exists private.purge_invite_attempts(timestamptz);
drop function if exists private.invite_attempts_purge_enabled();
drop index if exists public.access_invite_attempts_created_idx;
commit;
