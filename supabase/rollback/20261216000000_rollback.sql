-- Rollback of 20261216000000_draft_answers.sql (Drafter lot 7). Drops the answer library and the compositions, data included.
begin;
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['draft_answers', 'draft_compositions'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
drop table if exists public.draft_compositions;
drop table if exists public.draft_answers;
drop function if exists private.draft_compositions_guard();
drop function if exists private.draft_answers_guard();
drop function if exists private.draft_composition_problem(jsonb);
drop function if exists private.draft_answers_problem(text, jsonb);
drop function if exists private.draft_champion_notes_problem(jsonb, integer);
drop function if exists private.is_draft_note(jsonb);
drop function if exists private.is_champion_key(jsonb);
commit;
