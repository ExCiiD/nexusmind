-- Rollback of 20261207150000_tournament_cards.sql (tournament cards). Re-runnable.
-- Lost: every card given (participants, MVP, staff draws) and the managers' confirm-or-override records. Tournaments,
-- their records and the trophy rooms stay as they are.
begin;

drop function if exists public.mark_tournament_card_seen(uuid);
drop function if exists public.get_player_tournament_cards(uuid);
drop function if exists public.award_tournament_cards(uuid, jsonb);
drop function if exists private.tournament_staff_contribution(uuid, uuid);
drop function if exists private.tournament_card_stats(jsonb);
drop function if exists private.tournament_card_text(jsonb, text, text);
drop function if exists private.tournament_card_num(jsonb, text, numeric, numeric);
drop function if exists private.tournament_card_rarity(integer);
drop function if exists private.tournament_card_awards_a_week();
drop function if exists private.tournament_card_frame(text);
drop function if exists private.tournament_card_combo(text, integer);
drop function if exists private.tournament_card_random_roll();
drop function if exists private.tournament_card_roll(text, uuid, uuid);
drop function if exists private.tournament_staff_role(uuid, uuid);
drop table if exists public.tournament_card_awards;
drop table if exists public.tournament_cards;

commit;
