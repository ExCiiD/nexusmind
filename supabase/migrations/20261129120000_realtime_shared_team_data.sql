-- Realtime for the team data other members change (29/11/2026, "le lobby d'equipe ne change pas").
-- 39 tables join the supabase_realtime publication, next to the six of 20261120130207_realtime_publication.
-- The apps subscribe to INSERT and UPDATE only (src/lib/realtimeCore.ts, set 'shared', channels user-shared and
-- group-shared), never DELETE, since Realtime does not filter DELETE events by RLS.
-- Realtime pushes a change to a subscriber only when that subscriber's SELECT policies let them read the row,
-- so every table below must have RLS on. The block refuses to publish a table without it (defence in depth).
-- Left out on purpose: sync_records (large json, own devices only), team_pool_entries (a publish rewrites about
-- 100 rows, the team_rosters rows of the same publish already trigger the reload), wellbeing_checkins
-- (consent-scoped health data) and group_members (Cyber M1, below).
-- Idempotent: a table already published is skipped.
--
-- Cyber M1 (docs/AUDIT_SECURITE.md, 29/11): a DELETE event carries the old row's primary key to every subscriber
-- of the table, RLS or not. For the tables whose key holds a user_id, that tells an outsider who left which team.
-- 1. group_members is not published. A trigger stamps groups.members_changed_at at each join, leave and change of
--    a member, so the groups UPDATE (RLS: the group's members only) makes every member's Lobby reload.
-- 2. anon loses SELECT on the seven published or member tables whose key holds a user_id. Their RLS already gives
--    anon no row (every policy needs auth.uid() or a group role), no policy, view or invoker function reads them
--    for anon, and the edge functions and the Discord bot use the service key: nothing changes for the apps, and
--    Realtime refuses an anon subscription to them.

-- 1. The Lobby's signal.
alter table public.groups add column if not exists members_changed_at timestamptz;

create or replace function private.groups_touch_members_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  gids uuid[];
begin
  if tg_op = 'DELETE' then
    gids := array[old.group_id];
  elsif tg_op = 'UPDATE' then
    gids := array[old.group_id, new.group_id];
  else
    gids := array[new.group_id];
  end if;
  -- Once per group and transaction: a publish that rewrites the whole team sends one event, not one per member.
  update public.groups set members_changed_at = now()
  where id = any(gids) and members_changed_at is distinct from now();
  return null;
end
$$;
revoke all on function private.groups_touch_members_changed() from public, anon, authenticated;

drop trigger if exists group_members_touch_group on public.group_members;
create trigger group_members_touch_group
  after insert or delete on public.group_members
  for each row execute function private.groups_touch_members_changed();
drop trigger if exists group_members_touch_group_update on public.group_members;
create trigger group_members_touch_group_update
  after update on public.group_members
  for each row when (old.* is distinct from new.*)
  execute function private.groups_touch_members_changed();

-- 2. No user id to anon through a DELETE event.
revoke select on public.group_members, public.scrim_availability, public.calendar_event_attendees,
  public.team_session_feedback, public.team_session_attendance, public.team_session_player_objectives,
  public.calendar_event_responses
from anon;

-- 3. The publication.
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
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
    if not exists (
      select 1 from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relname = t and c.relkind = 'r' and c.relrowsecurity
    ) then
      raise exception 'realtime: public.% is missing or has RLS off, not published', t;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
