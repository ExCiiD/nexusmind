-- AUDIT_SUPABASE_PRO (29/11/2026): the 'backups' bucket was capped at 50 MB per file, the free plan's maximum.
-- On Pro the global file size limit can go up to 500 GB. 200 MB matches MAX_BACKUP_BYTES in
-- electron/main/cloud/cloudBackup.ts. Still private, still gzip only.
-- Needs the project's global file size limit (Dashboard, Storage settings) at 200 MB or more, else uploads above
-- the global limit are still refused. No cost: Storage is billed by size stored, not by the per-file cap.
--
-- Cyber P1 (docs/AUDIT_SECURITE.md, 29/11): the 10 copies and the 250 MB per account were only enforced by the app.
-- The upload policy now also asks the server: fewer than 12 files in the caller's own folder (10 kept + 2 for the
-- upload that comes before the prune) and less than 250 MB already stored there. A caller who skips the app's prune
-- tops out at 250 MB + one 200 MB file = 450 MB, so the 100 GB included in Pro holds 222 accounts at the very worst.
-- private.backup_quota_ok() takes no argument: it only ever counts the caller's folder (auth.uid()), so it cannot
-- be used to read another account's usage.
-- Re-runnable. No semicolon inside a comment. Rollback: supabase/rollback/20261129230000_rollback.sql

update storage.buckets
set file_size_limit = 209715200
where id = 'backups';

create or replace function private.backup_quota_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 12
     and coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0) < 262144000
  from storage.objects o
  where o.bucket_id = 'backups'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
$$;
revoke all on function private.backup_quota_ok() from public, anon;
grant execute on function private.backup_quota_ok() to authenticated;

drop policy if exists "backups_upload_own_folder" on storage.objects;
create policy "backups_upload_own_folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'backups'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.backup_quota_ok())
  );
