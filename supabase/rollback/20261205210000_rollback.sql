-- Rollback of 20261205210000_award_cards_any_member.sql: back to the winner-only cards of 20261205150000 (with Cyber AC1)
-- and no shared card look. Re-runnable, one transaction.
-- Cyber AM1 (05/12): the two-argument function is dropped BEFORE the one-argument one is created. While both exist, a
-- call with one argument (the policies below) is ambiguous (« function is not unique ») because of p_own's default,
-- so the one-argument version carries the whole body of 20261205150000 again instead of calling the other.
-- Cards already drawn by teammates stay in the bucket: the bot posts or purges them as usual.
begin;

drop policy if exists "award cards: member writes a winner's card" on storage.objects;
drop policy if exists "award cards: winner replaces own card" on storage.objects;
drop policy if exists "award cards: member reads a winner's card" on storage.objects;
drop policy if exists "award cards: winner writes own card" on storage.objects;
drop policy if exists "award cards: winner reads own card" on storage.objects;

drop function if exists private.can_write_award_card(text, boolean);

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

create policy "award cards: winner writes own card" on storage.objects
  for insert to authenticated with check (bucket_id = 'award-cards' and private.can_write_award_card(name));
create policy "award cards: winner replaces own card" on storage.objects
  for update to authenticated
  using (bucket_id = 'award-cards' and private.can_write_award_card(name))
  with check (bucket_id = 'award-cards' and private.can_write_award_card(name));
create policy "award cards: winner reads own card" on storage.objects
  for select to authenticated using (bucket_id = 'award-cards' and private.can_write_award_card(name));

-- Guarded so the rollback re-runs (Back, PGlite 05/12): a second run found no column to revoke and failed.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'group_members' and column_name = 'card_look') then
    revoke update (card_look) on public.group_members from authenticated;
  end if;
end;
$$;
alter table public.group_members drop constraint if exists group_members_card_look_check;
alter table public.group_members drop column if exists card_look;

commit;
