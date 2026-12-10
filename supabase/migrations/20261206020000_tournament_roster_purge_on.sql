-- Turns ON the purge of opposing rosters (20261206010000_tournament_roster_purge.sql): the privacy policy 0.5 (§ 7)
-- promises it, so this ships with that migration and the policy, the same day, on the user's go (Cyber PP1).
-- Re-runnable. Written, NOT applied. Rollback: supabase/rollback/20261206020000_rollback.sql (back to OFF).
-- The daily job (pg_cron, 03:20 UTC) then clears the rosters 6 months past each tournament's end, the old ones included
-- on its first run.
begin;

create or replace function private.tournament_roster_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.tournament_roster_purge_enabled() from public, anon, authenticated;

commit;
