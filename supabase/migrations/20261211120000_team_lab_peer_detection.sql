-- Team Lab: the whole roster (11/12/2026, DECISIONS 10/12 « Labo d'équipe : tout le roster »). WRITTEN, NOT APPLIED:
-- Cyber review, PGlite test (scripts/test-team-lab-peer.mjs), then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261211120000_rollback.sql. No Realtime publication.
-- ORDER: apply AFTER 20261205230000_team_mistake_lab.sql (it redefines two of its functions and alters its table).
--
-- User (10/12): the app of a player who uses Ascend also detects the mistakes of their teammates (group members only)
-- in the games played together and sends them; each player sees and corrects their mistakes and can refuse this
-- detection in their settings.
--
-- Until now each app sent only its own player's mistakes (submit_team_lab_game, NOT_MY_GAME), so a roster player who
-- does not run Ascend never showed. The detectors are pure functions of the Riot match + timeline, which every
-- player of the game holds: the app of a teammate who played the same game can run them for another roster player.
--
-- 1. team_lab_games.submitted_by: null = the player's own line (sent by their app); a user id = a teammate's app
--    detected these mistakes for the player (« détection d'équipe »). One line per (group, match, player) as before:
--    - the player's own line always wins: submit_team_lab_game replaces a teammate's copy, and a teammate's copy is
--      never written over the player's own line;
--    - between teammates, the first copy stays (detections are deterministic: honest copies are equal); only its
--      sender replaces it. A false copy is bounded: only auto-detected lines, only from a roster player who played that
--      game on that side, and the player dismisses or corrects it (verdicts below survive the re-sends).
-- 2. public.submit_team_lab_peer_game(group, target, game, mistakes): a roster player's app sends the detections of
--    one teammate for one game. Refused unless
--      - the caller is a roster player of the group (starter or sub, verified puuid) sharing their reviews;
--      - the target is ANOTHER roster player who is a member (guests have no account: never; tryouts, staff and
--        non-members: never), shares their reviews with the group, and did not refuse the detection;
--      - the game's puuid is one of the target's verified puuids, among the five allies; one of the caller's verified
--        puuids is among them too (the caller played that game on that side); 5 roster players on it (the Lab's rule);
--      - the date, the sizes and the fields pass the same checks as the player's own send; every line is stored as
--        auto-detected and without video (the sender has no video of the target);
--      - sizes: the target's 15,000 and the group's 50,000 as before, and 15,000 per sender (one app cannot fill the
--        group with others' lines).
-- 3. public.team_lab_peer_verdicts + public.review_team_lab_detection: the player (only the player) dismisses a
--    detected mistake, corrects its severity tier, or dismisses the whole game. The verdict is applied at once and
--    again at every re-send of that game (a dismissed line never comes back; a dismissed game is refused).
-- 4. public.team_lab_peer_optout + public.set_team_lab_peer_detection(allow): « Mes coéquipiers peuvent détecter mes
--    erreurs » (Paramètres, on by default as the decision says « peut refuser »). Refusing deletes every detection
--    made for the player (all groups) and their verdicts, and the sends are refused from then on.
--    public.team_lab_roster gives, per player, `detect`: whether a teammate's app may send for them (so the apps do
--    not try).
-- 5. Leaving the group deletes the lines the leaver sent for others in that group (their own lines already went).
--    Turning « share my reviews » off still deletes all the player's lines of that group, detections included.
--
-- Cyber review 11/12 (docs/AUDIT_SECURITE.md, « Labo d'équipe : tout le roster »):
--   TL1: a teammate's copy carries only known detector slugs (private.team_lab_detector_tags, from
--        src/lib/mistakeTagCatalog.ts); the label and category stored come from that table, never from the sender.
--   TL2: the send and the refusal take the same advisory lock on the target (private.team_lab_peer_lock): a send that
--        passed the checks cannot write after a refusal deleted the detections.
--   TL4: at most 300 teammate sends per sender per hour (RATE_LIMITED); the target's refusals (roster, consent, opt-out)
--        answer one code, TARGET_NOT_ALLOWED, so the sender does not learn which.
--
-- Read (RLS): unchanged. A detection is the player's line (user_id = the player): read by the roster and the staff
-- under the player's own « share my reviews » consent, like their own lines.

-- ── 1. Columns and tables ──────────────────────────────────────────────────────────────────────────────────────────

alter table public.team_lab_games add column if not exists submitted_by uuid references auth.users (id) on delete cascade;
create index if not exists team_lab_games_submitted_by_idx on public.team_lab_games (submitted_by) where submitted_by is not null;

create table if not exists public.team_lab_peer_optout (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.team_lab_peer_optout enable row level security;
revoke all on table public.team_lab_peer_optout from public, anon, authenticated;
grant select on table public.team_lab_peer_optout to authenticated;
drop policy if exists team_lab_peer_optout_select on public.team_lab_peer_optout;
create policy team_lab_peer_optout_select on public.team_lab_peer_optout for select to authenticated
  using (user_id = (select auth.uid()));

-- tag_slug '*' with game_time_sec -1 = the whole game dismissed.
create table if not exists public.team_lab_peer_verdicts (
  group_id      uuid not null references public.groups (id) on delete cascade,
  match_id      text not null check (match_id ~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$'),
  user_id       uuid not null references auth.users (id) on delete cascade,
  tag_slug      text not null check (tag_slug = '*' or tag_slug ~ '^[a-z0-9-]{1,64}$'),
  game_time_sec integer not null check (game_time_sec between -1 and 7200),
  verdict       text not null check (verdict in ('dismissed', 'tier')),
  tier          text check (tier is null or tier in ('fatal', 'critical', 'medium', 'trivial')),
  created_at    timestamptz not null default now(),
  primary key (group_id, match_id, user_id, tag_slug, game_time_sec),
  check ((verdict = 'tier') = (tier is not null)),
  check ((tag_slug = '*') = (game_time_sec = -1)),
  check (tag_slug <> '*' or verdict = 'dismissed')
);
alter table public.team_lab_peer_verdicts enable row level security;
revoke all on table public.team_lab_peer_verdicts from public, anon, authenticated;
grant select on table public.team_lab_peer_verdicts to authenticated;
drop policy if exists team_lab_peer_verdicts_select on public.team_lab_peer_verdicts;
create policy team_lab_peer_verdicts_select on public.team_lab_peer_verdicts for select to authenticated
  using (user_id = (select auth.uid()));

-- TL1: the tags a teammate's copy may carry: the detectors' slugs, with the catalogue's label and category
-- (src/lib/mistakeTagCatalog.ts; tests/unit/teamLabDetectorTags.test.ts keeps both in step).
create table if not exists private.team_lab_detector_tags (
  slug     text primary key check (slug ~ '^[a-z0-9-]{1,64}$'),
  label    text not null check (length(btrim(label)) between 1 and 60),
  category text not null check (category in ('macro', 'micro', 'vision', 'economy', 'draft'))
);
revoke all on table private.team_lab_detector_tags from public, anon, authenticated;
insert into private.team_lab_detector_tags (slug, label, category) values
  ('unused-gold', 'Died with unspent gold', 'economy'),
  ('dove-tower', 'Dove tower', 'macro'),
  ('late-back', 'Late back', 'economy'),
  ('overstay', 'Overstay', 'macro'),
  ('death-before-objective', 'Died before a lost objective', 'macro'),
  ('no-ward-pre-obj', 'No ward pre-objective', 'vision'),
  ('forgot-trinket', 'Forgot trinket up', 'vision'),
  ('solo-baron-died', 'Solo Baron / died', 'macro'),
  ('caught-out', 'Caught out alone', 'macro'),
  ('bad-trade', 'Bad trade', 'micro'),
  ('bad-positioning', 'Bad positioning', 'micro'),
  ('bad-lane-opening', 'Bad lane opening', 'macro'),
  ('cs-deficit', 'CS deficit at 10 min', 'economy'),
  ('xp-deficit', 'XP deficit vs opponent', 'economy'),
  ('behind-on-levels-death', 'Died behind on levels', 'economy'),
  ('dead-during-objective', 'Dead when the objective fell', 'macro')
on conflict (slug) do update set label = excluded.label, category = excluded.category;

-- TL4: teammate sends per sender in the current hour.
create table if not exists private.team_lab_peer_rate (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  window_start timestamptz not null,
  n            integer not null
);
revoke all on table private.team_lab_peer_rate from public, anon, authenticated;

-- TL2: one lock per target, held until the end of the transaction (send and refusal).
create or replace function private.team_lab_peer_lock(p_user uuid)
returns void
language sql volatile set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('team_lab_peer:' || p_user::text, 0)) $$;
revoke all on function private.team_lab_peer_lock(uuid) from public, anon, authenticated;

-- ── 2. Who may be detected ─────────────────────────────────────────────────────────────────────────────────────────

-- A roster player who is a member (not a guest), shares their reviews with the group and did not refuse.
create or replace function private.team_lab_peer_target_ok(p_group uuid, p_user uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_user is null or not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = p_user) then 'TARGET_NOT_ALLOWED'
    when not private.team_lab_author_shares(p_group, p_user) then 'TARGET_NOT_ALLOWED'
    when exists (select 1 from public.team_lab_peer_optout o where o.user_id = p_user) then 'TARGET_NOT_ALLOWED'
    else null
  end
$$;
revoke all on function private.team_lab_peer_target_ok(uuid, uuid) from public, anon, authenticated;

-- team_lab_roster, as in 20261205230000, plus `detect` per player.
create or replace function public.team_lab_roster(p_group uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'min', private.team_lab_min_players(),
    'me', (select p.player_key from private.team_lab_players(p_group) p where p.user_id = v_uid limit 1),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('key', x.player_key, 'userId', x.user_id, 'name', x.name, 'puuids', x.puuids,
                                          'detect', x.user_id is not null and private.team_lab_peer_target_ok(p_group, x.user_id) is null)
                       order by x.name, x.player_key)
      from (
        select p.player_key, p.user_id,
               coalesce(
                 (select coalesce(nullif(btrim(m.display_name), ''), m.riot_id) from public.group_members m where m.group_id = p_group and m.user_id = p.user_id),
                 (select coalesce(nullif(btrim(g.display_name), ''), g.game_name) from public.group_guest_players g where 'guest:' || g.id::text = p.player_key),
                 '?'
               ) as name,
               array_agg(distinct p.puuid order by p.puuid) as puuids
        from private.team_lab_players(p_group) p
        group by p.player_key, p.user_id
      ) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.team_lab_roster(uuid) from public, anon;
grant execute on function public.team_lab_roster(uuid) to authenticated;

-- ── 3. The player's own send: unchanged, except that it replaces a teammate's copy ────────────────────────────────

create or replace function public.submit_team_lab_game(p_group uuid, p_game jsonb, p_mistakes jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_match   text;
  v_puuid   text;
  v_allies  text[];
  v_keys    text[];
  v_played  timestamptz;
  v_win     boolean;
  v_count   integer;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid) then
    raise exception 'NOT_A_ROSTER_PLAYER' using errcode = '42501';
  end if;
  if not private.team_lab_author_shares(p_group, v_uid) then
    raise exception 'NO_CONSENT' using errcode = '42501';
  end if;

  if p_game is null or jsonb_typeof(p_game) <> 'object'
     or jsonb_typeof(p_game->'matchId') is distinct from 'string'
     or jsonb_typeof(p_game->'puuid') is distinct from 'string'
     or jsonb_typeof(p_game->'champion') is distinct from 'string'
     or jsonb_typeof(p_game->'win') is distinct from 'boolean'
     or jsonb_typeof(p_game->'playedAt') is distinct from 'string'
     or jsonb_typeof(p_game->'durationSec') is distinct from 'number'
     or jsonb_typeof(p_game->'allies') is distinct from 'array'
     or jsonb_array_length(p_game->'allies') <> 5
     or exists (select 1 from jsonb_array_elements(p_game->'allies') a where jsonb_typeof(a) <> 'string' or (a #>> '{}') !~ '^[A-Za-z0-9_-]{20,100}$')
     or (p_game ? 'role' and jsonb_typeof(p_game->'role') not in ('string', 'null'))
     or (p_game ? 'hasVideo' and jsonb_typeof(p_game->'hasVideo') <> 'boolean') then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  v_match := p_game->>'matchId';
  v_puuid := p_game->>'puuid';
  v_win := (p_game->>'win')::boolean;
  select array_agg(distinct a #>> '{}' order by a #>> '{}') into v_allies from jsonb_array_elements(p_game->'allies') a;
  if cardinality(v_allies) <> 5 then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  begin
    v_played := (p_game->>'playedAt')::timestamptz;
  exception when others then
    raise exception 'BAD_GAME' using errcode = '22023';
  end;
  if v_played < now() - interval '120 days' or v_played > now() + interval '5 minutes' then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;

  if not (v_puuid = any (v_allies))
     or not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid and p.puuid = v_puuid) then
    raise exception 'NOT_MY_GAME' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct p.player_key order by p.player_key), '{}') into v_keys
  from private.team_lab_players(p_group) p where p.puuid = any (v_allies);
  if cardinality(v_keys) < private.team_lab_min_players() then
    raise exception 'NOT_A_TEAM_GAME' using errcode = '22023';
  end if;

  if p_mistakes is null or jsonb_typeof(p_mistakes) <> 'array' or jsonb_array_length(p_mistakes) > 200
     or exists (
       select 1 from jsonb_array_elements(p_mistakes) r
       where jsonb_typeof(r) <> 'object'
          or jsonb_typeof(r->'slug') is distinct from 'string'
          or jsonb_typeof(r->'label') is distinct from 'string'
          or jsonb_typeof(r->'category') is distinct from 'string'
          or jsonb_typeof(r->'gameTimeSec') is distinct from 'number'
          or jsonb_typeof(r->'severity') is distinct from 'number'
          or (r ? 'tier' and jsonb_typeof(r->'tier') not in ('string', 'null'))
          or (r ? 'gold' and jsonb_typeof(r->'gold') not in ('number', 'null'))
          or (r ? 'garbageTime' and jsonb_typeof(r->'garbageTime') <> 'boolean')
          or (r ? 'autoDetected' and jsonb_typeof(r->'autoDetected') <> 'boolean')
          or (r ? 'hasVideo' and jsonb_typeof(r->'hasVideo') <> 'boolean')
     ) then
    raise exception 'BAD_MISTAKES' using errcode = '22023';
  end if;

  delete from public.team_lab_games g where g.group_id = p_group and g.played_at < now() - interval '120 days';
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and not (m.match_id = v_match and m.user_id = v_uid);
  if v_count + jsonb_array_length(p_mistakes) > 50000 then
    raise exception 'GROUP_FULL' using errcode = '54000';
  end if;
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and m.user_id = v_uid and m.match_id <> v_match;
  if v_count + jsonb_array_length(p_mistakes) > 15000 then
    raise exception 'PLAYER_FULL' using errcode = '54000';
  end if;

  -- 11/12: the player's own line replaces a teammate's copy (submitted_by back to null); the verdicts on that copy go.
  insert into public.team_lab_games as g (group_id, match_id, user_id, puuid, champion, role, win, played_at, duration_sec, allies, roster_keys, has_video, submitted_at, submitted_by)
  values (p_group, v_match, v_uid, v_puuid, p_game->>'champion', nullif(p_game->>'role', ''), v_win, v_played,
          round((p_game->>'durationSec')::numeric)::integer, v_allies, v_keys, coalesce((p_game->>'hasVideo')::boolean, false), now(), null)
  on conflict (group_id, match_id, user_id) do update
    set puuid = excluded.puuid, champion = excluded.champion, role = excluded.role, win = excluded.win,
        played_at = excluded.played_at, duration_sec = excluded.duration_sec, allies = excluded.allies,
        roster_keys = excluded.roster_keys, has_video = excluded.has_video, submitted_at = excluded.submitted_at,
        submitted_by = null;
  delete from public.team_lab_peer_verdicts v where v.group_id = p_group and v.match_id = v_match and v.user_id = v_uid;

  delete from public.team_lab_mistakes m where m.group_id = p_group and m.match_id = v_match and m.user_id = v_uid;
  insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec,
                                        severity, tier, gold, garbage_time, auto_detected, has_video)
  select p_group, v_match, v_uid, (r.n - 1)::smallint, r.v->>'slug', btrim(r.v->>'label'), r.v->>'category',
         round((r.v->>'gameTimeSec')::numeric)::integer, round((r.v->>'severity')::numeric)::smallint,
         nullif(r.v->>'tier', ''), case when jsonb_typeof(r.v->'gold') = 'number' then round((r.v->>'gold')::numeric)::integer end,
         coalesce((r.v->>'garbageTime')::boolean, false), coalesce((r.v->>'autoDetected')::boolean, false),
         coalesce((r.v->>'hasVideo')::boolean, false)
  from jsonb_array_elements(p_mistakes) with ordinality as r(v, n);

  return jsonb_build_object('stored', true, 'rosterKeys', to_jsonb(v_keys));
end;
$$;
revoke all on function public.submit_team_lab_game(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.submit_team_lab_game(uuid, jsonb, jsonb) to authenticated;

-- ── 4. A teammate's send ───────────────────────────────────────────────────────────────────────────────────────────

-- p_game: { matchId, puuid (the TARGET's), champion, role, win, playedAt, durationSec, allies: [5 puuids] }
-- p_mistakes: as submit_team_lab_game (autoDetected and hasVideo are ignored: always true / false).
-- Answers { stored: true, rosterKeys } or { stored: false, reason: 'OWN_COPY' | 'COVERED' | 'DISMISSED' }.
create or replace function public.submit_team_lab_peer_game(p_group uuid, p_target uuid, p_game jsonb, p_mistakes jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_match   text;
  v_puuid   text;
  v_allies  text[];
  v_keys    text[];
  v_played  timestamptz;
  v_win     boolean;
  v_count   integer;
  v_target  text;
  v_owner   uuid;
  v_found   boolean;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid) then
    raise exception 'NOT_A_ROSTER_PLAYER' using errcode = '42501';
  end if;
  if not private.team_lab_author_shares(p_group, v_uid) then
    raise exception 'NO_CONSENT' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_uid then
    raise exception 'SELF' using errcode = '22023';
  end if;
  -- TL4: 300 teammate sends per sender per hour (a first sync of 90 days for 4 teammates fits; a flood does not).
  insert into private.team_lab_peer_rate as r (user_id, window_start, n) values (v_uid, now(), 1)
  on conflict (user_id) do update
    set window_start = case when r.window_start < now() - interval '1 hour' then now() else r.window_start end,
        n = case when r.window_start < now() - interval '1 hour' then 1 else r.n + 1 end
  returning r.n into v_count;
  if v_count > 300 then
    raise exception 'RATE_LIMITED' using errcode = '54000';
  end if;
  -- TL2: the refusal takes the same lock: it waits for this send, or this send sees it.
  perform private.team_lab_peer_lock(p_target);
  v_target := private.team_lab_peer_target_ok(p_group, p_target);
  if v_target is not null then
    raise exception '%', v_target using errcode = '42501';
  end if;

  if p_game is null or jsonb_typeof(p_game) <> 'object'
     or jsonb_typeof(p_game->'matchId') is distinct from 'string'
     or jsonb_typeof(p_game->'puuid') is distinct from 'string'
     or jsonb_typeof(p_game->'champion') is distinct from 'string'
     or jsonb_typeof(p_game->'win') is distinct from 'boolean'
     or jsonb_typeof(p_game->'playedAt') is distinct from 'string'
     or jsonb_typeof(p_game->'durationSec') is distinct from 'number'
     or jsonb_typeof(p_game->'allies') is distinct from 'array'
     or jsonb_array_length(p_game->'allies') <> 5
     or exists (select 1 from jsonb_array_elements(p_game->'allies') a where jsonb_typeof(a) <> 'string' or (a #>> '{}') !~ '^[A-Za-z0-9_-]{20,100}$')
     or (p_game ? 'role' and jsonb_typeof(p_game->'role') not in ('string', 'null')) then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  v_match := p_game->>'matchId';
  v_puuid := p_game->>'puuid';
  v_win := (p_game->>'win')::boolean;
  select array_agg(distinct a #>> '{}' order by a #>> '{}') into v_allies from jsonb_array_elements(p_game->'allies') a;
  if cardinality(v_allies) <> 5 then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  begin
    v_played := (p_game->>'playedAt')::timestamptz;
  exception when others then
    raise exception 'BAD_GAME' using errcode = '22023';
  end;
  if v_played < now() - interval '120 days' or v_played > now() + interval '5 minutes' then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;

  -- The target played it, under one of their verified puuids, on that side…
  if not (v_puuid = any (v_allies))
     or not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = p_target and p.puuid = v_puuid) then
    raise exception 'NOT_TARGET_GAME' using errcode = '42501';
  end if;
  -- …and so did the sender (they hold that game because they played it with the target).
  if not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid and p.puuid = any (v_allies)) then
    raise exception 'NOT_MY_GAME' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct p.player_key order by p.player_key), '{}') into v_keys
  from private.team_lab_players(p_group) p where p.puuid = any (v_allies);
  if cardinality(v_keys) < private.team_lab_min_players() then
    raise exception 'NOT_A_TEAM_GAME' using errcode = '22023';
  end if;

  if p_mistakes is null or jsonb_typeof(p_mistakes) <> 'array' or jsonb_array_length(p_mistakes) > 200
     or exists (
       select 1 from jsonb_array_elements(p_mistakes) r
       where jsonb_typeof(r) <> 'object'
          or jsonb_typeof(r->'slug') is distinct from 'string'
          or jsonb_typeof(r->'label') is distinct from 'string'
          or jsonb_typeof(r->'category') is distinct from 'string'
          or jsonb_typeof(r->'gameTimeSec') is distinct from 'number'
          or jsonb_typeof(r->'severity') is distinct from 'number'
          or (r ? 'tier' and jsonb_typeof(r->'tier') not in ('string', 'null'))
          or (r ? 'gold' and jsonb_typeof(r->'gold') not in ('number', 'null'))
          or (r ? 'garbageTime' and jsonb_typeof(r->'garbageTime') <> 'boolean')
          -- TL1: only the detectors' tags (no free text in a teammate's name).
          or not exists (select 1 from private.team_lab_detector_tags d where d.slug = r->>'slug')
     ) then
    raise exception 'BAD_MISTAKES' using errcode = '22023';
  end if;

  -- The player dismissed this whole game: nothing comes back.
  if exists (select 1 from public.team_lab_peer_verdicts v where v.group_id = p_group and v.match_id = v_match and v.user_id = p_target and v.tag_slug = '*') then
    return jsonb_build_object('stored', false, 'reason', 'DISMISSED');
  end if;
  -- The player's own line, or another teammate's copy, is already there.
  select true, g.submitted_by into v_found, v_owner from public.team_lab_games g
  where g.group_id = p_group and g.match_id = v_match and g.user_id = p_target;
  if v_found and v_owner is null then
    return jsonb_build_object('stored', false, 'reason', 'OWN_COPY');
  end if;
  if v_found and v_owner <> v_uid then
    return jsonb_build_object('stored', false, 'reason', 'COVERED');
  end if;

  delete from public.team_lab_games g where g.group_id = p_group and g.played_at < now() - interval '120 days';
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and not (m.match_id = v_match and m.user_id = p_target);
  if v_count + jsonb_array_length(p_mistakes) > 50000 then
    raise exception 'GROUP_FULL' using errcode = '54000';
  end if;
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and m.user_id = p_target and m.match_id <> v_match;
  if v_count + jsonb_array_length(p_mistakes) > 15000 then
    raise exception 'PLAYER_FULL' using errcode = '54000';
  end if;
  select count(*) into v_count from public.team_lab_mistakes m
  join public.team_lab_games g on g.group_id = m.group_id and g.match_id = m.match_id and g.user_id = m.user_id
  where g.submitted_by = v_uid and not (m.group_id = p_group and m.match_id = v_match and m.user_id = p_target);
  if v_count + jsonb_array_length(p_mistakes) > 15000 then
    raise exception 'SENDER_FULL' using errcode = '54000';
  end if;

  -- Written only over nothing or over this sender's own copy (a concurrent own send keeps its line).
  insert into public.team_lab_games as g (group_id, match_id, user_id, puuid, champion, role, win, played_at, duration_sec, allies, roster_keys, has_video, submitted_at, submitted_by)
  values (p_group, v_match, p_target, v_puuid, p_game->>'champion', nullif(p_game->>'role', ''), v_win, v_played,
          round((p_game->>'durationSec')::numeric)::integer, v_allies, v_keys, false, now(), v_uid)
  on conflict (group_id, match_id, user_id) do update
    set puuid = excluded.puuid, champion = excluded.champion, role = excluded.role, win = excluded.win,
        played_at = excluded.played_at, duration_sec = excluded.duration_sec, allies = excluded.allies,
        roster_keys = excluded.roster_keys, submitted_at = excluded.submitted_at
    where g.submitted_by = v_uid;
  if not found then
    return jsonb_build_object('stored', false, 'reason', 'COVERED');
  end if;

  delete from public.team_lab_mistakes m where m.group_id = p_group and m.match_id = v_match and m.user_id = p_target;
  -- The player's verdicts apply again: dismissed lines stay out, corrected tiers stay corrected.
  insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec,
                                        severity, tier, gold, garbage_time, auto_detected, has_video)
  select p_group, v_match, p_target, (row_number() over (order by k.n) - 1)::smallint, k.slug, k.label, k.category, k.t,
         k.severity, coalesce(vt.tier, k.tier), k.gold, k.garbage, true, false
  from (
    -- TL1: the label and category of the server's table, whatever the sender wrote.
    select r.n, d.slug, d.label, d.category,
           round((r.v->>'gameTimeSec')::numeric)::integer as t, round((r.v->>'severity')::numeric)::smallint as severity,
           nullif(r.v->>'tier', '') as tier, case when jsonb_typeof(r.v->'gold') = 'number' then round((r.v->>'gold')::numeric)::integer end as gold,
           coalesce((r.v->>'garbageTime')::boolean, false) as garbage
    from jsonb_array_elements(p_mistakes) with ordinality as r(v, n)
    join private.team_lab_detector_tags d on d.slug = r.v->>'slug'
  ) k
  left join public.team_lab_peer_verdicts vt on vt.group_id = p_group and vt.match_id = v_match and vt.user_id = p_target
    and vt.tag_slug = k.slug and vt.game_time_sec = k.t and vt.verdict = 'tier'
  where not exists (select 1 from public.team_lab_peer_verdicts vd where vd.group_id = p_group and vd.match_id = v_match and vd.user_id = p_target
                      and vd.tag_slug = k.slug and vd.game_time_sec = k.t and vd.verdict = 'dismissed');

  return jsonb_build_object('stored', true, 'rosterKeys', to_jsonb(v_keys));
end;
$$;
revoke all on function public.submit_team_lab_peer_game(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.submit_team_lab_peer_game(uuid, uuid, jsonb, jsonb) to authenticated;

-- ── 5. The player's verdicts on what was detected for them ─────────────────────────────────────────────────────────

-- p_slug null = the whole game (p_verdict 'dismissed'). p_verdict 'dismissed' | 'tier' (with p_tier). Answers the lines
-- changed. Only on a teammate's detection made for the caller.
create or replace function public.review_team_lab_detection(p_group uuid, p_match text, p_slug text, p_game_time integer, p_verdict text, p_tier text default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n   integer;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.team_lab_games g where g.group_id = p_group and g.match_id = p_match and g.user_id = v_uid and g.submitted_by is not null) then
    raise exception 'NOT_A_DETECTION' using errcode = '42501';
  end if;
  if p_verdict not in ('dismissed', 'tier') or (p_verdict = 'tier' and (p_slug is null or p_tier is null or p_tier not in ('fatal', 'critical', 'medium', 'trivial'))) then
    raise exception 'BAD_VERDICT' using errcode = '22023';
  end if;

  if p_slug is null then
    if p_verdict <> 'dismissed' then
      raise exception 'BAD_VERDICT' using errcode = '22023';
    end if;
    insert into public.team_lab_peer_verdicts (group_id, match_id, user_id, tag_slug, game_time_sec, verdict, tier)
    values (p_group, p_match, v_uid, '*', -1, 'dismissed', null)
    on conflict (group_id, match_id, user_id, tag_slug, game_time_sec) do nothing;
    delete from public.team_lab_games g where g.group_id = p_group and g.match_id = p_match and g.user_id = v_uid and g.submitted_by is not null;
    get diagnostics v_n = row_count;
    return v_n;
  end if;

  if p_slug !~ '^[a-z0-9-]{1,64}$' or p_game_time is null or p_game_time not between 0 and 7200 then
    raise exception 'BAD_VERDICT' using errcode = '22023';
  end if;
  if not exists (select 1 from public.team_lab_mistakes m where m.group_id = p_group and m.match_id = p_match and m.user_id = v_uid
                   and m.tag_slug = p_slug and m.game_time_sec = p_game_time) then
    raise exception 'NO_SUCH_MISTAKE' using errcode = '22023';
  end if;
  insert into public.team_lab_peer_verdicts (group_id, match_id, user_id, tag_slug, game_time_sec, verdict, tier)
  values (p_group, p_match, v_uid, p_slug, p_game_time, p_verdict, case when p_verdict = 'tier' then p_tier end)
  on conflict (group_id, match_id, user_id, tag_slug, game_time_sec) do update set verdict = excluded.verdict, tier = excluded.tier, created_at = now();
  if p_verdict = 'dismissed' then
    delete from public.team_lab_mistakes m where m.group_id = p_group and m.match_id = p_match and m.user_id = v_uid
      and m.tag_slug = p_slug and m.game_time_sec = p_game_time;
  else
    update public.team_lab_mistakes m set tier = p_tier where m.group_id = p_group and m.match_id = p_match and m.user_id = v_uid
      and m.tag_slug = p_slug and m.game_time_sec = p_game_time;
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.review_team_lab_detection(uuid, text, text, integer, text, text) from public, anon;
grant execute on function public.review_team_lab_detection(uuid, text, text, integer, text, text) to authenticated;

-- ── 6. Refusing the detection ──────────────────────────────────────────────────────────────────────────────────────

-- Answers whether teammates may now detect the caller's mistakes. Refusing deletes every detection made for the caller
-- (all groups) and their verdicts.
create or replace function public.set_team_lab_peer_detection(p_allow boolean)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if p_allow is null then
    raise exception 'BAD_VALUE' using errcode = '22023';
  end if;
  -- TL2: the same lock as the sends for me (a send in flight finishes first, its lines are then deleted).
  perform private.team_lab_peer_lock(v_uid);
  if p_allow then
    delete from public.team_lab_peer_optout o where o.user_id = v_uid;
  else
    insert into public.team_lab_peer_optout (user_id) values (v_uid) on conflict (user_id) do nothing;
    delete from public.team_lab_games g where g.user_id = v_uid and g.submitted_by is not null;
    delete from public.team_lab_peer_verdicts v where v.user_id = v_uid;
  end if;
  return p_allow;
end;
$$;
revoke all on function public.set_team_lab_peer_detection(boolean) from public, anon;
grant execute on function public.set_team_lab_peer_detection(boolean) to authenticated;

-- ── 7. Leaving the group: the lines sent for others go too ─────────────────────────────────────────────────────────

create or replace function private.team_lab_forget_peer_on_leave()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.team_lab_games g where g.group_id = old.group_id and g.submitted_by = old.user_id;
  delete from public.team_lab_peer_verdicts v where v.group_id = old.group_id and v.user_id = old.user_id;
  return old;
end;
$$;
revoke all on function private.team_lab_forget_peer_on_leave() from public, anon, authenticated;
drop trigger if exists team_lab_peer_member_left on public.group_members;
create trigger team_lab_peer_member_left after delete on public.group_members
  for each row execute function private.team_lab_forget_peer_on_leave();
