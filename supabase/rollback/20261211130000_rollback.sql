-- Rollback of 20261211130000_group_pool_roles.sql (Champion Pool: roles added by hand, shared with the group).
-- Re-runnable. The apps fall back to each user's own synced preference (electron/main/poolRolesStore.ts).
drop function if exists public.set_group_pool_roles(uuid, text, text[]);
drop table if exists public.group_pool_roles;
