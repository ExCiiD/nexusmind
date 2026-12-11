# Drafter Ascend · liste exacte du premier déploiement (fin du lot 4)

Statut : **DÉPLOYÉ le 11/12/2026 (Chief).** Migrations 110000, 110100 (purge éteinte), 110300, puis lots 5/6/9/10 (130000 éteint, 130200, 140000, 150000) appliquées ; Edge Functions draft-holder et draft-record (verify_jwt false) ; worker ascend-draft sur draft.asc3nd.app (version 314b51ee), secrets DRAFT_HOLDER_SECRET, DRAFT_RECORD_SECRET, GAME_EVENT_SECRET posés des deux côtés et vérifiés ; projet en ES256, donc pas de SUPABASE_JWT_SECRET. Contrôles de l'étape 4 OK, latence ~175 ms. Restent : 110400 (purge), 130100 (pg_net + Vault draft_worker_url / draft_game_event_secret + droits sur net), parcours à deux comptes réels (reporté). Texte d'origine :

Statut : **préparée, rien n'est déployé ni appliqué.** À soumettre au go de l'utilisateur. Coût : 0 € (Durable Objects
SQLite, Workers et Edge Functions restent dans les paliers gratuits ; le garde-fou `DraftBudget` refuse au-delà de 300
séries par jour).

## 0. Avant de commencer

