-- Rollback of 20261202170000_access_invite_links.sql. Re-runnable.
-- The apps feature-detect the RPCs (error 42883 / PGRST202 → the « Générer un lien » button reports the feature as
-- unavailable); the invite codes (access_invites, redeem-invite) are untouched. pgcrypto stays (other objects use it).
begin;

drop function if exists public.bind_invite_link_user(uuid, uuid);
drop function if exists public.release_invite_link(uuid);
drop function if exists public.claim_invite_link(text);
drop function if exists public.invite_link_status(text);
drop function if exists public.revoke_access_invite_link(uuid);
drop function if exists public.create_access_invite_link(text, integer);
drop function if exists private.invite_link_quota();
drop table if exists public.access_invite_links;

commit;
