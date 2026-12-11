-- Rollback of 20261212130100_draft_game_ended_trigger_on.sql: the game-ended call goes back OFF (the triggers stay and
-- return at once). Re-runnable.
begin;

create or replace function private.draft_game_ended_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.draft_game_ended_enabled() from public, anon, authenticated;

commit;
