-- Bien-être : alertes sur le planning (DECISIONS 07/12/2026 « Bien-être : alertes sur le planning »). WRITTEN, NOT
-- APPLIED: Cyber review, PGlite test (scripts/test-wellbeing-planning-alerts.mjs), then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261207120000_rollback.sql. No semicolon inside a comment.
--
-- 1. The check-in scale becomes 0-5 (0 = au plus bas). Existing 1-5 rows stay valid. Low = 2 or less, critical = 0.
-- 2. Low (1 or 2, no 0) → one suggestion a day to the group's staff (coach, managers, the owner when there is no
--    manager): « {joueur} a {état} faible déclaré aujourd'hui, il faudrait peut-être décaler {l'événement} ou baisser le
--    rythme de la semaine ». It names a state, so it is sent ONLY in the groups where the player shares wellbeing.
-- 3. Critical (a 0) declared within the 48 h before an event the player is in (any kind but rest and soloq_block)
--    → an alert row per (event, player) in wellbeing_event_alerts (no health data in it: the Planning greys the event
--    from it) and a notice to the staff. The notice carries the state and value only when the player shares
--    wellbeing with that group, otherwise « possible indisponibilité » only.
-- 4. The day before (10:00 Paris), the player is asked « Tu vas mieux ? » (in the app, and by Discord DM with buttons
--    when linked). Oui → back to normal at once (ungreyed, a planned cancel or a sub request withdrawn, the staff told
--    « {joueur} va mieux, {événement} est maintenu »). Non → like no answer: a scrim is cancelled 1 h later (after the
--    « annulation prévue » notice and its « Garder le scrim »), and a sub is asked for in every case (DECISIONS 07/12,
--    précisions). Je ne sais pas → a sub is asked for, nothing is cancelled. No answer by the
--    deadline (the previous evening 22:00 Paris for an event before noon, else 3 h before, never less than 2 h after
--    the question nor later than 30 min before the event) → a scrim is cancelled through the existing flow
--    (scrims.status = 'cancelled': every member notified, the empty auto session deleted), and a sub is asked for
--    whatever the event. Before an auto-cancel, the staff gets « annulation prévue à HH:MM » with « Garder le scrim »
--    (keep_wellbeing_scrim). Every outcome is logged on the alert (outcome, outcome_reason, outcome_by: null = job).
-- 5. Withdrawing the wellbeing consent deletes the player's alerts and the notices that named a state, turning
--    share_wellbeing off for a group deletes that group's notices about the player (Cyber W1: all of them). An alert is deleted 30 days after its event
--    ended (privacy policy § 3 bis).
-- 6. Fix: notify_scrim_members compared `user_id <> p_actor`, which matches no row when the actor is null (a job),
--    so a cancellation by a job notified nobody. Back to `is distinct from` (as 20261113180112 had it).
--
-- Cyber review 07/12 (docs/AUDIT_SECURITE.md, « Revue bien-être et alertes sur le planning »):
--   W1 the staff never learns the player's answer: the notices after the first say only « reste indisponible »,
--      « est de nouveau disponible », « n'a pas confirmé » (no reason field), the table's rows are the player's own
--      (answer and outcome_reason stay with them), the staff reads a neutral status through list_wellbeing_event_alerts,
--      and every wellbeing_* notice about the player goes when consent or sharing is withdrawn.
--   W2 the rows are read by the same people who are told: coach, managers, the owner when there is no manager.
--   W3 an alert error never fails the check-in (exception block), and the low-suggestion lookup has an index.
-- Jobs: pg_cron every 15 min, OFF until private.wellbeing_alerts_enabled() answers true (20261207120100 turns it on).
-- The check-in trigger is gated by the same switch.
begin;

-- ── 1. Scale 0-5 ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_energy_check;
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_mood_check;
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_sleep_check;
alter table public.wellbeing_checkins add constraint wellbeing_checkins_energy_check check (energy between 0 and 5);
alter table public.wellbeing_checkins add constraint wellbeing_checkins_mood_check check (mood between 0 and 5);
alter table public.wellbeing_checkins add constraint wellbeing_checkins_sleep_check check (sleep between 0 and 5);

