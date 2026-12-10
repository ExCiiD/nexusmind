-- « Fiches matchup » shared with a group (10/12/2026, DECISIONS 10/12 « Fiches matchup »).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261210230000_rollback.sql.
-- No Realtime publication (the team tab reloads on open).
--
-- The player's own boards live on their PC (MatchupNote / RunePage) and follow them on their devices through
-- sync_records, like the rest of their data. Sharing is an explicit copy: « Partager avec l'équipe » sends ONE board
-- (one champion, one lane: its cards and the rune pages they use) to one group the player belongs to. Sharing again
-- replaces it; « Retirer » deletes it.
--
-- public.matchup_boards_shared
--   Read: the members of the group (any role), while the owner is still a member (a player who leaves takes their
--         boards out of sight; they are deleted with the membership's group, or by the owner).
--   Write: the owner only, in a group they belong to, never someone else's row (owner_id = auth.uid() on every
--          write; owner_id and group_id cannot change on update).
--   Bounds: champion a Data Dragon key, lane one of five, board a JSON object of 256 KB at most, 60 boards per owner
--          and group, 10 writes (insert or update) per owner and minute (Cyber MB1, 10/12), both checked by
--          private.matchup_boards_guard (BEFORE INSERT OR UPDATE). The writes of the last day are its own bookkeeping
--          (private.matchup_board_writes, no client access).

create table if not exists public.matchup_boards_shared (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  champion   text not null check (champion ~ '^[A-Za-z][A-Za-z0-9]{1,39}$'),
  lane       text not null check (lane in ('top', 'jgl', 'mid', 'adc', 'supp')),
  board      jsonb not null check (jsonb_typeof(board) = 'object' and octet_length(board::text) <= 262144),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists matchup_boards_shared_uq on public.matchup_boards_shared (group_id, owner_id, champion, lane);
create index if not exists matchup_boards_shared_owner_idx on public.matchup_boards_shared (owner_id);

alter table public.matchup_boards_shared enable row level security;
revoke all on table public.matchup_boards_shared from public, anon, authenticated;
grant select, insert, update, delete on table public.matchup_boards_shared to authenticated;

drop policy if exists matchup_boards_shared_read on public.matchup_boards_shared;
create policy matchup_boards_shared_read on public.matchup_boards_shared for select to authenticated
  using (
    private.group_role(group_id) is not null
    and private.group_role(group_id, owner_id) is not null
  );

drop policy if exists matchup_boards_shared_insert on public.matchup_boards_shared;
create policy matchup_boards_shared_insert on public.matchup_boards_shared for insert to authenticated
  with check (owner_id = (select auth.uid()) and private.group_role(group_id) is not null);

drop policy if exists matchup_boards_shared_update on public.matchup_boards_shared;
create policy matchup_boards_shared_update on public.matchup_boards_shared for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and private.group_role(group_id) is not null);

drop policy if exists matchup_boards_shared_delete on public.matchup_boards_shared;
create policy matchup_boards_shared_delete on public.matchup_boards_shared for delete to authenticated
  using (owner_id = (select auth.uid()));

-- The writes of the last day (no client access: the guard's bookkeeping for the per-minute limit).
create table if not exists private.matchup_board_writes (
  owner_id uuid not null references auth.users (id) on delete cascade,
  at       timestamptz not null default now(),
  -- One write per transaction: an upsert (insert … on conflict do update) fires the insert AND the update trigger.
  tx       bigint not null default txid_current()
);
create index if not exists matchup_board_writes_idx on private.matchup_board_writes (owner_id, at);
revoke all on table private.matchup_board_writes from public, anon, authenticated;

-- owner_id, group_id and created_at never change after the insert; updated_at follows each write; at most 10 writes a
-- minute per owner (MB1: a looping client cannot flood the group's readers).
create or replace function private.matchup_boards_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from private.matchup_board_writes w where w.owner_id = new.owner_id and w.tx = txid_current())
     and (select count(*) from private.matchup_board_writes where owner_id = new.owner_id and at > now() - interval '1 minute') >= 10 then
    raise exception 'matchup boards write limit reached' using errcode = 'P0001';
  end if;
  delete from private.matchup_board_writes where owner_id = new.owner_id and at < now() - interval '1 day';
  insert into private.matchup_board_writes (owner_id)
    select new.owner_id
    where not exists (select 1 from private.matchup_board_writes w where w.owner_id = new.owner_id and w.tx = txid_current());
  if tg_op = 'INSERT' then
    if (select count(*) from public.matchup_boards_shared where group_id = new.group_id and owner_id = new.owner_id) >= 60 then
      raise exception 'matchup boards cap reached' using errcode = 'P0001';
    end if;
    new.created_at := now();
  else
    if new.owner_id is distinct from old.owner_id or new.group_id is distinct from old.group_id then
      raise exception 'owner and group are fixed' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end
$$;
revoke all on function private.matchup_boards_guard() from public;

drop trigger if exists matchup_boards_guard on public.matchup_boards_shared;
create trigger matchup_boards_guard before insert or update on public.matchup_boards_shared
  for each row execute function private.matchup_boards_guard();
