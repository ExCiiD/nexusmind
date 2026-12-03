-- 02/12/2026 · NOT RUN. Waits for the user's go (Chief). Back session.
--
-- Repairs the team session games of group AscendTest (d6d2a5ed-2e62-47a3-9960-3a79e60b13ee) whose players were stamped
-- lcu-unknown-<n> / rofl-unknown-<n> although they are members or guests of the group with a SERVER-VERIFIED puuid. The
-- capturing PC only knew its own accounts and its local rosters' puuids; fixed in the app on 02/12
-- (electron/main/appPuuids.ts). Cyber M1 is unchanged: a player unknown to the group keeps the placeholder.
--
-- What it changes, in match_json only (the timeline summaries hold no placeholder: checked read-only):
--   - info.participants[].puuid: placeholder → the member's / guest's verified puuid, matched on the exact Riot ID
--     (game name + tag, case and spaces ignored);
--   - metadata.participants[]: the same placeholder string → the same puuid.
-- Preview (read-only, 02/12): 8 participants in 6 games.
--   - 3XC#AIGRI (member, ExCiiD): 2 games of session 2 (EUW1_8062746185, EUW1_8062816778).
--   - Gridouu#BAKA (guest, trial): 3 games of session 2.
--   - Sxynix#King (guest, trial): the 3 games of session 1.
-- Re-runnable: a second run finds no placeholder left to replace. Run as one transaction; the final select shows what
-- is left (expected: 0 rows for known players).

begin;

with known as (
  -- One verified puuid per Riot ID: a member wins over a guest declaring the same account.
  select distinct on (n, t) n, t, puuid from (
    select lower(regexp_replace(split_part(m.riot_id, '#', 1), '\s', '', 'g')) as n,
           lower(regexp_replace(substring(m.riot_id from '#([^#]*)$'), '\s', '', 'g')) as t,
           m.puuid, 0 as rank
    from public.group_members m
    where m.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and m.puuid_status = 'verified' and m.puuid is not null and m.riot_id like '%#%'
    union all
    select lower(regexp_replace(g.game_name, '\s', '', 'g')), lower(regexp_replace(g.tag_line, '\s', '', 'g')), g.puuid, 1
    from public.group_guest_players g
    where g.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and g.merged_user_id is null and g.puuid_status = 'verified' and g.puuid is not null
  ) x
  order by n, t, rank
),
swaps as (
  -- game row → (placeholder, real puuid)
  select s.id, p.v->>'puuid' as placeholder, k.puuid
  from public.team_session_games s
  join public.team_sessions t on t.id = s.session_id
  cross join lateral jsonb_array_elements(s.match_json->'info'->'participants') p(v)
  join known k on k.n = lower(regexp_replace(p.v->>'riotIdGameName', '\s', '', 'g'))
              and k.t = lower(regexp_replace(p.v->>'riotIdTagline', '\s', '', 'g'))
  where t.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and p.v->>'puuid' ~ '^(lcu|rofl)-unknown-\d+$'
),
fixed as (
  select s.id,
    jsonb_set(
      jsonb_set(s.match_json, '{info,participants}', (
        select jsonb_agg(case when w.puuid is not null then jsonb_set(p.v, '{puuid}', to_jsonb(w.puuid)) else p.v end order by p.ord)
        from jsonb_array_elements(s.match_json->'info'->'participants') with ordinality p(v, ord)
        left join swaps w on w.id = s.id and w.placeholder = p.v->>'puuid')),
      '{metadata,participants}', coalesce((
        select jsonb_agg(coalesce(to_jsonb(w.puuid), m.v) order by m.ord)
        from jsonb_array_elements(s.match_json->'metadata'->'participants') with ordinality m(v, ord)
        left join swaps w on w.id = s.id and w.placeholder = m.v #>> '{}'), s.match_json->'metadata'->'participants', '[]'::jsonb),
      true) as match_json
  from public.team_session_games s
  where s.id in (select id from swaps)
)
update public.team_session_games g set match_json = f.match_json from fixed f where g.id = f.id;
-- Expected: UPDATE 6

-- What is left for players the group knows (expected: no row).
select s.match_id, p.v->>'riotIdGameName' || '#' || (p.v->>'riotIdTagline') as riot_id, p.v->>'puuid' as puuid
from public.team_session_games s join public.team_sessions t on t.id = s.session_id,
  jsonb_array_elements(s.match_json->'info'->'participants') p(v)
where t.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and p.v->>'puuid' ~ '^(lcu|rofl)-unknown-\d+$'
  and lower(p.v->>'riotIdGameName' || '#' || (p.v->>'riotIdTagline')) in ('3xc#aigri', 'gridouu#baka', 'sxynix#king');

commit;
