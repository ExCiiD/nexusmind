-- Rollback of 20261205150000_award_cards.sql. The cards stored in the bucket are deleted with it.
-- Cyber AC4 (05/12): recent Supabase versions refuse a direct SQL delete on storage.objects (« use the Storage API »),
-- and a SQL delete would leave the files themselves behind anyway. Empty the bucket first with the Storage API (the
-- dashboard's « Empty bucket »); the two deletes below then only remove what is left, or fail harmlessly.
drop policy if exists "award cards: winner writes own card" on storage.objects;
drop policy if exists "award cards: winner replaces own card" on storage.objects;
drop policy if exists "award cards: winner reads own card" on storage.objects;
drop function if exists private.can_write_award_card(text);
delete from storage.objects where bucket_id = 'award-cards';
delete from storage.buckets where id = 'award-cards';
