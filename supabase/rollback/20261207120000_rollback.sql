-- Rollback of 20261207120000_wellbeing_planning_alerts.sql. Roll back 20261207120100 first. Re-runnable.
-- Data that does not come back the way it was:
--   - check-in values at 0 become 1 (the 1-5 scale has no 0), the rest is untouched,
--   - the alerts and the notices of the 7 wellbeing_* types are deleted,
--   - a scrim the job cancelled stays cancelled.
-- notify_scrim_members keeps `is distinct from` (the fix of 20261113180112, lost by e8): nothing depends on the bug.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'wellbeing-planning-checks') then
    perform cron.unschedule('wellbeing-planning-checks');
  end if;
end
$cron$;

begin;

drop trigger if exists wellbeing_checkin_after_insert on public.wellbeing_checkins;
drop trigger if exists wellbeing_consent_withdrawn on public.wellbeing_consent_events;
drop trigger if exists wellbeing_sharing_off on public.group_sharing;

drop function if exists public.run_wellbeing_planning_checks(timestamptz);
drop function if exists public.keep_wellbeing_scrim(uuid);
drop function if exists public.list_wellbeing_event_alerts(uuid);
drop function if exists public.wellbeing_scale();
drop index if exists public.notifications_wellbeing_player_idx;
drop function if exists public.answer_wellbeing_recovery_discord(text, uuid, text);
drop function if exists public.answer_wellbeing_recovery(uuid, text);
drop function if exists private.wellbeing_apply_answer(uuid, uuid, text);
drop function if exists private.wellbeing_checkin_after_insert();
drop function if exists private.wellbeing_low_suggestion(public.wellbeing_checkins, timestamptz);
drop function if exists private.wellbeing_open_alerts(public.wellbeing_checkins, timestamptz);
drop function if exists private.wellbeing_states(public.wellbeing_checkins, int);
drop function if exists private.wellbeing_consent_withdrawn();
drop function if exists private.wellbeing_sharing_off();
drop function if exists private.wellbeing_forget_shared_notices(uuid, uuid);
drop function if exists private.wellbeing_notify_staff(uuid, uuid, text, jsonb);
drop function if exists private.wellbeing_notice(public.wellbeing_event_alerts);
drop table if exists public.wellbeing_event_alerts;
drop function if exists private.wellbeing_deadline_at(timestamptz);
drop function if exists private.wellbeing_prompt_at(timestamptz);
drop function if exists private.event_scrim(uuid);
drop function if exists private.event_includes(uuid, uuid);
drop function if exists private.shares_wellbeing(uuid, uuid);
drop function if exists private.wellbeing_staff_recipients(uuid, uuid);
drop function if exists private.wellbeing_alerts_enabled();

delete from public.notifications where type in ('wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check',
  'wellbeing_scrim_cancel_planned', 'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled');
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined',
  'tournament_week_reminder', 'tournament_result_question'
]));

update public.wellbeing_checkins set energy = greatest(energy, 1), mood = greatest(mood, 1), sleep = greatest(sleep, 1)
where least(energy, mood, sleep) = 0;
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_energy_check;
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_mood_check;
alter table public.wellbeing_checkins drop constraint if exists wellbeing_checkins_sleep_check;
alter table public.wellbeing_checkins add constraint wellbeing_checkins_energy_check check (energy between 1 and 5);
alter table public.wellbeing_checkins add constraint wellbeing_checkins_mood_check check (mood between 1 and 5);
alter table public.wellbeing_checkins add constraint wellbeing_checkins_sleep_check check (sleep between 1 and 5);

commit;
