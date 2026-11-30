-- Realtime for the guests' event and session attendance (30/11/2026, Cyber C2, docs/audits/CYBER_INVITES_30-11.md).
-- DO NOT APPLY with 20261130150000 / 20261130151000. Apply only once the app is fixed and the IO incident plan n° 1 is
-- rolled back (the publication went from 45 tables down; each table added recreates subscriptions at every
-- reconnection), with Cyber's OK. Note (M1, 29/11): DELETE events are not filtered by RLS, so a signed-in user outside
-- the group would receive the keys (event_id, guest_id) / (session_id, guest_id): the same accepted residue as M1.
-- Until then the screens refetch after a write and on their periodic refresh.

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['calendar_event_guest_attendees', 'team_session_guest_attendance'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
