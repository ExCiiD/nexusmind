-- Lot 25 · Planning, event types and staff roles (04/12/2026, DECISIONS 04/12 « Lot 25 validé », report
-- docs/notes/RAPPORT_PLANNING_ROLES_STAFF_04-12.md, its 9 recommendations accepted as written). WRITTEN, NOT APPLIED:
-- Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261204150000_rollback.sql.
--
-- 1. Staff tags, invisible to the beta.36 (no new value in role / staff_roles / roles, which it types strictly):
--    - group_members.coach_level 'head' | 'assistant': a coach without a level is a head coach (every existing coach,
--      and one named by an older app), with the coach's rights of today. Set by the owner (set_member_coach_level);
--      the column is not granted to clients.
--    - groups.referent_manager: one per group, a manager of the group, set by the owner (set_referent_manager). It
--      grants nothing once they are no longer a manager; cleared when they leave the group.
-- 2. Rights: can_edit_calendar, can_manage_session and can_manage_roster no longer include the assistant coach (he
--    asks for an event); can_manage_trials (new) = can_manage_roster or the assistant coach, for the trials and the
--    guests (never a lineup); can_manage_followup (Coaching page) = owner, head coach, referent manager; Tasks open to
--    the managers (can_manage_tasks); the Management writes behind is_group_staff (scrims, published roster,
--    invites, roster link, weekly load, match detail) exclude the assistant coach (is_full_staff).
-- 3. Event types: « Entretien 1:1 » is calendar_events.one_on_one_kind = 'interview' on kind 'one_on_one' (a new
--    kind value would break the beta.36, KIND_STYLE without fallback); 'coaching' by default. A 1:1 has explicit
--    participants (attendee_scope 'custom') and 2 at most, members and guests counted (the organizer need not be one).
-- 4. Event requests (calendar_event_requests, existing): type, participants, notes, the event created, who handled it,
--    a refusal reason, status 'cancelled'. Confirmed by schedule_event_request (creates the event as the staff edited
--    it, atomically, once), refused by decline_event_request, withdrawn by cancel_event_request. The requester is
--    notified (event_request_accepted / event_request_declined); the staff who can place events are notified of a
--    new request (not the assistant coach any more).
--
-- Cyber review 04/12 (docs/AUDIT_SECURITE.md): L1 a starter's or sub's guest stays the roster's (the assistant coach
-- neither edits nor removes it); L2 a client updates a request's status only (accepted / declined, as the beta.36
-- does), and a handled request keeps its status. Tested on PGlite 0.5.17 (base schema written by hand, no prod data).

-- ── 1. Staff tags ────────────────────────────────────────────────────────────────────────────────────────────────

alter table public.group_members add column if not exists coach_level text;
alter table public.group_members drop constraint if exists group_members_coach_level_check;
alter table public.group_members add constraint group_members_coach_level_check
  check (coach_level is null or coach_level in ('head', 'assistant'));
-- Not granted to clients (group_members takes column grants only): the owner sets it through set_member_coach_level.
revoke update (coach_level) on public.group_members from anon, authenticated;

-- Runs after group_members_sync_roles (triggers of the same timing fire by name): a coach without a level is a head
-- coach, a member who is not a coach has none.
create or replace function private.group_members_coach_level()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.role = 'coach' or 'coach' = any (coalesce(new.staff_roles, '{}')) then
    new.coach_level := coalesce(new.coach_level, 'head');
  else
    new.coach_level := null;
  end if;
  return new;
end;
$$;
revoke all on function private.group_members_coach_level() from public, anon, authenticated;
drop trigger if exists group_members_sync_roles_coach_level on public.group_members;
create trigger group_members_sync_roles_coach_level before insert or update on public.group_members
  for each row execute function private.group_members_coach_level();

-- Every existing coach becomes a head coach (nobody loses a right).
update public.group_members set coach_level = 'head'
where coach_level is null and (role = 'coach' or 'coach' = any (coalesce(staff_roles, '{}')));

alter table public.groups add column if not exists referent_manager uuid;

-- The referent who leaves the group is no longer the referent.
create or replace function private.group_members_forget_referent()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.groups set referent_manager = null where id = old.group_id and referent_manager = old.user_id;
  return old;
end;
$$;
revoke all on function private.group_members_forget_referent() from public, anon, authenticated;
drop trigger if exists group_members_forget_referent on public.group_members;
create trigger group_members_forget_referent after delete on public.group_members
  for each row execute function private.group_members_forget_referent();

