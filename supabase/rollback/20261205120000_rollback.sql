-- Rollback of 20261205120000_group_season_peaks.sql (the shared season peaks). The app falls back to the peaks of
-- its own rank readings and the player's own client peak; nothing else depends on this table.
drop function if exists public.submit_season_peak(integer, text, jsonb);
drop table if exists public.group_season_peaks;
