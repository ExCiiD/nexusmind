-- Rollback of 20261210183100_team_invite_packs.sql. Re-runnable.
-- Groups created by a pack and their members stay (ordinary groups); the pack's links lose their pack and stay valid
-- as plain account links until they expire, so unused ones are revoked first. bind_invite_link_user gets back its
-- 20261202170000 body. The group_ownership_received notifications are deleted and the type leaves the constraint.
begin;
delete from public.notifications where type = 'group_ownership_received';
do $nt$
declare
  d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint
   where conname = 'notifications_type_check' and conrelid = 'public.notifications'::regclass;
  if d is not null and position('''group_ownership_received''' in d) > 0 then
    execute 'alter table public.notifications drop constraint notifications_type_check';
    execute 'alter table public.notifications add constraint notifications_type_check '
      || replace(d, ', ''group_ownership_received''::text', '');
  end if;
end
$nt$;
do $rb$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'access_invite_links' and column_name = 'pack_id') then
    execute 'update public.access_invite_links set revoked = true where pack_id is not null and used_at is null and not revoked';
  end if;
end
$rb$;
drop function if exists public.invite_link_is_team(text);
drop function if exists public.my_team_pack_groups();
drop function if exists public.transfer_group_ownership(uuid, uuid, text);
drop function if exists public.revoke_team_invite_pack(uuid);
drop function if exists public.create_team_invite_pack(text, integer);
drop function if exists private.team_pack_daily_limit();

create or replace function public.bind_invite_link_user(p_id uuid, p_user uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$ update public.access_invite_links set used_by = p_user where id = p_id and used_at is not null $$;
revoke all on function public.bind_invite_link_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bind_invite_link_user(uuid, uuid) to service_role;

drop index if exists public.access_invite_links_pack_idx;
alter table public.access_invite_links drop column if exists pack_id;
drop table if exists public.team_invite_packs;
commit;
