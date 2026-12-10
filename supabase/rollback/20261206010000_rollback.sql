-- Rollback of 20261206010000_tournament_roster_purge.sql (opposing rosters deleted 6 months after a tournament).
-- Re-runnable. Rosters already deleted by the job do not come back (that is the point of the job), nor a finished_at
-- cleared at a reopening (the next finish sets it again); nothing else changes. Roll back 20261206020000 first.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'tournament-roster-purge') then
    perform cron.unschedule('tournament-roster-purge');
  end if;
end
$cron$;

begin;
drop function if exists public.run_tournament_roster_purge(date);
drop function if exists private.opgg_url_names_players(text);
drop function if exists private.tournament_roster_purge_on(date, timestamptz);
drop function if exists private.tournament_roster_purge_enabled();
drop trigger if exists tournaments_reopen_clears_finished_at on public.tournaments;
drop function if exists private.tournament_reopen_clears_finished_at();
drop index if exists public.tournaments_roster_purge_idx;
commit;