-- ── 2. Rights ────────────────────────────────────────────────────────────────────────────────────────────────────

-- The coach level of a member: 'head', 'assistant', or null when they are not a coach.
create or replace function private.coach_level_of(p_group uuid, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = ''
as $$
  select case when m.role = 'coach' or 'coach' = any (coalesce(m.staff_roles, '{}')) then coalesce(m.coach_level, 'head') end
  from public.group_members m where m.group_id = p_group and m.user_id = p_user
$$;
revoke all on function private.coach_level_of(uuid, uuid) from public, anon;
grant execute on function private.coach_level_of(uuid, uuid) to authenticated;

create or replace function private.is_head_coach(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.coach_level_of(p_group, p_user) = 'head', false) $$;
revoke all on function private.is_head_coach(uuid, uuid) from public, anon;
grant execute on function private.is_head_coach(uuid, uuid) to authenticated;

create or replace function private.is_assistant_coach(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.coach_level_of(p_group, p_user) = 'assistant', false) $$;
revoke all on function private.is_assistant_coach(uuid, uuid) from public, anon;
grant execute on function private.is_assistant_coach(uuid, uuid) to authenticated;

-- The group's referent manager, while they are still a manager of the group.
create or replace function private.is_referent_manager(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
    join public.group_members m on m.group_id = g.id and m.user_id = g.referent_manager
    where g.id = p_group and g.referent_manager = p_user
      and (m.role = 'manager' or 'manager' = any (coalesce(m.staff_roles, '{}')))
  )
$$;
revoke all on function private.is_referent_manager(uuid, uuid) from public, anon;
grant execute on function private.is_referent_manager(uuid, uuid) to authenticated;

-- The staff of is_group_staff, less the assistant coach: the Management writes he does not make.
create or replace function private.is_full_staff(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.is_group_staff(p_group, p_user) and not private.is_assistant_coach(p_group, p_user) $$;
revoke all on function private.is_full_staff(uuid, uuid) from public, anon;
grant execute on function private.is_full_staff(uuid, uuid) to authenticated;

create or replace function private.can_edit_calendar(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_group_role(p_group, array['owner', 'manager'], p_user)
      or private.is_head_coach(p_group, p_user)
      or exists (select 1 from public.group_members where group_id = p_group and user_id = p_user and is_captain)
$$;

create or replace function private.can_manage_session(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_group_role(p_group, array['owner', 'manager'], p_user)
      or private.is_head_coach(p_group, p_user)
      or exists (select 1 from public.group_members where group_id = p_group and user_id = p_user and is_captain)
$$;

create or replace function private.can_manage_roster(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'manager'], p_user) or private.is_head_coach(p_group, p_user) $$;

-- Trials (candidates, evaluations) and guests: the roster's managers and the assistant coach. Never a lineup.
create or replace function private.can_manage_trials(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.can_manage_roster(p_group, p_user) or private.is_assistant_coach(p_group, p_user) $$;
revoke all on function private.can_manage_trials(uuid, uuid) from public, anon;
grant execute on function private.can_manage_trials(uuid, uuid) to authenticated;

-- The Coaching page (team follow-up): owner, head coach, referent manager. The other managers read it.
create or replace function private.can_manage_followup(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_group_role(p_group, array['owner'], p_user)
      or private.is_head_coach(p_group, p_user)
      or private.is_referent_manager(p_group, p_user)
$$;

-- Tasks: the staff of is_group_staff, and the managers (recommendation P5).
create or replace function private.can_manage_tasks(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.is_group_staff(p_group, p_user) or private.has_group_role(p_group, array['manager'], p_user) $$;
revoke all on function private.can_manage_tasks(uuid, uuid) from public, anon;
grant execute on function private.can_manage_tasks(uuid, uuid) to authenticated;

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (private.can_manage_tasks(group_id));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using ((private.can_manage_tasks(group_id)) OR ((assignee_id = (select auth.uid()))))
  with check ((private.can_manage_tasks(group_id)) OR ((assignee_id = (select auth.uid()))));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (private.can_manage_tasks(group_id));

drop policy if exists "trial_candidates_insert" on public.trial_candidates;
create policy "trial_candidates_insert" on public.trial_candidates for insert to authenticated
  with check (private.can_manage_trials(group_id));
drop policy if exists "trial_candidates_update" on public.trial_candidates;
create policy "trial_candidates_update" on public.trial_candidates for update to authenticated
  using (private.can_manage_trials(group_id)) with check (private.can_manage_trials(group_id));
drop policy if exists "trial_candidates_delete" on public.trial_candidates;
create policy "trial_candidates_delete" on public.trial_candidates for delete to authenticated
  using (private.can_manage_trials(group_id));
drop policy if exists "trial_evaluations_insert" on public.trial_evaluations;
create policy "trial_evaluations_insert" on public.trial_evaluations for insert to authenticated
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_trials(c.group_id)));
drop policy if exists "trial_evaluations_update" on public.trial_evaluations;
create policy "trial_evaluations_update" on public.trial_evaluations for update to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_trials(c.group_id)))
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_trials(c.group_id)));
drop policy if exists "trial_evaluations_delete" on public.trial_evaluations;
create policy "trial_evaluations_delete" on public.trial_evaluations for delete to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_trials(c.group_id)));

