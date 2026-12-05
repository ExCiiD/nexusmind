-- POV requests, review requests and task reminders (05/12/2026, DECISIONS 05/12 « Demandes de POV et de review »).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261205170000_rollback.sql.
-- No Realtime publication.
--
-- User (05/12): « sur cette page [Notes et diagnostics] il faut un lien vers la vod youtube car le coach ne peut pas
-- corriger alors qu'il ne peut pas voir de quelle action il s'agit. ajoute un bouton "demander la pov" qui l'ajoutera
-- dans les tâches du joueur [...] un joueur peut demander une review sur une game en particulier [...] ça enverra une
-- tâche au coach [...] les tâches attribuées envoient des notifications [...] et font des rappels discord si elles
-- n'ont pas été ouvertes/lues depuis 72h ».
--
-- 1. tasks gains:
--      kind                 null (an ordinary task), 'pov_request' (the staff asks a player for a game's POV on
--                           YouTube) or 'review_request' (a player asks the coach to review a game);
--      payload              { matchId, label, message } (4 KB at most): the game and, for a review request, what the
--                           player wants reviewed and at which timers;
--      opened_at            the first time the assignee opened it (public.mark_task_opened, the assignee only);
--      discord_reminded_at  when the Discord bot reminded the assignee (service role only: not in the clients'
--                           grants below), once, 72 h after the task was created while it is still unopened.
--    A POV request is an ordinary insert by the staff (tasks_insert: can_manage_tasks). A player cannot insert tasks:
--    the review request goes through public.request_review (below).
-- 2. public.request_review(group, match_id, label, message): a member of the group who plays there (role 'player',
--    or the owner who also plays) asks for a review: one task per coach of the group (has_group_role 'coach'), else
--    the owner. created_by is the player, so the existing task_assigned trigger notifies each coach in Ascend. At most
--    10 open review requests per player and group (no flood).
-- 3. game_vod_links: the YouTube video of one of a player's own games (user_id, match_id, the 11-character id only,
--    the video's offset to the game clock). Write: the player, for their own rows. Read: the player, and the staff
--    (is_group_staff) of a group the player is a member of, while their « share my reviews » consent for that group
--    is on (group_sharing.share_reviews, the consent the diagnostics already use). Storing a link of a game the player
--    did not play is harmless: only their own staff sees it, on their own diagnostics.
--    Inserting a link closes the player's open POV requests of that match (trigger).

-- ── 1. tasks ─────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.tasks add column if not exists kind text check (kind in ('pov_request', 'review_request'));
alter table public.tasks add column if not exists payload jsonb check (payload is null or (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 4096));
alter table public.tasks add column if not exists opened_at timestamptz;
-- Cyber TR1 (05/12): the tasks that exist before this migration count as already reminded, or the bot's first run
-- would remind every old unopened task at once (50 per run). The default fills the existing rows without rewriting the
-- table or firing the tasks triggers (a constant default: now() is evaluated once), then it is dropped: new tasks get null.
alter table public.tasks add column if not exists discord_reminded_at timestamptz default now();
alter table public.tasks alter column discord_reminded_at drop default;
create index if not exists tasks_unopened_idx on public.tasks (created_at) where status = 'open' and opened_at is null and discord_reminded_at is null;

-- The clients never write the reminder mark, nor fake an opening (mark_task_opened does it, as the definer): tasks
-- has a table-wide grant, so a trigger keeps both columns for the 'authenticated' role.
-- Cyber TR3 (05/12): the same trigger keeps who asked. created_by was only a default (a task manager could insert a
-- task « created by » a player, or rewrite it later), and a review request must come from request_review alone (its
-- created_by is the player, its payload the game): a client inserts created_by = itself, never a 'review_request',
-- and never changes created_by, kind or payload afterwards (the app only updates status).
create or replace function private.tasks_guard_marks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      if new.kind = 'review_request' then
        raise exception 'review requests go through request_review' using errcode = '42501';
      end if;
      new.created_by := (select auth.uid());
      new.opened_at := null;
      new.discord_reminded_at := null;
    else
      new.created_by := old.created_by;
      new.kind := old.kind;
      new.payload := old.payload;
      new.opened_at := old.opened_at;
      new.discord_reminded_at := old.discord_reminded_at;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.tasks_guard_marks() from public, anon, authenticated;
