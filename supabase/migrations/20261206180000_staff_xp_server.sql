-- 06/12 (DECISIONS « XP du staff : toutes les actions », then « XP du staff sur le serveur ») : every action a coach,
-- manager, analyst or owner performs in the group earns XP, on the desktop AND on the web app. The scale lives in
-- src/lib/staffXpCore.ts (STAFF_XP_ACTIONS, `where: 'server'`); public.staff_xp_actions below is the same table, kept
-- equal by tests/unit/staffXpServerSync.test.ts. Full scale and reasons: docs/notes/XP_STAFF_BAREME_06-12.md.
--
-- How XP is earned: by the action itself, never by a client asking for it. Each table an action writes carries an
-- AFTER trigger that pays the caller (auth.uid()) once the row is written — inside the action's own transaction, so a
-- refused or rolled-back action pays nothing, and there is no RPC a client could call to farm XP. Cron jobs and
-- service-role writes have no auth.uid() and pay nothing. The trigger never makes the action fail (errors become a
-- warning). Who may perform each action is unchanged: RLS and the existing RPCs decide; XP only follows.
--
-- Guardrails, all here (private.staff_xp_pay / private.staff_xp_take_back):
--   - once per (user, action, object): the same action on the same object never pays twice, even after a delete;
--   - a delete within 24 h takes the XP back from the user who was paid (create, delete, recreate earns once);
--   - per-action daily cap and a global cap of 300 staff XP per day (Paris day), taken-back rows still count;
--   - only in a group of at least 2 members when the action happens (user, 06/12 « Oui, 2 membres min. », Cyber SX2);
--     group_create is paid to the founder when the 2nd member joins;
--   - serialised per user (advisory lock), so parallel calls cannot pass a cap;
--   - a delete never opens a subtransaction (a plain indexed update) and does nothing when its group is being deleted
--     (private.staff_xp_cascade), so a large cascade stays cheap (Cyber SX1); paying paths keep their exception block, so
--     an XP error never makes the action fail.
--
-- Tables:
--   public.staff_xp_actions  the scale (read by anyone signed in, written by migrations only);
--   public.staff_xp_ledger   one row per paid (user, action, object); the owner reads their rows; NO client writes
--                            (no insert / update / delete policy, privileges revoked);
--   public.user_xp_totals    the player's local XP published by their desktop (games, reviews, micro-reviews,
--                            assessment, local-only staff actions), so the web shows the same level:
--                            level = local_xp + sum(staff_xp_ledger.xp not taken back). Written only by
--                            public.set_my_local_xp and public.import_local_staff_xp (security definer, own row).
-- RPCs (authenticated only):
--   public.my_xp()                         my local XP, my staff XP, their sum;
--   public.set_my_local_xp(int)            the desktop publishes its local XP (self-reported, own row, bounded);
--   public.import_local_staff_xp(jsonb)    ONCE per user, until 31/12/2026 (Cyber SX4): the staff XP a desktop paid
--                                          locally since 06/12 (dev builds only), re-checked against this scale's
--                                          caps, at most 500 XP in all. Returns what was accepted.
--
-- Depends on every table below existing (team_review_dismissals = 20261205235000, tournaments v2 = 20261206000000).
-- Rollback: supabase/rollback/20261206180000_rollback.sql. Test: scripts/test-staff-xp-server.mjs (PGlite).

begin;

-- 1. The scale ---------------------------------------------------------------------------------------------------

create table if not exists public.staff_xp_actions (
  action    text primary key check (action ~ '^[a-z_]{2,40}$'),
  xp        int  not null check (xp between 1 and 50),
  daily_cap int  not null check (daily_cap between 1 and 50)
);
alter table public.staff_xp_actions enable row level security;
drop policy if exists staff_xp_actions_read on public.staff_xp_actions;
create policy staff_xp_actions_read on public.staff_xp_actions for select to authenticated using (true);
revoke insert, update, delete, truncate on public.staff_xp_actions from anon, authenticated;
revoke all on public.staff_xp_actions from anon;

-- Generated from STAFF_XP_ACTIONS (where: 'server'); tests/unit/staffXpServerSync.test.ts compares the two.
insert into public.staff_xp_actions (action, xp, daily_cap) values
  ('event_create', 8, 6), ('match_create', 12, 4), ('event_edit', 2, 5), ('scrim_prep', 20, 3), ('scrim_result', 15, 3),
  ('event_request_create', 3, 3), ('event_request_schedule', 6, 4), ('event_request_answer', 2, 5), ('event_remind', 3, 3),
  ('calendar_ics', 10, 1), ('announcement_create', 8, 3), ('announcement_pin', 1, 3), ('discussion_add', 2, 10),
  ('wellbeing_threshold', 5, 1),
  ('task_create', 4, 10), ('task_done', 3, 10), ('pov_request', 6, 5), ('review_request', 5, 3),
  ('trial_create', 15, 5), ('trial_update', 3, 5), ('trial_status', 5, 5), ('trial_verdict', 25, 3), ('trial_evaluation', 30, 4),
  ('group_create', 50, 1), ('group_logo', 5, 1), ('invite_create', 5, 3), ('member_roles', 3, 6), ('member_remove', 2, 3),
  ('guest_add', 8, 5), ('guest_update', 2, 5), ('guest_merge', 5, 5), ('roster_lineup', 5, 2), ('stats_selection', 2, 1),
  ('report_share', 30, 1),
  ('tournament_create', 30, 2), ('tournament_edit', 3, 3), ('tournament_series', 15, 2), ('tournament_team', 4, 10),
  ('tournament_match', 5, 8), ('tournament_other_match', 2, 15), ('tournament_result', 12, 4), ('tournament_finish', 30, 1),
  ('game_comment', 5, 10), ('comment_resolve', 1, 10), ('objective_assign', 15, 5), ('objective_close', 3, 5),
  ('devplan_create', 40, 2), ('devplan_axis', 5, 5), ('devplan_axis_status', 3, 5), ('devplan_checkin', 10, 5),
  ('devplan_progress', 3, 3), ('micro_correction', 4, 25), ('codex_rule', 10, 3), ('staff_note', 5, 6),
  ('vod_session_create', 25, 2), ('vod_comment', 10, 3), ('vod_action_item', 3, 6), ('vod_assignment', 5, 5),
  ('vod_assignment_done', 3, 5),
  ('followup_agenda', 30, 2), ('followup_agenda_publish', 2, 2), ('followup_point', 4, 8), ('followup_note', 8, 5),
  ('followup_kpi', 8, 3), ('followup_resource', 8, 3), ('followup_week_coach', 25, 1),
  ('team_session_start', 15, 2), ('team_session_end', 10, 2), ('team_session_attendance', 2, 2),
  ('team_session_objectives', 8, 2), ('team_session_game_info', 2, 6), ('team_session_objective_result', 3, 6),
  ('team_session_review', 30, 3), ('team_session_feedback', 10, 2), ('group_fundamental', 8, 2), ('prep_message', 5, 2),
  ('prep_player_objectives', 4, 10), ('prep_draft', 6, 4), ('prep_reorder', 1, 2),
  ('draft_log', 6, 6), ('draft_log_edit', 1, 6), ('dossier_save', 15, 3), ('dossier_publish', 20, 2), ('dossier_refresh', 3, 3),
  ('team_publish', 15, 1), ('roster_link', 3, 5),
  ('moment_dismiss', 3, 10)
