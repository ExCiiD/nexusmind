-- Rollback of 20261207170000_scouting_purge.sql (scouting and opponent dossiers deleted after 1 month). Re-runnable.
-- What the job deleted does not come back; nothing else changes. Roll back 20261207170100 first.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'scouting-purge') then
    perform cron.unschedule('scouting-purge');
  end if;
end
$cron$;

begin;
drop function if exists public.run_scouting_purge(timestamptz);
drop function if exists private.scouting_purge_enabled();
commit;
