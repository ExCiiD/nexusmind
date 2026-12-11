-- Turns ON the game-ended call to the draft room (20261212130000_draft_game_ended_trigger.sql), on the user's go, after
-- the worker is deployed and the Vault secrets « draft_worker_url » and « draft_game_event_secret » exist.
-- Re-runnable. WRITTEN, NOT APPLIED. Rollback: supabase/rollback/20261212130100_rollback.sql (back to OFF).
begin;

create or replace function private.draft_game_ended_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.draft_game_ended_enabled() from public, anon, authenticated;

commit;
