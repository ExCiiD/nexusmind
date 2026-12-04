-- OBSOLÈTE (04/12/2026) : Njörd est vérifié sur la prod depuis le 03/12 18:22 UTC (group_members.puuid_status = verified,
-- puuid présent, riot_id en NFC). Ce script ne doit plus être lancé.
-- 03/12/2026 · Lobby: Njörd's card is empty (group AscendTest). NOT EXECUTED: the user's go first, through the Chief.
--
-- Cause: Njörd's app is still on 1.0.0-beta.8 (his cloud backups of 19/11 and 22/11). The puuid check
-- (verify-member-puuid, #38) only arrived in beta.9, and it only ever checks the CALLER's own memberships. His app,
-- which last ran on 01/12, therefore never asked for it: there was no call to the function that day. Nothing broke
-- on the « ö »: riot_id is stored in NFC (4e6a c3b6 7264), and the function and the proxy encode it correctly.
--
-- RECOMMENDED (no write by us): Njörd updates Ascend to the current version and opens it while signed in. At the
-- first listing of his groups, the app sees his membership without a puuid and calls verify-member-puuid, which asks
-- Riot (account-v1) and writes puuid + puuid_status = 'verified'. Nothing to run here.
--
-- FALLBACK (only if he cannot update soon): copy the puuid from the group's team session games, where Njörd#6969
-- played 6 games with one and the same puuid that no other member holds (read on 03/12). Caveat for Cyber: those
-- match bodies are written by the members' apps, not read from Riot's account-v1 by the server, so this is weaker
-- than the function's check. His next app start (once updated) checks it against Riot again.
-- Cyber 03/12 (counter-review): last resort only, with the user's go, and these guards: the puuid must come from games
-- sent by AT LEAST 2 different reporters (team_session_games.reported_by), and must not be held by another member nor
-- by a linked account (member_riot_accounts, when 20261202160000 is applied). It corrects itself once Njörd updates
-- (needsPuuidVerification compares with his local puuid and checks again against Riot).
-- STATE ON 03/12: Njörd's 6 games were all sent by ONE reporter: this block updates 0 row today. Waiting for his update
-- is the only way for now.
-- The block ends with ROLLBACK: look at the result, then replace ROLLBACK with COMMIT to keep it.

begin;

with seen as (
  select p->>'puuid' as puuid, g.reported_by
  from public.team_session_games g
  join public.team_sessions s on s.id = g.session_id,
       jsonb_array_elements(g.match_json->'info'->'participants') p
  where s.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee'
    and normalize(p->>'riotIdGameName', NFC) = normalize('Njörd', NFC)
    and p->>'riotIdTagline' = '6969'
    and (p->>'puuid') ~ '^[A-Za-z0-9_-]{20,100}$'
),
candidate as (
  -- One puuid only, seen in games of at least 2 different reporters (Cyber).
  select puuid from seen group by puuid having count(distinct reported_by) >= 2
)
update public.group_members m
set puuid = c.puuid, puuid_status = 'verified'
from candidate c
where m.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee'
  and m.user_id = '15be4e58-0784-4212-8db6-e1dd1eafd0fa'
  and m.riot_id = 'Njörd#6969'
  and m.puuid is null
  and (select count(*) from candidate) = 1
  and (select count(distinct puuid) from seen) = 1
  and not exists (select 1 from public.group_members o where o.puuid = c.puuid);
  -- IF 20261202160000 (member_riot_accounts) IS APPLIED BEFORE: add this line before the « ; » above (a missing table
  -- fails the whole statement, so it cannot be guarded here):
  --   and not exists (select 1 from public.member_riot_accounts a where a.puuid = c.puuid)

-- Expected once 2 reporters sent his games: 1 row, puuid_status verified. On 03/12: 0 row (one reporter).
select riot_id, puuid is not null as has_puuid, puuid_status
from public.group_members
where group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and user_id = '15be4e58-0784-4212-8db6-e1dd1eafd0fa';

rollback;
