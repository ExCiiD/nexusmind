-- The weekly award cards announced by the Discord bot (05/12/2026, DECISIONS 05/12 « Annonce hebdo des cadres par le
-- bot Discord »). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback:
-- supabase/rollback/20261205150000_rollback.sql. No Realtime publication.
--
-- Each week, the bot posts one message per winner of the group's shared results (group_weekly_awards, the last
-- completed week) with a picture of the winner's Lobby card: the award frame, the background and the liseré they
-- chose, which live on their own PC only. So the WINNER's app draws its own card and stores it here; the bot reads it
-- with the service role and posts it (or posts the text alone 48 h after the week ended: src/lib/awardAnnouncementCore.ts).
--
-- Bucket award-cards, PRIVATE (no public URL; the members never read it, only the bot): PNG only, 2 MB at most.
-- Path: <group_id>/<week_key>/<puuid>.png. A signed-in user may create or replace an object there only when
-- (private.can_write_award_card):
--   - they are a member of that group;
--   - <puuid> is THEIR verified puuid (group_members.puuid, or a linked account in member_riot_accounts when that
--     table exists), both written by verify-member-puuid only;
--   - that puuid won at least one award of that group for that week (group_weekly_awards.winner_puuid);
--   - the week is at most 6 weeks old (the same bound as submit_weekly_awards).
-- Select is the same rule (Storage's upsert reads the object first); no delete for clients (a card is overwritten by
-- an upsert). The bot deletes a card once it is posted (service role): nothing piles up.
-- Cost: one ~300 KB picture per winner and week, at most 3 per group and week: far under the free tier.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('award-cards', 'award-cards', false, 2097152, array['image/png'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/png'];

create or replace function private.can_write_award_card(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_parts text[] := string_to_array(p_name, '/');
  v_group uuid;
  v_week date;
  v_puuid text;
  v_mine boolean;
begin
  if v_uid is null or array_length(v_parts, 1) <> 3 or v_parts[3] !~ '^[A-Za-z0-9_-]{20,100}\.png$' then
    return false;
  end if;
  begin
    v_group := v_parts[1]::uuid;
    v_week := v_parts[2]::date;
  exception when others then
    return false;
  end;
  -- Cyber AC1 (05/12): the canonical spelling only (lowercase uuid, YYYY-MM-DD). The casts also accept « {UUID} »,
  -- uppercase hex, « 20261130 »…: without this a winner could store any number of 2 MB copies under other spellings,
  -- which the bot never reads nor deletes.
  if v_group::text <> v_parts[1] or to_char(v_week, 'YYYY-MM-DD') <> v_parts[2] then
    return false;
  end if;
  v_puuid := left(v_parts[3], length(v_parts[3]) - 4);
  if v_week < (now() at time zone 'Europe/Paris')::date - 42 then
    return false;
  end if;
  if not exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = v_uid) then
    return false;
  end if;
  v_mine := exists (
    select 1 from public.group_members m
    where m.group_id = v_group and m.user_id = v_uid and m.puuid_status = 'verified' and m.puuid = v_puuid
  );
  if not v_mine and to_regclass('public.member_riot_accounts') is not null then
    execute 'select exists (select 1 from public.member_riot_accounts a where a.user_id = $1 and a.puuid_status = ''verified'' and a.puuid = $2)'
      into v_mine using v_uid, v_puuid;
  end if;
  if not coalesce(v_mine, false) then
    return false;
  end if;
  return exists (
    select 1 from public.group_weekly_awards w
    where w.group_id = v_group and w.week_key = v_week and w.winner_puuid = v_puuid
  );
end;
$$;
revoke all on function private.can_write_award_card(text) from public, anon;
grant execute on function private.can_write_award_card(text) to authenticated;

drop policy if exists "award cards: winner writes own card" on storage.objects;
create policy "award cards: winner writes own card" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'award-cards' and private.can_write_award_card(name));

drop policy if exists "award cards: winner replaces own card" on storage.objects;
create policy "award cards: winner replaces own card" on storage.objects
  for update to authenticated
  using (bucket_id = 'award-cards' and private.can_write_award_card(name))
  with check (bucket_id = 'award-cards' and private.can_write_award_card(name));

drop policy if exists "award cards: winner reads own card" on storage.objects;
create policy "award cards: winner reads own card" on storage.objects
  for select to authenticated
  using (bucket_id = 'award-cards' and private.can_write_award_card(name));
