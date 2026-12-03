-- Réparation des postes des parties custom du groupe AscendTest (03/12/2026).
-- EXÉCUTÉ en prod le 03/12 par le Chief après le go de l'utilisateur (« Oui, corrige ») : 4 lignes, une seule transaction
-- (bloc DO qui refuse tout autre compte). Vérifié ensuite : 12 équipes sur 12 ont 5 postes distincts, 3XC TOP dans
-- les 6 parties, Gridouu UTILITY dans ses 3.
--
-- Pourquoi : une partie custom n'a pas de sélection de rôle. Le client LoL devine la lane et le rôle, et se trompe
-- (EUW1_8062676277 : 3XC, top avec TP, enregistré UTILITY, et Gridouu, support avec l'objet support, enregistré TOP).
-- Le filtre de rôle des Stats collectives écartait alors cette partie pour les deux joueurs (ExCiiD 5 scrims sur 6,
-- Gridouu 2 sur 3).
--
-- Règle : src/lib/customPositionsCore.ts (la même que l'app, à la capture). Par équipe : Smite, présence en lane aux
-- minutes 2 à 10, objet support et CS, sorts, poste du roster, puis la position du client en simple départage.
-- Les UPDATE ci-dessous ont été générés par scripts/repair-custom-positions.ts à partir de l'étape 1, des postes du
-- roster AscendTest (3XC TOP, Njörd JUNGLE, kzy MID, AYURA ADC, Sxynix SUPPORT, Gridouu SUPPORT) et des timelines
-- complètes gardées sur le PC qui a capturé les parties (la prod ne garde les trajets que de notre équipe).
-- Testés sur la prod dans un bloc annulé le 03/12 : 4 lignes mises à jour, positions vérifiées.
--
-- Chaque UPDATE vérifie d'abord la valeur actuelle : une ligne modifiée depuis la lecture n'est pas touchée.
-- timeline_summary ne contient pas de poste : rien à y réparer. Les 3 copies .rofl (team_custom_games) sont déjà
-- justes : aucune modification.
--
-- Pour régénérer après un changement de données :
--   1. lancer l'étape 1 et enregistrer le résultat (colonne games, les deux lignes concaténées) dans games.json
--   2. npx tsx scripts/repair-custom-positions.ts games.json roles.json > updates.sql

-- ─── Étape 1 · lecture seule ──────────────────────────────────────────────────────────────────────────────────────
-- Les parties custom du groupe, avec ce que la règle lit (trajets : minutes 2 à 10, x[0] = minute 2).
with g as (
  select g.id, g.match_id, g.match_json, g.timeline_summary
  from public.team_session_games g join public.team_sessions t on t.id = g.session_id
  where t.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and g.status = 'fetched'
    and (g.match_json->'info'->>'gameType' = 'CUSTOM_GAME' or (g.match_json->'info'->>'queueId')::int = 0)
)
select jsonb_agg(jsonb_build_object(
  'kind', 'session', 'id', g.id, 'matchId', g.match_id,
  'players', (select jsonb_agg(jsonb_build_object(
      'i', ord - 1, 'pid', e->'participantId', 'teamId', e->'teamId', 'name', e->'riotIdGameName', 'tag', e->'riotIdTagline',
      'pos', e->'teamPosition', 's1', e->'summoner1Id', 's2', e->'summoner2Id', 'cs', e->'totalMinionsKilled', 'jg', e->'neutralMinionsKilled',
      'items', jsonb_build_array(e->'item0', e->'item1', e->'item2', e->'item3', e->'item4', e->'item5', e->'item6')) order by ord)
    from jsonb_array_elements(g.match_json->'info'->'participants') with ordinality as x (e, ord)),
  'path', (select jsonb_object_agg(p->>'pid', jsonb_build_object('x', (select jsonb_agg(v) from jsonb_array_elements(p->'x') with ordinality a(v, o) where o between 3 and 11), 'y', (select jsonb_agg(v) from jsonb_array_elements(p->'y') with ordinality a(v, o) where o between 3 and 11)))
    from jsonb_array_elements(g.timeline_summary->'players'->'players') p where p ? 'x')
)) as games
from g
union all
select jsonb_agg(jsonb_build_object(
  'kind', 'custom', 'id', c.id, 'matchId', c.source_file,
  'players', (select jsonb_agg(jsonb_build_object(
      'i', ord - 1, 'teamId', e->'teamId', 'name', e->'playerName', 'tag', e->'riotTagLine', 'pos', e->'teamPosition',
      'cs', e->'totalMinionsKilled', 'jg', e->'neutralMinionsKilled') order by ord)
    from jsonb_array_elements(c.participants) with ordinality as x (e, ord))
))
from public.team_custom_games c where c.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee';

-- ─── Étape 2 · réparation (après le go) ───────────────────────────────────────────────────────────────────────────
-- Attendu : 4 lignes mises à jour au total. Si un compte diffère, faire ROLLBACK et relire (étape 1).
begin;
-- session EUW1_8061794095 (a8fbbd8d-68b7-4db8-9c84-067898cc3978): 3XC TOP→TOP[lane+roster+client], Njörd JUNGLE→JUNGLE[smite+jungleCamps+lane+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA BOTTOM→BOTTOM[lane+roster+spells+client], Sxynix UTILITY→UTILITY[supportItem+lane+lowCs+roster+client], HAB Blàst TOP→TOP[lane+client], Underrated JUNGLE→JUNGLE[smite+jungleCamps+lane+client], SpicyGuts MIDDLE→MIDDLE[lane+spells+client], Sinami BOTTOM→BOTTOM[lane+spells+client], soleil UTILITY→UTILITY[lane+supportItem+lowCs+client+spells]
--   no change
-- session EUW1_8061870769 (b80f6f3f-10d3-4737-ba52-ab0d961604f8): HAB Blàst TOP→TOP[lane+spells+client], Underrated JUNGLE→JUNGLE[smite+lane+jungleCamps+client], SpicyGuts MIDDLE→MIDDLE[lane+spells+client], Sinami BOTTOM→BOTTOM[lane+spells+client], soleil UTILITY→UTILITY[supportItem+lane+lowCs+client+spells], 3XC -→TOP[lane+spells+roster], Njörd JUNGLE→JUNGLE[smite+jungleCamps+lane+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA -→BOTTOM[lane+roster+spells], Sxynix BOTTOM→UTILITY[supportItem+lane+lowCs+spells+roster]
update public.team_session_games set match_json = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(match_json, '{info,participants,5,teamPosition}', to_jsonb('TOP'::text)), '{info,participants,5,individualPosition}', to_jsonb('TOP'::text)), '{info,participants,5,lane}', to_jsonb('TOP'::text)), '{info,participants,8,teamPosition}', to_jsonb('BOTTOM'::text)), '{info,participants,8,individualPosition}', to_jsonb('BOTTOM'::text)), '{info,participants,8,lane}', to_jsonb('BOTTOM'::text)), '{info,participants,9,teamPosition}', to_jsonb('UTILITY'::text)), '{info,participants,9,individualPosition}', to_jsonb('UTILITY'::text)), '{info,participants,9,lane}', to_jsonb('UTILITY'::text)), '{metadata,positionInference}', '[{"participantId":1,"position":"TOP","decidedBy":["lane","spells","client"]},{"participantId":2,"position":"JUNGLE","decidedBy":["smite","lane","jungleCamps","client"]},{"participantId":3,"position":"MIDDLE","decidedBy":["lane","spells","client"]},{"participantId":4,"position":"BOTTOM","decidedBy":["lane","spells","client"]},{"participantId":5,"position":"UTILITY","decidedBy":["supportItem","lane","lowCs","client","spells"]},{"participantId":6,"position":"TOP","decidedBy":["lane","spells","roster"]},{"participantId":7,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","roster","client"]},{"participantId":8,"position":"MIDDLE","decidedBy":["lane","spells","roster","client"]},{"participantId":9,"position":"BOTTOM","decidedBy":["lane","roster","spells"]},{"participantId":10,"position":"UTILITY","decidedBy":["supportItem","lane","lowCs","spells","roster"]}]'::jsonb)
  where id = 'b80f6f3f-10d3-4737-ba52-ab0d961604f8' and coalesce(match_json->'info'->'participants'->5->>'teamPosition', '') = '' and coalesce(match_json->'info'->'participants'->8->>'teamPosition', '') = '' and coalesce(match_json->'info'->'participants'->9->>'teamPosition', '') = 'BOTTOM';
