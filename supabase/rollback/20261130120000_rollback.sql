-- Rollback of 20261130120000_group_roster_roles (cumulative roster roles). Wrapped in one transaction
-- (begin / commit). What is lost: the `roles` lists and the tryout role of members (an open trial file stays, it
-- is the source of that role). The older columns keep the values the roles gave them, so the rights do not change:
-- role, staff_roles, lineup, also_plays. One visible difference: a member who played with no starter or sub place
-- before the migration keeps lineup = 'sub'. The one-owner check goes with it.
-- No semicolon inside a comment.

begin;

drop function if exists public.list_group_roster(uuid);
drop function if exists public.set_roster_roles(uuid, uuid, uuid, text[]);

drop trigger if exists trial_candidates_give_tryout on public.trial_candidates;
drop function if exists private.trial_candidates_give_tryout();
drop trigger if exists group_guest_players_sync_roles on public.group_guest_players;
drop function if exists private.group_guest_players_sync_roles();
drop trigger if exists group_members_sync_roles on public.group_members;
drop function if exists private.group_members_sync_roles();

drop trigger if exists group_members_one_owner on public.group_members;
drop function if exists private.group_members_one_owner();
alter table public.group_members drop constraint if exists group_members_roles_check;
alter table public.group_guest_players drop constraint if exists group_guest_players_roles_check;
alter table public.group_members drop column if exists roles;
alter table public.group_guest_players drop column if exists roles;

drop function if exists private.roster_seat(text[]);
drop function if exists private.roster_roles_plays(text[]);
drop function if exists private.roster_roles_canonical(text[]);

commit;
