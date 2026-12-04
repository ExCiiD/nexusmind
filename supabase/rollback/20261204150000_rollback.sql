-- Rollback of 20261204150000_planning_staff_roles.sql (Lot 25). Re-runnable.
-- Lost: the coach levels and the referent manager, the 1:1 kinds (an interview becomes a plain 1:1), the requests'
-- type, participants, notes, event link and refusal reason, and the two new notification types. A cancelled request
-- reads as declined.
begin;

drop function if exists public.schedule_event_request(uuid, jsonb);
drop function if exists public.decline_event_request(uuid, text);
drop function if exists public.cancel_event_request(uuid);
drop function if exists public.set_member_coach_level(uuid, uuid, text);
drop function if exists public.set_referent_manager(uuid, uuid);

delete from public.notifications where type in ('event_request_accepted', 'event_request_declined');
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder'
]));

-- Requests.
drop trigger if exists calendar_event_requests_status_guard on public.calendar_event_requests;
drop function if exists private.calendar_event_requests_status_guard();
grant update on public.calendar_event_requests to authenticated;
drop policy if exists calendar_event_requests_insert on public.calendar_event_requests;
create policy calendar_event_requests_insert on public.calendar_event_requests for insert to authenticated
  with check ((requested_by = (select auth.uid())) and (private.group_role(group_id) is not null));
update public.calendar_event_requests set status = 'declined' where status = 'cancelled';
alter table public.calendar_event_requests drop constraint if exists calendar_event_requests_status_check;
alter table public.calendar_event_requests add constraint calendar_event_requests_status_check
  check (status in ('pending', 'accepted', 'declined'));
alter table public.calendar_event_requests
  drop column if exists kind, drop column if exists one_on_one_kind, drop column if exists attendee_user_ids,
  drop column if exists notes, drop column if exists event_id, drop column if exists handled_by,
  drop column if exists handled_at, drop column if exists decline_reason;
drop function if exists private.all_group_members(uuid, uuid[]);

-- 1:1.
drop trigger if exists calendar_event_attendees_one_on_one on public.calendar_event_attendees;
drop trigger if exists calendar_event_guest_attendees_one_on_one on public.calendar_event_guest_attendees;
drop trigger if exists calendar_events_one_on_one_size on public.calendar_events;
drop trigger if exists calendar_events_one_on_one_kind on public.calendar_events;
drop function if exists private.one_on_one_size_trigger();
drop function if exists private.check_one_on_one_size(uuid);
drop function if exists private.calendar_events_one_on_one_kind();
alter table public.calendar_events drop constraint if exists calendar_events_one_on_one_custom_check;
alter table public.calendar_events drop constraint if exists calendar_events_one_on_one_kind_check;
alter table public.calendar_events drop column if exists one_on_one_kind;

-- Policies as they were.
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (private.is_group_staff(group_id));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using ((private.is_group_staff(group_id)) OR ((assignee_id = (select auth.uid()))))
  with check ((private.is_group_staff(group_id)) OR ((assignee_id = (select auth.uid()))));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (private.is_group_staff(group_id));

drop policy if exists "trial_candidates_insert" on public.trial_candidates;
create policy "trial_candidates_insert" on public.trial_candidates for insert to authenticated
  with check (private.can_manage_roster(group_id));
drop policy if exists "trial_candidates_update" on public.trial_candidates;
create policy "trial_candidates_update" on public.trial_candidates for update to authenticated
  using (private.can_manage_roster(group_id)) with check (private.can_manage_roster(group_id));
drop policy if exists "trial_candidates_delete" on public.trial_candidates;
create policy "trial_candidates_delete" on public.trial_candidates for delete to authenticated
  using (private.can_manage_roster(group_id));
drop policy if exists "trial_evaluations_insert" on public.trial_evaluations;
create policy "trial_evaluations_insert" on public.trial_evaluations for insert to authenticated
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));
drop policy if exists "trial_evaluations_update" on public.trial_evaluations;
create policy "trial_evaluations_update" on public.trial_evaluations for update to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)))
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));
drop policy if exists "trial_evaluations_delete" on public.trial_evaluations;
create policy "trial_evaluations_delete" on public.trial_evaluations for delete to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));

drop policy if exists "scrims_insert_staff" on public.scrims;
create policy "scrims_insert_staff" on public.scrims for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_group_staff(group_id));
drop policy if exists "scrims_update_staff" on public.scrims;
create policy "scrims_update_staff" on public.scrims for update to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));
drop policy if exists "scrims_delete_staff" on public.scrims;
create policy "scrims_delete_staff" on public.scrims for delete to authenticated
  using (private.is_group_staff(group_id));
drop policy if exists team_rosters_insert on public.team_rosters;
create policy team_rosters_insert on public.team_rosters for insert to authenticated
  with check (private.is_group_staff(group_id));
