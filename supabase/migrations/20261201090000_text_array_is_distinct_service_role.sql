-- Fix (01/12/2026): the service role could not write group_members / group_guest_players / team_session_player_objectives.
-- Their CHECK constraints (roles, staff_roles, objective_ids) call private.text_array_is_distinct, which only
-- `authenticated` may execute. The edge functions writing with the service role (resolve-guest-puuid,
-- verify-member-puuid) failed with "permission denied for function text_array_is_distinct" (500): Riot ID checks of
-- trial players and members did not complete. Pure function, no data access: executing it grants nothing else.
grant execute on function private.text_array_is_distinct(text[]) to service_role;
