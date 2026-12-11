-- Rollback of 20261212100000_group_caps.sql. Re-runnable. Run the rollback of 20261212100100 FIRST (the team link of
-- 20261212100100 reads private.group_counts and private.group_cap).
-- The two guard triggers and the cap functions go: no path checks the size of a group any more, except the team link
-- with its former caps (7 players, 3 staff). No table, no column, no data to undo.
begin;
drop trigger if exists group_members_zz_caps_guard on public.group_members;
drop trigger if exists group_guest_players_zz_caps_guard on public.group_guest_players;
drop function if exists public.group_caps_status(uuid);
drop function if exists private.group_caps_guard();
drop function if exists private.group_caps_over(jsonb);
drop function if exists private.group_counts(uuid);
drop function if exists private.group_counts_with(uuid, public.group_members, public.group_guest_players);
drop function if exists private.group_cap(text);
commit;