-- Scrims and the published roster: Management writes, not for the assistant coach.
drop policy if exists "scrims_insert_staff" on public.scrims;
create policy "scrims_insert_staff" on public.scrims for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_full_staff(group_id));
drop policy if exists "scrims_update_staff" on public.scrims;
create policy "scrims_update_staff" on public.scrims for update to authenticated
  using (private.is_full_staff(group_id)) with check (private.is_full_staff(group_id));
drop policy if exists "scrims_delete_staff" on public.scrims;
create policy "scrims_delete_staff" on public.scrims for delete to authenticated
  using (private.is_full_staff(group_id));
drop policy if exists team_rosters_insert on public.team_rosters;
create policy team_rosters_insert on public.team_rosters for insert to authenticated
  with check (private.is_full_staff(group_id));
drop policy if exists team_rosters_update on public.team_rosters;
create policy team_rosters_update on public.team_rosters for update to authenticated
  using (private.is_full_staff(group_id)) with check (private.is_full_staff(group_id));
drop policy if exists team_rosters_delete on public.team_rosters;
create policy team_rosters_delete on public.team_rosters for delete to authenticated
  using (private.is_full_staff(group_id));

-- The owner sets a coach's level.
create or replace function public.set_member_coach_level(p_group uuid, p_user uuid, p_level text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.group_role(p_group) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_level is null or p_level not in ('head', 'assistant') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if private.coach_level_of(p_group, p_user) is null then
    raise exception 'NOT_A_COACH' using errcode = '22023';
  end if;
  update public.group_members set coach_level = p_level where group_id = p_group and user_id = p_user;
end;
$$;
revoke all on function public.set_member_coach_level(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_coach_level(uuid, uuid, text) to authenticated;

-- The owner names the referent manager (a manager of the group), or none (p_user null).
create or replace function public.set_referent_manager(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.group_role(p_group) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_user is not null and not private.has_group_role(p_group, array['manager'], p_user) then
    raise exception 'NOT_A_MANAGER' using errcode = '22023';
  end if;
  update public.groups set referent_manager = p_user where id = p_group;
end;
$$;
revoke all on function public.set_referent_manager(uuid, uuid) from public, anon;
grant execute on function public.set_referent_manager(uuid, uuid) to authenticated;

-- ── 3. Event types: the 1:1 ──────────────────────────────────────────────────────────────────────────────────────

alter table public.calendar_events add column if not exists one_on_one_kind text;
alter table public.calendar_events drop constraint if exists calendar_events_one_on_one_kind_check;
alter table public.calendar_events add constraint calendar_events_one_on_one_kind_check
  check (one_on_one_kind is null or one_on_one_kind in ('coaching', 'interview'));
-- A 1:1 lists its participants. NOT VALID: checked for new and changed rows (there is no 1:1 in prod on 04/12).
alter table public.calendar_events drop constraint if exists calendar_events_one_on_one_custom_check;
alter table public.calendar_events add constraint calendar_events_one_on_one_custom_check
  check (kind <> 'one_on_one' or attendee_scope = 'custom') not valid;

-- 'coaching' by default on a 1:1 (an older app sends none), nothing on another kind.
create or replace function private.calendar_events_one_on_one_kind()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.one_on_one_kind := case when new.kind = 'one_on_one' then coalesce(new.one_on_one_kind, 'coaching') end;
  return new;
end;
$$;
revoke all on function private.calendar_events_one_on_one_kind() from public, anon, authenticated;
drop trigger if exists calendar_events_one_on_one_kind on public.calendar_events;
create trigger calendar_events_one_on_one_kind before insert or update on public.calendar_events
  for each row execute function private.calendar_events_one_on_one_kind();

-- A 1:1 has 2 participants at most, members and guests together (ONE_ON_ONE_MAX_2).
create or replace function private.check_one_on_one_size(p_event uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.calendar_events where id = p_event and kind = 'one_on_one')
     and (select count(*) from public.calendar_event_attendees where event_id = p_event)
       + (select count(*) from public.calendar_event_guest_attendees where event_id = p_event) > 2 then
    raise exception 'ONE_ON_ONE_MAX_2' using errcode = '23514';
  end if;
end;
$$;
revoke all on function private.check_one_on_one_size(uuid) from public, anon, authenticated;

create or replace function private.one_on_one_size_trigger()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Two statements: NEW has no event_id on calendar_events (a field is resolved when its statement first runs).
  if tg_table_name = 'calendar_events' then
    perform private.check_one_on_one_size(new.id);
  else
    perform private.check_one_on_one_size(new.event_id);
  end if;
  return null;
end;
$$;
revoke all on function private.one_on_one_size_trigger() from public, anon, authenticated;
drop trigger if exists calendar_event_attendees_one_on_one on public.calendar_event_attendees;
create trigger calendar_event_attendees_one_on_one after insert or update on public.calendar_event_attendees
  for each row execute function private.one_on_one_size_trigger();
drop trigger if exists calendar_event_guest_attendees_one_on_one on public.calendar_event_guest_attendees;
create trigger calendar_event_guest_attendees_one_on_one after insert or update on public.calendar_event_guest_attendees
  for each row execute function private.one_on_one_size_trigger();
drop trigger if exists calendar_events_one_on_one_size on public.calendar_events;
create trigger calendar_events_one_on_one_size after update of kind on public.calendar_events
  for each row when (new.kind = 'one_on_one') execute function private.one_on_one_size_trigger();

-- ── 4. Event requests ────────────────────────────────────────────────────────────────────────────────────────────

alter table public.calendar_event_requests
  add column if not exists kind text,
  add column if not exists one_on_one_kind text,
  add column if not exists attendee_user_ids uuid[] not null default '{}',
  add column if not exists notes text,
  add column if not exists event_id uuid references public.calendar_events (id) on delete set null,
  add column if not exists handled_by uuid references auth.users (id) on delete set null,
  add column if not exists handled_at timestamptz,
  add column if not exists decline_reason text;
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_status_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_status_check
  check (status in ('pending', 'accepted', 'declined', 'cancelled'));
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_kind_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_kind_check
  check (kind is null or kind in ('tournament', 'team_review', 'one_on_one', 'soloq_block', 'rest', 'other', 'scrim', 'flex', 'meeting', 'warmup_draft'));
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_one_on_one_kind_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_one_on_one_kind_check
  check (one_on_one_kind is null or (kind = 'one_on_one' and one_on_one_kind in ('coaching', 'interview')));
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_attendees_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_attendees_check
  check (cardinality(attendee_user_ids) <= 20 and (kind is distinct from 'one_on_one' or cardinality(attendee_user_ids) <= 2));
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_notes_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_notes_check
  check (notes is null or char_length(notes) <= 2000);
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_decline_reason_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_decline_reason_check
  check (decline_reason is null or char_length(decline_reason) <= 300);
create index if not exists calendar_event_requests_event_idx on public.calendar_event_requests (event_id);
create index if not exists calendar_event_requests_handled_by_idx on public.calendar_event_requests (handled_by);

-- Every id of the array is a member of the group.
create or replace function private.all_group_members(p_group uuid, p_users uuid[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from unnest(coalesce(p_users, '{}')) u
    where not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = u)
  )
$$;
revoke all on function private.all_group_members(uuid, uuid[]) from public, anon;
grant execute on function private.all_group_members(uuid, uuid[]) to authenticated;

-- A member asks for themselves, a pending request only (before, the insert did not check the status).
drop policy if exists calendar_event_requests_insert on public.calendar_event_requests;
create policy calendar_event_requests_insert on public.calendar_event_requests for insert to authenticated
  with check (
    requested_by = (select auth.uid()) and private.group_role(group_id) is not null
    and status = 'pending' and event_id is null and handled_by is null and handled_at is null and decline_reason is null
    and private.all_group_members(group_id, attendee_user_ids)
  );

-- Cyber L2: a client updates a request's status only — what the beta.36's « Accepter / Refuser » writes (the staff
-- policy calendar_event_requests_update still decides who), to 'accepted' or 'declined'; everything else goes through
-- the RPCs (definer: not bound by these grants). A handled request keeps its status: it can never be placed twice.
revoke update on public.calendar_event_requests from anon, authenticated;
grant update (status) on public.calendar_event_requests to authenticated;

create or replace function private.calendar_event_requests_status_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.status <> 'pending' and new.status is distinct from old.status then
    raise exception 'ALREADY_HANDLED' using errcode = '55000';
  end if;
  -- A client (not one of the RPCs, which run as the owner) only accepts or refuses.
  if current_user in ('authenticated', 'anon') and new.status is distinct from old.status and new.status not in ('accepted', 'declined') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.calendar_event_requests_status_guard() from public, anon, authenticated;
drop trigger if exists calendar_event_requests_status_guard on public.calendar_event_requests;
create trigger calendar_event_requests_status_guard before update on public.calendar_event_requests
  for each row execute function private.calendar_event_requests_status_guard();

-- New request: the members who can place events are told (the assistant coach no longer is).
create or replace function public.notify_calendar_event_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  staffer record;
  requester_name text;
begin
  select display_name into requester_name from public.group_members where group_id = new.group_id and user_id = new.requested_by;
  for staffer in
    select m.user_id from public.group_members m
    where m.group_id = new.group_id and m.user_id is distinct from new.requested_by
      and private.can_edit_calendar(new.group_id, m.user_id)
  loop
    perform private.notify(staffer.user_id, 'calendar_event_request',
      jsonb_build_object('groupId', new.group_id, 'requestId', new.id, 'eventName', new.event_name,
                         'requestedByName', coalesce(requester_name, '?'), 'kind', new.kind),
      '/coaching');
  end loop;
  return new;
end;
$$;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined'
]));

