-- Rollback of supabase/migrations/20261210214500_shared_reviews.sql. Re-runnable. The tasks a shared review completed
-- stay done; the « review_shared » and « review_coach_note » notifications are deleted (the types leave the list),
-- the coaches' notes go with their table.
drop function if exists public.delete_shared_review_note(uuid);
drop function if exists public.update_shared_review_note(uuid, integer, text, text);
drop function if exists public.add_shared_review_note(uuid, integer, text, text);
drop function if exists private.shared_review_note_notify(public.shared_reviews, uuid);
drop function if exists private.shared_review_note_check(uuid, integer, text, text);
drop function if exists private.shared_review_for_staff(uuid, uuid);
drop table if exists public.shared_review_notes;
drop table if exists private.shared_review_note_writes;
drop function if exists public.unshare_review(uuid);
drop function if exists public.share_review(uuid, uuid, text, text, text, text, integer, jsonb, text, text, jsonb);
drop table if exists public.shared_reviews;
drop table if exists private.shared_review_sends;

delete from public.notifications where type in ('review_shared', 'review_coach_note');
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
