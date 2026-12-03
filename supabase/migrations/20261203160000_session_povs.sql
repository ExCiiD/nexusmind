-- POV of each player for the games of a team session, published on YouTube (03/12/2026, DECISIONS 03/12 « Replays et
-- POV pour le coach » and « Coach absent pendant une session d'équipe », piste 1 of
-- docs/prod/RAPPORT_REPLAYS_COACH_03-12.md). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261203160000_rollback.sql. No Realtime publication.
-- ORDER (Cyber PV1): apply AFTER 20261203150000_team_summary_minimap_writer.sql, whose private.played_team_game the
-- write policies call (this file was numbered 20261203120000 before the review: renumbered so it sorts after it).
--
-- 1. Consent, per group (group_sharing, the per-group sharing row of each member):
--      share_session_povs   publish my POV of this group's team session games, OFF by default
--      session_pov_audio    with the sound, ON by default (user decision 03/12), the player can turn it off
--    Turning share_session_povs off forgets the links already published for that group (the videos stay on the
--    player's own channel: Ascend only keeps their address).
-- 2. team_session_game_povs: one row per player and per team session game.
--      youtube_video_id  the 11-character id only (the app builds the youtube-nocookie address, never a stored URL)
--      video_offset_sec  the recording's offset from the game clock (same convention as src/lib/eventSync.ts:
--                        video time = game time - offset), null when unknown
--      with_audio        the sound was kept
--    Read: the player, and the staff of the group (owner, coach, manager, analyst). Write: the player only, for their
--    own row, only while their consent for that group is on (checked here, not only in the app), and only for a game
--    they played (Cyber PV1: their verified puuid, or a verified linked account, is a participant of the game's match,
--    private.played_team_game of 20261203150000). Delete: the
--    player, or the owner / coach / manager. group_id is the session game's (trigger): a row can never point at
--    another group. Leaving the group forgets the player's rows of that group.
-- 3. The consent cannot be lost without the links (Cyber PV2): deleting one's group_sharing row forgets them like
--    turning the sharing off, and the row's keys (group_id, user_id) can no longer be changed. Their UPDATE grant is
--    kept: the apps write group_sharing by upsert on (group_id, user_id), which sets the key columns to the same values.

alter table public.group_sharing add column if not exists share_session_povs boolean not null default false;
alter table public.group_sharing add column if not exists session_pov_audio boolean not null default true;

create table if not exists public.team_session_game_povs (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  session_game_id  uuid not null references public.team_session_games (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  youtube_video_id text not null check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_offset_sec numeric(7, 2) check (video_offset_sec between -600 and 600),
  with_audio       boolean not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (session_game_id, user_id)
);
create index if not exists team_session_game_povs_group_idx on public.team_session_game_povs (group_id);
create index if not exists team_session_game_povs_user_idx on public.team_session_game_povs (user_id, group_id);

-- group_id is always the session game's.
create or replace function private.team_session_game_povs_group()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select private.team_session_group(g.session_id) into new.group_id
  from public.team_session_games g where g.id = new.session_game_id;
  if new.group_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.team_session_game_povs_group() from public, anon, authenticated;
drop trigger if exists team_session_game_povs_group on public.team_session_game_povs;
create trigger team_session_game_povs_group before insert or update on public.team_session_game_povs
  for each row execute function private.team_session_game_povs_group();

-- The player played this game (Cyber PV1). private.played_team_game is not executable by authenticated: this wrapper
-- takes auth.uid() itself, so a caller can only ask about their own games.
create or replace function private.played_my_team_game(p_game uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.played_team_game(p_game, (select auth.uid()))
$$;
revoke all on function private.played_my_team_game(uuid) from public, anon;
grant execute on function private.played_my_team_game(uuid) to authenticated;

-- Consent turned off, the sharing row deleted or moved (Cyber PV2), or the member left: the links of that group are
-- forgotten (those of the OLD row: group_id and user_id as they were).
create or replace function private.team_session_game_povs_forget()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'group_sharing' then
    if old.share_session_povs and (
      tg_op = 'DELETE'
      or not new.share_session_povs
      or new.group_id is distinct from old.group_id
      or new.user_id is distinct from old.user_id
    ) then
      delete from public.team_session_game_povs where group_id = old.group_id and user_id = old.user_id;
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  delete from public.team_session_game_povs where group_id = old.group_id and user_id = old.user_id;
  return old;
end;
$$;
revoke all on function private.team_session_game_povs_forget() from public, anon, authenticated;
drop trigger if exists group_sharing_forget_povs on public.group_sharing;
create trigger group_sharing_forget_povs after update or delete on public.group_sharing
  for each row execute function private.team_session_game_povs_forget();

-- A sharing row keeps its keys (Cyber PV2): an upsert rewrites them with the same values, a move is refused.
create or replace function private.group_sharing_keys_fixed()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.group_id is distinct from old.group_id or new.user_id is distinct from old.user_id then
    raise exception 'GROUP_SHARING_KEYS_FIXED' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.group_sharing_keys_fixed() from public, anon, authenticated;
drop trigger if exists group_sharing_keys_fixed on public.group_sharing;
create trigger group_sharing_keys_fixed before update of group_id, user_id on public.group_sharing
  for each row execute function private.group_sharing_keys_fixed();
drop trigger if exists group_members_forget_povs on public.group_members;
create trigger group_members_forget_povs after delete on public.group_members
  for each row execute function private.team_session_game_povs_forget();

alter table public.team_session_game_povs enable row level security;
revoke all on public.team_session_game_povs from anon, authenticated;
grant select, insert, delete on public.team_session_game_povs to authenticated;
-- Written by upsert (on session_game_id, user_id), which rewrites the key columns too: the policies bound the result.
grant update (session_game_id, user_id, youtube_video_id, video_offset_sec, with_audio) on public.team_session_game_povs to authenticated;

drop policy if exists team_session_game_povs_select on public.team_session_game_povs;
create policy team_session_game_povs_select on public.team_session_game_povs for select to authenticated
  using (user_id = (select auth.uid()) or private.has_group_role(group_id, array['owner', 'coach', 'manager', 'analyst']));
drop policy if exists team_session_game_povs_insert on public.team_session_game_povs;
create policy team_session_game_povs_insert on public.team_session_game_povs for insert to authenticated
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.group_sharing s
                where s.group_id = team_session_game_povs.group_id and s.user_id = (select auth.uid()) and s.share_session_povs)
    and private.played_my_team_game(session_game_id)
  );
drop policy if exists team_session_game_povs_update on public.team_session_game_povs;
create policy team_session_game_povs_update on public.team_session_game_povs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid()) and private.group_role(group_id) is not null
    and exists (select 1 from public.group_sharing s
                where s.group_id = team_session_game_povs.group_id and s.user_id = (select auth.uid()) and s.share_session_povs)
    and private.played_my_team_game(session_game_id)
  );
drop policy if exists team_session_game_povs_delete on public.team_session_game_povs;
create policy team_session_game_povs_delete on public.team_session_game_povs for delete to authenticated
  using (user_id = (select auth.uid()) or private.has_group_role(group_id, array['owner', 'coach', 'manager']));
