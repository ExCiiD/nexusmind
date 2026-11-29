-- Rollback of 20261129120000_realtime_shared_team_data: the 39 tables leave the supabase_realtime publication,
-- the members_changed_at trigger and column go, and anon gets back the SELECT it had on six tables
-- (team_session_player_objectives had none before). The six tables of 20261120130207_realtime_publication stay
-- published, and the publication itself stays.
-- The apps notice it on their own: the user-shared and group-shared channels are refused, so they fall back to
-- their slow polling (3 min) for this data and retry, while the core channels stay live.

do $$
declare
  t text;
begin
  foreach t in array array[
    'assigned_objectives', 'availability_exceptions', 'availability_rules', 'calendar_event_attendees',
    'calendar_event_requests', 'dev_plan_axes', 'dev_plan_checkins', 'dev_plan_progress', 'dev_plans', 'draft_log',
    'group_fundamentals', 'groups', 'micro_review_verdicts', 'opponent_dossiers', 'review_comments',
    'scrim_availability', 'scrims', 'staff_notes', 'tasks', 'team_codex_rules', 'team_custom_games',
    'team_discussion_comments', 'team_drafts', 'team_rosters', 'team_scouting', 'team_session_attendance',
    'team_session_drafts', 'team_session_feedback', 'team_session_games', 'team_session_objective_results',
    'team_session_objectives', 'team_session_player_objectives', 'team_session_prep_notes', 'trial_candidates',
    'trial_evaluations', 'vod_review_action_items', 'vod_review_assignments', 'vod_review_comments',
    'vod_review_sessions'
  ] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end
$$;

drop trigger if exists group_members_touch_group on public.group_members;
drop trigger if exists group_members_touch_group_update on public.group_members;
drop function if exists private.groups_touch_members_changed();
alter table public.groups drop column if exists members_changed_at;

grant select on public.group_members, public.scrim_availability, public.calendar_event_attendees,
  public.team_session_feedback, public.team_session_attendance, public.calendar_event_responses
to anon;
