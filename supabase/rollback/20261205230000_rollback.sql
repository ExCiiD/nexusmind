-- Rollback of 20261205230000_team_mistake_lab.sql. The shared lines are deleted; every player's mistakes stay on their PC.
-- Re-runnable, one transaction.
begin;
drop trigger if exists team_lab_member_left on public.group_members;
drop function if exists private.team_lab_forget_on_leave();
drop trigger if exists team_lab_consent_insert on public.group_sharing;
drop function if exists private.team_lab_forget_on_consent_insert();
drop trigger if exists team_lab_consent_off on public.group_sharing;
drop function if exists private.team_lab_forget_on_consent_off();
drop function if exists public.forget_team_lab(uuid);
drop function if exists public.submit_team_lab_game(uuid, jsonb, jsonb);
drop table if exists public.team_lab_mistakes;
drop table if exists public.team_lab_games;
drop function if exists private.team_lab_can_read(uuid, uuid);
drop function if exists public.team_lab_roster(uuid);
drop function if exists private.team_lab_author_shares(uuid, uuid);
drop function if exists private.team_lab_viewer(uuid, uuid);
drop function if exists private.team_lab_min_players();
drop function if exists private.team_lab_players(uuid);
commit;
