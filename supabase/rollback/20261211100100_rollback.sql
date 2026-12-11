-- Rollback of 20261211100100_devadmin_view.sql. Re-runnable.
-- The four helpers get back their bodies (can_read_wellbeing was never touched, Cyber DA1) (20261113014149, 20261119211601, 20261204150000), the guard leaves every
-- table of the public schema, the view's functions and tables go (the access log with them).
-- Cyber DA3: the trigger on storage.objects is NOT dropped (DROP TRIGGER needs ownership of the table, which the
-- migration role does not have): private.devadmin_guard stays, as a no-op that lets every write through.
begin;
do $g$
declare
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            where ns.nspname = 'public' and c.relkind in ('r', 'p') loop
    execute format('drop trigger if exists devadmin_guard on public.%I', t.relname);
  end loop;
end
$g$;

create or replace function private.group_role(p_group uuid, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = ''
as $$ select role from public.group_members where group_id = p_group and user_id = p_user $$;

create or replace function private.has_group_role(p_group uuid, p_roles text[], p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = p_user
      and (role = any(p_roles) or staff_roles && p_roles)
  )
$$;

create or replace function private.coach_level_of(p_group uuid, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = ''
as $$
  select case when m.role = 'coach' or 'coach' = any (coalesce(m.staff_roles, '{}')) then coalesce(m.coach_level, 'head') end
  from public.group_members m where m.group_id = p_group and m.user_id = p_user
$$;

create or replace function private.can_read_player_table(p_owner uuid, p_table text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members viewer
    join public.group_members owner_m on owner_m.group_id = viewer.group_id and owner_m.user_id = p_owner
    left join public.group_sharing s on s.group_id = viewer.group_id and s.user_id = p_owner
    where viewer.user_id = auth.uid()
      and viewer.user_id <> p_owner
      and (
        (p_table in ('Session', 'Game', 'Review', 'Mistake', 'MistakeTag', 'Recording', 'Bookmark', 'ExternalReview')
          and (viewer.role = any(array['owner', 'coach', 'analyst']) or viewer.staff_roles && array['coach', 'analyst'])
          and coalesce(s.share_reviews, true))
        or (p_table in ('Assessment', 'AssessmentScore', 'StatsSnapshot', 'Badge', 'Account', 'CoachingExperiment')
          and (viewer.role = any(array['owner', 'coach', 'analyst']) or viewer.staff_roles && array['coach', 'analyst'])
          and coalesce(s.share_stats, true))
        or (p_table in ('Team', 'TeamMember', 'ChampionPoolEntry', 'DraftPrep', 'CustomGame')
          and (viewer.role = any(array['owner', 'coach', 'analyst', 'manager']) or viewer.staff_roles && array['coach', 'analyst', 'manager'])
          and s.share_team is true)
      )
  )
$$;

drop function if exists public.devadmin_access_log(integer);
drop function if exists public.devadmin_session();
drop function if exists public.devadmin_close();
drop function if exists public.devadmin_open(uuid, text);
drop function if exists public.devadmin_groups();
drop function if exists private.devadmin_guard_all();
-- Kept for the trigger on storage.objects: a no-op (coalesce(new, old), never null: null would cancel a row write).
create or replace function private.devadmin_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin return coalesce(new, old); end $$;
revoke all on function private.devadmin_guard() from public, anon, authenticated;
drop function if exists private.devadmin_view(uuid);
drop function if exists private.devadmin_mfa_ok();
drop table if exists private.devadmin_access_log;
drop table if exists private.devadmin_sessions;
commit;
