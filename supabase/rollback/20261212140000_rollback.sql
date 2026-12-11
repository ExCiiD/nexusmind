-- Rollback of 20261212140000_draft_log_import.sql (Drafter lots 9 and 10). Imported rows keep their data, only the marks go.
begin;
drop trigger if exists draft_log_import_guard on public.draft_log;
drop function if exists private.draft_log_import_guard();
drop index if exists public.draft_log_import_uniq;
alter table public.draft_log drop constraint if exists draft_log_import_ref_check;
alter table public.draft_log drop column if exists import_ref;
alter table public.draft_log drop constraint if exists draft_log_roster_count_check;
alter table public.draft_log drop column if exists roster_count;
commit;
