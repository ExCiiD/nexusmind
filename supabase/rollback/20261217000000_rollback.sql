-- Rollback of 20261217000000_draft_preps.sql (Drafter lot 11). Drops the preparations and the players' suggestions.
-- team_drafts is untouched by the migration, so the old drafts are still there.
begin;
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['draft_prep_suggestions', 'draft_preps'] loop
      if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime drop table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;
drop function if exists public.keep_prep_suggestion(uuid);
drop table if exists public.draft_prep_suggestions;
drop function if exists private.draft_prep_suggestions_guard();
drop function if exists private.is_prep_suggestion(text, jsonb, public.draft_preps);
drop table if exists public.draft_preps;
drop function if exists private.draft_preps_stamp();
drop function if exists private.is_prep_switch(jsonb, jsonb);
drop function if exists private.is_prep_scenarios(jsonb);
drop function if exists private.is_prep_scenario(jsonb);
drop function if exists private.is_prep_threats(jsonb);
drop function if exists private.is_prep_threat(jsonb);
drop function if exists private.is_prep_champion(jsonb);
commit;
