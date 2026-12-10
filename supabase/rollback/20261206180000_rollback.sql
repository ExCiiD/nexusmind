-- Rollback of 20261206180000_staff_xp_server.sql: staff XP leaves the server. Re-runnable.
-- Drops every staff_xp trigger, the private functions, the RPCs and the three tables. THE LEDGER IS LOST: staff XP
-- earned on the server disappears from every level (desktop and web). The desktop keeps working (it reads my_xp() with
-- a fallback to its local XP). Say so to the Chief before rolling back.
begin;

do $$
declare r record;
begin
  for r in select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and t.tgname in ('staff_xp', 'staff_xp_ins', 'staff_xp_upd', 'staff_xp_del') and not t.tgisinternal
  loop
    execute format('drop trigger if exists staff_xp on public.%I', r.relname);
    execute format('drop trigger if exists staff_xp_ins on public.%I', r.relname);
    execute format('drop trigger if exists staff_xp_upd on public.%I', r.relname);
    execute format('drop trigger if exists staff_xp_del on public.%I', r.relname);
  end loop;
end $$;

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname like 'staff_xp_%'
  loop
    execute format('drop function if exists %s', f);
  end loop;
end $$;

drop function if exists public.my_xp();
drop function if exists public.set_my_local_xp(int);
drop function if exists public.import_local_staff_xp(jsonb);

drop table if exists public.staff_xp_ledger;
drop table if exists public.user_xp_totals;
drop table if exists public.staff_xp_actions;

commit;
