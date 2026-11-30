-- Rollback of 20261129230000_backups_bucket_pro_limit.sql: back to the 50 MB per file cap and the upload policy of
-- 20261112181548_w1_cloud_backups.sql (own folder only, no server quota).
-- Set MAX_BACKUP_BYTES back to 50 MB in electron/main/cloud/cloudBackup.ts in the same release.
-- Files already stored above 50 MB stay readable, new ones above 50 MB are refused.
-- Re-runnable.

update storage.buckets
set file_size_limit = 52428800
where id = 'backups';

drop policy if exists "backups_upload_own_folder" on storage.objects;
create policy "backups_upload_own_folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'backups' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop function if exists private.backup_quota_ok();
