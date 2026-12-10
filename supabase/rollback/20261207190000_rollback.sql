-- Rollback of 20261207190000_player_competitive_profile.sql (a player's tournament and scrim stats in their profile).
-- Re-runnable. Lost: the per-player snapshot of team games (player_competitive_games); it is rebuilt from the groups'
-- games if the migration is applied again, except for the games of groups deleted in between. Team session games,
-- tournaments, their records and user_trophy_settings stay as they are.
begin;

drop trigger if exists player_competitive_games_on_game on public.team_session_games;
drop trigger if exists player_competitive_games_on_member on public.group_members;
drop trigger if exists player_competitive_games_on_linked on public.member_riot_accounts;
drop trigger if exists player_competitive_games_on_tmatch on public.tournament_matches;
drop function if exists public.get_player_competitive_profile(uuid);
drop function if exists private.can_view_player_profile(uuid);
drop function if exists private.player_competitive_games_on_tmatch();
drop function if exists private.player_competitive_games_on_linked();
drop function if exists private.player_competitive_games_on_member();
drop function if exists private.player_competitive_games_on_game();
drop function if exists private.capture_competitive_group(uuid);
drop function if exists private.capture_competitive_game(uuid);
drop function if exists private.competitive_champion(jsonb);
drop function if exists private.competitive_int(jsonb, text);
drop function if exists private.lobby_percentile(double precision, double precision[]);
drop function if exists private.competitive_role(text);
drop table if exists public.player_competitive_games;

commit;
