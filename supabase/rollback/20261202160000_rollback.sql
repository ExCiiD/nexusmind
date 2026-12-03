-- Rollback of 20261202160000_member_linked_accounts.sql. Re-runnable.
-- The apps feature-detect the table (error 42P01 → no linked accounts): they fall back to each member's main account.
begin;

drop trigger if exists group_members_main_releases_linked on public.group_members;
drop function if exists private.group_members_main_releases_linked();
drop table if exists public.member_riot_accounts;
drop function if exists private.member_riot_accounts_main_wins();
drop function if exists private.member_riot_accounts_guard();
drop function if exists private.shares_group_with(uuid);

commit;