on conflict (action) do update set xp = excluded.xp, daily_cap = excluded.daily_cap;

-- 2. The ledger and the published local XP -----------------------------------------------------------------------

create table if not exists public.staff_xp_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  action     text not null references public.staff_xp_actions (action) on update cascade,
  object_id  text not null check (length(object_id) between 1 and 200),
  xp         int  not null check (xp between 0 and 50),
  source     text not null default 'action' check (source in ('action', 'import')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, action, object_id)
);
create index if not exists staff_xp_ledger_user_created on public.staff_xp_ledger (user_id, created_at desc);
alter table public.staff_xp_ledger enable row level security;
drop policy if exists staff_xp_ledger_own on public.staff_xp_ledger;
create policy staff_xp_ledger_own on public.staff_xp_ledger for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.staff_xp_ledger from anon, authenticated;
revoke all on public.staff_xp_ledger from anon;

create table if not exists public.user_xp_totals (
  user_id                   uuid primary key references auth.users (id) on delete cascade,
  local_xp                  int  not null default 0 check (local_xp between 0 and 10000000),
  local_updated_at          timestamptz,
  local_ledger_imported_at  timestamptz
);
alter table public.user_xp_totals enable row level security;
drop policy if exists user_xp_totals_own on public.user_xp_totals;
create policy user_xp_totals_own on public.user_xp_totals for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.user_xp_totals from anon, authenticated;
revoke all on public.user_xp_totals from anon;

-- 3. Paying and taking back (internal) ----------------------------------------------------------------------------

create or replace function private.staff_xp_day_start()
returns timestamptz language sql stable set search_path = ''
as $$ select (date_trunc('day', now() at time zone 'Europe/Paris')) at time zone 'Europe/Paris' $$;
revoke all on function private.staff_xp_day_start() from public, anon, authenticated;

-- Pays p_user for p_action on p_object if the rules allow. Returns the XP paid (0 = nothing).
create or replace function private.staff_xp_pay(p_user uuid, p_action text, p_object text, p_source text default 'action')
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_global_cap constant int := 300;
  v_def public.staff_xp_actions;
  v_count int;
  v_total int;
  v_xp int;
begin
  if p_user is null or p_object is null or length(p_object) = 0 then return 0; end if;
  select * into v_def from public.staff_xp_actions where action = p_action;
  if not found then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_xp:' || p_user::text, 0));
  if exists (select 1 from public.staff_xp_ledger where user_id = p_user and action = p_action and object_id = left(p_object, 200)) then
    return 0;
  end if;
  select count(*) filter (where action = p_action), coalesce(sum(xp), 0)
    into v_count, v_total
    from public.staff_xp_ledger where user_id = p_user and created_at >= private.staff_xp_day_start();
  if v_count >= v_def.daily_cap then return 0; end if;
  v_xp := least(v_def.xp, v_global_cap - v_total);
  if v_xp <= 0 then return 0; end if;
  insert into public.staff_xp_ledger (user_id, action, object_id, xp, source)
    values (p_user, p_action, left(p_object, 200), v_xp, p_source)
    on conflict (user_id, action, object_id) do nothing;
  return case when found then v_xp else 0 end;
end
$$;
revoke all on function private.staff_xp_pay(uuid, text, text, text) from public, anon, authenticated;

-- A delete: the entries of p_user for these actions on p_object, younger than 24 h, are taken back.
create or replace function private.staff_xp_take_back(p_user uuid, p_actions text[], p_object text)
returns void language sql security definer set search_path = ''
as $$
  update public.staff_xp_ledger set revoked_at = now()
  where p_user is not null and user_id = p_user and action = any (p_actions) and object_id = left(p_object, 200)
    and revoked_at is null and created_at > now() - interval '24 hours'
$$;
revoke all on function private.staff_xp_take_back(uuid, text[], text) from public, anon, authenticated;

-- SX2 (user, 06/12 « Oui, 2 membres min. »): the group an action happens in, from the row it wrote (tg_table_name +
-- the row as jsonb). null = unknown: nothing is paid.
create or replace function private.staff_xp_group_of(p_table text, p_row jsonb)
returns uuid language plpgsql stable security definer set search_path = ''
as $f$
begin
  if p_row is null then return null; end if;
  if p_table = 'groups' then return (p_row ->> 'id')::uuid; end if;
  if p_row ? 'group_id' then return (p_row ->> 'group_id')::uuid; end if;
  if p_table in ('dev_plan_axes', 'dev_plan_checkins') then
    return (select d.group_id from public.dev_plans d where d.id = (p_row ->> 'plan_id')::uuid);
  elsif p_table = 'dev_plan_progress' then
    return (select d.group_id from public.dev_plan_axes a join public.dev_plans d on d.id = a.plan_id where a.id = (p_row ->> 'axis_id')::uuid);
  elsif p_table = 'trial_evaluations' then
    return (select c.group_id from public.trial_candidates c where c.id = (p_row ->> 'candidate_id')::uuid);
  elsif p_table like 'vod_review\_%' then
    return (select v.group_id from public.vod_review_sessions v where v.id = (p_row ->> 'session_id')::uuid);
  elsif p_table like 'team_session\_%' then
    return (select t.group_id from public.team_sessions t where t.id = (p_row ->> 'session_id')::uuid);
  elsif p_table = 'event_response_reminders' then
    return (select e.group_id from public.calendar_events e where e.id = (p_row ->> 'event_id')::uuid);
  end if;
  return null;
