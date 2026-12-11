-- Rollback of 20261212130000_draft_game_ended_trigger.sql. Re-runnable. Nothing stored is lost: it only removes the
-- two triggers and their functions (team_session_games is untouched).
begin;
drop trigger if exists draft_game_ended_insert on public.team_session_games;
drop trigger if exists draft_game_ended_result on public.team_session_games;
drop function if exists private.notify_draft_game_ended();
drop function if exists private.match_winner_side(jsonb);
drop function if exists private.draft_game_ended_enabled();
commit;