-- Audit v2 B3: the app offers 0 only once the server accepts it. Absent (before this migration), the app keeps 1-5.
create or replace function public.wellbeing_scale()
returns jsonb language sql stable set search_path = ''
as $f$ select jsonb_build_object('min', 0, 'max', 5) $f$;
revoke all on function public.wellbeing_scale() from public, anon;
grant execute on function public.wellbeing_scale() to authenticated;

-- ── 2. Notification types ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined',
  'tournament_week_reminder', 'tournament_result_question',
  'wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check', 'wellbeing_scrim_cancel_planned',
  'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled'
]));

-- ── 3. The alerts ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.wellbeing_event_alerts (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups (id) on delete cascade,
  event_id        uuid not null references public.calendar_events (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  -- When the 0 was declared (no state, no value: those stay in wellbeing_checkins).
  reported_at     timestamptz not null,
  prompt_sent_at  timestamptz,
  deadline_at     timestamptz,
  -- Set with the question: true for a planned scrim with at least 1 h between the question and the deadline.
  auto_cancel     boolean not null default false,
  answer          text check (answer in ('yes', 'no', 'unsure')),
  answered_at     timestamptz,
  kept_by         uuid references auth.users (id) on delete set null,
  kept_at         timestamptz,
  outcome         text check (outcome in ('recovered', 'sub_needed', 'cancelled')),
  outcome_reason  text check (outcome_reason in ('answered_yes', 'answered_no', 'answered_unsure', 'no_answer')),
  outcome_at      timestamptz,
  -- Who closed it: the player (an answer), or null for the job.
  outcome_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists wellbeing_event_alerts_open_idx on public.wellbeing_event_alerts (deadline_at) where outcome is null;
create index if not exists wellbeing_event_alerts_user_idx on public.wellbeing_event_alerts (user_id);
create index if not exists wellbeing_event_alerts_group_idx on public.wellbeing_event_alerts (group_id, event_id);

-- Cyber W3: the one-a-day lookup of wellbeing_low_suggestion and the deletions by player read this index.
create index if not exists notifications_wellbeing_player_idx on public.notifications ((data->>'playerId'), created_at)
  where type = any (array['wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check',
    'wellbeing_scrim_cancel_planned', 'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled']);

alter table public.wellbeing_event_alerts enable row level security;
-- Cyber W1/W2: the player reads their own rows (with their answer). The staff reads a neutral status through
-- list_wellbeing_event_alerts. Written by the functions only.
drop policy if exists wellbeing_event_alerts_read on public.wellbeing_event_alerts;
create policy wellbeing_event_alerts_read on public.wellbeing_event_alerts for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.wellbeing_event_alerts from anon, authenticated;
grant select on public.wellbeing_event_alerts to authenticated;

-- ── 4. Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- Cyber RP2 pattern: stable, not immutable.
create or replace function private.wellbeing_alerts_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.wellbeing_alerts_enabled() from public, anon, authenticated;

-- Who hears about a player's alert: the coaches and managers of the group, the owner when there is no manager,
-- never the player themself.
create or replace function private.wellbeing_staff_recipients(p_group uuid, p_player uuid)
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select m.user_id from public.group_members m
  where m.group_id = p_group and m.user_id <> p_player
    and (m.role in ('coach', 'manager') or coalesce(m.staff_roles, '{}') && array['coach', 'manager'])
  union
  select m.user_id from public.group_members m
  where m.group_id = p_group and m.user_id <> p_player and m.role = 'owner'
    and not exists (select 1 from public.group_members x
                    where x.group_id = p_group and x.user_id <> p_player
                      and (x.role = 'manager' or 'manager' = any (coalesce(x.staff_roles, '{}'))))
$$;
revoke all on function private.wellbeing_staff_recipients(uuid, uuid) from public, anon, authenticated;

create or replace function private.shares_wellbeing(p_group uuid, p_player uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select s.share_wellbeing from public.group_sharing s where s.group_id = p_group and s.user_id = p_player), false) $$;
revoke all on function private.shares_wellbeing(uuid, uuid) from public, anon, authenticated;

-- Whether an event concerns a member (its scope, or its invitees), as remind_event_responses reads it.
create or replace function private.event_includes(p_event uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_events e
    join public.group_members m on m.group_id = e.group_id and m.user_id = p_user
    where e.id = p_event
      and case e.attendee_scope
            when 'whole_team' then true
            when 'all_players' then m.role = 'player' or m.also_plays
            when 'all_staff' then m.role in ('owner', 'coach', 'analyst', 'manager') or cardinality(m.staff_roles) > 0
            else exists (select 1 from public.calendar_event_attendees a where a.event_id = e.id and a.user_id = p_user)
          end
  )
$$;
revoke all on function private.event_includes(uuid, uuid) from public, anon, authenticated;

-- The scrim behind a calendar event, if any.
create or replace function private.event_scrim(p_event uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select s.id from public.scrims s join public.calendar_events e on e.id = p_event
  where s.calendar_event_id = e.id or s.id = e.linked_scrim_id
  order by (s.calendar_event_id = e.id) desc limit 1
$$;
revoke all on function private.event_scrim(uuid) from public, anon, authenticated;

-- The question goes out the day before the event, 10:00 Paris.
create or replace function private.wellbeing_prompt_at(p_starts_at timestamptz)
returns timestamptz language sql stable set search_path = ''
as $$ select (((p_starts_at at time zone 'Europe/Paris')::date - 1) + time '10:00') at time zone 'Europe/Paris' $$;
revoke all on function private.wellbeing_prompt_at(timestamptz) from public, anon, authenticated;

-- The deadline before the bounds of run_wellbeing_planning_checks: the previous evening 22:00 Paris for an event
-- before noon, else 3 h before.
create or replace function private.wellbeing_deadline_at(p_starts_at timestamptz)
returns timestamptz language sql stable set search_path = ''
as $$
  select case when extract(hour from p_starts_at at time zone 'Europe/Paris') < 12
              then (((p_starts_at at time zone 'Europe/Paris')::date - 1) + time '22:00') at time zone 'Europe/Paris'
              else p_starts_at - interval '3 hours' end
$$;
revoke all on function private.wellbeing_deadline_at(timestamptz) from public, anon, authenticated;

-- The base of every notice about an event and a player (no health data).
create or replace function private.wellbeing_notice(p_alert public.wellbeing_event_alerts)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'groupId', e.group_id, 'alertId', p_alert.id, 'eventId', e.id, 'eventTitle', e.title, 'eventKind', e.kind,
    'scheduledAt', e.starts_at, 'playerId', p_alert.user_id,
    'playerName', coalesce((select m.display_name from public.group_members m where m.group_id = e.group_id and m.user_id = p_alert.user_id), '?'))
  from public.calendar_events e where e.id = p_alert.event_id
$$;
revoke all on function private.wellbeing_notice(public.wellbeing_event_alerts) from public, anon, authenticated;

create or replace function private.wellbeing_notify_staff(p_group uuid, p_player uuid, p_type text, p_data jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare r uuid;
begin
  for r in select private.wellbeing_staff_recipients(p_group, p_player) loop
    perform private.notify(r, p_type, p_data, '/planning');
  end loop;
end
$$;
revoke all on function private.wellbeing_notify_staff(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- ── 5. A check-in ──────────────────────────────────────────────────────────────────────────────────────────────────

-- The states of a check-in at or under p_max, e.g. [{"state":"mood","value":0}].
create or replace function private.wellbeing_states(p_c public.wellbeing_checkins, p_max int)
returns jsonb language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('state', s.k, 'value', s.v) order by s.o), '[]'::jsonb)
  from (values (1, 'energy', p_c.energy), (2, 'mood', p_c.mood), (3, 'sleep', p_c.sleep)) s(o, k, v)
  where s.v <= p_max
$$;
revoke all on function private.wellbeing_states(public.wellbeing_checkins, int) from public, anon, authenticated;

-- A 0: an alert for every event of the player starting after now and within the 48 h after the check-in.
-- Returns the number of alerts opened (new, or reopened after an « Oui »).
create or replace function private.wellbeing_open_alerts(p_c public.wellbeing_checkins, p_now timestamptz)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  e record;
  v_alert public.wellbeing_event_alerts;
  v_opened integer := 0;
  v_data jsonb;
  v_scrim uuid;
begin
  if least(p_c.energy, p_c.mood, p_c.sleep) <> 0 then return 0; end if;
  for e in
    select ce.* from public.calendar_events ce
    join public.group_members m on m.group_id = ce.group_id and m.user_id = p_c.user_id
    where ce.starts_at > p_now and ce.starts_at > p_c.created_at and ce.starts_at <= p_c.created_at + interval '48 hours'
      and ce.kind not in ('rest', 'soloq_block')
      and private.event_includes(ce.id, p_c.user_id)
      and not exists (select 1 from public.calendar_event_responses r where r.event_id = ce.id and r.user_id = p_c.user_id and r.status = 'declined')
  loop
    v_scrim := private.event_scrim(e.id);
    if v_scrim is not null and exists (select 1 from public.scrims s where s.id = v_scrim and s.status <> 'planned') then continue; end if;
    select * into v_alert from public.wellbeing_event_alerts where event_id = e.id and user_id = p_c.user_id;
    if v_alert.id is null then
      insert into public.wellbeing_event_alerts (group_id, event_id, user_id, reported_at)
      values (e.group_id, e.id, p_c.user_id, p_c.created_at) returning * into v_alert;
    elsif v_alert.outcome = 'recovered' and v_alert.answered_at < p_c.created_at then
      -- A new 0 after « Oui, ça va mieux »: the alert opens again, the question will be asked again.
      update public.wellbeing_event_alerts set reported_at = p_c.created_at, prompt_sent_at = null, deadline_at = null,
        auto_cancel = false, answer = null, answered_at = null, kept_by = null, kept_at = null,
        outcome = null, outcome_reason = null, outcome_at = null, outcome_by = null
      where id = v_alert.id returning * into v_alert;
    else
      continue;
    end if;
    v_data := private.wellbeing_notice(v_alert);
    if private.shares_wellbeing(e.group_id, p_c.user_id) then
      v_data := v_data || jsonb_build_object('shared', true, 'states', private.wellbeing_states(p_c, 0));
    else
      v_data := v_data || jsonb_build_object('shared', false);
    end if;
    perform private.wellbeing_notify_staff(e.group_id, p_c.user_id, 'wellbeing_event_at_risk', v_data);
    v_opened := v_opened + 1;
  end loop;
  return v_opened;
end
$$;
revoke all on function private.wellbeing_open_alerts(public.wellbeing_checkins, timestamptz) from public, anon, authenticated;

-- A low (1 or 2, no 0): one suggestion a day per group where the player shares wellbeing, naming their next event
-- in the 72 h to come when there is one. Returns the number of groups told.
create or replace function private.wellbeing_low_suggestion(p_c public.wellbeing_checkins, p_now timestamptz)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  g record;
  ev record;
  v_data jsonb;
  v_told integer := 0;
begin
  if least(p_c.energy, p_c.mood, p_c.sleep) not in (1, 2) then return 0; end if;
  for g in
    select m.group_id, coalesce(m.display_name, '?') as player_name from public.group_members m
    where m.user_id = p_c.user_id and private.shares_wellbeing(m.group_id, p_c.user_id)
  loop
    if exists (select 1 from public.notifications n
               where n.type = 'wellbeing_low_suggestion' and n.created_at > p_now - interval '20 hours'
                 and n.data->>'groupId' = g.group_id::text and n.data->>'playerId' = p_c.user_id::text) then
      continue;
    end if;
    select ce.id, ce.title, ce.kind, ce.starts_at into ev from public.calendar_events ce
    where ce.group_id = g.group_id and ce.starts_at > p_now and ce.starts_at <= p_now + interval '72 hours'
      and ce.kind not in ('rest', 'soloq_block') and private.event_includes(ce.id, p_c.user_id)
      and not exists (select 1 from public.scrims s where s.id = private.event_scrim(ce.id) and s.status <> 'planned')
    order by ce.starts_at limit 1;
    v_data := jsonb_build_object('groupId', g.group_id, 'playerId', p_c.user_id, 'playerName', g.player_name,
      'shared', true, 'states', private.wellbeing_states(p_c, 2), 'checkinAt', p_c.created_at);
    if ev.id is not null then
      v_data := v_data || jsonb_build_object('eventId', ev.id, 'eventTitle', ev.title, 'eventKind', ev.kind, 'scheduledAt', ev.starts_at);
    end if;
    perform private.wellbeing_notify_staff(g.group_id, p_c.user_id, 'wellbeing_low_suggestion', v_data);
    v_told := v_told + 1;
  end loop;
  return v_told;
end
$$;
revoke all on function private.wellbeing_low_suggestion(public.wellbeing_checkins, timestamptz) from public, anon, authenticated;

create or replace function private.wellbeing_checkin_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not private.wellbeing_alerts_enabled() then return new; end if;
  -- Cyber W3: the check-in is saved whatever happens here (the 15-min job finds a missed 0 again).
  begin
    perform private.wellbeing_open_alerts(new, now());
    perform private.wellbeing_low_suggestion(new, now());
  exception when others then
    raise warning 'wellbeing alerts skipped for check-in %: %', new.id, sqlerrm;
  end;
  return new;
end
$$;
revoke all on function private.wellbeing_checkin_after_insert() from public, anon, authenticated;
drop trigger if exists wellbeing_checkin_after_insert on public.wellbeing_checkins;
create trigger wellbeing_checkin_after_insert after insert on public.wellbeing_checkins
  for each row execute function private.wellbeing_checkin_after_insert();

-- ── 6. The player's answer ─────────────────────────────────────────────────────────────────────────────────────────

-- Oui → recovered at once: the event is no longer greyed, a planned cancel and a sub request are withdrawn.
-- Non → a sub is asked for, and a planned scrim (not kept) is cancelled 1 h later (« annulation prévue » to the staff
-- first, who may keep it), unless less than 15 min would be left before the event's last 30 min.
-- Je ne sais pas → a sub is asked for, nothing is cancelled.
-- Allowed until the event starts. After a Non or a Je ne sais pas only an Oui may follow. Not after a cancellation.
create or replace function private.wellbeing_apply_answer(p_alert uuid, p_user uuid, p_answer text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v public.wellbeing_event_alerts;
  v_starts timestamptz;
  v_data jsonb;
  v_scrim uuid;
  v_cancel_at timestamptz;
begin
  if p_answer is null or p_answer not in ('yes', 'no', 'unsure') then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  select * into v from public.wellbeing_event_alerts where id = p_alert for update;
  if v.id is null or v.user_id is distinct from p_user then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  select starts_at into v_starts from public.calendar_events where id = v.event_id;
  if v.outcome in ('recovered', 'cancelled') or v_starts <= now() then
    raise exception 'ALERT_CLOSED' using errcode = '22023';
  end if;
  if (v.outcome = 'sub_needed' or v.answer is not null) and p_answer <> 'yes' then
    raise exception 'ALERT_CLOSED' using errcode = '22023';
  end if;

  if p_answer = 'yes' then
    update public.wellbeing_event_alerts set answer = 'yes', answered_at = now(), deadline_at = null, auto_cancel = false,
      outcome = 'recovered', outcome_reason = 'answered_yes', outcome_at = now(), outcome_by = p_user
    where id = v.id returning * into v;
    perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_event_cleared', private.wellbeing_notice(v));
    return v.outcome;
  end if;

  v_data := private.wellbeing_notice(v);
  v_scrim := private.event_scrim(v.event_id);
  v_cancel_at := least(now() + interval '1 hour', v_starts - interval '30 minutes');
  if p_answer = 'no' and v.kept_at is null and v_scrim is not null and v_cancel_at >= now() + interval '15 minutes'
     and exists (select 1 from public.scrims s where s.id = v_scrim and s.status = 'planned') then
    -- The cancel waits for the job at v_cancel_at, the staff may keep the scrim meanwhile.
    update public.wellbeing_event_alerts set answer = 'no', answered_at = now(), deadline_at = v_cancel_at, auto_cancel = true
    where id = v.id returning * into v;
    perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_scrim_cancel_planned',
      v_data || jsonb_build_object('cancelAt', v_cancel_at));
  else
    update public.wellbeing_event_alerts set answer = p_answer, answered_at = now(), auto_cancel = false,
      outcome = 'sub_needed', outcome_reason = 'answered_' || p_answer, outcome_at = now(), outcome_by = p_user
    where id = v.id returning * into v;
  end if;
  -- Cyber W1: no reason (the answer is the player's): « il faut un remplaçant », nothing more.
  perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_sub_needed', v_data);
  return coalesce(v.outcome, 'sub_needed');
end
$$;
revoke all on function private.wellbeing_apply_answer(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.answer_wellbeing_recovery(p_alert uuid, p_answer text)
returns text language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED' using errcode = '42501'; end if;
  return private.wellbeing_apply_answer(p_alert, auth.uid(), p_answer);
end
$$;
revoke all on function public.answer_wellbeing_recovery(uuid, text) from public, anon;
grant execute on function public.answer_wellbeing_recovery(uuid, text) to authenticated;

-- The Discord bot's buttons (service role only): the Discord account must be the one linked to the alert's player.
create or replace function public.answer_wellbeing_recovery_discord(p_discord_user text, p_alert uuid, p_answer text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_user uuid;
begin
  select user_id into v_user from public.discord_user_links where discord_user_id = p_discord_user;
  if v_user is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  return private.wellbeing_apply_answer(p_alert, v_user, p_answer);
end
$$;
revoke all on function public.answer_wellbeing_recovery_discord(text, uuid, text) from public, anon, authenticated;
grant execute on function public.answer_wellbeing_recovery_discord(text, uuid, text) to service_role;

-- « Garder le scrim »: the staff stops the auto-cancel (after a missed question or a « Non »). The sub is still asked for.
create or replace function public.keep_wellbeing_scrim(p_alert uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v public.wellbeing_event_alerts;
begin
  select * into v from public.wellbeing_event_alerts where id = p_alert for update;
  if v.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_uid is null or v_uid not in (select private.wellbeing_staff_recipients(v.group_id, v.user_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v.outcome is not null then raise exception 'ALERT_CLOSED' using errcode = '22023'; end if;
  update public.wellbeing_event_alerts set kept_by = v_uid, kept_at = now(), auto_cancel = false,
    -- After a « Non » nothing is left to wait for: the sub was asked for, the scrim stays.
    outcome = case when v.answer = 'no' then 'sub_needed' end,
    outcome_reason = case when v.answer = 'no' then 'answered_no' end,
    outcome_at = case when v.answer = 'no' then now() end
  where id = v.id;
end
$$;
revoke all on function public.keep_wellbeing_scrim(uuid) from public, anon;
grant execute on function public.keep_wellbeing_scrim(uuid) to authenticated;

-- Cyber W1/W2: the alerts that grey a group's events, for the player concerned and the people told (coach, managers,
-- the owner when there is no manager). A neutral status only: never the answer nor its reason.
create or replace function public.list_wellbeing_event_alerts(p_group uuid)
returns table (id uuid, group_id uuid, event_id uuid, user_id uuid, reported_at timestamptz, prompt_sent_at timestamptz,
               deadline_at timestamptz, auto_cancel boolean, kept_by uuid, outcome text)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.group_id, a.event_id, a.user_id, a.reported_at, a.prompt_sent_at, a.deadline_at, a.auto_cancel, a.kept_by, a.outcome
  from public.wellbeing_event_alerts a
  where a.group_id = p_group and (a.outcome is null or a.outcome = 'sub_needed')
    and (a.user_id = auth.uid() or auth.uid() in (select private.wellbeing_staff_recipients(a.group_id, a.user_id)))
$$;
revoke all on function public.list_wellbeing_event_alerts(uuid) from public, anon;
grant execute on function public.list_wellbeing_event_alerts(uuid) to authenticated;

-- ── 7. The job (every 15 min) ──────────────────────────────────────────────────────────────────────────────────────
-- p_now: for the tests (the job passes nothing). Returns what it did, for the logs and the tests.
create or replace function public.run_wellbeing_planning_checks(p_now timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  c public.wellbeing_checkins;
  a record;
  v public.wellbeing_event_alerts;
  v_deadline timestamptz;
  v_scrim uuid;
  v_data jsonb;
  v_opened integer := 0;
  v_dropped integer := 0;
  v_prompted integer := 0;
  v_cancelled integer := 0;
  v_subs integer := 0;
  v_purged integer := 0;
begin
  if not private.wellbeing_alerts_enabled() then return jsonb_build_object('enabled', false); end if;

  -- Events created or moved after the check-in: a 0 of the last 48 h finds them.
  for c in select * from public.wellbeing_checkins
           where created_at > v_now - interval '48 hours' and least(energy, mood, sleep) = 0 loop
    v_opened := v_opened + private.wellbeing_open_alerts(c, v_now);
  end loop;

  -- An event moved away (now more than 48 h after the 0, or already started without a question): nothing to ask.
  delete from public.wellbeing_event_alerts al using public.calendar_events e
  where e.id = al.event_id and al.outcome is null and al.prompt_sent_at is null
    and e.starts_at > al.reported_at + interval '48 hours';
  get diagnostics v_dropped = row_count;

  -- The question, the day before.
  for a in
    select al.id, e.starts_at, e.kind from public.wellbeing_event_alerts al join public.calendar_events e on e.id = al.event_id
    where al.outcome is null and al.prompt_sent_at is null and e.starts_at > v_now
      and v_now >= private.wellbeing_prompt_at(e.starts_at)
    for update of al
  loop
    v_deadline := greatest(private.wellbeing_deadline_at(a.starts_at), v_now + interval '2 hours');
    v_deadline := least(v_deadline, a.starts_at - interval '30 minutes');
    v_scrim := private.event_scrim((select event_id from public.wellbeing_event_alerts where id = a.id));
    update public.wellbeing_event_alerts set prompt_sent_at = v_now, deadline_at = v_deadline,
      auto_cancel = a.kind = 'scrim' and kept_at is null and v_deadline - v_now >= interval '1 hour'
        and v_scrim is not null and exists (select 1 from public.scrims s where s.id = v_scrim and s.status = 'planned')
    where id = a.id returning * into v;
    v_data := private.wellbeing_notice(v) || jsonb_build_object('deadlineAt', v.deadline_at);
    perform private.notify(v.user_id, 'wellbeing_recovery_check', v_data, '/planning');
    if v.auto_cancel then
      perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_scrim_cancel_planned',
        v_data || jsonb_build_object('cancelAt', v.deadline_at));
    end if;
    v_prompted := v_prompted + 1;
  end loop;

  -- No answer by the deadline, or a « Non » whose cancel time has come. A sub is asked for in every case (once: a « Non »
  -- already asked for it).
  for v in
    select * from public.wellbeing_event_alerts
    where outcome is null and prompt_sent_at is not null and (answer is null or answer = 'no') and deadline_at <= v_now
    for update
  loop
    v_scrim := private.event_scrim(v.event_id);
    v_data := private.wellbeing_notice(v);
    if v.auto_cancel and v.kept_at is null and v_scrim is not null
       and exists (select 1 from public.scrims s where s.id = v_scrim and s.status = 'planned') then
      -- The existing flow: every member is notified (scrim_updated), the empty auto session is deleted.
      update public.scrims set status = 'cancelled' where id = v_scrim;
      update public.wellbeing_event_alerts set outcome = 'cancelled', outcome_at = v_now, outcome_by = null,
        outcome_reason = case when v.answer = 'no' then 'answered_no' else 'no_answer' end
      where id = v.id;
      perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_scrim_auto_cancelled', v_data);
      v_cancelled := v_cancelled + 1;
      if v.answer is null then
        perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_sub_needed', v_data);
      end if;
    elsif v.answer = 'no' then
      -- Kept: the « Non » already asked for a sub.
      update public.wellbeing_event_alerts set outcome = 'sub_needed', outcome_reason = 'answered_no', outcome_at = v_now, outcome_by = null
      where id = v.id;
    else
      update public.wellbeing_event_alerts set outcome = 'sub_needed', outcome_reason = 'no_answer', outcome_at = v_now, outcome_by = null
      where id = v.id;
      perform private.wellbeing_notify_staff(v.group_id, v.user_id, 'wellbeing_sub_needed', v_data);
      v_subs := v_subs + 1;
    end if;
  end loop;

  -- Kept 30 days after the event, then deleted (privacy policy § 3 bis).
  delete from public.wellbeing_event_alerts al using public.calendar_events e
  where e.id = al.event_id and e.ends_at < v_now - interval '30 days';
  get diagnostics v_purged = row_count;

  return jsonb_build_object('enabled', true, 'opened', v_opened, 'dropped', v_dropped, 'prompted', v_prompted,
    'cancelled', v_cancelled, 'subNeeded', v_subs, 'purged', v_purged);
end
$$;
revoke all on function public.run_wellbeing_planning_checks(timestamptz) from public, anon, authenticated;

-- ── 8. Consent ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- Cyber W1: every notice of these alerts about the player (the staff's and their own question), in one group or all.
create or replace function private.wellbeing_forget_shared_notices(p_player uuid, p_group uuid)
returns void language sql security definer set search_path = ''
as $$
  delete from public.notifications n
  where n.type = any (array['wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check',
      'wellbeing_scrim_cancel_planned', 'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled'])
    and n.data->>'playerId' = p_player::text and (p_group is null or n.data->>'groupId' = p_group::text)
$$;
revoke all on function private.wellbeing_forget_shared_notices(uuid, uuid) from public, anon, authenticated;

-- Withdrawal (set_wellbeing_consent deletes the check-ins): the alerts drawn from them and the notices go too.
create or replace function private.wellbeing_consent_withdrawn()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not new.granted then
    delete from public.wellbeing_event_alerts where user_id = new.user_id;
    perform private.wellbeing_forget_shared_notices(new.user_id, null);
  end if;
  return new;
end
$$;
revoke all on function private.wellbeing_consent_withdrawn() from public, anon, authenticated;
drop trigger if exists wellbeing_consent_withdrawn on public.wellbeing_consent_events;
create trigger wellbeing_consent_withdrawn after insert on public.wellbeing_consent_events
  for each row execute function private.wellbeing_consent_withdrawn();

-- Sharing turned off for a group: the staff of that group no longer keeps the states it was told.
create or replace function private.wellbeing_sharing_off()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.share_wellbeing and not new.share_wellbeing then
    perform private.wellbeing_forget_shared_notices(new.user_id, new.group_id);
  end if;
  return new;
end
$$;
revoke all on function private.wellbeing_sharing_off() from public, anon, authenticated;
drop trigger if exists wellbeing_sharing_off on public.group_sharing;
create trigger wellbeing_sharing_off after update of share_wellbeing on public.group_sharing
  for each row execute function private.wellbeing_sharing_off();

-- ── 9. notify_scrim_members: a null actor (a job) excludes nobody ─────────────────────────────────────────────────
create or replace function public.notify_scrim_members(p_scrim public.scrims, p_type text, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare gm record;
begin
  for gm in select user_id from public.group_members where group_id = p_scrim.group_id and user_id is distinct from p_actor loop
    perform private.notify(gm.user_id, p_type,
      jsonb_build_object('groupId', p_scrim.group_id, 'scrimId', p_scrim.id,
                          'title', p_scrim.title, 'scheduledAt', p_scrim.scheduled_at),
      '/scrims?scrimId=' || p_scrim.id);
  end loop;
end;
$$;
revoke all on function public.notify_scrim_members(public.scrims, text, uuid) from public, authenticated, anon;

commit;

-- Scheduled where pg_cron exists (every 15 min, returns at once while off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('wellbeing-planning-checks', '*/15 * * * *', 'select public.run_wellbeing_planning_checks()');
  end if;
end
$cron$;
