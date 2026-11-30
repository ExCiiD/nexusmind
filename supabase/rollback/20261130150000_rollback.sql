-- Rollback of 20261130150000_event_guest_attendees.sql. Re-runnable.
-- The apps feature-detect calendarSetEventGuests: once this is gone the guests simply stop showing on the events.
begin;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calendar_event_guest_attendees') then
    alter publication supabase_realtime drop table public.calendar_event_guest_attendees;
  end if;
end
$$;

drop trigger if exists group_guest_merged_drop_event_rows on public.group_guest_players;
drop function if exists private.group_guest_merged_drop_event_rows();
drop function if exists public.set_event_guest_attendees(uuid, uuid[]);
drop table if exists public.calendar_event_guest_attendees;
drop function if exists private.calendar_event_guest_attendees_group();

commit;
