# Drafter Ascend · déploiement des lots 5 et 6 (liste, 12/12)

**Rien n'est appliqué ni déployé.** À faire après la revue Cyber des lots 5 et 6, sur le go de l'utilisateur. Le lot 4 (worker,
Edge `draft-holder`, migrations 110000 à 110300) est supposé en place : voir `DRAFTER_DEPLOIEMENT_LOT4.md`.

## 1. Migrations (dans cet ordre, Supabase MCP)

1. `20261212130000_draft_game_ended_trigger.sql` : deux triggers sur `team_session_games` et leurs fonctions. **Éteints** (interrupteur à `false`).
2. `20261212130200_draft_record.sql` : colonne `draft_log.actions` (nullable, contrainte de forme), validateur, RPC `record_draft_series` (service role seul).
3. `20261212130100_draft_game_ended_trigger_on.sql` : **allume** le trigger. Seulement après les étapes 2 et 3 ci-dessous, sinon rien n'est appelé.

Rollbacks : `supabase/rollback/20261212130000_rollback.sql`, `130100`, `130200` (celui-ci supprime la colonne `actions` et ce qu'elle contient).

Aucun risque pour l'existant : tout est additif, le trigger ne fait jamais échouer l'insert d'un joueur, la colonne est nulle pour les lignes actuelles.

## 2. Edge Function `draft-record`

- Déployer `supabase/functions/draft-record/` (`index.ts` et `core.ts`) avec `verify_jwt = false` (il n'y a pas de jeton utilisateur, le secret fait foi).
- Secret de l'Edge (Supabase, Edge Functions, Secrets) : `DRAFT_RECORD_SECRET`, 32 caractères ou plus, **aléatoire, différent** de `DRAFT_HOLDER_SECRET` et de `GAME_EVENT_SECRET`.

## 3. Worker `ascend-draft`

- `DRAFT_RECORD_SECRET` : la même valeur que côté Edge (`wrangler secret put`, avec le wrangler installé dans `cloudflare/*/node_modules`, jamais `npx`).
- `GAME_EVENT_SECRET` est déjà posé au déploiement du lot 4. **La même valeur** va dans le Vault (étape 4).
- Redéployer le worker (`wrangler deploy`) : il apporte `review`, `recorded`, `lanesFix`, `recordSeries`. **Le front doit être à jour** (la phase `ended` n'existe plus : spec 8.3).

## 4. Vault Supabase (dashboard, une fois)

- Extension `pg_net` activée. **Puis, avant d'appliquer `130100` (Cyber L5-3)**, vérifier par SELECT que `anon` et `authenticated` n'ont aucun droit sur le schéma `net`, et retirer ceux qui existent :
  ```sql
  select has_schema_privilege('anon', 'net', 'usage') as anon_usage, has_schema_privilege('authenticated', 'net', 'usage') as auth_usage;
  select r.rolname, p.proname, has_function_privilege(r.oid, p.oid, 'execute') as can_execute
    from pg_roles r cross join pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'net' and p.proname like 'http%' and r.rolname in ('anon', 'authenticated');
  select r.rolname, t.relname, has_table_privilege(r.oid, c.oid, 'select') as can_select
    from pg_roles r cross join pg_class c join pg_namespace n on n.oid = c.relnamespace join (values ('http_request_queue'), ('_http_response')) t(relname) on t.relname = c.relname
   where n.nspname = 'net' and r.rolname in ('anon', 'authenticated');
  ```
  Tout doit être `false`. Sinon : `revoke usage on schema net from anon, authenticated;` et `revoke all on all tables in schema net from anon, authenticated;`, `revoke execute on all functions in schema net from anon, authenticated;`.
- Secret `draft_worker_url` : `https://draft.asc3nd.app` (sans `/` final, en https).
- Secret `draft_game_event_secret` : la même valeur que `GAME_EVENT_SECRET` du worker (32 caractères ou plus).

## 5. Vérifications après déploiement (sans compte réel)

- `POST https://draft.asc3nd.app/v1/series/<id>/game-ended` sans en-tête : 401 (inchangé).
- Edge : `POST .../functions/v1/draft-record` sans secret : 401 ; avec le secret et un corps `{}` : 400 ; avec une série inconnue : 404.
- Une partie de test d'un scrim de test (lot 4) : la salle passe seule à la game suivante en moins de 2 minutes ; fin du Bo : écran de vérification des lanes, « Ranger dans le journal », la ligne apparaît dans Draft Sim › Journal, sans doublon avec celle de la synchro.

## 6. À savoir

- Le coût reste à 0 € : une requête `pg_net` par game et par série ouverte, un appel d'Edge par série.
- `pg_net` garde la **réponse** de ses appels quelques heures (`net._http_response`), et la **requête**, avec l'en-tête `x-draft-secret`, attend dans `net.http_request_queue` jusqu'à son envoi : d'où la vérification des droits de l'étape 4.
- Le résultat de la game est lu dans `match_json` (`info.teams[].win`) par la mise à jour qui le remplit. Une partie personnalisée que Riot ne renvoie pas n'a pas de résultat : la salle demande « Qui a gagné ? ».
- La date et le patch de chaque game rangée viennent du serveur de draft (heure de fin de la game, version Data Dragon).
- Corrections Cyber (L5-1 à L6-3) : le trigger ne lit le gagnant que si `metadata.matchId` est celui de la ligne, et n'appelle que pour un id Riot ou `live_<heure>` ; la salle ignore un rapport arrivé moins de 2 minutes après les lanes ; un résultat de la base qui terminerait la série attend le clic du responsable de A (`confirmWinner`) ; le rangement ne complète une ligne que si elle n'a pas de `series_id` et date de la série ; seul le rangement peut poser `series_id` (trigger). **Ordre des migrations : `130000`, `130200`, `140000` (import, session front), `150000` (le rangement remplit `roster_count`), puis `130100`.**
- Hors de ce déploiement : lots 7 à 11, et la purge `_on` des séries ouvertes (110400), qui attend son propre go.
