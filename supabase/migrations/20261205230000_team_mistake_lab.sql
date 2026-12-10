-- Team Mistake Lab (05/12/2026, DECISIONS 05/12 « Labo d'erreurs d'équipe »). WRITTEN, NOT APPLIED: Cyber review, PGlite
-- test by Back, then the user's go. Re-runnable. Rollback: supabase/rollback/20261205230000_rollback.sql.
-- No Realtime publication.
-- ORDER: apply AFTER 20261130120000_group_roster_roles.sql (roles) and 20261202160000_member_linked_accounts.sql
-- (member_riot_accounts): the roster function below reads both (a SQL function is checked when it is created).
--
-- User (05/12): « je veux un labo d'erreurs pour l'équipe, qui enregistre les erreurs de tous les joueurs quand ils
-- jouent ensemble uniquement (que quand il y a 5 joueurs de l'équipe, sub compris) ».
--
-- The mistakes live on each player's PC (Prisma/SQLite). Each player's app sends, for its OWN games only, the minimal
-- lines of the games that pass the rule; the group's roster players and staff read them back.
--
-- 1. private.team_lab_players(group): the team's roster, one row per (player, verified puuid). A player is a member or
--    a guest (not merged) whose roles hold 'starter' or 'sub' (group_roster_roles: the single source of truth; trial
--    players and staff who do not play are out). Puuids: only server-verified ones (group_members.puuid,
--    member_riot_accounts.puuid, group_guest_players.puuid with puuid_status 'verified', written by the verification
--    functions only). A guest whose puuid is also a member's is left out (the same person never counts twice, as
--    src/lib/sessionRosterCore.sessionMembers). public.team_lab_roster(group) gives it to a member, with names.
-- 2. team_lab_games: one row per group, match and author (the player who sent it): champion, role, result, date,
--    duration, the five puuids of the author's side (allies) and the roster players among them (roster_keys, written
--    by the server). team_lab_mistakes: the author's mistakes of that game, minimal lines: tag (slug, label,
--    category), game time, severity, tier, gold cost, garbage time, auto-detected, whether the author has the video.
--    No free text (the player's notes stay on the PC).
--    Read (RLS): the group's roster players (team_lab_players) and staff (private.is_group_staff, plus the manager
--    role), only while the author is still a member of the group and their « share my reviews » consent for it is on
--    (group_sharing.share_reviews, a missing row = on, as everywhere else).
--    Write: only through public.submit_team_lab_game, which checks that
--      - the caller is a roster player of the group (a member with starter or sub), with that consent on;
--      - the game's author puuid is one of the caller's verified puuids and is among the five allies;
--      - the five allies are five distinct well-formed puuids, and at least TEAM_LAB_MIN_PLAYERS (5) roster players
--        are among them (src/lib/teamMistakeLabCore.ts TEAM_LAB_MIN_PLAYERS: change both together);
--      - (Cyber LB2) no « first sender wins »: each author owns only their own line, so a copy that disagrees with
--        another one (side or result) is accepted; the Lab reads the result the majority of the copies give
--        (src/lib/teamMistakeLabCore.ts teamGames). A false copy of a real or future match id cannot block the honest
--        ones;
--      - the date is within the kept window (120 days) and not in the future, the sizes (200 mistakes per game,
--        50,000 per group, 15,000 per player).
--    It replaces the caller's lines of that game atomically (a mistake deleted on the PC disappears at the next send).
-- 3. public.forget_team_lab(group): the caller deletes their own lines (of one group, or of all of them with null).
--    Turning « share my reviews » off for a group, or leaving it, deletes the player's lines of that group (triggers).
--    Lines older than 120 days are deleted at each write of the group (the Lab shows 90 days at most).
--
-- Trust: the allies come from the author's app (the Riot match it holds); the server cannot read Riot. What a player
-- could fake is bounded: only their own mistakes, only under their own verified puuid, and the five allies must be
-- verified roster puuids (the same five other players' apps would send). Cost: a few hundred bytes per mistake, a
-- few thousand lines per group at most. No cron.

-- ── 1. The roster ────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function private.team_lab_players(p_group uuid)
returns table (player_key text, user_id uuid, puuid text)
language sql stable security definer set search_path = ''
as $$
  with members as (
    select m.user_id
    from public.group_members m
    where m.group_id = p_group and m.roles && array['starter', 'sub']::text[]
  ), member_puuids as (
    select m.user_id, gm.puuid
    from members m
    join public.group_members gm on gm.group_id = p_group and gm.user_id = m.user_id
    where gm.puuid_status = 'verified' and gm.puuid is not null
    union
    select m.user_id, a.puuid
    from members m
    join public.member_riot_accounts a on a.user_id = m.user_id
    where a.puuid_status = 'verified' and a.puuid is not null
  )
  select mp.user_id::text, mp.user_id, mp.puuid
  from member_puuids mp
  union all
  select 'guest:' || g.id::text, null::uuid, g.puuid
  from public.group_guest_players g
  where g.group_id = p_group
    and g.merged_user_id is null
    and g.roles && array['starter', 'sub']::text[]
    and g.puuid_status = 'verified' and g.puuid is not null
    and not exists (select 1 from member_puuids mp where mp.puuid = g.puuid)
$$;
revoke all on function private.team_lab_players(uuid) from public, anon, authenticated;

-- The least number of roster players on the author's side for a game to count (TEAM_LAB_MIN_PLAYERS in the app).
create or replace function private.team_lab_min_players()
returns integer
language sql immutable set search_path = ''
as $$ select 5 $$;
revoke all on function private.team_lab_min_players() from public, anon, authenticated;

-- May this viewer read the team lab of the group? Its roster players (starter or sub) and its staff (manager
-- included). Cyber LB4: a light test run on every row read (not the whole roster with its puuids).
create or replace function private.team_lab_viewer(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user is not null and exists (
    select 1 from public.group_members m
    where m.group_id = p_group and m.user_id = p_user
      and (m.roles && array['starter', 'sub']::text[] or m.roles && array['owner', 'coach', 'analyst', 'manager']::text[] or m.role in ('owner', 'coach', 'analyst', 'manager'))
  )
$$;
revoke all on function private.team_lab_viewer(uuid, uuid) from public, anon, authenticated;

-- Does this author share their reviews with the group (a missing sharing row = on)?
create or replace function private.team_lab_author_shares(p_group uuid, p_author uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = p_author)
     and coalesce((select s.share_reviews from public.group_sharing s where s.group_id = p_group and s.user_id = p_author), true)
$$;
revoke all on function private.team_lab_author_shares(uuid, uuid) from public, anon, authenticated;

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
      select jsonb_agg(jsonb_build_object('key', x.player_key, 'userId', x.user_id, 'name', x.name, 'puuids', x.puuids) order by x.name, x.player_key)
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

-- ── 2. The tables ────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.team_lab_games (
  group_id     uuid not null references public.groups (id) on delete cascade,
  match_id     text not null check (match_id ~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$'),
  user_id      uuid not null references auth.users (id) on delete cascade,
  puuid        text not null check (puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  champion     text not null check (champion ~ '^[A-Za-z0-9]{1,32}$'),
  role         text check (role is null or role in ('TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY')),
  win          boolean not null,
  played_at    timestamptz not null,
  duration_sec integer not null check (duration_sec between 0 and 7200),
  allies       text[] not null check (cardinality(allies) = 5),
  roster_keys  text[] not null check (cardinality(roster_keys) between 1 and 5),
  has_video    boolean not null default false,
  submitted_at timestamptz not null default now(),
  primary key (group_id, match_id, user_id)
);
create index if not exists team_lab_games_group_played_idx on public.team_lab_games (group_id, played_at desc);
create index if not exists team_lab_games_user_idx on public.team_lab_games (user_id);

create table if not exists public.team_lab_mistakes (
  group_id      uuid not null,
  match_id      text not null,
  user_id       uuid not null,
  ord           smallint not null check (ord between 0 and 199),
  tag_slug      text not null check (tag_slug ~ '^[a-z0-9-]{1,64}$'),
  tag_label     text not null check (length(btrim(tag_label)) between 1 and 60),
  tag_category  text not null check (tag_category in ('macro', 'micro', 'vision', 'economy', 'draft')),
  game_time_sec integer not null check (game_time_sec between 0 and 7200),
  severity      smallint not null check (severity between 1 and 3),
  tier          text check (tier is null or tier in ('fatal', 'critical', 'medium', 'trivial')),
  gold          integer check (gold is null or gold between -50000 and 50000),
  garbage_time  boolean not null default false,
  auto_detected boolean not null default false,
  has_video     boolean not null default false,
  primary key (group_id, match_id, user_id, ord),
  foreign key (group_id, match_id, user_id) references public.team_lab_games (group_id, match_id, user_id) on delete cascade
);

alter table public.team_lab_games enable row level security;
alter table public.team_lab_mistakes enable row level security;
revoke all on table public.team_lab_games from public, anon, authenticated;
revoke all on table public.team_lab_mistakes from public, anon, authenticated;
grant select on table public.team_lab_games to authenticated;
grant select on table public.team_lab_mistakes to authenticated;

-- The policies run with the reader's rights: they call this one helper, the only one granted to authenticated
-- (Back, PGlite 05/12: calling team_lab_viewer and team_lab_author_shares directly failed with « permission denied »
-- for every reader). It takes no user argument: the caller can only ask about themself, and learns nothing about an
-- author's consent in a group they cannot read.
create or replace function private.team_lab_can_read(p_group uuid, p_author uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.team_lab_viewer(p_group, (select auth.uid())) and private.team_lab_author_shares(p_group, p_author)
$$;
revoke all on function private.team_lab_can_read(uuid, uuid) from public, anon;
grant execute on function private.team_lab_can_read(uuid, uuid) to authenticated;

drop policy if exists team_lab_games_select on public.team_lab_games;
create policy team_lab_games_select on public.team_lab_games for select to authenticated
  using (private.team_lab_can_read(group_id, user_id));
drop policy if exists team_lab_mistakes_select on public.team_lab_mistakes;
create policy team_lab_mistakes_select on public.team_lab_mistakes for select to authenticated
  using (private.team_lab_can_read(group_id, user_id));

-- ── 3. Writing ───────────────────────────────────────────────────────────────────────────────────────────────────

-- p_game: { matchId, puuid, champion, role, win, playedAt, durationSec, allies: [5 puuids], hasVideo }
-- p_mistakes: [{ slug, label, category, gameTimeSec, severity, tier, gold, garbageTime, autoDetected, hasVideo }]
-- Answers { stored: true, rosterKeys }.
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

  -- The game.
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

  -- The author played it, under one of their own verified puuids, on that side.
  if not (v_puuid = any (v_allies))
     or not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid and p.puuid = v_puuid) then
    raise exception 'NOT_MY_GAME' using errcode = '42501';
  end if;

  -- The rule: at least 5 roster players (starters and subs) on the author's side.
  select coalesce(array_agg(distinct p.player_key order by p.player_key), '{}') into v_keys
  from private.team_lab_players(p_group) p where p.puuid = any (v_allies);
  if cardinality(v_keys) < private.team_lab_min_players() then
    raise exception 'NOT_A_TEAM_GAME' using errcode = '22023';
  end if;

  -- Cyber LB2: no comparison with the other copies of the match (the first sender would win, and a false copy could
  -- block the honest ones). Each author owns their line; the Lab keeps the majority's result when copies disagree.

  -- The mistakes.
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

  -- Kept 120 days; at most 50,000 mistakes per group and 15,000 per player (Cyber LB5: one player cannot fill the group).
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

  insert into public.team_lab_games as g (group_id, match_id, user_id, puuid, champion, role, win, played_at, duration_sec, allies, roster_keys, has_video, submitted_at)
  values (p_group, v_match, v_uid, v_puuid, p_game->>'champion', nullif(p_game->>'role', ''), v_win, v_played,
          round((p_game->>'durationSec')::numeric)::integer, v_allies, v_keys, coalesce((p_game->>'hasVideo')::boolean, false), now())
  on conflict (group_id, match_id, user_id) do update
    set puuid = excluded.puuid, champion = excluded.champion, role = excluded.role, win = excluded.win,
        played_at = excluded.played_at, duration_sec = excluded.duration_sec, allies = excluded.allies,
        roster_keys = excluded.roster_keys, has_video = excluded.has_video, submitted_at = excluded.submitted_at;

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

-- The caller's own lines: of one group, or of every group (null).
create or replace function public.forget_team_lab(p_group uuid default null)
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
  delete from public.team_lab_games g where g.user_id = v_uid and (p_group is null or g.group_id = p_group);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.forget_team_lab(uuid) from public, anon;
grant execute on function public.forget_team_lab(uuid) to authenticated;

-- Consent off, or the player leaves the group: their lines of that group go.
create or replace function private.team_lab_forget_on_consent_off()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(old.share_reviews, true) and not coalesce(new.share_reviews, true) then
    delete from public.team_lab_games g where g.group_id = new.group_id and g.user_id = new.user_id;
  end if;
  return new;
end;
$$;
revoke all on function private.team_lab_forget_on_consent_off() from public, anon, authenticated;
drop trigger if exists team_lab_consent_off on public.group_sharing;
create trigger team_lab_consent_off after update of share_reviews on public.group_sharing
  for each row execute function private.team_lab_forget_on_consent_off();

-- A sharing row created with the consent already off forgets too (the apps upsert the row).
create or replace function private.team_lab_forget_on_consent_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(new.share_reviews, true) then
    delete from public.team_lab_games g where g.group_id = new.group_id and g.user_id = new.user_id;
  end if;
  return new;
end;
$$;
revoke all on function private.team_lab_forget_on_consent_insert() from public, anon, authenticated;
drop trigger if exists team_lab_consent_insert on public.group_sharing;
create trigger team_lab_consent_insert after insert on public.group_sharing
  for each row execute function private.team_lab_forget_on_consent_insert();

create or replace function private.team_lab_forget_on_leave()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.team_lab_games g where g.group_id = old.group_id and g.user_id = old.user_id;
  return old;
end;
$$;
revoke all on function private.team_lab_forget_on_leave() from public, anon, authenticated;
drop trigger if exists team_lab_member_left on public.group_members;
create trigger team_lab_member_left after delete on public.group_members
  for each row execute function private.team_lab_forget_on_leave();
