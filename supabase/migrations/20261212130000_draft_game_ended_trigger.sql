-- 12/12/2026 (Drafter Ascend, lot 5: SPEC_DRAFTER_11-12.md, 3 point 7 and 8 lot 5). WRITTEN, NOT APPLIED: Cyber review of
-- lots 5 and 6 together, then the user's go. Rollback: supabase/rollback/20261212130000_rollback.sql.
-- Tests: scripts/test-draft-record.mjs. Additive only: two functions and two triggers on team_session_games. Re-runnable.
--
-- What it does
--   When an app files a finished game in public.team_session_games (the insert) and when the fetched match arrives (the
--   update that fills match_json), the draft room of the series opened for that session is told, server to server: a
--   POST to https://<worker>/v1/series/<id>/game-ended with the shared secret in the x-draft-secret header and the body
--   { matchId, winnerSide }. winnerSide (blue or red) is read from info.teams[].win of the match when it is there.
--   A custom game that Riot never returns has no winner: the room then asks « Qui a gagné ? » (spec 5.7).
--   The room ignores a report it has already seen and, for a game still waiting for its winner, takes the late one.
--
-- Safety
--   - OFF until private.draft_game_ended_enabled() answers true: 20261212130100_draft_game_ended_trigger_on.sql, applied
--     after the worker is deployed and the two Vault secrets exist (below).
--   - It NEVER fails the insert or the update it hangs on: every error is caught and becomes a warning without the secret.
--   - The secret is read from the Vault inside this definer function. No client can read it (revoked from public, anon
--     and authenticated) and it is not in any table of the app. pg_net keeps the RESPONSE of a call for a few hours in
--     net._http_response, and the REQUEST (with its x-draft-secret header) waits in net.http_request_queue until it is sent:
--     nobody but the database owner may have any right on the schema net (see DRAFTER_DEPLOIEMENT_LOT6.md, Cyber L5-3).
--   - A result is read only when metadata.matchId of the match equals the row's match_id (Cyber L5-1).
--   - Only OPEN series whose session is the game's session are called, the 3 most recent at most. The match id must have
--     the shape the worker accepts. The series id comes from a column checked against ^[A-Za-z0-9_-]{8,32}$.
--
-- Before turning it on (dashboard, once)
--   - pg_net enabled, and the Vault secrets « draft_worker_url » (https://draft.asc3nd.app, no trailing slash) and
--     « draft_game_event_secret » (the same string as the worker secret GAME_EVENT_SECRET, 32 characters or more).
begin;

create or replace function private.draft_game_ended_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.draft_game_ended_enabled() from public, anon, authenticated;

-- The side (blue or red) of the team that won, read from a Riot match JSON, or null when it is not there.
create or replace function private.match_winner_side(p_match jsonb)
returns text language sql immutable set search_path = ''
as $$
  select case t.value ->> 'teamId' when '100' then 'blue' when '200' then 'red' end
    from jsonb_array_elements(case when jsonb_typeof(p_match -> 'info' -> 'teams') = 'array' then p_match -> 'info' -> 'teams' else '[]'::jsonb end) t(value)
   where t.value ->> 'win' = 'true' and (t.value ->> 'teamId') in ('100', '200')
   limit 1
$$;
revoke all on function private.match_winner_side(jsonb) from public, anon, authenticated;

create or replace function private.notify_draft_game_ended()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_winner text;
  v_series text;
begin
  if not private.draft_game_ended_enabled() then return new; end if;
  -- Riot match id, or the provisional id of a custom game (live_<start time>): nothing else is worth a call to the worker.
  if new.match_id is null or new.match_id !~ '^([A-Z0-9]{2,5}_[0-9]{1,15}|live_[0-9]{1,15})$' then return new; end if;
  if to_regclass('vault.decrypted_secrets') is null
     or not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'net' and p.proname = 'http_post') then
    return new;
  end if;
  if not exists (select 1 from public.draft_series where session_id = new.session_id and status = 'open') then return new; end if;

  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'draft_worker_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'draft_game_event_secret';
  if v_url is null or v_secret is null or v_url !~ '^https://[A-Za-z0-9.-]+$' or length(v_secret) < 32 then return new; end if;

  -- The result counts only when the match says it is the match of this row (a forged match_json for another game is not read).
  v_winner := case when (new.match_json -> 'metadata' ->> 'matchId') = new.match_id then private.match_winner_side(new.match_json) else null end;
  for v_series in
    select id from public.draft_series where session_id = new.session_id and status = 'open' order by created_at desc limit 3
  loop
    execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 5000)'
      using v_url || '/v1/series/' || v_series || '/game-ended',
        jsonb_build_object('Content-Type', 'application/json', 'x-draft-secret', v_secret),
        case when v_winner is null then jsonb_build_object('matchId', new.match_id)
             else jsonb_build_object('matchId', new.match_id, 'winnerSide', v_winner) end;
  end loop;
  return new;
exception when others then
  -- the game report of a player must never fail because the draft room could not be told
  raise warning 'notify_draft_game_ended: %', sqlstate;
  return new;
end
$$;
revoke all on function private.notify_draft_game_ended() from public, anon, authenticated;

drop trigger if exists draft_game_ended_insert on public.team_session_games;
create trigger draft_game_ended_insert after insert on public.team_session_games
  for each row execute function private.notify_draft_game_ended();

drop trigger if exists draft_game_ended_result on public.team_session_games;
create trigger draft_game_ended_result after update of match_json on public.team_session_games
  for each row when (old.match_json is null and new.match_json is not null)
  execute function private.notify_draft_game_ended();

commit;
