-- 11/12/2026 (DECISIONS 11/12, « Annonces : supprimer complètement la fonctionnalité »: announcements are made on
-- Discord). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261211160000_rollback.sql (recreates the empty tables, policies, triggers, functions;
-- the announcements and dismissals deleted here are NOT restored: take a dump first if they must be kept).
--
-- ORDER: apply only once the app release without announcements (desktop + web) and the Discord bot without the
-- announcement relay are out. An older desktop still subscribes `announcements` on its core Realtime channel
-- (src/lib/realtimeCore.ts before 11/12): after this drop that subscription is refused and the core channel falls back
-- to polling, and its announcement bubble / « Mon espace » panel shows a load error.
--
-- Goes:
--   - public.announcement_dismissals (20261115224756) and public.announcements (20261113213333). Dropping the tables
--     drops with them their policies (announcements_select/insert/update/delete, announcement_dismissals_own), indexes,
--     triggers (announcements_touch, announcements_notify_mentions, staff_xp_ins/upd/del, devadmin_guard) and their
--     place in the supabase_realtime publication (20261120130207).
--   - public.notify_announcement_mentions() (20261114023535): the @mention trigger function, its only user.
--   - private.staff_xp_on_announcements() (20261206180000): the « announcement pinned » XP trigger function.
-- Stays, on purpose:
--   - staff_xp_actions rows 'announcement_create' and 'announcement_pin': staff_xp_ledger references them (XP already
--     earned stays in every level); nothing pays them any more.
--   - the 'mention' notification type (notifications_type_check, the app's type list and mute preferences): past
--     notifications keep it; nothing creates new ones.
--   - public.touch_updated_at(), private.staff_xp_on_simple_insert/delete(): shared with other tables.

begin;

drop table if exists public.announcement_dismissals;
drop table if exists public.announcements;

drop function if exists public.notify_announcement_mentions();
drop function if exists private.staff_xp_on_announcements();

commit;