drop policy if exists team_rosters_update on public.team_rosters;
create policy team_rosters_update on public.team_rosters for update to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));
drop policy if exists team_rosters_delete on public.team_rosters;
create policy team_rosters_delete on public.team_rosters for delete to authenticated
  using (private.is_group_staff(group_id));

-- Staff tags.
drop trigger if exists group_members_forget_referent on public.group_members;
drop function if exists private.group_members_forget_referent();
alter table public.groups drop column if exists referent_manager;
drop trigger if exists group_members_sync_roles_coach_level on public.group_members;
drop function if exists private.group_members_coach_level();
alter table public.group_members drop constraint if exists group_members_coach_level_check;
alter table public.group_members drop column if exists coach_level;

-- Functions as they were.
-- From 20261119211601_member_staff_roles.sql.
create or replace function private.can_edit_calendar(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_group_role(p_group, array['owner', 'coach', 'manager'], p_user)
      or exists (select 1 from public.group_members where group_id = p_group and user_id = p_user and is_captain)
$$;

-- From 20261119211601_member_staff_roles.sql.
create or replace function private.can_manage_session(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_group_role(p_group, array['owner', 'coach', 'manager'], p_user)
      or exists (select 1 from public.group_members where group_id = p_group and user_id = p_user and is_captain)
$$;

-- From 20261129200000_tryouts_guests_lineup.sql.
create or replace function private.can_manage_roster(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach', 'manager'], p_user) $$;

-- From 20261203100000_team_followup.sql.
create or replace function private.can_manage_followup(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach'], p_user) $$;

-- From 20261119211601_member_staff_roles.sql.
create or replace function public.notify_calendar_event_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare staffer record;
declare requester_name text;
begin
  select display_name into requester_name from public.group_members where group_id = new.group_id and user_id = new.requested_by;
  for staffer in
    select user_id from public.group_members
    where group_id = new.group_id and user_id <> new.requested_by
      and (role = any(array['owner', 'coach', 'manager']) or staff_roles && array['coach', 'manager'] or is_captain)
  loop
    perform private.notify(staffer.user_id, 'calendar_event_request',
      jsonb_build_object('groupId', new.group_id, 'requestId', new.id, 'eventName', new.event_name, 'requestedByName', coalesce(requester_name, '?')),
      '/coaching');
  end loop;
  return new;
end;
$$;

-- From 20261119165525_invite_codes_crypto_random.sql.
create or replace function public.create_group_invite(p_group uuid, p_role text default 'player', p_days integer default 7, p_max_uses integer default 10)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare c text;
begin
  if not private.is_group_staff(p_group) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role in ('coach', 'manager') and private.group_role(p_group) <> 'owner' then
    raise exception 'only the owner can invite coaches or managers' using errcode = '42501';
  end if;
  c := private.random_code(10);
  insert into public.group_invites (code, group_id, role, expires_at, max_uses)
  values (c, p_group, p_role, now() + make_interval(days => least(greatest(p_days, 1), 30)), least(greatest(p_max_uses, 1), 100));
  return c;
end;
$$;

-- From 20261115200423_e6v2_weekly_load_threshold_rpc.sql.
create or replace function public.set_weekly_load_threshold(p_group uuid, p_hours int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_group_staff(p_group) then
    raise exception 'FORBIDDEN';
  end if;
  if p_hours < 1 or p_hours > 100 then
    raise exception 'INVALID_THRESHOLD';
  end if;
  update public.groups set weekly_load_threshold_hours = p_hours where id = p_group;
end;
$$;

-- From 20261120060647_roster_member_link.sql.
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
  if v_uid is null or not private.is_group_staff(v_row.group_id, v_uid) then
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

-- From 20261119224007_scrims_in_planning.sql.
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
  if v_uid is null or not (private.can_edit_calendar(v_group, v_uid) or private.is_group_staff(v_group, v_uid)) then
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

-- From 20261129200000_tryouts_guests_lineup.sql.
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
  if v_uid is null or not private.can_manage_roster(p_group, v_uid) then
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

-- From 20261129200000_tryouts_guests_lineup.sql.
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
  if not private.can_manage_roster(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'INVALID' using errcode = '22023';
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

-- From 20261129200000_tryouts_guests_lineup.sql.
create or replace function public.remove_group_guest(p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
begin
  select group_id into v_group from public.group_guest_players where id = p_guest;
  if v_group is null or private.group_role(v_group, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_roster(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.group_guest_players where id = p_guest;
end;
$$;

-- The new helpers, once nothing uses them any more.
drop function if exists private.can_manage_tasks(uuid, uuid);
drop function if exists private.can_manage_trials(uuid, uuid);
drop function if exists private.is_full_staff(uuid, uuid);
drop function if exists private.is_referent_manager(uuid, uuid);
drop function if exists private.is_assistant_coach(uuid, uuid);
drop function if exists private.is_head_coach(uuid, uuid);
drop function if exists private.coach_level_of(uuid, uuid);

commit;
