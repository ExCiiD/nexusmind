-- Rollback of 20261211160000_drop_announcements.sql. Re-runnable.
-- Recreates public.announcements and public.announcement_dismissals as the migrations had left them before the drop
-- (20261113213333, 20261114023535, 20261115224756, 20261119165258, 20261120130207, 20261128120000, 20261206180000,
-- 20261211100100), EMPTY: the rows deleted by the drop are not restored (restore them from a dump if needed).
-- The app code removed on 11/12 (renderer, IPC, web API, Discord bot relay) has to be restored from git as well.

begin;

-- 1. The tables -------------------------------------------------------------------------------------------------

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  title      text not null check (length(trim(title)) between 1 and 120),
  body       text not null check (length(trim(body)) between 1 and 4000),
  pinned     boolean not null default false,
  -- 20261119165258 (#33): nullable, SET NULL when the author deletes their account.
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists announcements_group_idx on public.announcements (group_id, pinned desc, created_at desc);
create index if not exists announcements_created_by_fk_idx on public.announcements (created_by);

create table if not exists public.announcement_dismissals (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index if not exists announcement_dismissals_user_id_fk_idx on public.announcement_dismissals (user_id);

-- 2. RLS (the merged policies of 20261128120000) -----------------------------------------------------------------

alter table public.announcements enable row level security;
alter table public.announcement_dismissals enable row level security;

drop policy if exists announcements_select on public.announcements;
drop policy if exists announcements_insert on public.announcements;
drop policy if exists announcements_update on public.announcements;
drop policy if exists announcements_delete on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (((private.group_role(group_id) IS NOT NULL))
      OR (private.can_edit_calendar(group_id)));
create policy announcements_insert on public.announcements for insert to authenticated
  with check (private.can_edit_calendar(group_id));
create policy announcements_update on public.announcements for update to authenticated
  using (private.can_edit_calendar(group_id))
  with check (private.can_edit_calendar(group_id));
create policy announcements_delete on public.announcements for delete to authenticated
  using (private.can_edit_calendar(group_id));

drop policy if exists announcement_dismissals_own on public.announcement_dismissals;
create policy announcement_dismissals_own on public.announcement_dismissals
  for all
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));

-- 3. updated_at, @mentions (20261113213333, 20261114023535) -------------------------------------------------------

drop trigger if exists announcements_touch on public.announcements;
create trigger announcements_touch before update on public.announcements
  for each row execute function public.touch_updated_at();

create or replace function public.notify_announcement_mentions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare gm record;
declare author_name text;
begin
  select display_name into author_name from public.group_members where group_id = new.group_id and user_id = new.created_by;
  for gm in
    select user_id, display_name from public.group_members
    where group_id = new.group_id and user_id <> new.created_by
      and display_name is not null and length(trim(display_name)) > 0
      and position('@' || lower(display_name) in lower(new.body)) > 0
  loop
    perform private.notify(gm.user_id, 'mention',
      jsonb_build_object('groupId', new.group_id, 'announcementId', new.id, 'title', new.title,
                          'mentionedByName', coalesce(author_name, '?')),
      '/coaching');
  end loop;
  return new;
end;
$$;
drop trigger if exists announcements_notify_mentions on public.announcements;
create trigger announcements_notify_mentions after insert on public.announcements
  for each row execute function public.notify_announcement_mentions();
revoke all on function public.notify_announcement_mentions() from public, authenticated, anon;

-- 4. Staff XP (20261206180000; the staff_xp_actions rows were never removed) ---------------------------------------

create or replace function private.staff_xp_on_announcements() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pinned and not coalesce(old.pinned, false) then perform private.staff_xp_pay_row(tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)), auth.uid(), 'announcement_pin', new.id::text); end if;
  return null;
exception when others then raise warning 'staff_xp announcements: %', sqlerrm; return null;
end $$;
revoke all on function private.staff_xp_on_announcements() from public, anon, authenticated;

drop trigger if exists staff_xp_ins on public.announcements;
create trigger staff_xp_ins after insert on public.announcements for each row execute function private.staff_xp_on_simple_insert('announcement_create', 'id');
drop trigger if exists staff_xp_upd on public.announcements;
create trigger staff_xp_upd after update on public.announcements for each row execute function private.staff_xp_on_announcements();
drop trigger if exists staff_xp_del on public.announcements;
create trigger staff_xp_del after delete on public.announcements for each row execute function private.staff_xp_on_simple_delete('announcement_create', 'id', 'created_by');

-- 5. Realtime (20261120130207) and the DevAdmin guard (20261211100100) -------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'announcements') then
    alter publication supabase_realtime add table public.announcements;
  end if;
end $$;

do $$
begin
  if to_regprocedure('private.devadmin_guard()') is not null then
    drop trigger if exists devadmin_guard on public.announcements;
    create trigger devadmin_guard before insert or update or delete on public.announcements
      for each statement execute function private.devadmin_guard();
    drop trigger if exists devadmin_guard on public.announcement_dismissals;
    create trigger devadmin_guard before insert or update or delete on public.announcement_dismissals
      for each statement execute function private.devadmin_guard();
  end if;
end $$;

commit;
