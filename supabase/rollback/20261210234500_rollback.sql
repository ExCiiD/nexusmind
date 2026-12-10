-- Rollback of 20261210234500_team_session_rofls.sql. The replays stored in the bucket are deleted with it.
-- Empty the bucket first with the Storage API (dashboard « Empty bucket »): a SQL delete on storage.objects leaves the
-- files behind, and recent Supabase versions refuse it. The deletes below only remove what is left, or fail harmlessly.
drop policy if exists "team rofls: uploader stores" on storage.objects;
drop policy if exists "team rofls: staff reads" on storage.objects;
drop policy if exists "team rofls: staff deletes" on storage.objects;
drop function if exists private.can_write_team_rofl_object(text);
drop function if exists private.can_read_team_rofl_object(text);
drop function if exists private.can_delete_team_rofl_object(text);
drop function if exists private.team_rofl_of_path(text);
delete from storage.objects where bucket_id = 'team-rofls';
delete from storage.buckets where id = 'team-rofls';
drop table if exists public.team_session_rofls;
drop function if exists private.team_rofl_quota();
drop function if exists private.can_store_team_rofl(uuid, uuid, uuid, text);
