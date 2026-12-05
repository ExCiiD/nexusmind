-- Weekly award cards drawn by any member (05/12/2026, user: « il faut que le bot affiche les cartes des joueurs cités
-- avec les bons cadres », after the first announcement went out as text alone). WRITTEN, NOT APPLIED: Cyber review,
-- then the user's go. Re-runnable. Rollback: supabase/rollback/20261205210000_rollback.sql. No Realtime change.
--
-- Before: only the winner's own app drew their card (their background and liseré lived on their PC alone), so a
-- winner who did not open the app got a text-only post. Now:
-- 1. group_members.card_look: the Lobby card's look a member picked (background, liseré, tint, blur, light, default
--    frame), a small JSON object written by the member on each of their memberships, like profile_icon and
--    card_champion (members_update_self_profile + a column grant). Read by the members of the same group. The app
--    sanitizes it on read (src/lib/cardLookCore.ts sanitizeCardLook): ids of the app's own art only, never a URL.
-- 2. award-cards: any member of the group may now CREATE the card of a winner of that week (the path's puuid must be
--    a winner_puuid of group_weekly_awards for that group and week), and read it (the app checks a card is there
--    before drawing it again). REPLACING a card stays the winner's alone (their own verified puuid), so a card drawn
--    by a teammate is never overwritten by another teammate. The canonical path rule (Cyber AC1) is unchanged.
--    The bot posts a file only when it is a PNG (Cyber AC3).

alter table public.group_members add column if not exists card_look jsonb;
alter table public.group_members drop constraint if exists group_members_card_look_check;
alter table public.group_members add constraint group_members_card_look_check check (
  card_look is null or (jsonb_typeof(card_look) = 'object' and octet_length(card_look::text) <= 1024)
);
grant update (card_look) on public.group_members to authenticated;

-- p_own: true for a replacement (the caller's own verified puuid only), false for a creation or a read (any member of
-- the group, for a winner of that week).
create or replace function private.can_write_award_card(p_name text, p_own boolean default true)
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
  if p_own then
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
  end if;
  return exists (
    select 1 from public.group_weekly_awards w
    where w.group_id = v_group and w.week_key = v_week and w.winner_puuid = v_puuid
  );
end;
$$;
revoke all on function private.can_write_award_card(text, boolean) from public, anon;
grant execute on function private.can_write_award_card(text, boolean) to authenticated;
-- The one-argument version of 20261205150000 is replaced (its policies are recreated below on the new one).

drop policy if exists "award cards: winner writes own card" on storage.objects;
drop policy if exists "award cards: member writes a winner's card" on storage.objects;
create policy "award cards: member writes a winner's card" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'award-cards' and private.can_write_award_card(name, false));

drop policy if exists "award cards: winner replaces own card" on storage.objects;
create policy "award cards: winner replaces own card" on storage.objects
  for update to authenticated
  using (bucket_id = 'award-cards' and private.can_write_award_card(name, true))
  with check (bucket_id = 'award-cards' and private.can_write_award_card(name, true));

drop policy if exists "award cards: winner reads own card" on storage.objects;
drop policy if exists "award cards: member reads a winner's card" on storage.objects;
create policy "award cards: member reads a winner's card" on storage.objects
  for select to authenticated
  using (bucket_id = 'award-cards' and private.can_write_award_card(name, false));

drop function if exists private.can_write_award_card(text);