drop trigger if exists tasks_guard_marks on public.tasks;
create trigger tasks_guard_marks before insert or update on public.tasks
  for each row execute function private.tasks_guard_marks();

create or replace function public.mark_task_opened(p_task uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tasks set opened_at = now()
  where id = p_task and assignee_id = (select auth.uid()) and opened_at is null;
$$;
revoke all on function public.mark_task_opened(uuid) from public, anon;
grant execute on function public.mark_task_opened(uuid) to authenticated;

-- ── 2. A player's review request ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.request_review(p_group uuid, p_match_id text, p_label text, p_message text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_coaches uuid[];
  v_coach uuid;
  v_title text;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group and m.user_id = v_uid and (m.role = 'player' or (m.role = 'owner' and coalesce(m.also_plays, false)))
  ) then
    raise exception 'not a player of this group' using errcode = '42501';
  end if;
  if p_match_id is null or p_match_id !~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$' then raise exception 'bad match id' using errcode = '22023'; end if;
  if length(coalesce(p_label, '')) > 120 or length(btrim(coalesce(p_message, ''))) not between 1 and 2000 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  if (select count(*) from public.tasks t where t.group_id = p_group and t.created_by = v_uid and t.kind = 'review_request' and t.status = 'open') >= 10 then
    raise exception 'too many open review requests' using errcode = '54000';
  end if;
  select display_name into v_name from public.group_members where group_id = p_group and user_id = v_uid;
  select coalesce(array_agg(m.user_id), '{}') into v_coaches from public.group_members m
    where m.group_id = p_group and m.user_id <> v_uid and private.has_group_role(p_group, array['coach'], m.user_id);
  if cardinality(v_coaches) = 0 then
    select coalesce(array_agg(m.user_id), '{}') into v_coaches from public.group_members m
      where m.group_id = p_group and m.role = 'owner' and m.user_id <> v_uid;
  end if;
  if cardinality(v_coaches) = 0 then raise exception 'no coach in this group' using errcode = 'P0002'; end if;
  v_title := left(format('Review demandée par %s : %s', coalesce(v_name, '?'), coalesce(nullif(btrim(p_label), ''), p_match_id)), 200);
  foreach v_coach in array v_coaches loop
    insert into public.tasks (group_id, title, assignee_id, created_by, kind, payload)
    values (p_group, v_title, v_coach, v_uid, 'review_request',
            jsonb_build_object('matchId', p_match_id, 'label', left(coalesce(p_label, ''), 120), 'message', left(btrim(p_message), 2000), 'playerId', v_uid));
  end loop;
  return cardinality(v_coaches);
end;
$$;
revoke all on function public.request_review(uuid, text, text, text) from public, anon;
grant execute on function public.request_review(uuid, text, text, text) to authenticated;

-- ── 3. The players' game videos ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.game_vod_links (
  user_id          uuid not null references auth.users (id) on delete cascade default auth.uid(),
  match_id         text not null check (match_id ~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$'),
  youtube_video_id text not null check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_offset_sec numeric(7, 2) check (video_offset_sec between -600 and 600),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (user_id, match_id)
);
alter table public.game_vod_links enable row level security;

drop policy if exists game_vod_links_read on public.game_vod_links;
create policy game_vod_links_read on public.game_vod_links for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.group_members m
      join public.group_sharing s on s.group_id = m.group_id and s.user_id = m.user_id
      where m.user_id = game_vod_links.user_id and s.share_reviews and private.is_group_staff(m.group_id)
    )
  );
drop policy if exists game_vod_links_write on public.game_vod_links;
create policy game_vod_links_write on public.game_vod_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop trigger if exists game_vod_links_touch on public.game_vod_links;
create trigger game_vod_links_touch before update on public.game_vod_links
  for each row execute function public.touch_updated_at();

-- A published video closes the player's open POV requests of that game.
create or replace function private.close_pov_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks set status = 'done'
  where assignee_id = new.user_id and kind = 'pov_request' and status = 'open' and payload ->> 'matchId' = new.match_id;
  return new;
end;
$$;
revoke all on function private.close_pov_requests() from public, anon, authenticated;
drop trigger if exists game_vod_links_close_pov on public.game_vod_links;
create trigger game_vod_links_close_pov after insert or update on public.game_vod_links
  for each row execute function private.close_pov_requests();
