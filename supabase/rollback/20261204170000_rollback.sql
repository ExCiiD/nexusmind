-- Rollback of 20261204170000_tournaments.sql (Lot 26). Re-runnable.
-- Lost: the tournaments, their matches (the other teams' ones too), teams, weeks and the players' records (personal trophy rooms included), the
-- trophy-room setting, and the two notification types. The « Tournoi » slots, their scrims and sessions stay.
begin;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('tournament-reminders', 'tournament-result-questions');
  end if;
end
$cron$;

drop function if exists public.run_tournament_reminders();
drop function if exists public.run_tournament_result_questions();
drop function if exists public.get_player_trophies(uuid);
drop function if exists public.set_my_trophies_public(boolean);
drop function if exists public.finish_tournament(uuid, integer, integer);
drop function if exists public.skip_tournament_week(uuid, date);
drop function if exists public.compute_tournament_match_result(uuid);
drop function if exists public.set_tournament_match_result(uuid, text, integer, integer);
drop function if exists public.delete_tournament_match(uuid);
drop function if exists public.delete_tournament_other_match(uuid);
drop function if exists public.save_tournament_other_match(uuid, uuid, jsonb);
drop function if exists public.save_tournament_match(uuid, uuid, jsonb);
drop function if exists public.delete_tournament_team(uuid);
drop function if exists public.save_tournament_team(uuid, uuid, jsonb);
drop function if exists public.set_tournament_reminder(uuid, integer, integer);
drop function if exists public.delete_tournament(uuid);
drop function if exists public.save_tournament(uuid, uuid, jsonb);
drop function if exists public.delete_tournament_series(uuid);
drop function if exists public.save_tournament_series(uuid, uuid, text, text, text);

delete from public.notifications where type in ('tournament_week_reminder', 'tournament_result_question');
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined'
]));

drop trigger if exists tournaments_forget_records on public.tournaments;
drop table if exists public.tournament_player_records;
drop table if exists public.tournament_weeks;
drop table if exists public.tournament_other_matches;
drop table if exists public.tournament_matches;
drop table if exists public.tournament_teams;
drop table if exists public.tournaments;
drop table if exists public.tournament_series;
drop table if exists public.user_trophy_settings;

drop function if exists private.tournaments_forget_records();
drop function if exists private.apply_computed_result(uuid);
drop function if exists private.refresh_tournament_records(uuid);
drop function if exists private.tournament_match_tally(uuid);
drop function if exists private.tournament_match_games(uuid);
drop function if exists private.series_result(text, integer, integer);
drop function if exists private.tournament_recipients(uuid);
drop function if exists private.tournament_jobs_enabled();
drop function if exists private.can_manage_tournaments(uuid, uuid);
drop function if exists private.forbid_unless(boolean);

commit;