end
$f$;
revoke all on function private.staff_xp_group_of(text, jsonb) from public, anon, authenticated;

-- What every trigger calls: pays only when the action's group has at least 2 members right now (a group of one is a
-- farm: create, act, keep). Then private.staff_xp_pay applies the usual rules.
create or replace function private.staff_xp_pay_row(p_table text, p_row jsonb, p_user uuid, p_action text, p_object text)
returns int language plpgsql security definer set search_path = ''
as $f$
declare v_group uuid := private.staff_xp_group_of(p_table, p_row);
begin
  if p_user is null or v_group is null then return 0; end if;
  if (select count(*) from public.group_members m where m.group_id = v_group) < 2 then return 0; end if;
  return private.staff_xp_pay(p_user, p_action, p_object);
end
$f$;
revoke all on function private.staff_xp_pay_row(text, jsonb, uuid, text, text) from public, anon, authenticated;

-- A delete that is part of a cascade: the row's group is already gone (a group deleted), or a trigger deleted it.
-- Foreign-key cascades run their row triggers at depth 1, hence the group check. Then nothing is taken back (Cyber SX1).
create or replace function private.staff_xp_cascade(p_old jsonb)
returns boolean language sql stable security definer set search_path = ''
as $f$
  select pg_trigger_depth() > 1
      or (p_old ? 'group_id' and not exists (select 1 from public.groups g where g.id = (p_old ->> 'group_id')::uuid))
$f$;
revoke all on function private.staff_xp_cascade(jsonb) from public, anon, authenticated;

-- The Paris date, for « once per day » objects.
create or replace function private.staff_xp_today()
returns text language sql stable set search_path = ''
as $$ select to_char(now() at time zone 'Europe/Paris', 'YYYY-MM-DD') $$;
revoke all on function private.staff_xp_today() from public, anon, authenticated;

-- 4. One trigger function per table. Each: AFTER row, actor = auth.uid(), never fails the action. -------------

-- Shorthands used below: pay(action, object) = private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), action, object);
-- back(user, actions, object) = private.staff_xp_take_back(user, actions, object).

create or replace function private.staff_xp_on_calendar_events() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['event_create'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      -- A match slot (scrim, tournament) pays on its scrims row (match_create), not twice.
      if private.match_kind_of(new.kind) is null then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'event_create', new.id::text); end if;
    elsif (new.title, new.starts_at, new.ends_at, new.notes, new.kind) is distinct from (old.title, old.starts_at, old.ends_at, old.notes, old.kind) then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'event_edit', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp calendar_events: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_scrims() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['match_create', 'scrim_prep', 'scrim_result'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'match_create', new.id::text);
    elsif (coalesce(new.review_notes, '') <> '' and new.review_notes is distinct from old.review_notes)
       or (new.status = 'done' and old.status is distinct from 'done') then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'scrim_result', new.id::text);
    elsif (coalesce(new.prep_notes, '') <> '' and new.prep_notes is distinct from old.prep_notes)
       or (new.checklist is distinct from old.checklist and new.checklist is not null)
       or (new.draft_ids is distinct from old.draft_ids and new.draft_ids is not null) then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'scrim_prep', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp scrims: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_event_requests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.requested_by, array['event_request_create'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'event_request_create', new.id::text);
    elsif new.status is distinct from old.status and old.status = 'pending' then
      if new.status = 'accepted' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'event_request_schedule', new.id::text);
      elsif new.status = 'declined' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'event_request_answer', new.id::text);
      end if;
    end if;
  exception when others then raise warning 'staff_xp calendar_event_requests: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_simple_insert() returns trigger language plpgsql security definer set search_path = '' as $$
-- Tables where an insert pays one action on one object and nothing else: tg_argv[0] = action, tg_argv[1] = the column
-- naming the object (cast to text), tg_argv[2] (optional) = a second column joined with ':'.
declare
  v_row jsonb := to_jsonb(new);
  v_obj text := v_row ->> tg_argv[1];
begin
  if tg_nargs > 2 then v_obj := v_obj || ':' || coalesce(v_row ->> tg_argv[2], '-'); end if;
  perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), tg_argv[0], v_obj);
  return null;
exception when others then raise warning 'staff_xp %: %', tg_table_name, sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_simple_delete() returns trigger language plpgsql security definer set search_path = '' as $$
-- A delete taking back tg_argv[0] (comma-separated actions) on the object in column tg_argv[1], from the user in column
-- tg_argv[2] (the creator, who was paid). No exception block (Cyber SX1: no subtransaction per deleted row); a cascade
-- (deleted group, account or parent row) changes nothing.
declare
  v_row jsonb;
begin
  if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
  v_row := to_jsonb(old);
  perform private.staff_xp_take_back((v_row ->> tg_argv[2])::uuid, string_to_array(tg_argv[0], ','), v_row ->> tg_argv[1]);
  return null;
end $$;

create or replace function private.staff_xp_on_paid_delete() returns trigger language plpgsql security definer set search_path = '' as $$
-- Rows without an author column (tournament teams, VOD assignments): the take-back reaches whoever was paid for that
-- object (tg_argv[0] = action, tg_argv[1] = the object column). Same rules as staff_xp_on_simple_delete.
begin
  if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
  update public.staff_xp_ledger set revoked_at = now()
  where action = tg_argv[0] and object_id = to_jsonb(old) ->> tg_argv[1]
    and revoked_at is null and created_at > now() - interval '24 hours';
  return null;
end $$;

create or replace function private.staff_xp_on_announcements() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pinned and not coalesce(old.pinned, false) then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'announcement_pin', new.id::text); end if;
  return null;
