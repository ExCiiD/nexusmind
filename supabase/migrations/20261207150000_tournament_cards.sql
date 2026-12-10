-- Tournament cards (07/12/2026, DECISIONS « Cartes de tournoi : MVP validée, participants, staff aléatoire » and
-- « Carte MVP du tournoi »; specs docs/notes/CARTE_MVP_TOURNOI_06-12.md, docs/notes/CARTES_TOURNOI_2_06-12.md; the app's
-- rules in src/lib/tournamentCardsCore.ts). WRITTEN, NOT APPLIED: Cyber review, PGlite test
-- (scripts/test-tournament-cards.mjs), then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261207150000_rollback.sql.
-- ORDER: after 20261204170000_tournaments (tournaments, tournament_player_records, can_manage_tournaments, forbid_unless),
-- 20261204150000_planning_staff_roles (coach_level) and 20261206180000_staff_xp_server (staff_xp_ledger: read when present).
--
-- 1. public.tournament_cards: the cards given at a tournament's close, a snapshot that outlives the tournament and the
--    group for its holder (like tournament_player_records): tier (participant, mvp, staff), seed (tournament:user), the
--    tournament's identity, and per tier the MVP's combination of pieces, edition, series and serial, the participant's
--    frame, the staff member's role, rarity, title and draw number; the champion shown; a stats snapshot. Read by the
--    group's members and by the holder; written only by the RPCs below.
-- 2. public.tournament_card_awards: the manager's confirm-or-override step, one row a tournament: the MVP computed by
--    the app, the MVP kept by the manager (null: no MVP), who gave the cards and when.
-- 3. public.award_tournament_cards(tournament, payload): the tournament's managers (can_manage_tournaments), once, on a
--    finished tournament. The server decides what could be forged:
--      - the MVP must have played 60 % of the team's games (tournament_player_records: played × 100 ≥ total × 60);
--      - the MVP's combination: the first of 64 candidates derived from the seed (md5 of tournament:user and k) that the
--        player never received (unique index); the participant's frame from the seed too (Cyber TC2: nothing chosen by
--        the client);
--      - the edition (couronnée: place 1; invaincu: no match lost), the series (MVP titles in a row in the group) and
--        the serial (the group's MVP cards);
--      - the staff draw (Cyber TC1): random at the award (gen_random_uuid, the server's strong random), stored, never
--        re-rolled: rarity (commune 70 %, rare 24 %, épique 5 %, mythique 1 %), title (8 a role), draw number; the
--        contribution read from the staff XP ledger;
--      - a real tournament (Cyber TC1): one of our matches with a result and one player with games at least; and at most
--        TOURNAMENT_CARD_AWARDS_A_WEEK (3) awards a group in 7 rolling days (LIMIT);
--      - the champion's skin: the member's Lobby card skin when it is the same champion, else the base skin.
--    The app sends the per-game stats it computed from the games' bodies (KDA, MVP score average, best match…): bounded,
--    only known keys, for players of the tournament's records.
-- 4. public.get_player_tournament_cards(user): a player's cards, with the trophy room's rule (the player, a member of one
--    of their groups, any signed-in user when their trophy room is public). public.mark_tournament_card_seen(card): the
--    holder's first view (the reveal plays once).

-- ── 1. Tables ─────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.tournament_cards (
  id               uuid primary key default gen_random_uuid(),
  tournament_id    uuid references public.tournaments (id) on delete set null,
  group_id         uuid references public.groups (id) on delete set null,
  user_id          uuid not null references auth.users (id) on delete cascade,
  tier             text not null check (tier in ('participant', 'mvp', 'staff')),
  seed             text not null check (char_length(seed) between 1 and 100),
  display_name     text check (display_name is null or char_length(display_name) <= 64),
  -- The tournament's identity, at the close.
  tournament_name  text not null check (char_length(tournament_name) between 1 and 80),
  color            text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path        text check (logo_path is null or char_length(logo_path) <= 200),
  group_name       text check (group_name is null or char_length(group_name) <= 120),
  starts_on        date,
  finished_on      date not null,
  place_from       smallint,
  place_to         smallint,
  -- MVP.
  combo            jsonb,
  combo_key        text check (combo_key is null or combo_key ~ '^[A-H]-[A-H]-[A-H]-[A-H]-[A-D]-[A-D]-[A-C]$'),
  edition          text check (edition is null or edition in ('standard', 'invaincu', 'couronnee')),
  undefeated       boolean not null default false,
  series           smallint not null default 0 check (series between 0 and 999),
  serial           integer check (serial is null or serial between 1 and 100000),
  -- Participant: the slate, steel or veined slate frame.
  frame            smallint check (frame is null or frame between 1 and 3),
  -- Staff.
  staff_role       text check (staff_role is null or staff_role in ('owner', 'coach', 'assistant_coach', 'analyst', 'manager')),
  rarity           text check (rarity is null or rarity in ('commune', 'rare', 'epique', 'mythique')),
  title_key        text check (title_key is null or title_key ~ '^(owner|coach|assistant_coach|analyst|manager)\.[0-7]$'),
  draw_no          smallint check (draw_no is null or draw_no between 0 and 9999),
  -- The skin shown (Data Dragon id, skin number); null: a staff member without a favourite (their role's emblem).
  champion         text check (champion is null or champion ~ '^[A-Za-z0-9]{1,40}$'),
  skin_num         smallint not null default 0 check (skin_num between 0 and 999),
  stats            jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) <= 4096),
  awarded_by       uuid references auth.users (id) on delete set null,
  awarded_at       timestamptz not null default now(),
  seen_at          timestamptz,
  unique (tournament_id, user_id, tier),
  constraint tournament_cards_mvp_fields check (tier <> 'mvp' or (combo is not null and combo_key is not null and edition is not null and serial is not null)),
  constraint tournament_cards_staff_fields check (tier <> 'staff' or (staff_role is not null and rarity is not null and title_key is not null and draw_no is not null)),
  constraint tournament_cards_participant_fields check (tier <> 'participant' or frame is not null)
);
-- One MVP a tournament; a combination never twice for the same player.
create unique index if not exists tournament_cards_one_mvp on public.tournament_cards (tournament_id) where tier = 'mvp';
create unique index if not exists tournament_cards_combo_once on public.tournament_cards (user_id, combo_key) where combo_key is not null;
create index if not exists tournament_cards_user_idx on public.tournament_cards (user_id);
create index if not exists tournament_cards_group_idx on public.tournament_cards (group_id, tier);
create index if not exists tournament_cards_awarded_by_idx on public.tournament_cards (awarded_by);

create table if not exists public.tournament_card_awards (
  tournament_id     uuid primary key references public.tournaments (id) on delete cascade,
  group_id          uuid not null references public.groups (id) on delete cascade,
  auto_mvp_user_id  uuid references auth.users (id) on delete set null,
  mvp_user_id       uuid references auth.users (id) on delete set null,
  overridden        boolean not null default false,
  cards             smallint not null default 0,
  awarded_by        uuid references auth.users (id) on delete set null,
  awarded_at        timestamptz not null default now()
);
create index if not exists tournament_card_awards_group_idx on public.tournament_card_awards (group_id);
create index if not exists tournament_card_awards_auto_idx on public.tournament_card_awards (auto_mvp_user_id);
create index if not exists tournament_card_awards_mvp_idx on public.tournament_card_awards (mvp_user_id);
create index if not exists tournament_card_awards_by_idx on public.tournament_card_awards (awarded_by);

alter table public.tournament_cards enable row level security;
alter table public.tournament_card_awards enable row level security;
revoke all on table public.tournament_cards, public.tournament_card_awards from public, anon, authenticated;
grant select on table public.tournament_cards, public.tournament_card_awards to authenticated;

-- The group's members read its cards; a holder reads their own (in every group, and after leaving or its deletion).
drop policy if exists tournament_cards_select on public.tournament_cards;
create policy tournament_cards_select on public.tournament_cards for select to authenticated
  using ((group_id is not null and private.group_role(group_id) is not null) or user_id = (select auth.uid()));
drop policy if exists tournament_card_awards_select on public.tournament_card_awards;
create policy tournament_card_awards_select on public.tournament_card_awards for select to authenticated
  using (private.group_role(group_id) is not null);

-- ── 2. Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────

-- A member's staff role for the card (tournamentCardsCore.staffRoleOf): owner, then manager, coach (head or assistant)
-- and analyst, from role or staff_roles; null for a player.
create or replace function private.tournament_staff_role(p_group uuid, p_user uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when m.role = 'owner' then 'owner'
    when m.role = 'manager' or 'manager' = any (coalesce(m.staff_roles, '{}')) then 'manager'
    when m.role = 'coach' or 'coach' = any (coalesce(m.staff_roles, '{}')) then
      case when m.coach_level = 'assistant' then 'assistant_coach' else 'coach' end
    when m.role = 'analyst' or 'analyst' = any (coalesce(m.staff_roles, '{}')) then 'analyst'
  end
  from public.group_members m where m.group_id = p_group and m.user_id = p_user
$$;
revoke all on function private.tournament_staff_role(uuid, uuid) from public, anon, authenticated;

-- Cyber TC1: a roll 0 … 9,999 drawn at the award, unpredictable (gen_random_uuid uses the server's strong random, as
-- pgcrypto's gen_random_bytes does, without the extension; its first 32 bits are random in a v4 uuid). Stored, so the
-- card never changes.
create or replace function private.tournament_card_random_roll()
returns integer language sql volatile set search_path = ''
as $$ select (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 10000)::integer $$;
revoke all on function private.tournament_card_random_roll() from public, anon, authenticated;

-- Cyber TC2: the MVP's k-th candidate combination, from the seed (tournamentCardsCore.comboFromDigest): the bytes of
-- md5('tournament-card:combo:<seed>:<k>'), one a slot, modulo the slot's pieces.
create or replace function private.tournament_card_combo(p_seed text, p_k integer)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'cadre', substr('ABCDEFGH', get_byte(d, 0) % 8 + 1, 1), 'lisere', substr('ABCDEFGH', get_byte(d, 1) % 8 + 1, 1),
    'sceau', substr('ABCDEFGH', get_byte(d, 2) % 8 + 1, 1), 'fond', substr('ABCDEFGH', get_byte(d, 3) % 8 + 1, 1),
    'coin', substr('ABCD', get_byte(d, 4) % 4 + 1, 1), 'cimier', substr('ABCD', get_byte(d, 5) % 4 + 1, 1),
    'foil', substr('ABC', get_byte(d, 6) % 3 + 1, 1))
  from (select decode(md5('tournament-card:combo:' || p_seed || ':' || p_k::text), 'hex') as d) x
$$;
revoke all on function private.tournament_card_combo(text, integer) from public, anon, authenticated;

-- Cyber TC2: the participant's frame (1 … 3) from the seed (tournamentCardsCore.frameFromDigest).
create or replace function private.tournament_card_frame(p_seed text)
returns smallint language sql immutable set search_path = ''
as $$ select (get_byte(decode(md5('tournament-card:frame:' || p_seed), 'hex'), 0) % 3 + 1)::smallint $$;
revoke all on function private.tournament_card_frame(text) from public, anon, authenticated;

-- Cyber TC1: the awards a group may make in 7 rolling days.
create or replace function private.tournament_card_awards_a_week()
returns integer language sql immutable set search_path = ''
as $$ select 3 $$;
revoke all on function private.tournament_card_awards_a_week() from public, anon, authenticated;

-- tournamentCardsCore.rarityOfRoll.
create or replace function private.tournament_card_rarity(p_roll integer)
returns text language sql immutable set search_path = ''
as $$ select case when p_roll < 7000 then 'commune' when p_roll < 9400 then 'rare' when p_roll < 9900 then 'epique' else 'mythique' end $$;
revoke all on function private.tournament_card_rarity(integer) from public, anon, authenticated;

-- A number of the payload: null when absent or null, else a number in [lo, hi] (INVALID otherwise).
create or replace function private.tournament_card_num(p jsonb, p_key text, p_lo numeric, p_hi numeric)
returns numeric language plpgsql immutable set search_path = ''
as $$
declare v numeric;
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then return null; end if;
  if jsonb_typeof(p -> p_key) <> 'number' then raise exception 'INVALID' using errcode = '22023'; end if;
  v := (p ->> p_key)::numeric;
  if v < p_lo or v > p_hi then raise exception 'INVALID' using errcode = '22023'; end if;
  return v;
end;
$$;
revoke all on function private.tournament_card_num(jsonb, text, numeric, numeric) from public, anon, authenticated;

-- A text of the payload: null when absent or null, else a string matching the pattern (INVALID otherwise).
create or replace function private.tournament_card_text(p jsonb, p_key text, p_pattern text)
returns text language plpgsql immutable set search_path = ''
as $$
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then return null; end if;
  if jsonb_typeof(p -> p_key) <> 'string' or (p ->> p_key) !~ p_pattern then raise exception 'INVALID' using errcode = '22023'; end if;
  return p ->> p_key;
end;
$$;
revoke all on function private.tournament_card_text(jsonb, text, text) from public, anon, authenticated;

-- The player's stats the app computed (tournamentCardsCore.PlayerCardStats): known keys only, bounded; the rest dropped.
create or replace function private.tournament_card_stats(p jsonb)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  v_champ constant text := '^[A-Za-z0-9]{1,40}$';
  v_best jsonb := null;
  b jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'INVALID' using errcode = '22023'; end if;
  b := p -> 'bestMatch';
  if b is not null and jsonb_typeof(b) = 'object' then
    v_best := jsonb_strip_nulls(jsonb_build_object(
      'opponent', left(private.tournament_card_text(b, 'opponent', '^[^\x00-\x1f]{1,120}$'), 80),
      'champion', private.tournament_card_text(b, 'champion', v_champ),
      'kills', private.tournament_card_num(b, 'kills', 0, 200), 'deaths', private.tournament_card_num(b, 'deaths', 0, 200),
      'assists', private.tournament_card_num(b, 'assists', 0, 200), 'score', private.tournament_card_num(b, 'score', 0, 100),
      'playedAt', private.tournament_card_text(b, 'playedAt', '^\d{4}-\d{2}-\d{2}[0-9T:.+Z-]{0,24}$')));
  elsif b is not null and jsonb_typeof(b) <> 'null' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'games', private.tournament_card_num(p, 'games', 0, 1000), 'wins', private.tournament_card_num(p, 'wins', 0, 1000),
    'kills', private.tournament_card_num(p, 'kills', 0, 100000), 'deaths', private.tournament_card_num(p, 'deaths', 0, 100000),
    'assists', private.tournament_card_num(p, 'assists', 0, 100000), 'kda', private.tournament_card_num(p, 'kda', 0, 1000),
    'winRate', private.tournament_card_num(p, 'winRate', 0, 100), 'avgScore', private.tournament_card_num(p, 'avgScore', 0, 100),
    'mainChampion', private.tournament_card_text(p, 'mainChampion', v_champ),
    'bestChampion', private.tournament_card_text(p, 'bestChampion', v_champ),
    'role', private.tournament_card_text(p, 'role', '^(TOP|JUNGLE|MID|ADC|SUPPORT)$'),
    'bestMatch', v_best));
