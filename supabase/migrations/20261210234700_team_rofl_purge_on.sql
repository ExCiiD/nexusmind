-- Turns ON the server purge of the team .rofl replays (20261210234600_team_rofl_purge.sql): the privacy policy line
-- (« replays de session d'équipe : 30 jours au plus ») ships with it, the same day, on the user's go.
-- Needs, before: pg_net enabled, the Vault secrets « project_url » and « team_rofl_purge_secret », the Edge Function
-- team-rofl-purge deployed (verify_jwt = false) with the secret TEAM_ROFL_PURGE_SECRET.
-- Re-runnable. Written, NOT applied. Rollback: supabase/rollback/20261210234700_rollback.sql (back to OFF).
begin;

create or replace function private.team_rofl_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.team_rofl_purge_enabled() from public, anon, authenticated;

commit;