exception when others then raise warning 'staff_xp announcements: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_groups() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    null; -- group_create is paid when the group gets its 2nd member (private.staff_xp_on_member_joined)
  else
    if new.logo_url is not null and new.logo_url is distinct from old.logo_url then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'group_logo', new.id::text);
    end if;
    if new.weekly_load_threshold_hours is distinct from old.weekly_load_threshold_hours then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'wellbeing_threshold', new.id::text);
    end if;
    if new.referent_manager is distinct from old.referent_manager then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'member_roles', new.id::text || ':ref:' || coalesce(new.referent_manager::text, 'none'));
    end if;
  end if;
  return null;
exception when others then raise warning 'staff_xp groups: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_tasks() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['task_create', 'pov_request'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      if new.kind is null then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'task_create', new.id::text);
      elsif new.kind = 'pov_request' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'pov_request', new.id::text);
      -- One request reaches every staff member (one task each): paid once per game.
      elsif new.kind = 'review_request' then
        perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'review_request', new.group_id::text || ':' || coalesce(new.payload ->> 'matchId', new.id::text));
      end if;
    elsif new.status = 'done' and old.status is distinct from 'done' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'task_done', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp tasks: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_trial_candidates() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['trial_create', 'trial_update'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'trial_create', new.id::text);
    elsif new.status is distinct from old.status then
      if new.status in ('kept', 'rejected') then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'trial_verdict', new.id::text);
      else perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'trial_status', new.id::text || ':' || new.status); end if;
    elsif (new.display_name, new.role, new.notes, new.period_start, new.period_end)
          is distinct from (old.display_name, old.role, old.notes, old.period_start, old.period_end) then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'trial_update', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp trial_candidates: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_trial_evaluations() returns trigger language plpgsql security definer set search_path = '' as $$
-- An evaluation is several rows (one per criterion): paid once per candidate and evaluator, taken back when the
-- evaluator's last row for that candidate goes.
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    if not exists (select 1 from public.trial_evaluations where candidate_id = old.candidate_id and created_by = old.created_by) then
      perform private.staff_xp_take_back(old.created_by, array['trial_evaluation'], old.candidate_id::text);
    end if;
    return null;
  end if;
  begin
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'trial_evaluation', new.candidate_id::text);
  exception when others then raise warning 'staff_xp trial_evaluations: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_group_members() returns trigger language plpgsql security definer set search_path = '' as $$
-- Only what someone does to ANOTHER member (my own look, sharing or « also plays » pays nothing).
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then return null; end if;
  -- A removal pays (one row, guarded); a cascade (deleted group or account) changes nothing.
  if tg_op = 'DELETE' and (v_actor = old.user_id or private.staff_xp_cascade(to_jsonb(old))) then return null; end if;
  begin
    if tg_op = 'UPDATE' then
      if v_actor is distinct from new.user_id
         and (new.role, new.staff_roles, new.coach_level, new.is_captain, new.roles) is distinct from (old.role, old.staff_roles, old.coach_level, old.is_captain, old.roles) then
        perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), v_actor, 'member_roles', new.group_id::text || ':' || new.user_id::text);
      end if;
      if new.lineup is distinct from old.lineup and new.lineup is not null then
        perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), v_actor, 'roster_lineup', new.group_id::text || ':' || new.user_id::text || ':' || new.lineup::text);
      end if;
    else
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), v_actor, 'member_remove', old.group_id::text || ':' || old.user_id::text);
    end if;
  exception when others then raise warning 'staff_xp group_members: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_guests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['guest_add'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'guest_add', new.id::text);
    elsif new.merged_at is not null and old.merged_at is null then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'guest_merge', new.id::text);
    elsif new.lineup is distinct from old.lineup and new.lineup is not null then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'roster_lineup', new.group_id::text || ':guest:' || new.id::text || ':' || new.lineup::text);
    elsif (new.display_name, new.game_name, new.tag_line, new.lane, new.roles) is distinct from (old.display_name, old.game_name, old.tag_line, old.lane, old.roles) then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'guest_update', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp group_guest_players: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_once_a_day() returns trigger language plpgsql security definer set search_path = '' as $$
-- Insert or update paying tg_argv[0] once a day per value of column tg_argv[1].
begin
  perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), tg_argv[0], (to_jsonb(new) ->> tg_argv[1]) || ':' || private.staff_xp_today());
  return null;
exception when others then raise warning 'staff_xp %: %', tg_table_name, sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_report_shares() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'report_share', new.group_id::text || ':' || coalesce(new.report ->> 'weekStart', new.id::text));
  return null;
exception when others then raise warning 'staff_xp report_shares: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_tournaments() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['tournament_create'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'tournament_create', new.id::text);
    elsif new.finished_at is not null and old.finished_at is null then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'tournament_finish', new.id::text);
    elsif (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'tournament_edit', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp tournaments: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_tournament_matches() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['tournament_match'], old.id::text);
    perform private.staff_xp_take_back(old.result_set_by, array['tournament_result'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'tournament_match', new.id::text);
    elsif new.result is not null and old.result is null then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'tournament_result', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp tournament_matches: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_status_change() returns trigger language plpgsql security definer set search_path = '' as $$
-- An update paying tg_argv[0] on the row's id when column tg_argv[1] becomes one of tg_argv[2] (comma-separated)
-- (booleans: 'true'). Used for resolved comments, closed objectives, done VOD clips, published agendas.
declare
  v_new text := to_jsonb(new) ->> tg_argv[1];
  v_old text := to_jsonb(old) ->> tg_argv[1];
begin
  if v_new is distinct from v_old and v_new = any (string_to_array(tg_argv[2], ',')) then
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), tg_argv[0], to_jsonb(new) ->> 'id');
  end if;
  return null;
exception when others then raise warning 'staff_xp %: %', tg_table_name, sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_dev_plan_axes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back((select p.created_by from public.dev_plans p where p.id = old.plan_id), array['devplan_axis'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      -- The axes written with the plan itself are part of devplan_create.
      if exists (select 1 from public.dev_plans p where p.id = new.plan_id and p.created_at < now() - interval '1 minute') then
        perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'devplan_axis', new.id::text);
      end if;
    elsif new.status is distinct from old.status then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'devplan_axis_status', new.id::text || ':' || new.status);
    end if;
  exception when others then raise warning 'staff_xp dev_plan_axes: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_upsert() returns trigger language plpgsql security definer set search_path = '' as $$