end;
$$;
revoke all on function private.tournament_card_stats(jsonb) from public, anon, authenticated;

-- A staff member's contribution to the tournament (tournamentCardsCore.STAFF_CONTRIBUTIONS), from the staff XP ledger:
-- their actions not taken back between the tournament's first day (Paris) and its close, on this group's objects only
-- (this tournament's matches and results, the group's scrims, session reviews and drafts, tasks). Zeros when the ledger
-- is not there yet.
create or replace function private.tournament_staff_contribution(p_tournament uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_t public.tournaments;
  v jsonb;
begin
  select * into v_t from public.tournaments where id = p_tournament;
  if v_t.id is null or to_regclass('public.staff_xp_ledger') is null then
    return jsonb_build_object('scrims', 0, 'reviews', 0, 'matches', 0, 'results', 0, 'drafts', 0, 'tasks', 0);
  end if;
  with l as (
    select x.action, x.object_id from public.staff_xp_ledger x
    where x.user_id = p_user and x.revoked_at is null
      and x.created_at >= (v_t.starts_on::timestamp at time zone 'Europe/Paris')
      and x.created_at <= coalesce(v_t.finished_at, now())
      and x.action in ('scrim_prep', 'team_session_review', 'tournament_match', 'match_create', 'tournament_result',
                       'scrim_result', 'prep_draft', 'task_done')
  ), scoped as (
    select l.action from l
    where (l.action in ('tournament_match', 'tournament_result')
           and exists (select 1 from public.tournament_matches m where m.id::text = l.object_id and m.tournament_id = p_tournament))
       or (l.action in ('scrim_prep', 'match_create', 'scrim_result')
           and exists (select 1 from public.scrims s where s.id::text = l.object_id and s.group_id = v_t.group_id))
       or (l.action = 'team_session_review'
           and exists (select 1 from public.team_session_reviews r join public.team_sessions s on s.id = r.session_id
                       where r.id::text = l.object_id and s.group_id = v_t.group_id))
       or (l.action = 'prep_draft'
           and exists (select 1 from public.team_session_drafts d join public.team_sessions s on s.id = d.session_id
                       where d.id::text = l.object_id and s.group_id = v_t.group_id))
       or (l.action = 'task_done'
           and exists (select 1 from public.tasks k where k.id::text = l.object_id and k.group_id = v_t.group_id))
  )
  select jsonb_build_object(
    'scrims', count(*) filter (where action = 'scrim_prep'),
    'reviews', count(*) filter (where action = 'team_session_review'),
    'matches', count(*) filter (where action in ('tournament_match', 'match_create')),
    'results', count(*) filter (where action in ('tournament_result', 'scrim_result')),
    'drafts', count(*) filter (where action = 'prep_draft'),
    'tasks', count(*) filter (where action = 'task_done'))
  into v from scoped;
  return v;
end;
$$;
revoke all on function private.tournament_staff_contribution(uuid, uuid) from public, anon, authenticated;

-- ── 3. RPCs ───────────────────────────────────────────────────────────────────────────────────────────────────────

-- p: { mvp_user_id: uuid | null, auto_mvp_user_id: uuid | null, mvp_champion: text | null, players: [{ user_id, stats }]
-- (64 at most) }. Every player must be a member record of the tournament with a game. Once a tournament: DUPLICATE
-- after. The combination, the frames and the staff draws are the server's (any such key sent is ignored). INVALID for a
-- tournament without a match result or a player with games; LIMIT past 3 awards a group in 7 days.
-- Returns the number of cards given.
create or replace function public.award_tournament_cards(p_tournament uuid, p jsonb)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_t public.tournaments;
  v_group_name text;
  v_finished date;
  v_mvp uuid;
  v_auto uuid;
  v_player jsonb;
  v_user uuid;
  v_rec public.tournament_player_records;
  v_stats jsonb;
  v_frame smallint;
  v_champion text;
  v_combo jsonb;
  v_combo_key text;
  v_mvp_stats jsonb;
  v_undefeated boolean;
  v_edition text;
  v_series integer := 0;
  v_serial integer;
  v_prev record;
  v_staff record;
  v_role text;
  v_roll integer;
  v_k integer;
  v_cards integer := 0;
  v_seen uuid[] := '{}';
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if v_t.id is null or private.group_role(v_t.group_id) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_t.group_id));
  if v_t.status <> 'finished' or p is null or jsonb_typeof(p) <> 'object'
     or jsonb_typeof(coalesce(p -> 'players', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'players', '[]'::jsonb)) > 64 then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if exists (select 1 from public.tournament_card_awards where tournament_id = p_tournament)
     or exists (select 1 from public.tournament_cards where tournament_id = p_tournament) then
    raise exception 'DUPLICATE' using errcode = '23505';
  end if;
  -- Cyber TC1: a real tournament (a match with a result, a player with games), and a cap a group a week.
  if not exists (select 1 from public.tournament_matches m where m.tournament_id = p_tournament and m.result is not null)
     or not exists (select 1 from public.tournament_player_records r where r.tournament_id = p_tournament and r.games_played > 0) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if (select count(*) from public.tournament_card_awards a where a.group_id = v_t.group_id and a.awarded_at > now() - interval '7 days')
     >= private.tournament_card_awards_a_week() then
    raise exception 'LIMIT' using errcode = 'P0001';
  end if;
  begin
    v_mvp := nullif(p ->> 'mvp_user_id', '')::uuid;
    v_auto := nullif(p ->> 'auto_mvp_user_id', '')::uuid;
  exception when invalid_text_representation then raise exception 'INVALID' using errcode = '22023';
  end;
  v_champion := private.tournament_card_text(p, 'mvp_champion', '^[A-Za-z0-9]{1,40}$');
  select name into v_group_name from public.groups where id = v_t.group_id;
  v_finished := (coalesce(v_t.finished_at, now()) at time zone 'Europe/Paris')::date;

  -- The auto pick, when sent, is a member of the tournament (it only records the manager's override).
  if v_auto is not null and not exists (select 1 from public.tournament_player_records r where r.tournament_id = p_tournament and r.user_id = v_auto) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  -- The MVP: 60 % of the team's games at least (the records the server counted).
  if v_mvp is not null then
    select * into v_rec from public.tournament_player_records r where r.tournament_id = p_tournament and r.user_id = v_mvp;
    if v_rec.id is null or v_rec.games_total <= 0 or v_rec.games_played * 100 < v_rec.games_total * 60 then
      raise exception 'INVALID' using errcode = '22023';
    end if;
  end if;

  -- Participants (and the MVP's stats).
  for v_player in select value from jsonb_array_elements(coalesce(p -> 'players', '[]'::jsonb)) loop
    if jsonb_typeof(v_player) <> 'object' then raise exception 'INVALID' using errcode = '22023'; end if;
    begin
      v_user := (v_player ->> 'user_id')::uuid;
    exception when invalid_text_representation then raise exception 'INVALID' using errcode = '22023';
    end;
    if v_user is null or v_user = any (v_seen) then raise exception 'INVALID' using errcode = '22023'; end if;
    v_frame := private.tournament_card_frame(p_tournament::text || ':' || v_user::text);
    v_seen := v_seen || v_user;
    select * into v_rec from public.tournament_player_records r where r.tournament_id = p_tournament and r.user_id = v_user;
    if v_rec.id is null or v_rec.games_played <= 0 then raise exception 'INVALID' using errcode = '22023'; end if;
    v_stats := private.tournament_card_stats(v_player -> 'stats')
      || jsonb_build_object('gamesPlayed', v_rec.games_played, 'gamesTotal', v_rec.games_total);
    if v_user = v_mvp then v_mvp_stats := v_stats; continue; end if;
    insert into public.tournament_cards (tournament_id, group_id, user_id, tier, seed, display_name, tournament_name, color, logo_path,
      group_name, starts_on, finished_on, place_from, place_to, frame, champion, skin_num, stats, awarded_by)
    select p_tournament, v_t.group_id, v_user, 'participant', p_tournament::text || ':' || v_user::text, left(coalesce(m.display_name, v_rec.display_name), 64),
      v_t.name, v_t.color, v_t.logo_path, left(v_group_name, 120), v_t.starts_on, v_finished, v_t.final_place_from, v_t.final_place_to,
      v_frame, v_stats ->> 'mainChampion',
      case when m.card_champion is not null and m.card_champion = v_stats ->> 'mainChampion' then coalesce(m.card_skin_num, 0) else 0 end,
      v_stats, v_uid
    from (select 1) one
    left join public.group_members m on m.group_id = v_t.group_id and m.user_id = v_user;
    v_cards := v_cards + 1;
  end loop;

  -- The MVP card.
  if v_mvp is not null then
    if v_mvp_stats is null then raise exception 'INVALID' using errcode = '22023'; end if;
    -- The first of the seed's 64 candidates this player never received.
    v_combo := null;
    for v_k in 0 .. 63 loop
      v_player := private.tournament_card_combo(p_tournament::text || ':' || v_mvp::text, v_k);
      v_combo_key := concat_ws('-', v_player ->> 'cadre', v_player ->> 'lisere', v_player ->> 'sceau', v_player ->> 'fond',
        v_player ->> 'coin', v_player ->> 'cimier', v_player ->> 'foil');
      if not exists (select 1 from public.tournament_cards c where c.user_id = v_mvp and c.combo_key = v_combo_key) then
        v_combo := v_player;
        exit;
      end if;
    end loop;
    if v_combo is null then raise exception 'LIMIT' using errcode = 'P0001'; end if;
    -- Edition: couronnée (the team won), invaincu (no match lost), standard.
    select count(*) filter (where m.result is not null) > 0 and count(*) filter (where m.result in ('loss', 'forfeit_loss')) = 0
      into v_undefeated from public.tournament_matches m where m.tournament_id = p_tournament;
    v_edition := case when v_t.final_place_from = 1 then 'couronnee' when v_undefeated then 'invaincu' else 'standard' end;
    -- Series: the MVP titles in a row of this player in the group, this one included.
    v_series := 1;
    for v_prev in
      select (select c.user_id from public.tournament_cards c where c.tournament_id = t.id and c.tier = 'mvp') as mvp
      from public.tournaments t
      where t.group_id = v_t.group_id and t.id <> p_tournament and t.status = 'finished'
        and coalesce(t.finished_at, t.updated_at) <= coalesce(v_t.finished_at, now())
      order by coalesce(t.finished_at, t.updated_at) desc, t.id
    loop
      exit when v_prev.mvp is distinct from v_mvp;
      v_series := v_series + 1;
    end loop;
    select count(*)::int + 1 into v_serial from public.tournament_cards c where c.group_id = v_t.group_id and c.tier = 'mvp';
    insert into public.tournament_cards (tournament_id, group_id, user_id, tier, seed, display_name, tournament_name, color, logo_path,
      group_name, starts_on, finished_on, place_from, place_to, combo, combo_key, edition, undefeated, series, serial, champion, skin_num,
      stats, awarded_by)
    select p_tournament, v_t.group_id, v_mvp, 'mvp', p_tournament::text || ':' || v_mvp::text,
      left(coalesce(m.display_name, (select r.display_name from public.tournament_player_records r where r.tournament_id = p_tournament and r.user_id = v_mvp)), 64),
      v_t.name, v_t.color, v_t.logo_path, left(v_group_name, 120), v_t.starts_on, v_finished, v_t.final_place_from, v_t.final_place_to,
      v_combo, v_combo_key, v_edition, coalesce(v_undefeated, false), least(v_series, 999), v_serial,
      coalesce(v_champion, v_mvp_stats ->> 'bestChampion', v_mvp_stats ->> 'mainChampion'),
      case when m.card_champion is not null and m.card_champion = coalesce(v_champion, v_mvp_stats ->> 'bestChampion', v_mvp_stats ->> 'mainChampion')
           then coalesce(m.card_skin_num, 0) else 0 end,
      v_mvp_stats, v_uid
    from (select 1) one
    left join public.group_members m on m.group_id = v_t.group_id and m.user_id = v_mvp;
    v_cards := v_cards + 1;
  end if;

  -- Staff: every staff member of the group at the close, one draw each, never re-rolled.
  for v_staff in
    select m.user_id, m.display_name, m.card_champion, m.card_skin_num from public.group_members m
    where m.group_id = v_t.group_id and m.user_id is not null
  loop
    v_role := private.tournament_staff_role(v_t.group_id, v_staff.user_id);
    continue when v_role is null;
    v_roll := private.tournament_card_random_roll();
    insert into public.tournament_cards (tournament_id, group_id, user_id, tier, seed, display_name, tournament_name, color, logo_path,
      group_name, starts_on, finished_on, place_from, place_to, staff_role, rarity, title_key, draw_no, champion, skin_num, stats, awarded_by)
    values (p_tournament, v_t.group_id, v_staff.user_id, 'staff', p_tournament::text || ':' || v_staff.user_id::text, left(v_staff.display_name, 64),
      v_t.name, v_t.color, v_t.logo_path, left(v_group_name, 120), v_t.starts_on, v_finished, v_t.final_place_from, v_t.final_place_to,
      v_role, private.tournament_card_rarity(v_roll), v_role || '.' || (private.tournament_card_random_roll() % 8)::text,
      v_roll, case when v_staff.card_champion ~ '^[A-Za-z0-9]{1,40}$' then v_staff.card_champion end,
      case when v_staff.card_champion ~ '^[A-Za-z0-9]{1,40}$' then least(greatest(coalesce(v_staff.card_skin_num, 0), 0), 999) else 0 end,
      jsonb_build_object('contribution', private.tournament_staff_contribution(p_tournament, v_staff.user_id)), v_uid);
    v_cards := v_cards + 1;
  end loop;

  insert into public.tournament_card_awards (tournament_id, group_id, auto_mvp_user_id, mvp_user_id, overridden, cards, awarded_by)
  values (p_tournament, v_t.group_id, v_auto, v_mvp, v_auto is distinct from v_mvp, least(v_cards, 32767), v_uid);
  return v_cards;
end;
$$;
revoke all on function public.award_tournament_cards(uuid, jsonb) from public, anon;
grant execute on function public.award_tournament_cards(uuid, jsonb) to authenticated;

-- A player's cards (the trophy room's rule, get_player_trophies): the player, a member of one of their groups, or any
-- signed-in user when their trophy room is public. FORBIDDEN otherwise. Newest first.
create or replace function public.get_player_tournament_cards(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not (
    p_user = v_uid
    or exists (
      select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
      where a.user_id = v_uid and b.user_id = p_user
    )
    or exists (select 1 from public.user_trophy_settings s where s.user_id = p_user and s.trophies_public)
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(c) - 'awarded_by' - case when p_user = v_uid then 'none' else 'seen_at' end
      order by c.finished_on desc, c.awarded_at desc, c.id)
    from public.tournament_cards c where c.user_id = p_user
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.get_player_tournament_cards(uuid) from public, anon;
grant execute on function public.get_player_tournament_cards(uuid) to authenticated;

-- The holder's first view: the reveal plays once.
create or replace function public.mark_tournament_card_seen(p_card uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.tournament_cards set seen_at = now() where id = p_card and user_id = (select auth.uid()) and seen_at is null;
end;
$$;
revoke all on function public.mark_tournament_card_seen(uuid) from public, anon;
grant execute on function public.mark_tournament_card_seen(uuid) to authenticated;