-- session EUW1_8061943314 (a31e7f83-6523-49d5-9423-81c45dcbdc07): 3XC -→TOP[lane+spells+roster], Njörd JUNGLE→JUNGLE[smite+jungleCamps+lane+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA BOTTOM→BOTTOM[lane+roster+spells+client], Sxynix -→UTILITY[supportItem+lowCs+lane+roster+spells], HAB Blàst TOP→TOP[lane+spells+client], Underrated JUNGLE→JUNGLE[smite+jungleCamps+lane+client], SpicyGuts MIDDLE→MIDDLE[lane+client+spells], Sinami BOTTOM→BOTTOM[lane+spells+client], soleil UTILITY→UTILITY[lane+supportItem+lowCs+client]
update public.team_session_games set match_json = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(match_json, '{info,participants,0,teamPosition}', to_jsonb('TOP'::text)), '{info,participants,0,individualPosition}', to_jsonb('TOP'::text)), '{info,participants,0,lane}', to_jsonb('TOP'::text)), '{info,participants,4,teamPosition}', to_jsonb('UTILITY'::text)), '{info,participants,4,individualPosition}', to_jsonb('UTILITY'::text)), '{info,participants,4,lane}', to_jsonb('UTILITY'::text)), '{metadata,positionInference}', '[{"participantId":1,"position":"TOP","decidedBy":["lane","spells","roster"]},{"participantId":2,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","roster","client"]},{"participantId":3,"position":"MIDDLE","decidedBy":["lane","spells","roster","client"]},{"participantId":4,"position":"BOTTOM","decidedBy":["lane","roster","spells","client"]},{"participantId":5,"position":"UTILITY","decidedBy":["supportItem","lowCs","lane","roster","spells"]},{"participantId":6,"position":"TOP","decidedBy":["lane","spells","client"]},{"participantId":7,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","client"]},{"participantId":8,"position":"MIDDLE","decidedBy":["lane","client","spells"]},{"participantId":9,"position":"BOTTOM","decidedBy":["lane","spells","client"]},{"participantId":10,"position":"UTILITY","decidedBy":["lane","supportItem","lowCs","client"]}]'::jsonb)
  where id = 'a31e7f83-6523-49d5-9423-81c45dcbdc07' and coalesce(match_json->'info'->'participants'->0->>'teamPosition', '') = '' and coalesce(match_json->'info'->'participants'->4->>'teamPosition', '') = '';
