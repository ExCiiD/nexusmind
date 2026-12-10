-- A player sends a review to their coach (10/12/2026, DECISIONS 10/12 « Envoyer une review au coach »).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261210214500_rollback.sql.
-- No Realtime publication (the coach's list reloads on open and with the notification).
--
-- User (10/12): « ajouter option pour envoyer review externe au coach (peut etre lié à une tache, soit user complete la
-- taches, soit il l'envoie directement à son coach et le coach peut voir la review directement sur ascend). peut faire
-- la meme chose review de games perso mais remplacer enregistrement par url youtube et lecteur integré ytb dans la vue
-- coach ».
--
-- 1. public.shared_reviews: a copy of one review, made by the player's app when they send it (external review of a
--    YouTube video, or one of their games reviewed in Ascend with the game's YouTube video in place of the recording,
--    which never leaves the PC). What is stored: the YouTube video's 11-character id (unlisted is fine: the id is the
--    secret, and only the people below read it), the timeline notes (time label, text, video second, kind), the
--    « Ressenti et analyse » text, a title, the game's match id and a few display facts (champion, KDA…).
--    Read: the sender, and the staff (private.is_group_staff: owner, coach, analyst) of the group it was sent to while
--    the sender is still a member of it. No client writes the table: public.share_review and public.unshare_review do.
-- 2. public.share_review(...): the sender plays in the group (role player, the owner who also plays, or a roster role
--    starter / sub / tryout). One row per (group, sender, source, local review): sending again updates it. Optionally
--    attached to one of the sender's open tasks of that group, which it completes (status 'done').
--    Anti-abuse: 10 sends an hour and 40 a day per sender (private.shared_review_sends, the function's own
--    bookkeeping, kept 2 days), 100 shared reviews per sender and group, notes 300 at most (64 KB), text 8,000
--    characters. The notes are rebuilt from their known fields only (no extra keys reach the coach).
--    Notifies (private.notify, prefs-aware, type 'review_shared') the group's coaches, else its owner, plus the staff
--    member who created the attached task, on the first send and when a task is attached; never the sender.
-- 3. public.unshare_review(id): the sender takes it back. The row goes (its coach notes with it), the task it completed
--    is open again, and the notifications about it are deleted.
-- 4. public.shared_review_notes (user, 10/12: « le coach quand il reçoit et regarde la review doit pouvoir y ajouter ses
--    propres notes. la review se mettra à jour toute seule sur l'app de celui qui a envoyé la review »): the staff who
--    may read a shared review add their own timed notes (video second, text, kind), edit and delete their own. Read: who
--    reads the review (the policy reads shared_reviews under its own RLS). Writes go through add / update /
--    delete_shared_review_note only. Anti-abuse: 300 notes per review, 60 writes an hour and 300 a day per author
--    (private.shared_review_note_writes, kept 1 day). Each note tells the sender (type 'review_coach_note'): their unread
--    notification of that review is replaced, so they keep one line per review and each note still reaches their app
--    at once (the notifications table is on the user's Realtime channel: the review's screens reload on it).

-- ── 1. The table ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.shared_reviews (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  sender_id        uuid not null references auth.users (id) on delete cascade,
  source           text not null check (source in ('external', 'game')),
  local_ref        text not null check (local_ref ~ '^[A-Za-z0-9_-]{1,64}$'),
  title            text not null check (length(btrim(title)) between 1 and 200),
  youtube_video_id text not null check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_start      integer check (video_start between 0 and 86400),
  notes            jsonb not null default '[]'::jsonb
                   check (jsonb_typeof(notes) = 'array' and jsonb_array_length(notes) <= 300 and octet_length(notes::text) <= 65536),
  analysis         text not null default '' check (length(analysis) <= 8000),
  match_id         text check (match_id is null or match_id ~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$'),
  meta             jsonb check (meta is null or (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 2048)),
  task_id          uuid references public.tasks (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists shared_reviews_local_uq on public.shared_reviews (group_id, sender_id, source, local_ref);
create unique index if not exists shared_reviews_task_uq on public.shared_reviews (task_id) where task_id is not null;
create index if not exists shared_reviews_group_idx on public.shared_reviews (group_id, created_at desc);
create index if not exists shared_reviews_sender_idx on public.shared_reviews (sender_id);

alter table public.shared_reviews enable row level security;
revoke all on table public.shared_reviews from public, anon, authenticated;
grant select on table public.shared_reviews to authenticated;

drop policy if exists shared_reviews_read on public.shared_reviews;
create policy shared_reviews_read on public.shared_reviews for select to authenticated
  using (
    sender_id = (select auth.uid())
    or (
      private.is_group_staff(group_id)
      and exists (select 1 from public.group_members m where m.group_id = shared_reviews.group_id and m.user_id = shared_reviews.sender_id)
    )
  );

drop trigger if exists shared_reviews_touch on public.shared_reviews;
create trigger shared_reviews_touch before update on public.shared_reviews
  for each row execute function public.touch_updated_at();

-- The sends of the last 2 days (no client access: the functions' bookkeeping for the rate limit).
create table if not exists private.shared_review_sends (
  sender_id uuid not null references auth.users (id) on delete cascade,
  sent_at   timestamptz not null default now()
);
create index if not exists shared_review_sends_idx on private.shared_review_sends (sender_id, sent_at);
revoke all on table private.shared_review_sends from public, anon, authenticated;

-- ── Notification type ────────────────────────────────────────────────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined',
  'tournament_week_reminder', 'tournament_result_question',
  'wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check', 'wellbeing_scrim_cancel_planned',
  'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled',
  'review_shared', 'review_coach_note'
]));

-- ── 2. Sending ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.share_review(
  p_group uuid, p_task uuid, p_source text, p_local_ref text, p_title text, p_video text, p_start integer,
  p_notes jsonb, p_analysis text, p_match_id text, p_meta jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_notes jsonb;
  v_bad integer;
  v_id uuid;
  v_inserted boolean;
  v_old_task uuid;
  v_task public.tasks;
  v_recipients uuid[];
  v_r uuid;
  v_title text := btrim(coalesce(p_title, ''));
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group and m.user_id = v_uid
      and (m.role = 'player' or (m.role = 'owner' and coalesce(m.also_plays, false)) or private.roster_roles_plays(m.roles))
  ) then
    raise exception 'not a player of this group' using errcode = '42501';
  end if;

  -- Inputs.
  if p_source is null or p_source not in ('external', 'game')
     or p_local_ref is null or p_local_ref !~ '^[A-Za-z0-9_-]{1,64}$'
     or length(v_title) not between 1 and 200
     or p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$'
     or (p_start is not null and p_start not between 0 and 86400)
     or length(coalesce(p_analysis, '')) > 8000
     or (p_match_id is not null and p_match_id !~ '^[A-Z0-9]{2,6}_[0-9]{4,20}$')
     or (p_meta is not null and (jsonb_typeof(p_meta) <> 'object' or octet_length(p_meta::text) > 2048))
     or p_notes is null or jsonb_typeof(p_notes) <> 'array' or jsonb_array_length(p_notes) > 300
     or octet_length(p_notes::text) > 65536 then
    raise exception 'bad review' using errcode = '22023';
  end if;
  -- Each note: an object, a text of 1 to 2,000 characters, a time label of 12 at most, a second between 0 and 24 h or
  -- none, a kind among moment / mistake or none.
  select count(*) into v_bad from jsonb_array_elements(p_notes) n
  where jsonb_typeof(n) <> 'object'
     or jsonb_typeof(n -> 'note') is distinct from 'string'
     or length(btrim(n ->> 'note')) not between 1 and 2000
     or (n ? 'time' and (jsonb_typeof(n -> 'time') <> 'string' or length(n ->> 'time') > 12))
     or (n ? 'sec' and jsonb_typeof(n -> 'sec') <> 'null'
         and (jsonb_typeof(n -> 'sec') <> 'number' or (n ->> 'sec')::numeric not between 0 and 86400))
     or (n ? 'kind' and jsonb_typeof(n -> 'kind') <> 'null' and (n ->> 'kind') not in ('moment', 'mistake'));
  if v_bad > 0 then raise exception 'bad review' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'time', left(coalesce(n ->> 'time', ''), 12),
           'note', btrim(n ->> 'note'),
           'sec', case when jsonb_typeof(n -> 'sec') = 'number' then floor((n ->> 'sec')::numeric)::integer end,
           'kind', case when (n ->> 'kind') in ('moment', 'mistake') then n ->> 'kind' end)) order by o), '[]'::jsonb)
    into v_notes
  from jsonb_array_elements(p_notes) with ordinality as e(n, o);

  -- Anti-abuse: the sends of this sender, whatever the group (a takeback does not give a send back).
  delete from private.shared_review_sends where sender_id = v_uid and sent_at < now() - interval '2 days';
  if (select count(*) from private.shared_review_sends where sender_id = v_uid and sent_at > now() - interval '1 hour') >= 10
     or (select count(*) from private.shared_review_sends where sender_id = v_uid and sent_at > now() - interval '1 day') >= 40 then
    raise exception 'too many sends' using errcode = '54000';
  end if;
  -- The stock only stops a new review (sending one again updates its row).
  if not exists (select 1 from public.shared_reviews s
                 where s.group_id = p_group and s.sender_id = v_uid and s.source = p_source and s.local_ref = p_local_ref)
     and (select count(*) from public.shared_reviews s where s.group_id = p_group and s.sender_id = v_uid) >= 100 then
    raise exception 'too many shared reviews' using errcode = '54000';
  end if;

  -- The task it completes: one of mine, open, in this group (a review request is the coach's, not mine).
  if p_task is not null then
    select * into v_task from public.tasks t
    where t.id = p_task and t.group_id = p_group and t.assignee_id = v_uid and t.status = 'open'
      and coalesce(t.kind, '') <> 'review_request'
    for update;
    if v_task.id is null then raise exception 'task not open' using errcode = 'P0002'; end if;
    -- A task another of my reviews completed before (then reopened by hand): that review lets it go.
    update public.shared_reviews set task_id = null
    where task_id = p_task and not (group_id = p_group and sender_id = v_uid and source = p_source and local_ref = p_local_ref);
  end if;

  select s.task_id into v_old_task from public.shared_reviews s
  where s.group_id = p_group and s.sender_id = v_uid and s.source = p_source and s.local_ref = p_local_ref;

  insert into public.shared_reviews as s (group_id, sender_id, source, local_ref, title, youtube_video_id, video_start,
                                          notes, analysis, match_id, meta, task_id)
  values (p_group, v_uid, p_source, p_local_ref, left(v_title, 200), p_video, p_start, v_notes,
          coalesce(p_analysis, ''), p_match_id, p_meta, p_task)
  on conflict (group_id, sender_id, source, local_ref) do update set
    title = excluded.title, youtube_video_id = excluded.youtube_video_id, video_start = excluded.video_start,
    notes = excluded.notes, analysis = excluded.analysis, match_id = excluded.match_id, meta = excluded.meta,
    task_id = coalesce(excluded.task_id, s.task_id)
  returning s.id, (xmax = 0) into v_id, v_inserted;

  if p_task is not null then
    update public.tasks set status = 'done' where id = p_task;
  end if;
  insert into private.shared_review_sends (sender_id) values (v_uid);

  -- Who is told: on the first send, or when a task is newly attached.
  if v_inserted or (p_task is not null and p_task is distinct from v_old_task) then
    select display_name into v_name from public.group_members where group_id = p_group and user_id = v_uid;
    select coalesce(array_agg(m.user_id), '{}') into v_recipients from public.group_members m
      where m.group_id = p_group and m.user_id <> v_uid and private.has_group_role(p_group, array['coach'], m.user_id);
    if cardinality(v_recipients) = 0 then
      select coalesce(array_agg(m.user_id), '{}') into v_recipients from public.group_members m
        where m.group_id = p_group and m.role = 'owner' and m.user_id <> v_uid;
    end if;
    if v_task.id is not null and v_task.created_by is not null and v_task.created_by <> v_uid
       and not (v_task.created_by = any(v_recipients)) and private.is_group_staff(p_group, v_task.created_by) then
      v_recipients := v_recipients || v_task.created_by;
    end if;
    foreach v_r in array v_recipients loop
      perform private.notify(v_r, 'review_shared',
        jsonb_build_object('groupId', p_group, 'sharedReviewId', v_id, 'title', left(v_title, 120),
                           'senderName', coalesce(v_name, '?'), 'taskTitle', case when v_task.id is not null then left(v_task.title, 120) end),
        '/coaching?tab=vod&vodView=shared&shared=' || v_id::text);
    end loop;
  else
    v_recipients := '{}';
  end if;

  return jsonb_build_object('id', v_id, 'created', v_inserted, 'taskDone', p_task is not null, 'notified', cardinality(v_recipients));
end;
$$;
revoke all on function public.share_review(uuid, uuid, text, text, text, text, integer, jsonb, text, text, jsonb) from public, anon;
grant execute on function public.share_review(uuid, uuid, text, text, text, text, integer, jsonb, text, text, jsonb) to authenticated;

-- ── 3. Taking it back ────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.unshare_review(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_task uuid;
  v_found boolean;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.shared_reviews where id = p_id and sender_id = v_uid returning task_id, true into v_task, v_found;
  if not coalesce(v_found, false) then raise exception 'not found' using errcode = 'P0002'; end if;
  if v_task is not null then
    update public.tasks set status = 'open' where id = v_task and status = 'done';
  end if;
  delete from public.notifications where type in ('review_shared', 'review_coach_note') and data ->> 'sharedReviewId' = p_id::text;
end;
$$;
revoke all on function public.unshare_review(uuid) from public, anon;
grant execute on function public.unshare_review(uuid) to authenticated;

-- ── 4. The coach's notes ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.shared_review_notes (
  id         uuid primary key default gen_random_uuid(),
  review_id  uuid not null references public.shared_reviews (id) on delete cascade,
  author_id  uuid not null references auth.users (id) on delete cascade,
  sec        integer not null check (sec between 0 and 86400),
  kind       text check (kind in ('moment', 'mistake')),
  note       text not null check (length(btrim(note)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_review_notes_review_idx on public.shared_review_notes (review_id, sec);
create index if not exists shared_review_notes_author_idx on public.shared_review_notes (author_id);
alter table public.shared_review_notes enable row level security;
revoke all on table public.shared_review_notes from public, anon, authenticated;
grant select on table public.shared_review_notes to authenticated;
drop policy if exists shared_review_notes_read on public.shared_review_notes;
create policy shared_review_notes_read on public.shared_review_notes for select to authenticated
  using (exists (select 1 from public.shared_reviews r where r.id = shared_review_notes.review_id));
drop trigger if exists shared_review_notes_touch on public.shared_review_notes;
create trigger shared_review_notes_touch before update on public.shared_review_notes
  for each row execute function public.touch_updated_at();

create table if not exists private.shared_review_note_writes (
  author_id  uuid not null references auth.users (id) on delete cascade,
  written_at timestamptz not null default now()
);
create index if not exists shared_review_note_writes_idx on private.shared_review_note_writes (author_id, written_at);
revoke all on table private.shared_review_note_writes from public, anon, authenticated;

-- The review a staff member may annotate (the read rule of shared_reviews), locked; raises otherwise.
create or replace function private.shared_review_for_staff(p_review uuid, p_uid uuid)
returns public.shared_reviews
language plpgsql
security definer
set search_path = ''
as $$
declare v public.shared_reviews;
begin
  select * into v from public.shared_reviews r where r.id = p_review for update;
  if v.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if not private.is_group_staff(v.group_id, p_uid)
     or not exists (select 1 from public.group_members m where m.group_id = v.group_id and m.user_id = v.sender_id) then
    raise exception 'not staff of this review' using errcode = '42501';
  end if;
  return v;
end;
$$;
revoke all on function private.shared_review_for_staff(uuid, uuid) from public, anon, authenticated;

-- Inputs and the write budget, shared by add and update.
create or replace function private.shared_review_note_check(p_uid uuid, p_sec integer, p_kind text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_sec is null or p_sec not between 0 and 86400 or (p_kind is not null and p_kind not in ('moment', 'mistake'))
     or length(btrim(coalesce(p_note, ''))) not between 1 and 2000 then
    raise exception 'bad note' using errcode = '22023';
  end if;
  delete from private.shared_review_note_writes where author_id = p_uid and written_at < now() - interval '1 day';
  if (select count(*) from private.shared_review_note_writes where author_id = p_uid and written_at > now() - interval '1 hour') >= 60
     or (select count(*) from private.shared_review_note_writes where author_id = p_uid) >= 300 then
    raise exception 'too many notes' using errcode = '54000';
  end if;
  insert into private.shared_review_note_writes (author_id) values (p_uid);
end;
$$;
revoke all on function private.shared_review_note_check(uuid, integer, text, text) from public, anon, authenticated;

-- The sender's one unread line about this review, replaced (never to the author themself).
create or replace function private.shared_review_note_notify(p_review public.shared_reviews, p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text;
begin
  if p_review.sender_id = p_uid then return; end if;
  select display_name into v_name from public.group_members where group_id = p_review.group_id and user_id = p_uid;
  delete from public.notifications
  where user_id = p_review.sender_id and type = 'review_coach_note' and not read and data ->> 'sharedReviewId' = p_review.id::text;
  perform private.notify(p_review.sender_id, 'review_coach_note',
    jsonb_build_object('groupId', p_review.group_id, 'sharedReviewId', p_review.id, 'title', left(p_review.title, 120),
                       'coachName', coalesce(v_name, '?'),
                       'count', (select count(*) from public.shared_review_notes n where n.review_id = p_review.id)),
    '/coaching?tab=vod&vodView=shared&shared=' || p_review.id::text);
end;
$$;
revoke all on function private.shared_review_note_notify(public.shared_reviews, uuid) from public, anon, authenticated;

create or replace function public.add_shared_review_note(p_review uuid, p_sec integer, p_kind text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v public.shared_reviews;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  v := private.shared_review_for_staff(p_review, v_uid);
  if (select count(*) from public.shared_review_notes n where n.review_id = p_review) >= 300 then
    raise exception 'too many notes' using errcode = '54000';
  end if;
  perform private.shared_review_note_check(v_uid, p_sec, p_kind, p_note);
  insert into public.shared_review_notes (review_id, author_id, sec, kind, note)
  values (p_review, v_uid, p_sec, p_kind, btrim(p_note)) returning id into v_id;
  perform private.shared_review_note_notify(v, v_uid);
  return v_id;
end;
$$;
revoke all on function public.add_shared_review_note(uuid, integer, text, text) from public, anon;
grant execute on function public.add_shared_review_note(uuid, integer, text, text) to authenticated;

create or replace function public.update_shared_review_note(p_id uuid, p_sec integer, p_kind text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_review uuid;
  v public.shared_reviews;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select review_id into v_review from public.shared_review_notes where id = p_id and author_id = v_uid;
  if v_review is null then raise exception 'not found' using errcode = 'P0002'; end if;
  v := private.shared_review_for_staff(v_review, v_uid);
  perform private.shared_review_note_check(v_uid, p_sec, p_kind, p_note);
  update public.shared_review_notes set sec = p_sec, kind = p_kind, note = btrim(p_note) where id = p_id;
  perform private.shared_review_note_notify(v, v_uid);
end;
$$;
revoke all on function public.update_shared_review_note(uuid, integer, text, text) from public, anon;
grant execute on function public.update_shared_review_note(uuid, integer, text, text) to authenticated;

create or replace function public.delete_shared_review_note(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_found boolean;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.shared_review_notes where id = p_id and author_id = v_uid returning true into v_found;
  if not coalesce(v_found, false) then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.delete_shared_review_note(uuid) from public, anon;
grant execute on function public.delete_shared_review_note(uuid) to authenticated;
