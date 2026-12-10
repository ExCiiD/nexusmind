-- Rollback of supabase/migrations/20261210230100_matchup_board_links.sql. Re-runnable. The share codes stop working;
-- the cards already imported by other players stay in their boards (their own copies).
drop function if exists public.revoke_matchup_board_link(text);
drop function if exists public.list_my_matchup_board_links();
drop function if exists public.read_matchup_board_link(text);
drop function if exists public.create_matchup_board_link(text, text, jsonb);
drop table if exists public.matchup_board_links;
drop table if exists private.matchup_link_reads;
