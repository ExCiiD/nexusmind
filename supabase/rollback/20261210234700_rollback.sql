-- Rollback of 20261210234700_team_rofl_purge_on.sql: the server purge goes back to OFF (the job keeps running and returns at once).
create or replace function private.team_rofl_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.team_rofl_purge_enabled() from public, anon, authenticated;
