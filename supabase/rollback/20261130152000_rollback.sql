-- Rollback of 20261130152000_guest_attendance_realtime.sql. Re-runnable.
begin;

do $$
declare
  t text;
begin
  foreach t in array array['calendar_event_guest_attendees', 'team_session_guest_attendance'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end
$$;

commit;
