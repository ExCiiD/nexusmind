-- Rollback of supabase/migrations/20261210230000_matchup_boards_shared.sql. Re-runnable. The shared copies go; the
-- players' own boards stay on their PCs (MatchupNote / RunePage, synced through sync_records).
drop trigger if exists matchup_boards_guard on public.matchup_boards_shared;
drop table if exists public.matchup_boards_shared;
drop function if exists private.matchup_boards_guard();
drop table if exists private.matchup_board_writes;
