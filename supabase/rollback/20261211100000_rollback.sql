-- Rollback of 20261211100000_group_invite_links.sql. Re-runnable.
-- The team invite links go (their seats too; the teams made by a link and the members who joined stay), with the beta-access record
-- (GI1) and the confirmation trigger on auth.users (GI2). The pack functions of
-- 20261210183100 come back as they were, the creators' seats removed by the migration are put back, and the
-- hand-over gets its 'analyst' default again. Pack links revoked by the migration stay revoked (they were deleted).
begin;
drop function if exists public.bind_group_invite_link_user(uuid, uuid);
drop trigger if exists group_link_bind_on_confirm on auth.users;
drop function if exists private.group_link_bind_on_confirm();
drop trigger if exists team_link_free_seat_on_leave on public.group_members;
drop function if exists private.team_link_free_seat_on_leave();
drop function if exists public.admin_team_link_remove_seat(uuid, uuid);
drop function if exists public.admin_team_link_set_owner(uuid, uuid);
drop function if exists private.team_link_picked(uuid, uuid);
drop function if exists private.team_link_admin_log_write(uuid, text, uuid);
drop table if exists private.team_link_admin_log;
drop function if exists private.team_link_member_roles(text, boolean);
drop function if exists private.team_link_owner_rank(text);
drop function if exists public.reserve_group_invite_link_user(uuid, uuid);
drop function if exists public.grant_beta_access(uuid, text);
drop function if exists public.release_group_invite_link(uuid);
drop function if exists public.claim_group_invite_link(text, text);
drop function if exists public.claim_group_invite_link(text);
drop function if exists public.team_invite_link_roles(text);
drop function if exists public.admin_team_links();
drop function if exists public.admin_revoke_team_link(uuid);
drop function if exists public.admin_renew_team_link(uuid, integer);
drop function if exists public.admin_create_team_link(text, integer);
drop function if exists private.team_link_new_token(uuid, integer);
drop function if exists private.team_link_admin_ok();
drop function if exists private.team_link_full(jsonb);
drop function if exists private.team_link_seats(uuid);
-- (the owner-made link of the first draft, in case that draft ran somewhere)
drop function if exists public.group_invite_link_info(uuid);
drop function if exists public.revoke_group_invite_link(uuid);
drop function if exists public.create_group_invite_link(uuid, integer);
drop function if exists private.can_manage_group_link(uuid);
drop function if exists private.group_seats_taken(uuid);
drop function if exists private.group_seat_live(public.group_invite_link_joins);
drop function if exists private.has_beta_access(uuid);
drop table if exists private.beta_access;
drop table if exists public.group_invite_link_joins;
drop table if exists public.group_invite_links;
drop function if exists private.group_link_daily_limit();
drop function if exists private.group_link_places();
drop function if exists private.team_link_daily_limit();
drop function if exists private.team_link_cap(text);
drop function if exists private.group_link_global_daily_seats();

-- invite_link_status: body of 20261202170000.
create or replace function public.invite_link_status(p_token_hash text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then 'invalid'
    else coalesce((
      select case
        when l.revoked then 'invalid'
        when l.used_at is not null then 'used'
        when l.expires_at <= now() then 'expired'
        else 'valid'
      end
      from public.access_invite_links l where l.token_hash = p_token_hash
    ), 'invalid')
  end
$$;
revoke all on function public.invite_link_status(text) from public;
grant execute on function public.invite_link_status(text) to anon, authenticated;

-- The creators' seats, as they were (skipped if the person is back in the group meanwhile).
do $seats$
begin
  if to_regclass('private.pack_creator_seats_removed') is not null then
    insert into public.group_members
    select (jsonb_populate_record(null::public.group_members, r.row_data)).*
      from private.pack_creator_seats_removed r
     where exists (select 1 from public.groups g where g.id = r.group_id)
       and exists (select 1 from auth.users u where u.id = r.user_id)
    on conflict (group_id, user_id) do nothing;
  end if;
end
$seats$;
drop table if exists private.pack_creator_seats_removed;
-- Dropped so that the re-run below can give it back its default.
drop function if exists public.transfer_group_ownership(uuid, uuid, text);
commit;

-- THEN run supabase/migrations/20261210183100_team_invite_packs.sql again, as it is (it is re-runnable: tables and
-- columns « if not exists », functions « create or replace », the notification type added only when missing). It
-- puts back create_team_invite_pack, revoke_team_invite_pack, bind_invite_link_user with the pack seat,
-- transfer_group_ownership with its 'analyst' default, my_team_pack_groups and invite_link_is_team.
-- (scripts/test-group-invite-links.mjs runs the two in this order.)
