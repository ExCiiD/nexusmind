-- Rollback of 20261206020000_tournament_roster_purge_on.sql: the purge of opposing rosters goes back OFF (the job
-- stays scheduled and returns at once). Re-runnable. Rosters already cleared do not come back. While it is off, the
-- privacy policy's « supprimés 6 mois après la fin du tournoi » is not kept: say so to the Chief before rolling back.
begin;

create or replace function private.tournament_roster_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.tournament_roster_purge_enabled() from public, anon, authenticated;

commit;
