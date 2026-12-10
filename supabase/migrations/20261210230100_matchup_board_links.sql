-- « Fiches matchup » shared with any Ascend player by code (10/12/2026, user: « permettre le partage de fiches matchup
-- avec d'autres utilisateurs »).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261210230100_rollback.sql.
--
-- The group copy (matchup_boards_shared) reaches the player's group only. A share code reaches anyone the player gives
-- it to: « Partager par code » makes a copy of ONE board (champion + lane, cards and the rune pages they use) and
-- answers a 16-character code; the other player types it in « Importer » and gets a preview, then the cards in their own
-- boards (their copy, no link back). Nothing else of the sharer travels: no name, no id, no Riot account.
--
-- public.matchup_board_links: no client reads or writes the table itself (RLS on, no policy for others): the owner
--   lists and revokes their own codes through the functions below.
-- public.create_matchup_board_link(champion, lane, board) → code. Signed-in users only. The code comes from
--   gen_random_bytes (16 characters of 56, ~92 bits), expires after 30 days. At most 20 live codes per owner, 10 created per hour.
-- public.read_matchup_board_link(code) → { champion, lane, board, created_at, expires_at } or null. Signed-in users only.
--   Anti-guessing: 30 lookups per hour per reader (private.matchup_link_reads, kept 1 day); a wrong code costs a lookup.
-- public.list_my_matchup_board_links() / public.revoke_matchup_board_link(code): the owner's codes.

create table if not exists public.matchup_board_links (
  code       text primary key check (code ~ '^[A-Za-z0-9]{16}$'),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  champion   text not null check (champion ~ '^[A-Za-z][A-Za-z0-9]{1,39}$'),
  lane       text not null check (lane in ('top', 'jgl', 'mid', 'adc', 'supp')),
  board      jsonb not null check (jsonb_typeof(board) = 'object' and octet_length(board::text) <= 262144),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists matchup_board_links_owner_idx on public.matchup_board_links (owner_id, created_at desc);
alter table public.matchup_board_links enable row level security;
revoke all on table public.matchup_board_links from public, anon, authenticated;

create table if not exists private.matchup_link_reads (
  reader_id uuid not null references auth.users (id) on delete cascade,
  at        timestamptz not null default now()
);
create index if not exists matchup_link_reads_idx on private.matchup_link_reads (reader_id, at);
revoke all on table private.matchup_link_reads from public, anon, authenticated;

create or replace function public.create_matchup_board_link(p_champion text, p_lane text, p_board jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  v_bytes bytea;
  i integer;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from public.matchup_board_links where owner_id = v_uid and expires_at < now();
  if (select count(*) from public.matchup_board_links where owner_id = v_uid) >= 20 then
    raise exception 'matchup link cap reached' using errcode = 'P0001';
  end if;
  if (select count(*) from public.matchup_board_links where owner_id = v_uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'matchup link rate limit' using errcode = 'P0001';
  end if;
  v_bytes := extensions.gen_random_bytes(16);
  v_code := '';
  for i in 0..15 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  end loop;
  insert into public.matchup_board_links (code, owner_id, champion, lane, board) values (v_code, v_uid, p_champion, p_lane, p_board);
  return v_code;
end
$$;

create or replace function public.read_matchup_board_link(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.matchup_board_links;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if (select count(*) from private.matchup_link_reads where reader_id = v_uid and at > now() - interval '1 hour') >= 30 then
    raise exception 'matchup link lookup limit' using errcode = 'P0001';
  end if;
  delete from private.matchup_link_reads where reader_id = v_uid and at < now() - interval '1 day';
  insert into private.matchup_link_reads (reader_id) values (v_uid);
  if p_code is null or p_code !~ '^[A-Za-z0-9]{16}$' then return null; end if;
  select * into v_row from public.matchup_board_links where code = p_code and expires_at > now();
  if not found then return null; end if;
  return jsonb_build_object('champion', v_row.champion, 'lane', v_row.lane, 'board', v_row.board, 'created_at', v_row.created_at, 'expires_at', v_row.expires_at);
end
$$;

create or replace function public.list_my_matchup_board_links()
returns table (code text, champion text, lane text, created_at timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.code, l.champion, l.lane, l.created_at, l.expires_at
  from public.matchup_board_links l
  where l.owner_id = (select auth.uid()) and l.expires_at > now()
  order by l.created_at desc
$$;

create or replace function public.revoke_matchup_board_link(p_code text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with d as (delete from public.matchup_board_links where code = p_code and owner_id = (select auth.uid()) returning 1)
  select exists (select 1 from d)
$$;

revoke all on function public.create_matchup_board_link(text, text, jsonb) from public, anon;
revoke all on function public.read_matchup_board_link(text) from public, anon;
revoke all on function public.list_my_matchup_board_links() from public, anon;
revoke all on function public.revoke_matchup_board_link(text) from public, anon;
grant execute on function public.create_matchup_board_link(text, text, jsonb) to authenticated;
grant execute on function public.read_matchup_board_link(text) to authenticated;
grant execute on function public.list_my_matchup_board_links() to authenticated;
grant execute on function public.revoke_matchup_board_link(text) to authenticated;
