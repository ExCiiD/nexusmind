-- Guests without an Ascend account in a team session's attendance (30/11/2026,
-- docs/contracts/tryouts-guests-everywhere.md § 5.2). WRITTEN, NOT APPLIED: Cyber review, then the user's go.
--
-- team_session_attendance is keyed (session_id, user_id → auth.users): a guest cannot be marked present. A separate
-- table keeps that key untouched. group_id is set from the session by a trigger, so the composite foreign key
-- (guest_id, group_id) → group_guest_players (id, group_id) proves the guest is of the session's group.
-- Rights: the same as team_session_attendance (read: any member; write: private.can_manage_session), on group_id
-- directly (no per-row subquery).

create table if not exists public.team_session_guest_attendance (
  session_id uuid not null references public.team_sessions (id) on delete cascade,
  guest_id   uuid not null,
  group_id   uuid not null references public.groups (id) on delete cascade,
  present    boolean not null,
  marked_by  uuid default auth.uid() references auth.users (id) on delete set null,
  marked_at  timestamptz not null default now(),
  primary key (session_id, guest_id),
  foreign key (guest_id, group_id) references public.group_guest_players (id, group_id) on delete cascade
);
create index if not exists team_session_guest_attendance_guest_idx on public.team_session_guest_attendance (guest_id, group_id);
create index if not exists team_session_guest_attendance_group_idx on public.team_session_guest_attendance (group_id);
create index if not exists team_session_guest_attendance_marked_by_fk_idx on public.team_session_guest_attendance (marked_by);

create or replace function private.team_session_guest_attendance_fill()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select s.group_id into new.group_id from public.team_sessions s where s.id = new.session_id;
  if new.group_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- A merged guest is the member now: mark the member instead.
  if exists (select 1 from public.group_guest_players g where g.id = new.guest_id and g.merged_user_id is not null) then
    raise exception 'INVALID_GUEST' using errcode = '22023';
  end if;
  new.marked_by := (select auth.uid());
  new.marked_at := now();
  return new;
end;
$$;
revoke all on function private.team_session_guest_attendance_fill() from public, anon, authenticated;

drop trigger if exists team_session_guest_attendance_fill on public.team_session_guest_attendance;
create trigger team_session_guest_attendance_fill
  before insert or update on public.team_session_guest_attendance
  for each row execute function private.team_session_guest_attendance_fill();

alter table public.team_session_guest_attendance enable row level security;
revoke all on public.team_session_guest_attendance from anon;
revoke truncate on public.team_session_guest_attendance from authenticated;
grant select, insert, update, delete on public.team_session_guest_attendance to authenticated;

drop policy if exists team_session_guest_attendance_select on public.team_session_guest_attendance;
create policy team_session_guest_attendance_select on public.team_session_guest_attendance for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists team_session_guest_attendance_insert on public.team_session_guest_attendance;
create policy team_session_guest_attendance_insert on public.team_session_guest_attendance for insert to authenticated
  with check (private.can_manage_session(group_id));
drop policy if exists team_session_guest_attendance_update on public.team_session_guest_attendance;
create policy team_session_guest_attendance_update on public.team_session_guest_attendance for update to authenticated
  using (private.can_manage_session(group_id)) with check (private.can_manage_session(group_id));
drop policy if exists team_session_guest_attendance_delete on public.team_session_guest_attendance;
create policy team_session_guest_attendance_delete on public.team_session_guest_attendance for delete to authenticated
  using (private.can_manage_session(group_id));

-- Realtime: NOT here (Cyber C2, 30/11). The table joins supabase_realtime in
-- 20261130152000_guest_attendance_realtime.sql, applied later (once the app is fixed and the IO incident plan n° 1 is
-- rolled back, with Cyber's OK). The screens refetch after a write.
