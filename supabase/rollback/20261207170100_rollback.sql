-- Rollback of 20261207170100_scouting_purge_on.sql: the scouting purge goes back OFF (the job stays scheduled and
-- returns at once). Re-runnable. What was deleted does not come back. While it is off, the privacy policy's
-- « supprimés 1 mois après » is not kept: say so to the Chief before rolling back.
begin;

create or replace function private.scouting_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.scouting_purge_enabled() from public, anon, authenticated;

commit;
