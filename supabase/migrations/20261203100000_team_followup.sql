-- Coaching › Suivi équipe (Lot 19, 03/12/2026, DECISIONS 03/12 « Coaching › Suivi équipe », DIRECTION « Lot 19 »).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable (if not exists, create or replace, drop ... if
-- exists). Rollback: supabase/rollback/20261203100000_rollback.sql. No Realtime publication (the screens refetch).
--
-- Tables, all scoped to a group (group_id):
--   team_followup_points           points à travailler (title, status todo / in_progress / reached, due_on, kpi_key)
--   team_followup_point_news       last news of a point (creation, status change, linked note, agenda line), written
--                                  by triggers only. Separate table so that the « sans nouvelle » state stays staff
--                                  only: the players read the points, never this table. Staleness (14 days) is
--                                  computed on read (src/lib/teamFollowupCore.ts staleDaysOf), no cron.
--   team_followup_notes            notes for the team, or staff only (staff_only), attachable to a point
--   team_followup_kpis             tracked KPIs (key of a Stats collectives or session-sheet KPI, optional target,
--                                  pinned_on = « point posé »)
--   team_followup_weekly_coach     the coach's optional weekly entry (1-5 + a word, or skipped)
--   team_followup_weekly_player    each player's optional weekly entry (1-5 + a word)
--   team_followup_resources        http(s) links (YouTube included) with a title, attachable to a note or a point
--   team_followup_agendas          agenda of a Planning event (calendar_events), visible to the players or not
--   team_followup_agenda_items     its lines: VOD moment, point, resource, note or free text, with a duration
--   team_followup_agenda_reads     who opened an agenda, and when
--
--   team_followup_resource_views   who marked a resource as seen (« ressource à voir avant », Assiduité card)
--
-- Rights (DECISIONS 03/12 « Suivi équipe : le staff voit, seul le coach modifie »):
--   write: the coach and the owner (private.can_manage_followup)
--   staff read: owner, coach, manager, analyst (private.can_view_followup) read everything the coach reads
--   members (private.group_role is not null) read the points, the KPIs, the resources, the team notes and the agendas
--     visible to the players (with their lines)
--   staff only: staff notes, point news, the coach's weekly entry, the hidden agendas, every agenda read and resource
--     view
--   a player (starter, sub or tryout in group_members.roles) writes their own weekly entry, for the current or the
--     previous week, and reads only their own. Nobody else reads a player's row: the staff gets the anonymous
--     aggregate only (public.team_followup_weekly_summary: count, average, words without names).
--   a member records their own read of a visible agenda, and their own view of a resource.
--
-- Integrity: a row that points at another follow-up row of the group goes through a composite foreign key
-- (id, group_id), so a point, a note or a resource of another group can never be attached. group_id of an agenda is
-- copied from its event, of a line and of a read from their agenda (triggers), like calendar_event_guest_attendees.
-- created_by is set by the database and cannot be updated (column grants). Caps per group stop a runaway client.

-- ─── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

