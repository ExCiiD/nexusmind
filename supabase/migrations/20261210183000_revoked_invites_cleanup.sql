-- Revoked invitations are deleted (user request of 10/12/2026, docs/DECISIONS.md: « ne pas afficher les invitations
-- révoquées et les supprimer »). NOT APPLIED: Cyber review, then the user's go.
--
--   - every access code already revoked, and every invite link revoked before it was used, is deleted now;
--   - from now on, revoking deletes: an AFTER UPDATE trigger removes the row as soon as `revoked` turns true. Older
--     app versions (which still update `revoked`) and the existing revoke_access_invite_link keep working unchanged;
--   - a link that was used stays (it records who created which account), even if `revoked` were ever set on it.
-- A deleted code or link is unknown to redeem-invite / invite_link_status: it reads as invalid, as a revoked one did.
-- Re-runnable: create or replace, drop trigger if exists.

create or replace function private.delete_revoked_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'access_invites' then
    delete from public.access_invites where code = new.code;
  elsif tg_table_name = 'access_invite_links' and new.used_at is null then
    delete from public.access_invite_links where id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.delete_revoked_invite() from public, anon, authenticated;

drop trigger if exists access_invites_delete_revoked on public.access_invites;
create trigger access_invites_delete_revoked
  after update of revoked on public.access_invites
  for each row when (new.revoked and not old.revoked)
  execute function private.delete_revoked_invite();

drop trigger if exists access_invite_links_delete_revoked on public.access_invite_links;
create trigger access_invite_links_delete_revoked
  after update of revoked on public.access_invite_links
  for each row when (new.revoked and not old.revoked and new.used_at is null)
  execute function private.delete_revoked_invite();

-- What is already revoked.
delete from public.access_invites where revoked;
delete from public.access_invite_links where revoked and used_at is null;