-- session EUW1_8062676277 (d9a2762a-4d15-4f6f-89ba-d6d053e79c62): Ninzoo TOP→TOP[lane+client+spells], Old ChillChall JUNGLE→JUNGLE[smite+jungleCamps+lane+client], JoeThePico MIDDLE→MIDDLE[lane+spells+client], WAP Benji BOTTOM→BOTTOM[lane+spells+client], Elyño UTILITY→UTILITY[lane+supportItem+lowCs+client], 3XC UTILITY→TOP[lane+spells+roster], Njörd JUNGLE→JUNGLE[smite+lane+jungleCamps+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA BOTTOM→BOTTOM[lane+roster+client], Gridouu TOP→UTILITY[lane+supportItem+lowCs+roster]
update public.team_session_games set match_json = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(match_json, '{info,participants,5,teamPosition}', to_jsonb('TOP'::text)), '{info,participants,5,individualPosition}', to_jsonb('TOP'::text)), '{info,participants,5,lane}', to_jsonb('TOP'::text)), '{info,participants,9,teamPosition}', to_jsonb('UTILITY'::text)), '{info,participants,9,individualPosition}', to_jsonb('UTILITY'::text)), '{info,participants,9,lane}', to_jsonb('UTILITY'::text)), '{metadata,positionInference}', '[{"participantId":1,"position":"TOP","decidedBy":["lane","client","spells"]},{"participantId":2,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","client"]},{"participantId":3,"position":"MIDDLE","decidedBy":["lane","spells","client"]},{"participantId":4,"position":"BOTTOM","decidedBy":["lane","spells","client"]},{"participantId":5,"position":"UTILITY","decidedBy":["lane","supportItem","lowCs","client"]},{"participantId":6,"position":"TOP","decidedBy":["lane","spells","roster"]},{"participantId":7,"position":"JUNGLE","decidedBy":["smite","lane","jungleCamps","roster","client"]},{"participantId":8,"position":"MIDDLE","decidedBy":["lane","spells","roster","client"]},{"participantId":9,"position":"BOTTOM","decidedBy":["lane","roster","client"]},{"participantId":10,"position":"UTILITY","decidedBy":["lane","supportItem","lowCs","roster"]}]'::jsonb)
  where id = 'd9a2762a-4d15-4f6f-89ba-d6d053e79c62' and coalesce(match_json->'info'->'participants'->5->>'teamPosition', '') = 'UTILITY' and coalesce(match_json->'info'->'participants'->9->>'teamPosition', '') = 'TOP';