-- Insert or update paying tg_argv[0] once per object made of columns tg_argv[1] (and tg_argv[2], tg_argv[3]).
-- tg_argv[4] (optional): a column that must be non-empty for the row to pay.
declare
  v_row jsonb := to_jsonb(new);
  v_obj text := v_row ->> tg_argv[1];
begin
  if tg_nargs > 4 and coalesce(v_row ->> tg_argv[4], '') in ('', 'null', '[]') then return null; end if;
  if tg_nargs > 2 and tg_argv[2] <> '-' then v_obj := v_obj || ':' || coalesce(v_row ->> tg_argv[2], '-'); end if;
  if tg_nargs > 3 and tg_argv[3] <> '-' then v_obj := v_obj || ':' || coalesce(v_row ->> tg_argv[3], '-'); end if;
  perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), tg_argv[0], v_obj);
  return null;
exception when others then raise warning 'staff_xp %: %', tg_table_name, sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_team_sessions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    update public.staff_xp_ledger set revoked_at = now()
      where action in ('team_session_start', 'team_session_end') and object_id = old.id::text
        and revoked_at is null and created_at > now() - interval '24 hours';
    return null;
  end if;
  begin
    if new.status = 'live' and old.status = 'scheduled' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'team_session_start', new.id::text);
    elsif new.status = 'ended' and old.status = 'live' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'team_session_end', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp team_sessions: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_team_session_games() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.our_team_id is distinct from old.our_team_id or (coalesce(new.enemy_team_name, '') <> '' and new.enemy_team_name is distinct from old.enemy_team_name) then
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'team_session_game_info', new.id::text);
  end if;
  return null;
exception when others then raise warning 'staff_xp team_session_games: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_team_session_drafts() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['prep_draft'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'prep_draft', new.id::text);
    elsif new.position is distinct from old.position then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'prep_reorder', new.session_id::text);
    end if;
  exception when others then raise warning 'staff_xp team_session_drafts: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_draft_log() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.created_by, array['draft_log'], old.id::text);
    return null;
  end if;
  begin
    if tg_op = 'INSERT' then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'draft_log', new.id::text);
    else perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'draft_log_edit', new.id::text);
    end if;
  exception when others then raise warning 'staff_xp draft_log: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_opponent_dossiers() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_obj text := new.group_id::text || ':' || new.opponent_key;
begin
  if tg_op = 'INSERT' then
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'dossier_save', v_obj);
  else
    if new.status = 'published' and old.status is distinct from 'published' then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'dossier_publish', v_obj);
    elsif new.snapshot_at is distinct from old.snapshot_at then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'dossier_refresh', v_obj || ':' || private.staff_xp_today());
    end if;
    if (new.how_they_play, new.suggested_bans, new.game_plan) is distinct from (old.how_they_play, old.suggested_bans, old.game_plan) then
      perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'dossier_save', v_obj);
    end if;
  end if;
  return null;
exception when others then raise warning 'staff_xp opponent_dossiers: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_team_rosters() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'team_publish', new.group_id::text);
  elsif new.user_id is not null and old.user_id is distinct from new.user_id then
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'roster_link', new.id::text || ':' || new.user_id::text);
  end if;
  return null;
exception when others then raise warning 'staff_xp team_rosters: %', sqlerrm; return null;
end $$;

create or replace function private.staff_xp_on_dismissals() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if private.staff_xp_cascade(to_jsonb(old)) then return null; end if;
    perform private.staff_xp_take_back(old.dismissed_by, array['moment_dismiss'], old.id::text);
    return null;
  end if;
  if tg_op = 'UPDATE' then
    -- A restore is a take-back too: no exception block.
    if new.restored_at is not null and old.restored_at is null then
      perform private.staff_xp_take_back(old.dismissed_by, array['moment_dismiss'], old.id::text);
    end if;
    return null;
  end if;
  begin
    perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'moment_dismiss', new.id::text);
  exception when others then raise warning 'staff_xp team_review_dismissals: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function private.staff_xp_on_member_joined() returns trigger language plpgsql security definer set search_path = '' as $$
-- SX2: a group pays its founder for group_create once it has 2 members (the founder is not the one acting here).
begin
  begin
    if (select count(*) from public.group_members m where m.group_id = new.group_id) = 2 then
      perform private.staff_xp_pay((select g.created_by from public.groups g where g.id = new.group_id), 'group_create', new.group_id::text);
    end if;
  exception when others then raise warning 'staff_xp group_members insert: %', sqlerrm;
  end;
  return null;
end $$;

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname like 'staff_xp_on_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 5. The triggers (staff_xp_<table>[_<event>]) ----------------------------------------------------------------------

drop trigger if exists staff_xp on public.calendar_events;
create trigger staff_xp after insert or update or delete on public.calendar_events for each row execute function private.staff_xp_on_calendar_events();
drop trigger if exists staff_xp on public.scrims;
create trigger staff_xp after insert or update or delete on public.scrims for each row execute function private.staff_xp_on_scrims();
drop trigger if exists staff_xp on public.calendar_event_requests;
create trigger staff_xp after insert or update or delete on public.calendar_event_requests for each row execute function private.staff_xp_on_event_requests();
drop trigger if exists staff_xp on public.event_response_reminders;
create trigger staff_xp after insert on public.event_response_reminders for each row execute function private.staff_xp_on_simple_insert('event_remind', 'event_id');
drop trigger if exists staff_xp on public.calendar_subscriptions;
create trigger staff_xp after insert on public.calendar_subscriptions for each row execute function private.staff_xp_on_simple_insert('calendar_ics', 'group_id');

drop trigger if exists staff_xp_ins on public.announcements;
create trigger staff_xp_ins after insert on public.announcements for each row execute function private.staff_xp_on_simple_insert('announcement_create', 'id');
drop trigger if exists staff_xp_upd on public.announcements;
create trigger staff_xp_upd after update on public.announcements for each row execute function private.staff_xp_on_announcements();
drop trigger if exists staff_xp_del on public.announcements;
create trigger staff_xp_del after delete on public.announcements for each row execute function private.staff_xp_on_simple_delete('announcement_create', 'id', 'created_by');