-- Places a request in the planning: creates the event as the staff edited it, with its participants, marks the request
-- accepted, tells the requester. Once: a request already handled answers ALREADY_HANDLED.
-- p_event: { kind, one_on_one_kind?, title, starts_at, ends_at, notes?, attendee_scope, attendee_user_ids[] }.
create or replace function public.schedule_event_request(p_request uuid, p_event jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_req   public.calendar_event_requests;
  v_users uuid[];
  v_event uuid;
  v_title text;
begin
  select * into v_req from public.calendar_event_requests where id = p_request for update;
  if v_uid is null or v_req.id is null or private.group_role(v_req.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_edit_calendar(v_req.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'ALREADY_HANDLED' using errcode = '55000';
  end if;
  if p_event is null or jsonb_typeof(p_event) <> 'object'
     or jsonb_typeof(p_event -> 'attendee_user_ids') is distinct from 'array'
     or jsonb_array_length(p_event -> 'attendee_user_ids') > 50
     or exists (select 1 from jsonb_array_elements(p_event -> 'attendee_user_ids') e where jsonb_typeof(e) <> 'string') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    select coalesce(array_agg(distinct e::uuid), '{}') into v_users from jsonb_array_elements_text(p_event -> 'attendee_user_ids') e;
  exception when invalid_text_representation then
    raise exception 'INVALID' using errcode = '22023';
  end;
  if not private.all_group_members(v_req.group_id, v_users) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  v_title := btrim(coalesce(p_event ->> 'title', ''));
  begin
    insert into public.calendar_events (group_id, kind, one_on_one_kind, title, starts_at, ends_at, notes, created_by, attendee_scope)
    values (
      v_req.group_id, p_event ->> 'kind', p_event ->> 'one_on_one_kind', v_title,
      (p_event ->> 'starts_at')::timestamptz, (p_event ->> 'ends_at')::timestamptz,
      nullif(btrim(coalesce(p_event ->> 'notes', '')), ''), v_uid, coalesce(p_event ->> 'attendee_scope', 'custom')
    )
    returning id into v_event;
    insert into public.calendar_event_attendees (event_id, user_id) select v_event, u from unnest(v_users) u;
  exception
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      if sqlerrm = 'ONE_ON_ONE_MAX_2' then raise; end if;
      raise exception 'INVALID' using errcode = '22023';
  end;
  update public.calendar_event_requests
  set status = 'accepted', event_id = v_event, handled_by = v_uid, handled_at = now()
  where id = p_request;
  if v_req.requested_by is not null and v_req.requested_by <> v_uid then
    perform private.notify(v_req.requested_by, 'event_request_accepted',
      jsonb_build_object('groupId', v_req.group_id, 'requestId', v_req.id, 'eventId', v_event, 'eventName', v_title,
                         'startsAt', p_event ->> 'starts_at'),
      '/coaching');
  end if;
  return v_event;
end;
$$;
revoke all on function public.schedule_event_request(uuid, jsonb) from public, anon;
grant execute on function public.schedule_event_request(uuid, jsonb) to authenticated;

-- Refuses a request (an optional reason, 300 characters), tells the requester.
create or replace function public.decline_event_request(p_request uuid, p_reason text default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_req public.calendar_event_requests;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_req from public.calendar_event_requests where id = p_request for update;
  if v_uid is null or v_req.id is null or private.group_role(v_req.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_edit_calendar(v_req.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'ALREADY_HANDLED' using errcode = '55000';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  update public.calendar_event_requests
  set status = 'declined', decline_reason = v_reason, handled_by = v_uid, handled_at = now()
  where id = p_request;
  if v_req.requested_by is not null and v_req.requested_by <> v_uid then
    perform private.notify(v_req.requested_by, 'event_request_declined',
      jsonb_build_object('groupId', v_req.group_id, 'requestId', v_req.id, 'eventName', v_req.event_name, 'reason', coalesce(v_reason, '')),
      '/coaching');
  end if;
end;
$$;
revoke all on function public.decline_event_request(uuid, text) from public, anon;
grant execute on function public.decline_event_request(uuid, text) to authenticated;

-- The requester withdraws their pending request.
create or replace function public.cancel_event_request(p_request uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_req public.calendar_event_requests;
begin
  select * into v_req from public.calendar_event_requests where id = p_request for update;
  if v_uid is null or v_req.id is null or v_req.requested_by is distinct from v_uid then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'ALREADY_HANDLED' using errcode = '55000';
  end if;
  update public.calendar_event_requests set status = 'cancelled', handled_by = v_uid, handled_at = now() where id = p_request;
end;
$$;
revoke all on function public.cancel_event_request(uuid) from public, anon;
grant execute on function public.cancel_event_request(uuid) to authenticated;

-- ── 5. Management RPCs: the same bodies, the assistant coach kept out of the Management writes ─────────────────

-- From 20261119165525_invite_codes_crypto_random.sql, is_group_staff → is_full_staff.
create or replace function public.create_group_invite(p_group uuid, p_role text default 'player', p_days integer default 7, p_max_uses integer default 10)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare c text;
begin
  if not private.is_full_staff(p_group) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role in ('coach', 'manager') and private.group_role(p_group) <> 'owner' then
    raise exception 'only the owner can invite coaches or managers' using errcode = '42501';
  end if;
  c := private.random_code(10);
  insert into public.group_invites (code, group_id, role, expires_at, max_uses)
  values (c, p_group, p_role, now() + make_interval(days => least(greatest(p_days, 1), 30)), least(greatest(p_max_uses, 1), 100));
  return c;
end;
$$;

-- From 20261115200423_e6v2_weekly_load_threshold_rpc.sql, is_group_staff → is_full_staff.
create or replace function public.set_weekly_load_threshold(p_group uuid, p_hours int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_full_staff(p_group) then
    raise exception 'FORBIDDEN';
  end if;
  if p_hours < 1 or p_hours > 100 then
    raise exception 'INVALID_THRESHOLD';
  end if;
  update public.groups set weekly_load_threshold_hours = p_hours where id = p_group;
end;
$$;

-- From 20261120060647_roster_member_link.sql, is_group_staff → is_full_staff.
create or replace function public.link_roster_member(p_roster uuid, p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.team_rosters;
  v_member public.group_members;
  v_ign text;
  v_tag text;
begin
  select * into v_row from public.team_rosters where id = p_roster for update;
  if v_row.id is null or v_row.scouting_id is not null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_uid is null or not private.is_full_staff(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_user is null then
    update public.team_rosters set user_id = null where id = p_roster;
    return false;
  end if;

  select * into v_member from public.group_members where group_id = v_row.group_id and user_id = p_user;
  if v_member.user_id is null then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0002';
  end if;

  -- Only a Riot ID the server verified replaces the row's one.
  if v_member.puuid_status = 'verified' and v_member.riot_id is not null and btrim(v_member.riot_id) <> '' then
    if position('#' in v_member.riot_id) > 0 then
      v_ign := nullif(btrim(left(v_member.riot_id, length(v_member.riot_id) - position('#' in reverse(v_member.riot_id)))), '');
      v_tag := nullif(btrim(right(v_member.riot_id, position('#' in reverse(v_member.riot_id)) - 1)), '');
    else
      v_ign := btrim(v_member.riot_id);
    end if;
  end if;

  update public.team_rosters set user_id = null
  where group_id = v_row.group_id and scouting_id is null and user_id = p_user and id <> p_roster;

  update public.team_rosters set
    user_id = p_user,
    puuid = case when v_member.puuid_status = 'verified' then v_member.puuid end,
    ign = coalesce(left(v_ign, 64), ign),
    tag_line = case when v_ign is not null then left(v_tag, 16) else tag_line end
  where id = p_roster;
  return coalesce(v_member.puuid_status = 'verified', false);
end;
$$;

-- From 20261119224007_scrims_in_planning.sql, is_group_staff → is_full_staff.
create or replace function public.update_match_detail(p_scrim uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
  v_scouting uuid;
  r jsonb;
  v_ign text;
  v_tag text;
begin
  select group_id into v_group from public.scrims where id = p_scrim;
  if v_group is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_uid is null or not (private.can_edit_calendar(v_group, v_uid) or private.is_full_staff(v_group, v_uid)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('prepNotes', 'reviewNotes', 'checklist', 'draftIds', 'status', 'opponentRoles'))
     or (p_patch ? 'opponentRoles' and (jsonb_typeof(p_patch->'opponentRoles') <> 'array'
         or jsonb_array_length(p_patch->'opponentRoles') > 5
         or exists (select 1 from jsonb_array_elements(p_patch->'opponentRoles') x
                    where jsonb_typeof(x) <> 'object' or jsonb_typeof(x->'riotId') <> 'string' or length(x->>'riotId') > 64
                       or position('#' in x->>'riotId') = 0
                       or coalesce(x->>'role', '') not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'))
         or (select count(distinct x->>'role') from jsonb_array_elements(p_patch->'opponentRoles') x) <> jsonb_array_length(p_patch->'opponentRoles')
         or (select count(distinct lower(btrim(x->>'riotId'))) from jsonb_array_elements(p_patch->'opponentRoles') x) <> jsonb_array_length(p_patch->'opponentRoles')))
     or (p_patch ? 'checklist' and (jsonb_typeof(p_patch->'checklist') <> 'array'
         or exists (select 1 from jsonb_array_elements(p_patch->'checklist') c
                    where jsonb_typeof(c) <> 'object' or jsonb_typeof(c->'label') <> 'string' or jsonb_typeof(c->'done') <> 'boolean'
                       or length(c->>'label') > 200)))
     or (p_patch ? 'draftIds' and jsonb_typeof(p_patch->'draftIds') <> 'array')
     or (p_patch ? 'status' and coalesce(p_patch->>'status', '') not in ('planned', 'done', 'cancelled')) then
    raise exception 'INVALID_DETAIL' using errcode = '22023';
  end if;
  begin
    update public.scrims set
      prep_notes = case when p_patch ? 'prepNotes' then nullif(p_patch->>'prepNotes', '') else prep_notes end,
      review_notes = case when p_patch ? 'reviewNotes' then nullif(p_patch->>'reviewNotes', '') else review_notes end,
      checklist = case when p_patch ? 'checklist' then p_patch->'checklist' else checklist end,
      draft_ids = case when p_patch ? 'draftIds' then array(select jsonb_array_elements_text(p_patch->'draftIds')) else draft_ids end,
      status = case when p_patch ? 'status' then p_patch->>'status' else status end
    where id = p_scrim;
  exception when check_violation then
    raise exception 'INVALID_DETAIL' using errcode = '22023';
  end;

  if p_patch ? 'opponentRoles' and jsonb_array_length(p_patch->'opponentRoles') > 0 then
    select t.id into v_scouting
    from public.scrims s join public.team_scouting t on t.group_id = s.group_id and t.opponent_key = s.opponent_key
    where s.id = p_scrim;
    if v_scouting is null then
      raise exception 'INVALID_DETAIL' using errcode = '22023';
    end if;
    for r in select * from jsonb_array_elements(p_patch->'opponentRoles') loop
      v_ign := lower(btrim(left(r->>'riotId', length(r->>'riotId') - position('#' in reverse(r->>'riotId')))));
      v_tag := lower(btrim(right(r->>'riotId', position('#' in reverse(r->>'riotId')) - 1)));
      update public.team_rosters set role = r->>'role'
      where scouting_id = v_scouting and lower(btrim(coalesce(ign, ''))) = v_ign and lower(btrim(coalesce(tag_line, ''))) = v_tag;
      if not found then
        raise exception 'INVALID_DETAIL' using errcode = '22023';
      end if;
    end loop;
  end if;
end;
$$;

-- From 20261129200000_tryouts_guests_lineup.sql, can_manage_roster → can_manage_trials, the lineup kept to can_manage_roster.
create or replace function public.add_group_guest(
  p_group uuid, p_display_name text, p_game_name text, p_tag_line text, p_platform text,
  p_source text default 'riot_id', p_lane text default null, p_lineup text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null or not private.can_manage_trials(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- The lineup is a roster decision: not the assistant coach's (Lot 25, P4).
  if p_lineup is not null and not private.can_manage_roster(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Abuse guard: 30 guests at most per group (merged ones not counted).
  if (select count(*) from public.group_guest_players where group_id = p_group and merged_user_id is null) >= 30 then
    raise exception 'LIMIT' using errcode = 'P0001';
  end if;
  begin
    insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, source, lane, lineup, created_by)
    values (
      p_group,
      left(btrim(coalesce(nullif(btrim(p_display_name), ''), p_game_name)), 64),
      btrim(p_game_name), btrim(p_tag_line), upper(btrim(p_platform)),
      coalesce(p_source, 'riot_id'), p_lane, p_lineup, v_uid
    )
    returning id into v_id;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;

-- From 20261129200000_tryouts_guests_lineup.sql, can_manage_roster → can_manage_trials, a starter / sub or a lineup kept to can_manage_roster.
create or replace function public.update_group_guest(p_guest uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.group_guest_players;
  v_game text;
  v_tag text;
  v_platform text;
begin
  select * into v_row from public.group_guest_players where id = p_guest for update;
  if v_row.id is null or private.group_role(v_row.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_trials(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  -- The lineup is a roster decision: not the assistant coach's (Lot 25, P4). Cyber L1: nor a starter's or sub's
  -- guest at all (a new Riot ID would clear their puuid).
  if (v_row.lineup is not null or (p_patch ? 'lineup' and (p_patch ->> 'lineup') is distinct from v_row.lineup))
     and not private.can_manage_roster(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_game := case when p_patch ? 'game_name' then btrim(p_patch ->> 'game_name') else v_row.game_name end;
  v_tag := case when p_patch ? 'tag_line' then btrim(p_patch ->> 'tag_line') else v_row.tag_line end;
  v_platform := case when p_patch ? 'platform' then upper(btrim(p_patch ->> 'platform')) else v_row.platform end;
  begin
    update public.group_guest_players set
      display_name = case when p_patch ? 'display_name' then left(btrim(p_patch ->> 'display_name'), 64) else display_name end,
      game_name = v_game,
      tag_line = v_tag,
      platform = v_platform,
      lane = case when p_patch ? 'lane' then p_patch ->> 'lane' else lane end,
      lineup = case when p_patch ? 'lineup' then p_patch ->> 'lineup' else lineup end,
      puuid = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else puuid end,
      puuid_status = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else puuid_status end,
      merge_candidate_user_id = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else merge_candidate_user_id end
    where id = p_guest;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
end;
$$;

-- From 20261129200000_tryouts_guests_lineup.sql, can_manage_roster → can_manage_trials, a starter / sub kept to can_manage_roster.
create or replace function public.remove_group_guest(p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
  v_lineup text;
begin
  select group_id, lineup into v_group, v_lineup from public.group_guest_players where id = p_guest;
  if v_group is null or private.group_role(v_group, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_trials(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Cyber L1: removing a starter or a sub is a roster decision, not the assistant coach's.
  if v_lineup is not null and not private.can_manage_roster(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.group_guest_players where id = p_guest;
end;
$$;