-- session EUW1_8062746185 (f8afbff0-9753-4894-8476-4343a4c8251b): 3XC TOP→TOP[lane+roster+client], Njörd JUNGLE→JUNGLE[smite+jungleCamps+lane+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA BOTTOM→BOTTOM[lane+roster+client+spells], Gridouu UTILITY→UTILITY[lane+supportItem+lowCs+spells+roster+client], Ninzoo MIDDLE→TOP[lane+spells], Old ChillChall JUNGLE→JUNGLE[smite+jungleCamps+lane+client], JoeThePico TOP→MIDDLE[lane+spells], WAP Benji BOTTOM→BOTTOM[lane+client], Elyño UTILITY→UTILITY[lane+supportItem+lowCs+client]
update public.team_session_games set match_json = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(match_json, '{info,participants,5,teamPosition}', to_jsonb('TOP'::text)), '{info,participants,5,individualPosition}', to_jsonb('TOP'::text)), '{info,participants,5,lane}', to_jsonb('TOP'::text)), '{info,participants,7,teamPosition}', to_jsonb('MIDDLE'::text)), '{info,participants,7,individualPosition}', to_jsonb('MIDDLE'::text)), '{info,participants,7,lane}', to_jsonb('MIDDLE'::text)), '{metadata,positionInference}', '[{"participantId":1,"position":"TOP","decidedBy":["lane","roster","client"]},{"participantId":2,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","roster","client"]},{"participantId":3,"position":"MIDDLE","decidedBy":["lane","spells","roster","client"]},{"participantId":4,"position":"BOTTOM","decidedBy":["lane","roster","client","spells"]},{"participantId":5,"position":"UTILITY","decidedBy":["lane","supportItem","lowCs","spells","roster","client"]},{"participantId":6,"position":"TOP","decidedBy":["lane","spells"]},{"participantId":7,"position":"JUNGLE","decidedBy":["smite","jungleCamps","lane","client"]},{"participantId":8,"position":"MIDDLE","decidedBy":["lane","spells"]},{"participantId":9,"position":"BOTTOM","decidedBy":["lane","client"]},{"participantId":10,"position":"UTILITY","decidedBy":["lane","supportItem","lowCs","client"]}]'::jsonb)
  where id = 'f8afbff0-9753-4894-8476-4343a4c8251b' and coalesce(match_json->'info'->'participants'->5->>'teamPosition', '') = 'MIDDLE' and coalesce(match_json->'info'->'participants'->7->>'teamPosition', '') = 'TOP';
