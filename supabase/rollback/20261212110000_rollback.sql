-- Rollback of 20261212110000_draft_series.sql. Re-runnable. Lot 6 and later lots depend on these objects: roll them
-- back first. The two draft_log columns go with the data they hold (only rows filed from a series have any).
begin;
drop function if exists public.set_draft_holder(text, uuid);
drop function if exists public.draft_member_check(text, text);
drop function if exists public.create_draft_series(uuid, jsonb);
drop index if exists public.draft_log_series_game_uniq;
alter table public.draft_log drop constraint if exists draft_log_game_number_check;
alter table public.draft_log drop column if exists game_number;
alter table public.draft_log drop column if exists series_id;
drop table if exists public.draft_series_games;
drop table if exists public.draft_series;
drop function if exists private.is_confirmed_group_member(uuid, uuid);
commit;