-- Writes the follow-up: the coach and the owner (same shape as can_manage_roster).
create or replace function private.can_manage_followup(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach'], p_user) $$;
revoke all on function private.can_manage_followup(uuid, uuid) from public, anon;
grant execute on function private.can_manage_followup(uuid, uuid) to authenticated;

-- Reads everything the coach reads, writes nothing more: the whole staff (owner, coach, manager, analyst).
create or replace function private.can_view_followup(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach', 'manager', 'analyst'], p_user) $$;
revoke all on function private.can_view_followup(uuid, uuid) from public, anon;
grant execute on function private.can_view_followup(uuid, uuid) to authenticated;

-- Plays in the group (starter, sub or tryout, owner who also plays included): who may give a player weekly entry.
create or replace function private.plays_in_group(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = p_user and roles && array['starter', 'sub', 'tryout']
  )
$$;
revoke all on function private.plays_in_group(uuid, uuid) from public, anon;
grant execute on function private.plays_in_group(uuid, uuid) to authenticated;

-- ─── Tables ───────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.team_followup_points (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  title      text not null check (length(btrim(title)) between 1 and 120),
  status     text not null default 'todo' check (status in ('todo', 'in_progress', 'reached', 'dropped')),
  due_on     date,
  kpi_key    text check (kpi_key ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, group_id)
);
create index if not exists team_followup_points_group_idx on public.team_followup_points (group_id, created_at desc);
create index if not exists team_followup_points_created_by_fk_idx on public.team_followup_points (created_by);

create table if not exists public.team_followup_point_news (
  point_id       uuid primary key,
  group_id       uuid not null,
  last_news_at   timestamptz not null default now(),
  last_news_kind text not null check (last_news_kind in ('created', 'status', 'note', 'agenda')),
  foreign key (point_id, group_id) references public.team_followup_points (id, group_id) on delete cascade
);
create index if not exists team_followup_point_news_group_idx on public.team_followup_point_news (group_id);

create table if not exists public.team_followup_notes (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  point_id   uuid,
  body       text not null check (length(btrim(body)) between 1 and 4000),
  staff_only boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (point_id, group_id) references public.team_followup_points (id, group_id) on delete set null (point_id)
);
create index if not exists team_followup_notes_group_idx on public.team_followup_notes (group_id, created_at desc);
create index if not exists team_followup_notes_point_idx on public.team_followup_notes (point_id, group_id);
create index if not exists team_followup_notes_created_by_fk_idx on public.team_followup_notes (created_by);

create table if not exists public.team_followup_kpis (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  kpi_key    text not null check (kpi_key ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$'),
  source     text not null check (source in ('collective', 'sheet')),
  target     numeric check (target is null or abs(target) <= 1000000000),
  pinned_on  date not null default current_date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, source, kpi_key)
);
create index if not exists team_followup_kpis_created_by_fk_idx on public.team_followup_kpis (created_by);

create table if not exists public.team_followup_weekly_coach (
  group_id   uuid not null references public.groups (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  rating     smallint check (rating between 1 and 5),
  word       text check (word is null or length(btrim(word)) between 1 and 40),
  skipped    boolean not null default false,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (group_id, week_start),
  check ((skipped and rating is null and word is null) or (not skipped and rating is not null))
);
create index if not exists team_followup_weekly_coach_updated_by_fk_idx on public.team_followup_weekly_coach (updated_by);

create table if not exists public.team_followup_weekly_player (
  group_id   uuid not null references public.groups (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  user_id    uuid not null references auth.users (id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  word       text check (word is null or length(btrim(word)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (group_id, week_start, user_id)
);
create index if not exists team_followup_weekly_player_user_idx on public.team_followup_weekly_player (user_id);

create table if not exists public.team_followup_resources (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  -- http(s) only, no whitespace, no credentials before the host.
  url        text not null check (
    length(url) <= 2048 and url ~* '^https?://[^\s/?#@]+([/?#]\S*)?$'
  ),
  title      text not null check (length(btrim(title)) between 1 and 120),
  -- Length of a video or a read, shown next to the host (« youtube.com · 18 min »).
  duration_min smallint check (duration_min between 1 and 600),
  note_id    uuid,
  point_id   uuid,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (note_id, group_id) references public.team_followup_notes (id, group_id) on delete set null (note_id),
  foreign key (point_id, group_id) references public.team_followup_points (id, group_id) on delete set null (point_id)
);
create index if not exists team_followup_resources_group_idx on public.team_followup_resources (group_id, created_at desc);
create index if not exists team_followup_resources_note_idx on public.team_followup_resources (note_id, group_id);
create index if not exists team_followup_resources_point_idx on public.team_followup_resources (point_id, group_id);
create index if not exists team_followup_resources_created_by_fk_idx on public.team_followup_resources (created_by);

create table if not exists public.team_followup_agendas (
  id                 uuid primary key default gen_random_uuid(),
  group_id           uuid not null references public.groups (id) on delete cascade,
  event_id           uuid not null unique references public.calendar_events (id) on delete cascade,
  visible_to_players boolean not null default false,
  created_by         uuid default auth.uid() references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, group_id)
);
create index if not exists team_followup_agendas_group_idx on public.team_followup_agendas (group_id);
create index if not exists team_followup_agendas_created_by_fk_idx on public.team_followup_agendas (created_by);

create table if not exists public.team_followup_agenda_items (
  id             uuid primary key default gen_random_uuid(),
  agenda_id      uuid not null,
  group_id       uuid not null,
  position       smallint not null check (position between 0 and 99),
  kind           text not null check (kind in ('vod', 'point', 'resource', 'note', 'text')),
  label          text check (label is null or length(btrim(label)) between 1 and 200),
  duration_min   smallint check (duration_min between 1 and 240),
  point_id       uuid,
  resource_id    uuid,
  note_id        uuid,
  vod_session_id uuid references public.vod_review_sessions (id) on delete cascade,
  vod_at_sec     integer check (vod_at_sec between 0 and 86400),
  -- A resource line the players watch before the session (« à voir avant », Assiduité card).
  watch_before   boolean not null default false check (not watch_before or kind = 'resource'),
  unique (agenda_id, position),
  foreign key (agenda_id, group_id) references public.team_followup_agendas (id, group_id) on delete cascade,
  foreign key (point_id, group_id) references public.team_followup_points (id, group_id) on delete cascade,
  foreign key (resource_id, group_id) references public.team_followup_resources (id, group_id) on delete cascade,
  foreign key (note_id, group_id) references public.team_followup_notes (id, group_id) on delete cascade,
  -- Exactly the reference its kind needs.
  check (
    case kind
      when 'vod' then vod_session_id is not null and vod_at_sec is not null and point_id is null and resource_id is null and note_id is null
      when 'point' then point_id is not null and vod_session_id is null and vod_at_sec is null and resource_id is null and note_id is null
      when 'resource' then resource_id is not null and vod_session_id is null and vod_at_sec is null and point_id is null and note_id is null
      when 'note' then note_id is not null and vod_session_id is null and vod_at_sec is null and point_id is null and resource_id is null
      else label is not null and vod_session_id is null and vod_at_sec is null and point_id is null and resource_id is null and note_id is null
    end
  )
);
create index if not exists team_followup_agenda_items_group_idx on public.team_followup_agenda_items (group_id);
create index if not exists team_followup_agenda_items_point_idx on public.team_followup_agenda_items (point_id, group_id);
create index if not exists team_followup_agenda_items_resource_idx on public.team_followup_agenda_items (resource_id, group_id);
create index if not exists team_followup_agenda_items_note_idx on public.team_followup_agenda_items (note_id, group_id);
create index if not exists team_followup_agenda_items_vod_idx on public.team_followup_agenda_items (vod_session_id);

create table if not exists public.team_followup_agenda_reads (
  agenda_id       uuid not null,
  group_id        uuid not null,
  user_id         uuid not null references auth.users (id) on delete cascade,
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  primary key (agenda_id, user_id),
  foreign key (agenda_id, group_id) references public.team_followup_agendas (id, group_id) on delete cascade
);
create index if not exists team_followup_agenda_reads_group_idx on public.team_followup_agenda_reads (group_id);
create index if not exists team_followup_agenda_reads_user_idx on public.team_followup_agenda_reads (user_id);

create table if not exists public.team_followup_resource_views (
  resource_id uuid not null,
  group_id    uuid not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  seen_at     timestamptz not null default now(),
  primary key (resource_id, user_id),
  foreign key (resource_id, group_id) references public.team_followup_resources (id, group_id) on delete cascade
);
create index if not exists team_followup_resource_views_group_idx on public.team_followup_resource_views (group_id);
create index if not exists team_followup_resource_views_user_idx on public.team_followup_resource_views (user_id);

-- ─── Triggers ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- updated_at on every update (shared helper).
drop trigger if exists team_followup_points_touch on public.team_followup_points;
create trigger team_followup_points_touch before update on public.team_followup_points
  for each row execute function private.touch_updated_at();
drop trigger if exists team_followup_notes_touch on public.team_followup_notes;
create trigger team_followup_notes_touch before update on public.team_followup_notes
  for each row execute function private.touch_updated_at();
drop trigger if exists team_followup_kpis_touch on public.team_followup_kpis;
create trigger team_followup_kpis_touch before update on public.team_followup_kpis
  for each row execute function private.touch_updated_at();
drop trigger if exists team_followup_weekly_player_touch on public.team_followup_weekly_player;
create trigger team_followup_weekly_player_touch before update on public.team_followup_weekly_player
  for each row execute function private.touch_updated_at();
drop trigger if exists team_followup_resources_touch on public.team_followup_resources;
create trigger team_followup_resources_touch before update on public.team_followup_resources
  for each row execute function private.touch_updated_at();
drop trigger if exists team_followup_agendas_touch on public.team_followup_agendas;
create trigger team_followup_agendas_touch before update on public.team_followup_agendas
  for each row execute function private.touch_updated_at();

-- The coach's weekly entry: who wrote it last, and when.
create or replace function private.team_followup_weekly_coach_touch()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
revoke all on function private.team_followup_weekly_coach_touch() from public, anon, authenticated;
drop trigger if exists team_followup_weekly_coach_touch on public.team_followup_weekly_coach;
create trigger team_followup_weekly_coach_touch before insert or update on public.team_followup_weekly_coach
  for each row execute function private.team_followup_weekly_coach_touch();

-- group_id of an agenda is its event's, of a line and of a read their agenda's, of a resource view its resource's: a
-- client cannot point a row at another group. On an agenda read, first_opened_at stays the first one and the dates are
-- the database's clock (same for seen_at).
create or replace function private.team_followup_set_group()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'team_followup_agendas' then
    select e.group_id into new.group_id from public.calendar_events e where e.id = new.event_id;
  elsif tg_table_name = 'team_followup_resource_views' then
    select r.group_id into new.group_id from public.team_followup_resources r where r.id = new.resource_id;
  else
    select a.group_id into new.group_id from public.team_followup_agendas a where a.id = new.agenda_id;
  end if;
  if new.group_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Nested ifs: plpgsql resolves new.vod_session_id even behind a false « and », on a table without the column.
  if tg_table_name = 'team_followup_agenda_items' then
    if new.vod_session_id is not null
       and not exists (select 1 from public.vod_review_sessions v where v.id = new.vod_session_id and v.group_id = new.group_id) then
      raise exception 'INVALID' using errcode = '22023';
    end if;
  elsif tg_table_name = 'team_followup_agenda_reads' then
    new.last_opened_at := now();
    new.first_opened_at := case when tg_op = 'UPDATE' then old.first_opened_at else now() end;
  elsif tg_table_name = 'team_followup_resource_views' then
    new.seen_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.team_followup_set_group() from public, anon, authenticated;

drop trigger if exists team_followup_agendas_group on public.team_followup_agendas;
create trigger team_followup_agendas_group before insert or update of event_id, group_id on public.team_followup_agendas
  for each row execute function private.team_followup_set_group();
drop trigger if exists team_followup_agenda_items_group on public.team_followup_agenda_items;
create trigger team_followup_agenda_items_group before insert or update on public.team_followup_agenda_items
  for each row execute function private.team_followup_set_group();
drop trigger if exists team_followup_agenda_reads_group on public.team_followup_agenda_reads;
create trigger team_followup_agenda_reads_group before insert or update on public.team_followup_agenda_reads
  for each row execute function private.team_followup_set_group();
drop trigger if exists team_followup_resource_views_group on public.team_followup_resource_views;
create trigger team_followup_resource_views_group before insert or update on public.team_followup_resource_views
  for each row execute function private.team_followup_set_group();

-- Last news of a point: its creation, a status change, a note attached to it, a line of an agenda. Written here only
-- (no client write right on team_followup_point_news).
create or replace function private.team_followup_news()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_point uuid;
  v_kind text;
begin
  if tg_table_name = 'team_followup_points' then
    if tg_op = 'INSERT' then
      v_point := new.id;
      v_kind := 'created';
    elsif new.status is distinct from old.status then
      v_point := new.id;
      v_kind := 'status';
    end if;
  elsif tg_table_name = 'team_followup_notes' then
    if new.point_id is not null and (tg_op = 'INSERT' or new.point_id is distinct from old.point_id) then
      v_point := new.point_id;
      v_kind := 'note';
    end if;
  elsif tg_table_name = 'team_followup_agenda_items' then
    if new.point_id is not null then
      v_point := new.point_id;
      v_kind := 'agenda';
    end if;
  end if;
  if v_point is not null then
    insert into public.team_followup_point_news (point_id, group_id, last_news_at, last_news_kind)
    values (v_point, new.group_id, now(), v_kind)
    on conflict (point_id) do update set last_news_at = excluded.last_news_at, last_news_kind = excluded.last_news_kind;
  end if;
  return null;
end;
$$;
revoke all on function private.team_followup_news() from public, anon, authenticated;

drop trigger if exists team_followup_points_news on public.team_followup_points;
create trigger team_followup_points_news after insert or update of status on public.team_followup_points
  for each row execute function private.team_followup_news();
drop trigger if exists team_followup_notes_news on public.team_followup_notes;
create trigger team_followup_notes_news after insert or update of point_id on public.team_followup_notes
  for each row execute function private.team_followup_news();
drop trigger if exists team_followup_agenda_items_news on public.team_followup_agenda_items;
create trigger team_followup_agenda_items_news after insert or update of point_id on public.team_followup_agenda_items
  for each row execute function private.team_followup_news();

-- Caps (LIMIT_REACHED): points 200, notes 500, resources 300, KPIs 12 per group, 40 lines per agenda.
create or replace function private.team_followup_cap()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_n int;
  v_max int;
begin
  case tg_table_name
    when 'team_followup_points' then
      v_max := 200;
      select count(*) into v_n from public.team_followup_points where group_id = new.group_id;
    when 'team_followup_notes' then
      v_max := 500;
      select count(*) into v_n from public.team_followup_notes where group_id = new.group_id;
    when 'team_followup_resources' then
      v_max := 300;
      select count(*) into v_n from public.team_followup_resources where group_id = new.group_id;
    when 'team_followup_kpis' then
      v_max := 12;
      select count(*) into v_n from public.team_followup_kpis where group_id = new.group_id;
    else
      v_max := 40;
      select count(*) into v_n from public.team_followup_agenda_items where agenda_id = new.agenda_id;
  end case;
  if v_n >= v_max then
    raise exception 'LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.team_followup_cap() from public, anon, authenticated;

drop trigger if exists team_followup_points_cap on public.team_followup_points;
create trigger team_followup_points_cap before insert on public.team_followup_points
  for each row execute function private.team_followup_cap();
drop trigger if exists team_followup_notes_cap on public.team_followup_notes;
create trigger team_followup_notes_cap before insert on public.team_followup_notes
  for each row execute function private.team_followup_cap();
drop trigger if exists team_followup_resources_cap on public.team_followup_resources;
create trigger team_followup_resources_cap before insert on public.team_followup_resources
  for each row execute function private.team_followup_cap();
drop trigger if exists team_followup_kpis_cap on public.team_followup_kpis;
create trigger team_followup_kpis_cap before insert on public.team_followup_kpis
  for each row execute function private.team_followup_cap();
-- Named so that it runs after team_followup_agenda_items_group (triggers of a table fire in name order).
drop trigger if exists team_followup_agenda_items_zcap on public.team_followup_agenda_items;
create trigger team_followup_agenda_items_zcap before insert on public.team_followup_agenda_items
  for each row execute function private.team_followup_cap();

-- ─── Grants and RLS ───────────────────────────────────────────────────────────────────────────────────────────────

alter table public.team_followup_points enable row level security;
alter table public.team_followup_point_news enable row level security;
alter table public.team_followup_notes enable row level security;
alter table public.team_followup_kpis enable row level security;
alter table public.team_followup_weekly_coach enable row level security;
alter table public.team_followup_weekly_player enable row level security;
alter table public.team_followup_resources enable row level security;
alter table public.team_followup_agendas enable row level security;
alter table public.team_followup_agenda_items enable row level security;
alter table public.team_followup_agenda_reads enable row level security;
alter table public.team_followup_resource_views enable row level security;

revoke all on public.team_followup_points, public.team_followup_point_news, public.team_followup_notes,
  public.team_followup_kpis, public.team_followup_weekly_coach, public.team_followup_weekly_player,
  public.team_followup_resources, public.team_followup_agendas, public.team_followup_agenda_items,
  public.team_followup_agenda_reads, public.team_followup_resource_views
  from anon, authenticated;

-- Updates only on the columns a client may change (never id, group_id, created_by, timestamps).
grant select, insert, delete on public.team_followup_points to authenticated;
grant update (title, status, due_on, kpi_key) on public.team_followup_points to authenticated;
grant select on public.team_followup_point_news to authenticated;
grant select, insert, delete on public.team_followup_notes to authenticated;
grant update (point_id, body, staff_only) on public.team_followup_notes to authenticated;
grant select, insert, delete on public.team_followup_kpis to authenticated;
grant update (target, pinned_on) on public.team_followup_kpis to authenticated;
-- The weekly entries, the agenda reads and the resource views are written by upsert, which rewrites the key columns
-- too (ON CONFLICT DO UPDATE SET every sent column): the policies bound the result (the writer's own row, their
-- groups, the allowed weeks), the triggers keep the dates.
grant select, insert, delete on public.team_followup_weekly_coach to authenticated;
grant update (group_id, week_start, rating, word, skipped) on public.team_followup_weekly_coach to authenticated;
grant select, insert, delete on public.team_followup_weekly_player to authenticated;
grant update (group_id, week_start, user_id, rating, word) on public.team_followup_weekly_player to authenticated;
grant select, insert, delete on public.team_followup_resources to authenticated;
grant update (url, title, duration_min, note_id, point_id) on public.team_followup_resources to authenticated;
grant select, insert, delete on public.team_followup_agendas to authenticated;
grant update (visible_to_players) on public.team_followup_agendas to authenticated;
grant select, insert, delete on public.team_followup_agenda_items to authenticated;
grant select, insert on public.team_followup_agenda_reads to authenticated;
grant update (agenda_id, user_id) on public.team_followup_agenda_reads to authenticated;
grant select, insert, delete on public.team_followup_resource_views to authenticated;
grant update (resource_id, user_id) on public.team_followup_resource_views to authenticated;

-- Points: members read, the coach writes.
drop policy if exists team_followup_points_select on public.team_followup_points;
create policy team_followup_points_select on public.team_followup_points for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists team_followup_points_insert on public.team_followup_points;
create policy team_followup_points_insert on public.team_followup_points for insert to authenticated
  with check (private.can_manage_followup(group_id) and created_by is not distinct from (select auth.uid()));
drop policy if exists team_followup_points_update on public.team_followup_points;
create policy team_followup_points_update on public.team_followup_points for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_points_delete on public.team_followup_points;
create policy team_followup_points_delete on public.team_followup_points for delete to authenticated
  using (private.can_manage_followup(group_id));

-- Point news (« sans nouvelle »): the staff reads, nobody writes (triggers only).
drop policy if exists team_followup_point_news_select on public.team_followup_point_news;
create policy team_followup_point_news_select on public.team_followup_point_news for select to authenticated
  using (private.can_view_followup(group_id));

-- Notes: the staff reads all, members read the team notes, the coach writes.
drop policy if exists team_followup_notes_select on public.team_followup_notes;
create policy team_followup_notes_select on public.team_followup_notes for select to authenticated
  using (private.can_view_followup(group_id) or (not staff_only and private.group_role(group_id) is not null));
drop policy if exists team_followup_notes_insert on public.team_followup_notes;
create policy team_followup_notes_insert on public.team_followup_notes for insert to authenticated
  with check (private.can_manage_followup(group_id) and created_by is not distinct from (select auth.uid()));
drop policy if exists team_followup_notes_update on public.team_followup_notes;
create policy team_followup_notes_update on public.team_followup_notes for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_notes_delete on public.team_followup_notes;
create policy team_followup_notes_delete on public.team_followup_notes for delete to authenticated
  using (private.can_manage_followup(group_id));

-- Tracked KPIs: members read (they are shown first in the Stats collectives and the sheets), the coach writes.
drop policy if exists team_followup_kpis_select on public.team_followup_kpis;
create policy team_followup_kpis_select on public.team_followup_kpis for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists team_followup_kpis_insert on public.team_followup_kpis;
create policy team_followup_kpis_insert on public.team_followup_kpis for insert to authenticated
  with check (private.can_manage_followup(group_id) and created_by is not distinct from (select auth.uid()));
drop policy if exists team_followup_kpis_update on public.team_followup_kpis;
create policy team_followup_kpis_update on public.team_followup_kpis for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_kpis_delete on public.team_followup_kpis;
create policy team_followup_kpis_delete on public.team_followup_kpis for delete to authenticated
  using (private.can_manage_followup(group_id));

-- The coach's weekly entry: the staff reads, the coach writes.
drop policy if exists team_followup_weekly_coach_all on public.team_followup_weekly_coach;
drop policy if exists team_followup_weekly_coach_select on public.team_followup_weekly_coach;
create policy team_followup_weekly_coach_select on public.team_followup_weekly_coach for select to authenticated
  using (private.can_view_followup(group_id));
drop policy if exists team_followup_weekly_coach_insert on public.team_followup_weekly_coach;
create policy team_followup_weekly_coach_insert on public.team_followup_weekly_coach for insert to authenticated
  with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_weekly_coach_update on public.team_followup_weekly_coach;
create policy team_followup_weekly_coach_update on public.team_followup_weekly_coach for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_weekly_coach_delete on public.team_followup_weekly_coach;
create policy team_followup_weekly_coach_delete on public.team_followup_weekly_coach for delete to authenticated
  using (private.can_manage_followup(group_id));

-- The players' weekly entries: each player their own row only (current or previous week, one day of slack for the
-- time zones). Nobody else reads a row: the staff gets the anonymous aggregate (team_followup_weekly_summary).
drop policy if exists team_followup_weekly_player_select on public.team_followup_weekly_player;
create policy team_followup_weekly_player_select on public.team_followup_weekly_player for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists team_followup_weekly_player_insert on public.team_followup_weekly_player;
create policy team_followup_weekly_player_insert on public.team_followup_weekly_player for insert to authenticated
  with check (
    user_id = (select auth.uid()) and private.plays_in_group(group_id)
    and week_start between current_date - 14 and current_date + 1
  );
drop policy if exists team_followup_weekly_player_update on public.team_followup_weekly_player;
create policy team_followup_weekly_player_update on public.team_followup_weekly_player for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid()) and private.plays_in_group(group_id)
    and week_start between current_date - 14 and current_date + 1
  );
drop policy if exists team_followup_weekly_player_delete on public.team_followup_weekly_player;
create policy team_followup_weekly_player_delete on public.team_followup_weekly_player for delete to authenticated
  using (user_id = (select auth.uid()));

-- Resources: the staff reads them all, members those not attached to a staff note (Cyber TF1), the coach writes.
drop policy if exists team_followup_resources_select on public.team_followup_resources;
create policy team_followup_resources_select on public.team_followup_resources for select to authenticated
  using (
    private.can_view_followup(group_id)
    or (private.group_role(group_id) is not null
        and (note_id is null
             or exists (select 1 from public.team_followup_notes n where n.id = note_id and not n.staff_only)))
  );
drop policy if exists team_followup_resources_insert on public.team_followup_resources;
create policy team_followup_resources_insert on public.team_followup_resources for insert to authenticated
  with check (private.can_manage_followup(group_id) and created_by is not distinct from (select auth.uid()));
drop policy if exists team_followup_resources_update on public.team_followup_resources;
create policy team_followup_resources_update on public.team_followup_resources for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_resources_delete on public.team_followup_resources;
create policy team_followup_resources_delete on public.team_followup_resources for delete to authenticated
  using (private.can_manage_followup(group_id));

-- Agendas and their lines: the staff reads them all, members the visible ones, the coach writes.
drop policy if exists team_followup_agendas_select on public.team_followup_agendas;
create policy team_followup_agendas_select on public.team_followup_agendas for select to authenticated
  using (private.can_view_followup(group_id) or (visible_to_players and private.group_role(group_id) is not null));
drop policy if exists team_followup_agendas_insert on public.team_followup_agendas;
create policy team_followup_agendas_insert on public.team_followup_agendas for insert to authenticated
  with check (private.can_manage_followup(group_id) and created_by is not distinct from (select auth.uid()));
drop policy if exists team_followup_agendas_update on public.team_followup_agendas;
create policy team_followup_agendas_update on public.team_followup_agendas for update to authenticated
  using (private.can_manage_followup(group_id)) with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_agendas_delete on public.team_followup_agendas;
create policy team_followup_agendas_delete on public.team_followup_agendas for delete to authenticated
  using (private.can_manage_followup(group_id));

drop policy if exists team_followup_agenda_items_select on public.team_followup_agenda_items;
create policy team_followup_agenda_items_select on public.team_followup_agenda_items for select to authenticated
  using (
    private.can_view_followup(group_id)
    or (private.group_role(group_id) is not null
        and exists (select 1 from public.team_followup_agendas a where a.id = agenda_id and a.visible_to_players)
        -- Cyber TF1: a line on a staff note stays with the staff (its note_id and a label copied from the note).
        and (note_id is null
             or exists (select 1 from public.team_followup_notes n where n.id = note_id and not n.staff_only)))
  );
drop policy if exists team_followup_agenda_items_insert on public.team_followup_agenda_items;
create policy team_followup_agenda_items_insert on public.team_followup_agenda_items for insert to authenticated
  with check (private.can_manage_followup(group_id));
drop policy if exists team_followup_agenda_items_delete on public.team_followup_agenda_items;
create policy team_followup_agenda_items_delete on public.team_followup_agenda_items for delete to authenticated
  using (private.can_manage_followup(group_id));

-- Agenda reads: a member records their own read of an agenda they can see, the staff reads them all.
drop policy if exists team_followup_agenda_reads_select on public.team_followup_agenda_reads;
create policy team_followup_agenda_reads_select on public.team_followup_agenda_reads for select to authenticated
  using (user_id = (select auth.uid()) or private.can_view_followup(group_id));
drop policy if exists team_followup_agenda_reads_insert on public.team_followup_agenda_reads;
create policy team_followup_agenda_reads_insert on public.team_followup_agenda_reads for insert to authenticated
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.team_followup_agendas a
                where a.id = agenda_id and (a.visible_to_players or private.can_view_followup(a.group_id)))
  );
drop policy if exists team_followup_agenda_reads_update on public.team_followup_agenda_reads;
-- Cyber TF3: agenda_id is in the update grant (upsert), so the agenda is checked again as on insert.
create policy team_followup_agenda_reads_update on public.team_followup_agenda_reads for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.team_followup_agendas a
                where a.id = agenda_id and (a.visible_to_players or private.can_view_followup(a.group_id)))
  );

