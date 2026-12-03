-- Rollback of 20261203160000_session_povs.sql. Re-runnable.
-- The links of the published POV are lost (the videos stay on each player's channel).
begin;

drop trigger if exists group_members_forget_povs on public.group_members;
drop trigger if exists group_sharing_forget_povs on public.group_sharing;
drop trigger if exists group_sharing_keys_fixed on public.group_sharing;
drop table if exists public.team_session_game_povs;
drop function if exists private.team_session_game_povs_forget();
drop function if exists private.team_session_game_povs_group();
drop function if exists private.played_my_team_game(uuid);
drop function if exists private.group_sharing_keys_fixed();
alter table public.group_sharing drop column if exists session_pov_audio;
alter table public.group_sharing drop column if exists share_session_povs;

commit;
