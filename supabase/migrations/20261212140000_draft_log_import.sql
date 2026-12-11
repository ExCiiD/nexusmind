-- 12/12/2026 (Drafter Ascend, lots 9 and 10: SPEC_DRAFTER_11-12.md, 6.6 and 6.7). WRITTEN, NOT APPLIED: Cyber review of the
-- import path, then the user's go. Rollback: supabase/rollback/20261212140000_rollback.sql.
-- Additive only: two nullable columns on draft_log, one unique index, one trigger. Re-runnable.
--
-- What it adds
--   1. draft_log.roster_count (smallint, nullable): how many of the roster played the game (lot 9 filter « min du roster »).
--      Filled by syncDraftsFromGames (the app), by record_draft_series when the match id is known; a null row is kept and
--      shown as « roster inconnu ».
--   2. draft_log.import_ref (text, nullable): the sha256 of the data of an imported .ascdraft file, recomputed by the app.
--      Not null = the row comes from a file: badge « Importé » in the Journal, games of one file grouped together.
--   3. A unique index (group_id, import_ref, game_number) where import_ref is not null: importing the same file twice
--      creates nothing, whatever the race (the first insert wins). The existing index (group_id, match_id) already stops a
--      game with a Riot match id.
--   4. A trigger on insert of a row with an import_ref (spec 6.7, Cyber 11 and 12):
--        - played_at between 2009-01-01 and tomorrow, else IMPORT_BAD_DATE (errcode 22007),
--        - 50 imported rows a day (UTC) per group at most, counted under a lock on the group, else IMPORT_LIMIT (54000).
--      The write itself stays under the staff's own RLS (draft_log_insert_staff): no service key, no SECURITY DEFINER
--      function. The trigger also fixes created_at to now() (L10-2). draft_log.actions comes from 20261212130200_draft_record.sql (this file does not touch it).
-- No semicolon inside a comment.

begin;

alter table public.draft_log add column if not exists roster_count smallint;
alter table public.draft_log drop constraint if exists draft_log_roster_count_check;
alter table public.draft_log add constraint draft_log_roster_count_check check (roster_count is null or roster_count between 0 and 10);

alter table public.draft_log add column if not exists import_ref text;
alter table public.draft_log drop constraint if exists draft_log_import_ref_check;
alter table public.draft_log add constraint draft_log_import_ref_check check (import_ref is null or import_ref ~ '^[0-9a-f]{64}$');

create unique index if not exists draft_log_import_uniq
  on public.draft_log (group_id, import_ref, game_number) where import_ref is not null;

create or replace function private.draft_log_import_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  if new.import_ref is null then return new; end if;
  if new.played_at < timestamptz '2009-01-01 00:00:00+00' or new.played_at > now() + interval '1 day' then
    raise exception 'IMPORT_BAD_DATE' using errcode = '22007';
  end if;
  -- Cyber L10-2: the creation date is the server's, never the client's, so the daily cap below cannot be dodged by back-dating.
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended('draft_log_import:' || new.group_id::text, 0));
  if (select count(*) from public.draft_log
       where group_id = new.group_id and import_ref is not null and created_at >= v_today) >= 50 then
    raise exception 'IMPORT_LIMIT' using errcode = '54000';
  end if;
  return new;
end
$$;
revoke all on function private.draft_log_import_guard() from public, anon, authenticated;

drop trigger if exists draft_log_import_guard on public.draft_log;
create trigger draft_log_import_guard before insert on public.draft_log
  for each row execute function private.draft_log_import_guard();

-- Cyber L10-1 is handled in record_draft_series (20261212150000) and in syncDraftsFromGames: a trigger cannot do it, because a
-- BEFORE INSERT trigger that updates the row ON CONFLICT is about to update fails with « cannot affect row a second time ».

commit;
