-- Rollback of supabase/migrations/20261206200000_group_live_awards.sql: the live race table and its function go,
-- the rule cap goes back to 3 (the finished weeks already stored under rule 4 stay; an app of rule 4 keeps its own
-- computation of the live week). Re-runnable.

drop function if exists public.submit_live_awards(uuid, date, text[], integer, jsonb, timestamptz);
drop table if exists public.group_live_awards;
drop table if exists private.live_awards_calls;

create or replace function private.weekly_awards_rule_max()
returns integer
language sql immutable set search_path = ''
as $$ select 3 $$;
revoke all on function private.weekly_awards_rule_max() from public, anon, authenticated;