- Les revues Cyber des lots 1 à 4 doivent être faites (la revue des lots 3 et 4 est rendue, DL1 à DL3 sont corrigés).
- **Une seule adresse : `https://draft.asc3nd.app`.** Le worker n'a plus d'adresse `workers.dev` (`workers_dev = false` dans
  `wrangler.toml`) et le domaine personnalisé est déclaré dans le même fichier (`[[routes]]`, `custom_domain = true`). Il faut
  donc que la zone `asc3nd.app` soit sur le compte Cloudflare qui déploie (c'est déjà le cas du site). Plus d'option « B » :
  sans ce domaine, le worker n'est joignable de nulle part.
- **Règle de limitation de débit : aucune pour l'instant (décision du Chief, 11/12).** La zone `asc3nd.app` (plan gratuit) a déjà
  une règle (« access-form + invite links », `POST /api/access` et `/api/invite/*`) et le plan gratuit n'en autorise qu'une :
  on ne la touche pas. Le worker se défend seul (30 sockets non identifiées ou spectateurs, 10 messages par seconde et par socket,
  `DraftBudget` à 300 séries par jour, `workers_dev = false`). **À revoir avant que les liens deviennent publics** : fusionner
  les deux règles en une seule (condition `(http.request.method eq "POST" and (http.request.uri.path eq "/api/access" or
  starts_with(http.request.uri.path, "/api/invite/"))) or (http.host eq "draft.asc3nd.app" and starts_with(http.request.uri.path,
  "/v1/"))`, IP, 10 s, Bloquer 10 s : le seuil est commun, donc à choisir avec soin), ou passer à un plan payant (coût).
- Le front vise `https://draft.asc3nd.app` (`DRAFT_WORKER_URL`) et son `connect-src` n'autorise `wss://draft.asc3nd.app` que
  (pas de `workers.dev`) : c'est le travail de la session front.

## 1. Supabase : migrations, dans cet ordre

À appliquer par la voie habituelle (une migration à la fois, la précédente vérifiée). Aucune ne dépend du lot structures
(`20261212100000` et `20261212100100`), qui peut être appliqué avant ou après.

1. `20261212110000_draft_series.sql` : tables `draft_series` et `draft_series_games`, colonnes `draft_log.series_id` et
   `game_number`, fonctions `create_draft_series`, `draft_member_check`, `set_draft_holder`.
   Rollback : `supabase/rollback/20261212110000_rollback.sql`.
2. `20261212110100_draft_series_purge.sql` : fonction de purge des séries restées `open` depuis plus de 7 jours, planifiée
   chaque jour à 03:50 UTC mais **éteinte** (elle ne supprime rien). Rollback : `supabase/rollback/20261212110100_rollback.sql`.
3. `20261212110300_draft_series_context.sql` : fonction `draft_series_context(série)` (l'événement et les joueurs de l'équipe A,
   lus avec le JWT du responsable à l'ouverture de la salle ; ni Riot ID ni joueurs adverses). Rollback :
   `supabase/rollback/20261212110300_rollback.sql`.
4. `20261212110400_draft_series_purge_on.sql` : allume la purge. **À appliquer seulement sur un second go** (la première
   exécution supprime les séries ouvertes de plus de 7 jours). Rollback : `supabase/rollback/20261212110400_rollback.sql`.

Vérification juste après 1 : `scripts/test-draft-series.mjs` a déjà rejoué tout cela sur la base de référence (103
vérifications) ; en production, contrôler seulement que `select public.draft_member_check('inconnu','A')` répond `false`.

## 2. Supabase : Edge Function `draft-holder`

1. Générer un secret de 32 octets ou plus (par exemple `openssl rand -base64 48`), le garder pour les étapes 2 et 3.
2. `supabase secrets set DRAFT_HOLDER_SECRET=<le secret>` (projet de production).
3. Déployer **sans** vérification JWT de la plateforme (le secret est la première preuve, le JWT de la cible la seconde) :
   `supabase functions deploy draft-holder --no-verify-jwt`.
4. Elle utilise `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`, que Supabase fournit déjà aux Edge Functions. Aucune clé
   service ne va dans le worker.

## 3. Cloudflare : worker `ascend-draft` (dossier `cloudflare/draft-room`)

1. `npm install` dans `cloudflare/draft-room` (installe `jose`, `wrangler` et les types ; crée le fichier de verrouillage
   à commiter). **Supprimer ensuite les deux lignes `[alias]` de `wrangler.toml`** (elles servent seulement tant que `jose`
   n'est pas installé ici).
2. Dans `wrangler.toml`, renseigner `SUPABASE_ANON_KEY` avec la clé **publique** (anon ou publishable) du projet : ce n'est
   pas un secret. Vérifier qu'aucune variable `AUTH_MODE` n'y figure (le mode test n'existe que dans `.dev.vars`, qui n'est
   jamais déployé, et il refuse de démarrer avec l'adresse Supabase de production).
3. Secrets, un par un, dans `cloudflare/draft-room` :
   - `wrangler secret put DRAFT_HOLDER_SECRET` (la même valeur qu'à l'étape 2.2) ;
   - `wrangler secret put GAME_EVENT_SECRET` (utilisé au lot 5 par le trigger de fin de game ; le poser maintenant évite
     de redéployer) ;
   - `wrangler secret put SUPABASE_JWT_SECRET` **seulement** si le projet signe ses JWT en HS256 (le riot-proxy sait si c'est
     le cas). Sinon, ne rien poser : le worker lit les clés publiques du projet (JWKS).
4. Contrôle à blanc : `wrangler deploy --dry-run`, puis `wrangler deploy`. La migration `v1-draft-room` crée les classes
   `DraftRoom` et `DraftBudget` (SQLite).
5. Domaine : rien d'autre à faire, `wrangler deploy` crée le domaine personnalisé `draft.asc3nd.app` (étape 0). Pas de règle de débit pour le moment (étape 0).

## 4. Vérifications après déploiement (sans compte réel)

- `GET https://draft.asc3nd.app/v1/nothing` répond `404 {"error":"not_found"}`.
- `POST /v1/series` sans JWT répond `401`.
- `POST /v1/series/<id>/game-ended` sans `x-draft-secret` répond `401`.
- Un `GET .../ws` sans en-tête `Upgrade` répond `426`.
- Puis le parcours du critère de fin du lot 4 avec deux comptes de test confirmés et un non confirmé (voir
  `cloudflare/draft-room/lot4-local.mjs` pour le scénario, déjà joué en local contre un faux Supabase : 26 vérifications).

## 5. Ce qui n'est PAS dans ce déploiement

- Le trigger `pg_net` de fin de game (lot 5), la RPC d'écriture au journal (lot 6), les Réponses (lot 7), l'aide en salle (lot 8).
- L'allumage de la purge (étape 1.4).
- La salle web (`/draft` dans app.asc3nd.app) et le bouton « Lancer la draft » de l'app : ils partent avec la prochaine release, construite depuis du code commité et propre (audit + Cyber du lot), jamais depuis le dossier partagé en cours de travail (Chief, 11/12).

## 6. Retour arrière

Worker : `wrangler rollback`, ou suppression du worker (les salles sont des données de 7 jours). Edge Function :
`supabase functions delete draft-holder`. Migrations : les rollbacks listés à l'étape 1, dans l'ordre inverse (1.4, 1.3, 1.2, 1.1).