drop trigger if exists staff_xp_ins on public.team_discussion_comments;
create trigger staff_xp_ins after insert on public.team_discussion_comments for each row execute function private.staff_xp_on_simple_insert('discussion_add', 'id');
drop trigger if exists staff_xp_del on public.team_discussion_comments;
create trigger staff_xp_del after delete on public.team_discussion_comments for each row execute function private.staff_xp_on_simple_delete('discussion_add', 'id', 'author_id');

drop trigger if exists staff_xp on public.groups;
create trigger staff_xp after insert or update on public.groups for each row execute function private.staff_xp_on_groups();
drop trigger if exists staff_xp on public.tasks;
create trigger staff_xp after insert or update or delete on public.tasks for each row execute function private.staff_xp_on_tasks();
drop trigger if exists staff_xp on public.trial_candidates;
create trigger staff_xp after insert or update or delete on public.trial_candidates for each row execute function private.staff_xp_on_trial_candidates();
drop trigger if exists staff_xp on public.trial_evaluations;
create trigger staff_xp after insert or delete on public.trial_evaluations for each row execute function private.staff_xp_on_trial_evaluations();
drop trigger if exists staff_xp on public.group_invites;
create trigger staff_xp after insert on public.group_invites for each row execute function private.staff_xp_on_simple_insert('invite_create', 'code');
drop trigger if exists staff_xp_ins on public.group_members;
create trigger staff_xp_ins after insert on public.group_members for each row execute function private.staff_xp_on_member_joined();
drop trigger if exists staff_xp on public.group_members;
create trigger staff_xp after update or delete on public.group_members for each row execute function private.staff_xp_on_group_members();
drop trigger if exists staff_xp on public.group_guest_players;
create trigger staff_xp after insert or update or delete on public.group_guest_players for each row execute function private.staff_xp_on_guests();
drop trigger if exists staff_xp on public.team_stats_selection;
create trigger staff_xp after insert or update on public.team_stats_selection for each row execute function private.staff_xp_on_once_a_day('stats_selection', 'group_id');
drop trigger if exists staff_xp on public.report_shares;
create trigger staff_xp after insert on public.report_shares for each row execute function private.staff_xp_on_report_shares();

