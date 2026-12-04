-- Rollback of 20261204120000_group_weekly_awards.sql. Re-runnable.
-- The group's shared results and rank readings are lost; every app goes back to its local computation (the weeks it
-- stored from the group stay on each PC).
begin;

drop function if exists public.submit_rank_readings(uuid, jsonb);
drop function if exists public.submit_weekly_awards(uuid, date, text[], integer, jsonb);
drop function if exists public.weekly_awards_roster(uuid);
drop table if exists public.group_rank_readings;
drop table if exists public.group_weekly_awards;
drop function if exists private.weekly_awards_rule_max();
drop function if exists private.award_week_end(date);
drop function if exists private.weekly_awards_players(uuid);

commit;
