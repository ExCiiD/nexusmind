-- Turns ON the purge of scouting and opponent dossiers after 1 month (20261207170000_scouting_purge.sql): the privacy
-- policy § 7 announces it, so this ships with that migration and the policy, the same day, on the user's go.
-- Re-runnable. Written, NOT applied. Rollback: supabase/rollback/20261207170100_rollback.sql (back to OFF).
-- The first run deletes everything already older than a month.
begin;

create or replace function private.scouting_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.scouting_purge_enabled() from public, anon, authenticated;

commit;
