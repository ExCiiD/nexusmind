-- Rollback of 20261130151000_team_session_guest_attendance.sql. Re-runnable.
-- The apps feature-detect teamSessionSetGuestAttendance: once this is gone the guests' attendance rows stop showing.
begin;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_session_guest_attendance') then
    alter publication supabase_realtime drop table public.team_session_guest_attendance;
  end if;
end
$$;

drop table if exists public.team_session_guest_attendance;
drop function if exists private.team_session_guest_attendance_fill();

commit;