drop trigger if exists staff_xp on public.tournaments;
create trigger staff_xp after insert or update or delete on public.tournaments for each row execute function private.staff_xp_on_tournaments();
drop trigger if exists staff_xp_ins on public.tournament_series;
create trigger staff_xp_ins after insert on public.tournament_series for each row execute function private.staff_xp_on_simple_insert('tournament_series', 'id');
drop trigger if exists staff_xp_del on public.tournament_series;
create trigger staff_xp_del after delete on public.tournament_series for each row execute function private.staff_xp_on_simple_delete('tournament_series', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.tournament_teams;
create trigger staff_xp_ins after insert on public.tournament_teams for each row execute function private.staff_xp_on_simple_insert('tournament_team', 'id');
drop trigger if exists staff_xp_del on public.tournament_teams;
create trigger staff_xp_del after delete on public.tournament_teams for each row execute function private.staff_xp_on_paid_delete('tournament_team', 'id');
drop trigger if exists staff_xp on public.tournament_matches;
create trigger staff_xp after insert or update or delete on public.tournament_matches for each row execute function private.staff_xp_on_tournament_matches();
drop trigger if exists staff_xp_ins on public.tournament_other_matches;
create trigger staff_xp_ins after insert on public.tournament_other_matches for each row execute function private.staff_xp_on_simple_insert('tournament_other_match', 'id');
drop trigger if exists staff_xp_del on public.tournament_other_matches;
create trigger staff_xp_del after delete on public.tournament_other_matches for each row execute function private.staff_xp_on_simple_delete('tournament_other_match', 'id', 'created_by');

drop trigger if exists staff_xp_ins on public.review_comments;
create trigger staff_xp_ins after insert on public.review_comments for each row execute function private.staff_xp_on_simple_insert('game_comment', 'id');
drop trigger if exists staff_xp_upd on public.review_comments;
create trigger staff_xp_upd after update on public.review_comments for each row execute function private.staff_xp_on_status_change('comment_resolve', 'resolved', 'true');
drop trigger if exists staff_xp_del on public.review_comments;
create trigger staff_xp_del after delete on public.review_comments for each row execute function private.staff_xp_on_simple_delete('game_comment', 'id', 'author_id');
drop trigger if exists staff_xp_ins on public.assigned_objectives;
create trigger staff_xp_ins after insert on public.assigned_objectives for each row execute function private.staff_xp_on_simple_insert('objective_assign', 'id');
drop trigger if exists staff_xp_upd on public.assigned_objectives;
create trigger staff_xp_upd after update on public.assigned_objectives for each row execute function private.staff_xp_on_status_change('objective_close', 'status', 'done,dismissed');
drop trigger if exists staff_xp_ins on public.dev_plans;
create trigger staff_xp_ins after insert on public.dev_plans for each row execute function private.staff_xp_on_simple_insert('devplan_create', 'id');
drop trigger if exists staff_xp_del on public.dev_plans;
create trigger staff_xp_del after delete on public.dev_plans for each row execute function private.staff_xp_on_simple_delete('devplan_create', 'id', 'created_by');
drop trigger if exists staff_xp on public.dev_plan_axes;
create trigger staff_xp after insert or update or delete on public.dev_plan_axes for each row execute function private.staff_xp_on_dev_plan_axes();
drop trigger if exists staff_xp on public.dev_plan_checkins;
create trigger staff_xp after insert on public.dev_plan_checkins for each row execute function private.staff_xp_on_simple_insert('devplan_checkin', 'id');
drop trigger if exists staff_xp on public.dev_plan_progress;
create trigger staff_xp after insert or update on public.dev_plan_progress for each row execute function private.staff_xp_on_upsert('devplan_progress', 'axis_id');
drop trigger if exists staff_xp on public.micro_review_verdicts;
create trigger staff_xp after insert or update on public.micro_review_verdicts for each row execute function private.staff_xp_on_upsert('micro_correction', 'answer_id');
drop trigger if exists staff_xp_ins on public.team_codex_rules;
create trigger staff_xp_ins after insert on public.team_codex_rules for each row execute function private.staff_xp_on_simple_insert('codex_rule', 'id');
drop trigger if exists staff_xp_del on public.team_codex_rules;
create trigger staff_xp_del after delete on public.team_codex_rules for each row execute function private.staff_xp_on_simple_delete('codex_rule', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.staff_notes;
create trigger staff_xp_ins after insert on public.staff_notes for each row execute function private.staff_xp_on_simple_insert('staff_note', 'id');
drop trigger if exists staff_xp_del on public.staff_notes;
create trigger staff_xp_del after delete on public.staff_notes for each row execute function private.staff_xp_on_simple_delete('staff_note', 'id', 'created_by');

drop trigger if exists staff_xp_ins on public.vod_review_sessions;
create trigger staff_xp_ins after insert on public.vod_review_sessions for each row execute function private.staff_xp_on_simple_insert('vod_session_create', 'id');
drop trigger if exists staff_xp_del on public.vod_review_sessions;
create trigger staff_xp_del after delete on public.vod_review_sessions for each row execute function private.staff_xp_on_simple_delete('vod_session_create,vod_comment', 'id', 'created_by');
drop trigger if exists staff_xp on public.vod_review_comments;
create trigger staff_xp after insert on public.vod_review_comments for each row execute function private.staff_xp_on_simple_insert('vod_comment', 'session_id');
drop trigger if exists staff_xp_ins on public.vod_review_action_items;
create trigger staff_xp_ins after insert on public.vod_review_action_items for each row execute function private.staff_xp_on_simple_insert('vod_action_item', 'id');
drop trigger if exists staff_xp_del on public.vod_review_action_items;
create trigger staff_xp_del after delete on public.vod_review_action_items for each row execute function private.staff_xp_on_simple_delete('vod_action_item', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.vod_review_assignments;
create trigger staff_xp_ins after insert on public.vod_review_assignments for each row execute function private.staff_xp_on_simple_insert('vod_assignment', 'id');
drop trigger if exists staff_xp_upd on public.vod_review_assignments;
create trigger staff_xp_upd after update on public.vod_review_assignments for each row execute function private.staff_xp_on_status_change('vod_assignment_done', 'status', 'done');
drop trigger if exists staff_xp_del on public.vod_review_assignments;
create trigger staff_xp_del after delete on public.vod_review_assignments for each row execute function private.staff_xp_on_paid_delete('vod_assignment', 'id');

drop trigger if exists staff_xp_ins on public.team_followup_agendas;
create trigger staff_xp_ins after insert on public.team_followup_agendas for each row execute function private.staff_xp_on_simple_insert('followup_agenda', 'event_id');
drop trigger if exists staff_xp_upd on public.team_followup_agendas;
create trigger staff_xp_upd after update on public.team_followup_agendas for each row execute function private.staff_xp_on_status_change('followup_agenda_publish', 'visible_to_players', 'true');
drop trigger if exists staff_xp_del on public.team_followup_agendas;
create trigger staff_xp_del after delete on public.team_followup_agendas for each row execute function private.staff_xp_on_simple_delete('followup_agenda', 'event_id', 'created_by');
drop trigger if exists staff_xp_ins on public.team_followup_points;
create trigger staff_xp_ins after insert on public.team_followup_points for each row execute function private.staff_xp_on_simple_insert('followup_point', 'id');
drop trigger if exists staff_xp_del on public.team_followup_points;
create trigger staff_xp_del after delete on public.team_followup_points for each row execute function private.staff_xp_on_simple_delete('followup_point', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.team_followup_notes;
create trigger staff_xp_ins after insert on public.team_followup_notes for each row execute function private.staff_xp_on_simple_insert('followup_note', 'id');
drop trigger if exists staff_xp_del on public.team_followup_notes;
create trigger staff_xp_del after delete on public.team_followup_notes for each row execute function private.staff_xp_on_simple_delete('followup_note', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.team_followup_kpis;
create trigger staff_xp_ins after insert on public.team_followup_kpis for each row execute function private.staff_xp_on_simple_insert('followup_kpi', 'id');
drop trigger if exists staff_xp_del on public.team_followup_kpis;
create trigger staff_xp_del after delete on public.team_followup_kpis for each row execute function private.staff_xp_on_simple_delete('followup_kpi', 'id', 'created_by');
drop trigger if exists staff_xp_ins on public.team_followup_resources;
create trigger staff_xp_ins after insert on public.team_followup_resources for each row execute function private.staff_xp_on_simple_insert('followup_resource', 'id');
drop trigger if exists staff_xp_del on public.team_followup_resources;
create trigger staff_xp_del after delete on public.team_followup_resources for each row execute function private.staff_xp_on_simple_delete('followup_resource', 'id', 'created_by');
drop trigger if exists staff_xp on public.team_followup_weekly_coach;
create trigger staff_xp after insert or update on public.team_followup_weekly_coach for each row execute function private.staff_xp_on_upsert('followup_week_coach', 'group_id', 'week_start');

drop trigger if exists staff_xp on public.team_sessions;
create trigger staff_xp after update or delete on public.team_sessions for each row execute function private.staff_xp_on_team_sessions();
drop trigger if exists staff_xp on public.team_session_attendance;
create trigger staff_xp after insert or update on public.team_session_attendance for each row execute function private.staff_xp_on_upsert('team_session_attendance', 'session_id');
drop trigger if exists staff_xp on public.team_session_objectives;
create trigger staff_xp after insert or update on public.team_session_objectives for each row execute function private.staff_xp_on_upsert('team_session_objectives', 'session_id');
drop trigger if exists staff_xp on public.team_session_games;
create trigger staff_xp after update on public.team_session_games for each row execute function private.staff_xp_on_team_session_games();
drop trigger if exists staff_xp on public.team_session_objective_results;
create trigger staff_xp after insert or update on public.team_session_objective_results for each row execute function private.staff_xp_on_upsert('team_session_objective_result', 'session_id', 'objective_id', 'game_id', 'met');
drop trigger if exists staff_xp on public.team_session_reviews;
create trigger staff_xp after insert on public.team_session_reviews for each row execute function private.staff_xp_on_simple_insert('team_session_review', 'id');
drop trigger if exists staff_xp on public.team_session_feedback;
create trigger staff_xp after insert on public.team_session_feedback for each row execute function private.staff_xp_on_simple_insert('team_session_feedback', 'session_id');
drop trigger if exists staff_xp on public.group_fundamentals;
create trigger staff_xp after insert on public.group_fundamentals for each row execute function private.staff_xp_on_simple_insert('group_fundamental', 'id');
drop trigger if exists staff_xp on public.team_session_prep_notes;
create trigger staff_xp after insert or update on public.team_session_prep_notes for each row execute function private.staff_xp_on_upsert('prep_message', 'session_id', '-', '-', 'message');
drop trigger if exists staff_xp on public.team_session_player_objectives;
create trigger staff_xp after insert or update on public.team_session_player_objectives for each row execute function private.staff_xp_on_upsert('prep_player_objectives', 'session_id', 'player_id');
drop trigger if exists staff_xp on public.team_session_drafts;
create trigger staff_xp after insert or update or delete on public.team_session_drafts for each row execute function private.staff_xp_on_team_session_drafts();

drop trigger if exists staff_xp on public.draft_log;
create trigger staff_xp after insert or update or delete on public.draft_log for each row execute function private.staff_xp_on_draft_log();
drop trigger if exists staff_xp on public.opponent_dossiers;
create trigger staff_xp after insert or update on public.opponent_dossiers for each row execute function private.staff_xp_on_opponent_dossiers();
drop trigger if exists staff_xp on public.team_rosters;
create trigger staff_xp after insert or update on public.team_rosters for each row execute function private.staff_xp_on_team_rosters();
drop trigger if exists staff_xp on public.team_review_dismissals;
create trigger staff_xp after insert or update or delete on public.team_review_dismissals for each row execute function private.staff_xp_on_dismissals();

-- 6. RPCs ---------------------------------------------------------------------------------------------------------

create or replace function public.my_xp()
returns table (local_xp int, staff_xp int, total_xp int)
language sql stable security invoker set search_path = ''
as $$
  with l as (select coalesce((select t.local_xp from public.user_xp_totals t where t.user_id = (select auth.uid())), 0) as v),
       s as (select coalesce(sum(x.xp), 0)::int as v from public.staff_xp_ledger x where x.user_id = (select auth.uid()) and x.revoked_at is null)
  select l.v, s.v, l.v + s.v from l, s
$$;
revoke all on function public.my_xp() from public, anon;
grant execute on function public.my_xp() to authenticated;

-- The desktop's own XP, self-reported (it is computed on the player's PC from their games). Own row only, bounded.
create or replace function public.set_my_local_xp(p_xp int)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p_xp is null or p_xp < 0 or p_xp > 10000000 then raise exception 'INVALID_XP' using errcode = '22023'; end if;
  insert into public.user_xp_totals (user_id, local_xp, local_updated_at) values (v_uid, p_xp, now())
  on conflict (user_id) do update set local_xp = excluded.local_xp, local_updated_at = excluded.local_updated_at;
end
$$;
revoke all on function public.set_my_local_xp(int) from public, anon;
grant execute on function public.set_my_local_xp(int) to authenticated;

-- One-time move of the staff XP a desktop paid in its local ledger (06/12 dev builds) to this ledger. p_rows: an array
-- of { action, objectId, createdAt }. Each row is re-checked: action in the scale, date between 2026-12-06 and now,
-- then the same once-per-object and caps as a live action, counted on its own day; at most 500 XP in all. Refused
-- from 2027-01-01 and on a second call (Cyber SX4: the local ledger only exists since 06/12). Returns the XP
-- accepted: the desktop removes exactly that from its local XP.
create or replace function public.import_local_staff_xp(p_rows jsonb)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row jsonb;
  v_action text;
  v_object text;
  v_at timestamptz;
  v_def public.staff_xp_actions;
  v_day_count int;
  v_day_total int;
  v_xp int;
  v_total int := 0;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if now() >= timestamptz '2027-01-01 00:00:00+01' then raise exception 'IMPORT_CLOSED' using errcode = '22023'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'INVALID_ROWS' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_xp:' || v_uid::text, 0));
  insert into public.user_xp_totals (user_id) values (v_uid) on conflict (user_id) do nothing;
  if exists (select 1 from public.user_xp_totals where user_id = v_uid and local_ledger_imported_at is not null) then
    raise exception 'ALREADY_IMPORTED' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) order by value ->> 'createdAt' loop
    v_action := v_row ->> 'action';
    v_object := 'local:' || left(coalesce(v_row ->> 'objectId', ''), 190);
    begin v_at := (v_row ->> 'createdAt')::timestamptz; exception when others then continue; end;
    if v_at is null or v_at < timestamptz '2026-12-06 00:00:00+01' or v_at > now() or v_object = 'local:' then continue; end if;
    select * into v_def from public.staff_xp_actions where action = v_action;
    if not found then continue; end if;
    if exists (select 1 from public.staff_xp_ledger where user_id = v_uid and action = v_action and object_id = v_object) then continue; end if;
    select count(*) filter (where action = v_action), coalesce(sum(xp), 0) into v_day_count, v_day_total
      from public.staff_xp_ledger where user_id = v_uid
       and created_at >= (date_trunc('day', v_at at time zone 'Europe/Paris')) at time zone 'Europe/Paris'
       and created_at < (date_trunc('day', v_at at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris';
    if v_day_count >= v_def.daily_cap then continue; end if;
    v_xp := least(v_def.xp, 300 - v_day_total, 500 - v_total);
    if v_xp <= 0 then continue; end if;
    insert into public.staff_xp_ledger (user_id, action, object_id, xp, source, created_at)
      values (v_uid, v_action, v_object, v_xp, 'import', v_at);
    v_total := v_total + v_xp;
  end loop;
  update public.user_xp_totals set local_ledger_imported_at = now() where user_id = v_uid;
  return v_total;
end
$$;
revoke all on function public.import_local_staff_xp(jsonb) from public, anon;
grant execute on function public.import_local_staff_xp(jsonb) to authenticated;

commit;
