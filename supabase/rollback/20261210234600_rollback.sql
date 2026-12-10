-- Rollback of 20261210234600_team_rofl_purge.sql: the daily job and its functions go. Replays already stored stay
-- (the apps still purge them at the next patch). Run 20261210234700's rollback first if it was applied.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'team-rofl-purge') then
    perform cron.unschedule('team-rofl-purge');
  end if;
end
$cron$;
drop function if exists private.call_team_rofl_purge();
drop function if exists public.team_rofl_purge_candidates(text, timestamptz);
drop function if exists private.team_rofl_patch_older(text, text);
drop function if exists private.team_rofl_purge_enabled();