-- session EUW1_8062816778 (c7fef26e-3835-44b3-95db-33901dc5ea5a): Ninzoo TOP→TOP[lane+spells+client], Old ChillChall JUNGLE→JUNGLE[smite+jungleCamps+lane+client], JoeThePico MIDDLE→MIDDLE[lane+spells+client], WAP Benji BOTTOM→BOTTOM[lane+spells+client], Elyño UTILITY→UTILITY[lane+supportItem+lowCs+client], 3XC TOP→TOP[lane+roster+client+spells], Njörd JUNGLE→JUNGLE[smite+lane+jungleCamps+roster+client], kzy MIDDLE→MIDDLE[lane+spells+roster+client], AYURA BOTTOM→BOTTOM[lane+roster+spells+client], Gridouu UTILITY→UTILITY[lane+supportItem+lowCs+spells+roster+client]
--   no change
-- custom EUW1-8061943314.rofl (f9d598d7-a5d4-42b5-ac8e-54e3b9059806): 3XC TOP→TOP[roster+client], Njörd JUNGLE→JUNGLE[jungleCamps+roster+client], kzy MIDDLE→MIDDLE[roster+client], AYURA BOTTOM→BOTTOM[roster+client], Sxynix UTILITY→UTILITY[roster+client], HAB Blàst TOP→TOP[client], Underrated JUNGLE→JUNGLE[jungleCamps+client], SpicyGuts MIDDLE→MIDDLE[client], Sinami BOTTOM→BOTTOM[client], soleil UTILITY→UTILITY[client]
--   no change
-- custom EUW1-8061870769.rofl (0ba43efd-450c-4458-9529-4f767bb634ce): HAB Blàst TOP→TOP[client], Underrated JUNGLE→JUNGLE[jungleCamps+client], SpicyGuts MIDDLE→MIDDLE[client], Sinami BOTTOM→BOTTOM[client], soleil UTILITY→UTILITY[client], 3XC TOP→TOP[roster+client], Njörd JUNGLE→JUNGLE[jungleCamps+roster+client], kzy MIDDLE→MIDDLE[roster+client], AYURA BOTTOM→BOTTOM[roster+client], Sxynix UTILITY→UTILITY[roster+client]
--   no change
-- custom EUW1-8061794095.rofl (12d93120-d883-4a5f-ac3e-3b106f445537): 3XC TOP→TOP[roster+client], Njörd JUNGLE→JUNGLE[jungleCamps+roster+client], kzy MIDDLE→MIDDLE[roster+client], AYURA BOTTOM→BOTTOM[roster+client], Sxynix UTILITY→UTILITY[roster+client], HAB Blàst TOP→TOP[client], Underrated JUNGLE→JUNGLE[jungleCamps+client], SpicyGuts MIDDLE→MIDDLE[client], Sinami BOTTOM→BOTTOM[client], soleil UTILITY→UTILITY[lowCs+client]
--   no change

-- Vérification avant COMMIT : chaque joueur de l'équipe a un poste, une seule fois par équipe.
select g.match_id, e->>'teamId' as team, string_agg(coalesce(e->>'riotIdGameName', '?') || ':' || coalesce(e->>'teamPosition', ''), ', ' order by (e->>'participantId')::int) as players
from public.team_session_games g join public.team_sessions t on t.id = g.session_id, jsonb_array_elements(g.match_json->'info'->'participants') e
where t.group_id = 'd6d2a5ed-2e62-47a3-9960-3a79e60b13ee' and g.status = 'fetched'
group by 1, 2 order by 1, 2;

-- commit;
rollback;
