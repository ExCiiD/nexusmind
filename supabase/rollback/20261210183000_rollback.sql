-- Rollback of 20261210183000_revoked_invites_cleanup.sql. Re-runnable.
-- Revoking marks the row again (revoked = true) instead of deleting it. What was deleted does not come back.
-- Roll back 20261210183100 (team invite packs) first.
begin;
drop trigger if exists access_invites_delete_revoked on public.access_invites;
drop trigger if exists access_invite_links_delete_revoked on public.access_invite_links;
drop function if exists private.delete_revoked_invite();
commit;
