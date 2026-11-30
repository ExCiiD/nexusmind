-- Guests without an Ascend account in the events (30/11/2026, docs/contracts/tryouts-guests-everywhere.md § 2).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go.
--
-- calendar_event_attendees is keyed (event_id, user_id → auth.users): a guest (group_guest_players) cannot be there.
-- A separate table keeps that key and its foreign key untouched. A guest has no account: no availability, no answer,
-- no notification; the guest is only listed (« sans compte »).
--
--  1. calendar_event_guest_attendees (event_id, guest_id, group_id). group_id is set from the event by a trigger, so
--     the composite foreign key (guest_id, group_id) → group_guest_players (id, group_id) proves the guest is of the
--     event's group. Read: any member of the group (as the attendees). Write: who edits the calendar.
--  2. set_event_guest_attendees(p_event, p_guest_ids): replaces the guests of an event in one call, for every kind of
--     event. A Scrim / Officiel slot is saved by save_match_event (20261119224007) and its guests right after with
--     this RPC, rather than redefining that 150-line function for one more argument (same rights: can_edit_calendar).
--     Merged guests are refused (the member is invited instead), so are guests of another group.
--
-- Decision 2 (30/11, docs/DECISIONS.md): « Tous les joueurs » includes by default the guests with a lane or a lineup
-- and the trials in progress. Resolved by the app (tryoutsLogic.guestIsEventPlayer); the scope stays a label here.

create table if not exists public.calendar_event_guest_attendees (
  event_id   uuid not null references public.calendar_events (id) on delete cascade,
  guest_id   uuid not null,
  group_id   uuid not null references public.groups (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, guest_id),
  foreign key (guest_id, group_id) references public.group_guest_players (id, group_id) on delete cascade
);
create index if not exists calendar_event_guest_attendees_guest_idx on public.calendar_event_guest_attendees (guest_id, group_id);
create index if not exists calendar_event_guest_attendees_group_idx on public.calendar_event_guest_attendees (group_id);
create index if not exists calendar_event_guest_attendees_created_by_fk_idx on public.calendar_event_guest_attendees (created_by);

-- group_id always the event's: a client cannot point a row at another group's guest.
create or replace function private.calendar_event_guest_attendees_group()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select e.group_id into new.group_id from public.calendar_events e where e.id = new.event_id;
  if new.group_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Cyber C3: a merged guest is the member now, on a direct insert too (not only through the RPC).
  if exists (select 1 from public.group_guest_players g where g.id = new.guest_id and g.merged_user_id is not null) then
    raise exception 'INVALID_GUEST' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.calendar_event_guest_attendees_group() from public, anon, authenticated;

drop trigger if exists calendar_event_guest_attendees_group on public.calendar_event_guest_attendees;
create trigger calendar_event_guest_attendees_group
  before insert or update on public.calendar_event_guest_attendees
  for each row execute function private.calendar_event_guest_attendees_group();

alter table public.calendar_event_guest_attendees enable row level security;
revoke all on public.calendar_event_guest_attendees from anon;
revoke update, truncate on public.calendar_event_guest_attendees from authenticated;
grant select, insert, delete on public.calendar_event_guest_attendees to authenticated;

drop policy if exists calendar_event_guest_attendees_select on public.calendar_event_guest_attendees;
create policy calendar_event_guest_attendees_select on public.calendar_event_guest_attendees for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists calendar_event_guest_attendees_insert on public.calendar_event_guest_attendees;
create policy calendar_event_guest_attendees_insert on public.calendar_event_guest_attendees for insert to authenticated
  with check (private.can_edit_calendar(group_id));
drop policy if exists calendar_event_guest_attendees_delete on public.calendar_event_guest_attendees;
create policy calendar_event_guest_attendees_delete on public.calendar_event_guest_attendees for delete to authenticated
  using (private.can_edit_calendar(group_id));

-- Replaces an event's guests. Unknown, merged or other groups' guests: INVALID_GUEST (nothing written).
create or replace function public.set_event_guest_attendees(p_event uuid, p_guest_ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
  v_ids uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_guest_ids, '{}')) as x where x is not null), '{}');
  v_ok int;
begin
  select e.group_id into v_group from public.calendar_events e where e.id = p_event;
  if v_group is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_uid is null or not private.can_edit_calendar(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if cardinality(v_ids) > 30 then
    raise exception 'INVALID_GUEST' using errcode = '22023';
  end if;
  select count(*) into v_ok from public.group_guest_players g
  where g.id = any (v_ids) and g.group_id = v_group and g.merged_user_id is null;
  if v_ok <> cardinality(v_ids) then
    raise exception 'INVALID_GUEST' using errcode = '22023';
  end if;
  delete from public.calendar_event_guest_attendees where event_id = p_event;
  insert into public.calendar_event_guest_attendees (event_id, guest_id, group_id, created_by)
  select p_event, x, v_group, v_uid from unnest(v_ids) as x;
  return cardinality(v_ids);
end;
$$;
revoke all on function public.set_event_guest_attendees(uuid, uuid[]) from public, anon;
grant execute on function public.set_event_guest_attendees(uuid, uuid[]) to authenticated;

-- A merged guest becomes the member: their event rows go (the member is invited as a member).
create or replace function private.group_guest_merged_drop_event_rows()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.merged_user_id is not null and old.merged_user_id is null then
    delete from public.calendar_event_guest_attendees where guest_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.group_guest_merged_drop_event_rows() from public, anon, authenticated;

drop trigger if exists group_guest_merged_drop_event_rows on public.group_guest_players;
create trigger group_guest_merged_drop_event_rows
  -- Any update (a column-list trigger misses a column a BEFORE trigger sets).
  after update on public.group_guest_players
  for each row execute function private.group_guest_merged_drop_event_rows();

-- Realtime: NOT here (Cyber C2, 30/11). The table joins supabase_realtime in
-- 20261130152000_guest_attendance_realtime.sql, applied later (once the app is fixed and the IO incident plan n° 1 is
-- rolled back, with Cyber's OK). The screens refetch after a write.