-- Resource views: a member marks a resource of their group as seen (and may take it back), the staff reads them all.
drop policy if exists team_followup_resource_views_select on public.team_followup_resource_views;
create policy team_followup_resource_views_select on public.team_followup_resource_views for select to authenticated
  using (user_id = (select auth.uid()) or private.can_view_followup(group_id));
drop policy if exists team_followup_resource_views_insert on public.team_followup_resource_views;
-- Only on a resource the caller can read (the subquery goes through the resources RLS: a resource of a staff note
-- stays out of a player's reach, Cyber TF1 follow-up).
create policy team_followup_resource_views_insert on public.team_followup_resource_views for insert to authenticated
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.team_followup_resources r where r.id = resource_id)
  );
drop policy if exists team_followup_resource_views_update on public.team_followup_resource_views;
create policy team_followup_resource_views_update on public.team_followup_resource_views for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.team_followup_resources r where r.id = resource_id)
  );
drop policy if exists team_followup_resource_views_delete on public.team_followup_resource_views;
create policy team_followup_resource_views_delete on public.team_followup_resource_views for delete to authenticated
  using (user_id = (select auth.uid()));

-- ─── RPC ──────────────────────────────────────────────────────────────────────────────────────────────────────────

-- Creates or replaces the agenda of a Planning event and all its lines, in one transaction. SECURITY INVOKER: every
-- row goes through the RLS above (coach or owner of the event's group), nothing more. p_items: a JSON array, in
-- order, of { kind, label, duration_min, point_id, resource_id, note_id, vod_session_id, vod_at_sec, watch_before }
-- (40 at most). Errors: INVALID (not an array, too many lines, a failed check), NOT_FOUND (unknown event), RLS.
create or replace function public.save_team_followup_agenda(p_event uuid, p_visible boolean, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_agenda uuid;
begin
  if p_event is null or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 40 then
    raise exception 'INVALID' using errcode = '22023';
  end if;

  insert into public.team_followup_agendas (event_id, group_id, visible_to_players)
  values (p_event, '00000000-0000-0000-0000-000000000000', coalesce(p_visible, false))
  on conflict (event_id) do update set visible_to_players = excluded.visible_to_players
  returning id into v_agenda;

  delete from public.team_followup_agenda_items where agenda_id = v_agenda;

  insert into public.team_followup_agenda_items
    (agenda_id, group_id, position, kind, label, duration_min, point_id, resource_id, note_id, vod_session_id, vod_at_sec,
     watch_before)
  select v_agenda, '00000000-0000-0000-0000-000000000000', (x.ord - 1)::smallint,
         x.item ->> 'kind',
         nullif(btrim(x.item ->> 'label'), ''),
         (x.item ->> 'duration_min')::smallint,
         (x.item ->> 'point_id')::uuid,
         (x.item ->> 'resource_id')::uuid,
         (x.item ->> 'note_id')::uuid,
         (x.item ->> 'vod_session_id')::uuid,
         (x.item ->> 'vod_at_sec')::integer,
         coalesce((x.item ->> 'watch_before')::boolean, false)
  from jsonb_array_elements(p_items) with ordinality as x (item, ord);

  return v_agenda;
end;
$$;
revoke all on function public.save_team_followup_agenda(uuid, boolean, jsonb) from public, anon;
grant execute on function public.save_team_followup_agenda(uuid, boolean, jsonb) to authenticated;

-- The players' weekly answers of a group since p_from, ANONYMOUS: per week the number of answers, the mean rating
-- (one decimal), the words in alphabetical order (no name, no order of answer) and how many members play in the group.
-- Cyber TF2: under 3 answers the mean and the words stay hidden (null, empty), since one or two answers point at
-- their authors. Staff only (owner, coach, manager, analyst), FORBIDDEN otherwise. SECURITY DEFINER because nobody but
-- the player reads a player's row (RLS above).
create or replace function public.team_followup_weekly_summary(p_group uuid, p_from date)
returns table (r_week_start date, r_responses integer, r_average numeric, r_words text[], r_players integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_players integer;
begin
  if (select auth.uid()) is null or not private.can_view_followup(p_group) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select count(*)::integer into v_players from public.group_members m
  where m.group_id = p_group and m.roles && array['starter', 'sub', 'tryout'];
  return query
    select w.week_start, count(*)::integer,
           case when count(*) >= 3 then round(avg(w.rating), 1) end,
           case when count(*) >= 3
                then coalesce(array_agg(w.word order by lower(w.word), w.word) filter (where w.word is not null), '{}'::text[])
                else '{}'::text[] end,
           v_players
    from public.team_followup_weekly_player w
    where w.group_id = p_group and w.week_start >= coalesce(p_from, current_date - 182)
    group by w.week_start;
end;
$$;
revoke all on function public.team_followup_weekly_summary(uuid, date) from public, anon;
grant execute on function public.team_followup_weekly_summary(uuid, date) to authenticated;
