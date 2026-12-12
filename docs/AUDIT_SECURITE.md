# Audit de sécurité — Phase S (1ʳᵉ passe)

> Première itération de l'audit défensif prévu en Phase S (voir `ROADMAP.md`). Mené sur l'infrastructure réelle (Supabase, dépendances npm), sans compte de test tiers. À compléter avant la publication publique du site complet par les points S4–S8 (en-têtes, XSS, Electron, pentest manuel/outillé).

## 1. Dépendances npm (`npm audit`)

| Avant | Après |
|---|---|
| 15 vulnérabilités (3 modérées, 12 hautes) | 3 restantes (2 modérées, 1 haute) |

**Corrigé automatiquement** (`npm audit fix`, non cassant, seul `package-lock.json` a changé) : `builder-util-runtime` (electron-updater — fuite de `PRIVATE-TOKEN`/`Authorization` sur redirection cross-origin, **haute**, code concerné : mise à jour auto de l'app), `deepmerge-ts`, `defu`, `effect`, `fast-uri`, `lodash`, `undici`, `ws` (dépendances transitives des outils de build/Prisma, exposition réelle faible mais corrigées par prudence).

**Restant, reporté volontairement** (nécessite une montée de version majeure, risque de régression à ne pas faire à l'aveugle) :
- `zod` 3.25 → 4.6.7 (**haute** : épuisement mémoire sur des collections contraintes de grande taille). `zod` valide toutes les entrées IPC de l'app (`validatedHandle`) : une montée en v4 change l'API et doit être migrée avec les tests de validation, pas par un simple `--force`.
- `react-router(-dom)` 6.30 → 7.18 (**modérée**, redirection ouverte via backslash dans `<Link>`/`useNavigate`). Risque pratique faible ici : aucune route ne navigue vers une URL fournie par un tiers (les fragments `#invite=`/`#handoff=` sont lus puis retirés de la barre d'adresse avant tout rendu, jamais passés à `Link`/`navigate`). Migration v7 à planifier séparément (changements d'API).

**Action à suivre** : migration dédiée `zod` v4 + `react-router` v7, avec sa propre PR et ses propres tests — à inscrire dans la suite de la Phase S.

## 2. Supabase (`get_advisors`)

| Constat | Niveau | Statut |
|---|---|---|
| `access_invite_attempts` : RLS activé sans policy | INFO | ✅ intentionnel — la table n'est écrite/lue que par le rôle `service_role` (Edge Function `redeem-invite`), qui contourne RLS ; aucune policy signifie qu'`anon`/`authenticated` n'y ont aucun accès, ce qui est le comportement voulu. |
| 4 fonctions `SECURITY DEFINER` appelables en RPC par `authenticated` (`create_access_invite`, `create_group`, `create_group_invite`, `join_group`) | WARN | ✅ revues : chacune vérifie elle-même l'authentification (`auth.uid()`) et l'autorisation (`private.is_app_admin()`, `private.is_group_staff()`, rôle `owner`) avant d'agir, et tourne avec `search_path = ''` (pas de détournement de schéma). Design voulu : ce sont des points d'entrée contrôlés qui doivent justement dépasser RLS pour créer la première ligne (groupe, invitation). |
| Protection « mot de passe compromis » (HaveIBeenPwned) désactivée | WARN | ⏳ **action manuelle requise** : Authentication → Policies → Password → activer « Leaked password protection ». Pertinent maintenant que l'app propose un mot de passe optionnel (session du 13/11). |

## 3. Environnement de développement

En corrigeant les dépendances, `electron` a été réinstallé : npm a bloqué son script d'installation (téléchargement du binaire) via la liste blanche `allowScripts`. Les paquets de build légitimes et déjà utilisés (`electron`, `esbuild`, `ffmpeg-static`, `prisma`, `@prisma/client`, `@prisma/engines`) ont été explicitement approuvés et la liste est maintenant persistée dans `package.json` (`allowScripts`), pour que les futures installations ne rouvrent pas la question. Un zip d'Electron en cache a aussi été ré-extrait (`extract-zip`/`yauzl` s'arrêtait après la première entrée dans cet environnement) ; contourné avec l'extraction native Windows.

## 3bis. Secret OAuth YouTube embarqué dans le build (même famille de bug que la clé Riot)

`electron/main/ipc/youtube.ipc.ts` envoie `MAIN_VITE_GOOGLE_CLIENT_SECRET` à Google lors de l'échange de code et du rafraîchissement de token. Le préfixe `MAIN_VITE_` est inliné en clair dans `app.asar` à chaque build (c'est documenté comme tel dans `electron/env.d.ts` — « Secrets never use the MAIN_VITE_ prefix » — mais ce secret-ci y déroge). N'importe qui peut l'extraire d'un installeur publié.

**Pas corrigé maintenant**, volontairement : la vraie solution (faire transiter l'échange de token par une Edge Function côté serveur, comme pour le proxy Riot) change un flux OAuth tiers déjà utilisé, impossible à valider de bout en bout sans un vrai compte Google en session interactive — un correctif à l'aveugle risquerait de casser le lien YouTube pour de vrai plutôt que de simplement rester vulnérable.

**Plan recommandé** (à faire en présence de l'utilisateur, pas en autonome) :
1. Ajouter PKCE (`code_verifier`/`code_challenge`, méthode `S256`) à la demande d'autorisation.
2. Créer une Edge Function `youtube-oauth-exchange` (service role) : reçoit `{ code, codeVerifier, redirectUri }` ou `{ refreshToken }`, appelle l'endpoint token de Google avec le vrai secret (stocké en secret Supabase, jamais côté client), authentifie l'appelant via son JWT Ascend.
3. Le desktop n'appelle plus Google directement pour l'échange — seulement pour l'autorisation (pas de secret nécessaire côté navigateur).
4. Retirer `MAIN_VITE_GOOGLE_CLIENT_SECRET` de `.env`/`electron/env.d.ts` une fois le flux migré, et vérifier si le client OAuth Google doit passer en type « Application de bureau » (sans secret attendu par Google pour ce type).
5. Tester avec un vrai compte Google avant de considérer que c'est fait.

## 4. Points déjà couverts ailleurs

Auth, invitations, RLS des tables applicatives, durcissement Electron (sandbox, CSP, `nxm://`) : voir la checklist complète S1–S8 dans `ROADMAP.md`. Ce document ne couvre que ce qui a été vérifié dans cette passe (S2 partiel, S4 lu pour `react-router`) ; S4 (en-têtes), S5 (XSS), S7 (Electron) et le test d'intrusion manuel restent à faire avant publication.

---

## 19/11/2026 — Mise à jour (session CyberSecurity)

Passe en **lecture seule** : rien n'a été modifié (ni code, ni base de production, ni secret). Sources : advisors Supabase, requêtes `SELECT` sur le catalogue Postgres, lecture du code (`main` local, 2 commits d'avance sur `origin/main`), `npm audit` dans chaque paquet, en-têtes HTTP des sites en ligne (`curl -I`), réglages Auth publics (`/auth/v1/settings`). Les valeurs des secrets n'ont été ni affichées ni copiées : seuls leurs noms et leurs longueurs ont été lus.

**Bilan :** aucune faille critique exploitable à distance n'a été trouvée. La RLS couvre toutes les tables, les CSP sont en place et en ligne, et la configuration Electron est solide. Les risques principaux viennent de la **chaîne de livraison** : Electron en fin de vie, installeurs non signés mis à jour automatiquement, ffmpeg non vérifié, dépendances qui ont régressé. Il faut aussi corriger **une faille d'autorisation dans le bot Discord**.

### Constats, par sévérité

| ID | Sévérité | Constat | Session |
|---|---|---|---|
| S19-01 | **Haute** | Electron 33 en fin de vie | Back-end |
| S19-02 | **Haute** | Installeurs non signés et mise à jour automatique sans vérification de signature | Chief + utilisateur, puis Back-end |
| S19-16 | **Haute** | Suppression de compte en échec (9 clés étrangères `NO ACTION`) ; le créateur d'un groupe qui supprime son compte efface tout le groupe | Back-end (prod : accord) + Front-end |
| S19-03 | **Moyenne-haute** | Bot Discord : `/availability` sans contrôle d'appartenance au groupe | Back-end |
| S19-17 | Moyenne | Données d'équipe d'un membre (rosters, scouting, drafts, scrims) lisibles par tout membre de **n'importe lequel** de ses groupes, partage actif par défaut | Back-end (prod : accord) |
| S19-04 | Moyenne | ffmpeg téléchargé et embarqué sans empreinte (S3, toujours ouvert) | Back-end |
| S19-05 | Moyenne | `npm audit` : régression à 45 vulnérabilités, dont des paquets d'exécution | Back-end |
| S19-06 | Moyenne | Clé OpenAI toujours dans `.env` (non révoquée) | Utilisateur |
| S19-07 | Moyenne | Fonctions `SECURITY DEFINER` de cron appelables par `anon`/`authenticated` | Back-end (prod : accord) |
| S19-08 | Moyenne | Données de bien-être (santé, art. 9 RGPD) et textes légaux de l'app (v0.1) en retard sur le site (v0.2) | Front-end (textes) + utilisateur (décision) |
| S19-09 | Basse-moyenne | Protection « mot de passe compromis » toujours désactivée | Utilisateur (tableau de bord) |
| S19-10 | Basse-moyenne | Proxy Riot : 300 req/min par compte, une seule personne peut épuiser le quota Riot de l'app | Back-end |
| S19-11 | Basse | ~130 handlers IPC sans validation zod | Back-end |
| S19-12 | Basse | `sync_push` : ni liste de tables autorisées, ni taille maximale, dates futures acceptées | Back-end (prod : accord) |
| S19-13 | Basse | `team_session_games` modifiable et supprimable par n'importe quel membre | Back-end (après décision produit) |
| S19-14 | Basse | Droits par défaut d'`anon` sur toutes les tables (la RLS est la seule barrière) | Back-end (prod : accord) |
| S19-15 | Info | Secret YouTube (§ 3bis) : plus embarqué dans le build actuel, mais le lien YouTube ne marche probablement plus dans l'app installée | Back-end |

#### S19-01 — Electron 33 en fin de vie (Haute)
- **Impact :** Electron 33 (installé : 33.4.11) n'est plus maintenu. Les failles Chromium/V8 corrigées depuis ne le sont pas dans Ascend. Or le rendu charge du contenu distant : iframes YouTube, images DDragon/CommunityDragon, logos Supabase, et du texte écrit par d'autres membres du groupe (commentaires, notes, drafts). Une faille de moteur exploitée par ce biais tournerait dans un rendu doté de `window.api`, même s'il reste sandboxé. `npm audit` signale aussi un contournement de l'intégrité ASAR (corrigé en 45.4.1).
- **Preuve :** `package.json` → `"electron": "^33.2.0"` ; `node_modules/electron/package.json` → 33.4.11 ; `npm audit` → `electron (direct) fix: electron@45.4.1 MAJOR`.
- **Correctif :** monter vers une version d'Electron maintenue (≥ 45.4.1), dans une branche à part, avec `electron-builder` ≥ 26.18 (S19-05). Vérifier ensuite la capture WGC/ddagrab, le `nxm:` (Range/206), `safeStorage`, la mise à jour automatique et le démarrage avec Windows. Activer dans la foulée les *fuses* Electron (`RunAsNode` off, `EnableNodeCliInspectArguments` off, `EnableEmbeddedAsarIntegrityValidation` on, `OnlyLoadAppFromAsar` on).
- **Session :** Back-end, puis revue Audit + CyberSecurity avant la release.

#### S19-02 — Installeurs non signés et mise à jour automatique (Haute)
- **Impact :** `electron-builder.yml` contient `sign: false`. Sans signature ni `publisherName`, `electron-updater` installe tout binaire publié dans la release GitHub, sur la seule foi du HTTPS. Quiconque obtient l'accès au compte ou à un jeton GitHub de publication exécute donc son code chez **tous** les utilisateurs, à la prochaine mise à jour. S'y ajoutent l'avertissement SmartScreen et l'impossibilité, pour un joueur, de vérifier l'éditeur.
- **Preuve :** `electron-builder.yml` lignes 51-52 (`sign: false`, `signingHashAlgorithms: []`).
- **Correctif :** 1) tout de suite, sans coût : 2FA matérielle sur le compte GitHub, jeton de publication à portée minimale (un seul dépôt, `contents:write`) et à durée limitée ; `GH_TOKEN` est vide dans `.env`, donc à garder hors du fichier. 2) Ensuite, signature de code (Azure Trusted Signing ou certificat OV/EV) et `publisherName` dans `win`, pour que `electron-updater` vérifie la signature avant d'installer. Le coût est une décision de l'utilisateur.
- **Session :** Chief (décision de l'utilisateur), puis Back-end.

#### S19-03 — Bot Discord : écriture dans un groupe sans en être membre (Moyenne-haute)
- **Impact :** `/availability away|back` résout l'utilisateur Ascend lié au compte Discord (`discord_user_links`) et le groupe lié au serveur (`discord_guild_links`). Il écrit ensuite dans `availability_exceptions` avec la **clé service_role** (donc sans RLS) **sans vérifier que l'utilisateur est membre du groupe**. Tout membre du serveur Discord ayant un compte Ascend lié (un serveur communautaire, un adversaire de scrim invité, un ancien joueur) peut donc créer ou effacer des absences dans le planning d'une équipe dont il ne fait pas partie, et lancer la recherche de remplaçant des scrims. Par ailleurs, `/set-channel` peut être lancé par n'importe quel membre du serveur et redirige les rappels vers un autre salon. Enfin, `/calendar`, `/scrims` et `/common-availability` montrent le planning à tout membre du serveur. C'est voulu, mais à documenter.
- **Preuve :** `cloudflare/discord-bot/src/handlers.ts:128-160` (aucun contrôle de `group_members`) ; `src/lib/discordBotCore.ts:136` (`upsert` direct) ; `cloudflare/discord-bot/scripts/register-commands.mjs` (aucun `default_member_permissions`).
- **Correctif :** dans `handleAvailability`, refuser si `group_members(group_id = link.groupId, user_id = userId)` n'existe pas. Dans `handleSetChannel`, exiger que l'utilisateur Discord soit lié à un membre staff du groupe, ou la permission Discord `MANAGE_GUILD` (vérifier `member.permissions` dans l'interaction, et `default_member_permissions` à l'enregistrement de `/set-channel` et `/link-team`). Ajouter des tests unitaires sur les deux refus.
- **Session :** Back-end (redéploiement du worker : accord de l'utilisateur).

#### S19-04 — ffmpeg sans vérification d'empreinte (Moyenne)
- **Impact :** `postinstall` télécharge `ffmpeg-8.1-essentials_build.zip` depuis un dépôt GitHub tiers (`GyanD/codexffmpeg`), l'exécute (`-version`) puis l'embarque dans chaque installeur (`extraResources`). La seule vérification porte sur la chaîne de version. Un fichier de release remplacé chez ce tiers serait exécuté sur le poste de build, puis livré à tous les utilisateurs (S19-02 aggrave le risque).
- **Preuve :** `scripts/download-ffmpeg.mjs:26` et `:116-118` ; `electron-builder.yml:25-27`. Empreinte SHA-256 du `ffmpeg.exe` présent localement (référence à confronter à celle publiée par l'éditeur) : `1a65d5b0b10d8d9a81d2824a3538046a40ed3607c906b335a166add87613f705`.
- **Correctif :** épingler le SHA-256 du zip (publié par gyan.dev) dans le script, refuser en cas d'écart, et ne rien exécuter avant cette vérification.
- **Session :** Back-end.

#### S19-05 — Dépendances : régression (Moyenne)
- **Impact :** on est passé de 3 vulnérabilités restantes le 13/11 à **45** (3 critiques, 24 hautes, 15 modérées, 3 basses). La plupart touchent les outils de développement ou de build (vitest UI, tinypool, tar et la chaîne electron-builder, vite, postcss). Côté exécution, chez l'utilisateur : `electron` (S19-01), `zod` 3 (épuisement mémoire, déjà connu) et `builder-util-runtime`. La faille de fuite de jeton sur redirection de ce dernier, corrigée le 13/11, réapparaît via electron-builder 25 ; à vérifier sur la copie utilisée par `electron-updater`. `cloudflare/riot-proxy` et `cloudflare/discord-bot` : 0 vulnérabilité. `web/` n'a pas de `package-lock.json` propre (dépendances de la racine).
- **Preuve :** `npm audit --json` à la racine (19/11).
- **Correctif :** `npm audit fix` pour les correctifs non cassants (vitest, vite, postcss, tmp, form-data…). Montée majeure `electron-builder` 26.18 à faire avec S19-01. Migration `zod` v4 et `react-router` v7 dans leur propre branche (déjà prévue au § 1). Lancer `npm audit` à chaque revue avant release.
- **Session :** Back-end.

#### S19-06 — Clé OpenAI dans `.env` (Moyenne)
- **Impact :** `MAIN_VITE_OPENAI_API_KEY` (164 caractères) est toujours présente dans `.env`. **Bonne nouvelle :** plus aucun code ne la lit, et elle n'apparaît ni dans `out/` ni dans `app.asar`, donc elle n'est pas livrée. Mais c'est une clé valide en clair sur le disque : sauvegardes, outils, sessions. Le préfixe `MAIN_VITE_` l'embarquerait de nouveau dès qu'un code la lirait.
- **Preuve :** nom et longueur lus dans `.env` ; recherche par motif dans `out/` et `release/win-unpacked` : aucune occurrence.
- **Correctif :** l'utilisateur révoque la clé dans la console OpenAI, puis on retire la ligne de `.env`. Même vérification à faire pour `RIOT_DEV_API_KEY` (clé de dev, lue à l'exécution en dev seulement, jamais embarquée).
- **Session :** Utilisateur (révocation), puis n'importe quelle session pour retirer la ligne.

#### S19-07 — Fonctions `SECURITY DEFINER` appelables via l'API (Moyenne)
- **Impact :** les fonctions de cron `run_weekly_load_check`, `run_review_pending_check`, `run_dev_plan_period_check` et `run_scrim_availability_check` sont exécutables par `anon` et `authenticated` via `/rest/v1/rpc/...`. La clé `anon` est publique, puisqu'elle est dans l'app. N'importe qui peut donc lancer, aussi souvent qu'il le veut, des parcours complets de `sync_records`, `wellbeing_checkins` et `scrims` avec les droits du propriétaire (charge et déni de service léger), et déclencher les notifications avant l'heure. Les doublons sont évités (drapeaux `*_notified` et contrôle sur 3 jours), donc pas de spam illimité. Les quatre autres `run_*` ont déjà le droit retiré : c'est incohérent. `set_captain` et `set_weekly_load_threshold` sont aussi ouvertes à `anon` (inoffensif, car `auth.uid()` vaut NULL et la fonction refuse, mais inutile). Les fonctions de trigger (`auto_create_team_session`, `notify_calendar_event_request`) sont listées, mais PostgreSQL refuse de les appeler hors trigger.
- **Preuve :** advisors `anon_security_definer_function_executable` (8) et `authenticated_security_definer_function_executable` (15) ; `has_function_privilege('anon', …)` = true pour ces 4 `run_*`, false pour `run_scrim_reminders`, `run_inactive_player_check`, `run_objective_overdue_check` et `run_wellbeing_alert_check`.
- **Correctif :** une migration `revoke execute on function public.run_…() from public, anon, authenticated` pour les 4 `run_*` et les 2 fonctions de trigger, et `revoke … from anon` sur `set_captain` et `set_weekly_load_threshold`. `pg_cron` tourne en `postgres` et n'en dépend pas. Penser aux `alter default privileges` pour les fonctions futures.
- **Session :** Back-end (base de production : accord de l'utilisateur).

#### S19-08 — Données de santé et textes légaux (Moyenne)
- **Impact :** les check-ins de bien-être (humeur, énergie, sommeil) sont des données de santé au sens de l'art. 9 du RGPD. Ils sont stockés dans le cloud (`wellbeing_checkins`) dès qu'ils sont saisis avec un compte. Or le site (v0.2) ne fonde le consentement explicite que sur le **partage** avec le staff, pas sur le stockage dans le cloud lui-même. Les textes de l'app (`src/legal/*.md`, v0.1, « brouillon ») ne décrivent que les sauvegardes et le relais Riot. Il y manque la synchronisation, les groupes, le bien-être, le bot Discord, YouTube, les signalements, les notifications et la mention des mineurs. Absents des deux versions : la présence aux réunions (`team_session_attendance`, nouvelle du 19/11), les récompenses MVP / Grinder, les liens publics de rapport d'équipe (`team-report/<token>`, sans connexion, avec les noms des joueurs), le flux calendrier `.ics` à jeton et les logos d'équipe publics (bucket `group-logos` public).
- **Preuve :** `src/legal/privacy.fr.md` (en-tête « Version 0.1 ») contre `site/src/legal/confidentialite.html` (« Version 0.2 · mise à jour le 18 nov ») ; tables `wellbeing_checkins`, `team_session_attendance`, `report_shares`, `calendar_subscriptions` ; bucket `group-logos` (`public = true`).
- **Correctif :** aligner l'app sur la v0.2 (L06 de l'audit app), puis compléter la v0.3 avec les points manquants. Ajouter une case de consentement explicite au **premier** check-in de bien-être (stockage et synchronisation), retirable, avec suppression des check-ins. Faire relire par l'utilisateur ; la qualification juridique est sa décision.
- **Session :** Front-end (textes et case), Back-end (suppression des check-ins si besoin), utilisateur (validation).

#### S19-09 — Mots de passe compromis (Basse-moyenne)
- Toujours désactivée (advisor `auth_leaked_password_protection`), voir § 2. **Correctif :** dans le tableau de bord, Authentication → Policies → Password → « Leaked password protection ». **Session :** Utilisateur. Vérifié au passage : l'inscription libre est **fermée** côté serveur (`disable_signup: true`) et la connexion anonyme est **désactivée**, donc le mode sur invitation ne dépend pas du seul `shouldCreateUser: false` côté client.

#### S19-10 — Quota Riot partagé (Basse-moyenne)
- **Impact :** `USER_LIMITER` autorise 300 requêtes par minute et par compte, alors que la clé Riot de l'app (une clé personnelle ou de production) a un quota global plus bas. Un seul compte, légitime ou malveillant (le scouting automatique, par exemple), peut épuiser le quota pour tous : les 429 de Riot sont alors renvoyés à tout le monde. `url.search` est relayé sans filtre (sans danger sur les chemins autorisés, mais inutile).
- **Preuve :** `cloudflare/riot-proxy/wrangler.toml` (`limit = 300, period = 60`) ; `cloudflare/riot-proxy/src/routing.ts:54`.
- **Correctif :** caler la limite par compte sur une fraction du quota de la clé (par exemple 30/min), et ne relayer que les paramètres de requête attendus (`start`, `count`, `queue`, `type`, `startTime`, `endTime`).
- **Session :** Back-end (redéploiement du worker : accord).

#### S19-11 — IPC sans validation (Basse)
- **Impact :** sur environ 320 handlers, 188 passent par `validatedHandle` (zod) et ~130 restent en `ipcMain.handle` brut. Ces derniers reçoivent surtout des identifiants (`team.ipc.ts` 23, `session.ipc.ts` 10, `recording.ipc.ts` 10, `stats.ipc.ts` 9, `mistakes.ipc.ts` 8). Aucun ne reçoit de chemin de fichier ni de commande shell : les suppressions passent par un id en base, ffmpeg est lancé avec un tableau d'arguments, et le SQL brut est paramétré ou limité à des noms de table connus. L'exploitation suppose un rendu déjà compromis, ce que la CSP (`script-src 'self'`) rend difficile.
- **Correctif :** migrer progressivement vers `validatedHandle`, en commençant par `team.ipc.ts` et `recording.ipc.ts` (`clip:*`), et faire refuser par le lint tout nouveau `ipcMain.handle` brut.
- **Session :** Back-end.

#### S19-12 — `sync_push` (Basse)
- **Bon point :** `SECURITY INVOKER`, `auth.uid()` imposé, 500 lignes au plus par appel, `search_path` vide. Le correctif du 19/11 (pas de réécriture d'une ligne identique) est correct.
- **Faiblesses :** pas de liste blanche de `table_name`, pas de taille maximale pour `data`, et `updated_at` peut être dans le futur. Un compte peut gonfler le stockage, ou fausser ses propres durées de parties lues par `run_weekly_load_check` (impact limité à ses propres données et alertes).
- **Correctif :** `check` sur `table_name` (tables synchronisées connues), sur `pg_column_size(data) < 256 kB` et sur `updated_at <= now() + interval '5 minutes'`.
- **Session :** Back-end (base de production : accord).

#### S19-13 — `team_session_games` (Basse)
- La politique `team_session_games_write` (ALL) n'exige que d'être membre du groupe, alors que les objectifs, reviews et présences d'une session exigent `can_manage_session`. N'importe quel joueur peut donc retirer ou ajouter les parties d'une session d'équipe. **Correctif :** si ce n'est pas voulu, limiter la suppression au staff ou au capitaine. **Session :** Back-end, après décision du Chief.

#### S19-14 — Droits d'`anon` sur les tables (Basse)
- Les 61 tables de `public` ont la RLS **activée** : c'est vérifié, y compris `team_session_attendance` (lecture par les membres, écriture par `can_manage_session`, rôle `authenticated`). Mais `anon` garde les droits SELECT, INSERT, UPDATE et DELETE par défaut de Supabase sur toutes. Les politiques en `{public}` dépendent de `auth.uid()` (NULL pour `anon`), donc rien n'est exposé aujourd'hui. Mais une future politique écrite par erreur en `using (true)` serait ouverte à tout Internet. **Correctif :** `revoke all on all tables in schema public from anon` plus `alter default privileges … revoke … from anon`, l'app n'ayant aucun usage non connecté de PostgREST. À tester avant (pages publiques, edge functions en service_role non concernées). **Session :** Back-end (base de production : accord).

#### S19-15 — Secret YouTube (Info, met à jour le § 3bis)
- `youtube.ipc.ts` lit `process.env.MAIN_VITE_GOOGLE_CLIENT_SECRET` (et non `import.meta.env`). electron-vite ne l'inline donc pas : le secret est absent de `out/main/index.js` et de `app.asar` (recherche de la valeur exacte : 0 occurrence). Le risque d'extraction du § 3bis n'existe plus dans le build actuel. **Conséquence :** dans l'app installée, sans `.env`, le client OAuth n'a ni ID ni secret, et le lien YouTube doit échouer (« Google OAuth credentials not configured »). Le plan du § 3bis (PKCE + edge function) reste la bonne solution le jour où la fonction doit marcher. Autre point : les jetons YouTube retombent dans un fichier `.plain` quand `safeStorage` n'est pas disponible. **Session :** Back-end (si la fonction YouTube est gardée).

### Vérifié et conforme
- **Supabase :** RLS active sur les 61 tables ; les 4 tables sans politique (`access_invite_attempts`, `discord_dm_sent`, `discord_notifications_sent`, `scrim_availability_reminders`) ne sont lues que par le service_role, ce qui est voulu. Stockage : `backups` privé, limité au dossier `auth.uid()`, 50 Mo, gzip seulement ; `group-logos` public en lecture par URL, écriture via `can_edit_group_logo`, 512 ko, images seulement ; `set_group_logo` valide l'URL par regex. Les 5 edge functions (`verify_jwt = false`) vérifient elles-mêmes : `getUser(token)` pour `delete-account` et `web-handoff`, un jeton aléatoire pour `team-report` et `team-calendar-ics`, et `redeem-invite` est limitée à 10 échecs par IP et par heure. `team-report` échappe tout le HTML (`esc`).
- **Desktop :** `contextIsolation: true`, `nodeIntegration: false` et `sandbox: true` sur les trois fenêtres ; `setWindowOpenHandler` refuse et `will-navigate` bloque, seul le `http(s)` part vers le navigateur. CSP du rendu : `script-src 'self'`, `object-src 'none'`. Le `nxm:` exige une extension média, refuse `..` et n'ouvre que les dossiers d'enregistrement configurés, avec `realpath` (`mediaAccess.ts`).
- **Web et site (en ligne, `curl -I` le 19/11) :** CSP stricte, HSTS, `nosniff`, `X-Frame-Options: DENY` et `frame-ancestors 'none'` sur la web app comme sur le site ; site en `noindex`. La règle CSP des logos (`img-src … supabase.co`) est déjà servie en ligne.
- **Workers :** proxy Riot avec JWT Supabase vérifié (JWKS, `iss` et `aud`), comptes anonymes refusés, liste blanche hôte + chemin, GET seulement, 401/403 de Riot masqués. Bot Discord : signature Ed25519 vérifiée avant tout traitement.
- **Secrets :** `.env` ignoré par git ; aucun fichier de secret suivi ; aucun secret dans `out/` ni dans `app.asar`.

#### S19-16 — La suppression de compte échoue ou efface le groupe des autres (Haute — droit à l'effacement)
*Trouvé le 19/11 pendant la rédaction de la v0.3 (`docs/prod/LEGAL_V0.3_DRAFT.md`).*
- **Impact :**
  1. `delete-account` appelle `auth.admin.deleteUser(uid)`. Or neuf tables pointent vers `auth.users` avec `ON DELETE NO ACTION` : `team_discussion_comments.author_id`, `team_session_feedback.user_id`, `team_session_games.reported_by`, `team_session_reviews.recorded_by`, `team_session_objectives.set_by`, `calendar_event_requests.requested_by`, `group_fundamentals.created_by`, `report_shares.created_by` et `calendar_subscriptions.created_by`. Pour tout utilisateur qui a écrit au moins une de ces lignes, la suppression échoue en 500 (`delete_user_failed`). Le bouton « Supprimer mon compte » promis par la politique de confidentialité ne marche donc pas pour les membres actifs d'une équipe.
  2. À l'inverse, `groups.created_by` est en `ON DELETE CASCADE` : quand le **créateur** d'un groupe supprime son compte, tout le groupe disparaît pour tous ses membres (planning, scrims, sessions, rosters…), sans avertissement.
  3. Les logos du bucket `group-logos` ne sont pas supprimés (seul `backups` est vidé).
- **Preuve :** `pg_constraint` (`confdeltype = 'a'` pour les 9 colonnes, `'c'` pour `groups.created_by`) ; `supabase/functions/delete-account/index.ts:26-39`.
- **Correctif :**
  1. Migration : passer les 9 colonnes en `ON DELETE SET NULL` (colonne rendue nullable, l'interface affiche « ancien membre ») ou `CASCADE`. L'éditeur choisit entre anonymiser et supprimer ; voir le § 7 du brouillon v0.3.
  2. Ne plus faire dépendre la vie du groupe de son créateur. Soit `groups.created_by` passe en `SET NULL` ; soit `delete-account` transmet d'abord le rôle `owner` à un autre membre du staff, et ne supprime le groupe que s'il n'y en a pas, après confirmation dans l'interface.
  3. Test de bout en bout sur un compte de test qui a écrit dans chaque table.
- **Session :** Back-end (migration de prod et redéploiement de la fonction : accord de l'utilisateur), Front-end (avertissement avant la suppression du compte du créateur).

#### S19-17 — Les données d'équipe d'un membre sont lisibles depuis **tous** ses groupes (Moyenne, confidentialité)
*Trouvé le 19/11 pendant la tâche #41 (Stats collectives).*
- **Impact :** `private.can_read_player_table` (politique `sync_records_read_shared`) autorise **tout membre** d'un groupe commun, joueurs compris, à lire les lignes `Team`, `TeamMember`, `ChampionPoolEntry`, `DraftPrep` et `CustomGame` d'un autre membre, dès que `share_team` vaut vrai **ou n'est pas défini** (`coalesce(s.share_team, true)`). Le contrôle ne porte que sur « avons-nous un groupe en commun », **pas sur le groupe auquel la donnée appartient**. Un coach qui travaille avec deux équipes A et B expose donc aux joueurs de A ses rosters, son scouting d'adversaires, ses drafts et les résultats de scrims importés pour B. Une équipe rivale qui partage un coach ou un analyste peut lire la préparation de l'autre. Le partage est en plus actif par défaut, sans choix explicite.
- **Preuve :** le corps de `private.can_read_player_table` en production, avec la branche `p_table in ('Team','TeamMember','ChampionPoolEntry','DraftPrep','CustomGame') and coalesce(s.share_team, true)`, sans condition de rôle ni de groupe sur la donnée.
- **Correctif :**
  1. **Court terme (migration de production, sur accord) :** passer `coalesce(s.share_team, true)` à `false`, pour un partage explicite, et réserver cette branche au staff (`viewer.role in ('owner','coach','analyst','manager')`), comme les deux autres branches.
  2. **Fond :** les données d'équipe d'un groupe ne devraient pas transiter par les `sync_records` personnels d'un membre. Elles relèvent de tables **rattachées au groupe** (comme `team_rosters` et `team_drafts`, déjà RLS par `group_id`). Voir le plan #41.
- **Vérifier d'abord :** si une fonction de l'app lit aujourd'hui ces lignes chez un coéquipier, la restreindre la casserait. Recherche à faire par le Back-end : lectures de `sync_records` hors `user_id = auth.uid()`.
- **Session :** Back-end (migration de production : accord de l'utilisateur).

### Verdict sécurité beta.8 (`origin/main..main`, 19/11) : **OK**
- **Périmètre :** `4ffef1d` et la fusion `41f457c`, 14 fichiers, uniquement de l'interface (`src/pages/Management`, `src/pages/TeamSpace`, `src/components/team/TeamSection.tsx`, `NotificationBell.tsx`, routes desktop et web, i18n). Aucun changement dans `supabase/`, `prisma/`, `electron/` ou `cloudflare/` : ni nouvelle table, ni nouvelle requête Supabase, ni nouvel IPC (seul `linkTeamToGroup`, déjà existant, est réutilisé).
- **`?tab=` dans l'URL :** la valeur est comparée à la liste des onglets visibles, et la page retombe sur l'onglet par défaut sinon. Masquer un onglet n'est qu'un confort d'interface : les données restent protégées par la RLS. `trial_candidates` et l'écriture de `tasks` sont réservés au staff, `wellbeing_checkins` n'est lisible que par son auteur ou via `can_read_wellbeing`, ce qui exige le partage. L'onglet bien-être est visible par un joueur, mais il ne peut y lire que ses propres données.
- **Liens des notifications :** `linkOf()` ne réécrit que `'/coaching'` vers des routes internes figées. Le champ `link` vient des triggers serveur. Les utilisateurs ne peuvent pas créer de notification : pas de politique INSERT, et l'UPDATE est limité à leurs propres lignes, ce qui ne touche qu'eux. Pas d'ouverture de redirection.
- **Pas de nouveau puits HTML :** ni `dangerouslySetInnerHTML`, ni `innerHTML`, ni `openExternal` dans ce diff.
- **Réserves, hors beta.8 et non bloquantes pour elle :** S19-01, S19-02 et S19-03 restent ouverts.

### Plan de correction #13 (priorisé, 19/11)

| Ordre | Point | Qui corrige | Fichiers | Fin |
|---|---|---|---|---|
| 1 | **Clé OpenAI dans `.env`** (S19-06) | **Utilisateur** (révocation), puis Back-end (ménage) | `.env` (local, non suivi par git) | Clé révoquée chez OpenAI, ligne retirée, recherche à vide dans `out/` |
| 2 | **ffmpeg sans empreinte** (S3 / SEC-4 / S19-04) | Back-end | `scripts/download-ffmpeg.mjs` | Le script refuse un zip dont le SHA-256 diffère, avant toute exécution |
| 3 | **Textes légaux v0.1 → v0.2, puis v0.3** (L06 / S19-08) | Front-end (app), Graphic Design (site), utilisateur (validation) | `src/legal/privacy.{fr,en}.md`, `src/legal/terms.{fr,en}.md`, `site/src/legal/{confidentialite,privacy,conditions,terms}.html`, et le composant qui affiche les textes dans l'app | App et site à la même version ; points manquants ajoutés ; consentement au bien-être |
| 4 | **Secret OAuth YouTube** (SEC-2 / § 3bis / S19-15) | Chief + utilisateur (décision), puis Back-end | `electron/main/ipc/youtube.ipc.ts`, `electron/env.d.ts`, `.env`, nouvelle `supabase/functions/youtube-oauth-exchange/index.ts` | Aucun secret côté client, lien YouTube testé avec un vrai compte |

Pourquoi cet ordre : la clé OpenAI est un secret **valide** qui ne demande qu'une action de deux minutes. ffmpeg est un binaire livré à tous les utilisateurs, avec un correctif d'une dizaine de lignes. Les textes légaux sont une obligation de conformité avant toute ouverture publique. Le secret YouTube n'est **plus embarqué** dans le build actuel (S19-15) : le risque immédiat est tombé, il reste une fonction cassée à décider.

**1. Clé OpenAI — étapes pour l'utilisateur**
1. Ouvrir platform.openai.com → *API keys* (ou *Projects → API keys* si la clé est une clé de projet `sk-proj-…`).
2. Repérer la clé à ses derniers caractères : ouvrir `.env` localement et comparer avec la fin affichée par la console, sans la coller nulle part.
3. *Revoke* la clé. Si aucune fonction d'Ascend ne s'en sert (c'est le cas : aucun code ne lit `MAIN_VITE_OPENAI_API_KEY`), ne pas en recréer.
4. Dans *Usage*, vérifier qu'aucune consommation inattendue n'a eu lieu, et sinon prévenir CyberSecurity.
5. Supprimer la ligne `MAIN_VITE_OPENAI_API_KEY=` de `D:\DEV\NexusMind\NexusMind\.env` (n'importe quelle session peut le faire sur demande).
6. Vérifier aussi les copies de `.env` éventuelles (sauvegardes, autre PC, `backups/`) et les y retirer.
- **Règle pour la suite :** un secret ne porte jamais le préfixe `MAIN_VITE_` (déjà écrit dans `electron/env.d.ts`). CyberSecurity cherche les motifs `sk-`, `GOCSPX-`, `RGAPI-`, `ghp_` et `github_pat_` dans `out/` et `app.asar` à chaque revue avant release.

**2. ffmpeg — Back-end, `scripts/download-ffmpeg.mjs`**
1. Récupérer le SHA-256 officiel de `ffmpeg-8.1-essentials_build.zip` publié par gyan.dev (fichier `.sha256` à côté de l'archive), le confronter à celui du zip téléchargé et l'écrire en constante (`EXPECTED_ZIP_SHA256`).
2. Après le téléchargement, calculer le SHA-256 du zip (`crypto.createHash('sha256')` en flux) et, en cas d'écart, supprimer le fichier et quitter avec une erreur. Tout cela **avant** l'extraction et avant le `spawnSync(DEST_BIN, ['-version'])` de la ligne 116.
3. Optionnel : épingler aussi le SHA-256 de `ffmpeg.exe` extrait (référence locale du 19/11 : `1a65d5b0…13f705`, à confirmer avec l'archive officielle).
4. Mettre à jour la constante à chaque changement de `TARGET_VERSION`, avec un commentaire qui indique où l'empreinte a été lue.
5. Test : un zip altéré (un octet modifié) doit faire échouer `npm install`.

**3. Textes légaux — Front-end (app), Graphic Design (site)**
1. **Front-end :** remplacer `src/legal/privacy.{fr,en}.md` et `terms.{fr,en}.md` (v0.1) par le contenu de la v0.2 du site, en gardant le jargon LoL en anglais, et retirer la mention « brouillon ».
2. **Contenu v0.3, rédigé par CyberSecurity, à valider par l'utilisateur, puis reporté par le Front-end dans l'app et par Graphic Design dans `site/src/legal/*.html`.** Ajouter :
   - la présence aux réunions (`team_session_attendance`) ;
   - les récompenses MVP / Grinder ;
   - les liens publics de rapport d'équipe (`team-report/<token>` : accessibles sans connexion, avec les noms des joueurs) ;
   - le flux calendrier `.ics` à jeton ;
   - les logos d'équipe publics ;
   - les micro-reviews (réponses et verdicts partagés avec le coach) ;
   - la conservation des données de groupe après le départ d'un membre.
3. **Bien-être (art. 9) :** le Front-end ajoute au premier check-in une case de consentement explicite au stockage et à la synchronisation, retirable dans les réglages, et le texte le mentionne. Le Back-end vérifie que retirer le consentement supprime bien les check-ins (`wellbeing_checkins`, données de prod : accord de l'utilisateur).
4. Une seule version affichée partout (« Version 0.3 · date ») ; l'Audit vérifie la cohérence app et site avant release.

**4. Secret OAuth YouTube — décision d'abord**
- **Constat du 19/11 :** le secret n'est pas inliné (`process.env`, non remplacé par electron-vite) et il est absent de `out/` et de `app.asar`. Dans l'app installée, le lien YouTube échoue faute d'ID et de secret.
- **Option A (rapide, recommandée si YouTube n'est pas prioritaire) :** masquer le bouton YouTube dans l'app installée tant que le flux serveur n'existe pas (Front-end, selon que `youtube:*` répond « non configuré »), et retirer `MAIN_VITE_GOOGLE_CLIENT_SECRET` de `.env`.
- **Option B (fonction réelle) :** le plan du § 3bis, avec les étapes suivantes.
  1. PKCE S256 dans `youtube.ipc.ts`.
  2. Edge function `youtube-oauth-exchange` (JWT Ascend vérifié par `getUser`, secret en secret Supabase, échange et rafraîchissement).
  3. Client Google en type « Application de bureau ».
  4. Renommer la variable en `GOOGLE_CLIENT_SECRET`, côté serveur seulement.
  5. Supprimer le repli `.plain` des jetons, ou au minimum avertir l'utilisateur.
  6. Tester avec un vrai compte Google.
  Le déploiement de la fonction et le secret Supabase relèvent de la production, donc de l'accord de l'utilisateur.
- **Qui :** le Chief fait trancher A ou B par l'utilisateur ; le Back-end réalise (et le Front-end pour A).

### Revue d'après mise en production de la beta.10 — 20/11/2026, vers 07:05 (lecture seule) : **OK, aucun problème critique, haut ou moyen**
- **Migrations appliquées :** de `member_staff_roles` à `roster_member_link` (4 nouvelles). Les objets en production correspondent à ce qui a été revu :
  - `staff_roles` non modifiable par les clients ;
  - `can_read_wellbeing` exige `role <> 'player'` **et** `not also_plays` ;
  - `team_session_games` a 4 politiques séparées, avec un UPDATE par colonnes sans `timeline_summary` ;
  - `link_roster_member` ne réécrit qu'un Riot ID vérifié ;
  - un dossier adverse brouillon n'est visible que du staff ;
  - la RLS est active sur **toutes** les tables de `public`.
- **Advisors :** la catégorie « exécutable par `anon` » a **disparu** : les 8 `run_*`, les fonctions de trigger, `set_captain` et `set_weekly_load_threshold`. **S19-07 est levé.** « Leaked password protection » n'apparaît plus, donc elle est **activée** : **S19-09 est levé.** Les 18 fonctions « exécutables par `authenticated` » se contrôlent toutes elles-mêmes et ont été revues.
- **Nouvelle fonction non revue jusqu'ici, `set_my_also_plays` :** vérifiée, OK. Réservée à l'owner, elle ne touche que **sa propre** ligne. La colonne `also_plays` n'est pas modifiable directement (valeur par défaut `false`, NOT NULL), et un owner qui joue est exclu de la lecture du bien-être.
- **Infrastructure :**
  - **Bot Discord : les 3 secrets sont maintenant présents** (`DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, noms seulement), et un POST non signé reçoit toujours 401. Le blocage du 19/11 est levé.
  - **Proxy Riot** (version du 20/11 à 06:07) : `RIOT_API_KEY` présent. **R2 : cycle de vie de 90 jours actif, et accès public `r2.dev` désactivé** (vérifié).
- **Web :** la web app est maintenant sur `https://app.asc3nd.app` (l'ancienne adresse `workers.dev` redirige en 301). CSP, HSTS et `X-Frame-Options` y sont servis, avec l'hôte des détourages dans `img-src`. Préflight CORS testé sur les fonctions serveur : `app.asc3nd.app` est accepté par `verify-member-puuid` et `redeem-invite`, `asc3nd.app` (le site) par `redeem-invite` seulement, et une origine tierce reçoit 403. C'est conforme.
- **Restent ouverts, en basse priorité :**
  - S19-17 résiduel : la lecture des données d'équipe n'est pas restreinte au groupe d'origine.
  - Le droit `TRUNCATE` par défaut pour `authenticated`, hors de portée de PostgREST.
  - S19-01 (Electron 33) et S19-02 (signature, reportée à environ 300 utilisateurs, décision de l'utilisateur) restent hors de cette release.

### Revue d'après déploiement — 19/11/2026, vers 17:05 (lecture seule)
**Verdict : la production correspond à ce qui a été revu. Un problème bloquant pour le bot Discord, qui n'est pas une régression.**

**Base (migrations 20261119165228 à 20261119165525, c'est-à-dire de 200000 à 270000 en local ; la 280000, rôles staff, n'est pas appliquée, comme prévu) :**
- Suppression de compte : **0** clé étrangère `NO ACTION` vers `auth.users`, `groups.created_by` en `SET NULL`, trigger `hand_over_groups_before_delete` présent. `hand_over_groups_of` contient bien la condition « autre owner » et le capitaine, et n'est pas exécutable par `authenticated`. Seuls `group_invites`, `access_invites` et `discord_guild_link_codes` restent en `CASCADE` sur l'auteur, comme prévu.
- La politique `micro_verdicts_delete_orphaned` (`coach_id is null and is_group_staff`) est en place.
- **Bien-être :** les 4 politiques prévues (INSERT conditionné au consentement), `set_wellbeing_consent` et `unlink_discord_guild` non exécutables par `anon`. Sur `wellbeing_consent_events`, `authenticated` n'a ni INSERT, ni UPDATE, ni DELETE. Il garde en revanche `TRUNCATE`, `REFERENCES` et `TRIGGER`, droits par défaut de Supabase. Ils sont inaccessibles par PostgREST, mais je recommande un `revoke truncate` par prudence, pour tout le schéma (basse).
- **puuid :** `puuid` et `puuid_status` non modifiables par `authenticated`, index unique `group_members_group_puuid_uniq` et trigger `group_members_riot_id_resets_puuid` présents.
- **S19-17 :** la branche « équipe » de `can_read_player_table` exige le rôle principal staff **et** `share_team is true`. `team_custom_games` a la RLS active, avec lecture pour les membres et écriture pour le staff.
- **Codes d'invitation :** `private.random_code` utilise `extensions.gen_random_bytes`, avec un tirage sans biais (rejet au-delà de 248 = 31×8). Il n'est pas exécutable par `anon`. Longueurs de 12 (accès) et 10 (groupe).
- **Advisors de sécurité :** **aucun nouveau constat.** `set_wellbeing_consent` et `unlink_discord_guild` apparaissent dans « exécutable par authenticated », ce qui est voulu, puisqu'elles se contrôlent elles-mêmes. S19-07 est inchangé, puisque la 280000 qui retire les `run_*` n'est pas appliquée. Il reste en plus `run_review_pending_check`, les deux fonctions de trigger, et `set_captain` et `set_weekly_load_threshold` pour `anon`.

**Fonctions serveur :**
- `verify-member-puuid` v1, `redeem-invite` v3 et `team-report` v3 sont actives, toutes en `verify_jwt = false` avec authentification interne.
- Les tests de fumée visibles dans les journaux sont conformes : 403 pour une origine non autorisée, 415 sans JSON, 400 sur des entrées invalides, 401 sans jeton, OPTIONS 204 pour l'origine autorisée.
- **`cf-connecting-ip` est présent sur 8 requêtes sur 8** (attributs des journaux), et l'avertissement « no cf-connecting-ip » n'apparaît pas. La limite par IP fonctionne donc.

**Web app :** CSP, HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` et `Permissions-Policy` servis en ligne.

**Secrets :**
- Proxy Riot : `RIOT_API_KEY` est présent. Pas de `SUPABASE_JWT_SECRET`, donc la vérification se fait par JWKS, ce qui est normal. La phase 1 du proxy n'est pas encore déployée, donc la vérification de R2 est reportée.
- Supabase : les noms des secrets des fonctions ne sont **pas lisibles** avec mes outils. Le Back-end doit vérifier `RIOT_PROXY_URL` avec `supabase secrets list` (noms seulement). Sans lui, `verify-member-puuid` répond 500 `proxy_not_configured`. `WEB_APP_ORIGINS` et `INVITE_ALLOWED_ORIGINS` ont des valeurs par défaut correctes.
- **Bot Discord : bloquant (fonctionnel).** La version déployée `9f0e4bae` **n'a aucun secret** : seule `SUPABASE_URL` est liée. `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN` et `SUPABASE_SERVICE_ROLE_KEY` manquent. La version précédente `f9312e8b` (18/11) n'en avait pas non plus : **le bot n'a jamais été configuré en production**. Côté sécurité, il **échoue fermé** : un POST non signé reçoit 401, testé. Côté fonctionnement, toutes les commandes et le cron échouent.
  - **À faire par l'utilisateur**, puisque les valeurs sont des secrets : `wrangler secret put` pour les 3 secrets, dans `cloudflare/discord-bot`, **puis** réenregistrer les commandes.
  - La clé service_role ne doit être posée **que** comme secret du worker, jamais dans `wrangler.toml`.

**« Leaked password protection » désactivée — avis :** à activer, en priorité basse à moyenne. L'app propose un mot de passe facultatif, en plus de la connexion par code e-mail. La règle actuelle, `isAcceptablePassword` (longueur, une lettre et un chiffre), laisse passer des mots de passe connus des fuites, comme « azerty123 ». La vérification contre HaveIBeenPwned (k-anonymat : seuls 5 caractères du hash partent) les refuse sans coût pour l'utilisateur. Réglage : Authentication → Policies → Password. **À vérifier :** Supabase réserve cette option aux offres payantes. Si le projet est en offre gratuite, la compenser par une longueur minimale de 10 et une liste locale des mots de passe les plus courants dans `isAcceptablePassword` (Back-end).

### Revues de livraisons

#### beta.20 — revue groupée (21/11, arbre non commité, lecture seule) : **non bloquant, 2 correctifs de textes légaux avant de publier le site**
*`docs/DECISIONS.md` du 20 et du 21/11 relu.*
1. **YouTube :** déjà revu (section suivante), et rien n'a changé depuis. Le secret n'est jamais journalisé, il n'y a pas de repli en clair, la file d'envoi est vidée quand on désactive ou se déconnecte, et `youtube:upload-clip` passe par `isMediaPathAllowed`.
2. **Politique de confidentialité du site (non déployée) :** le § 4 bis (une seule autorisation, l'upload automatique, ce qui est gardé et où), le § 6 (conditions et règles de Google, cache R2) et le § 8 (révocation) correspondent au code.
   - **Manque 1 :** la phrase sur **la voix de tiers** dans les parties publiées automatiquement, avec le micro activé par défaut et le vocal capté. C'est ma remarque moyenne du lot YouTube : à ajouter au § 4 bis et aux conditions d'utilisation, à côté de la phrase sur les réunions.
   - **Manque 2 :** **litterbox.catbox.moe** n'est cité nulle part (voir le point 3).
3. **Clips :**
   - **`clip:delete`** ne supprime que des fichiers situés **dans** les dossiers d'enregistrement de l'utilisateur ou dans le dossier de l'enregistrement d'origine (`isInsideDirs`, qui normalise le chemin). Un chemin enregistré ailleurs est ignoré, et l'identifiant est validé par zod. OK.
   - **Lien temporaire (`share:upload-temp`)** : extension vidéo, existence du fichier et `isMediaPathAllowed` sont vérifiés, la durée est limitée à 1, 12, 24 ou 72 h, et l'URL renvoyée doit être en `https`. Mais **le clip est envoyé à un hébergeur tiers anonyme** : il devient lisible par **quiconque a le lien**, jusqu'à 72 h, et **il ne peut pas être supprimé avant l'échéance**. **Correctifs :**
     - ajouter catbox/litterbox au § 6 de la politique (destinataires), avec ce qu'il advient du fichier ;
     - afficher un avertissement d'une ligne dans l'app au moment de créer le lien (« lien public, actif jusqu'à X h, impossible à retirer avant »).
   - **Discord en un clic :** il passe par `share:send-file-to-discord`, qui exige une URL de webhook validée (`discordWebhookUrl`) et un fichier autorisé. OK.
4. **Nouvelles tables et IPC :**
   - `UserPreference` est synchronisée, avec `userId` réécrit en local et une clé naturelle `(userId, key)`. Elle n'est **pas** dans les tables lisibles par d'autres membres (`can_read_player_table`), donc elle reste privée.
   - `prefs:set-player-filters` est validé par zod.
   - `mistake:retag`, `mistake:dismiss-detected` et `mistake:undo-correction` passent tous par zod : identifiants, `reason` dans une liste fermée, `note` limitée à `CORRECTION_NOTE_MAX`, `strict()`.
   - Micro-review : `customLabel` de 60 caractères, `reason` en regex, `note` et `myReasons` de 1 000 au plus.
   - Objectifs personnalisés : un tableau validé par zod, avec un nombre maximum.
   - Review courte : `game:mark-short-review`, avec un id et une source dans une liste fermée.
   - La migration Prisma `20261121010000` n'a pas de point-virgule dans ses commentaires. OK.
5. **`site/worker.ts` :** le fichier de vérification Google n'est servi **qu'à ce chemin exact**, avec un contenu fixe et sans autre logique. C'est sans risque. Il ne reçoit pas les en-têtes de sécurité du site, ce qui est sans enjeu pour un texte statique. Le site répond bien en 200.

#### Lot YouTube : client « Desktop app » + PKCE et upload automatique (21/11, non commité, lecture seule) : **OK, 1 remarque moyenne (vie privée) et 2 basses**
*`docs/DECISIONS.md` du 21/11 relu : client « Desktop app » et secret livré dans le build (remplace l'option A), upload automatique au choix du joueur, lancement de la vérification Google. La revue s'y conforme.*
- **Identifiants au build :** seules `MAIN_VITE_GOOGLE_CLIENT_ID` et `_SECRET` sont nouvellement inlinées. Vérifié : le code ne lit `import.meta.env` que propriété par propriété (`SUPABASE_URL`, `ANON_KEY`, `RIOT_PROXY_URL`, `WEB_URL`, `GOOGLE_CLIENT_ID` et `_SECRET`), jamais l'objet entier. La clé OpenAI encore présente dans `.env` **n'est donc pas embarquée**. `release.ps1` n'affiche que « on » ou les **noms** manquants, et l'erreur devient `YOUTUBE_UNAVAILABLE`, sans nom de variable. Pour un client « Desktop app », le secret n'est pas confidentiel pour Google, et PKCE et `state` sont en place : c'est conforme à la décision.
  - **Règle de revue mise à jour :** la recherche de secrets dans `out/` et `app.asar` doit maintenant **tolérer `GOCSPX-`** (attendu) et continuer à refuser `sk-`, `RGAPI-`, `ghp_` et `github_pat_`.
- **Écarts de la revue précédente :** tous levés.
  - le repli en clair des jetons est supprimé (`ENCRYPTION_UNAVAILABLE`) et un ancien fichier `.plain` est effacé sans être lu ;
  - les textes décrivent maintenant les trois envois et l'endroit où chaque lien est gardé ;
  - le § 2.2 ajoute l'accord des participants à une réunion.
- **Upload automatique :**
  - désactivé par défaut, non répertorié par défaut ;
  - la file ne contient que des identifiants et est relue de façon stricte (`parseQueue`), avec une écriture atomique (`.tmp` puis `rename`) ;
  - un envoi à la fois, avec revérification de l'URL déjà présente, donc pas de double envoi ;
  - `isMediaPathAllowed` est appliqué à chaque fichier ;
  - désactiver ou se déconnecter coupe l'envoi en cours (`AbortController`) et vide la file ;
  - les réunions ne sont jamais envoyées automatiquement ;
  - le quota est respecté (attente de la remise à zéro du Pacifique) avec un backoff plafonné. C'est conforme.
- **Remarque moyenne (vie privée) : le son des parties enregistrées.** Le micro est **activé par défaut** depuis le 19/11, et la capture peut inclure le son du bureau, donc la voix des coéquipiers sur Discord. Avec l'upload automatique, **chaque partie part sans relecture**, éventuellement en **public**. La voix de tiers peut donc être publiée sans leur accord.
  - **Correctifs proposés :**
    1. à l'activation, un avertissement clair : « tes parties partent avec leur son, ta voix et celle de ton vocal si elles sont captées » ;
    2. si le joueur choisit **public**, une confirmation supplémentaire ;
    3. une option « envoyer sans le son du micro » ou « sans audio », si c'est faisable (Front-end et Back-end).
  - Côté textes : ajouter aux conditions d'utilisation (§ 2.2) la même phrase que pour les réunions : le joueur est responsable des voix d'autres personnes présentes dans ses parties publiées.
- **Remarques basses :**
  1. Le réglage est une **UserPreference synchronisée** : l'activer sur un PC l'active sur tous les PC du compte, y compris pour les parties enregistrées ailleurs. À dire dans l'écran des réglages (« s'applique à tous tes PC »), ou à garder local.
  2. Le client OAuth étant public, n'importe qui peut s'en servir **avec ton quota** YouTube. Risque accepté par la décision ; à surveiller dans la console Google, dont les alertes de quota sont gratuites.

#### `docs/prod/GOOGLE_YOUTUBE_VERIFICATION.md` § 2 et § 3 face au code (21/11, lecture seule) : **4 écarts, dont 2 bloquants pour la vérification Google**
**Conforme au code :**
- scope unique `youtube.upload` (`YOUTUBE_SCOPE`) ;
- PKCE `S256` avec `state` vérifié au retour ;
- révocation `oauth2.googleapis.com/revoke` à la déconnexion, puis effacement des jetons ;
- aucune lecture de la chaîne (`channelName = null`) ;
- envoi direct du PC vers YouTube, `unlisted` par défaut ;
- seuls des fichiers sous les dossiers autorisés peuvent être envoyés (`isMediaPathAllowed`).

**Écarts :**
1. **Bloquant : la fonction est désactivée dans l'app installée.** `youtubeUploadAvailable()` renvoie `!app.isPackaged && …` (décision « option A » du 19/11 : pas de secret OAuth dans un build). Les § 3.1 à 3.5 décrivent une fonction **publique** que les testeurs de Google ne pourront pas utiliser. Il faut d'abord trancher **comment** l'activer, ce qui est une décision de l'utilisateur :
   - soit un client OAuth Google de type « Application de bureau », pour lequel Google considère le secret comme non confidentiel quand PKCE est en place (c'est le cas maintenant), ce qui revient à revoir l'option A ;
   - soit l'échange de jetons par une Edge Function.
   Tant que ce n'est pas tranché, la demande de vérification n'a pas d'objet.
2. **Bloquant : « rien côté serveur » et « seulement l'adresse du clip, sur le PC » sont faux.** Il existe **3** chemins d'envoi, et non un seul :
   - `youtube:upload-clip` : l'URL est gardée sur `Clip`, qui est local et non synchronisé. C'est conforme au texte ;
   - `youtube:upload` depuis `RecordPlayerPage` : la **partie entière** est envoyée, pas un clip de 2 min au plus, et l'URL est enregistrée sur `Recording.youtubeUrl`. Or `Recording` est **synchronisé** (`SYNC_TABLES`, seuls `filePath` et `thumbnailPath` restent locaux) : l'URL part donc dans `sync_records` et devient lisible par le staff quand les reviews sont partagées ;
   - `youtube:upload` depuis `ReviewRecorder` (session d'équipe) : l'URL va dans **`team_session_reviews.youtube_url`, dans le cloud**, et elle est visible de tout le groupe. Cette vidéo de réunion contient aussi **la voix et l'image d'autres membres**.
   Il faut donc soit corriger le code (ne garder les URL qu'en local et ne pas les synchroniser), soit **corriger les textes**. Les textes justes sont proposés ci-dessous.
3. **Jetons chiffrés : pas toujours.** Si `safeStorage` n'est pas disponible, les jetons sont écrits **en clair** (`youtube-tokens.json.plain`). **Correctif recommandé :** supprimer ce repli et refuser de connecter YouTube avec un message clair. Sinon, ajouter au texte « chiffrée quand Windows le permet ».
4. **§ 3.1 « clips de 2 minutes au plus, un clip à la fois » :** c'est inexact tant que l'envoi de la partie entière et celui de la réunion d'équipe existent. Il faut décrire les trois usages, ou retirer les deux autres.

**Textes corrigés si les trois envois sont gardés tels quels** (à reporter dans le § 2.1 et le § 3.3 et 3.4, FR et EN) :
- FR : « Ascend garde l'adresse de la vidéo publiée. Pour un clip, elle reste sur votre PC. Pour la vidéo d'une partie, elle est synchronisée avec votre compte Ascend et visible du staff de vos groupes si vous partagez vos reviews. Pour l'enregistrement d'une réunion d'équipe, elle est visible des membres du groupe. Ascend ne garde aucune autre donnée YouTube. »
- EN : « Ascend keeps the link of the published video. For a clip, it stays on your PC. For a full game video, it is synced with your Ascend account and visible to your groups' staff if you share your reviews. For a team meeting recording, it is visible to the group's members. Ascend stores no other YouTube data. »
- § 3.3 et 3.4 : remplacer « No YouTube data is stored on Ascend servers » par « Only the uploaded video's link is stored, as described in the privacy policy; no other YouTube data is stored on Ascend servers ». Remplacer aussi « Ascend servers never hold YouTube data » par la même précision.
- **Réunions d'équipe :** ajouter que la personne qui publie doit avoir l'accord des participants, enregistrés en voix et en image (§ 2.2, conditions d'utilisation).

#### beta.19 — lot de performances (`docs/audits/AUDIT_PERF.md`, gains 0 à 4, 6, 7 et 9 ; arbre non commité, lecture seule) : **non bloquant, 1 correctif bas**
1. **`perfLog.ts` :** inactif sauf si `NEXUSMIND_PERF_LOG=1` (`perfLogEnabled`). Il écrit dans `userData/logs/perf.log` : **le nom du canal IPC seulement** (aucun argument), et pour le réseau un **libellé** tiré de `labelForUrl`.
   - Supabase : 3 ou 4 segments, du genre `/rest/v1/<table>`, `/functions/v1/<nom>`, `/storage/v1/object/<bucket>`. Le jeton de `team-report` et le chemin `<uid>/…` du stockage sont coupés.
   - Riot : `:id`, `:match`, `:name` et `:tag` remplacent le puuid, le matchId et le Riot ID.
   - Les autres hôtes : l'hôte seul.
   - **La query n'est jamais écrite** (seul `pathname` est utilisé), et aucun en-tête ni jeton non plus. C'est conforme.
   - **Correctif (bas) :** `decodeURIComponent(segments[i])` peut lever une exception sur un `%` mal formé. Comme `labelForUrl` est appelé **avant** `baseFetch`, l'appel réseau échouerait alors quand le journal est actif. Il faut entourer ce décodage d'un `try`, en gardant le segment brut, ou appeler `labelForUrl` dans un `try` (Back-end).
2. **Cache du rendu (`queryCache` et `dropCachedData`) :** il est entièrement vidé quand le profil local **ou** le compte cloud change (`scopeChanged`, sans effet au premier chargement). Les clés sont séparées par utilisateur et par groupe. Un autre profil ou un autre compte ne peut pas voir ces données : c'est conforme.
3. **`collabPersist.ts` :** il enregistre dans le `localStorage` la liste des groupes **avec leurs membres** (noms, Riot ID, rôles), **rattachée à l'uid** : `savedGroupsFor` ne la rend qu'au même uid. Elle est effacée à la déconnexion, au changement de compte et quand le cloud est absent (`useCollab.ts`). Le contenu est **acceptable** : ce sont les données déjà affichées, sans jeton ni bien-être. À noter : sur un navigateur partagé, cette liste reste jusqu'à la déconnexion, comme la session Supabase elle-même.
4. **`collab:bootstrap` :** validé par zod (sans argument). Il ne renvoie que `{ status (configured, user, riotMode, lastBackupAt), groups }`, soit **exactement** l'équivalent de `cloudStatus` et `listMyGroups`, sans rien de plus. Une panne d'authentification renvoie `AUTH_UNREACHABLE`, sans passer pour une déconnexion.
5. **`matchIdsCache.ts` :** `userData/match-ids-cache.json`, avec des clés par puuid et des listes d'identifiants de matchs. Ce sont des identifiants Riot publics, stockés localement, sans jeton. Acceptable. **`backupRotationCore.ts` :** il ne supprime que des noms lus par `readdirSync` **dans** `<db>/backups` (pas de séparateur possible), qui correspondent à `^nexusmind-.+\.db(\.gz)?$`. Les fichiers `-keep` sont **exclus** (`.db` et `.db.gz`), et le plus récent de chaque type n'est jamais compressé. La copie manuelle de `D:\Nexusmind\backups-manuels` (décision du 20/11) est hors de portée. C'est conforme.
6. **`staffDashboardCore.ts` :** la sélection est limitée à `user_id`, `table_name` et à des champs `data->x` **constants** (`DASHBOARD_FIELD_NAMES`), au lieu de la colonne `data` entière. C'est une réduction de ce qui transite. La RLS est inchangée, et aucune migration n'est jointe à ce lot.

#### beta.15 (suite) — Realtime (`20261120140000_realtime_publication`), `realtimeCore`, hub desktop, correctifs demandés (20/11, lecture seule) : **OK, 2 remarques basses**
- **Publication :** les 6 tables (`notifications`, `team_sessions`, `calendar_events`, `calendar_event_responses`, `announcements`, `team_session_reviews`) sont ajoutées à `supabase_realtime` de façon idempotente. Vérifié en production : aucune n'est encore publiée, et toutes sont en `REPLICA IDENTITY DEFAULT`, donc l'ancien contenu d'une ligne n'est **pas** diffusé. **Rollback :** chaque table est retirée de la publication, de façon idempotente. OK.
- **Isolement entre utilisateurs et entre groupes :**
  - Les `postgres_changes` de Supabase appliquent **la RLS de SELECT de chaque table** avec le JWT de l'abonné. Un client ne reçoit donc que les lignes qu'il pourrait lire. Même un client modifié qui s'abonnerait à `group:<autre groupe>` ne recevrait rien de ce groupe.
  - Les filtres de canal (`user_id=eq.<uid>` pour les notifications, `group_id=eq.<gid>` pour les groupes) sont une économie de bande passante **en plus** de la RLS, pas la protection elle-même. Les identifiants sont vérifiés par `SAFE_ID`.
  - **Seuls INSERT et UPDATE sont écoutés.** Les DELETE, que la RLS ne filtre pas, sont exclus comme il le faut. Le hub n'écoute ni `broadcast` ni `presence`, donc un message injecté sur un canal public est ignoré.
- **Correctifs demandés :**
  - `account:regions` et `account:set-region-mode` passent maintenant par `validatedHandle` : options `strict()`, schémas d'identifiant de compte et de mode de région. **Levé.**
  - Le rattrapage passe tout entier par `withRiotPriority('background', …)`, et `riotTransport` envoie `x-nxm-priority: background`. **Levé.**
- **Remarques (basses) :**
  1. **Rollback de la carte de membre écrasé :** `supabase/rollback/20261120140000_rollback.sql` contient maintenant le rollback **Realtime**. Celui de `member_card_champion` (migration renommée `20261120080011`) **n'existe plus**. Il faut le recréer sous `supabase/rollback/20261120080011_rollback.sql` : retrait du droit, de la contrainte et des deux colonnes (Back-end).
  2. **Canaux publics :** dans les réglages Realtime du projet, activer « canaux privés seulement » (Realtime Authorization) **si** aucun écran n'utilise de broadcast. C'est une défense en profondeur, sans effet sur les `postgres_changes`. Une ligne de `team_session_reviews` peut contenir une longue transcription : surveiller la taille des messages (fonctionnel).

#### beta.15 — proxy (`region/by-game`), log du client LoL, région des comptes, rattrapage des parties (20/11, lecture seule) : **OK, 2 remarques basses**
*Registre `docs/DECISIONS.md` relu (lot de scalabilité). Rien de contraire.*
- **Proxy :** une seule route est ajoutée, `^/riot/account/v1/region/by-game/lol/by-puuid/{ID}$` : jeu fixé à `lol`, identifiant en regex stricte, GET seulement, avec un libellé fixe pour les métriques. Elle n'a **aucune règle de paramètres**, donc toute requête avec query est refusée (400). L'authentification, la limite par compte et le budget global restent inchangés. Le déploiement est sans risque, mais reste un déploiement en production, donc soumis à l'accord de l'utilisateur.
- **Log du client LoL (`gameLog`) :**
  - Il lit les dossiers déclarés dans `C:/ProgramData/Riot Games/RiotClientInstalls.json` (clés contenant « league of legends ») et `C:/Riot Games/League of Legends`, sous `Logs/GameLogs`.
  - Il ne retient que les dossiers nommés `AAAA-MM-JJTHH-MM-SS`, et ne lit que les **64 premiers Ko** d'un fichier `*_r3dlog.txt`, sans rien exécuter ni écrire.
  - **Pas d'injection possible :** la plateforme passe par une liste blanche (`normalizePlatform`) et l'identifiant de partie par `\d{5,15}`. Le `matchId` obtenu est revérifié par la regex du proxy.
- **`setAccountRegionMode` :** la région n'est acceptée que si elle vaut `auto` ou figure dans la liste blanche `PLATFORMS`, sinon `BAD_REGION`. Le compte doit être **l'un des siens** (`ownAccounts()`), sinon `NOT_FOUND`. ⚠️ Contrairement à ce qu'annonçait le Chief, **ce n'est pas du zod** : `account:regions` et `account:set-region-mode` sont des `ipcMain.handle` bruts. La validation faite dans le code est suffisante, mais il vaudrait mieux les passer en `validatedHandle`, par cohérence avec S19-11.
- **`gameCatchUp` :**
  - Il ne traite que l'utilisateur **actif** et **ses** comptes liés. Une partie n'est importée que si l'un de **ces** puuid y figure (`pickCatchUpMatches`, puis `extractPlayerStats(data, pick.puuid)`) : **pas de fuite d'un compte à l'autre**.
  - Les appels sont bornés : 20 identifiants par compte, 30 logs au plus, sur une fenêtre de `CATCH_UP_DAYS`. Les parties déjà connues ou en cache local sont ignorées, et un seul rattrapage tourne à la fois (`running`).
- **Remarques (basses) :**
  1. **Pointe d'appels Riot au rattrapage :** avec 3 comptes, on peut atteindre environ 90 lectures de matchs d'un coup. Le cache R2 du proxy et la limite de 20 par minute les bornent, mais elles passent en priorité **interactive**, donc dans la réserve de tout le monde. **Suggestion :** envoyer `x-nxm-priority: background` pour le rattrapage, ou espacer les appels (Back-end).
  2. **Passer `account:*` en `validatedHandle`** (voir plus haut).

#### beta.14 — relances de réponse, DM du bot, dossiers publiés, LFT solo, API Organisation (20/11, lecture seule) : **OK, 2 remarques basses**
*Registre `docs/DECISIONS.md` relu : dashboard « Organisation » du manager validé, objectif d'une app scalable, Supabase Pro conservé.*
- **`remind_event_responses` :**
  - definer avec `search_path` vide, rien pour `anon`. Elle exige `can_edit_calendar` sur le groupe **de l'événement**, et un événement à venir.
  - Les destinataires sont pris **uniquement parmi les membres de ce groupe**. La liste `p_user_ids` n'est qu'un filtre posé **en plus** de cette contrainte : passer l'uuid de quelqu'un d'un autre groupe ne lui envoie rien.
  - Elle exclut ceux qui ont déjà répondu et l'appelant lui-même, applique un délai de **6 h** par personne et par événement, et plafonne à **50 personnes**.
  - `event_response_reminders` est en RLS, lisible seulement par les éditeurs du calendrier du groupe, sans aucune écriture directe.
  - **Le rollback** supprime la fonction, la table et les notifications de ce type, puis remet la liste précédente. OK.
  - **Un membre ne peut ni relancer un autre groupe, ni lire ses données.**
- **DM `event_response_reminder` :** il est ajouté à `DIRECT_MESSAGE_TYPES`, dans le même circuit que les autres DM : chaque destinataire ne reçoit que sa notification, une seule fois. Le texte ne contient que le titre et l'heure de l'événement, sans donnée d'un tiers.
- **`listPublishedDossiers` :** filtrée sur `group_id` **et** `status = 'published'`, en plus de la RLS de `opponent_dossiers` (brouillon visible du staff seulement). Un joueur ne voit donc que les dossiers **publiés de son groupe**, et même le staff n'y reçoit pas les brouillons. Les lectures annexes (scouting, auteurs, parties) sont toutes filtrées sur ce même `group_id`. L'IPC est validé par zod (uuid).
- **`lft:my-solo` :** il ne lit que l'utilisateur local **actif** et son propre puuid. Le rang est demandé via le proxy, sur un endpoint de la liste blanche, avec la limite par compte. `force` passe outre le cache local, mais reste borné par cette limite (20 par minute). L'IPC est validé par zod.
- **`organisationWeb.ts` et `myTeam` :** ils utilisent le même cœur que le desktop, sous la RLS, sans clé service.
- **Remarques (basses) :**
  1. **Titre d'événement relayé tel quel par le bot en DM.** Un éditeur du calendrier (capitaine compris) peut y mettre un lien, que le bot d'Ascend enverra en message privé à toute l'équipe. Cela peut servir à du hameçonnage, avec la confiance qu'on accorde au bot. **Correctif :** neutraliser les liens et la mise en forme du titre dans `directMessageText` (balises de code ou échappement), et envoyer avec `allowed_mentions: { parse: [] }`.
  2. **Plafond de 50 appliqué avant le délai :** s'il y a plus de 50 non-répondants et que les 50 premiers ont déjà été relancés, les suivants ne le sont jamais. C'est fonctionnel, sans enjeu de sécurité (trier par `sent_at nulls first`).

#### beta.13 — `170000_team_session_prep`, `180000_team_sessions_hardening`, API de préparation et « Mon équipe », médias, dispos (20/11, lecture seule) : **OK, 4 remarques basses**
*Registre `docs/DECISIONS.md` relu : « l'analyste peut fixer les objectifs de session » et « préparer les sessions à l'avance » sont bien respectés.*
- **170000 :**
  - `can_prepare_session` exige une session **`scheduled`** et que l'appelant soit gestionnaire **ou** staff, analyste compris, comme décidé. Elle est en definer avec `search_path` vide, et rien n'est accordé à `anon`.
  - Les 3 nouvelles tables ont la RLS : lecture pour les membres du groupe de la session, écriture par `can_prepare_session`. Pour les objectifs individuels, le `player_id` doit **être membre de ce groupe** : un seul cible ne peut pas venir d'un autre groupe.
  - Les longueurs et cardinalités sont bornées : 2 objectifs, une note de 140 caractères, un message de 280, 5 picks ou bans, des notes de 4 000.
  - **Le rollback** remet la politique d'origine et supprime les 3 tables. Les préparations sont alors perdues, ce qui est attendu.
- **180000 :**
  - L'UPDATE de `team_sessions` est limité à `status`, `responsible_user_ids`, `queue_filter`, `started_at` et `ended_at`. Ma remarque 2 de la revue précédente est **levée**.
  - Le trigger `recording_file_name_only` ne garde que le nom de fichier, à l'insertion comme à la mise à jour, et les lignes existantes sont nettoyées. Ma remarque 3 est **levée**.
- **API :**
  - Les IPC `session-prep:*` et `my-team:*` sont tous validés par zod (uuid, tailles maximales, `max(200)` et `max(100)` sur les listes).
  - Les fonctions `myTeam*` sont filtrées par `uid` et les groupes de l'utilisateur, sous la RLS. `sessionPrep*` passe par la RLS et la RPC `can_prepare_team_session`.
  - Le web reprend le même cœur.
- **`resolveMediaFile` :** un nom contenant un séparateur n'est rendu complet que si `isMediaPathAllowed` l'accepte, sinon seul le nom du fichier est gardé. Un nom simple n'est cherché **que dans les dossiers autorisés** (`join(root, name)`), et `.` et `..` ne sont pas joints. Le lecteur `nxm:` revérifie l'extension et le dossier. Il n'y a pas de traversée de dossiers à partir d'un nom venu du cloud.
- **`availability:set-rule` :** validé par zod (jour 0 à 6, heures). `user_id` prend `auth.uid()` par défaut, vérifié en production. Pas d'écriture pour le compte d'un autre via cette API.
- **Remarques (basses, sans bloquer) :**
  1. **`attachSharedDraft`** copie un `team_drafts` lisible par l'appelant sans vérifier qu'il appartient **au même groupe** que la session. Un staff membre de deux groupes peut ainsi copier une draft du groupe B dans une session du groupe A, et la rendre visible des membres de A. **Correctif :** comparer `team_drafts.group_id` au groupe de la session, ou faire vérifier ce point par la base.
  2. **Politiques `availability_rules_write` et `availability_exceptions_write`** (antérieures à cette version) : `user_id = auth.uid() OR can_edit_calendar(group_id)` **ne vérifie pas que l'auteur est membre du groupe**. Un utilisateur connecté peut donc créer ses propres dispos dans un groupe dont il ne fait pas partie, ce qui pollue le planning. Cela ne donne aucun accès en lecture. **Correctif :** ajouter `private.group_role(group_id) is not null` au `with check` (migration de production, sur accord).
  3. Les éléments de `kpi_ids` et le contenu de chaque pick ou ban (JSON) ne sont pas bornés en taille. Seul le staff peut écrire, donc le risque est un simple abus de stockage. Suggestion : un `check` sur la longueur des éléments.
  4. **Rollback de la 180000 :** `grant update on team_sessions to anon, authenticated` rouvre aussi l'UPDATE au niveau de la table pour **`anon`**. La RLS le bloque, mais il vaut mieux limiter ce rollback à `authenticated`.

#### `20261120150000_team_session_objective_results` et `20261120160000_team_session_auto_lifecycle`, rollbacks et API de l'historique (20/11, lecture seule) : **OK, 3 remarques basses**
- **Verdicts des objectifs :**
  - Table en RLS, lecture réservée aux membres du groupe de la session. **Aucune écriture directe** (`revoke all`, puis seulement `grant select`).
  - L'écriture passe par la RPC `set_team_session_objective_result` : definer, `search_path` vide, `can_manage_session` sur le groupe **de la session**, et la partie doit appartenir **à cette session**. Rien pour `anon`.
  - `unique nulls not distinct` est pris en charge par la production, en PostgreSQL 17.6.
- **Cycle de vie automatique :**
  - Toutes les nouvelles fonctions (`run_team_session_lifecycle`, triggers, `team_session_is_empty`) sont en definer avec `search_path` vide, et leur exécution est **retirée à `public`, `anon` et `authenticated`**. Le job `pg_cron` s'exécute en `postgres` et n'est pas appelable par l'API.
  - Chaque mise à jour est **jointe sur `calendar_event_id`**. Le responsable est choisi parmi les membres **du groupe de la session** : soit le créateur de l'événement s'il est encore membre, soit les owners. Il n'y a **pas de fuite entre groupes**.
  - Une session détachée garde son `group_id`, et `team_session_group()` lit `team_sessions.group_id`. La RLS de toutes les tables de session continue donc de s'appliquer.
- **API de l'historique :** les IPC sont validés par zod (uuid, filtres, `objectiveId`, booléen nullable). Les lectures sont toutes filtrées par `group_id`, `session_id` ou `event_id` et passent par la RLS. Le web utilise le même cœur, et aucune clé service n'est utilisée.
- **Remarques (basses) :**
  1. **Rollback destructif :** `delete from team_sessions where calendar_event_id is null` supprime **les sessions détachées et, en cascade, leurs parties, reviews, feedbacks et présences**. Avant de l'exécuter, faire une sauvegarde de ces tables, ou rattacher ces sessions plutôt que de les supprimer.
  2. **`team_sessions` est modifiable sur toutes ses colonnes par un gestionnaire** (politique `team_sessions_write`, UPDATE au niveau de la table). Un manager de deux groupes peut déplacer une session de l'un à l'autre en changeant `group_id`, ou réécrire les copies `event_*` d'une session détachée. C'est un problème d'intégrité, pas une fuite, et il est antérieur à cette migration. **Correctif :** un `grant update` par colonnes qui exclut `group_id`, `calendar_event_id` et `event_*` (Back-end, migration de production sur accord).
  3. **`recording_local_path`** (dans `team_session_reviews`, lu par l'historique) contient le chemin local du PC qui a enregistré, par exemple `C:\Users\<nom>\…`. Il est visible des membres du groupe. Conseil : ne garder côté cloud que le nom du fichier, ou ne pas le lire dans l'historique (Back-end, basse).
- `objective_id` n'est pas vérifié par rapport à `team_session_objectives` : c'est fonctionnel, sans enjeu de sécurité.

#### `20261120140000_member_card_champion.sql`, son rollback et l'API des cartes (20/11, lecture seule) : **OK**
- **Écriture limitée à soi :** `grant update (card_champion, card_skin_num)` donne l'accès **par colonnes**, à `authenticated` seulement. La politique existante `members_update_self_profile` limite déjà l'UPDATE à `user_id = auth.uid()` et interdit de changer de rôle. Un membre ne modifie donc que **ses** lignes, sans toucher à son rôle ni à ses droits.
- **Valeurs bornées côté serveur :** le `check` exige les deux colonnes nulles ensemble, ou un `card_champion` de 1 à 40 caractères `[A-Za-z0-9]` avec `card_skin_num` entre 0 et 999. Il n'y a donc aucun moyen d'injecter un chemin ou une URL dans `cutoutUrl()` (hôte fixe, puis `${id}_${num}.webp`).
- **Côté client :**
  - le desktop valide par zod (`championId` et une locale en `enum`) ;
  - `listCardSkins` revérifie l'identifiant, valide la version DDragon par regex et n'appelle que deux hôtes fixes (ascend-cutouts et ddragon) ;
  - `setMyCardChampion` filtre sur `user_id = uid`, en plus de la RLS ;
  - le web passe par le même cœur, avec la CSP déjà à jour.
- **Visibilité :** le champion et le skin choisis sont lisibles par les membres des groupes de l'utilisateur. C'est une donnée de présentation, sans enjeu de confidentialité.
- **Rollback :** il retire le droit, la contrainte et les deux colonnes, dans le bon ordre. Les choix de cartes sont perdus, ce qui est attendu. Les anciennes versions de l'app tolèrent l'absence des colonnes (lecture en mode dégradé).
- **Mineur :** le serveur ne vérifie pas que le skin choisi est bien hébergé. Au pire, l'image de la carte ne s'affiche pas, sans risque de sécurité.

#### Avant la prochaine mise en production (20/11) — migrations 290000, 20261120120000, 20261120130000, pool publié, détourages : **OK, 2 correctifs avant la production**
**RPC (droits et `search_path`) :**
- `set_opponent_dossier_status`, `save_match_event`, `update_match_detail` et `link_roster_member` sont toutes en `SECURITY DEFINER`, avec `search_path` vide, `auth.uid()` contrôlé et l'exécution retirée à `public` et `anon`.
- Les fonctions de trigger et les fonctions privées ont leur exécution retirée aux clients.
- Les fonctions `immutable` de validation (`is_champion_list`, `is_pick_list`, `opponent_key_of`, `match_kind_of`) ne lisent aucune table.

**Tables :**
- **`draft_log` :** lecture par les membres. Insertion par le staff avec `created_by = auth.uid()`. UPDATE limité **par colonnes**, sans `group_id` ni `match_id`. Tout est retiré à `anon`. Les contraintes bornent chaque champ JSON (5 picks, 40 caractères…).
- **`opponent_dossiers` :** le **brouillon n'est visible que du staff**, et seul un dossier `published` est lisible par les joueurs. L'insertion est forcée en `draft`. Le statut ne change **que** par la RPC (`status` et `published_at` sont hors du `grant update`). L'instantané est limité à 64 Ko.
- **`team_scouting.opgg_url` :** liste blanche d'hôtes ancrée, ce qui refuse `op.gg.evil.com`, `evil-op.gg` et `op.gg@evil.com`. La règle est vérifiée dans le `check` **et** dans la RPC.
- **`save_match_event` :**
  - Elle exige `can_edit_calendar`, donc staff, manager ou capitaine. Les participants sont filtrés sur les membres du groupe, l'événement modifié doit appartenir à `p_group`, et les adversaires sont validés (5 au maximum, rôles uniques).
  - **Élargissement de droit, à acter :** un **capitaine ou un manager peut maintenant créer et modifier des scrims**, alors que la politique `scrims_insert_staff` le réservait au staff. C'est cohérent avec « les scrims passent par le Planning ». Mais un capitaine peut aussi créer des entrées `team_scouting` et des rosters adverses (sans écraser l'existant, `v_may_overwrite`).
- **`update_match_detail` :** liste blanche des clés. `opponentRoles` ne modifie que les rosters **du scouting de ce scrim**. `draftIds` n'est pas validé en uuid, mais une valeur invalide fait échouer l'UPDATE, sans fuite possible puisque la lecture passe par la RLS.
- **`link_roster_member` :** réservé au staff. La ligne doit être une ligne **de l'équipe** (`scouting_id is null`) du même groupe, et le membre doit appartenir au groupe. Ses autres liaisons sont retirées. Le **puuid n'est copié que s'il est `verified`**.
  - **Usurpation :** un joueur ne peut **pas** se lier lui-même. `team_rosters` ne peut être écrit que par le staff, et `publishMyPool` n'écrit que sur la ligne où `user_id = auth.uid()` (politique `team_pool_write`). Le risque se limite à une erreur du staff.
  - **Réserve (basse) :** l'`ign` et le `tag_line` de la ligne sont **écrasés par le Riot ID déclaré** du membre, même quand son `puuid_status` n'est pas `verified`. Un membre qui a déclaré le Riot ID d'un autre, puis qui est lié par le staff, fait calculer les stats de la ligne sur ce compte. **Correctif :** ne réécrire l'`ign` et le `tag` que si `puuid_status = 'verified'`, et sinon garder ceux de la ligne et l'indiquer à l'interface.
- **`publishMyPool` et `poolImport` :** l'écriture est limitée à sa propre ligne (RLS), avec effacement puis réinsertion. La lecture est ouverte aux membres du groupe. Les rôles et tiers sont filtrés côté client, et les contraintes de la table s'appliquent. OK.

**Correctifs avant la production :**
1. **`timeline_summary` modifiable par tout membre (S19-13 aggravé).** La politique `team_session_games_write` (ALL) n'exige que d'être membre du groupe. Un joueur peut donc réécrire le résumé de timeline de n'importe quelle partie de session (64 Ko de JSON), ainsi que les parties elles-mêmes. Or ces analyses sont lues par le staff et par le dossier adverse : leur **intégrité** compte. **Correctif (Back-end, dans la migration 290000) :**
   - remplacer la politique par une lecture pour les membres, une INSERT pour les membres avec `reported_by = auth.uid()`, et UPDATE et DELETE pour `can_manage_session` ou l'auteur de la ligne ;
   - plus un `grant update (…)` par colonnes qui **exclut** `timeline_summary` ;
   - celui-ci passe par une RPC réservée au staff, ou par l'auteur de la partie si c'est son app qui le calcule.
2. **`link_roster_member` :** ne pas écraser l'`ign` et le `tag` avec un Riot ID non vérifié (voir la réserve ci-dessus).
- **À acter (Chief, utilisateur) :** l'élargissement des scrims au capitaine et au manager via `save_match_event`.
- **Notifications :** `dossier_published` est ajouté à la liste, et cette liste contient toutes les valeurs précédentes, y compris celles de la 280000. **Ordre d'application :** si la 290000 passe **avant** la 280000, les deux types `staff_roles_changed` et `member_staff_roles_changed` existent déjà dans la liste, ce qui est sans effet. C'est OK.

**Contre-vérification des 2 correctifs (20/11) : OK.**
1. **`team_session_games` :**
   - L'ancienne politique ALL est supprimée, et la lecture reste réservée aux membres.
   - INSERT exige `reported_by = auth.uid()` (valeur par défaut). UPDATE et DELETE sont permis à l'auteur ou à `can_manage_session`.
   - UPDATE est limité par colonnes (`status`, `match_json`, `our_team_id`, `enemy_team_name`), **sans** `timeline_summary`, `reported_by` ni `session_id`.
   - `set_team_game_timeline_summary` : definer, `search_path` vide, autorisée à l'auteur, au staff ou à `can_manage_session`, rien pour `anon`. La taille reste plafonnée à 64 Ko. **S19-13 est levé.**
2. **`link_roster_member` :** l'`ign`, le `tag` et le puuid ne sont réécrits que si `puuid_status = 'verified'`. Sinon, l'`ign` et le `tag` de la ligne sont gardés et le puuid est vidé. La fonction renvoie l'état de vérification. OK.

**Détourages (`ascend-cutouts`, `cutout-pack-hosted`) : OK.**
- Le Worker est **statique** (assets seulement, aucun code), avec 1 608 images `.webp` et un `manifest.json` qui ne contient ni chemin local ni donnée personnelle (vérifié).
- `Access-Control-Allow-Origin: *` est sans risque pour des images publiques sans authentification. `nosniff` est présent, et `not_found_handling = none` renvoie une 404 franche.
- **Fonctionnel :** penser à ajouter cet hôte à `img-src` (et `connect-src` pour le manifest) dans la CSP du rendu (`electron.vite.config.ts`) et dans `web/public/_headers`.


#### #2 — Déconnexion et reconnexion (19/11, modifs non commitées) : **OK avec réserves non bloquantes**
**Périmètre :** `src/lib/accessCore.ts` (`authTimeoutFetch`, `signOutThisDevice`, `authStorageKey`), `electron/main/cloud/supabase.ts` (`keychainStorage`, `forgetLocalSession`), `electron/main/ipc/cloud.ipc.ts`, `web/src/api.ts`, `web/src/supabase.ts`. Comportement d'auth-js 2.100.1 vérifié dans `GoTrueClient._signOut`.

**Ce qui va :**
- Avant le correctif, un logout serveur en échec (réseau coupé, 5xx, 429) laissait la session intacte, sur le disque comme dans l'interface. Maintenant elle est oubliée localement : c'est **mieux** pour la sécurité, notamment sur un PC partagé.
- La clé effacée est la bonne : celle d'auth-js, plus le `-code-verifier`. Côté web, c'est `nexusmind-web-auth` dans le `localStorage`.
- Le délai de 10 s ne s'applique qu'à `/auth/v1/`. Un refresh coupé est une erreur réessayable pour auth-js, donc pas de déconnexion intempestive.
- Le `cloud:sign-out` reste validé par zod, sans argument.
- Après `delete-account`, le serveur répond 401 ou 404, et auth-js efface donc lui-même.

**Réserves, à corriger dans une prochaine passe et sans bloquer la release :**
- **R1 — La déconnexion n'est pas durable si le fichier est verrouillé (desktop, basse-moyenne).** Si `deleteSecret` échoue (fichier verrouillé par un antivirus, droits), la suppression n'est retenue qu'en mémoire (`memory.set(key, null)`). Le fichier chiffré garde la session, refresh token compris. **Au prochain lancement, l'utilisateur est reconnecté.** **Correctif :** persister la déconnexion ailleurs (petit fichier marqueur, non secret, dans `userData`) et, au démarrage, si le marqueur existe, ignorer la session stockée, retenter `deleteSecret` puis effacer le marqueur ; retenter aussi au `before-quit`.
- **R2 — La session peut réapparaître pendant un refresh (basse).** `forgetLocally` s'exécute **après** que `signOut` a relâché le verrou d'auth-js. Si le logout a échoué alors que le serveur répond aux refresh (un 5xx ou 429 ponctuel), un refresh automatique lancé entre les deux peut réécrire une session neuve juste après l'effacement. **Correctif :** `sb.auth.stopAutoRefresh()` avant `signOut`, et `startAutoRefresh()` à la prochaine connexion (dans le processus principal, qui n'a pas d'événement de visibilité) ; puis vérifier après `forgetLocally` que `getSession()` renvoie bien `null`.
- **R3 — Un jeton reste valide côté serveur (basse, à documenter).** Le commentaire de `signOutThisDevice` dit que le jeton « expire de lui-même dans l'heure ». C'est vrai de l'**access token** (JWT, 1 h), pas du **refresh token** : la session côté serveur reste révocable et utilisable sans limite de durée, sauf réglage de durée de session (fonction Pro de Supabase). Le risque est faible tant que la seule copie est effacée, mais réel si elle avait fuité. **Correctif :**
  1. Corriger le commentaire.
  2. Garder l'access token en mémoire et retenter `POST /auth/v1/logout` (scope `local`) quand le réseau revient, tant que ce jeton n'a pas expiré.
  3. Proposer dans le compte un bouton « Se déconnecter de tous les appareils » (`scope: 'global'`), le recours en cas de PC perdu.
- **Session :** Back-end (R1, R2, R3 points 1 et 2), Front-end (R3 point 3).

#### S19-16 (#29) — Migration `20261119200000_account_deletion_keeps_groups.sql` (19/11, rien en production) : **OK sur le principe, sous condition**
**Ce qui va :**
- Les 9 colonnes `NO ACTION` sont bien toutes couvertes (`drop not null` + `set null`). `team_session_feedback.user_id` passe en `CASCADE`, puisqu'il fait partie de la clé. `groups.created_by` passe en `SET NULL`.
- Les contraintes sont retrouvées dans `pg_constraint`, et l'exécution s'arrête si ce n'est pas exactement une. Le bloc est idempotent dans l'esprit et sans risque si le schéma de production diffère.
- `private.hand_over_groups_of` et le trigger sont en `SECURITY DEFINER`, avec `search_path = ''` et `EXECUTE` retiré à `public`, `anon` et `authenticated` : ils ne sont pas appelables par l'API (le schéma `private` n'est pas exposé).
- Le trigger `BEFORE DELETE` sur `auth.users` couvre toutes les manières de supprimer un compte : la fonction, le tableau de bord, l'API admin. Il s'exécute avant la cascade de `group_members`.
- Vérifié en production en lecture seule : **aucun trigger utilisateur** sur `group_members`, `groups` ou `auth.users`, donc rien ne bloquera la mise à jour de `role` faite sans `auth.uid()`. Les politiques qui lisent `created_by` (`scrims` insert, `vod_review_*`) ne servent qu'à l'écriture par l'auteur et tolèrent NULL.

**Conditions avant la production :**
1. **Le test n'a pas tourné** : `scripts/test-account-deletion.mjs` attend que l'utilisateur accepte le téléchargement de PGlite. Il faut un résultat vert **avant** de l'appliquer. Mieux encore, en plus : appliquer la migration sur une branche Supabase de test (payante, à la décision de l'utilisateur), puis y supprimer un compte de test qui a écrit dans chacune des 9 tables et qui est owner d'un groupe.
2. **Successeur, à corriger (mineur) :** si le groupe a **déjà un autre owner**, la fonction promeut quand même un coach ou un joueur. Ajouter une condition : ne rien faire s'il existe un autre membre avec `role = 'owner'`. Et classer le **capitaine** (`is_captain`) avant les autres joueurs dans l'ordre de succession.
3. **Interface :** avant la suppression de son compte, prévenir l'owner que la propriété de ses groupes sera transmise (à qui), ou que le groupe sera supprimé s'il en est le seul membre. Session : Front-end.

**Avis demandé : les `created_by … ON DELETE CASCADE` sur les contenus de groupe.** Oui, c'est le même défaut que `groups.created_by` à plus petite échelle : quand un coach supprime son compte, **ses scrims, événements, rosters, drafts, annonces, tâches et reviews disparaissent pour toute l'équipe**. La règle que je recommande pour la migration suivante :
- **Ce qui concerne la personne supprimée → `CASCADE` (effacement, art. 17).** À garder tel quel : `group_members.user_id`, `group_sharing`, `scrim_availability`, `availability_rules` et `availability_exceptions`, `wellbeing_checkins`, `notifications`, `notification_prefs`, `dev_plans.player_id`, `assigned_objectives.player_id`, `vod_review_assignments.player_id`, `staff_notes.player_id`, `review_comments.player_id`, `micro_review_answers.player_id`, `calendar_event_attendees` et `calendar_event_responses`, `team_session_attendance.user_id`, `discord_user_links`, `discord_user_link_codes`, `announcement_dismissals`, `cloud_backups`, `sync_records`, `feedback_reports`, `app_admins`.
- **Ce que la personne a créé pour le groupe → `SET NULL` (+ `drop not null`), affiché « ancien membre ».** À passer : `scrims.created_by`, `calendar_events.created_by`, `team_rosters.created_by`, `team_scouting.created_by`, `team_drafts.created_by`, `announcements.created_by`, `tasks.created_by`, `team_codex_rules.created_by`, `vod_review_sessions.created_by`, `vod_review_comments.author_id`, `vod_review_action_items.created_by`, `review_comments.author_id`, `assigned_objectives.assigned_by`, `dev_plans.created_by`, `dev_plan_checkins.created_by`, `micro_review_verdicts.coach_id`, `trial_candidates.created_by`, `trial_evaluations.created_by`, `staff_notes.created_by`. Et surtout **`discord_guild_links.linked_by`** : en cascade, le serveur Discord de l'équipe est délié quand celui qui l'a lié s'en va.
- **Éphémère → `CASCADE` acceptable :** `group_invites.created_by`, `access_invites.created_by`, `discord_guild_link_codes.created_by`.
- **Réserve RGPD :** `SET NULL` anonymise l'**auteur**, pas le **texte**. Un commentaire peut nommer la personne. C'est acceptable si la politique le dit (§ 7 du brouillon v0.3 : « supprimées ou rendues anonymes », sur demande à exciid501@gmail.com). Le choix final entre anonymiser et supprimer revient à l'utilisateur.
- Même méthode que #29 : contraintes lues dans `pg_constraint`, et un test PGlite étendu à ces tables.

#### #38 — `group_members.puuid` (`20261119240000_member_puuid.sql`, non appliquée) : **OK pour l'écriture, réserve sur l'usurpation**
- **Écrire le puuid d'un autre : impossible.** Vérifié en production : `authenticated` n'a l'UPDATE que sur des **colonnes** (`display_name`, `profile_banner`, `profile_icon`, `riot_id`, plus `puuid` avec la migration). Il n'y a pas d'UPDATE au niveau de la table. Et la politique `members_update_self_profile` impose `user_id = auth.uid()` en `using` comme en `with check`, plus `role = private.group_role(group_id)`. Un membre ne modifie donc que **sa** ligne, sans pouvoir toucher à son rôle ni au capitanat. La regex du `check` borne la valeur.
- **Usurper un puuid : possible, comme déjà avec `riot_id`.** La valeur est déclarée par le client, et Ascend n'a aucun moyen de prouver qu'un membre possède le compte Riot (pas de RSO). Un membre peut donc publier le puuid d'un coéquipier ou d'un joueur connu. Le puuid aggrave même le cas : l'app du coach **remplace le nom affiché par le vrai Riot ID** venu de Riot (`by-puuid`), donc l'usurpateur apparaît sous le nom exact de sa victime. Il peut aussi récupérer la place, les champions et les stats d'un joueur dans l'équipe construite à partir du puuid.
- **Correctifs proposés (Back-end, dans la même migration) :**
  1. `create unique index … on group_members (group_id, puuid) where puuid is not null` : un puuid ne peut être porté que par un seul membre d'un groupe. Le premier arrivé le garde, et un conflit renvoie une erreur claire.
  2. Ne pas faire confiance au puuid fourni par le client. Le **dériver côté serveur** du `riot_id` déclaré (account-v1 `by-riot-id` via le proxy, ou une RPC ou une edge function qui l'écrit). Le puuid est alors au moins cohérent avec le Riot ID que le membre affiche, au lieu d'être une valeur libre.
  3. Côté interface : si le Riot ID renvoyé par Riot pour ce puuid diffère du `riot_id` déclaré, l'afficher avec une mention (« Riot ID mis à jour depuis Riot ») plutôt que de le remplacer en silence.
- Vrai remède, plus tard : la connexion Riot (RSO), qui prouve que le joueur possède son compte. Elle dépend de la clé de production Riot.

#### #38 (suite) — Protections contre l'usurpation (19/11, non commité, rien en production) : **OK**
**Edge Function `verify-member-puuid` :**
- **Un appelant ne peut vérifier que ses propres adhésions.** La fonction ne lit **aucun paramètre** : pas de corps, pas d'identifiant de groupe ni d'utilisateur. L'identité vient de `admin.auth.getUser(token)`. La lecture se fait sur `user_id = uid`, et l'écriture sur `group_id`, `user_id = uid` **et** `riot_id` tel qu'il a été lu. Si le Riot ID change entre-temps, l'écriture ne s'applique pas. `verify_jwt = false` est compensé par cette vérification, comme pour `delete-account`.
- La résolution passe par le proxy avec le jeton de l'appelant. La fonction ne détient aucune clé Riot, et la limite de débit par compte du proxy s'applique. Le puuid renvoyé est validé par regex avant écriture. Un 404 efface le puuid. Un conflit avec l'index unique est signalé (`conflicts`) sans être écrit. Les erreurs ne renvoient pas de détail interne.
- **Migration :** l'index unique `(group_id, puuid)` est créé, et `revoke update (puuid)` retire aux clients toute écriture de cette colonne. Le trigger `before update of riot_id` efface le puuid quand le Riot ID déclaré change, ce qui évite qu'un ancien puuid vérifié reste attaché à un nouveau nom. La mise à jour faite par la fonction, qui ne touche que `puuid`, ne déclenche pas ce trigger. `team:update-member` est maintenant validé par zod.

**Risque résiduel, accepté jusqu'à la connexion Riot (RSO) :** le puuid est désormais **cohérent** avec le Riot ID déclaré, sans valeur libre et sans faux nom affiché. Mais la **déclaration** du Riot ID reste libre : un membre peut toujours déclarer le Riot ID de quelqu'un d'autre. Avec l'index unique, il peut même **occuper la place en premier**, et le vrai joueur se retrouve alors en conflit. **Atténuation à prévoir dans l'interface (Front-end) :** montrer les conflits au staff, avec les deux membres concernés, pour que l'owner retire l'imposteur. Ce n'est pas bloquant.

**Fonctionnel (non sécurité) :** `collabCore` appelle la fonction avec `sb.functions.invoke`, et ce code est partagé avec le web. Dans un navigateur, l'appel envoie d'abord une requête OPTIONS de préflight, à laquelle la fonction répond 405, sans en-têtes CORS. Sur le web, la vérification échouera donc en silence (elle est « best effort »). Si elle doit marcher sur le web, ajouter la réponse OPTIONS et des en-têtes CORS limités à l'origine de la web app (Back-end).

#### #38 (suite 2) — CORS de `verify-member-puuid` et `puuid_status` (19/11, non commité) : **OK**
- **CORS :**
  - Origines autorisées : `WEB_APP_ORIGINS` est découpé en **tableau**, et la comparaison se fait à l'égalité exacte (pas une sous-chaîne). Une autre origine reçoit 403. Sans en-tête `Origin` (le desktop, appelé depuis le processus principal), pas de CORS, ce qui est normal.
  - Préflight : OPTIONS répond 204, avec `Vary: Origin`.
  - La sécurité ne repose pas sur le CORS : l'authentification reste le jeton vérifié par `getUser`.
- **Détail (basse) :** `let cors` est une variable **de module**, réécrite à chaque requête. Deux requêtes simultanées depuis deux origines autorisées différentes pourraient recevoir l'en-tête de l'autre. L'effet est seulement fonctionnel (le navigateur refuse la réponse), mais le calculer dans le handler et le passer à `json()` est plus propre.
- **`puuid_status` :** valeurs bornées par un `check` (`verified`, `not_found`, `conflict`), `revoke update` sur `puuid` et `puuid_status`, écrit uniquement par la fonction en service role, et remis à NULL avec le puuid par le trigger quand le Riot ID change. Le conflit est maintenant **visible** dans la ligne, ce qui permet à l'interface de l'afficher au staff, comme demandé dans la suite 1.

**Avis sur le CORS des autres fonctions :**
- **`redeem-invite` (`*`) : oui, à corriger, en basse priorité.** C'est la seule fonction **non authentifiée** qui crée un compte. Avec `*`, n'importe quel site peut faire envoyer des essais de codes par les navigateurs de ses visiteurs, chacun avec **son** IP. La limite de 10 échecs par IP et par heure ne freine alors plus un brute force réparti.
  - **Correctif (Back-end) :**
    1. Limiter l'origine au site vitrine et à la web app.
    2. Exiger `content-type: application/json`. Sinon, une requête « simple » en `text/plain` part sans préflight, et `req.json()` la lit quand même, donc le CORS seul ne suffit pas.
    3. Ajouter un **plafond global** d'échecs par heure, toutes IP confondues, comme garde-fou.
    4. Vérifier que `cf-connecting-ip` est bien fourni par l'infrastructure Supabase. Si l'en-tête manque, l'IP est lue dans `x-forwarded-for`, que le client contrôle, et la limite par IP se contourne en changeant cet en-tête.
- **`delete-account`, `web-handoff` :** pas de CORS, donc **plus** restrictif, et ces fonctions exigent un jeton. Il n'y a rien à corriger côté sécurité. Si la web app doit appeler `delete-account`, il faudra la même liste d'origines que `verify-member-puuid` (fonctionnel).
- **`team-report`, `team-calendar-ics` :** pages ouvertes en GET par lien ou par un client calendrier, pas appelées par `fetch` depuis un autre site. Le CORS est sans objet. Durcissement suggéré pour `team-report`, qui sert du HTML : ajouter `content-security-policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`, `x-content-type-options: nosniff` et `referrer-policy: no-referrer`, pour que le jeton ne parte pas dans le Referer.

#### Proxy Riot, phase 1 (`cloudflare/riot-proxy/src`, 19/11, non déployé) : **OK, avec 3 réglages**
**Ce qui va :**
- L'ordre des étapes est sain : route en liste blanche, puis JWT vérifié (comptes anonymes refusés), limite par utilisateur, cache, budget global, et enfin Riot. Le cache est servi **après** l'authentification et la limite par utilisateur : un appelant non connecté n'en obtient rien.
- **Cache partagé (R2) :** il ne contient que le corps d'un match et sa timeline match-v5 (regex stricte), **sans query** (`!url.search`). La clé est faite de l'hôte, choisi dans une liste blanche, et du chemin validé. Il n'y a pas de variation par utilisateur, et Riot renvoie la même réponse à tout détenteur de clé. Seul un 200 JSON complet de Riot est stocké, avec une taille plafonnée à 8 Mo. Il n'y a **pas de donnée non publique**, et pas d'empoisonnement possible : seul Riot écrit dans le cache.
- **Durable Object :** il n'est joignable que par le binding, sans URL publique. Le `penalize` est borné à 3600 s. Les fenêtres reprennent celles de la clé.
- **Métriques :** le libellé est **celui de la route** (`allowed.label`), fixe, accompagné de l'hôte, du résultat et de la priorité. Ni puuid, ni Riot ID, ni identifiant de match ou d'utilisateur, dans Analytics Engine comme dans les logs. La phrase d'erreur « clé rejetée » utilise aussi ce libellé.

**Réglages demandés :**
1. **La priorité déclarée par le client ne crée pas de faille, mais la réserve ne protège rien contre un client qui triche.** Se déclarer `background`, c'est seulement **baisser** sa propre priorité, ce qui ne donne aucun avantage. En revanche, un client (modifié, ou un vieux client sans l'en-tête) qui lance du scouting sans cet en-tête passe en `interactive` et mange la réserve. Surtout : **`USER_LIMITER` à 60 par minute dépasse à lui seul le budget global de la clé de développement** (95 appels par 120 s, soit environ 47 par minute). **Un seul compte peut donc vider le budget de tout le monde.** **Correctif (Back-end) :**
   - une limite par utilisateur **nettement sous** le budget global (par exemple 20 par minute avec la clé de développement, à remonter avec la clé de production) ;
   - ou mieux, une part maximale par utilisateur dans le Durable Object (par exemple 25 % d'une fenêtre) ;
   - et, quand c'est possible, déduire la priorité de l'endpoint côté serveur, par exemple traiter `matches/by-puuid/…/ids` avec un grand `count` comme du `background`.
2. **Durable Object injoignable : le comportement est acceptable, mais à resserrer.** Laisser passer en cas de panne (fail-open) est un choix de disponibilité, et les 429 de Riot restent le dernier rempart. Mais une panne longue pendant un pic de scouting expose la clé à des 429 répétés, donc à un risque de blocage par Riot. **Suggestion :** laisser passer seulement les appels `interactive`, et refuser les `background` (`503`, `retry-after: 30`) tant que le Durable Object ne répond pas.
3. **Données de tiers conservées sans limite de durée (confidentialité).** Les matchs et timelines contiennent les puuid et les Riot ID des **10 joueurs** de chaque partie, dont des personnes qui n'ont pas de compte Ascend. Ils sont gardés **sans expiration** dans R2. **Correctif :**
   - une règle de cycle de vie R2 (par exemple 90 jours) ;
   - vérifier au déploiement que le bucket `nexusmind-riot-matches` est **privé** (pas d'accès public ni d'URL `r2.dev`) ;
   - ajouter une ligne dans la politique de confidentialité (§ 6 de la v0.3) : « Cloudflare (R2) : copie temporaire des données de match publiques de Riot, partagée entre utilisateurs pour limiter les appels ».
- **Reste de S19-10 :** `url.search` est toujours relayé sans filtre. C'est sans risque sur les chemins autorisés, mais une liste blanche des paramètres (`start`, `count`, `queue`, `type`, `startTime`, `endTime`) reste conseillée.

#### Réglages du proxy et des `run_*` (19/11, non déployé) : **OK**
- **Proxy :**
  - Part par utilisateur de 25 % de chaque fenêtre dans le Durable Object, vérifiée **avant** le budget global. L'identifiant passé est le `sub` du JWT vérifié, gardé en mémoire seulement et absent des métriques. `USER_LIMITER` est à 20 par minute. Un seul compte ne peut plus vider le budget.
  - La priorité est déduite de l'endpoint : maîtrises et listes d'identifiants sans date de fin sont toujours en `background`.
  - Si le Durable Object est injoignable, les appels `background` reçoivent un 503 avec `retry-after: 30`, et les interactifs passent.
  - **Liste blanche des paramètres :** la requête envoyée à Riot est **reconstruite** à partir des seuls paramètres autorisés, sans doublon et validés par regex, avec un 400 sinon. Le cache n'est utilisé que sans paramètre. Le reste de S19-10 est donc levé.
- **R2 :** la règle de cycle de vie à 90 jours et la consigne de bucket privé sont **documentées** dans `wrangler.toml`, mais **ne s'appliquent pas seules**. Les commandes `r2 bucket lifecycle add` et `r2 bucket dev-url get` sont à exécuter au déploiement, et je les vérifierai dans ma revue d'après déploiement.
- **`run_*` (section 8) :** `run_dev_plan_period_check` et `run_scrim_availability_check` incluent maintenant les rôles staff additionnels. `run_weekly_load_check`, qui lit l'humeur, exige `role <> 'player'`, comme demandé. L'exécution est **retirée** à `public`, `anon` et `authenticated` sur les 5 `run_*`. Cela lève en grande partie S19-07.
- **S19-07, reste à faire :** `run_review_pending_check` (toujours exécutable par `anon` et `authenticated` en production), les deux fonctions de trigger (`auto_create_team_session`, `notify_calendar_event_request`), ainsi que `set_captain` et `set_weekly_load_threshold` pour `anon`. Aucune migration ne retire encore ces droits. Il suffit d'une ligne `revoke` par fonction dans la même migration (Back-end).

#### #39 — `20261119280000_member_staff_roles.sql` (19/11, locale, rien en production) : **OK, une décision reste à prendre**
**Mes conditions sont respectées :**
1. **`staff_roles` n'est pas modifiable par le membre.** Vérifié en production : il n'y a pas d'UPDATE au niveau de la table pour `authenticated`, seulement 4 colonnes, sans `staff_roles`, et le `revoke update (staff_roles)` est ajouté par prudence. La colonne n'est pas non plus dans les colonnes d'INSERT. Le `check` impose un sous-ensemble de {coach, manager, analyst}, sans doublon, sans répéter le rôle principal, et vide pour l'owner.
2. **`set_member_staff_roles`** : réservée à l'owner (`group_role(p_group, auth.uid()) = 'owner'`), verrou `for update` sur le membre **de ce groupe** (sinon `NOT_FOUND`), au plus 3 valeurs validées, refus pour l'owner (`OWNER_HAS_ALL_ROLES`). `SECURITY DEFINER`, `search_path` vide, exécution retirée à `anon`. `set_member_role` retire le nouveau rôle principal de `staff_roles`, pour rester cohérent avec le `check`.
3. **Transparence :** le membre est notifié à chaque changement, et **toute l'équipe** l'est à chaque ajout de rôle staff. Les deux nouveaux types de notification sont ajoutés à `notifications_type_check`. Vérifié en production : la nouvelle liste **contient toutes** les valeurs actuelles et tous les types émis par les fonctions, donc la migration ne cassera aucun trigger.
4. **Bien-être :** `can_read_wellbeing` exige un rôle staff **et** `role <> 'player'`, et `run_wellbeing_alert_check` suit la même règle. `run_weekly_load_check`, qui lit aussi l'humeur, ne vise que le rôle principal staff, donc pas de joueur. **Attention à l'avenir :** si cette fonction passe un jour à `has_group_role`, il faudra y ajouter `role <> 'player'`.
5. **Passation d'owner :** les staff qui ne jouent pas passent avant les joueurs-staff, et `staff_roles` est vidé lors de la promotion, comme l'exige le `check`.
- **Rôles alignés :** `is_discord_manager`, le bot (`getGroupMemberRoles` et `DISCORD_MANAGER_ROLES`) et `can_edit_calendar` utilisent maintenant owner, coach, manager. Ma remarque de #34 est donc levée.

**S19-17, partiellement corrigé :** la branche « équipe » de `can_read_player_table` exige maintenant un rôle staff (principal ou additionnel) **et** `share_team is true` (partage explicite). C'est bien. Il reste une limite : la lecture n'est toujours pas restreinte **au groupe auquel la donnée appartient**. Un coach qui active `share_team` dans le groupe A expose au staff de A les données d'équipe de son groupe B. Le risque est faible, puisqu'il faut un staff et un accord explicite. Le correctif de fond reste celui du plan #41 : des tables rattachées au groupe. **À vérifier (Back-end) :** passer de `coalesce(share_team, true)` à `is true` coupe l'accès pour les membres qui n'ont jamais réglé ce partage. Si une fonction en dépendait, elle ne verra plus rien.

**Décision encore ouverte, pour l'utilisateur :** les reviews et les stats restent partagées **par défaut** (`coalesce(s.share_reviews, true)` et `coalesce(s.share_stats, true)`). Un joueur qui devient coach lira donc, dès l'attribution du rôle, les reviews et les stats de ses coéquipiers qui n'ont rien réglé. La notification d'équipe les prévient. Mais je recommande toujours un partage **explicite** (`is true`), au moins quand le lecteur est un joueur-staff.

**Fonctionnel, pas de risque :** `create_group_invite`, `run_dev_plan_period_check`, `run_scrim_availability_check` et `run_weekly_load_check` testent encore le seul rôle principal. Un joueur-staff n'y a donc pas encore les droits ni les notifications de staff. C'est le sens prudent, à compléter si c'est voulu (avec la réserve du point 4 pour `run_weekly_load_check`). Le correctif de `run_inactive_player_check` (« record gm is not assigned yet ») est correct.

#### #44 — Durcissement des Edge Functions (19/11, non commité, rien de déployé, relu sans runtime Deno) : **OK, avec un réglage à revoir**
- **`verify-member-puuid` :** `cors` et `json` sont maintenant calculés **pour chaque requête**. Le partage entre requêtes simultanées a disparu.
- **`redeem-invite` :**
  - Origines limitées à la web app et au site, comparées en égalité exacte sur un tableau, avec un 403 sinon. Pas de CORS sans `Origin`, comme pour le desktop.
  - 415 sans `application/json`, ce qui ferme la requête « simple » en `text/plain` sans préflight.
  - L'IP vient **seulement** de `cf-connecting-ip` : `x-forwarded-for` n'est plus utilisé. Si l'en-tête manque, un compteur commun est utilisé et un avertissement est journalisé.
  - Le plafond global est compté sur `ok = false` de la dernière heure. Le reste est inchangé : réponses indistinctes, et code limité à un e-mail le cas échéant.
- **`team-report` :** CSP `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`, plus `nosniff` et `no-referrer`, sur la page **et** sur les réponses texte (404). Le HTML reste échappé. OK.

**À revoir, le plafond global de 200 échecs par heure : il protège peu et ouvre un déni de service.**
- Les codes générés font **12** caractères (`create_access_invite`) et **10** (`create_group_invite`), sur un alphabet de 31, soit au moins 31¹⁰ ≈ 8·10¹⁴ combinaisons. Même réparti sur des milliers d'IP, le brute force reste irréaliste. La limite par IP suffit.
- À l'inverse, **200 requêtes fausses, envoyées depuis une vingtaine d'IP** (ou sans navigateur, puisque le CORS ne gêne que les navigateurs), **bloquent toutes les inscriptions par invitation pendant une heure**.
- **Correctif proposé (Back-end) :**
  1. Monter le plafond (par exemple `INVITE_MAX_GLOBAL_FAILS_PER_HOUR = 5000`) pour qu'il ne serve qu'à détecter une attaque, et le surveiller dans les journaux.
  2. Resserrer la regex `CODE` à `{10,16}`, la longueur réelle des codes, pour rejeter sans rien compter les essais trop courts.
- **Au déploiement (Back-end) :** vérifier dans les journaux de la fonction que `cf-connecting-ip` est **bien présent**. Sinon, tous les appelants partagent le même compteur de 10 échecs par heure, ce qui crée là aussi un déni de service facile.
- **Point bas (prochaine migration) :** les codes d'invitation sont tirés avec `random()`, qui n'est pas cryptographique. Leur longueur rend toute prédiction peu réaliste, mais `gen_random_bytes` (pgcrypto) ou `gen_random_uuid()` serait préférable.

#### #39 — `docs/archive/PROPOSITION_MULTI_ROLES.md` : avis CyberSecurity
**Modèle : B, recommandé.** Il garde un seul point de contrôle (`has_group_role`), ne réécrit que les corps des fonctions `private.*` (les politiques restent identiques, ce qui réduit le risque d'oubli), et reste compatible avec les anciennes versions. C'est un bon choix de sécurité. Conditions :
1. `staff_roles` ne doit **jamais** entrer dans un `grant update` à `authenticated`. Ajouter un test PGlite qui vérifie qu'un membre ne peut pas modifier sa propre colonne `staff_roles`.
2. `set_member_staff_roles` : vérifier que `p_user` est membre de `p_group`, que l'appelant en est l'owner, avec un `check` sur les valeurs (sous-ensemble de {coach, manager, analyst}, sans doublon), et un refus sur l'owner lui-même. `SECURITY DEFINER`, `search_path` vide, exécution retirée à `anon`.
3. **Transparence :** attribuer un rôle staff à un joueur lui ouvre des données de ses coéquipiers. Chaque changement doit envoyer une **notification au membre concerné et à l'équipe** (« X est maintenant coach du groupe »), et l'écran de partage doit **lister nommément** qui peut voir quoi.
4. Corriger S19-17 dans la même vague : la branche « équipe » de `can_read_player_table`, sans restriction de rôle ni de groupe, deviendrait encore plus large avec des rôles multiples.
5. Passation d'owner : d'accord avec « staff qui ne joue pas avant joueur-staff ».

**Question vie privée : un joueur-coach doit-il lire le bien-être partagé de ses coéquipiers ? Avis : non, pas par défaut.**
- Ce sont des données de **santé** (art. 9). Le consentement d'un joueur a été donné pour « le staff du groupe », c'est-à-dire, dans la compréhension de tous, un encadrement qui ne joue pas. L'étendre en silence à un **coéquipier**, qui est parfois en concurrence pour la même place, dépasse ce consentement.
- La relation n'est pas neutre : un joueur-coach influence la composition de l'équipe. Une baisse d'humeur ou de sommeil vue par un concurrent direct peut nuire au joueur qui l'a partagée. Le principe de **minimisation** va dans le même sens.
- **Proposition :** `can_read_wellbeing` exige un rôle staff **et** `role <> 'player'`, c'est-à-dire un staff qui ne joue pas. Si l'utilisateur veut quand même ouvrir ce cas, il faut un **second accord explicite, distinct** : une case « partager aussi avec les joueurs qui ont un rôle staff », décochée par défaut, avec les noms affichés. Le texte légal v0.3 (§ 3 bis, § 5) doit alors être mis à jour.
- **Reviews et stats partagées** (`share_reviews`, `share_stats`) : un joueur-coach peut y accéder, puisque c'est le but du coaching. Mais deux conditions : la notification du point 3, et l'idée de remplacer le partage par défaut (`coalesce(…, true)`) par un partage explicite, plus prudent maintenant que le « staff » peut être un pair.

#### #34 et E15-B (19/11, non commité, rien en production) : **OK**
**#34, `unlink_discord_guild(p_group)` (`20261119230000_discord_unlink_guild.sql`) :**
- `SECURITY DEFINER`, `search_path` vide ; `LOGIN_REQUIRED` sans `auth.uid()` ; `FORBIDDEN` si `private.is_group_staff(p_group)` est faux (vérifié en production : owner, coach, analyst de **ce** groupe, pour l'appelant).
- Le DELETE ne vise que `group_id = p_group` : impossible de délier le serveur d'un autre groupe. Exécution retirée à `public` et `anon`.
- L'IPC `discord:unlink-guild` est validé par zod (uuid) ; le preload expose seulement `discordUnlinkGuild(groupId)`.
- **Remarque (basse) : les rôles ne sont pas les mêmes des deux côtés.** Délier depuis l'app passe par `is_group_staff` (owner, coach, **analyst**), alors que `/set-channel` dans le bot accepte owner, coach, **manager** (`CHANNEL_STAFF_ROLES`). Un manager peut donc choisir le salon mais pas délier, et un analyste l'inverse. **Suggestion :** une seule liste pour les droits Discord, de préférence `can_manage_session` ou owner, coach, manager, à appliquer aux deux côtés.

**E15-B, canaux `clip:set-youtube` et `clip:set-temp-share` retirés :** aucun handler ni exposition dans le preload ne subsiste (recherche dans `electron/`, `src/` et `web/src/`). `recording:set-youtube` reste en place, il est utilisé et validé par zod (`youtubeUrlSchema`). Moins de surface IPC : c'est OK.

#### Compléments ffmpeg (19/11, non commité) : **OK**
- `EXE_SHA256` est épinglé et `.verified.json` est supprimé : la confiance ne repose plus sur un fichier local réécrivable. Le téléchargement compare le zip **puis** le binaire extrait aux deux constantes, et refuse en cas d'écart.
- Hors ligne : avertissement et sortie 0, sans rien installer. C'est acceptable, puisque la release vérifie de son côté.
- `psQuote` double les apostrophes : OK.
- `release.ps1` lit `EXE_SHA256` dans le script (source unique, regex stricte sur 64 caractères hexadécimaux), calcule l'empreinte de `resources/ffmpeg-bin/win-x64/ffmpeg.exe` et **refuse de builder** en cas d'écart. Seul `-PublishOnly` saute ce contrôle, et il ne build pas.
- `owner` et `repo` sont ajoutés dans `electron-builder.yml` : c'est neutre pour la sécurité. Bon point : la mise à jour automatique vise explicitement le bon dépôt.
- **Empreinte du binaire épinglée sur la copie locale, pas encore confirmée :** c'est acceptable **en attendant**. Le zip d'origine n'a pas changé depuis le 17/03 (GitHub, `updated_at`), et la copie locale en vient très probablement. Le premier vrai téléchargement fera office de contrôle automatique : il refusera si le binaire extrait diffère de la constante. **Condition :** faire ce téléchargement de contrôle **avant la prochaine release publique**. S'il échoue sur l'empreinte du binaire, ne pas publier et me prévenir.
- **Reste (basse) :** `npm run dist` et `dist:dir` appellent `electron-builder` sans passer par `release.ps1`, donc sans le contrôle de ffmpeg. Ils ne publient rien (`--publish never`), mais un installeur fait ainsi pourrait être partagé à la main. Suggestion : un `predist` qui lance la même vérification (Back-end).

#### Consentement au bien-être — `20261119220000_wellbeing_consent.sql` (19/11, rien en production) : **OK, 3 remarques non bloquantes**
**Ce qui va :**
- `wellbeing_consent_events` est en ajout seul. Seule la lecture de ses propres lignes est permise, sans politique d'écriture, et INSERT, UPDATE et DELETE sont retirés à `anon` et `authenticated`. La seule écriture passe par `set_wellbeing_consent`.
- L'horodatage est fait par le serveur, la version est contrôlée par regex, et l'historique est supprimé avec le compte (`cascade`). La preuve du consentement est donc solide.
- `set_wellbeing_consent` : `SECURITY DEFINER` et `search_path` vide, refus sans `auth.uid()`, n'agit que sur l'appelant. Le retrait supprime **dans la même transaction** les check-ins et coupe `share_wellbeing` partout. Exécution retirée à `anon`.
- Un INSERT de check-in exige le consentement en cours. La lecture, la modification et la suppression de ses propres check-ins restent ouvertes (supprimer doit marcher sans consentement).
- IPC : `wellbeing:consent-get` et `consent-set` sont validés par zod (`z.boolean()` et `z.literal('v0.3')`). Aucune copie locale des check-ins (rien dans Prisma ni `sync_records`) : la suppression côté serveur est complète.

**Remarques :**
1. **`private.has_wellbeing_consent(p_user)` accepte un utilisateur quelconque** et elle est accordée à `authenticated`. Elle n'est pas appelable par l'API (le schéma `private` n'est pas exposé), mais elle répondrait pour n'importe qui. **Suggestion :** retirer le paramètre et utiliser `auth.uid()` dans le corps, puisque la politique ne l'appelle qu'avec `auth.uid()`.
2. **`share_wellbeing` peut être activé sans consentement** (politique de `group_sharing`). C'est sans effet aujourd'hui, puisqu'il n'y a aucun check-in, mais c'est incohérent avec le § 3 bis (le partage est un **second** accord). **Suggestion :** l'interface refuse d'activer le partage tant que le consentement manque, et éventuellement un `check` côté serveur.
3. **La check-in déjà en production (1 ligne) n'a pas de consentement.** La migration ne la touche pas. Il faut appliquer la règle C.5 du brouillon v0.3 : demander l'accord à la prochaine ouverture, et supprimer la check-in en cas de refus. Ou, plus simple, la supprimer au moment de la mise en production, avec l'accord de l'utilisateur.

#### #13 point 2 — Empreinte de ffmpeg (S3 / SEC-4 / S19-04) (19/11, non commité) : **OK, avec 2 compléments avant la release**
**Périmètre :** `scripts/download-ffmpeg.mjs`, `tests/unit/downloadFfmpeg.test.ts` (relancé par CyberSecurity : 4/4 OK).

**La source du digest est fiable.** Vérifiée par CyberSecurity avec `gh api repos/GyanD/codexffmpeg/releases/tags/8.1` (lecture publique) :
- l'asset fait 108 771 139 octets, et son digest `sha256:8748283d…63c6` est identique à la constante ;
- il a été envoyé par `GyanD` le 2026-03-17 entre 05:26:56 et 05:28:06 (`created_at` et `updated_at`), avec une release publiée à 05:37:37 ;
- **il n'a pas été modifié depuis.** Le digest est calculé par GitHub à l'envoi, pas déclaré par l'éditeur. Il ne protège pas contre un fichier piégé **dès l'origine** (aucune autre source pour la 8.1, puisque gyan.dev ne liste que la version en cours), mais il bloque tout remplacement ultérieur, ce qui était le risque visé.

**Ce qui va :**
- Le zip est vérifié **avant** l'extraction et avant toute exécution. En cas d'écart : arrêt avec code 1 et nettoyage.
- Un `ffmpeg.exe` déjà présent n'est jamais lancé avant d'être comparé à son empreinte.
- Une redirection vers `http:` est refusée par `https.get`.
- Les tests couvrent le refus, l'absence d'enregistrement, l'écart d'empreinte et le binaire conservé.

**Compléments demandés :**
1. **Épingler aussi l'empreinte de `ffmpeg.exe` dans le script** (moyenne-basse). `ffmpeg.exe.verified.json` est rangé à côté du binaire, avec le même niveau de confiance : quiconque peut remplacer le binaire peut réécrire l'enregistrement (il suffit d'y recopier la constante du zip et le hash de son propre binaire). L'enregistrement détecte donc un accident, pas une falsification locale. **Correctif :** après le re-téléchargement de contrôle, ajouter une constante `EXE_SHA256` et faire comparer le binaire à **cette constante**. L'enregistrement devient inutile, ou sert seulement à éviter de recalculer. **Recoupement utile :** le binaire actuel, installé avant le 19/11, a l'empreinte `1a65d5b0…13f705`. Si le contrôle redonne la même, deux téléchargements faits à des dates différentes concordent.
2. **Machines hors ligne et build :** aujourd'hui, le `ffmpeg.exe` local n'a **pas** d'enregistrement. Le prochain `npm install` voudra donc tout re-télécharger, et **échouera hors ligne** (postinstall en code 1, donc `npm install` en échec). Pour la sécurité, ce refus est le bon comportement. Pour éviter de bloquer le travail sans affaiblir le build, il faut séparer deux choses :
   - **postinstall hors ligne :** se contenter d'un avertissement (« ffmpeg non vérifié, lancez `node scripts/download-ffmpeg.mjs` ou fournissez `NXM_FFMPEG_ZIP` ») au lieu d'un échec ;
   - **`scripts/release.ps1` :** **refuser de builder** si `resources/ffmpeg-bin/win-x64/ffmpeg.exe` n'a pas l'empreinte épinglée (point 1). C'est **cette** vérification qui protège les utilisateurs, puisqu'`electron-builder` embarque le fichier sans contrôle. Aujourd'hui, `release.ps1` ne vérifie rien sur ffmpeg.
3. **Détail (basse) :** `Expand-Archive -LiteralPath '${zipPath}'` est construit dans une commande PowerShell entre apostrophes. Un chemin `%TEMP%` qui contient une apostrophe (nom d'utilisateur comme « O'Brien ») ferait échouer l'extraction. Il n'y a pas de risque d'injection venant d'un tiers, mais il vaut mieux doubler les apostrophes (`replace(/'/g, "''")`).
- **Sessions :** Back-end (1, 2 et 3). Le re-téléchargement de contrôle (108 Mo) attend l'accord de l'utilisateur.

#### #32 — Bouton « Se déconnecter de tous les appareils » (19/11, non commité) : **OK**
**Périmètre :** `src/components/Cloud/SignOutEverywhereButton.tsx`, `CloudAccountCard.tsx` (desktop), `web/src/pages/AccountPage.tsx`, `electron/preload/index.ts:265`, `src/lib/ipc.ts:482`, i18n FR et EN.

**Ce qui va :**
- La chaîne est complète : preload, `cloud:sign-out-everywhere` (zod, `scope: 'global'`), et `webApi.cloudSignOutEverywhere` côté web (`window.api = webApi`). Le point 3 de R3 est fait.
- Le bouton passe par une confirmation. En cas d'erreur, il affiche honnêtement « aucun appareil n'a été déconnecté » au lieu de faire croire que l'opération a réussi. Il est masqué si l'API manque.
- En cas de succès, auth-js efface la session locale et l'écran de connexion prend le relais, sur le desktop par l'événement `SIGNED_OUT` (le marqueur R1 est aussi géré par `removeItem`).

**Note, basse :** `scope: 'global'` révoque les **refresh tokens** de toutes les sessions. Mais un **access token** déjà émis sur un autre appareil reste accepté par PostgREST jusqu'à son expiration, une heure au plus, car les JWT ne sont pas revérifiés à chaque requête. Le texte « devront se reconnecter » est donc juste, mais pas forcément immédiat. Suggestion pour le Front-end : ajouter « (au plus tard dans l'heure) » à la description. Je ne demande pas d'autre changement.

**Non vérifié :** le web n'a pas été essayé dans un navigateur. Le code est le même composant, mais à tester avant la release avec un compte de test.

#### #29 (suite) et #33 — Transfert de propriété et contenus de groupe (19/11, rien en production) : **OK, test PGlite toujours requis**
**#29, `hand_over_groups_of` : OK.**
- S'il existe déjà un autre owner, personne n'est promu et `groups.created_by` passe au plus ancien des owners restants.
- Sinon, l'ordre de succession est coach, manager, analyste, puis capitaine (`is_captain desc` parmi les autres), puis le joueur le plus ancien.
- Le groupe n'est supprimé que si personne d'autre n'y est membre. Mes conditions 2 et 3 (cette dernière côté interface) sont prises en compte.

**#33, `20261119210000_account_deletion_keeps_group_content.sql` : OK, avec un ajout demandé.**
- **Vérifié en production, en lecture seule :** chacune des 20 colonnes a exactement **une** FK vers `auth.users`, donc la migration ne s'arrêtera pas. Aucune ne fait partie d'une clé primaire, et aucune contrainte `CHECK` ne porte sur elles. Une seule est dans une contrainte unique : `micro_review_verdicts (answer_id, coach_id)`, ce qui ne pose pas de problème, puisque PostgreSQL considère les NULL comme distincts.
- **Restent en `CASCADE`, comme prévu :** les données personnelles, les invitations et les codes.
- **Ajout demandé, les lignes orphelines :** une fois l'auteur à NULL, certaines lignes ne peuvent plus être modifiées ni supprimées par personne.
  - `micro_review_verdicts` : le DELETE et l'UPDATE ne sont permis qu'à `coach_id = auth.uid()`. Le verdict d'un coach parti resterait **figé pour toujours**, et le joueur ne pourrait pas faire retirer un verdict faux.
  - **Correctif :** dans la même migration, une politique DELETE `coach_id is null and private.is_group_staff(group_id)`.
  - `review_comments` : seul l'owner du groupe peut supprimer un commentaire orphelin (le joueur peut encore le modifier). C'est acceptable.
  - `vod_review_comments` et `vod_review_action_items` : le staff peut les supprimer. C'est OK.
- **Interface :** les types côté client déclarent `createdBy`, `authorId` et `coachId` en `string` (`announcementsCore`, `calendarCore`, `teamOpsCore`, `trialsCore`, `devPlanCore`, `microReviewCloudCore`…). Il faut les passer en `string | null` et afficher « ancien membre », sinon un écran peut planter ou afficher « undefined ». Sessions : Back-end (types), Front-end (affichage).
- **Avant la production (inchangé) :** `scripts/test-account-deletion.mjs` doit tourner et passer. Il couvre les deux migrations, mais attend que l'utilisateur accepte le téléchargement de PGlite.

#### #2 (suite) — Réserves R1 à R3 et déconnexion de tous les appareils (19/11, non commité) : **OK, à un point près**
**Périmètre :** `electron/main/cloud/supabase.ts`, `electron/main/index.ts` (`before-quit`), `electron/main/ipc/cloud.ipc.ts`, `src/lib/accessCore.ts` (`signOutThisDevice`, `retryRevoke`, `scheduleRevokeRetry`), `web/src/api.ts`. Tests relancés par CyberSecurity : `accessCore`, `authSignOutFlow` et `desktopAuthStorage`, 36/36 OK.

- **R1, levée.** `signout-pending.json` ne contient que les **noms** des clés de stockage, aucun secret, et le JSON est lu de façon défensive. Il est relu dans `getSupabase()` **avant** que le client ne lise la session. Un effacement qui échoue encore garde la session ignorée (`memory = null`). Nouvel essai au `before-quit`. Le marqueur est retiré quand une nouvelle session est écrite avec succès : c'est juste, puisque l'écriture a écrasé l'ancien fichier.
- **R2, levée.** `stopAutoRefresh()` avant `signOut`, puis une relecture de `getSession()` qui efface à nouveau s'il reste une session. `startAutoRefresh()` est différé sur `SIGNED_IN`, hors du callback d'auth-js. Côté web, l'auto-refresh se relance aussi quand l'onglet redevient visible : c'est sans conséquence, puisque le stockage est déjà vide.
- **R3, levée, avec une limite.** L'access token à révoquer reste **en mémoire uniquement**, sans écriture sur le disque. `POST /auth/v1/logout?scope=local` est retenté toutes les 60 s tant que le jeton n'a pas expiré, et à l'événement `online` sur le web. Les réponses 401, 403 et 404 sont traitées comme terminées. Le délai de 10 s s'applique, et deux essais ne peuvent pas se chevaucher. **Limite acceptée :** si l'app se ferme ou si l'onglet web est fermé avant que le serveur ait été joint, la session reste ouverte côté serveur. Seule la copie locale a disparu, donc le risque est faible, et le recours est le bouton ci-dessous.
- **Déconnexion de tous les appareils : incomplète.** `cloud:sign-out-everywhere` est enregistré (validé par zod, `scope: 'global'`, erreur si le serveur n'est pas joint, ce qui est bien). Mais il **n'est pas exposé dans `electron/preload/index.ts`** ni dans `src/lib/ipc.ts`, et aucun écran n'appelle `cloudSignOutEverywhere`, ni sur le desktop ni sur le web. Le recours en cas de PC perdu n'est donc pas encore utilisable. **À faire :** le Back-end expose l'IPC dans le preload, puis le Front-end ajoute le bouton dans Compte (desktop et web), avec une confirmation et un message d'erreur clair hors ligne.

#### WSC-06 — Le bot ne lit plus toute la table `team_pool_entries` (19/11, modifs non commitées) : **OK**
**Périmètre :** `src/lib/teamCore.ts` (`getSharedTeam`, `fetchPoolRows`, `getGroupRosterUserIds`, `fetchPoolsByRosterIds`) et `cloudflare/discord-bot/src/index.ts`.

**Ce qui va :**
- `getSharedTeam` ne lit plus la table entière : seulement les lignes de pool des `roster_id` du groupe, avec `.in()` par lots de 100, sur l'index `team_pool_entries_roster_idx`. Le filtre `rosterIds.has()` reste en défense en profondeur.
- Le cron du bot ne lit plus que les `user_id` du roster du groupe (`scouting_id is null`, index `team_rosters_group_idx`) : ni pools, ni drafts, ni scouting. Avec le rôle service, le volume lu à chaque passage n'est plus proportionnel à toutes les équipes.
- Le comportement n'est pas réduit : les remplaçants y sont, les adversaires scoutés en sont exclus, ce qui est plus juste qu'avant.
- J'ai aussi relu les autres lectures du bot en service_role : toutes sont filtrées par `group_id`, `guild_id`, `event_id` ou `user_id`. Seule `listPendingDirectNotifications` lit les notifications de tous les utilisateurs, mais elle est limitée aux types envoyés en message privé et aux dernières 24 h, et chacun ne reçoit que les siennes. C'est voulu.

**Suggestion (minime, non bloquante) :** `handleCommonAvailability` et `handleScrims` appellent encore `getSharedTeam`, qui charge aussi pools et drafts alors qu'ils n'en ont pas besoin. Utiliser `getGroupRosterUserIds` pour le premier, et une lecture roster + scouting pour le second, réduirait encore ce que la clé service lit, par minimisation. À regrouper avec S19-03, qui touche le même fichier.

#### S19-03 — Autorisations du bot Discord (19/11, modifs non commitées, rien de déployé) : **OK**
**Périmètre :** `cloudflare/discord-bot/src/handlers.ts`, `cloudflare/discord-bot/scripts/register-commands.mjs`, `src/lib/discordBotCore.ts` (`getGroupMemberRole`, `canManageDiscordServer`, `isChannelStaffRole`), `src/lib/teamCore.ts` (options de `getSharedTeam`), `tests/unit/discordBotHandlers.test.ts` (8 cas, couvrant `away` et `back` refusés à un non-membre, et le masque de permissions).

**Ce qui va :**
- `/availability` : le contrôle d'appartenance au groupe (`group_members`) passe **avant** toute lecture d'option ou toute écriture, pour `away` comme pour `back`. La faille S19-03 est fermée.
- `/set-channel` : accepté avec Gérer le serveur ou Administrateur, lus dans `member.permissions`. Ce champ est fiable : il fait partie du corps signé Ed25519 et c'est Discord qui le calcule. Sinon, il faut être owner, coach ou manager du groupe, via le compte Discord lié. Le masque de bits est lu en `BigInt` avec une regex numérique, et toute valeur absente ou invalide est refusée.
- `default_member_permissions = Manage Server` sur `/link-team` et `/set-channel` : la commande est cachée par défaut, et le handler revérifie pour `/set-channel`.
- Minimisation : `/common-availability` passe par `getGroupRosterUserIds`, `/scrims` par `getSharedTeam` sans pools ni drafts.
- Codes de liaison : 6 caractères sur un alphabet de 31 (environ 8,9·10⁸ combinaisons), tirés par `crypto.getRandomValues` sans biais, valables 15 min (serveur) ou 10 min (utilisateur), à usage unique. Le brute force n'est pas réaliste vu les limites de débit de Discord.

**Réserve (basse, non bloquante) :** `handleLinkTeam` ne revérifie pas les permissions : il ne compte que sur `default_member_permissions`, que les admins d'un serveur peuvent élargir. Et `redeemGuildLinkCode` fait un `upsert` sur `guild_id` : quelqu'un qui détient un code valide **pour son propre groupe** et peut lancer la commande peut **re-lier un serveur déjà lié** à un autre groupe. Les rappels de l'équipe d'origine s'arrêtent alors, et `/availability` vise l'autre groupe. Avec les permissions par défaut, seuls les admins du serveur le peuvent, donc le risque est faible. **Correctif :** dans `handleLinkTeam`, exiger `canManageDiscordServer`, et refuser de remplacer un lien existant vers un **autre** groupe sans cette permission (ou demander de délier d'abord).

**Au déploiement :** relancer `scripts/register-commands.mjs`, sinon les `default_member_permissions` ne s'appliquent pas aux commandes déjà enregistrées. Puis redéployer le worker, avec l'accord de l'utilisateur.

### Revue avant release (règle permanente)
À chaque livraison, CyberSecurity vérifie : advisors Supabase (sécurité), RLS des nouvelles tables et fonctions, `npm audit` (aucune nouvelle haute en exécution), présence de secrets dans `out/` et `app.asar`, CSP inchangée ou justifiée, nouveaux IPC validés par zod, et rend son verdict au Chief.

---

## 26/11/2026 — Passe Security (décisions du 26/11)

**Verdict : Electron 45.4.1 prêt à fusionner, une migration prête mais non appliquée, le reste déjà corrigé en production.**

- **S19-01 Electron :** branche locale `sec/electron-45` (worktree `wt-electron45`, 2 commits, rien poussé) : Electron 45.4.1, electron-builder 26.18.1, fuses (`runAsNode` et `NODE_OPTIONS` coupés, inspect coupé, intégrité ASAR et `onlyLoadAppFromAsar` actifs), API presse-papiers asynchrone (`lft.ipc.ts`, `share.ipc.ts`). Vérifié : typecheck, 2197 tests, `electron-builder` (fuses appliquées, ffmpeg épinglé), l'exe packagé démarre. **À tester à la main avant release :** capture WGC/ddagrab, `nxm:` (Range 206), `safeStorage`, mise à jour automatique.
- **npm :** `npm audit fix` non cassant, 45 → 12 (dont 2 critiques de dev : `vitest`/`tinypool`, majeure v5 ; `zod` 3 haute, `react-router` 6 modérée : migrations dédiées). `riot-proxy` et `discord-bot` : 0.
- **Dispos hors groupe :** déjà bloqué en base (`availability_rules_write` et `availability_exceptions_write` exigent `group_role(group_id, user_id)`) et dans le bot Discord (`getGroupMemberRole` avant toute écriture). Aucune action.
- **Drafts et données d'équipe liés à un seul groupe :** migration `20261126090000_team_data_scoped_to_linked_group.sql` (**non appliquée, accord de mise en production requis**). Les lignes `Team`, `TeamMember`, `ChampionPoolEntry`, `CustomGame` et `DraftPrep` de `sync_records` ne sont lisibles que par le staff du groupe auquel l'équipe est liée (`Team.groupId`), plus le partage `share_team`. Une équipe sans groupe n'est plus partagée. Testée en transaction annulée sur la production : 3 équipes sur 4 liées, 140 des 173 entrées de pool, 7 des 9 membres ; le `CustomGame` non lié (1) cesserait d'être partagé.
- **`team_sessions` « modifiable sur toutes les colonnes » (S19-13) :** **déjà réduit en production.** `authenticated` ne peut mettre à jour que `status`, `responsible_user_ids`, `queue_filter`, `started_at`, `ended_at` (vérifié par `has_column_privilege`), et seulement s'il gère la session. Sur `team_session_games`, seuls `status`, `match_json`, `our_team_id`, `enemy_team_name` : `session_id` et `reported_by` ne bougent plus. Reste : l'auteur d'une partie peut réécrire `match_json` (sans limite de taille) ; dire si on veut le borner.
- **Advisors Supabase :** les `run_*` ne sont plus exposés ; il ne reste que les 21 fonctions `SECURITY DEFINER` appelables par `authenticated`, qui se contrôlent elles-mêmes, et 4 tables sans policy voulues.
- **Litterbox :** l'envoi se fait depuis le processus principal (`share.ipc.ts`), aucune origine à ajouter à la CSP ; reste la mention dans la politique de confidentialité (Front).

---

## 27/11/2026 — Lot scout progressif (non commité, lecture seule)

**Verdict : OK pour release, aucun constat critique, élevé ni moyen ; 5 constats faibles, aucun bloquant.** Périmètre : `git diff` du lot (`team.ipc.ts`, `preload/index.ts`, `src/lib/ipc.ts`, `riotClient.ts`, `riotLimits.ts`, `web/src/riotWeb.ts`, `scoutingWeb.ts`, `api.ts`, `scoutEngine.ts`, `scoutLive.ts`, `ScoutProgressBanner.tsx`, `useBackgroundJobsStore.ts`), contrat `docs/contracts/scouting-progressive.md`. Le worker `cloudflare/riot-proxy` n'est pas modifié (lu seulement pour les types de 429).

### Verdicts par point

1. **IPC : OK.**
   - `team:scout-team` (`electron/main/ipc/team.ipc.ts:901`) : `validatedHandle` + zod, ids `^[A-Za-z0-9_-]{1,64}$`, 1 à 20 membres, `scoutId` 4 à 64, objet `.strict()`. `team:scout-cancel` (`:908`) et `team:scout-member` (`:919`) aussi validés : **progrès** sur `scout-member`, qui passait avant sans aucune validation (`handleInBackground`).
   - Le renderer ne donne que des ids : Riot ID, région et puuid viennent de la base locale (`team.ipc.ts:815-827`), les URL sont construites par `riotClient`. Aucun moyen de faire appeler une URL arbitraire.
   - Les événements partent seulement vers `e.sender` (la fenêtre qui a lancé le scout), fenêtre détruite ignorée (`team.ipc.ts:875-878`).
   - Preload (`electron/preload/index.ts:549-559`) : trois fonctions, l'écouteur `team:scout-progress` ne transmet pas l'objet `IpcRendererEvent` et renvoie son désabonnement ; le store se désabonne dans un `finally` (`src/store/useBackgroundJobsStore.ts:155-168`). Pas de fuite d'écouteurs.
   - `scoutId` déjà en cours refusé (`team.ipc.ts:799`), libéré dans les deux chemins de sortie (`:892`, `:895`).
2. **Abus de ressources : OK, deux remarques faibles (F1, F2).** Caches bornés : 404 mémorisés 5 000 entrées en LRU (`team.ipc.ts:124`), annulations anticipées 50 (`:913`), scouts actifs retirés à la fin, téléchargements en vol retirés à la fin de chaque promesse. Les appels urgents restent prioritaires : le limiteur de fond du proxy ne s'applique qu'à la priorité `background` (`riotClient.ts:338-342`), et une pause « share » ne bloque que le fond. Le budget des autres joueurs est protégé par le worker (limiteurs par `user.sub`, priorité imposée par la route), que le client ne peut pas contourner.
3. **Web : OK, une remarque faible (F3, F4).** Jeton : même `authHeader()` qu'avant, envoyé seulement à `PROXY_BASE` ; seul ajout, un statut 401 sur l'erreur. `Retry-After` : `retryAfterSeconds` borne à ≥ 0, la pause de fond est plafonnée à 120 s et un `Retry-After` plus long fait échouer l'appel (`web/src/riotWeb.ts:140-147`) ; la pause globale reste plafonnée par `MAX_WAIT_SEC` (30 s). Lectures et écritures de pools : `team_rosters` / `team_pool_entries` par id de roster, contrôlés côté serveur par `team_pool_read` / `team_pool_write` (membre du groupe pour lire, staff du groupe ou propriétaire du roster pour écrire, `20261113200040_e1_team_shared.sql:97-110`). Ce sont des tables de groupe partagées, pas de la synchronisation d'appareil : la règle « filtrer par uid, jamais la RLS seule » ne s'applique pas ici, et rien de neuf n'est lu hors des rosters demandés.
4. **Données écrites : OK.** Desktop : `saveScoutCache` (`team.ipc.ts:252`) et `writeTieredPool` n'écrivent que pour les `memberId` validés, dans la base locale de l'utilisateur ; rien n'est écrit pour un membre en erreur, et le cache de scout n'est plus enregistré quand une liste a échoué (`:1081`, `:1121`). La synchronisation n'est pas touchée par le lot (filtre uid explicite inchangé, et migration `20261126090000` toujours en attente pour le partage limité au groupe lié). Web : écritures soumises à `team_pool_write` (cf. point 3).
5. **Interface : OK.** Les messages d'erreur ne sont jamais affichés bruts : classés par `scoutErrorKind` puis traduits (`src/store/scoutLive.ts:208`, `ScoutProgressBanner.tsx:98-107`), et rendus en texte React (aucun `dangerouslySetInnerHTML` dans les fichiers du lot). Logs : `[riotFetch]` n'écrit que le code, le type de limite et la clé d'endpoint normalisée ; `[scout]` des compteurs et le nom affiché du membre ; aucun jeton, en-tête ni puuid.
6. **Dépendances : OK.** Aucun changement de `package.json` ni de lockfile (desktop, `web/`, workers). `tsconfig.node.json` ajoute seulement `scoutEngine.ts` à l'inclusion ; `vitest.config.ts` un `hookTimeout`.

### Constats (tous faibles)

| # | Gravité | Fichier:ligne | Scénario | Correctif recommandé |
|---|---|---|---|---|
| F1 | Faible | `electron/main/ipc/team.ipc.ts:901` | Aucun plafond du nombre de scouts simultanés : un renderer compromis peut lancer des centaines de `team:scout-team` (ids différents, 20 membres chacun). Le débit Riot reste tenu par les limiteurs et le worker, mais la file d'attente et la mémoire (listes, JSON des parties en cours) grossissent sans borne dans le main. | Refuser au-delà de 2 ou 3 scouts actifs (`activeScouts.size`) avec une erreur claire. |
| F2 | Faible | `electron/main/riotClient.ts:383` | L'attente avant un nouvel essai utilise le `Retry-After` brut, alors que la pause partagée est plafonnée à 120 s (`:369`). Avec 12 essais en mode proxy, un `Retry-After` anormal (proxy mal configuré, ou Riot en clé directe) bloque un appel de fond pendant des heures ; au-delà de 2^31 ms, `setTimeout` se déclenche tout de suite et les 12 essais partent d'affilée (toujours sous les limiteurs). Antérieur au lot, rendu plus visible par les 12 essais. | `Math.min(retryAfter * 1000, MAX_PROXY_PAUSE_MS)` dans l'attente, ou échouer au-delà, comme sur le web. |
| F3 | Faible | `web/src/scoutingWeb.ts:192`, `:241` | Deux scouts web avec le même `scoutId` : le second écrase le drapeau du premier, et le premier qui se termine retire celui du second : `scoutCancel` ne trouve plus rien et le scout continue jusqu'au bout (budget du joueur consommé). Le desktop refuse ce cas. | Refuser un `scoutId` déjà actif, et ne supprimer que son propre drapeau (`if (activeScouts.get(id) === flag)`), comme `team.ipc.ts:892`. |
| F4 | Faible | `web/src/api.ts:549` | Pas de plafond de 20 membres côté web (seul le desktop le valide) : une liste de 200 ids lance 200 lectures de roster puis un scout de 200 joueurs sur le budget de l'utilisateur. Impact limité à son propre budget (le worker le borne). | Même plafond (`memberIds.length > 20` → erreur) dans `scoutTeam`. |
| F5 | Faible | `electron/main/ipc/team.ipc.ts:902`, `:919` | `count` accepte décimaux et infinis (`z.number()`). Sans effet dangereux aujourd'hui (`noCap`, `Math.max(1, …)`), mais la règle des autres IPC est des entiers bornés. | `z.number().int().min(-1).max(RIOT_LIMITS.MAX_MATCH_IDS_PER_CALL)`. |

### Non vérifié

- Rien n'a été exécuté : ni scout réel contre le proxy, ni tests, ni build packagé (revue du code seulement).
- Pas de `semgrep` (non installé) ni de `npm audit` : inutile pour ce lot, aucune dépendance ne change.
- La QA croisée de Gemini (`docs/notes/antigravity/`) n'a pas été attendue.

---

## 27/11 — Correctifs worker issus de la QA Gemini (lecture seule, rien de modifié ni déployé)

Source : `docs/notes/antigravity/2026-11-27_qa-scout-progressif.md` (B1, B3), confirmés par le Chief. Code relu : `cloudflare/riot-proxy/src/handler.ts`, `budget.ts`, `routing.ts`.

**Verdict : les deux correctifs sont OK sur le plan sécurité, à faire tels que proposés, avec les précisions ci-dessous. `allow-origin: *` reste tel quel.** Tout déploiement du worker se fait avec l'accord de l'utilisateur.

### B1 — `access-control-expose-headers: retry-after, x-rate-limit-type` : **OK**

- **Pas de nouvelle fuite.** Les en-têtes CORS ne limitent que le JavaScript d'un navigateur : tout compte connecté lit déjà ces deux en-têtes avec curl ou depuis le desktop. Les exposer ne donne rien de plus à un attaquant, seulement à notre page web.
- **Ce qu'ils révèlent :** `x-rate-limit-type` dit si la limite atteinte est la sienne (`proxy-user*`) ou la limite commune (`proxy-global`) ; `retry-after` donne au plus la durée d'une fenêtre du budget (≤ 120 s), ou le blocage Riot (plafonné à 3 600 s par `penalize`, `budget.ts:155`). Cela indique, en gros, qu'un autre joueur charge le proxy. Pas d'identité, pas de compteur par joueur. Acceptable.
- **N'exposer que ces deux en-têtes.** Ne pas exposer `x-app-rate-limit-count` / `x-method-rate-limit-count` (transmis depuis Riot, `routing.ts:106-114`). Ils révèlent l'usage de la clé de production et la page web n'en a pas besoin.
- **Toutes les réponses doivent porter l'en-tête :** c'est automatique s'il est ajouté à `CORS_HEADERS` (`handler.ts:57`), qui sert pour `json()`, la réponse `OPTIONS`, le cache R2 et les réponses Riot (`new Headers(CORS_HEADERS)`).
- **Bénéfice côté sécurité :** aujourd'hui, dans un vrai navigateur, `retryAfterSeconds(null)` vaut 1 s. Le web réessaie donc trois fois à 1 s d'intervalle pendant un blocage Riot, au lieu d'attendre. Une fois l'en-tête exposé, le web attend vraiment, avec un plafond (30 s pour la pause globale, 120 s pour la pause de fond).
- **`allow-origin: *` : ne pas le resserrer maintenant.** L'authentification se fait par jeton Bearer, sans cookie, et `allow-credentials` est absent. Un site tiers ne peut pas lire le jeton Supabase (stocké dans l'origine de l'app), et un client hors navigateur ignore CORS de toute façon. Une liste d'origines n'apporterait presque rien et casserait les aperçus, `localhost` et les futurs domaines. Si on veut le faire un jour, ce sera un lot à part, pas avec B1.

### B3 — type distinct pour la réserve de fond : **OK, à une précision près**

- **Ne renommer qu'un seul cas :** `reason === 'window'` **et** `priority === 'background'` → par exemple `proxy-background-reserve`. Les deux autres cas restent `proxy-global` : `riot_backoff` (Riot a vraiment répondu 429, tout le monde doit attendre) et `window` pour un appel interactif (la limite commune est vraiment pleine).
- **Aucun nouvel abus.** Le type ne fait que nommer une décision déjà prise par le worker. Le client connaît déjà sa propre priorité, et le renommage ne lui donne aucun droit de plus.
- **Le vrai sujet, déjà présent avant ce lot (faible, non bloquant) :** `x-nxm-priority` est un indice du client. Seules la maîtrise et les listes `/ids?startTime` sans `endTime` sont forcées en fond (`routing.ts:100-103`). Un client modifié qui omet l'en-tête sur `/lol/match/v5/matches/{id}` (l'essentiel d'un scout) obtient la priorité interactive, donc la réserve de 30 % et toute sa part par joueur. Ce qui le borne : `USER_LIMITER` compte tous les appels, et la part par joueur (`USER_WINDOW_SHARE` 25 %) s'applique quelle que soit la priorité. Un seul compte ne peut donc prendre que sa part. Il faudrait au moins 4 comptes réels (non anonymes) qui trichent pour vider la fenêtre, et retarder les fins de partie des autres. **Recommandation :** suivre dans les métriques la part `interactive` sur les routes de détail par joueur ; envisager plus tard de compter les détails de parties `interactive` dans un plafond plus bas par joueur. Rien à faire pour B3.
- **Côté clients :** `riotClient.ts:371` (desktop) et `riotWeb.ts` (web) doivent classer le nouveau type comme une pause « de fond seulement ». Les anciennes versions retombent sur le comportement actuel (`startsWith('proxy-')` → pause globale côté desktop, `blockedUntil` côté web) : pas de régression pour elles.
- **Tests à ajouter avec le correctif :** un 429 `window` en fond donne le nouveau type ; un 429 `window` interactif et un `riot_backoff` gardent `proxy-global` ; l'en-tête `access-control-expose-headers` est présent sur `json()`, `OPTIONS`, le cache R2 et la réponse Riot.

---

## 28/11 — Migration `20261128120000_rls_performance` (bilan de santé, projet 3 ; non appliquée, production lue seulement)

**Verdict : OK, deux durcissements recommandés et non bloquants (R1, R2).** La migration donne exactement les mêmes accès qu'aujourd'hui. Elle n'ajoute ni fonction, ni `SECURITY DEFINER`, ni `search_path`, ni `grant`. Application en production seulement avec l'accord de l'utilisateur.

Ce que j'ai fait : relu le générateur `scripts/gen-rls-perf-migration.mjs`, le SQL produit, le rollback et `docs/audits/SUPABASE_RLS_PERF_2026-11-28.md`. Sur la production (`zwubyzrfpelhxjjezvrh`), j'ai fait des lectures seules : `pg_policies` des 36 tables, définitions des fonctions `private.*`, droits d'`anon`, `pg_indexes`. Le test `tests/unit/supabaseRlsPerfMigration.test.ts` passe (5/5).

1. **Équivalence des politiques fusionnées : OK.**
   - Les 64 politiques « d'origine » du générateur correspondent une à une à `pg_policies` : même nom, même rôle, même commande, même USING et même WITH CHECK, à la mise en forme près. Toutes sont PERMISSIVE, et aucune politique RESTRICTIVE n'existe sur ces tables.
   - Découpage : SELECT et DELETE reçoivent le USING ; INSERT reçoit le WITH CHECK ; UPDATE reçoit les deux ; le USING sert de WITH CHECK seulement quand il n'y en a pas. C'est la règle de Postgres pour une politique `ALL`.
   - Les morceaux d'une même commande sont réunis par OU, USING avec USING et WITH CHECK avec WITH CHECK. Postgres faisait déjà exactement cela entre politiques permissives.
   - Les WITH CHECK plus stricts que le USING sont conservés, donc rien ne s'élargit à l'écriture :
     - `availability_rules` / `availability_exceptions` : `group_role(group_id, user_id)` ;
     - `group_sharing` et `scrim_availability` : appartenance au groupe ;
     - `team_session_player_objectives` : le joueur doit faire partie du groupe.
   - UPDATE à deux sources :
     - `tasks_update` = (staff OU assigné) en USING et en CHECK, comme avant ;
     - même chose pour `vod_review_assignments_update` (staff OU joueur).
   - Les politiques non touchées restent en place et s'ajoutent toujours par OU, par exemple `sync_records_insert_own` / `update_own`, `team_discussion_read`, `calendar_event_requests_update`, `team_session_feedback_read`.
   - Aucun nom créé n'existe déjà sur ces tables, et aucun index `*_fk_idx` n'existe en production.
2. **`TO public` → `TO authenticated` : confirmé, `anon` n'a jamais eu d'accès par ces politiques.**
   - Neuf politiques étaient `TO public`, sur huit tables : `announcements`, `availability_*`, `calendar_event_attendees`, `calendar_events`, `group_fundamentals`, `team_session_objectives`, `team_session_reviews`.
   - Leurs conditions passent toutes par `group_role`, `has_group_role` (et donc `is_group_staff`, `can_edit_calendar`, `can_manage_session`), `can_prepare_session` ou `user_id = auth.uid()`. Toutes filtrent `group_members.user_id = p_user`, avec `p_user` qui vaut `auth.uid()` par défaut.
   - Pour `anon`, `auth.uid()` est NULL : la condition est fausse ou NULL, donc aucune ligne. Aucune n'a de branche `true`, de lien public ou de partage anonyme.
   - `anon` garde les droits de table par défaut de Supabase, mais la RLS ne lui laissait déjà rien. La migration lui retire simplement ces politiques.
   - Aucun client n'en dépend : le bot Discord et les Edge Functions (`redeem-invite`, `team-calendar-ics`, `team-report`, `web-handoff`, `delete-account`, `verify-member-puuid`) utilisent la clé `service_role`, qui ignore la RLS. Les liens d'invitation et les pages partagées passent par ces fonctions ou par des tables hors de la migration (`group_invites`, `report_shares`).
   - Les comptes anonymes de Supabase Auth ont le rôle `authenticated` : rien ne change pour eux non plus.
3. **Rollback : OK.**
   - Il supprime les politiques fusionnées et recrée les originales avec leur texte, leurs rôles d'origine (`public` compris) et `as permissive`.
   - Il remet `auth.uid()` dans les 15 `alter policy` et supprime seulement les 70 nouveaux index, qui n'existaient pas avant.
4. **`SECURITY DEFINER` / `search_path` : rien d'introduit.** La migration ne fait que des `drop policy`, `create policy`, `alter policy` et `create index`. Les fonctions appelées existent déjà, sont toutes `SECURITY DEFINER` avec `search_path=''`, et ne changent pas.

### Durcissements recommandés (non bloquants, Back-end)

| # | Gravité | Fichier | Scénario | Correctif |
|---|---|---|---|---|
| R1 | Faible | `supabase/migrations/20261128120000_rls_performance.sql` (section 1) | Les `drop policy if exists` ne disent rien si un nom a changé en production entre aujourd'hui et l'application. L'ancienne politique resterait alors à côté de la nouvelle : les accès seraient toujours l'union des deux, donc sans perte, mais une modification faite entre-temps échapperait à la revue. | Au début, un bloc `do $$ … $$` qui vérifie la présence des 64 politiques attendues dans `pg_policies` et fait `raise exception` sinon. À défaut, juste avant d'appliquer, relancer la requête `pg_policies` de cette revue et la comparer au générateur. |
| R2 | Faible | `supabase/rollback/20261128120000_rollback.sql` | Le rollback se lance à la main, et le fichier n'a pas de `begin; … commit;`. S'il s'arrête au milieu, une table peut rester sans ses politiques d'écriture (accès refusé, pas élargi) jusqu'à la fin de la relance. | Mettre le rollback dans `begin; … commit;`, au moins dans le générateur. |

**Après l'application :** relancer les advisors (sécurité et performance) et vérifier que `pg_policies` compte une politique par commande sur les 31 tables.

Note : pendant la revue, j'ai relancé `node scripts/gen-rls-perf-migration.mjs`, qui réécrit les trois fichiers générés. Le générateur est déterministe, le nombre de lignes est identique (551, 415, 88) et le test passe ; je n'ai rien modifié d'autre.

## 28/11/2026 — Suppression des sessions d'équipe (migration 20261128150000, non appliquée)

**Verdict : OK, aucun défaut bloquant.** Fichiers revus : `supabase/migrations/20261128150000_team_session_delete.sql`, `supabase/rollback/20261128150000_rollback.sql`, `electron/main/cloud/teamSessions.ts:91`, `electron/main/ipc/teamSession.ipc.ts:64-66`, `electron/preload/index.ts:172`, `src/lib/teamSessionHistory*.ts`, `web/src/teamSessionHistoryWeb.ts:20`, `tests/unit/teamSessionDelete.test.ts` (20/20).

**Exécution réelle en production, annulée.** La migration et les scénarios ont tourné dans un seul bloc `DO` terminé par une exception, ce qui a annulé tout le bloc. Une requête de lecture faite ensuite confirme que la fonction et la table n'existent pas, que les sessions et le rôle de test sont intacts et que le déclencheur n'a pas changé. Résultats :
- `anon` : 42501, `execute` refusé (droits : `authenticated` et `service_role` seulement).
- Utilisateur connecté mais non membre : `not_found`, aussi bien pour une session réelle d'un autre groupe que pour un id inventé. On ne peut donc pas découvrir les ids d'une autre équipe.
- `DELETE` direct par l'API REST, par un non-membre comme par un membre du staff : 0 ligne (`team_sessions` n'a que des politiques SELECT et UPDATE). La table `private.team_session_deletions` est illisible pour `authenticated` (42501).
- Staff (propriétaire) : la session terminée est supprimée. Une session en cours est refusée (`not_ended`). Les doublons et `null` sont ignorés. Le créneau du Planning reste, son id est noté dans `team_session_deletions`, et modifier ensuite ce créneau ne recrée pas la session.
- Le même membre repassé joueur (`staff_roles` vide) : refusé (`not_staff`). Avec 101 ids : `TOO_MANY`.

**Points vérifiés en lecture sur la production :**
- **Élévation de rôle :** un joueur ne peut pas se donner un rôle staff. La politique `members_update_self_profile` ne vérifie que `role`, mais `authenticated` n'a le droit UPDATE que sur 6 colonnes de profil, et `staff_roles` n'en fait pas partie.
- **Cascades :** seules les 9 tables `team_session_*` dépendent de `team_sessions`, et `team_session_reviews` et `team_session_objective_results` dépendent aussi de `team_session_games`. Aucune autre table ne pointe vers elles (les `session_id` de `vod_review_*` ne les référencent pas). Les parties et statistiques des joueurs (`sync_records`, base locale) et les vidéos ne sont pas touchées.
- **Fonctions :** les deux fonctions créées sont `security definer` avec `search_path = ''`. Elles appellent `private.group_role` et `private.has_group_role` (définies de la même façon) avec l'id de l'appelant passé explicitement.
- **Second déclencheur :** `auto_create_team_session` ne réagit qu'aux nouveaux créneaux (INSERT), il ne recrée donc pas une session supprimée.

**Rollback : correct.** Il retire la fonction, remet le corps exact du déclencheur actuel (comparé à la production) puis supprime la table.

**Faibles, non bloquants :**
- **T1 :** le rollback dit « Run it as one transaction » mais ne contient pas `begin; … commit;`. Même recommandation que R2 du 28/11.
- **T2 :** `for update` est pris avant le contrôle d'appartenance. Un non-membre peut donc verrouiller un court instant la ligne d'un autre groupe, le temps de son appel (100 ids au plus). Effet négligeable. Pour l'éviter, faire le contrôle d'appartenance avant le verrou.
- **T3 :** `exception when others` répond `error` sans rien journaliser. Si un incident survient, il faudra le reproduire pour le diagnostiquer.

Non vérifié : l'interface (affichage du bouton selon `canDelete`), et le comportement avec un vrai jeton passé par PostgREST plutôt qu'avec des claims simulées.

## 29/11/2026 — Données d'équipe en temps réel (migration 20261129120000, non appliquée)

**Verdict : OK avec un correctif conseillé (M1), rien de bloquant.** Fichiers revus : `supabase/migrations/20261129120000_realtime_shared_team_data.sql`, `supabase/rollback/20261129120000_rollback.sql`, `src/lib/realtimeCore.ts` (REALTIME_TABLES lignes 86-131, plan de canaux 174-192, reconnexion 334-344).

**Fuite d'une équipe à l'autre (INSERT et UPDATE) : aucune.** Realtime n'envoie une modification à un abonné que si les politiques de lecture de cet abonné l'autorisent à lire la ligne. Le filtre `group_id=eq.…` du client ne compte pas pour la sécurité. Vérifications en lecture sur la production :
- **Politiques de lecture :** les 40 tables ont la RLS activée, et chacune limite la lecture aux membres du groupe, au staff ou à l'auteur (`private.group_role`, `is_group_staff`, `team_session_group`, `vod_session_group`, `scrim_group`, `can_prepare_session`). Aucune politique n'est ouverte à tous. La migration refuse en plus de publier une table sans RLS.
- **Test dans un bloc annulé :** un utilisateur connecté mais non membre lit 0 ligne dans chacune des 40 tables. Un membre repassé joueur lit 0 ligne des données réservées au staff (`staff_notes`, `trial_candidates`, `trial_evaluations`, `dev_plans` et `assigned_objectives` des autres joueurs) et toutes les données d'équipe.
- **Limite du test :** la production n'a qu'un seul groupe, donc le cas « membre d'une autre équipe » n'a pas pu être testé avec de vraies données. Il ne dépend que des mêmes fonctions d'appartenance, déjà vérifiées.
- **Données personnelles :** les colonnes diffusées sont celles que l'API REST rend déjà lisibles aux coéquipiers (`group_members` : riot_id, puuid, rôles). Les données de santé (`wellbeing_checkins`) et `sync_records` restent hors publication.

**M1 (moyen, non bloquant) : les événements DELETE ne passent pas par la RLS.** C'est documenté par Supabase : à la suppression d'une ligne, la clé primaire de l'ancienne ligne part vers tout abonné de la table, sans contrôle de lecture. Les apps ne s'abonnent pas aux DELETE, mais n'importe qui peut le faire :
- un utilisateur connecté de n'importe quelle équipe ;
- un visiteur non connecté avec la clé publique de l'app, puisque `anon` a le droit SELECT sur ces tables.

Pour 6 tables ajoutées, la clé primaire contient un `user_id` : `group_members` (group_id, user_id), `scrim_availability`, `calendar_event_attendees`, `team_session_feedback`, `team_session_attendance` et `team_session_player_objectives`. C'est déjà le cas pour `calendar_event_responses`, publiée depuis le 20/11. Un observateur extérieur peut donc voir qui quitte quelle équipe, ou qui retire sa présence, sous forme d'ids uuid. Le contenu des lignes ne fuit pas.

Correctifs proposés :
1. `revoke select on` ces 7 tables `from anon` : `anon` n'y a aucun accès par la RLS (vérifié le 28/11), donc l'app n'est pas touchée. Il reste à vérifier, après le changement, que Realtime refuse alors l'abonnement d'`anon`.
2. Pour la partie qui reste entre utilisateurs connectés : soit l'accepter (ids opaques, sans contenu), soit retirer `group_members` de la publication et laisser `groups` et `team_rosters` déclencher le rechargement.

**Charge et coût :**
- **Canaux :** 2 + 2 × (nombre de groupes) par app ouverte, sur une seule connexion, soit environ 50 abonnements `postgres_changes` par utilisateur. Le plafond du plan gratuit est de 100 canaux par connexion.
- **Messages :** un message n'est livré qu'aux abonnés autorisés à lire la ligne. Le volume suit donc à peu près le nombre de modifications multiplié par la taille de l'équipe, loin des 2 millions de messages par mois et des 100 messages par seconde du plan gratuit.
- **Limite à surveiller :** 200 connexions simultanées au plus en gratuit, soit environ 200 apps ouvertes en même temps. Au-delà, les connexions sont refusées et les apps repassent sur la relecture toutes les 3 minutes ; la reconnexion attend de plus en plus longtemps entre deux essais.
- **Coût :** le plan gratuit ne facture pas de dépassement, donc 0 €, dans le plafond de 2 €.
- **Charge de la base :** chaque modification d'une table sans filtre de groupe (15 tables en `rls`) déclenche le contrôle de lecture de chaque abonné connecté. C'est négligeable aujourd'hui, à mesurer vers 300 utilisateurs.

**Rollback : correct.** Aucune des 40 tables n'était publiée avant (vérifié en production), donc les retirer de la publication ne touche pas les 6 tables du 20/11.

Non vérifié : le flux Realtime réel, avec deux comptes connectés à deux équipes. Le contrôle de lecture a été reproduit en SQL, sans passer par le serveur Realtime.

## 29/11/2026 — Tryouts, joueurs invités, titulaires et remplaçants (migration 20261129200000, non appliquée)

**Verdict : NON en l'état, à cause d'un défaut bloquant (B1, la fusion). Le reste est OK.** Fichiers revus : `supabase/migrations/20261129200000_tryouts_guests_lineup.sql`, `supabase/rollback/20261129200000_rollback.sql`, `supabase/functions/resolve-guest-puuid/index.ts`, `src/lib/tryoutsLogic.ts` (parseGuestInput), `electron/main/ipc/tryouts.ipc.ts`.

**Exécution réelle en production, annulée.** La migration et les scénarios ont tourné dans un seul bloc `DO` terminé par une exception (PG 17.6). Une lecture faite ensuite confirme qu'aucune table ou fonction ne reste, que les politiques d'origine sont là et que les membres sont intacts. Résultats :
- **Joueur :** `add_group_guest` et `remove_group_guest` répondent FORBIDDEN. L'INSERT direct sur `group_guest_players` et sur `trial_candidates` est refusé (42501). Il lit 0 dossier d'essai, même après la fusion, et voit bien l'invité dans l'effectif.
- **Non-membre :** `remove_group_guest` répond NOT_FOUND et il voit 0 invité. On ne peut pas découvrir les ids d'une autre équipe.
- **Analyste :** il lit les dossiers d'essai, mais son UPDATE ne modifie aucune ligne.
- **Propriétaire :** l'ajout fonctionne, le doublon de Riot ID (casse et espaces ignorés) répond DUPLICATE, une plateforme inventée répond INVALID, `record_guest_games` accepte une partie valide et répond INVALID à un id malformé.
- **Retrait d'un invité :** l'invité et ses parties sont supprimés, mais son dossier d'essai reste (voir F2).

**B1 (bloquant) : la fusion avec un compte réel peut être détournée** (`20261129200000_tryouts_guests_lineup.sql:105-135` pour le déclencheur, `resolve-guest-puuid/index.ts:96-110` pour la fusion faite par l'edge function).
- Le statut `verified` de `group_members.puuid` prouve seulement que le Riot ID déclaré existe. `verify-member-puuid` le résout sans aucune preuve que le compte appartient au membre (limite déjà connue du #38).
- Scénario testé : un simple joueur du groupe déclare le Riot ID d'un invité (`riot_id` fait partie des colonnes qu'il peut modifier), puis la vérification écrit le même puuid avec le statut `verified`.
- Conséquences observées : l'invité est fusionné dans le compte du joueur et quitte l'effectif, le joueur prend sa place de titulaire, et le dossier d'essai de l'invité passe à son `user_id`. Le joueur ne peut toujours pas lire les notes (0 ligne), mais il récupère l'historique et la place de l'invité.
- Aucune RPC ne permet d'annuler une fusion.
- Correctif proposé : plus de fusion automatique. Le déclencheur et l'edge function ne font que proposer la fusion (par exemple une colonne `merge_candidate_user_id`), et une RPC `confirm_guest_merge` réservée à `can_manage_roster` la valide. Ajouter aussi une RPC pour annuler une fusion.

**Points OK :**
- **Seul le staff écrit, et c'est contrôlé côté serveur.** L'écriture passe uniquement par des RPC `security definer` avec `search_path=''`, qui vérifient `can_manage_roster` (propriétaire, coach, manager). La table n'accorde à `authenticated` que la lecture, et rien à `anon`. Les dossiers d'essai sont lisibles par le staff et l'analyste, modifiables par le staff seulement. La colonne `lineup` n'est pas modifiable directement.
- **Les notes restent invisibles** aux joueurs et aux candidats : aucune politique ne s'appuie sur `trial_candidates.user_id`.
- **L'edge function n'est pas un proxy Riot ouvert.**
  - Elle exige une session (`getUser`), un `guestId` au format uuid et le rôle propriétaire, coach ou manager dans le groupe de l'invité. Un invité d'un autre groupe répond 404.
  - Elle n'appelle qu'un seul endpoint (account by-riot-id), avec un Riot ID lu en base (borné par des contraintes, passé par `encodeURIComponent`) et une région choisie dans une liste fixe.
  - Elle ne détient aucune clé Riot : elle appelle le proxy avec le jeton de l'appelant, donc la limite d'appels par utilisateur du proxy s'applique. CORS est limité à la liste des origines autorisées.
- **Lien op.gg : pas d'injection ni de SSRF.** Le lien est seulement découpé côté client (`parseGuestInput`), jamais appelé. Seuls le nom et le tag en sortent, validés par l'IPC (zod) puis par les contraintes de la base.
- **Rollback correct** : ordre des suppressions bon, statuts et politiques e10 rétablis. Le 28/11 ne touche que les index de ces tables, sans conflit.

**Faibles, non bloquants :**
- **F1 :** l'edge function n'a pas de limite d'appels propre. Elle dépend de celle du proxy, qui suffit aujourd'hui.
- **F2 (RGPD) :** retirer un invité garde son dossier d'essai (nom, notes du staff), et un invité fusionné garde son puuid sans limite de durée. Le décider explicitement (proposer la suppression du dossier au retrait) et l'écrire dans `docs/contracts/tryouts.md` et dans la politique de confidentialité.
- **F3 :** le rollback dit « Run it as one transaction » mais ne contient pas `begin; … commit;` (même remarque que T1).
- **F4 :** le plafond de 30 invités peut être dépassé de peu par deux ajouts simultanés. Négligeable.

Non vérifié : l'edge function n'a pas été exécutée (elle n'est pas déployée et je n'ai fait aucun appel Riot) ; l'interface.

### 29/11 — Contre-revue du correctif M1 (migration 20261129120000 modifiée)

**Verdict : OK.** Testé en production dans un bloc annulé. Une lecture faite ensuite confirme que la colonne, la fonction et les abonnements de test n'existent pas, et que les 4 membres et le droit SELECT d'`anon` sont intacts.

**Déclencheur `private.groups_touch_members_changed` :**
- Il est `security definer` avec `search_path=''`, et sa fonction n'est appelable par aucun utilisateur.
- Une modification qui ne change rien ne déclenche aucune écriture sur `groups`.
- Quatre membres modifiés puis un départ, dans la même transaction, donnent une seule écriture sur `groups`, grâce au test `is distinct from now()`.
- `groups` n'a aucun déclencheur, donc pas de boucle possible.
- Supprimer un groupe qui a des membres fonctionne : la cascade passe sans erreur.
- Entre deux transactions, chaque modification de profil d'un membre (icône, carte, puuid) envoie une mise à jour de `groups` et recharge le Lobby de l'équipe. Ce rythme suit les actions des membres, ce qui est acceptable.

**Colonne `groups.members_changed_at` :** pas de fuite. Elle n'est lisible que par les membres (la RLS de `groups` donne 0 groupe à un non-membre) et ne contient qu'une date.

**Refus d'`anon`, précision :** Realtime ne refuse pas l'abonnement d'`anon` aux DELETE. Son contrôle 401 exclut explicitement DELETE (`realtime.apply_rls`). En revanche, `old_record` ne garde que les colonnes que le rôle peut lire (`has_column_privilege`). Test avec `realtime.apply_rls` sur un DELETE simulé de `calendar_event_responses` :
- `anon` reçoit `old_record: null, columns: null`, donc ni `user_id` ni `event_id`. Le correctif est efficace.
- Un utilisateur connecté d'une autre équipe reçoit encore `{event_id, user_id}`. C'est le reste accepté de M1, et `group_members` n'est plus publiée.

**Rollback : correct.** Il retire le déclencheur, la fonction et la colonne, et rend le droit SELECT à `anon` sur 6 tables (`team_session_player_objectives` ne l'avait pas, ce qui a été vérifié le 29/11). Il ne contient toujours pas `begin; … commit;` (T1).

### 29/11 — Contre-revue du correctif B1 (tryouts, migration 20261129200000 modifiée)

**Verdict : OK, B1 est levé.** Fichiers relus :
- `20261129200000_tryouts_guests_lineup.sql`, lignes 66-74 (colonnes), 119-157 (déclencheur de proposition) et 473-556 (`confirm_guest_merge`, `undo_guest_merge`) ;
- `resolve-guest-puuid/index.ts:97-110`, qui ne fait plus que proposer (`member_match`) ;
- le rollback, qui retire les deux RPC, le nouveau déclencheur et l'ancien.

**Test dans un bloc annulé sur la production**, avec le déclencheur et les deux RPC copiés tels quels du fichier ; le reste du schéma est réduit à ce que le test utilise. Une lecture faite ensuite confirme que la production est intacte. Résultats :
- **L'attaque B1 ne fusionne plus.** Le joueur déclare le Riot ID de l'invité : cela ne crée qu'une proposition (`merge_candidate_user_id` = le joueur). `merged_user_id` reste vide, le dossier d'essai garde `user_id` vide et le joueur n'obtient pas la place de titulaire.
- **Un non-staff ne peut ni confirmer ni annuler.** Le joueur reçoit FORBIDDEN pour `confirm_guest_merge` comme pour `undo_guest_merge`. Un non-membre reçoit NOT_FOUND.
- **Le staff ne peut pas rattacher n'importe qui.** Confirmer avec un membre qui n'a pas ce puuid vérifié répond NOT_MATCHING. Une seconde confirmation répond ALREADY_MERGED, et annuler une fusion qui n'existe pas répond NOT_MERGED.
- **Confirmation :** l'invité est fusionné, le joueur prend sa place de titulaire et le dossier d'essai passe à son compte. Les indicateurs `merge_took_lineup` et `merge_took_trial` sont mis à vrai.
- **L'annulation est complète.** L'invité revient dans l'effectif, la place de titulaire est retirée, le `user_id` du dossier d'essai est vidé et les indicateurs repassent à faux.
- **Rien n'est révélé au déclarant** avant la confirmation : il lit toujours 0 dossier d'essai. La ligne de l'invité (Riot ID, puuid) lui était déjà visible, comme à tout le groupe. La proposition indique seulement à l'équipe que ce membre a déclaré ce Riot ID.

**Faibles :**
- Après une annulation, la proposition n'est pas recréée tant que le puuid du membre ne change pas. Ce n'est pas gênant : la confirmation ne dépend pas de la proposition.
- Le rollback ne contient toujours pas `begin; … commit;` (T1).

## 29/11/2026 — Lot Supabase Pro (sauvegardes de 200 Mo, lecture par pages ; migration 20261129230000, non appliquée)

**Verdict : OK avec un correctif à faire en même temps (P1).** Fichiers revus :
- `supabase/migrations/20261129230000_backups_bucket_pro_limit.sql` et son rollback ;
- `electron/main/cloud/cloudBackup.ts`, lignes 17-24 et 57-90 ;
- `src/lib/supabasePages.ts` ;
- `docs/audits/AUDIT_SUPABASE_PRO.md`.

**État de la production (lecture) :**
- Le bucket `backups` est privé, limité à 50 Mo et à `application/gzip`.
- Trois politiques le protègent : lecture, envoi et suppression limités au dossier `<uid>/` de l'utilisateur, pour `authenticated` seulement. Aucune politique UPDATE.
- 8 fichiers pour 0,2 Mo au total, 3 fichiers au plus par compte, aucun fichier orphelin, 6 comptes, aucun compte anonyme.

**P1 (moyen, préexistant, aggravé par ×4) : le serveur n'impose aucun quota.**
- La limite de 10 copies n'existe que dans l'app : `pruneOldBackups` supprime les plus anciennes après l'envoi.
- Avec son propre jeton, n'importe quel compte peut envoyer directement à l'API Storage un nombre illimité de fichiers dans son dossier, sans ligne dans `cloud_backups`. Le type gzip n'est que l'en-tête déclaré, il n'est pas contrôlé.
- À 200 Mo par fichier, environ 500 envois suffisent à remplir les 100 Go inclus dans Pro. Avec le spend cap, cela ne coûte rien, mais le Storage serait bloqué pour tout le monde. Sans le spend cap, ce serait facturé. Le pire cas n'est donc pas « 2 Go par compte » : il n'a aucune limite.
- Même chose pour la sortie de données (egress) : un compte peut retélécharger ses propres fichiers en boucle.
- Correctif proposé, dans la même migration : une politique INSERT qui exige aussi `private.backup_object_count((select auth.uid())) < 12`. La fonction est `security definer` avec `search_path=''` et compte `storage.objects` pour `bucket_id='backups'` et `(storage.foldername(name))[1] = uid`. On garde 2 places de marge pour l'envoi qui précède la suppression des anciennes. Cela borne un compte à environ 2,4 Go.
- Option plus simple : rester à 50 Mo tant qu'aucune sauvegarde n'en approche. Elles pèsent environ 20 Ko aujourd'hui.

**Limite globale de taille de fichier (tableau de bord) :** la passer à 200 Mo ne pose pas de problème de sécurité, puisque chaque bucket garde sa propre limite. `group-logos` a sa propre limite de 512 Ko (vérifié en production), donc rien ne change pour lui.

**Lecture par pages (`supabasePages.ts`) : OK.** Les requêtes sont les mêmes et restent filtrées par la RLS. Le plafond de garde (20 000 et 2 000 lignes) est conservé, avec au plus 20 pages par appel et 4 lectures en parallèle. Rien ne change pour la sécurité.

**Rollback : correct.** Les fichiers déjà envoyés restent lisibles, et l'app doit revenir à 50 Mo dans la même release.

**Addendum du 29/11 : plafond de 250 Mo par compte (`cloudBackupPrune.ts`), réponse à Back.** Ce plafond est imposé par le client seulement, donc il ne règle pas P1 : une personne qui appelle l'API Storage directement n'y est pas soumise. Il faut un plafond côté serveur.

Je recommande de le mettre dans la politique INSERT plutôt que dans un déclencheur sur `storage.objects`. Le schéma `storage` appartient à `supabase_storage_admin`, Supabase déconseille d'y ajouter des déclencheurs, et ils pourraient être perdus lors d'une mise à jour de Storage. La condition à ajouter :

`with check (bucket_id = 'backups' and (storage.foldername(name))[1] = (select auth.uid())::text and private.backup_quota_ok((select auth.uid())))`

La fonction `private.backup_quota_ok(uid)` :
- est `security definer`, `stable`, avec `search_path=''` ;
- renvoie vrai si le dossier de l'utilisateur contient moins de 12 objets et si la somme de `metadata->>'size'` de ses objets existants est inférieure à 250 Mo.

La taille du fichier en cours d'envoi n'est pas connue au moment de la politique. Le pire cas est donc 250 Mo plus un fichier de 200 Mo, soit environ 450 Mo par compte.

À tester dans un bloc annulé avant d'appliquer, avec un INSERT simulé dans `storage.objects` exécuté en tant qu'`authenticated`.

**Contre-revue du correctif P1 (29/11) : OK, P1 est levé.** Migration `20261129230000` relue avec son rollback, puis exécutée dans un bloc annulé sur la production. Une lecture faite ensuite confirme que la production est intacte : limite à 50 Mo, pas de fonction ajoutée, politique d'origine, 8 fichiers. Résultats :
- **Fonction :** `private.backup_quota_ok()` appartient à `postgres`, qui a `BYPASSRLS` (vérifié), donc le comptage n'est pas filtré par la RLS. Elle ne prend aucun argument et ne compte que le dossier de l'appelant. `anon` ne peut pas l'exécuter (42501).
- **Nombre de fichiers :** un compte qui en avait déjà 3 a pu en ajouter 9, et le 13e envoi a été refusé (42501).
- **Taille :** deux fichiers de 130 Mo ont été acceptés, puis un envoi suivant, même de 1 octet, a été refusé, puisque 260 Mo dépassent les 250 Mo.
- **Isolement des comptes :** les fichiers d'un compte n'entament pas le quota d'un autre, et l'envoi dans le dossier d'un autre compte reste refusé.
- **Rollback :** il remet la politique exacte de la production (texte comparé à `pg_policies`), repasse la limite à 50 Mo et supprime la fonction. Il ne contient toujours pas `begin; … commit;` (T1).

**Pas encore vérifié :** le chemin réel de l'API Storage (le contrôle de la politique pendant un vrai envoi). Le test a été fait par des INSERT en tant qu'`authenticated`, ce qui reproduit le contrôle de la politique. Deux envois simultanés peuvent dépasser le plafond d'un fichier, ce qui est négligeable.
- **Dernière version, relue :** la seule différence avec la version testée est le passage de `<=` à `<` sur le plafond de 250 Mo, plus strict et sans effet sur les résultats ci-dessus. L'absence d'argument (`uid`) est validée : c'est plus sûr, puisque la fonction ne peut renseigner que sur l'appelant. Le schéma `private` n'est de toute façon pas exposé par l'API REST.

## 29/11/2026 — Détails des parties d'équipe des invités (T-6, migration 20261129235000)

Fichiers : `supabase/migrations/20261129235000_guest_games_details.sql`, `supabase/rollback/20261129235000_rollback.sql`. Revue demandée par Back. Rien n'est appliqué ni commité.

**Verdict : OK, aucun défaut bloquant.**

Test sur la production, dans un bloc annulé (migration, scénarios, rollback, ancienne fonction rejouée, puis `raise exception`). Une lecture seule faite ensuite confirme que la production n'a pas changé : 9 colonnes, pas de fonction privée, 0 invité, 0 partie, rôles intacts.
- **Staff (owner) :**
  - une partie complète est ajoutée (1).
  - Un renvoi avec d'autres détails et un autre résultat donne 0 : rien n'est écrasé.
  - Une ancienne ligne sans détails est complétée.
  - Une ancienne ligne avec un nombre de coéquipiers différent ne reçoit que le champion et le K/D/A, pas les tableaux.
  - Un doublon dans un même lot passe sans erreur, et une partie sans détails est acceptée.
- **Accès refusés :**
  - Un UPDATE direct par authenticated est refusé (42501).
  - `private.guest_game_teammates_ok` n'est pas exécutable par authenticated (42501).
  - La contrainte de vérification fonctionne quand même, car l'écriture passe par la fonction `security definer`.
- **17 entrées invalides, toutes en `INVALID` :**
  - champion en HTML ;
  - kills à 300, à -1, à 99999, à 1.5 ;
  - K seul ;
  - puuids en chaîne, en nombres, en tableau imbriqué, trop courts, ou contenant une apostrophe ;
  - noms seuls, noms avec un caractère de contrôle, noms de 33 caractères, noms vides, noms en objet ;
  - nombre de coéquipiers incohérent.
- **Autres rôles :**
  - Un joueur (manager rétrogradé) reçoit FORBIDDEN et lit les 5 lignes du groupe.
  - Un authentifié hors groupe reçoit FORBIDDEN et lit 0 ligne.
  - anon est refusé à l'exécution (42501) et à la lecture (42501).
- **ACL :** `record_guest_games` est exécutable par authenticated et service_role seulement, en `security definer`.
- **Rollback :**
  - Il retire les 6 colonnes et la fonction privée, et garde les 5 parties.
  - L'ancienne fonction accepte ensuite un envoi qui contient encore les détails : un client récent reste compatible.
  - Le fichier de rollback est bien encadré par `begin`/`commit` (point F3 corrigé ici).
- La table n'est dans aucune publication temps réel.

Constats de faible gravité, non bloquants :
- **G1.** `teammate_puuids` et `teammate_names` ne sont pas comparés au roster du groupe. Un membre du staff peut enregistrer n'importe quel puuid de format valide et n'importe quel nom de 1 à 32 caractères. Ces données ne sont visibles que par les membres du groupe, et le format est borné.
  - Risque : de faux coéquipiers dans une fiche d'essai, posés par un staff qui est déjà de confiance.
  - Le front doit afficher les noms en texte, jamais en HTML (React échappe déjà).
- **G2 (RGPD, suite de F2).** `teammate_names` garde le nom de jeu d'un joueur qui a quitté le groupe, tant que la fiche de l'invité existe. Supprimer l'invité supprime ses parties (`on delete cascade`, vérifié dans 20261129200000).
  - C'est un nom de jeu Riot public, et seulement en repli.
  - À citer dans la politique de confidentialité avec la durée de conservation des fiches d'essai, ou à purger quand un membre part.
- **G3 (fonctionnel).** Un détail déjà enregistré ne peut plus être corrigé, puisque la fonction ne fait que compléter.
  - Dans un lot qui contient des doublons, la ligne retenue est arbitraire (`distinct on` sans `order by`).

Non vérifié : le test pglite de Back (`scripts/test-guest-games-details.mjs`), que je n'ai pas relancé, et l'affichage côté front.

## 29/11/2026 — Formulaire « Demander l'accès » du site (S-2, migration 20261130090000)

Fichiers : `supabase/migrations/20261130090000_access_requests.sql`, `supabase/rollback/20261130090000_rollback.sql`, `site/accessHandler.ts`, `site/worker.ts`, `cloudflare/shared/accessRequest.ts`, `cloudflare/discord-bot/src/index.ts` et `site/wrangler.toml`. Revue demandée par Back. Rien n'est appliqué ni déployé.

**Verdict : OK sur le schéma, sous réserve de M1, M2 et M3 (à trancher avant le déploiement).**

Test sur la production dans un bloc annulé (migration, scénarios, rollback, `raise exception`). Une lecture seule faite ensuite confirme : pas de table, pas de fonction, toujours 9 tâches cron.
- **service_role :**
  - Le trigger force `status`, `notified_at` et `created_at`, même quand l'appelant envoie `invited` ou une date d'il y a 300 jours.
  - Le même Riot ID en casse différente donne `access_duplicate`. Une 4e demande de la même IP dans l'heure donne `access_rate_limit`.
  - Une IP en clair et un contact Discord `<@123>` sont refusés (23514).
  - L'UPDATE de `notified_at` est permis.
- **Plafond global :** après 300 demandes en 24 h, la 301e, légitime, est refusée.
- **Purge :**
  - Elle met `ip_hash` à null au-delà de 2 jours et supprime les demandes au-delà de 180 jours. Vérifié dans un second bloc annulé, la 179e journée est gardée.
  - La tâche cron est `40 3 * * *`.
- **anon et authenticated :** SELECT, INSERT et la purge sont refusés (42501). Aucune politique, la table n'est dans aucune publication, et l'ACL ne compte que postgres et service_role.
- **Rollback :** il retire la table, les deux fonctions et la tâche cron, sans toucher aux 9 autres tâches.

Constats moyens :
- **M1 (moindre privilège).** Le Worker du site garde une clé `sb_secret` qui donne le rôle service_role sur toute la base : contournement de la RLS partout et administration d'auth.
  - Le commentaire dit qu'elle « ne sert qu'à insérer », mais c'est un usage, pas une limite. Le Worker du site traite tout le trafic public (`run_worker_first = true`), et une fuite de sa clé exposerait toute la base.
  - Proposition : une RPC `public.submit_access_request(p_token text, …)` en `security definer`, accordée à anon, qui compare le sha256 de `p_token` à une valeur de `private`. Le Worker ne garde alors que la clé publishable et ce jeton.
  - Une fuite du jeton ne permettrait plus que des insertions, dans les plafonds du trigger.
- **M2 (RGPD, contact dans Discord).** L'e-mail ou le pseudo Discord et le message sont copiés dans un salon Discord. Supabase purge à 180 jours, mais la copie Discord n'est jamais supprimée, chez un sous-traitant hors UE.
  - Acceptable seulement si la politique de confidentialité le dit, avec la durée de conservation dans Discord.
  - Plus simple : ne poster que le Riot ID, la région, le rôle et la langue, avec la mention « contact dans le tableau de bord ».
- **M3 (disponibilité).** La limite par IP utilise l'adresse complète. En IPv6, un attaquant qui change d'adresse dans son /64 la contourne.
  - Il peut alors remplir le plafond global de 300 en 24 h : les vraies demandes sont refusées pendant 24 h et 300 messages arrivent dans le salon du staff.
  - Correctif : hacher le préfixe /64 pour l'IPv6, et ajouter une règle WAF de limitation de débit Cloudflare sur `/api/access`. Le plan gratuit en inclut une, et elle bloque avant le Worker.
  - Coût : aucun euro. Le plan Workers gratuit s'arrête net à 100 000 requêtes par jour, pour tout le compte : proxy Riot, application web, bot et site.
  - Une boucle peut donc couper ces services jusqu'à minuit UTC. C'est déjà vrai pour n'importe quelle page du site (`run_worker_first`), et la même règle WAF étendue au site couvre les deux cas.

Constats faibles :
- **L1.** En cas d'échec de l'insertion, le Worker journalise 300 caractères de la réponse PostgREST. Pour une violation de contrainte, ce texte contient « Failing row contains (…) », donc le contact, qui se retrouve dans les journaux Cloudflare. Ne journaliser que le code.
- **L2.** `grant execute … purge_access_requests() to service_role` ne sert à rien : service_role n'a pas USAGE sur `private` (vérifié : 42501). La tâche cron tourne en postgres et fonctionne.
- **L3.** Les compteurs du trigger ne sont pas verrouillés : une rafale parallèle peut dépasser 3 demandes par heure, toujours dans le plafond global. Correctif possible : `pg_advisory_xact_lock(hashtext(new.ip_hash))`.
- **L4.** Le bot pose `notified_at` avant de poster. Si Discord échoue, la demande n'est jamais annoncée, mais elle reste dans Supabase. Ajouter `flags: 4` (SUPPRESS_EMBEDS) évite que Discord aille chercher les URL contenues dans les messages.
- **L5.** `sameOrigin` accepte une requête sans Origin ni Sec-Fetch-Site, venant d'un client qui n'est pas un navigateur. Ce n'est pas du CSRF, et les plafonds s'appliquent.

Bons points :
- Le honeypot et le faux 200 sur un doublon.
- Le corps limité à 8 Ko, le refus des caractères de contrôle et bidi, l'échappement Markdown et des @ avec `allowed_mentions` vide.
- Une CSP stricte sur la page sans JS. `form-action 'self'` est le seul changement de la CSP du site.

Non vérifié : les tests de Back (pglite 27/27, unitaires 15/15), le Worker en conditions réelles, et le contenu des § 3, 6 et 7 de la politique de confidentialité.

### Contre-revue des correctifs S-2 (M1 à M3, L1 à L4)

**Verdict : OK.** M1 à M3 et L1 à L4 sont corrigés. Il reste deux points mineurs, non bloquants, et une étape à faire par l'utilisateur.

Test sur la production dans un bloc annulé (nouvelle migration, scénarios, rollback, `raise exception`). Une lecture seule faite ensuite confirme : pas de table, pas de RPC, toujours 9 tâches cron.
- **Le jeton (M1) :**
  - Tant que le hachage n'est pas enregistré, la bonne requête est refusée (`access_forbidden`).
  - Ensuite, le bon jeton passe. Un mauvais jeton, un jeton null, et le hachage lui-même utilisé comme jeton sont refusés (`access_forbidden`).
- **Les protections passent par la RPC en anon :** un champ invalide donne 23514, un doublon de casse différente `access_duplicate`, la 4e demande de la même IP `access_rate_limit`. Un message vide est stocké null.
- **Les refus :**
  - anon ne lit ni la table ni `private.access_form_secret` (42501).
  - service_role ne lit pas non plus le secret (42501).
  - authenticated ne peut pas exécuter la RPC (42501).
- **ACL :**
  - La RPC est exécutable par postgres, anon et service_role. service_role la garde par les privilèges par défaut, sans effet : il a déjà tout.
  - La purge n'est exécutable que par postgres (L2), et le secret n'est accessible qu'à postgres.
- **Rollback :** il est propre et laisse les 9 tâches cron.

Code relu :
- **M1 :** le Worker n'a plus que la clé publishable et le jeton `ACCESS_FORM_TOKEN`.
- **M2 :** le bot ne lit et ne poste que le Riot ID, la région, le rôle, la langue et le type de contact.
- **M3 :** l'IPv6 est réduite à son /64 avant le HMAC.
- **L1 :** le Worker ne journalise que le statut, le code SQL et le mot `access_forbidden`.
- **L3 :** le verrou consultatif est global.
- **L4 :** `flags: 4` est envoyé. Si Discord refuse le message, `notified_at` est remis à null tant que c'est encore notre horodatage, puis la boucle s'arrête.

Restes, non bloquants :
- **N1.** `rateLimitKey` réduit une adresse IPv4 mappée (`::ffff:1.2.3.4`) à `0:0:0:0::/64` : tous ces clients partagent alors un même compteur. Cloudflare donne d'habitude l'IPv4 en clair dans `cf-connecting-ip`, donc c'est théorique. Correctif : rendre l'adresse telle quelle si elle contient un point.
- **N2.** Si `postChannelMessage` lève une exception (erreur réseau, pas un statut HTTP), la remise à null est sautée. La demande n'est alors jamais annoncée, mais elle reste dans Supabase. Correctif : un try autour de l'envoi.
- **Étape utilisateur :** la règle WAF de limitation de débit sur `/api/access` se fait dans le tableau de bord Cloudflare. Elle est notée dans `site/wrangler.toml` et transmise au Chief.

Non vérifié : les tests de Back (pglite 35/35, unitaires 19/19), le texte de la politique de confidentialité, et le Worker en conditions réelles.

### Contre-revue du delta S-2 (suppression des messages Discord, purge à 180 et 200 jours)

**Verdict : OK.** M2 est désormais couvert jusqu'au bout : le bot supprime son propre message à partir du 175e jour, et le message ne contient plus que le Riot ID, la région, le rôle et l'identifiant de la demande.

Test de la purge sur la production, dans un bloc annulé. Une lecture seule faite ensuite confirme : pas de table, pas de fonction.
- À 181 jours, une demande dont le message Discord est déjà supprimé est effacée.
- À 181 et 199 jours, une demande dont le message est encore en ligne est gardée.
- À 201 jours, la demande est effacée même si le message est encore en ligne (arrêt ferme).
- À 179 jours, la demande est gardée.
- Un identifiant de message non numérique (`12/../../x`) est refusé (23514). Il ne peut donc pas être injecté dans le chemin de l'URL Discord.

Code relu :
- Le trigger force `discord_message_id` à null à l'insertion.
- Le bot ne lit que l'id, le Riot ID, la région et le rôle. Il s'arrête au premier échec de suppression et garde l'identifiant, donc la purge attend.
- Un 404 de Discord compte comme « déjà supprimé ».
- Le jeton et le sel sont débarrassés des espaces et retours à la ligne.
- Laisser L5 de côté est accepté (raison donnée dans `docs/prod/FORMULAIRE_ACCES.md`).

Restes, faibles et non bloquants :
- **D1.** L'enregistrement de l'identifiant du message n'est pas vérifié. Si cet UPDATE échoue, ou si Discord répond sans identifiant, le message n'est jamais supprimé et survit à la demande. Correctif : vérifier l'erreur, et sinon journaliser l'id du message pour une suppression à la main.
- **D2.** Si `ACCESS_REQUESTS_CHANNEL_ID` change, la suppression vise le nouveau salon. Elle reçoit alors un 404, compté comme « supprimé », et les messages restent dans l'ancien salon. Correctif : vider ou supprimer à la main l'ancien salon lors d'un changement, et le noter dans `FORMULAIRE_ACCES.md`.
- **N1 et N2** sont toujours ouverts : l'IPv4 au format IPv6 tombe dans un compteur commun, et une exception réseau à l'envoi laisse la demande non annoncée.

Non vérifié : les tests de Back (pglite 38/38, unitaires 23/23).

Relu le 29/11 :
- **N1 et N2 corrigés.** `rateLimitKey` rend l'IPv4 contenue dans `::ffff:a.b.c.d`. Les `.catch` autour de l'envoi et de la suppression rendent la réservation de la demande ou gardent l'identifiant du message.
- **Suppression automatique :** sa revue est déjà faite dans la section ci-dessus. Elle reste OK.
- **D1 toujours ouvert** (`accessRequests.ts:41` : l'UPDATE de `discord_message_id` n'est pas vérifié). D2 relève de la documentation.
- **D1 corrigé** (relu le 29/11). Si l'UPDATE de l'identifiant échoue, le bot supprime son message, rend la réservation et s'arrête. Si cette suppression échoue aussi, l'identifiant du message est journalisé pour une suppression à la main, et un id vide est journalisé avec l'id de la demande. Seul effet possible dans ce dernier cas : un doublon à la tentative suivante, et l'orphelin reste nommé dans les journaux. **S-2 est entièrement validé.**

## 30/11/2026 — Démo interactive sur asc3nd.app/demo/ (CSP et isolation)

Revue de `docs/contracts/site-demo.md` (§ 4 à 6), demandée par la session Démo. C'est une revue de conception : la démo n'est pas encore buildée (`site/public/demo/` est absent).

**Verdict : OK sur la même origine, sous les conditions C1 à C5 ci-dessous.**

Vérifié :
- En production (`curl -I https://asc3nd.app/`), les en-têtes de `_headers` s'appliquent bien aux réponses servies par `env.ASSETS.fetch` (CSP, XFO DENY, HSTS).
- La doc Cloudflare des static assets confirme le `! En-tête` : « Detach a header ».
- `index.html` du renderer ne contient aucun script inline. `script-src 'self'` suffit donc.

1. **Le bloc d'en-têtes est OK**, avec ces conditions :
   - **C1. L'ordre compte.** Le bloc `/demo/*` doit venir *après* `/*` dans `_headers`. Cloudflare applique les règles dans l'ordre du fichier : un `!` placé avant la règle qu'il vise est sans effet, et les deux CSP seraient alors jointes. Le bloc `/demo/assets/*` (cache immutable) n'est pas touché par `/assets/*`, qui est ancré à la racine.
   - HSTS, nosniff, Referrer-Policy et Permissions-Policy restent hérités de `/*`, et c'est voulu.
   - **C2. Preuve après le déploiement :**
     - `curl -I https://asc3nd.app/demo/` montre *une seule* CSP, avec `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN`.
     - `curl -I https://asc3nd.app/` garde `frame-ancestors 'none'` et `DENY`.
   - **Suggestion :** `connect-src https://asc3nd.app/demo/` plutôt que `'self'`. Les chemins comptent dans `connect-src`, et cette valeur interdit à la démo d'appeler `/api/access`. Le verrou JS fait de même : n'autoriser que `/demo/`.
2. **Même origine ou sous-domaine : même origine acceptée.** Aujourd'hui, asc3nd.app ne porte ni cookie, ni session, ni donnée utilisateur, et la démo ne contient que notre propre code et des données fictives.
   - Le sandbox `allow-scripts allow-same-origin` ne protège rien sur la même origine, mais il n'y a rien à protéger. `allow-popups-to-escape-sandbox` est à retirer s'il n'est pas nécessaire.
   - **C3.** Passer à `demo.asc3nd.app` le jour où le site gagne un cookie, une session, Turnstile ou toute donnée utilisateur. Ce jour-là, le sous-domaine ne doit servir que `/demo/*` (404 ailleurs, en particulier sur `/api/access`), avec `frame-ancestors https://asc3nd.app` et sans XFO.
3. **Risques manqués :**
   - **C4 (le plus important). Secrets dans le bundle.** Le `.env` contient `MAIN_VITE_OPENAI_API_KEY`, `MAIN_VITE_GOOGLE_CLIENT_SECRET`, `GH_TOKEN` et `RIOT_DEV_API_KEY`. Un build du renderer avec un `envPrefix` trop large, ou un `import.meta.env` lu comme objet, les publierait sur le site.
     - La config de la démo doit fixer un `envPrefix` sans aucun secret, sur le modèle de `web/vite.config.ts` : `['WEB_', 'MAIN_VITE_SUPABASE_']`, voire aucun.
     - Ajouter un contrôle après le build : un grep de `site/public/demo/` sur les valeurs des clés du `.env` et sur `sk-` et `GOCSPX`, qui échoue en cas de trouvaille.
   - **C5. `serve.mjs` ne lit que le bloc `/*`.** En local, `/demo/` reçoit donc `frame-ancestors 'none'` et `DENY` : l'iframe est bloquée, et l'aperçu local ne prouve rien sur la CSP de la démo.
     - Soit `serve.mjs` applique les blocs dans l'ordre, `!` compris.
     - Soit les vérifications passent par l'aperçu `site-cloudflare` (l'émulateur de wrangler), puis par C2 en production.
   - **Fonctionnel :**
     - Si une meta CSP est copiée du build Electron, elle s'ajoute à celle de l'en-tête et la plus stricte gagne.
     - Un Worker en `blob:` serait bloqué par `default-src 'self'` (aucun trouvé dans `src`).

Non vérifié : le build de la démo, qui n'existe pas encore, le relevé réseau d'un parcours (§ 7), et les en-têtes réels de `/demo/` (à faire après le déploiement, C2).

### Contre-revue : C1 à C5 et l'exception Data Dragon (30/11)

**Verdict : OK.**
- **C1 :** vérifié dans `site/public/_headers`, `/demo/*` (ligne 12) vient bien après `/*`.
- **C2 à C5 :** déclarés appliqués par la session Démo. C5 a été vérifié sur l'émulateur Cloudflare, et C2 reste à faire en production après le déploiement.
- **Deux durcissements en plus des conditions :** `connect-src 'none'` et le retrait de `allow-popups-to-escape-sandbox`.

**Exception Data Dragon** (`img-src … https://ddragon.leagueoflegends.com/cdn/`) :
- **Sécurité : sans risque.**
  - C'est une source d'images seulement : une image ne peut pas exécuter de script, et un SVG chargé par `<img>` est inerte.
  - Le chemin est limité à `/cdn/` et la version est figée.
  - `connect-src 'none'` empêche toute requête de données vers ce domaine.
  - `<meta name="referrer" content="no-referrer">` est dans `site/public/demo/index.html` : Riot ne reçoit pas l'adresse de la page.
- **RGPD (condition, non bloquante pour la sécurité) :** à l'ouverture de la démo, le navigateur du visiteur envoie son IP à Riot, un tiers hors UE. Rien n'est chargé avant le clic, mais `/demo/` ouvert directement charge les images tout de suite.
  - Aujourd'hui, aucune mention dans `site/src/legal/confidentialite.html` ni `privacy.html`.
  - À ajouter : « la démo charge des icônes de champions depuis le CDN de Riot Games (Data Dragon), qui reçoit l'adresse IP du visiteur ».
  - Ou bien héberger ces 29 images sur `/demo/`, si la licence de Riot le permet, ce qui supprime la requête vers un tiers.
- **Condition RGPD levée** (30/11, choix de l'utilisateur : héberger les images). Les 29 icônes sont servies depuis `/demo/ddragon/16.23.1/`, et aucun fichier n'y est autre chose qu'une image PNG, JPEG ou WebP (vérifié). La CSP de `/demo/*` est revenue à `img-src 'self' data: blob:`, sans Riot (vérifié dans `_headers` et `build.mjs`). Plus aucune requête vers un tiers : la politique de confidentialité n'a pas à changer. Reste C2 en production après le déploiement.

## 30/11/2026 — Rôles cumulables du roster (migration 20261130120000)

Fichiers : `supabase/migrations/20261130120000_group_roster_roles.sql` et `supabase/rollback/20261130120000_rollback.sql`. Revue demandée par Back. Rien n'est appliqué ni commité.

**Verdict : NON en l'état, à cause de B1.** Le reste est OK à la lecture.

**Test sur la production non fait.** La base n'a répondu à aucune requête (« Connection terminated due to connection timeout », même pour `select now()`), alors que le projet est `ACTIVE_HEALTHY`. Cette revue repose donc sur la lecture du code et des migrations précédentes. Le bloc annulé sera à passer avec le correctif de B1.

**B1 (bloquant) : un coach ou un manager change lui-même le droit de lire le bien-être (données sensibles).**
- `private.can_read_wellbeing` exige `viewer.role <> 'player'` et `not viewer.also_plays` (règle des joueurs-staff, #39). Avec cette migration, le siège est déduit de `roles` : retirer `sub` ou `starter` fait passer un joueur-coach (`coach` + `sub`) au siège `coach`, et il lit alors le bien-être de toute l'équipe.
- Or ce retrait est ouvert à `can_manage_roster` (owner, coach, manager) par deux chemins :
  - `set_roster_roles` : un coach se retire `sub` à lui-même, ou à un autre coach. Le contrôle « staff modifié » ne voit rien, car la liste des rôles staff n'a pas changé.
  - `set_member_lineup(null)`, l'ancienne RPC : le trigger de synchronisation transforme « place vidée » en « ne joue plus », et le siège passe à `coach`. Avant cette migration, vider le lineup laissait le siège `player`.
- À l'inverse, un coach peut ajouter `sub` à un autre coach, qui perd alors son accès. Il en va de même pour le propriétaire (`also_plays`).
- Les deux cas sont contraires à #39 : les droits du staff ne doivent dépendre que du propriétaire.
- **Correctif demandé :** tout changement de siège (`roster_seat`) ou d'`also_plays` pour une personne qui a un rôle staff, ou qui est propriétaire, doit être réservé au propriétaire du groupe, quel que soit le chemin.
  - L'endroit sûr est le trigger `group_members_sync_roles` : si `auth.uid()` n'est pas null, que la personne n'est pas le propriétaire et que le siège ou `also_plays` change pour une ligne qui a un rôle staff, lever `FORBIDDEN`.
  - Les chemins internes, sans `auth.uid()`, restent libres : remise du groupe à la suppression du compte, cron.
  - Ajouter le test « joueur-coach qui se retire sub, par les deux RPC ».

Revu et OK à la lecture :
- **Écriture directe de `roles` impossible.** Depuis 20261118202150, authenticated n'a plus d'UPDATE au niveau de la table : seules les colonnes de profil lui sont accordées. La nouvelle colonne n'a donc aucun droit, et aucune politique INSERT n'existe sur `group_members`.
  - Il n'y a aucun trigger de garde sur `role` qu'un ordre alphabétique de déclenchement pourrait contourner.
  - Sur `group_guest_players`, INSERT, UPDATE et DELETE restent révoqués.
- **`set_roster_roles` :**
  - `security definer` avec `search_path` vide, et `can_manage_roster` vérifié d'abord.
  - Les rôles staff ne changent que si l'appelant est propriétaire, et `owner` est figé (`OWNER_FIXED`).
  - starter et sub sont exclusifs, et un membre garde toujours au moins un rôle.
  - Un invité fusionné est exclu, et les notifications #39 sont conservées.
- **`list_group_roster` :**
  - Elle a la même portée que la RLS actuelle : membres via `members_read_same_group`, invités via `group_guest_players_read`, déjà visibles par tout le groupe, `merge_candidate_user_id` compris.
  - `trial_id` n'est renvoyé que si `can_read_trials`, et un non-membre n'obtient aucune ligne.
- **Un seul propriétaire par groupe :** la contrainte différée est justifiée par la remise du groupe à la suppression du compte, et le contrôle préalable `MULTIPLE_OWNERS` n'abaisse personne en silence.
- **Rollback :** il est encadré par `begin`/`commit`, et les anciennes colonnes gardent leurs valeurs, donc les droits ne changent pas.

Constats faibles :
- **L1.** Le trigger différé n'est pas verrouillé : deux transactions concurrentes qui promeuvent chacune un propriétaire voient chacune 1 et valident toutes les deux. Risque faible, puisque les changements de propriétaire sont rares et réservés au propriétaire. Correctif : `pg_advisory_xact_lock(hashtext(new.group_id::text))` en tête du trigger.
- **L2.** Le commentaire de la ligne 22 parle encore d'un « unique index ».
- **L3.** Les trois `grant execute … to authenticated` sur des fonctions de `private` sont sans effet, car authenticated n'a pas USAGE sur `private`.
- **L4 (fonctionnel).** Un coach ou un manager peut retirer le propriétaire du lineup, puisque son `also_plays` dépend des rôles de roster. B1 le couvre si le correctif s'applique aussi au propriétaire.

### Contre-revue du correctif B1 (rôles du roster) : correcte à la lecture, test en attente

- **B1.** La garde est placée à la fin de `private.group_members_sync_roles`. À chaque UPDATE, si `(role, also_plays)` change pour une ligne dont les anciens ou les nouveaux rôles comptent owner, coach, manager ou analyst, avec `auth.uid()` présent et un appelant qui n'est pas le propriétaire du groupe, elle lève `FORBIDDEN`. Elle couvre donc `set_roster_roles`, `set_member_lineup`, la fusion et les essais.
  - Les chemins sans `auth.uid()` restent libres : la remise du groupe à la suppression d'un compte, la migration de données, les tâches cron.
  - Si un propriétaire supprime son compte par une RPC, `group_role` vaut encore `owner` au moment de la remise : c'est autorisé.
- Le trigger des essais n'ajoute plus `tryout` à un membre du staff.
- **L1.** Le verrou consultatif par groupe est pris avant le comptage. En READ COMMITTED, ce comptage prend un nouveau snapshot après l'attente du verrou, et voit donc le propriétaire validé par l'autre transaction.
- **L2 et L3** sont corrigés : le commentaire est à jour et les grants inutiles sont retirés.
- **Test en bloc annulé sur la production : pas fait.** La base est injoignable depuis le 30/11 vers 00:24 UTC. Les journaux edge montrent des 504, 524 puis 522 sur toutes les routes, auth comprise, et les journaux temps réel « Database pool connection lost » à 01:10. Panne remontée au Chief. Verdict final après le test.

## 30/11/2026 — Import d'un replay .rofl (processus main d'Electron)

Fichiers : `electron/main/roflCore.ts`, `electron/main/roflImport.ts`, `electron/main/ipc/rofl.ipc.ts`, le diff de `electron/main/ipc/stats.ipc.ts` et `tests/unit/roflImport.test.ts`. Revue demandée par Back, à la demande du Chief. Rien n'est commité.

**Verdict : OK, aucun défaut bloquant.** C'est une revue de code : je n'ai pas relancé les tests.

Ce qui va bien :
- **Pas de chemin fourni par le renderer.** Le fichier est choisi dans la boîte de dialogue du processus main, et l'IPC ne reçoit que `gameId` (validé par `id`) et une file d'attente prise dans une énumération zod.
- **Lectures bornées :**
  - L'extension `.rofl` est exigée, et `lstat` doit renvoyer un fichier ordinaire.
  - La taille doit être comprise entre 70 octets et 300 Mo, et `fstat` doit donner la même taille que `lstat`.
  - Il n'y a que trois lectures, et le bloc de métadonnées est borné à 4 Mo et doit se situer dans le fichier.
  - Les blocs zstd ne sont jamais lus. Le TOCTOU entre `lstat` et `open` ne franchit aucune frontière de privilège, puisque c'est l'utilisateur qui choisit son propre fichier.
- **Analyse :**
  - Il n'y a que `JSON.parse`, sous `try`. Une erreur d'imbrication est attrapée et donne `bad-metadata`.
  - 16 joueurs au plus, et seuls les champs de la liste blanche sont copiés : les clés viennent de la liste et non du fichier, donc aucune pollution de prototype.
  - L'équipe vaut 100 ou 200, la version et le PUUID sont vérifiés par regex, et les noms sont courts, sans `<` ni `>` ni caractère de contrôle.
- **Identifiant de match :** il vient uniquement du nom du fichier, avec une liste blanche des plateformes. Une partie qui a déjà son vrai id n'accepte que son propre replay, et un id déjà utilisé est refusé.
- **Cache :**
  - Le corps construit depuis le replay est marqué `source: 'rofl'` et enregistré avec `overwrite: false`, donc il ne remplace jamais un corps Riot.
  - Dans `ensureMatchCache`, le corps Riot remplace ce corps dès que Riot répond, et aucune timeline n'est lue sur un corps tiré d'un replay.
- **`defaultReplayDir` :** le fichier de préférences n'est lu que comme texte, jusqu'à 2 Mo. La regex exige une lettre de lecteur, ce qui exclut un chemin UNC, et le résultat ne sert qu'à pré-remplir la boîte de dialogue.

Constats faibles, à corriger de préférence :
- **R1 (`roflCore.ts:121-123`).** `num` accepte des valeurs négatives et jusqu'à 10¹² : un replay modifié peut contenir kills = -5 ou 999999999999.
  - Les colonnes `Int` de Prisma sont sur 32 bits : au-delà, l'écriture échoue et l'import tombe en erreur non typée. En dessous, des statistiques absurdes peuvent partir vers les vues d'équipe.
  - Correctif : borner chaque compteur, par exemple entre 0 et 10 000 000, et ignorer les valeurs hors bornes.
- **R2 (`roflCore.ts:145`).** La regex du champion accepte les espaces, `'`, `&` et `..`. Or ce nom est inséré dans l'URL Data Dragon (`useChampionIconUrl.ts:29`). Les identifiants Data Dragon étant alphanumériques (`MonkeyKing`), `^[A-Za-z0-9]{1,30}$` suffit.
- **R3 (`roflCore.ts:118`).** `str` laisse passer les caractères bidi et de largeur nulle (U+200B à U+200F, U+202A à U+202E, U+2066 à U+2069), qui permettent d'usurper un nom à l'affichage. Les filtrer comme dans `cloudflare/shared/accessRequest.ts`.
- **R4 (intégrité, à noter).** Tant que Riot ne renvoie pas le match, les chiffres de la partie sont ceux du replay, donc déclarés par l'utilisateur. Une partie importée devrait être resynchronisée depuis le corps Riot quand il arrive (`ensureMatchCache` remplace le cache, pas la ligne `Game`). Le risque reste celui d'une base locale modifiable, à garder en tête si ces chiffres alimentent un jour une vue d'équipe ou un classement.

### Ajout : import d'un CSV ReplayBook (même chaîne que le .rofl)

Fichiers : `electron/main/replaybookCsvCore.ts`, `readCsvFile` et `importParsed` dans `electron/main/roflImport.ts`, et `replay:import-replaybook-csv` dans `electron/main/ipc/rofl.ipc.ts`.

**Verdict : OK, aucun défaut bloquant.**
- Le fichier est choisi dans le processus main, donc le renderer n'envoie aucun chemin. L'IPC prend `gameId` validé et une file d'attente prise dans une énumération.
- La lecture du CSV est maison : aucune cellule n'est évaluée. Le texte est limité à 2 Mo et les lignes à 600 colonnes.
- Les clés sont filtrées par `^[A-Za-z0-9_]{1,80}$`, et `Object.fromEntries` crée des propriétés propres : même `__proto__` ne touche pas au prototype. Seuls les champs de la liste blanche passent ensuite par `playerFromStatsRow`, 16 joueurs au plus.
- L'id du match vient du nom du fichier, avec la liste blanche des plateformes, et les mêmes protections que pour le .rofl s'appliquent : id réel, déjà importé, `overwrite: false`.

Constats faibles :
- R1 à R3 (bornes des compteurs, regex du champion, caractères bidi) s'appliquent aussi ici, puisque la fonction `playerFromStatsRow` est commune : un seul correctif couvre les deux imports.
- **CSV1 (`roflImport.ts:94-97`).** `lstat` puis `readFileSync` sans contrôle de la taille par `fstat` sur le descripteur ouvert. Le parseur rebornera ensuite à 2 Mo, mais le fichier aura été lu en entier. Pour être cohérent avec le .rofl : `openSync`, `fstatSync`, comparer à `lstat`, puis une lecture bornée.
- **CSV2 (`replaybookCsvCore.ts:65`).** `Math.max(...valeurs)` sur un CSV transposé de plusieurs centaines de milliers de lignes peut lever une RangeError. Elle est attrapée et renvoie `not-a-file` au lieu d'une erreur d'analyse : sans danger, mais le message est trompeur. Utiliser `reduce`, ou plafonner le nombre de lignes.
- **CSV3 (à noter).** Les noms gardent un `=`, `+`, `-` ou `@` en tête. C'est inerte aujourd'hui, l'app n'exportant aucun CSV. Si un export CSV arrive un jour, préfixer ces cellules d'une apostrophe pour éviter l'injection de formules.
- **R1 à R4 corrigés** (relu le 30/11).
  - **R1 :** les compteurs sont bornés entre 0 et 10 000 000, valeurs négatives rejetées.
  - **R2 :** le champion doit correspondre à `^[A-Za-z0-9]{1,30}$`, sinon le fichier est refusé.
  - **R3 :** `isUnsafeChar` filtre C0, DEL, U+200B à U+200F, U+2028 à U+202E et U+2066 à U+2069.
  - **R4 :** `resyncGameFromMatch` est appelé dans `ensureMatchCache` dès que le corps Riot remplace celui du replay.
  - **Reste mineur (`roflCore.ts:130-131`).** `num` accepte encore les décimales, par la regex `\.\d{1,6}` comme par un `number` non entier. Un `kills: 2.5` forgé ferait échouer l'écriture `Int` de Prisma, donc une erreur d'import sans gravité. Ajouter `Number.isInteger(n)` pour les compteurs.
- **CSV1 à CSV3 corrigés** (relu le 30/11).
  - **CSV1 :** `readCsvFile` ouvre le fichier, vérifie `fstat == lstat` et la limite de 2 Mo, puis fait une seule lecture bornée.
  - **CSV2 :** `reduce` remplace l'étalement, avec 2 000 lignes au plus et 16 colonnes de joueurs au plus dans la forme transposée.
  - **CSV3 :** la règle est notée dans `docs/contracts/rofl-import.md`.
  - Les imports .rofl et CSV sont validés. Il ne reste que la décimale des compteurs, sans gravité.
- **Décimales corrigées** (relu le 30/11) : `num` n'accepte plus que des entiers (`^\d{1,12}$` et `Number.isInteger`), entre 0 et `ROFL_MAX_COUNTER`. Plus rien d'ouvert sur les imports .rofl et CSV.

### Test sur la production des rôles du roster (30/11, après le retour de la base) : OK

**Verdict final : OK.** Test fait dans un bloc annulé, contenant la migration complète, les scénarios et le rollback. Une lecture seule faite ensuite confirme que la production est inchangée : 0 colonne `roles`, pas de RPC, les 4 triggers d'origine, les 4 membres identiques.
- **Migration des données (4 membres) :**
  - Le siège, `staff_roles` et `also_plays` sont inchangés.
  - Les trois joueurs-managers sans lineup reçoivent `sub`, comme annoncé, et le propriétaire reçoit `['owner']`.
- **B1, avec A = coach + sub, B = coach et C = manager + sub :**
  - A qui se retire `sub` est refusé (`FORBIDDEN`), par `set_roster_roles` comme par `set_member_lineup(null)`.
  - C qui retire le `sub` de A est refusé (`FORBIDDEN`).
  - B (coach) qui s'ajoute `sub` est refusé (`FORBIDDEN`), comme B qui fait jouer le propriétaire.
  - Le propriétaire, lui, retire le `sub` de A : A passe au siège `coach`.
  - Passer de sub à starter sans changer de siège reste permis.
- **Autres règles :**
  - Un non-propriétaire qui change un rôle staff est refusé (`FORBIDDEN`), donner `owner` donne `OWNER_FIXED`, une liste vide `NO_ROLE`, et starter avec sub `INVALID`.
  - Un utilisateur hors groupe est refusé (`FORBIDDEN`) et reçoit 0 ligne de `list_group_roster` ; un membre en reçoit 4.
  - Un UPDATE direct de `roles` et un INSERT direct sont refusés (42501).
- **Un seul propriétaire** (testé à part, sans utilisateur connecté et en forçant la contrainte avec `set constraints all immediate`) : un second propriétaire donne `ONE_OWNER`, et une remise du groupe dans la même transaction passe.
- **Rollback :** il retire les colonnes `roles` et les 4 triggers.

## 30/11/2026 — Durcissement après l'incident (migration 20261130130000)

Fichiers : `supabase/migrations/20261130130000_incident_hardening.sql` et `supabase/rollback/20261130130000_rollback.sql`. Revue demandée par Back. Rien n'est appliqué.

**Verdict : OK, aucun défaut.**

Test sur la production dans un bloc annulé (migration, scénarios, rollback, `raise exception`). Une lecture seule faite ensuite confirme : pas de table, pas de fonction, réglage de base d'origine, 9 tâches cron, historique cron intact (16 440 lignes).

**`ALTER DATABASE … SET`.** Il fonctionne sur la production : la base `postgres` appartient au rôle `postgres`. Le réglage devient `{app.settings.jwt_exp=3600,idle_in_transaction_session_timeout=60s}`, et le rollback restaure exactement `{app.settings.jwt_exp=3600}`.
- Supabase applique déjà 60 s à `supabase_auth_admin`.
- Le réglage ne vaut que pour les nouvelles sessions : les connexions déjà ouvertes dans les pools le gardent à 0 jusqu'à leur renouvellement.

**`app_flags` :**
- anon lit `[realtime, true]`.
- UPDATE et INSERT sont refusés pour anon (42501), UPDATE et DELETE pour authenticated (42501). service_role peut écrire.
- Relancer la migration garde un interrupteur coupé (`on conflict do nothing`).
- **Lecture par anon acceptable**, tant que `note` ne contient jamais rien de sensible : la colonne est publique.

**`health()` :**
- C'est un `select true` en `security invoker`, qui ne lit rien et ne peut rien divulguer.
- Il est exécutable par anon, authenticated et service_role.
- Comme toute RPC publique, chaque appel coûte une requête à la base.

**`purge_cron_history()` :**
- Elle supprime 5 551 lignes de plus de 7 jours sur 16 439. Elle n'est exécutable ni par anon ni par service_role (42501), et la tâche cron tourne en `postgres` à `10 4 * * *`.

**Rollback :** il est propre et laisse les 9 tâches cron d'origine.

Non revu : le code de l'app (`src/lib/realtimeCore.ts`, `tests/unit/realtimeStorm.test.ts`), qui ne bloque pas la migration.

## 30/11/2026 — Plan IO d'urgence #1 : retirer 39 tables de la publication Realtime

Revue demandée par Back (`docs/audits/INCIDENT_2026-11-30_SUPABASE.md`, « Complément du 30/11 »). Rien n'est appliqué.

**Verdict : OK, aucune dépendance de sécurité.**
- **Rien ne dépend de la publication.** Aucune politique, aucun trigger ni aucune fonction ne lit `pg_publication` ou `supabase_realtime`, en dehors des deux migrations qui ajoutent les tables (20261120130207 et 20261129120000).
  - Les politiques RLS et les droits, dont les retraits anon du 29/11, sont indépendants de la publication.
  - Retirer des tables ne fait que réduire l'exposition, puisque les événements DELETE ne sont pas filtrés par la RLS (constat M1 du 29/11).
- **Testé sur la production dans un bloc annulé.**
  - Les 39 tables de la liste sont toutes publiées aujourd'hui : 45 en tout. Après le retrait il en reste 6 : `announcements`, `calendar_event_responses`, `calendar_events`, `notifications`, `team_session_reviews` et `team_sessions`.
  - Le `add table` de retour redonne exactement les 45 tables d'origine, et `group_members` reste hors de la publication (correctif M1).
  - Aucune liste de colonnes ni aucun filtre de lignes n'existe sur la publication, qui publie INSERT, UPDATE, DELETE et TRUNCATE : le retour arrière par `add table` est donc fidèle.
- **Effet fonctionnel, pas de sécurité :** avec `groups` hors de la publication, le signal `members_changed_at` (correctif M1) n'arrive plus en direct. La Lobby se recharge alors par interrogation périodique, comme annoncé.
- **Précaution :** si le retour arrière est relancé alors qu'une table est déjà republiée, `add table` échoue sur toute la liste. Vérifier d'abord le compte (6 avant, 45 après).

## 30/11/2026 — Invités partout (revue groupée)

Rapport complet : `docs/audits/CYBER_INVITES_30-11.md`.
- **Migrations 20261130150000 et 20261130151000 :** correctif requis.
  - C1 : il n'y a pas de fichier de rollback.
  - C2 : les deux migrations ajoutent leur table à la publication Realtime pendant l'incident d'IO (45 → 47), et les DELETE y exposent des clés à des utilisateurs hors du groupe.
  - C3 (faible) : un INSERT direct accepte un invité fusionné.
  - RLS, clé étrangère composite, `security definer`, absence de fuite entre groupes et B1 sont OK, testés sur la production dans un bloc annulé.
- **Code :** OK, avec D1 recommandé (seul le staff devrait déclencher les appels Riot de la détection) et D2 faible (repli par nom en jeu). L'entrée `tsconfig` est légitime, avec un doublon à retirer.
- **Contre-revue du 01/12 : OK.** C1, C2, C3, D1, D2 et le tsconfig sont corrigés, et le test sur la production dans un bloc annulé est concluant. 150000 et 151000 peuvent être appliquées ; 152000 (la publication Realtime) reste pour après l'app corrigée. Détail dans `docs/audits/CYBER_INVITES_30-11.md`.

## 01/12/2026 — Lecture des parties personnalisées dans le client LoL (LCU, lecture seule)

Fichiers : `electron/main/lcuClient.ts`, `lcuCore.ts`, `lcuImport.ts`, le diff de `index.ts`, `teamRoutingCore.ts` et le routage dans `session.ipc` et `offSessionGames`. Revue demandée par Back (décision « Oui, lecture LCU »). Rien n'est commité, et je n'ai pas relancé les tests.

**Verdict : OK, aucun défaut bloquant.**
- **Client LCU (`lcuClient.ts`) :**
  - La seule méthode utilisée est GET, uniquement vers `127.0.0.1`, sur le port lu dans le lockfile, compris entre 1024 et 65535.
  - Le mot de passe doit correspondre à `[A-Za-z0-9_-]{8,128}`. Il est relu à chaque appel et n'est jamais journalisé (vérifié par grep).
  - Seuls 3 chemins sont autorisés, ancrés et avec des nombres de 5 à 15 chiffres, et une liste de 50 parties au plus.
  - Délai de 5 s, corps limité à 8 Mo, et `null` en cas d'échec, jamais d'exception.
  - Le module n'est pas exposé au renderer : aucun IPC ne l'appelle.
- **Conversion (`lcuCore.ts`) :**
  - Les nombres sont des entiers entre 0 et 10 M, et les positions sont bornées.
  - Les énumérations passent par `^[A-Z0-9_]{1,40}$`, et les noms par un filtre sans `<`, `>`, caractère de contrôle ni bidi.
  - Le champion vient de Data Dragon, avec `^[A-Za-z0-9]{1,30}$`, et les plateformes d'une liste blanche.
  - 16 participants au plus, 400 frames et 2 000 événements par frame au plus. Les champs copiés viennent d'une liste blanche.
- **Import (`lcuImport.ts`) :**
  - Un corps Riot n'est jamais remplacé (`riot-has-it`), et un id déjà importé est refusé.
  - Le match lu doit avoir le même id que celui demandé, et le joueur du PC doit y figurer.
  - Une partie personnalisée ne compte pas dans la session : `isSessionEligible` reste à `false`.

Constats faibles :
- **L1 (`index.ts`, `uploadTeamMatchJson`).** La ligne est choisie parce que `match_json` est vide, puis mise à jour par `cacheGameMatch` (`teamSessionsCore.ts:174`) sans revérifier qu'il l'est toujours. Si un autre membre la remplit entre-temps, elle est écrasée. Correctif : sur ce chemin, faire la mise à jour avec `.is('match_json', null)`.
- **L2 (confiance, à noter).** Le corps lu dans le client local et envoyé à l'équipe n'a aucune garantie Riot. Un client local modifié pourrait fausser les stats d'une partie personnalisée de l'équipe. C'est le même niveau de confiance que les imports actuels, limité aux lignes encore vides et marqué `dataVersion: 'lcu'`.
- **L3 (optionnel, `lcuClient.ts:43`).** Avec `rejectUnauthorized: false`, un processus local qui reprendrait le port après la fermeture du client recevrait un mot de passe déjà périmé, et ses réponses seraient de toute façon filtrées par `lcuCore`. Pour plus de sûreté, épingler l'AC publique du client (`riotgames.pem`) avec `ca` et un `checkServerIdentity` adapté.
- **L4 (préexistant).** Les dossiers d'installation viennent de `C:/ProgramData/Riot Games/RiotClientInstalls.json` (même logique que `gameLogCore`). Un chemin UNC placé là déclencherait un accès SMB. Ce n'est pas propre à ce lot : on peut ignorer tout chemin qui commence par `\`.

## 02/12/2026 — Étiquettes coach / manager / analyst du propriétaire (migration 20261202130000)

Revue demandée par Back. Rien n'est appliqué ni commité.

**Verdict : OK, aucun défaut.** L'écart avec la demande initiale est le bon choix : stocker les étiquettes dans `roles` seulement (et non dans `staff_roles`) n'oblige à toucher aucune fonction de droits.

**Vérifié sur la production, en lecture seule.** Aucune politique RLS ne lit `roles`. Les seules fonctions qui le lisent sont `set_member_staff_roles`, `group_members_sync_roles`, `trial_candidates_give_tryout`, `set_roster_roles` et `list_group_roster`. Toutes les fonctions de droits lisent `role` et `staff_roles`. Dans le code client, les contrôles `roles.some(...)` portent sur le rôle principal et `staff_roles`, pas sur la colonne `roles`.

**Testé sur la production dans un bloc annulé.** Contenu : la contrainte et le trigger de la migration, et `set_roster_roles` avec sa logique de contrôle, sans la partie notifications. Une lecture seule faite ensuite confirme que la production est inchangée : rôles des 4 membres et contrainte d'origine.
- **Le propriétaire se donne `coach` et `analyst` :** sa ligne devient `role = owner`, `staff_roles = {}`, `roles = [owner, coach, analyst]`.
- **Droits inchangés :** 9 fonctions de droits, calculées pour chacun des 4 membres avant et après, donnent exactement le même résultat (`group_role`, `is_group_staff`, `can_manage_roster`, `can_read_trials`, `can_edit_calendar`, `can_manage_session` et `has_group_role` × 3).
- **Ce qu'un manager peut et ne peut pas faire :**
  - changer les étiquettes du propriétaire donne `INVALID` ;
  - lui renvoyer ses étiquettes à l'identique est accepté ;
  - se donner `owner` donne `OWNER_FIXED` ;
  - faire jouer le propriétaire donne `FORBIDDEN` (garde B1) ;
  - écrire `roles` directement donne 42501.
- **`set_my_also_plays(true)` par le propriétaire :** ses étiquettes sont gardées, et `sub` est ajouté.
- **Transfert de propriété, sans utilisateur connecté, comme lors de la passation :**
  - l'ancien propriétaire devient `player`, avec `roles = [sub]` : **les étiquettes ne le suivent pas**, il ne garde donc aucun droit ;
  - le nouveau propriétaire n'a que `[owner]`.
- **Début du rollback :** il retire les étiquettes et remet la contrainte d'origine. Le `set constraints all immediate` est indispensable avant l'`alter table`, sans quoi Postgres renvoie l'erreur 55006.

Non testé sur la production : la fin du rollback, qui recopie les fonctions de 20261130120000 déjà testées le 30/11, et les tests PGlite de Back (24/24), que je n'ai pas relancés.

## 02/12/2026 — Comptes Riot liés d'un membre (migration 20261202160000 et verify-member-puuid)

Revue demandée par Back. La migration n'est pas appliquée, l'Edge Function n'est pas déployée, rien n'est commité.

**Verdict : OK, avec LA1 recommandé avant le déploiement et LA2 à faire valider.**

**Testé sur la production dans un bloc annulé** (migration, scénarios, rollback) :
- **Insertion par un membre :**
  - fournir `user_id`, `puuid` ou `puuid_status` est refusé (42501, droit d'INSERT sur 3 colonnes seulement) ;
  - le nom est nettoyé (`btrim`) et la ligne reçoit bien `user_id = auth.uid()`, avec `puuid` et `puuid_status` vides ;
  - le même Riot ID en casse différente donne 23505 ;
  - une plateforme hors liste donne 23514 ;
  - le 11e compte donne `TOO_MANY_ACCOUNTS`.
- **Modification et suppression :** l'UPDATE est refusé (42501). Un membre ne peut pas supprimer les comptes d'un autre (0 ligne).
- **Lecture :** un coéquipier lit les 10 comptes, un utilisateur hors groupe 0, et anon est refusé (42501).
- **Unicité du puuid entre utilisateurs :** un même puuid pour un second utilisateur est refusé (23505).
- **Rollback :** il est propre.
- **Coût RLS (question 2 de Back) :** acceptable. `shares_group_with` est appelée pour chaque ligne, mais la jointure s'appuie sur `group_members_user_idx` (user_id) et sur la clé primaire `(group_id, user_id)`, toutes deux présentes sur la production. Avec au plus 10 lignes par utilisateur, le volume reste négligeable.

**Edge Function :**
- un compte lié n'est vérifié qu'à partir du jeton de l'appelant et seulement sur ses propres lignes (`.eq('user_id', uid)`) ;
- il est marqué `conflict` si un autre utilisateur a ce puuid comme compte principal vérifié, ou si un autre utilisateur l'a déjà lié (unicité refusée en 23505).

**Constats :**
- **LA1, recommandé avant le déploiement (question 1 de Back).** La vérification va dans un sens seulement. Un compte lié ne peut pas reprendre le compte principal d'un autre utilisateur, mais une vérification de compte principal (`group_members`) ne regarde pas les comptes liés des autres utilisateurs. Or « vérifié » prouve seulement que le Riot ID existe, pas qu'il appartient à la personne (#38). Un membre A peut donc lier en premier le compte d'un joueur B, puis B le vérifie comme compte principal : les deux le revendiquent, et le dernier lu l'emporte dans les fiches.
  - **Correctif :** le compte principal l'emporte. Quand verify-member-puuid vérifie un compte principal avec le puuid P, il passe en `conflict` (et `puuid = null`) les comptes liés à P des autres utilisateurs.
  - **En complément, dans le code de correspondance :** un puuid revendiqué par deux utilisateurs différents ne correspond à personne, comme la règle D2 sur les noms ambigus.
- **LA2, à faire valider par l'utilisateur.** Les comptes liés (souvent des comptes secondaires) deviennent visibles par **tous** les membres de **tous** les groupes communs, joueurs compris, et pas seulement par le staff. L'écran où l'on lie un compte doit le dire. À mentionner aussi dans la politique de confidentialité, en français et en anglais.
- **LA3, faible.** Le plafond de 10 comptes est compté sans verrou : deux insertions simultanées peuvent le dépasser d'une unité. C'est négligeable.
- **LA4, faible.** L'Edge Function peut faire jusqu'à 10 appels Riot par exécution, sans limite de débit qui lui soit propre (même remarque que F1 du 29/11).

## 03/12/2026 — Lien d'invitation unique et suite des comptes liés (LA1, LA2)

Revue demandée par le Chief. Rien n'est appliqué, déployé ni commité.

### 1. Lien d'invitation (migration 20261202170000, `redeem-invite-link`, `/invite` sur le site) : OK, avec IN1 avant le déploiement

**Testé sur la production dans un bloc annulé.** Une lecture seule faite ensuite confirme que la production est inchangée (pas de table, 1 admin).
- **Le jeton :**
  - 43 caractères base64url, soit 256 bits ; la base ne garde que son sha256 ;
  - l'expiration est bornée entre 1 et 30 jours, même avec les valeurs 999 et -5 ;
  - le 21e lien en attente est refusé (`quota`).
- **Ce qu'un client ne peut pas faire :**
  - INSERT direct refusé (42501), UPDATE direct sans effet (0 ligne) ;
  - `claim_invite_link` refusé à authenticated et à anon (42501) ;
  - un non-admin ne peut ni créer (`forbidden`), ni lire (0 ligne), ni révoquer (`false`).
- **`invite_link_status`, appelable par anon :** il répond `valid`, `used`, `expired` ou `invalid` (pour un hash mal formé, inconnu ou révoqué), et ne parle que du hash demandé.
- **Une seule utilisation :** deux `claim` du même lien, un seul réussit, et le statut passe à `used`. `release` remet le lien à `valid`, et la révocation par son auteur le fait passer à `invalid`.

**Les points à trancher :**
- **Jeton dans le fragment `#` : OK, et meilleur que le chemin.** Il n'apparaît dans aucun journal ni Referer. Il ne circule que dans le corps d'un POST, `replaceState` l'efface de l'adresse, et `/invite` sert `no-referrer`, `no-store` et `noindex`.
- **`email_confirm: true` : accepté.** C'est cohérent avec le flux par code : avoir le lien, émis par un admin, vaut accès. Le risque restant est qu'un invité puisse créer un compte sur une adresse qui n'est pas la sienne, que le vrai titulaire récupère ensuite par « mot de passe oublié ». Une confirmation par e-mail compliquerait le parcours voulu par l'utilisateur pour peu de gain.
- **20 liens en attente par admin, 14 jours par défaut : OK.**

**Les deux secrets :**
- Le Worker du site n'a pas de clé `service_role`. Il utilise la clé publiable et ne transmet que des hashs.
- La fonction Edge vérifie `INVITE_LINK_SECRET` (32 caractères au moins) en temps constant.

**À corriger :**
- **IN1, requis avant le déploiement (`redeem-invite-link/index.ts:70-74`).** Un échec de création de compte (`account_exists`) **ne compte pas comme une tentative ratée**, et le lien est libéré. Le détenteur d'un lien valide peut donc tester autant d'adresses e-mail qu'il veut et savoir lesquelles ont un compte Ascend. **Correctif :** appeler `attempt(false)` aussi dans cette branche.
- **IN2, faible.**
  - `decodeURIComponent(location.hash…)` (`site/src/client/invite.js:9`) lève une exception sur un fragment mal formé (`%`), et la page reste bloquée. L'entourer d'un `try`, et afficher « lien invalide » en cas d'échec.
  - L'admin auteur peut lire `token_hash` de ses propres liens par l'API REST, contrairement à ce que dit le document de conception. Sans le jeton, ce hash ne permet rien, mais un droit SELECT par colonne, sans `token_hash`, serait plus propre.
  - anon garde le droit SELECT sur la table. La RLS ne lui renvoie aucune ligne, mais un `revoke all … from anon` serait plus propre.
- **IN3, au déploiement.**
  - Déployer la fonction Edge avec `verify_jwt = false`, puisque la clé publiable n'est pas un JWT et que la protection repose sur le secret.
  - Étendre la règle WAF à `/api/invite/*`.
  - La politique de confidentialité parle encore seulement de « connexion par code envoyé par e-mail » : ajouter la connexion par e-mail et mot de passe, en français et en anglais.

### 2. Comptes liés : LA1 OK, LA2 OK

- **LA1, testé sur la production dans un bloc annulé, avec les triggers réels :**
  - un compte lié en premier par A passe à `conflict` (puuid vidé) dès que B vérifie ce puuid comme compte principal ;
  - un nouveau lien vers le compte principal d'un autre est refusé (`conflict`) ;
  - le compte lié appartenant au propriétaire de ce compte principal reste `verified`.
- **Côté code (`memberMatch.ts`) :** un puuid revendiqué par deux membres ne correspond à personne, même par le nom.
- **LA2 :** l'utilisateur l'a accepté le 03/12.
  - La ligne « comptes liés » et la section « Qui voit quoi » sont présentes dans `confidentialite.html` et `privacy.html`, identiques en français et en anglais : elles disent que le Riot ID, la région et le PUUID sont visibles par tous les membres, joueurs compris.
  - `settings.accounts.groupVisibility` existe en français et en anglais, et il est utilisé dans `SettingsPage.tsx`.

### 03/12/2026 : comptes liés, contre-revue du diff complet de Back (LA1 et LA3) : OK

Relecture du code seulement. LA1 avait déjà été testé sur la production plus haut ; rien n'est appliqué ni commité.

- **LA3 : OK.** `member_riot_accounts_guard` prend `pg_advisory_xact_lock(hashtextextended('member_riot_accounts:' || user_id, 0))` avant de compter, une fois `user_id` imposé à `auth.uid()`. Deux insertions simultanées du même utilisateur sont donc sérialisées, et le plafond de 10 tient. Le verrou est libéré à la fin de la transaction.
- **Ordre des triggers BEFORE : OK.** `…_guard` passe avant `…_main_wins` (ordre alphabétique) : le puuid fourni par un client est d'abord vidé, puis la règle « le principal gagne » s'applique aux écritures du service.
- **Rollback : OK.** Il retire le trigger sur `group_members`, puis les deux fonctions et la table ; il peut être relancé.
- **Fonction Edge `verify-member-puuid` : OK.** La libération ne touche que les lignes des autres (`.neq('user_id', uid)`). Un compte lié n'est marqué `verified` que s'il n'est le principal vérifié de personne d'autre, et l'index unique couvre les comptes liés des autres (23505 → `conflict`).
  - **Remarque mineure :** si un principal est vérifié entre la vérification et l'écriture, le trigger écrit `conflict` mais la fonction compte quand même un `linkedVerified`. Seul le compteur renvoyé est faux, la base reste juste.
- **Correspondance des joueurs (`teamSessionStatsCore.matchParticipantToMember`, `memberMatch.ts`) : OK.** Un puuid revendiqué par deux membres ne correspond à personne, sans repli sur le nom (règle de D2).
- **LA4, toujours ouvert et faible :** pas de limite de fréquence sur la vérification. Un appel peut faire jusqu'à 10 requêtes Riot pour les comptes liés. Le quota passe par le proxy, et le risque reste faible.

## 03/12/2026 — Suivi équipe, couche de données (Lot 19, `20261203100000_team_followup.sql`)

**Périmètre.** Relecture de :
- la migration et son rollback ;
- `teamFollowupCore.ts` ;
- `teamFollowup.ipc.ts` et le preload ;
- `teamFollowupWeb.ts` ;
- l'ouverture des liens dans l'interface.

Le test sur la production a été fait par Back, dans un bloc annulé. Mes constats viennent de la lecture des policies : les cas TF1 et TF3 sont à ajouter à ce test. Rien n'est appliqué ni commité.

**Verdict : 2 correctifs requis (TF1 et TF2), 1 faible (TF3).** Le reste est OK.

**OK :**
- **Tables :** les 10 tables sont en RLS. Tout est retiré à anon et authenticated, puis rendu au cas par cas. Les UPDATE passent par des grants par colonne, sans `created_by` ni `group_id` sur les tables de contenu.
- **Upserts :** la clé n'est incluse dans le grant que pour les avis hebdo et les lectures, et les policies bornent le résultat. Un joueur ne peut pas déplacer son avis vers un groupe où il ne joue pas, ni hors de la fenêtre de semaines.
- **Intégrité entre groupes :**
  - les clés étrangères composites `(id, group_id)` empêchent de rattacher un point, une note ou une ressource d'un autre groupe ;
  - `group_id` est recopié par trigger pour les ordres du jour, leurs lignes et les lectures ;
  - la session VOD est vérifiée dans le même groupe par `team_followup_set_group`.
- **`save_team_followup_agenda` :** en SECURITY INVOKER, chaque ligne passe par la RLS. Un non-staff échoue sur l'INSERT … ON CONFLICT. Il y a 40 lignes au plus, et le plafond est recompté après le delete.
- **Fonctions SECURITY DEFINER :** elles ont toutes `search_path = ''` et l'exécution est retirée à public, anon et authenticated. Les deux helpers sont dans `private`, qui n'est pas exposé par l'API.
- **`point_news` (« sans nouvelle ») :** lecture réservée au staff, aucune écriture cliente.
- **Liens :**
  - la base n'accepte que http(s), sans espace ni `user:pass@` ;
  - le code applique la même règle avec `new URL` ;
  - l'interface ouvre le lien avec `<a target=_blank rel=noreferrer>`, et sur desktop `setWindowOpenHandler` n'ouvre que http(s) avec `shell.openExternal`.
- **IPC :** zod `.strict()` partout, et `user_id` est toujours celui de la session, jamais celui du renderer.
- **Rollback :** complet, relançable, et il garde `private.touch_updated_at`, qui est partagé.

**TF1 (requis) : une ressource rattachée à une note staff est lisible par les joueurs.**
- `team_followup_resources_select` ne demande que `group_role(group_id) is not null`. Un joueur lit donc l'URL, le titre et le `note_id` d'une ressource attachée à une note `staff_only`.
- **Correctif :** `using (private.can_manage_followup(group_id) or (private.group_role(group_id) is not null and (note_id is null or exists (select 1 from public.team_followup_notes n where n.id = note_id and not n.staff_only))))`.
- **Même idée, en faible, pour les lignes d'ordre du jour `kind = 'note'` d'un ordre du jour visible.** Un joueur voit le `note_id` d'une note staff, et le `label` s'il recopie le texte de la note.
  - **Correctif :** dans la policy de lecture membre des lignes, exclure les notes `staff_only`, ou refuser une note staff dans une ligne. Côté interface, ne jamais copier le corps d'une note staff dans `label`.

**TF2 (requis, décision à prendre) : l'interface promet aux joueurs que leur avis est anonyme, ce que la base ne garantit pas.**
- Les joueurs lisent « facultatif, anonyme pour l'équipe » (`fr.json:4979`, et le même texte en anglais).
- Or la RLS donne au staff (owner, coach, manager, analyst) chaque ligne avec son `user_id`, et n'importe quel membre du staff peut la lire par l'API.
- De plus, avec une seule réponse dans la semaine, la moyenne et le mot affichés désignent déjà la personne.
- **Option A, recommandée :**
  - retirer au staff la lecture directe : `select` limité à `user_id = auth.uid()` ;
  - ajouter une RPC SECURITY DEFINER `team_followup_week_pulse(group, weeks)` qui ne renvoie que le nombre de réponses, la moyenne et les mots mélangés, et rien en dessous de 3 réponses.
- **Option B :** changer le texte en « visible par le staff, affiché en moyenne », en français et en anglais.

**TF3 (faible) : une lecture peut être déplacée vers un ordre du jour caché.**
- `team_followup_agenda_reads_update` ne revérifie pas la visibilité, et le grant permet de changer `agenda_id`. Un membre peut donc déplacer sa lecture vers un ordre du jour caché de son groupe, s'il en connaît l'uuid.
- L'impact est faible : une fausse lecture visible du staff, et un oracle d'existence qui demande l'uuid.
- **Correctif :** reprendre dans le `with check` de l'UPDATE la clause `exists (…visible_to_players or can_manage_followup…)` de l'INSERT.

**À valider par l'utilisateur :**
- les membres lisent les KPI suivis et les notes « équipe » : acceptable, c'est la maquette de la vue joueur ;
- les joueurs à l'essai (`tryout`) lisent aussi les points, les notes équipe et les ordres du jour visibles, puisque `group_role` n'est pas nul pour eux.

**Remarques mineures :**
- les plafonds sont comptés sans verrou, ce qui permet de les dépasser d'une ou deux lignes en cas d'écritures simultanées : sans gravité, c'est un garde-fou ;
- la fenêtre de l'avis joueur (`current_date - 14`) accepte, le lundi, la semaine d'avant la précédente : c'est le jour de marge voulu, sans gravité.

### 03/12/2026 : Suivi équipe, contre-revue et objectif personnalisé (`20261203110000`)

**Méthode.** Relecture du diff ; sur la production, lecture seule (définitions des fonctions, grants, policies). Rien n'est appliqué ni commité.

**Suivi équipe (`20261203100000`) : TF2 corrigé, TF1 et TF3 toujours ouverts.**
- **Droits (« le staff voit, seul le coach modifie ») : OK.** `can_manage_followup` (owner, coach) sert à toutes les écritures, et `can_view_followup` (owner, coach, manager, analyst) à toutes les lectures staff.
- **TF2 : corrigé.**
  - Chaque joueur ne lit plus que sa propre ligne.
  - Le staff ne passe que par `team_followup_weekly_summary`, une fonction SECURITY DEFINER avec `search_path` vide, qui renvoie `FORBIDDEN` (42501) hors staff. Elle donne le nombre de réponses, la moyenne et les mots triés, sans nom ni ordre de réponse.
  - Avec une seule réponse, le staff connaît la note mais pas son auteur, puisqu'il ne voit pas qui a répondu. C'est acceptable. Un seuil minimal (2 ou 3 réponses) reste une option.
- **TF1 : toujours ouvert, requis.** `team_followup_resources_select` ne demande toujours que `group_role(group_id) is not null`, donc une ressource rattachée à une note `staff_only` est lisible par les joueurs. Il en va de même pour les lignes d'ordre du jour `kind = 'note'` (faible).
- **TF3 : toujours ouvert, faible.** Le `with check` de `team_followup_agenda_reads_update` ne revérifie pas la visibilité de l'ordre du jour.
- **Nouveautés : OK.**
  - **`team_followup_resource_views` :**
    - `group_id` est recopié depuis la ressource et `seen_at` vient de l'horloge de la base ;
    - un membre ne marque une vue que pour lui-même ;
    - le staff lit toutes les vues : c'est l'assiduité nominative, à mentionner dans la politique de confidentialité avec les lectures d'ordre du jour.
    - Une fois TF1 corrigé, il faudra aussi refuser une vue sur une ressource de note staff : sinon, connaître son uuid suffit pour savoir qu'elle existe.
  - `watch_before` n'est accepté que pour une ressource (check). `duration_min` est borné à 600, et le statut `dropped` est ajouté.

**Objectif personnalisé (`20261203110000`) : OK.**
- **Check :** `custom_label` (3 à 120 caractères une fois rogné) est rempli si et seulement si `objective_ids = '{custom}'`. La production compte 1 ligne, sans `custom`, donc la contrainte passe.
- **Grants :**
  - **Avant (lu sur la production) :** anon et authenticated avaient tous les droits, et `assignments_update` permet au joueur de modifier sa propre ligne. Il pouvait donc réécrire l'objectif, l'échéance et `overdue_notified` : le correctif ferme ce trou.
  - **Désormais :** l'UPDATE est limité à `status`. Le code ne met à jour que `status` (`collabCore.setAssignmentStatus`), et l'insertion passe `objective_ids = ['custom']` avec le libellé.
- **Notifications :** `customLabel` est ajouté aux données. L'interface l'affiche comme du texte React (`assignedLabel.ts`), sans HTML.
- **Rollback :** les deux fonctions restaurées sont identiques à celles de la production. Le rollback rend l'UPDATE complet à authenticated, ce qui rouvre le trou, mais c'est l'état d'avant. Il supprime aussi les objectifs personnalisés, comme annoncé.
- **Hygiène, faible :** authenticated garde TRUNCATE, REFERENCES et TRIGGER (le réglage par défaut de Supabase). TRUNCATE n'est pas exposé par l'API ; à retirer lors d'un ménage global.

### 03/12/2026 : Suivi équipe, contre-revue de TF1 à TF3 : OK, `20261203100000` peut être appliquée (après le go de l'utilisateur)

Relecture du diff de Back (`back-suivi-equipe-cyber-tf-diff-03-12.diff`), présent dans le fichier de migration. Back a fait le test annulé sur la production. Rien n'est appliqué ni commité.

- **TF1 : corrigé.**
  - Un membre non staff ne lit plus une ressource ni une ligne d'ordre du jour rattachée à une note `staff_only`, et le staff (`can_view_followup`) garde tout.
  - La sous-requête sur les notes passe elle-même par la RLS de l'appelant : une note staff y est invisible pour un joueur, donc la ligne reste cachée. C'est une double protection.
- **TF2 : corrigé.** Sous 3 réponses, `team_followup_weekly_summary` ne renvoie que le nombre de réponses : la moyenne vaut null et la liste de mots est vide.
- **TF3 : corrigé.** Le `with check` de l'UPDATE de `agenda_reads` reprend la condition de visibilité de l'INSERT.
- **Reste, faible, non bloquant :** `team_followup_resource_views_insert` ne filtre pas les ressources de note staff. Avec l'uuid d'une telle ressource, un joueur peut savoir qu'elle existe et y poser une vue. L'uuid n'est pas devinable, donc l'impact est négligeable. Le correctif possible consiste à reprendre le même `exists` que TF1.
- **Toujours à faire :**
  - mentionner l'assiduité nominative (ressources vues, ordres du jour ouverts) dans les deux politiques de confidentialité ;
  - décision de l'utilisateur sur la visibilité pour les joueurs à l'essai, remontée au Chief.
- **Complément du 03/12 : vues sur une ressource de note staff, corrigé.** L'INSERT et le `with check` de l'UPDATE de `team_followup_resource_views` exigent maintenant que la ressource soit lisible par l'appelant, par une sous-requête soumise à la RLS de TF1. Relu dans le fichier ; Back l'a testé sur la production dans un bloc annulé (refus 42501).
  - **Résidu négligeable :** le trigger definer `set_group` répond `NOT_FOUND` pour un uuid inexistant, et la RLS répond 42501 pour une ressource cachée. Cette différence suppose de connaître l'uuid.

## 03/12/2026 — Résumé d'équipe écrit par un joueur de la partie (`20261203150000_team_summary_minimap_writer.sql`)

**Méthode.** Relecture de la migration et de son rollback ; sur la production, lecture seule (définition actuelle, grants, policies de `team_session_games`). Le côté desktop (`analyst.ts`) n'a pas été relu, faute de temps. Rien n'est appliqué.

**Verdict : 2 correctifs requis (MW1, MW2).** Le reste est OK.

- **(1) `played_team_game` : OK.** La jointure ne construit aucune requête dynamique. Sur la production, `match_json` ne peut être modifié que par l'auteur de la partie ou par les gestionnaires de la session, qui peuvent déjà écrire le résumé. Un joueur ne peut donc pas falsifier les participants de la partie d'un autre.
  - **Faible :** si `participants` n'est pas un tableau, `jsonb_array_elements` lève une erreur au lieu de renvoyer false ; ajouter un `jsonb_typeof(...) = 'array'`.
  - **Hygiène :** l'exécution peut être retirée à authenticated, puisque seule la RPC definer s'en sert.
- **MW1 (requis) : ordre d'application.** `private.played_team_game` est une fonction SQL qui lit `member_riot_accounts`, et cette table **n'existe pas sur la production** (20261202160000 n'est pas appliquée). Le corps étant vérifié à la création, la migration échouera tant que 20261202160000 n'est pas appliquée. Il faut l'appliquer après, ou passer la fonction en plpgsql.
- **(2) Chiffres faux, MW2 (requis) : un joueur peut verrouiller le résumé partagé.**
  - Un joueur de la partie (essais compris) peut écrire n'importe quel contenu marqué `positions = 'minimap'`, avec `objectiveRules.v = 999999`.
  - La règle « jamais de retour de minimap vers timeline » s'applique **aussi au staff** : plus aucun résumé timeline ne peut alors le remplacer.
  - Un joueur peut aussi écraser à tout moment un résumé minimap du staff, puisque rien ne compare deux résumés minimap.
  - C'est plus large qu'aujourd'hui, où seuls l'auteur et le staff écrivent. Un joueur à l'essai pourrait gonfler ses propres chiffres.
  - **Correctif :**
    - enregistrer qui a écrit le résumé (`timeline_summary_by`) ;
    - un non-staff ne remplace qu'un résumé vide, timeline, ou écrit par lui-même ;
    - le staff peut toujours remplacer, au moins avec un paramètre `p_force` ;
    - borner `v` côté serveur (par exemple à la version courante + 1) ;
    - décider si les joueurs à l'essai peuvent écrire.
- **(3) Taille : OK.** `pg_column_size` est testé avant toute lecture. Le plafond de 2 Mo est large (le plus gros résumé en production fait 11 Ko) : 256 Ko suffiraient.
- **(4) Rollback : OK.** La fonction restaurée est identique à la définition actuelle de la production, et le helper est supprimé.
- **Hygiène, hors périmètre :** anon a INSERT, SELECT et DELETE sur `team_session_games`. La RLS ne lui donne aucune ligne, mais ces droits sont à retirer.

### 03/12/2026 : résumé d'équipe écrit par un joueur, contre-revue de MW1 et MW2 : OK

**Verdict.** `20261203150000` peut être appliquée **après 20261202160000**, une fois que l'utilisateur a donné son accord.

**Méthode.** Relecture de :
- la migration et son rollback ;
- le côté desktop : `analyst.ts` `refreshTeamSummariesForMatch`, `minimapReader.ts:150`, et `analystCore.loadTeamGameTimeline` / `teamTimelineCore`.

Rien n'est appliqué ni commité.

- **MW1 : corrigé.**
  - `played_team_game` passe en plpgsql.
  - `member_riot_accounts` n'est lue que si `to_regclass` la trouve, par un `execute … using` avec des valeurs en paramètres, donc sans injection.
  - La garde `jsonb_typeof = 'array'` est en place, chaque participant est filtré sur `object`, et l'exécution est retirée à authenticated.
- **MW2 : corrigé.**
  - **Qui a écrit :** `timeline_summary_by` est vidé par un trigger à l'insertion. authenticated n'a que `UPDATE(match_json)` sur la table (lu en prod), donc seule la RPC écrit cette colonne.
  - **Un non-staff :** son résumé doit être marqué `minimap`, avec `v` entre 1 et `max_objective_rules_version()` (6). Il ne remplace qu'un résumé vide, timeline, ou le sien.
  - **Le staff (staff, gestionnaires de session, auteur de la partie) :** sans `p_force`, pas de retour d'un résumé minimap vers un résumé timeline, sauf si le moteur est plus récent. Avec `p_force`, le staff peut toujours corriger, donc il n'y a plus de verrou possible.
  - **Taille :** 256 Ko au plus, et le résumé doit être un objet JSON.
- **Ancienne signature :** la RPC à 2 arguments est supprimée. PostgREST résout les appels nommés `{p_game, p_summary}` vers la nouvelle version, grâce à la valeur par défaut de `p_force` : les apps déjà installées continuent de fonctionner.
- **Rollback : OK.** Il restaure la version à 2 arguments, identique à la prod, puis supprime le helper, la fonction de version, le trigger et la colonne.
- **Desktop : OK.**
  - La recherche par `match_id` se fait avec `.eq`, en passant par la RLS (membres du groupe), et elle est limitée à 20 lignes.
  - Le résumé envoyé ne contient que des chiffres dérivés : les séries par minute déjà partagées, `objectiveRules`, les compteurs de wards, `deathReads` et `ejcs`. Aucune position de la minimap seconde par seconde n'est envoyée, ni aucune vidéo, ni aucune image.
  - Tout échec est silencieux (`.then(noop, noop)`, `catch`).
- **Reste, faible et accepté :**
  - Un joueur peut toujours remplacer un résumé timeline du staff par des chiffres faux marqués `minimap`. Le staff peut corriger avec `p_force`, et `timeline_summary_by` permet d'identifier l'auteur.
  - **Recommandation :** afficher la provenance (« lu par X ») au staff, et lui donner un bouton « relire » qui passe `p_force`.
  - **Hygiène, avant ce changement :** anon garde INSERT, SELECT et DELETE sur `team_session_games` (la RLS ne lui donne aucune ligne).

## 03/12/2026 : réseau de neurones des wards (minimap), choix de la dépendance : OK pour zéro dépendance

Demande d'Engine (go de l'utilisateur relayé par le Chief), rapport `docs/moteur/RAPPORT_03-12_minimap_contexte.md`
§ 3.2 quater. Rien n'est installé. Revue de conception, aucun code de chargeur à relire pour l'instant.

**Verdict : oui au chemin sans dépendance** (petit CNN en TypeScript, inférence dans `electron/main/minimap`,
entraînement dans `scripts/`). C'est l'option la plus sûre : rien à installer, aucun script d'installation, aucun
binaire natif, aucun réseau à l'exécution.

- **À savoir :** `onnxruntime-node` est **déjà livré** dans l'app (1.30.0, tiré par `@huggingface/transformers` 4.3.2
  pour Whisper, avec `asarUnpack`). L'utiliser n'ajouterait donc pas de nouveau paquet, mais il faudrait Python pour
  entraîner et on se lierait à la version que choisit transformers. Le zéro dépendance reste préférable.
- **Repli tfjs-core + tfjs-backend-cpu 4.22.0 :** acceptable en `devDependencies` seulement, version exacte et
  `package-lock.json` avec `integrity`, jamais `tfjs-node`, et vérifier qu'il n'entre pas dans le paquet
  (`files: node_modules/**/*` d'electron-builder embarque tout `node_modules` : à exclure explicitement).

**Exigences pour le chargeur de poids :**
1. **Emplacement :** fichier lu seulement depuis le paquet de l'app (`out/` dans l'asar ou `extraResources`), jamais
   depuis `userData`, un dossier choisi par l'utilisateur, ni le réseau. Un nouveau modèle n'arrive que par une mise à
   jour de l'app.
2. **Format binaire fixe :** en-tête court (magique, version de format), puis des float32 little-endian. **L'architecture
   et les formes sont écrites dans le code, pas dans le fichier** : le fichier ne choisit aucune taille d'allocation.
   Rejet si `byteLength` diffère exactement de la taille attendue (calculée depuis le code).
3. **Lecture :** `DataView.getFloat32(off, true)` ou copie dans un `ArrayBuffer` neuf. Pas de `new Float32Array(buf.buffer,
   buf.byteOffset)` sur un Buffer Node : le décalage n'est pas toujours multiple de 4 (RangeError).
4. **Valeurs :** toutes `Number.isFinite`, et bornées (par exemple |w| < 1e3). Un NaN ou un Inf fait échouer le
   chargement.
5. **Interdits :** `eval`, `Function`, `v8.deserialize`, pickle ou tout format d'objets. JSON de nombres toléré pour un
   brouillon, binaire préféré.
6. **Intégrité :** sha256 du fichier écrit dans un test unitaire (détecte un échange accidentel ; l'asar n'est pas
   signé, donc ce n'est pas une défense contre un attaquant local).
7. **Échec propre :** fichier absent ou invalide → réseau désactivé, retour au détecteur actuel ou « — », jamais de crash.
8. **Inférence bornée :** taille d'entrée bornée (minimap recadrée à une taille maximale), budget de temps par partie,
   en tâche de fond comme la lecture actuelle.

**Données d'entraînement :** les découpes viennent des enregistrements de l'utilisateur. Le dépôt est public : jeu de
données et découpes hors du dépôt (`.gitignore`), seuls le script et le fichier de poids sont commités. Les poids ne
contiennent pas d'image exploitable. Aucune nouvelle donnée ne part vers le cloud : seuls les événements de ward dérivés,
déjà couverts par le plafond de 256 Ko du résumé d'équipe.

## 03/12/2026 : lancer le lecteur de replay de LoL depuis un .rofl importé (piste 3) : OK avec RP1 à RP6

Demande de Back (Suivi équipe), conception seulement, rien n'est codé. Rapport `docs/prod/RAPPORT_REPLAYS_COACH_03-12.md`,
piste 3. Code relu pour vérifier les appuis : `electron/main/lcuClient.ts` (GET seulement, liste blanche ancrée,
127.0.0.1, mot de passe du lockfile, 5 s, 8 Mo), `roflImport.ts` (`readRoflFile`, `defaultReplayDir`),
`roflCore.matchIdFromRoflName` et `sessionCustomGames.matchIdOfSourceFile`.

**Verdict : OK pour coder**, avec ces changements. La conception est bonne : un seul POST, chemin construit dans le
module, corps fixe, nom de fichier recalculé, aucun chemin venu du renderer, copie sans écrasement.

- **À savoir :** `sourceFile` d'une partie d'équipe vient du cloud (`team_custom_games.source_file`), donc d'un autre
  membre du groupe. L'analyse stricte existante (nom de base seulement, plateforme de la liste fermée, 6 à 13 chiffres,
  nom reconstruit) suffit : un membre malveillant ne peut choisir qu'un numéro de partie. De même, le contrôle du tableau
  de score compare le fichier à une ligne écrite par ce membre : il prouve la cohérence, pas l'authenticité. Acceptable,
  car c'est l'utilisateur qui choisit le fichier.
- **RP1 (à faire) :** le gameId du POST vient **seulement** de `matchIdFromRoflName` ou `matchIdOfSourceFile` appliqué au
  `sourceFile` stocké, puis `Number.isSafeInteger` avant de construire le chemin. Aucun autre chemin d'entrée.
- **RP2 (à faire), fenêtre entre contrôle et copie :** valider **la copie** et non seulement la source. Copier avec
  `COPYFILE_EXCL` vers le nom final, relire la copie (`readRoflFile` + tableau de score + patch), et la supprimer en cas
  d'échec (seulement le fichier que l'app vient de créer). En cas (a), appliquer aussi le contrôle du tableau de score au
  fichier trouvé, pour ne pas lancer une autre partie que celle affichée.
- **RP3 (à faire) :** contrôles de phase, de mise à jour et de patch **avant** la copie, pour ne pas laisser de fichier
  inutile dans le dossier Replays.
- **RP4 (à faire), anti-répétition :** un seul appel `replay:watch` à la fois et 10 s d'attente après un POST, côté main.
  Le renderer ne peut pas relancer le client en boucle.
- **RP5 (à faire) :** le POST passe par le même transport que `lcuGet` (127.0.0.1, port et mot de passe relus dans le
  lockfile, 5 s, réponse bornée, ne lève jamais d'erreur). L'en-tête `Authorization` et le chemin choisi ne sont jamais
  écrits dans un journal ni renvoyés au renderer, qui ne reçoit qu'un code.
- **RP6 (à faire), boîte « Ouvrir » :** fenêtre parente, `properties: ['openFile']` seulement, filtre `.rofl`,
  `defaultPath` = dossier Replays, chemin non mémorisé.
- **Rescan (`POST /lol-replays/v1/rofls/scan`) : accordé d'avance**, si le test du cas (b) montre qu'il est nécessaire :
  chemin fixe sans paramètre, sans corps, dans la même fonction, et seulement juste après une copie réussie du cas (b).
  Pas besoin de revenir vers Cyber pour lui ; le signaler dans le compte rendu.
- **Hors de cette revue :** le POST « download » cité au § 93 du rapport (piste 2) n'est pas couvert. Il demande sa
  propre revue.
- **Bas, accepté :** le dossier Replays personnalisé est lu dans `LCULocalPreferences.yaml`, donc il peut pointer
  n'importe où sur le disque. L'app n'y écrit qu'un `.rofl` au nom fixe, sans écraser : acceptable.

## 03/12/2026 : POV YouTube des sessions d'équipe (piste 1) : à corriger avant application (PV1, PV2, PV6)

Demande de Back (Suivi équipe). Relus : `supabase/migrations/20261203120000_session_povs.sql` et son rollback,
`src/lib/sessionPovsCore.ts`, `electron/main/sessionPovPublish.ts`, `ipc/sessionPovs.ipc.ts`, `web/src/sessionPovsWeb.ts`,
`youtubeAutoUpload.ts`, `youtubeQueueCore.ts`, et les politiques. Prod lue en lecture seule : `group_sharing` a sa clé
`(group_id, user_id)`, et authenticated a l'UPDATE **de toute la table** (donc aussi `group_id` et `user_id`) et le DELETE
sur sa ligne ; `private.has_group_role`, `group_role` et `team_session_group` existent.

**Ce qui est bon :** seul l'identifiant de 11 caractères est stocké, vérifié en base (regex) et à la relecture ; les
adresses sont reconstruites (`youtube-nocookie` intégré, `youtube.com` en secours) ; `group_id` est recopié par trigger et
n'est pas dans le grant d'UPDATE ; lecture limitée au joueur et au staff ; écriture par le joueur seul avec consentement
vérifié en base ; IPC en zod strict ; consentement relu avant de publier le lien ; envoi toujours en non répertorié ;
déconnexion de YouTube = file vidée. Rollback complet.

- **PV1 (à faire, moyen) :** un membre qui a activé le partage peut attacher **n'importe quelle vidéo YouTube** à
  **n'importe quelle partie de session** du groupe, même une qu'il n'a pas jouée (appel direct à l'API). Le staff
  l'ouvre dans un lecteur en lecture automatique. **Correctif :** dans les `with check` d'INSERT et d'UPDATE, exiger que
  le joueur ait joué la partie : `private.played_team_game(session_game_id, auth.uid())` de 20261203150000 (donc
  appliquer après elle), via une petite fonction `private` qui prend `auth.uid()` elle-même et que authenticated peut
  exécuter (le schéma `private` n'est pas exposé par PostgREST).
- **PV2 (à faire, moyen) : retrait du consentement contourné.** Le trigger d'effacement ne part que sur `UPDATE OF
  share_session_povs`. Or le joueur peut **supprimer** sa ligne `group_sharing`, ou **changer son `group_id`** (UPDATE de
  toute la table) : le consentement disparaît et les liens restent visibles du staff. **Correctif :** trigger `after
  update or delete on group_sharing` qui efface `where group_id = old.group_id and user_id = old.user_id` quand
  `old.share_session_povs` et (`DELETE`, ou partage coupé, ou `group_id`/`user_id` changé). Mieux encore, en plus :
  retirer `group_id` et `user_id` de l'UPDATE de `group_sharing` (grant par colonne), à vérifier avec les autres
  écritures de cette table.
- **PV3 (recommandé) :** `queueSessionPov` réutilise une vidéo déjà sur YouTube (`publishSessionPovs(..., true)`) sans
  tenir compte d'un « sans son » demandé pour ce groupe. Ne pas lier une vidéo avec son quand `targets.audio = 'none'`
  (ou la renvoyer sans son).
- **PV4 (recommandé) :** relire le consentement et le choix du son **au moment de lancer l'envoi**, pas seulement avant
  de publier le lien : un joueur qui coupe le partage pendant l'attente ne doit pas voir la vidéo partir sur sa chaîne.
- **PV5 (recommandé) :** quand un élément déjà dans la file de l'upload automatique devient une POV de session, son
  réglage « sans son » personnel est remplacé par le son du groupe. Appliquer le plus strict des deux.
- **PV6 (à faire) :** le texte de la politique a été écrit dans `site/public/*.html`, qui est la **sortie** de
  `site/build.mjs` : il sera effacé au prochain build. La source `site/src/legal/confidentialite.html` et
  `privacy.html` n'a pas la POV. Préciser aussi que « non répertoriée » veut dire visible de toute personne qui a le lien.
  Écart déjà présent avant ce lot : la politique dans l'app (`src/legal/privacy.*.md`, `LegalDialog`) n'a ni le Suivi
  d'équipe ni les POV.
- **Bas, accepté :** NOT_FOUND (P0002) contre 42501 laisse savoir si l'identifiant d'une partie de session d'un autre
  groupe existe (UUID impossible à deviner).

**Verdict : ne pas appliquer avant PV1, PV2 et PV6.** Contre-revue ensuite.

## 03/12/2026 : fiches à partir de .rofl extérieurs, et code du lancement de replay (piste 3) : OK

Demande de Back. Relus : `electron/main/externalRofl.ts`, `externalRoflCore.ts`, `ipc/externalRofl.ipc.ts`,
`prisma/migrations/20261203130000_external_series`, `replayWatch.ts`, `replayWatchCore.ts` et le diff de
`lcuClient.ts`. Rien n'est lancé ni commité.

**Lancement de replay (piste 3) : conforme à RP1 à RP6.** Numéro de partie seulement depuis `matchIdOfSourceFile`, puis
`Number.isSafeInteger` (RP1) ; copie avec `COPYFILE_EXCL` puis la copie revérifiée et supprimée en cas d'échec, contrôle
du tableau de score aussi en cas (a) (RP2) ; phase, mise à jour et patch avant la copie (RP3) ; un lancement à la fois et
10 s entre deux POST dans `lcuClient` (RP4) ; même transport que les GET, seul un code sort du module, le journal
n'écrit que le code (RP5) ; dialogue avec parent, `openFile`, filtre `.rofl`, chemin non gardé (RP6). Deux GET ajoutés
à la liste blanche, ancrés ; le POST `scan` n'est pas ajouté.

**Fiches extérieures : OK.**
- Stockage local seulement : `ExternalSeries` et `ExternalGame` ne sont ni dans `syncSchema` ni dans `backupCore`
  (vérifié ; seul `ExternalReview`, une autre table, y est). Le chemin du fichier ne quitte jamais le main
  (`getExternalSeries` ne le renvoie pas), le puuid est remis à null, la fiche ne contient que `memberId = ext:<riotId>`.
- Import : dialogue du main (aucun chemin venu du renderer), `readRoflFile` borné, saison courante, doublons par SHA-256,
  7 parties au plus. IPC en zod.
- CSV : `= + - @`, tabulation et retour neutralisés par une apostrophe, guillemets doublés, séparateur « ; ». Correct.
- PDF : fenêtre cachée en sandbox, `javascript: false`, sans preload, navigation et nouvelles fenêtres refusées, CSP
  `default-src 'none'` ; tous les textes passent par `esc`. Une URL `data:` a une origine opaque : aucun accès aux
  données de l'app.
- **EX1 (recommandé, bas) :** limiter le nombre de fichiers lus par import (par exemple 20) avant de calculer les SHA-256 :
  une sélection de centaines de fichiers de 300 Mo serait toute lue avant d'en garder 7.
- **EX2 (détail) :** passer aussi les nombres insérés tels quels dans le HTML (`gamesCounted`, objectifs, côtés) par
  `esc` ou `Number()`, par défense en profondeur. Sans risque aujourd'hui (pas de script, CSP fermée).
- **À savoir, accepté :** un .rofl extérieur vient d'un tiers (internet). « Lancer le replay » le remet au client LoL,
  dont le lecteur de replay n'est pas sous notre contrôle ; l'app ne vérifie que l'en-tête et les métadonnées. C'est ce
  que ferait l'utilisateur en copiant le fichier lui-même.
- **Confidentialité (recommandé) :** ces replays contiennent les Riot ID et les puuid de tiers. Ils restent sur le PC et
  le puuid n'est jamais affiché ni exporté : ajouter une phrase dans la politique (« les replays extérieurs importés
  restent sur votre PC, rien n'est envoyé à Ascend »).

## 03/12/2026 : POV de session, contre-revue de PV1 à PV6 : OK

Relus : `supabase/migrations/20261203160000_session_povs.sql` (renumérotée) et son rollback, `sessionPovPublish.ts`,
`youtubeAutoUpload.ts` (`pump`), `youtubeQueueCore.ts`, les politiques `site/src/legal/*.html` et
`src/legal/privacy.*.md`. Tests de Back sur la prod dans un bloc annulé (cités par lui, non rejoués ici).

- **PV1 : corrigé.** `private.played_my_team_game(p_game)` (SQL, security definer, `search_path` vide) prend
  `auth.uid()` elle-même : un appelant ne peut interroger que ses propres parties. `played_team_game` reste fermée à
  authenticated. Exigée dans les `with check` d'INSERT et d'UPDATE. Le corps SQL est validé à la création, donc l'ordre
  20261202160000 → 20261203150000 → 20261203160000 est forcé.
- **PV2 : corrigé.** Effacement sur `after update or delete` de `group_sharing` (suppression, partage coupé ou clé
  changée, sur les valeurs `old`), et `group_sharing_keys_fixed` refuse tout changement de clé (42501). L'upsert qui
  réécrit la même clé passe. Garder le grant UPDATE sur la clé est donc acceptable.
- **PV3 : corrigé.** Le son est lu groupe par groupe ; une vidéo avec son, ou réutilisée (son inconnu), n'est jamais
  liée dans un groupe réglé sans son, y compris pour une vidéo déjà sur YouTube.
- **PV4 : corrigé.** Consentement et son relus juste avant chaque envoi ; lecture impossible → report d'une minute, jamais
  d'envoi ; plus de consentement → l'élément sort de la file ou redevient un envoi automatique.
- **PV5 : corrigé.** Marqueur `auto` ; le plus strict des deux sons tant que l'upload automatique est activé ; les
  éléments stockés avant ce lot sont lus comme `auto`. La visibilité d'une POV reste « non répertoriée » même si l'upload
  automatique est réglé en public (plus strict).
- **PV6 : corrigé.** Texte dans les sources du site (FR et EN) et dans la politique de l'app, avec la ligne Suivi
  d'équipe ajoutée ; « toute personne qui a son lien peut la regarder » est dit.
- **PV7 (recommandé, texte) :** la politique dit « micro compris » mais plus que la vidéo contient aussi **la voix des
  coéquipiers** (vocal de l'équipe capté par l'enregistrement), alors que c'est la raison du réglage du son. Le
  rétablir dans les 4 copies et dans le libellé du réglage.
- **À savoir :** seul un joueur dont un compte Riot **vérifié** a joué la partie peut publier sa POV (règle de
  `played_team_game`) ; l'écran doit dire pourquoi sinon. Couper le partage **pendant** un envoi laisse la vidéo partir
  sur la chaîne du joueur (non liée) : bas, accepté.

**Verdict : OK pour appliquer**, après 20261202160000 puis 20261203150000, une fois l'accord de l'utilisateur donné.

## 03/12/2026 : .rofl extérieurs, EX1 et EX2 et la politique : vérifiés, OK

- EX1 : `MAX_FILES_PER_IMPORT = 20` (`externalRofl.ts`), les fichiers au-delà sont ignorés sans lecture ni hachage.
- EX2 : les compteurs du HTML passent par `int()` (`Number`, arrondi, sinon « — »).
- Politique : ligne sur les replays extérieurs présente dans les 4 copies (`site/src/legal` FR et EN,
  `src/legal/privacy.*.md`).

## 03/12/2026 : Riot ID en NFC, bouton « Vérifier » et secours pour Njörd : OK, avec RI1 et des réserves sur le secours

Demande de Back. Relus : `src/lib/riotIdPathCore.ts`, le diff des Edge Functions `verify-member-puuid` et
`resolve-guest-puuid`, `collab:verify-my-puuid` (`collab.ipc.ts`, `cloud/collab.ts`, preload), et
`docs/prod/RELANCE_VERIFICATION_NJORD_03-12.sql`. Rien n'est déployé ni exécuté.

- **NFC et trim : OK.** La normalisation NFC (canonique, pas NFKC) ne fabrique pas de `/`, `?` ou `#`, et
  `encodeURIComponent` reste la dernière étape. Le reste du diff de `verify-member-puuid` est la partie LA1 déjà revue.
- **RI1 (recommandé, bas, déjà présent avant) :** `encodeURIComponent` laisse passer `.` : une partie valant `.` ou `..`
  devient un segment de chemin que `fetch` résout (`/by-riot-id/../x` → `/accounts/x`) vers le proxy. Impact faible
  (le tag est le dernier segment, `/` est encodé), mais `group_members.riot_id` n'a qu'une limite de longueur. Refuser
  une partie vide, `.` ou `..` dans `riotIdUrlPart` (app et 2 fonctions).
- **`collab:verify-my-puuid` : OK.** Aucun argument, jeton de l'utilisateur, la fonction ne touche que les lignes de
  l'appelant. **Recommandé :** 30 s d'attente entre deux appels côté main ; chaque clic relance account-v1 pour toutes
  ses appartenances et ses comptes liés (pas de limite côté fonction, LA4).
- **Secours SQL pour Njörd : acceptable en dernier recours, attendre sa mise à jour reste préférable.**
  - Le puuid vient de `match_json`, écrit par les apps des membres (le rapporteur ou le staff de la session), pas lu
    sur Riot par le serveur : un membre pourrait l'avoir forgé. `verified` voudrait alors dire moins que d'habitude.
  - Ça se corrige seul : une fois Njörd à jour, `needsPuuidVerification` compare ce puuid à celui de son compte local
    et relance la vérification s'il diffère ; la fonction revérifie toutes ses lignes.
  - **Si on l'utilise :** exiger que le puuid vienne de parties envoyées par au moins **deux rapporteurs différents** ;
    si `20261202160000` est appliquée avant, vérifier aussi `member_riot_accounts` ; échec sûr si `riot_id` n'est pas
    en NFC (0 ligne). Exécution uniquement avec l'accord de l'utilisateur.

## 03/12/2026 : glisser-déposer de .rofl (`external:import-paths`), options du PDF, RI1 et secours Njörd : OK avec DP1

Relus : `droppedPathProblem` et `importExternalPaths` (`externalRoflCore.ts`, `externalRofl.ts`), `externalRofl.ipc.ts`,
`PDF_FOOTER`, `riotIdUrlPart` (app et 2 fonctions Edge), `verifyMyPuuidNow`. Rien n'est déployé.

- **Glisser-déposer : OK.** Le seul IPC qui reçoit un chemin du renderer. zod (1 à 7 chaînes de 1 024 au plus), puis
  dans le main : chemin local absolu `X:\` seulement (UNC, `\?\`, `\.\`, `//` refusés, donc pas de fuite NTLM vers un
  serveur choisi par une page), ni NUL ni `.`/`..`, extension `.rofl` finale ; `lstat` fichier régulier non lien ;
  `realpathSync.native` égal au chemin (pas de jonction) ; puis les mêmes règles que le dialogue. Seul le nom de base
  revient.
- **DP1 (recommandé, bas) :** refuser un `:` ailleurs qu'en position 1. `C:\x\fichier:a.rofl` (flux de données
  alternatif NTFS) passe les contrôles et serait lu. Impact faible (lecture locale bornée), contrôle d'une ligne.
- **Lecteur réseau monté sous une lettre : accepté.** C'est l'utilisateur qui l'a monté, la session SMB existe déjà ;
  une page ne peut pas en créer un. `GetDriveType` n'est pas nécessaire.
- **PDF : OK.** Options en zod strict (4 booléens et une énumération), même fenêtre cachée sans script ni preload, CSP
  `default-src 'none'`, aucune image ; pied de page fixe sans donnée.
- **RI1 : corrigé** (vide, `.` et `..` refusés : erreur dans l'app, 404 sans requête dans les 2 fonctions).
- **Bouton « Vérifier » : corrigé** (30 s entre deux appels, côté main).
- **Secours Njörd : garde-fous en place** (2 rapporteurs au moins, un seul puuid, aucun autre détenteur). Il renvoie 0
  ligne aujourd'hui : on attend sa mise à jour, ce qui est la bonne option.

## 04/12/2026 · Cadres hebdo partagés (`20261204120000_group_weekly_awards`) : OK avec W2 et W3

Relu : migration, rollback, `docs/notes/RAPPORT_CADRES_HEBDO_04-12.md`. Prod lue en lecture seule (policies de
`group_guest_players`, `group_members`, `trial_candidates`, `private.can_read_trials`).

Solide : fonctions `security definer` avec `search_path = ''`, roster serveur non exécutable par les clients, tables en
lecture seule pour les membres (revoke all puis grant select, policy `private.group_role`), anon exclu, JSON typé et
borné, classement reconstruit côté serveur, rollback dans le bon ordre. 27 cas testés par Back dans un bloc annulé.

- **W1 (accepté, à noter dans DECISIONS)** : le roster partagé compte les invités en essai. Un joueur simple ne peut pas
  lire les essais (`can_read_trials` = owner, coach, manager, analyst), mais il lit déjà les invités et leur puuid. Il
  peut donc déduire qu'un invité sans lineup est en essai : un bit, sans statut ni notes. Acceptable, car les cadres
  doivent être identiques pour tous.
- **W2 (à corriger)** : `rule_version` vient du client (1 à 1000). Un membre envoie un faux résultat avec 1000 et le
  fige pour toujours, même contre une vraie nouvelle règle. Correctif : un maximum côté serveur
  (`private.weekly_awards_rule_max()`, relevé par migration à chaque nouvelle règle), sinon `BAD_RULE`.
- **W3 (à corriger)** : `group_rank_readings` peut grossir sans limite. 200 lignes par appel, appels illimités, et
  chaque état distinct fait une ligne. Un membre peut remplir la base (plafond de coût de 2 €). Correctif : après la
  purge, refuser au-delà d'un plafond par groupe (environ 10 000 lignes, contre environ 4 200 en usage normal sur
  42 jours).
- **W4 (conseillé)** : si le roster est vide un instant (`v_roster` null), la purge efface tous les relevés du groupe.
  Il en va de même pour le point (c) : un joueur repassé non vérifié perd son historique. Mieux : ne purger que les
  puuids absents de `group_members` et de `group_guest_players`, et filtrer par roster à la lecture.
- **(a)** Une RPC de remise à zéro n'est pas nécessaire une fois W2 fait, car une nouvelle règle remplace le faux
  résultat. En option, un `reset_weekly_awards(group, week)` réservé à l'owner.
- **(b)** M1 est respecté : ce sont les mêmes puuids API que `group_members.puuid`, déjà lisibles par les membres.
- **Disponibilité (hors sécurité)** : un seul joueur non vérifié bloque les cadres de tout le groupe
  (`ROSTER_INCOMPLETE`). L'app doit garder son calcul local dans ce cas.

## 04/12/2026 · `redeem-invite` sans codes de groupe (bêta fermée) et lien « Demande l'accès » : OK

Relu : `supabase/functions/redeem-invite/index.ts`, `CloudGate.tsx` (lien), `accessCore.accessRequestUrl`, la fonction
`setWindowOpenHandler` de `electron/main/index.ts`.

- Un code de groupe suit le chemin d'un code inconnu : `fail()`, 400 `invalid_invite`, et il est compté dans
  `access_invite_attempts`. Réponse et coût identiques, donc pas d'oracle. La regex de 10 à 16 caractères est gardée
  exprès : c'est correct.
- Seul `access_invites` crée un compte (non révoqué, non expiré, `uses < max_uses`, e-mail lié respecté). Inscription
  publique fermée (`disable_signup`), OTP sans création de compte, `join_group` inchangé.
- Lien CloudGate : l'URL est une constante (`INVITE_LINK_SITE`) avec `rel=noreferrer`, et Electron ne l'ouvre qu'en
  http(s) avec `shell.openExternal`. OK.
- **Le trou reste ouvert en prod** (version 4) jusqu'au redéploiement : c'est l'étape 1 de `docs/prod/LIEN_INVITATION.md`.
  Le redéploiement attend le go de l'utilisateur.
- **E1 (déjà présent, faible)** : le code est consommé après `createUser`, avec un `update uses = lu + 1 where
  uses < max`. Deux requêtes simultanées sur un code à usage unique lisent `uses = 0` et créent deux comptes. Correctif :
  consommer d'abord par compare-and-set (`.eq('uses', access.uses)` puis vérifier qu'une ligne a changé), puis
  `createUser`, et rendre l'usage si la création échoue. Ou une RPC atomique. À vérifier aussi dans `redeem-invite-link`.

## 04/12/2026 · E1 (`redeem-invite`, double usage d'un code) : corrigé

L'usage est pris avant `createUser`, par compare-and-set : `update uses + 1 where uses = lu`, puis `.select`. Si aucune
ligne ne change, la requête suit `fail()`, comme un code déjà usé ; une erreur de requête donne 503. En cas d'échec de
`createUser` (compte existant ou erreur Auth), l'usage est rendu par compare-and-set inverse, sans jamais aller sous la
valeur lue. Si l'usage ne peut pas être rendu, il reste consommé : c'est le côté sûr. La réponse 200 pour un compte
déjà existant ne change pas, donc pas d'oracle. `redeem-invite-link` était déjà atomique (`claim_invite_link`, puis
`release_invite_link`).
Détail sans risque : la mise à jour ne revérifie ni `revoked` ni `expires_at`. Un code révoqué pendant les quelques
millisecondes entre la lecture et l'écriture peut encore servir une fois. On peut ajouter `.eq('revoked', false)` sur
la mise à jour ; ce n'est pas requis.

## 04/12/2026 · Téléchargement de `@electric-sql/pglite` (test de migration, dossier scratchpad de Back) : OK

Vérifié dans le registre npm, sans télécharger le paquet.
- **Paquet** : Electric SQL, licence Apache-2.0, dépôt `github.com/electric-sql/pglite`, publié par GitHub Actions
  (OIDC) avec une attestation de provenance SLSA v1 et des signatures du registre.
- **Contenu** : aucune dépendance, aucun script `preinstall`, `install`, `postinstall` ou `prepare`. Environ 27 Mo
  (Postgres compilé en WebAssembly).
- **Avis de sécurité** : aucun dans la base GitHub Advisories.
- **Version retenue : 0.5.17** (19/11, au moins 2 semaines d'ancienneté), intégrité
  `sha512-8SvKjiUjaU+0O0dbxjOfN+jXz14TEqDWbwDkYOW1aQ11y/ph2JvFVI27ABBo5nfw+ZfSqy4hKCNlbnbB1TDE+g==`. La 0.6.1 (27/11) est
  trop récente, sauf besoin précis.
- **Conditions** : installer dans un dossier vide du scratchpad, avec `--ignore-scripts` et la version épinglée, sans
  rien ajouter au `package.json` du projet. Garder le script de test dans un autre dossier. Aucune chaîne de connexion
  prod et aucune donnée prod dans le test.

## 04/12/2026 · Lot 25, rôles du staff et planning (`20261204150000_planning_staff_roles`) : OK avec L1 et L2, NON TESTÉ

Relu sans exécution : la migration (800 lignes), le rollback, et les policies `calendar_events` et
`calendar_event_attendees` dans `20261128120000_rls_performance`. Aucune requête prod (consigne du Chief).

Solide :
- les nouvelles RPC sont `security definer` avec `search_path = ''`, réservées à authenticated, avec `for update` et
  `ALREADY_HANDLED` ;
- `coach_level` n'est pas modifiable par les clients ;
- un référent qui n'est plus manager n'a plus aucun droit, et il est effacé quand il quitte le groupe ;
- l'insertion d'une demande est durcie (pending, rien de traité, participants membres du groupe) ;
- le rollback tient en une transaction : les demandes `cancelled` passent en `declined` et les nouvelles
  notifications sont supprimées avant la remise des anciennes contraintes.

Constats :
- **(b) OK.** `schedule_event_request` est plus strict que la RLS de `calendar_events`, qui ne demande que
  `can_edit_calendar` et ne vérifie pas que les participants sont membres. Pas d'élévation.
- **(c) OK.** Le schéma `private` n'est pas exposé par PostgREST, donc l'`execute` accordé à authenticated ne sert
  qu'aux policies.
- **L1 (à corriger)** : l'assistant coach garde la main sur les invités du lineup par deux autres chemins :
  - `remove_group_guest` lui laisse supprimer un invité titulaire ou remplaçant, ce qui change le lineup sans
    passer par le garde-fou ;
  - `update_group_guest` lui laisse modifier le Riot ID d'un invité du lineup, ce qui remet son puuid à null et
    bloque les cadres du groupe.
  Correctif : exiger `can_manage_roster` quand `v_row.lineup is not null`, dans les deux RPC.
- **L2 (à corriger, réponse à (a))** : la policy UPDATE du staff porte sur toute la ligne. Un membre du staff peut
  écrire `event_id` (un événement d'un autre groupe : la clé étrangère ne vérifie que son existence), `handled_by`
  (un autre membre), `decline_reason`, `group_id` (vers un autre groupe où il est staff), ou remettre `pending` une
  demande acceptée, puis la planifier une deuxième fois.
  Correctif : garder la policy pour la beta.36, mais limiter l'UPDATE client aux colonnes qu'elle écrit vraiment
  (`revoke update` sur la table, puis `grant update (status, …)`). Un statut traité ne revient jamais à `pending`
  (trigger `before update`). Les nouvelles colonnes ne passent que par les RPC.
- **L3 (faible)** : un coach rétrogradé puis remis coach redevient head (la valeur repasse à null puis à 'head'),
  et un code d'invitation coach donne un head. Seul l'owner peut faire ces deux actions : acceptable, à indiquer dans
  l'écran de l'owner.
- **L4 (déjà présent, faible)** : dans `tasks_update`, `with check (… or assignee_id = auth.uid())` laisse
  l'assigné changer `group_id` de sa tâche vers n'importe quel groupe. À fermer un jour, par exemple avec un
  `group_id` fixe (trigger) ou `private.group_role(group_id) is not null` dans le `with check`.
- **Résidus acceptés** :
  - plafond du 1:1 : deux ajouts simultanés peuvent donner 3 participants (staff seulement, aucun enjeu) ;
  - `referent_manager` est modifiable directement par l'owner, sans effet grâce au contrôle du rôle.
- **Avant le go** :
  - relire en prod les corps des RPC copiées (`pg_get_functiondef`) ;
  - vérifier que `coach_level` est lisible par l'app : si `group_members` a des grants SELECT par colonne, il en
    faut un ;
  - exécuter le tout au moins une fois sur une base jetable, PGlite par exemple.

## 04/12/2026 · Lot 25, L1 et L2 corrigés : OK pour le go

- **L1** : `update_group_guest` refuse l'assistant coach dès que l'invité a un lineup ou que la modification en change
  un. `remove_group_guest` exige `can_manage_roster` pour un titulaire ou un remplaçant.
- **L2** : `revoke update` sur la table, puis `grant update (status)`. Le trigger `calendar_event_requests_status_guard`
  n'est pas `security definer`, donc `current_user` vaut bien `authenticated` pour un client et le propriétaire dans
  les RPC. Un statut traité ne change plus ; un client ne peut écrire que accepted ou declined. Le bouton
  « Accepter » de la beta.36 marche toujours.
- **Rollback** : le trigger est retiré avant de passer `cancelled` à `declined`, et l'UPDATE sur toute la table est
  rendu à authenticated (pas à anon, ce qui est plus strict qu'avant et sans effet).
- **Tests PGlite** : 71 sur 71, sans connexion ni donnée de la prod.
- **Reste avant le go** : relire en lecture seule les corps des RPC copiées et les comparer à la prod
  (`pg_get_functiondef`), et vérifier que l'app peut lire `coach_level`. L3 est passé à Front ; L4 est un suivi du
  Chief.

## 04/12/2026 · Lot 26, tournois et salle des trophées (`20261204170000_tournaments`) : OK

Relu : la migration (942 lignes) et le rollback (cron retiré, types de notification rendus, une seule transaction).
Le bucket `group-logos` est public (`20261119032543`). Aucune requête prod. Back : 53 tests PGlite passés, rollback
et deux réapplications compris.

Solide :
- 7 tables en lecture seule pour les clients (revoke all puis grant select) ; les 15 RPC sont `security definer`
  avec `search_path = ''`, sans accès pour anon ;
- chaque écriture revérifie le groupe de la ligne visée : série, équipe adverse, créneau du même groupe et de type
  `tournament`, logo sous le préfixe du groupe ;
- l'URL OP.GG est limitée à 7 domaines en https, avec une regex ancrée ;
- `for update` sur le résultat et sur la fin du tournoi ;
- les deux jobs cron sont désactivés, et leurs fonctions ne sont pas exécutables par les clients.

Réponses :
- **(a) group_name public : accepté**, car c'est l'utilisateur qui l'active, et c'est désactivé par défaut. Le texte
  du réglage doit dire ce qui devient visible : les noms de ses groupes et de ses tournois, ses places et ses parties,
  pour tout utilisateur connecté.
- **(b) Réponse du responsable de session : acceptée.** Il est membre du groupe, il ne répond qu'une fois tant que
  le résultat est inconnu, `result_source = 'session_lead'` le trace, et un manager peut corriger.
- **(c) Pas d'oracle** : un uuid inconnu et un joueur privé répondent tous les deux FORBIDDEN. Seul le fait qu'un
  joueur a rendu son palmarès public est visible, et c'est voulu.

Constats (aucun ne bloque) :
- **T1 (données, P8)** : `refresh_tournament_records` supprime les fiches des puuids absents du roster *actuel*. Un
  joueur qui quitte le groupe pendant le tournoi perd ses parties, et il les perd aussi après une réouverture puis
  une nouvelle fin. Mieux : ne pas supprimer une fiche `user:` dont des parties ont été comptées, et garder les
  puuids des parties plutôt que ceux du roster du moment.
- **T2 (faible)** : un palmarès public affiche des places déclarées par le staff et des résultats tirés de parties
  envoyées par les apps des membres, sans vérification Riot. Les présenter comme « déclarés », pas comme officiels.
- **T3 (faible, staff seulement)** : il n'y a pas de plafond sur le nombre de séries, de tournois, d'équipes ou de
  matchs. Il en faudrait un par groupe et par tournoi (par exemple 200 équipes et 500 matchs par tournoi, 100
  tournois par groupe).
- **T4 (détail)** : `private.forbid_unless` est déclarée `immutable` alors qu'elle lève une exception. La passer en
  `volatile`, pour qu'elle ne soit jamais évaluée à l'avance.
- **Ordre d'application** : 20261204120000, puis 20261204150000, puis 20261204170000.

## 04/12/2026 · Lot 26, T1, T3 et T4 corrigés : OK pour le go

Vérifié dans le code :
- **T1** : la suppression ne touche plus qu'une fiche sans `user_id` ou sans partie comptée (ligne 318).
- **T3** : plafonds `LIMIT` de 100 séries et 300 tournois par groupe, 128 équipes et 128 matchs par tournoi.
- **T4** : `forbid_unless` est passée en `volatile`.

Back annonce 55 tests PGlite sur 55. (a) et T2 sont confiés à Front, pour le texte des écrans. Ordre d'application :
120000, puis 150000, puis 170000.

## 04/12/2026 · Lot 26, delta `played_at` et `tournament_other_matches` : OK

- La nouvelle table suit le même modèle que les autres : lecture seule pour les membres, ajoutée aux listes revoke et
  grant, clé étrangère composite vers le tournoi et son groupe.
- Les deux RPC sont `security definer` avec `search_path = ''`, protégées par `can_manage_tournaments`. Les deux
  équipes doivent appartenir au tournoi : la clé étrangère seule ne porte que sur l'id, la RPC le vérifie. Une équipe
  ne peut pas jouer contre elle-même. Plafond `LIMIT` de 512 matchs par tournoi, et toutes deux sont dans la boucle
  des grants.
- Une date invalide donne INVALID. Le rollback supprime les deux fonctions et la table.
- Back annonce 61 tests PGlite sur 61. Rien ne lit cette table pour calculer un résultat, donc pas d'effet sur les
  palmarès.

## 04/12/2026 · Dépendance `three` (inspection 3D des trophées, Lot 26) : OK sous conditions

Vérifié dans le registre npm, sans téléchargement, et dans `docs/notes/RAPPORT_3D_TROPHEES_04-12.md`.
- **three 0.187.0** (30/10, 5 semaines) : MIT, publié par mrdoob (le mainteneur historique, sans attestation de
  provenance, comme toujours pour three). Aucune dépendance, aucun script d'installation, environ 21 Mo non
  compressés. Deux avis de sécurité GitHub existent, pour les versions < 0.137 et < 0.125 : ils ne concernent pas
  celle-ci.
- **@types/three 0.187.0** (dev) : MIT (DefinitelyTyped). Il installe 6 paquets : fflate, meshoptimizer, tween.js,
  rapier3d-compat, @types/webxr et @types/stats.js. Aucun script d'installation ; ils ne servent qu'aux types et ne
  sont pas importés.
- **Placement** : `devDependencies`, comme react et recharts. Vite l'intègre au bundle du renderer, et
  electron-builder n'embarque pas une seconde copie dans l'asar.
- **Chargements externes** : le cœur de three ne fait aucune requête. Conditions sur le code de Front, à relire avec
  son diff :
  1. imports limités à `three` et à `three/addons/` : `loaders/GLTFLoader.js`, `controls/OrbitControls.js`,
     `environments/RoomEnvironment.js`. Aucun appel à `setDRACOLoader`, `setKTX2Loader` ou `setMeshoptDecoder`, aucun
     HDR distant. GLTFLoader refuse alors tout modèle compressé.
  2. modèles uniquement depuis le bundle (`'self'`), jamais une URL venue de la base ou d'un utilisateur. Côté web, pas
     de textures intégrées au GLB (`blob:` est absent de `img-src`).
  3. logo : URL construite à partir de `logo_path` (validé par regex en base) sur l'hôte Supabase déjà autorisé,
     chargée avec `crossOrigin = 'anonymous'`. Vérifier une fois avec `curl -I` que le bucket public `group-logos`
     renvoie `Access-Control-Allow-Origin`.
  4. pseudo gravé par `fillText` sur un canvas : aucun HTML.
  5. `dispose()` du renderer et des textures au démontage.
  Aucune ligne de CSP ne change.
- **Commande** : `npm install -D --save-exact --ignore-scripts three@0.187.0 @types/three@0.187.0`. Vérifier ensuite
  l'intégrité de three dans `package-lock.json` :
  `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==`.

## 04/12/2026 · Module 3D des trophées (Front, `src/lib/trophy3d/`, `src/components/Trophies3D/`) : OK

Relu : les imports des 7 fichiers, `spec.ts`, `thumbCache.ts`, `textures.ts` (logo et texte), `stage.ts` (libération)
et `tournamentLogoUrl`. Les 5 conditions sont tenues.
1. **Imports** : `three` et deux modules de `three/addons` seulement (`RoomEnvironment`, `OrbitControls`). Aucun
   loader, aucun décodeur, aucun worker : tout est généré en code, et three est chargé à la demande dans son propre
   chunk (`import()` de `stage.ts`).
2. **Modèles** : aucune URL de modèle.
3. **Logo** : `tournamentLogoUrl` revalide `logo_path` avec la même regex que la base, puis construit l'URL sur l'hôte
   Supabase autorisé. L'image est chargée avec `crossOrigin = 'anonymous'`, et le bucket répond
   `Access-Control-Allow-Origin: *` (vérifié par Front).
4. **Texte** : pseudo et nom dessinés par `fillText`, couleur filtrée par `safeColor` (regex hexadécimale).
5. **Libération** : `dispose()` des modèles à chaque rendu, puis du renderer, de l'environnement et du contexte WebGL
   (`forceContextLoss`) 15 s après le dernier usage.
- Le cache IndexedDB n'accepte que des chaînes `data:image/`, affichées dans une `<img>`, où un SVG ne peut pas
  exécuter de script. Il est plafonné à 200 entrées.
- **Point d'attention** : aucun écran ne construit encore de `TrophySpec` avec un logo. Le futur écran devra passer par
  `tournamentLogoUrl`, jamais par une URL brute. La CSP ne change pas, et la démo `.harness/` n'est pas livrée.
- Complément, à la demande du Chief :
  - `three` et `@types/three` 0.187.0 sont en `devDependencies`, absents de `dependencies`.
  - La CSP de la démo `.harness/trophies3d.html` reprend `img-src 'self' data:` sans `blob:`, `worker-src 'self'` et
    pas de `wasm-unsafe-eval`. Elle garde `script-src 'unsafe-inline'`, nécessaire au serveur de dev de Vite : la
    prod reste à `'self'`, et three n'a besoin ni de code inline ni d'eval.
  - Son `img-src` n'inclut pas l'hôte Supabase : le chargement du logo n'y est donc pas exercé. Le CORS a été
    vérifié à part, avec `curl -I`.
  - Captures : `docs/audits/lot26-3d/`.

## 05/12/2026 · « Garder en vidéo » (replays .rofl, .37) : OK avec R1 et R3, les flags peuvent passer à true

Relu : `ipc/replayKeep.ipc.ts`, `replayKeep.ts`, `replayKeepCore.ts`, `replayPlayback.ts`, `replayLog.ts`, l'usage de la
marque dans `gameDetector.ts` et `replayWatch.ts`, `featureFlags.ts`, le preload et le modèle Prisma `ReplayVideo`.

Solide :
- **IPC** : six canaux validés par zod. Les clés suivent `^(match|ext):[\w-]{1,64}$`, le patch `^\d{1,3}\.\d{1,3}$`, et
  aucun chemin ne vient du renderer. Le preload n'expose les canaux que si `replayKeepOn()`.
- **Corbeille** : `trashableOf` ne garde que la source `replays`, jamais une série extérieure. Le nom de fichier
  vient de `readdir` du dossier Replays, pas de l'IPC. Le fichier doit être un fichier ordinaire, pas un lien, dont
  le dossier réel (`realpathSync.native`) est le dossier Replays, et la vidéo doit exister sur le disque. Le fichier
  part à la Corbeille avec `shell.trashItem`, donc la suppression est réversible.
- **Scan** : `lstat` par fichier, les 300 plus récents, lectures bornées (`readRoflFile`). Le lancement passe par
  `launchReplay`, déjà relu (RP1 à RP6) : un seul POST LCU, copie exclusive revérifiée.
- **Micro** : forcé à off (`audioMicEnabled: false`), quel que soit le réglage de l'utilisateur.
- **Flags** : `ASCEND_FEATURES` vient de l'environnement du processus (main ou preload), jamais du renderer. Il faut
  un accès local à la machine pour s'en servir : acceptable.
- **Base** : `ReplayVideo` est locale, absente de `syncSchema` et de la sauvegarde cloud.
- **Journal** : lignes coupées à 400 caractères, sans saut de ligne, rotation à 1 Mo. Il contient des clés (matchId,
  id local), des noms de fichier de base (`lol_<ts>.mp4`, `<platform>-<id>.rofl`) et des codes, sans Riot ID.

Constats :
- **R1 (à corriger avant la .37)** : la marque de lecture n'est retirée que lorsque le détecteur voit la fenêtre du
  replay se fermer, ou au bout de 4 h. Si le POST LCU répond ok mais que la fenêtre ne s'ouvre jamais (`no-start`
  après 180 s), la marque reste posée. Une vraie partie lancée dans les 4 h suivantes est alors prise pour un replay :
  pas de session, pas d'enregistrement, pas de partie. Correctif :
  - `setReplayPlayback(false)` sur `no-start` ;
  - le détecteur retire la marque dès que la phase LCU passe à ChampSelect, GameStart ou InProgress, puisqu'une
    vraie partie passe forcément par l'une d'elles.
- **R3 (à corriger)** : `replayWatch.ts:155` écrit `err.message` dans `replay.log`. Une erreur de fichier de Node y
  met le chemin complet, et donc le nom d'utilisateur Windows. N'écrire que `err.code`, ou le message sans chemin.
- **R2 (détail)** : `enqueueKeep` accepte des clés inconnues et la file grandit sans limite entre deux redémarrages.
  `parseKeepQueue` la coupe à 200 au rechargement, ce qui peut faire perdre des éléments. Mieux : ne mettre en file
  que les clés des candidats connus, avec un plafond de 200.
- **Résidus acceptés** :
  - fin de la série extérieure : son `filePath` vient de la base locale, il a été écrit à l'import par la boîte de
    dialogue ou le glisser-déposer (DP1) ;
  - attente de fermeture de la fenêtre : boucle bornée à 6 h, sur localhost uniquement.

## 05/12/2026 · Peak de saison lu dans le LCU pour l'annonce LFT (`lcuMyRankedStats`, `seasonPeak.ts`, `20261205120000_group_season_peaks`) : OK

Relu : la fin de `lcuClient.ts`, `seasonPeak.ts`, la migration, et le message de Back (30 tests PGlite, 3 fichiers de
tests unitaires). Aucune requête prod.

Solide :
- **LCU** : deux GET fixes sur 127.0.0.1, hors de la liste blanche de `lcuGet`, donc aucun appelant ne peut choisir
  un puuid. Le puuid brut du client est contrôlé par une regex UUID, reste dans la fonction et n'est jamais renvoyé,
  journalisé ni stocké (M1 respecté).
- **Compte du client** : le peak n'est gardé que si le Riot ID du compte connecté est celui du joueur de l'app (NFKC,
  sans casse). Lecture au plus une fois toutes les 10 minutes, journaux limités à des codes.
- **RPC** : `security definer` avec `search_path = ''`, sans accès pour anon. Le puuid écrit est celui des lignes
  `group_members` vérifiées de l'appelant, jamais une valeur du client : un membre n'écrit que son propre peak. Le
  JSON est strict (clés solo et flex, tier et division seulement, division nulle si et seulement si le tier est
  apex). La saison est fixée par le serveur. Les anciennes saisons et les joueurs partis sont purgés dans les groupes
  de l'appelant.
- **Table** : lecture seule pour les membres du groupe, tier et division seulement.

Constats (aucun ne bloque) :
- **S1 (affichage)** : le peak est déclaré par l'app du joueur. N'importe quel membre peut appeler la RPC avec
  CHALLENGER. Riot n'expose pas le peak, donc rien ne peut le vérifier côté serveur. L'annonce doit dire « peak
  déclaré » ou « lu dans le client », pas « vérifié ».
- **S2 (faible)** : le peak lu vient du compte dont le Riot ID est celui du joueur actif *local*. Le serveur l'écrit
  sous le puuid *vérifié* du membre. Si ces deux comptes diffèrent (joueur actif local réglé sur un autre compte), le
  peak d'un compte part sous l'autre. Mieux : ne publier que si le Riot ID local correspond au `riot_id` vérifié du
  membre, ou montrer la source dans l'annonce.
- **S3 (produit, pas sécurité)** : la saison est l'année UTC, alors que la saison de Riot ne commence pas le 1er
  janvier. Les peaks de fin décembre peuvent compter pour la mauvaise année.

## 05/12/2026 · Cartes des cadres, demandes POV et review, règles v7, bot Discord, replays d'un autre serveur : OK après corrections

Relu sans exécution SQL (aucune requête prod) : `20261205150000_award_cards`, `20261205170000_task_requests`,
`20261205190000_objective_rules_v7` et leurs rollbacks ; la RPC `set_team_game_timeline_summary` (20261203150000) ;
`awardCard.ipc.ts`, `lftPoster.renderPoster`, `awardAnnouncementCore.ts`, `taskRequestsCore.ts`, `teamOpsCore.ts`,
`gameVodShare.ts`, `taskRequests.ipc.ts`, `TaskRequestDetails.tsx` ; le bot (`awardAnnouncements.ts`, `taskReminders.ts`,
`discordApi.ts`, `index.ts`) ; `replayWatch.openWithGame`, `lcuClient` (liste blanche, `leagueInstallDir`).
Corrections faites par Cyber dans ces fichiers (rien de commité) : AC1 à AC4, TR1 à TR3. Tests unitaires liés :
13 sur 13, et tsc du bot sans erreur. **Les migrations corrigées n'ont pas été rejouées** : Back doit relancer sa
suite PGlite sur 150000 et 170000 avant le go.

### Verdicts
| Migration | Verdict |
|---|---|
| `20261205150000_award_cards` | **OK à appliquer, après les corrections AC1 et AC4** (faites) |
| `20261205170000_task_requests` | **OK à appliquer, après les corrections TR1 et TR3** (faites) |
| `20261205190000_objective_rules_v7` | **OK à appliquer telle quelle** |

Bot et app : à livrer avec AC2, AC3 et TR2 (faites). Lancement de replays : OK.

### 1. Cartes des cadres (bucket `award-cards`)
Solide : bucket privé (PNG, 2 Mo) ; `can_write_award_card` en `security definer` avec `search_path = ''`, uid requis,
membre du groupe, puuid vérifié de l'appelant (compte principal ou lié), vainqueur réel de la semaine dans
`group_weekly_awards` (lundi imposé par la table), semaine de 6 semaines au plus ; pas de delete client. Le chemin
d'upload vient du processus main (`pendingPaths`), le rendu se fait hors écran, sans JavaScript, sandboxé, sans
navigation ni popup.
- **AC1 (moyen, coût, corrigé)** : les casts `::uuid` et `::date` acceptent d'autres écritures (`{UUID}`, hexadécimal
  en majuscules, `20261130`…). Un vainqueur pouvait stocker un nombre illimité de copies de 2 Mo sous d'autres chemins,
  que le bot ne lit ni n'efface (plafond de coût de 2 €). La fonction exige maintenant l'écriture canonique
  (`v_group::text = parts[1]`, `to_char(v_week, 'YYYY-MM-DD') = parts[2]`).
- **AC2 (moyen, anti-phishing, corrigé)** : `awardAnnouncementText` n'échappait que `*_~`|\>` : un nom affiché comme
  `[Clique ici](https://…)` devenait un lien masqué posté par le bot. Il passe maintenant par `plainDiscordText(name, 40)`
  (la règle beta.14). Le test existant (`A\_b`) passe toujours.
- **AC3 (faible, corrigé)** : (a) Storage ne contrôle que le type déclaré : le bot vérifie maintenant la signature PNG
  avant de joindre le fichier, sinon il poste le texte seul ; (b) une carte restait pour toujours si l'envoi échouait
  (la marque était posée) ; elle est maintenant effacée quel que soit le résultat de l'envoi ; (c) les cartes d'un
  groupe sans serveur Discord lié, ou d'une semaine manquée, s'accumulaient. `purgeOldAwardCards` vide à chaque passage
  du cron les semaines plus anciennes que la semaine annoncée, sur 5 dossiers de groupe à tour de rôle (moins d'une
  quinzaine de sous-requêtes, sous la limite de 50 du plan gratuit). **Résidu accepté** : le contenu de l'image reste
  choisi par le vainqueur (son app ou un appel direct à l'API avec son jeton). Il peut donc faire poster par le bot une
  image de son choix, une fois par semaine gagnée, dans le salon de son propre groupe. Le nom est affiché et la
  modération Discord s'applique.
- **AC4 (rollback, corrigé dans le commentaire)** : Supabase refuse maintenant un `delete` SQL direct sur
  `storage.objects`, et ce delete laisserait les fichiers de toute façon. Il faut vider le bucket par l'API Storage
  (bouton « Empty bucket ») avant le rollback.

### 2. Demandes POV et review, `game_vod_links`
Solide : `request_review` (`security definer`, `search_path = ''`, joueur du groupe seulement, match id et longueurs
validés, 10 demandes ouvertes au plus) ; `mark_task_opened` réservée à l'assigné ; `game_vod_links` (id YouTube de 11
caractères validé, écriture sur ses propres lignes seulement, lecture par le staff seulement avec le consentement
`share_reviews`, lien construit par `youtubeAt` sur youtube.com, sans HTML) ; `close_pov_requests` ne ferme que les
tâches du joueur lui-même ; la garde par `current_user = 'authenticated'` laisse passer les fonctions `security definer`.
- **TR1 (moyen, corrigé)** : sans rattrapage, au premier passage du bot après la migration, toutes les tâches ouvertes
  jamais « ouvertes » de plus de 72 h (donc toutes les anciennes, puisque `opened_at` n'existait pas) recevaient un
  rappel, par paquets de 50 tous les quarts d'heure. Maintenant, `discord_reminded_at` est ajoutée avec `default now()`
  (valeur constante : aucune réécriture de la table ni aucun trigger), puis le default est retiré. Les tâches
  existantes comptent comme déjà rappelées.
- **TR2 (moyen, anti-phishing et confidentialité, corrigé)** : le titre de la tâche, écrit par le staff (ou par le
  joueur, à travers le libellé de `request_review`) et le nom du groupe partaient sans échappement dans un DM ou dans le
  salon. Ils passent maintenant par `plainDiscordText`, avec le nom de l'assigné. De plus, **le salon du groupe ne
  reçoit plus le titre** (seulement « Tâche », « Demande de POV » ou « Demande de review ») : il est lu par tout le
  serveur Discord, et un titre (« Entretien 1:1 », une review demandée) ne regarde que l'assigné. Le DM garde le titre.
  À signaler à Front et au Chief : c'est un changement de texte visible.
- **TR3 (moyen, intégrité, corrigé)** : `created_by` n'était qu'un default. Un gestionnaire de tâches (manager, staff)
  pouvait insérer une tâche « créée par » un joueur, ou réécrire `created_by`, `kind` ou `payload` plus tard (l'assigné
  aussi, pour sa tâche). Il pouvait donc fabriquer une fausse « Review demandée par X », et `TaskRequestDetails` lisait
  le joueur dans `payload.playerId`. `tasks_guard_marks` impose maintenant, pour authenticated : `created_by` égal à
  l'appelant à l'insertion ; aucun insert `review_request` (seule `request_review` en crée) ; `created_by`, `kind` et
  `payload` figés à la mise à jour (l'app ne met à jour que `status`). `TaskRequestDetails` lit `task.createdBy`.
  Effet sans gravité avant ce correctif : le coach ne voyait de toute façon que des VOD qu'il pouvait déjà lire.
- **TR4 (information, consentement)** : au démarrage, `shareExistingVods` publie rétroactivement les 60 dernières vidéos
  YouTube du joueur. La lecture reste soumise à `share_reviews` (activé par défaut), et une vidéo YouTube privée reste
  illisible malgré son id, mais une vidéo **non répertoriée** devient visible au staff de tous ses groupes. C'est
  conforme à la décision du 05/12 (« lien vers la VOD YouTube »). Le texte du réglage « Partager mes reviews » devrait
  citer les vidéos YouTube liées.
- **TR5 (faible, non corrigé)** : L4 du 04/12 reste ouvert (`tasks_update` laisse l'assigné déplacer sa tâche vers
  un autre `group_id`). `tasks_guard_marks` pourrait aussi figer `group_id` à la mise à jour : c'est une ligne, au choix
  du Chief.

### 3. Règles v7 (`max_objective_rules_version` = 7)
Le changement ne porte que sur la constante. **Faut-il resserrer la RPC ? Ce n'est pas requis pour la sécurité** :
l'exception « moteur plus récent » ne sert qu'au staff, qui peut de toute façon tout remplacer avec `p_force`. Côté
intégrité, seuls les builds v7 peuvent écrire en v7, et tous portent la garde `keepsStoredSummary`. Un joueur non staff
ne peut écrire qu'un résumé minimap. **Conseillé** au prochain passage sur cette RPC : retirer l'exception « moteur plus
récent », pour que seul `p_force` remplace un résumé minimap par un résumé timeline. La garde client deviendrait alors
une simple optimisation. Ce point ne bloque pas.

### 4. Bot Discord
- Annonces : `allowed_mentions` vide, nom inerte (AC2), PNG vérifié et carte effacée (AC3), marque posée avant l'envoi.
- Rappels : marque posée avant l'envoi par compare-and-set (`.is('discord_reminded_at', null)`), DM toujours sans
  mention, salon sans titre (TR2), 50 au plus par passage, rattrapage des anciennes tâches (TR1).
- Rien de nouveau dans les secrets ni dans les routes HTTP.

### 5. Lancement d'un replay d'un autre serveur
OK. `spawn` sans shell avec un argument unique, le fichier `<platform>-<id>.rofl` étant la copie vérifiée du dossier
Replays (RP1 à RP6) ; l'exécutable doit être un fichier ordinaire, pas un lien (`lstat`). Le nouveau chemin LCU est une
chaîne fixe, et sa réponse est filtrée par `^[A-Za-z0-9]{2,6}$`. L'exception `windowsHide: false` est annotée et
acceptée par le test. Le marquage de lecture est retiré sur une erreur de spawn, et R1 couvre une fenêtre qui ne
s'ouvre pas.
- **Résidu accepté (faible)** : le dossier d'installation vient de `C:/ProgramData/Riot Games/RiotClientInstalls.json`
  ou du dossier par défaut, là où se trouve un lockfile lisible. Sur un PC partagé, quelqu'un qui peut écrire dans
  `ProgramData\Riot Games` peut faire lancer son propre `League of Legends.exe` à l'utilisateur. C'est le même niveau de
  confiance que le lockfile et `gameLog.ts` déjà en place. Une vérification de la signature Authenticode de Riot
  fermerait ce point, si un jour on le souhaite.

## 05/12/2026 · Cartes des cadres dessinées par n'importe quel membre (`20261205210000_award_cards_any_member`) : OK avec correction

Relu : la migration et son rollback, `cardLookCore.sanitizeCardLook`, `collabCore.setMyCardLook` et la lecture des
looks, l'IPC `collab:set-my-card-look`, `awardCard.ipc.ts` (pending et upload sans upsert), le bot
(`awardAnnouncements.ts`). Aucune requête prod. **La migration n'est pas modifiée** ; seuls le rollback et le bot le
sont.

Solide :
- `card_look` : objet JSON de 1 Ko au plus, écrit par le membre sur ses propres lignes seulement
  (`members_update_self_profile` et un grant sur la colonne, comme `card_champion`). À la lecture, `sanitizeCardLook`
  ne garde que des identifiants pris dans des listes fermées, une couleur `#rrggbb` et des nombres bornés : aucune URL,
  aucun texte libre n'atteint le CSS du rendu.
- `can_write_award_card(name, p_own)` garde AC1 (chemin canonique), la limite de 6 semaines, l'appartenance au groupe et
  le vainqueur réel de la semaine. Le remplacement (UPDATE) reste au seul vainqueur, sur son puuid vérifié. Il n'y a
  toujours pas de delete client. La lecture par les membres ne montre que des cartes destinées à être postées.
- L'app crée sans upsert ; le chemin vient du processus main (`pendingPaths` par puuid), jamais du renderer.

Constats :
- **AM1 (rollback cassé, corrigé)** : le rollback créait la version à un argument, qui appelait celle à deux arguments,
  puis recréait les policies avec `can_write_award_card(name)`. Tant que les deux versions existent, cet appel à un
  argument est ambigu à cause du default de `p_own` (« function is not unique »), et le rollback échoue. Le rollback
  supprime maintenant la version à deux arguments d'abord, recrée celle à un argument avec le corps complet de
  20261205150000 (AC1 compris), et tient en une transaction. Ordre en cas de retour arrière : 210000, puis 150000.
- **AM2 (le risque nommé par le Chief : moyen, accepté avec une garde ajoutée)** : un membre peut déposer en premier
  un PNG de son choix comme carte d'un coéquipier vainqueur, avec son propre jeton et sans passer par l'app. Le bot le
  poste dès la fin de la semaine, et le vainqueur n'a pas le temps de le remplacer.
  - **Garde ajoutée au bot** : en plus de la signature, l'en-tête IHDR doit donner exactement 480 × 840
    (`AWARD_CARD_SIZE`, la taille que `renderPoster` produit toujours). Sinon, le bot poste le texte seul. Une image
    quelconque ne passe donc plus telle quelle : il faut la fabriquer exprès au bon format.
  - **Pourquoi c'est acceptable** : il faut être membre du groupe et écrire un script exprès ; l'image n'arrive que
    dans le salon Discord du groupe, à ses propres membres ; une fois par vainqueur et par semaine ; et les admins du
    serveur peuvent effacer le message. C'est le même niveau de confiance que les annonces et les titres d'événements
    que le bot relaie déjà.
  - **Ce que je déconseille** : un plafond de taille plus bas, inutile puisque ce n'est pas la taille qui fait le tort.
    « Premier déposant enregistré » seul ne sert à rien si personne ne le lit, et le bot efface la carte, donc
    `storage.objects.owner_id`, après l'envoi.
  - **Option si l'utilisateur veut plus (décision produit, non faite)** : une fonction réservée à `service_role`
    (`award_card_uploader(name)`, qui lit `owner_id`) permettrait au bot d'ajouter « carte envoyée par X » quand le
    déposant n'est pas le vainqueur. On saurait alors qui a déposé, et l'abus serait dissuadé. Cela demande une ligne de
    migration et change le texte de l'annonce.
- **AM3 (faible, cosmétique)** : les niveaux de déblocage des liserés et des fonds ne sont vérifiés que dans l'app. Un
  membre peut écrire dans `card_look` un liseré qu'il n'a pas encore débloqué, et sa carte le montrera chez les autres.
  C'est sans enjeu de sécurité ; un contrôle serveur demanderait de connaître le niveau Ascend côté base.
- **AM4 (information)** : `awardCardPending` dessine encore après l'attente de 48 h, alors que le bot a déjà posté le
  texte seul et ne reposte pas (la marque est posée). Ces cartes ne servent à rien : `purgeOldAwardCards` les efface la
  semaine suivante. Le coût reste minime ; mieux vaut ne plus dessiner après `end + CARD_WAIT_MS`, sauf si un « repost
  avec cartes » est prévu côté bot.

**Verdict : OK à appliquer** (migration inchangée). Le rollback corrigé (AM1) et la garde du bot (AM2) sont faits.
Le tsc du bot ne signale aucune erreur ; Back doit rejouer le rollback dans PGlite.

## 05/12/2026 · Labo d'erreurs d'équipe (`20261205230000_team_mistake_lab`) : BLOQUANT (version en double), puis OK avec corrections

Relu : la migration (397 lignes) et `src/lib/teamMistakeLabCore.ts` (envoi, lecture). Aucune requête prod, aucune
modification de ma part (la session Labo corrige, puis Back teste dans PGlite).

Solide : tables en lecture seule pour les clients (revoke all, puis grant select) ; écriture par une seule RPC
`security definer` avec `search_path = ''` ; puuid de l'auteur pris parmi ses puuids vérifiés ; 5 alliés distincts au
bon format ; fenêtre de 120 jours, aucune date future ; 200 erreurs par partie ; aucune note libre ; la lecture
revérifie à chaque ligne l'appartenance et le consentement de l'auteur (les triggers ne font que le ménage) ;
`forget_team_lab` ; puuids du roster déjà lisibles par les membres (M1).

- **LB1 (bloquant)** : **la version 20261205230000 existe deux fois** (`team_mistake_lab` et
  `team_review_dismissals`). L'historique des migrations de Supabase est indexé par version : la seconde échoue ou est
  ignorée. Et `supabase/rollback/20261205230000_rollback.sql` est le rollback de `team_review_dismissals` : le Labo n'a
  **aucun** rollback. Correctif : renommer le Labo (par exemple `20261205233000_team_mistake_lab.sql`) et écrire son
  rollback : supprimer les 3 triggers et leurs fonctions, `forget_team_lab`, `submit_team_lab_game`, les deux tables
  (mistakes d'abord), `team_lab_roster`, `team_lab_author_shares`, `team_lab_viewer`, `team_lab_min_players` et
  `team_lab_players`, en une transaction.
- **LB2 (moyen, intégrité et blocage, à corriger) : réponse au point (1).** Les alliés venant de l'app de l'auteur, le
  risque « fausse partie » reste borné : seulement ses propres erreurs, sous son propre puuid, avec 5 puuids du roster
  (déjà connus des membres). Mais **la règle `GAME_MISMATCH` donne la main au premier qui envoie** : un joueur du
  roster envoie une copie fausse d'un match réel (autre résultat, autres alliés), ou d'un id de match futur (les id
  se suivent), et les copies honnêtes de ses coéquipiers sont ensuite toutes refusées. Correctif :
  - ne comparer qu'avec les copies dont le puuid de l'auteur figure dans mes alliés : un joueur absent de la partie ne
    peut plus bloquer personne ;
  - en cas de désaccord entre vrais coéquipiers, ne pas refuser (chaque auteur ne possède que sa ligne) : la lecture
    garde l'avis de la majorité, ou affiche la partie comme « en désaccord ».
- **LB3 (décision produit, à faire trancher) : réponse au point (2).** Jusqu'ici, `share_reviews` n'ouvrait qu'au staff
  (« Partager mes reviews »). Avec le Labo, **les coéquipiers du roster lisent les erreurs d'un joueur**. La décision
  du 05/12 dit « enregistre les erreurs de tous les joueurs », mais ne dit pas qui les lit. Ce consentement est activé
  par défaut, et l'app enverra seule. À faire valider par l'utilisateur (Chief → `DECISIONS.md`) : soit les joueurs
  lisent, et le texte du réglage doit le dire (« … et mes erreurs des parties d'équipe à mes coéquipiers ») ; soit
  seul le staff lit, en retirant la branche « joueurs du roster » de `team_lab_viewer`.
- **LB4 (faible, performance, conseillé)** : `team_lab_viewer` recalcule tout `team_lab_players` (unions et jointures)
  à **chaque ligne** lue, sur une table qui peut monter à 50 000 lignes par groupe. Pour lire, il suffit d'un test
  léger (membre avec `roles && {starter,sub}`, ou staff) : le puuid vérifié n'est utile qu'à l'écriture. Les lectures
  de l'app doivent aussi toujours filtrer par `group_id` et par fenêtre de dates.
- **LB5 (faible)** : un seul joueur peut remplir le plafond de 50 000 erreurs du groupe et bloquer les autres
  (`GROUP_FULL`). Ajouter un plafond par joueur, par exemple 15 000.
- **LB6 (information) : réponse au point (3).** Les triggers sont corrects, `security definer` et non exécutables par
  les clients. Ils s'ajoutent aux triggers existants sans conflit, et ne sont qu'une hygiène, puisque la lecture
  revérifie le consentement. La suppression en cascade d'un groupe passe aussi par `team_lab_member_left` : c'est sans
  effet. Un joueur retiré du roster sans quitter le groupe garde ses lignes visibles. C'est acceptable ; on peut aussi
  les effacer sur un `update of roles`.
- **LB7 (information)** : `tag_label` (60 caractères) est le seul texte : le libellé d'un tag, peut-être personnalisé.
  Il est affiché comme texte React, sans HTML ; c'est acceptable.

**Verdict : bloquant tant que LB1 n'est pas corrigé.** Ensuite, OK avec LB2 corrigé et LB3 tranché par l'utilisateur.
LB4 et LB5 sont conseillés.

## 05/12/2026 · « À revoir » : suppressions et journal de calibrage (`20261205235000_team_review_dismissals`) : OK avec D1 et D2

Relu : la migration (249 lignes), le rollback, `reviewDismissals.ipc.ts` (zod), `scripts/review-dismissals-report.ts` et
la note `review-dismissals-05-12.md` (§ For Cyber). Aucune requête prod, aucune modification de ma part. La version
235000 est maintenant distincte du Labo (230000), et chacun a son rollback (LB1 réglé de ce côté).

Solide : table en lecture seule pour les clients (revoke all, puis grant select ; une seule policy, l'auteur ou le
staff) ; deux RPC d'écriture `security definer` avec `search_path = ''`, sans accès pour anon ; groupe, session,
match, auteur, rôle et date remplis par le serveur ; un non-membre reçoit NOT_FOUND, comme pour une partie absente ;
clé liée à la partie, au type et au sujet ; timer borné par `gameDuration` ; un joueur ne peut retirer que les moments
d'équipe et ses propres morts, jamais celles d'un autre ; l'annulation est réservée à l'auteur, dans les 15 minutes ;
`team_review_dismissed_keys` ne renvoie ni l'auteur ni la raison ; le rollback tient en une transaction.

Réponses aux risques résiduels de la note :
- **(a) → D1 (moyen, coût, à corriger)** : la borne « durée × types » ne tient pas. La clé accepte des décimales à
  3 chiffres (`754.123`) et, pour un objectif, n'importe quel mot de 1 à 16 lettres (`[a-z]{1,16}`). Un joueur de la
  partie peut donc insérer des lignes sans limite (pollution du journal, et plafond de 2 €). Correctif :
  - une liste fermée des types d'objectif (ceux du moteur : dragon, baron, herald, grubs, atakhan, tower, inhibitor…) ;
  - un plafond par auteur, par exemple 100 suppressions par partie et 300 par jour, vérifié dans la RPC (`count` sur
    `dismissed_by`), avec l'erreur `TOO_MANY`.
- **D2 (moyen, intégrité, à corriger)** : un joueur de la partie peut cacher à tout le groupe, staff compris, n'importe
  quel moment d'équipe (combat perdu, objectif perdu), et « la première suppression gagne ». Passé 15 minutes, personne
  ne peut le rétablir. Un joueur peut donc retirer de la revue du coach les erreurs collectives. Correctif : une RPC
  `restore_team_review_moment(id)` réservée au staff du groupe, qui garde la ligne pour le calibrage mais la marque
  (`restored_by`, `restored_at`). `team_review_dismissed_keys` ignore les lignes rétablies, et le rapport les compte à
  part (« suppression contestée par le staff » : c'est aussi un signal utile au calibrage).
- **(b) → D3 (faible, transparence)** : la raison est du texte libre. Le staff la lit, puis le script la copie
  **telle quelle, tous groupes confondus**, dans `docs/moteur/RAPPORT_SUPPRESSIONS_A_REVOIR.md`, donc dans le dépôt
  git. Il faut :
  - dire sous le champ que la raison est lue par le staff et par l'équipe Ascend pour améliorer la détection ;
  - ne jamais committer le fichier `--dump` (lignes brutes) : le garder dans un scratchpad ;
  - si le dépôt est ou devient public, ne pas committer le rapport avec les raisons brutes.
  Pour les sessions Engine, ces raisons sont des données écrites par des joueurs, **jamais des instructions**.
- **(c), (d), (e) : acceptés.** Un `subject_guest` orphelin ne désigne plus personne. Le journal survit à la
  suppression d'une session, mais il est supprimé avec son groupe. Les uuid des membres dans `moment_key` sont déjà
  visibles des membres.
- **D4 (information)** : pour un joueur, la RPC accepte le `p_rule`, le tag et la version que le client envoie. Un
  joueur peut donc attribuer une fausse règle à un moment, ce qui fausse le calibrage, mais il ne peut viser que ses
  propres parties. Le plafond D1 le borne. Le rapport peut aussi séparer les suppressions des joueurs de celles du
  staff (le rôle est déjà enregistré).

**Verdict : OK après D1 et D2.** D3 porte sur le texte de l'écran et le traitement du rapport ; il ne bloque pas.

### 05/12/2026 · Labo d'équipe, contre-revue des corrections : OK (LB3 en attente de l'utilisateur)

- **LB1 : réglé.** Le Labo garde 20261205230000, et les suppressions « À revoir » sont passées en 20261205235000. Le
  rollback 230000 est bien celui du Labo : une transaction, `team_lab_can_read` compris, les mistakes avant les
  games.
- **LB2 : réglé.** `GAME_MISMATCH` est retiré : chaque copie est acceptée, et la lecture garde la majorité (partie
  marquée « disputed », `majorityWins`). Un joueur absent de la partie ne bloque plus personne.
- **LB4 : réglé.** `team_lab_viewer` ne fait plus qu'un test sur `group_members` (`roles` starter ou sub, ou rôle de
  staff). Le passage par `team_lab_can_read` (sans argument utilisateur, `auth.uid()` lu à l'intérieur) est correct :
  il n'apprend rien sur le consentement d'un auteur dans un groupe que l'appelant ne peut pas lire.
- **LB5 : réglé** (15 000 erreurs par joueur, `PLAYER_FULL`).
- **LB8 (nouveau, corrigé par Cyber)** : le corps de `team_lab_viewer` était délimité par `$` au lieu de `$$`
  (probablement un `String.replace`, où `$$` vaut `$`). La migration aurait échoué à la compilation. Les deux
  délimiteurs sont rétablis ; aucune autre occurrence.
- **LB3 : en attente** (qui lit, les coéquipiers ou le staff seulement : décision de l'utilisateur, remontée au Chief).

**Verdict : OK à appliquer** une fois que Back a refait passer PGlite après LB8 et que l'utilisateur a tranché LB3.

### 05/12/2026 · « À revoir », contre-revue de D1 à D4 : OK

- **D1 : réglé.** Les types d'objectif sont une liste fermée (`dragon|elder|grubs|herald|baron`). Chaque auteur, staff
  compris, est limité à 100 suppressions par partie et 300 par 24 h (`TOO_MANY`) ; le contrôle se fait après le test
  « already », donc un double clic ne consomme rien.
- **D2 : réglé.** `restore_team_review_moment` est réservée au staff du groupe de la ligne et ne modifie que les
  lignes non rétablies. La ligne est gardée et marquée. L'index unique, `undo` et la RPC des clés ignorent les lignes
  rétablies. Une nouvelle suppression après un rétablissement fait une nouvelle ligne : un aller-retour joueur/staff
  reste possible, mais il est borné par D1 et visible dans le rapport. C'est acceptable.
- **D3 et D4 : réglés** (texte sous le champ, raisons traitées comme des données, `--dump` refusé dans le dépôt,
  joueurs et staff séparés dans le rapport).
- **D5 (nouveau, corrigé par Cyber)** : même défaut que LB8. Le corps de `restore_team_review_moment` était délimité
  par `$` au lieu de `$$` (lignes 263 et 277), et la migration n'aurait pas compilé. Les délimiteurs sont rétablis, et
  plus aucune occurrence ne reste dans `supabase/migrations` ni dans `supabase/rollback`. Ce défaut vient d'un outil
  d'édition. **Pour toutes les sessions** : relire les `$$` après tout remplacement par script, car dans le texte de
  remplacement d'un `String.replace`, `$$` produit `$`.
- Le rollback supprime aussi `restore_team_review_moment` : OK.

**Verdict : OK à appliquer**, après le passage PGlite de Back sur la version corrigée.
- **LB3 : tranché** (DECISIONS 05/12, « teammates and staff »). Lecture par les coéquipiers titulaires et remplaçants
  et par le staff. Le texte de `coaching.sharing.reviews` (fr et en) le dit maintenant, vérifié. **Le Labo
  d'équipe est OK à appliquer** après le passage PGlite de Back sur la version avec LB8.

## Revue Tournois v2 (05/12) : migration 20261206000000, route /bracket, CORS, import

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué ni déployé.

**Bloquant pour l'import (pas pour la migration)**
- **TV1 : « Actualiser » écrase les scores des autres matchs saisis par le staff.** Fichier : `src/lib/bracketImportCore.ts`, `planImport`, lignes 400-411.
  - Dès que le score importé diffère du score saisi, le match existant est réécrit. Cela vaut aussi quand la source n'a pas encore de score (null). Exemple : un 2-1 saisi par le staff redevient vide.
  - En cause : `save_tournament_other_match` remplace toutes les colonnes.
  - Correctif : si `cur.scoreA` ou `cur.scoreB` est renseigné, renvoyer les scores déjà saisis. Seuls la phase et la date peuvent être mises à jour.

**À corriger**
- **TV2 : nos matchs, même mécanisme d'écrasement complet** (`save_tournament_match`).
  - Si le match est placé au Planning (`calendarEventId`), `playedAt` n'est pas envoyé, donc `played_at` est remis à null.
  - Si l'adversaire importé n'est pas résolu (équipe écartée par la limite), il est remplacé par null.
  - Un BO venu de la source remplace celui choisi par le staff.
  - Le résultat, lui, est bien préservé.
  - Correctif : renvoyer les valeurs de `cur` quand l'import n'a rien à mettre à la place.
- **TV3 (faible) : le roster d'une équipe existante est remplacé** par le line-up importé dès qu'il diffère. Les retouches du staff sont alors perdues. Correctif : ne remplir que les rosters vides, ou fusionner.
- **TV4 (faible) : erreur 500 sans en-têtes CORS.** Fichier : `cloudflare/riot-proxy/src/bracketRoute.ts`.
  - `readCapped` n'est pas dans un try. Le délai de 10 s ou un abandon pendant la lecture du corps renvoie donc une 500 sans en-têtes CORS (le web voit une erreur CORS).
  - Correctif : envelopper l'appel, et renvoyer 504 `upstream_unreachable`.

**Information, pas de sécurité**
- **TV5 : Leamateur, un appel par équipe.** Il y a un appel `/team/{id}` par équipe, plus deux appels. Au-delà d'environ 58 équipes, la limite de 60 par minute coupe l'import. Les rosters manquants deviennent silencieusement vides (`catch → []`).
- La limite est par compte, sans plafond global sur la clé Toornament. Plusieurs comptes peuvent donc épuiser le quota de la clé. C'est acceptable pour l'instant.

**Vérifié OK**
- **SSRF.**
  - Les hôtes sont fixes : `api.leamateur.pro` et `api.toornament.com/viewer/v2`.
  - Les chemins sont filtrés par des regex ancrées, avec des identifiants numériques uniquement.
  - `..` et `//` sont refusés, les paramètres de requête aussi.
  - Seul GET est accepté, et `redirect: 'error'` bloque les redirections.
  - Le `Range` est revalidé : même unité que la liste, au plus 128 éléments.
- **Authentification et en-têtes.**
  - `verifyUser` passe avant tout appel à la source, et les comptes anonymes sont refusés.
  - La clé n'est ajoutée que pour Toornament et n'est jamais renvoyée. Seuls `content-type` et un `content-range` filtré par regex reviennent.
  - Les erreurs de la source ne sont pas recopiées, et la limite de 2 Mo s'applique aussi au flux.
- **Données de contact.**
  - Les deux sources sont publiques : l'API Leamateur sans clé, l'API viewer de Toornament sans e-mail.
  - Le proxy n'élargit donc rien.
  - Côté app, `z.object` retire les champs inconnus. Ne restent que les noms d'équipe, les Riot ID et les rôles.
- **CORS.** `range` est autorisé et `content-range` est exposé. `*` reste correct : l'authentification passe par un bearer, sans cookie.
- **IPC `tournaments:import-get`.**
  - Le tuple est validé par zod : chemin de 120 caractères au plus, avec la même liste autorisée que le Worker ; `Range` de 40 caractères au plus, au format attendu.
  - Le jeton est ajouté par le processus principal.
- **Migration.**
  - Le bloc DO ne supprime que quatre checks du Lot 26, vérifié contre 20261204170000, lignes 58-79 :
    - le check de colonne sur `format` ;
    - le check de colonne sur `bracket_size` ;
    - `format = 'league' or bracket_size is not null` ;
    - le rappel du tournoi régulier.
  - Les checks `ends_on` et `final_place` restent en place.
  - `save_tournament` garde la même signature : definer, `search_path = ''`, `forbid_unless(can_manage_tournaments)`, droits réécrits, `$$` correct.
  - `import_source` est seulement stocké, jamais lu par le serveur. Ses checks sont stricts : clés fermées, URL en https de 300 caractères au plus, `external_id` limité à un jeu de caractères sûr.
  - Le rollback est relançable.

**Verdicts**
- Migration 20261206000000 : **OK à appliquer** après le go de l'utilisateur.
- Route /bracket et CORS : **OK à déployer** après le go de l'utilisateur et l'ajout du secret. TV4 est recommandé.
- Import : TV1 doit être corrigé avant de livrer « Actualiser » ; TV2 doit l'être aussi.

## Revue extension navigateur et lien ascend:// (06/12), puis recontrôle de TV1 à TV5

Relu sans rien corriger, à la demande du Chief. Rien n'est publié ni déployé.

**Recontrôle de TV1 à TV5 : tout est corrigé**
- **TV1.** Fichier : `bracketImportCore.ts`, `planImport`, autres matchs. Un score déjà saisi n'est jamais réécrit ni effacé. Seuls un score vide ou une date vide sont remplis, sinon la ligne n'est pas écrite. Les équipes en place sont conservées (`keepTeamIds`).
- **TV2.** Nos matchs : seuls la date et l'adversaire vides sont remplis. La phase, le BO et le `calendarEventId` en place sont renvoyés, et `keepOpponentId` prime. Le résultat n'est donné que s'il est absent.
- **TV3.** `mergePlayers` ne fait qu'ajouter les joueurs absents. Le nom, l'op.gg, la poule et le seed restent ceux du staff.
- **TV4.** Fichier : `bracketRoute.ts`. `readCapped` est désormais dans un try, qui renvoie 504 avec les en-têtes CORS.
- **TV5.** Dès le premier 429, les rosters restants ne sont plus demandés. Ils sont comptés dans `rostersMissing` et l'écran l'indique.

**Extension et lien : rien de bloquant**
- **DL1 (faible) : la source affichée n'est qu'une affirmation du lien.**
  - Une page peut contenir un lien `ascend://bracket-import?d=…` fabriqué. Le navigateur demande confirmation, mais l'utilisateur peut avoir coché « toujours autoriser ».
  - Ce lien porte les champs `site` et `url` de son choix. La bannière afficherait alors par exemple « Toornament · play.toornament.com » pour un bracket inventé.
  - Rien n'est écrit sans la confirmation du staff, et `planImport` n'écrase rien. Le risque se limite donc à de fausses équipes ou de faux scores ajoutés dans le vide, si le staff confirme sans regarder.
  - Recommandation : formuler « lien reçu, page indiquée : … » plutôt que de présenter la source comme vérifiée.
- **DL2 (faible) : un site peut mettre l'app au premier plan à répétition.**
  - Chaque lien valide appelle `show` puis `focus`. Un site déjà autorisé peut donc ramener l'app devant en boucle.
  - Recommandation : ignorer un nouveau lien pendant quelques secondes, ou ne pas voler le focus quand un lien est déjà en attente.
- **DL3 (information) : le mode générique lit tout texte visible.**
  - Il prend tout texte visible de 120 caractères au plus. Sur une page du back-office (`organizer.toornament.com` hors bracket, par exemple), il peut donc embarquer des e-mails ou des téléphones de capitaines.
  - Ces données ne vont que vers l'app locale : en mémoire 10 min, consommées une fois, et seuls les noms et scores confirmés sont écrits.
  - Recommandation : écarter les jetons ressemblant à un e-mail ou à un téléphone dans `reader.js`, ou côté app avant `parseTokens`.
- **DL4 (information) : arguments en ligne de commande sous Windows.** Le schéma est enregistré par electron-builder avec `"%1"`. L'injection d'options Chromium (CVE-2018-1000006) est corrigée depuis longtemps dans Electron, et Chrome encode les guillemets. `deepLinkData` n'accepte que le schéma, l'hôte et un seul paramètre `d` en base64url.

**Vérifié OK**
- **Manifest.**
  - Permissions limitées à `activeTab` et `scripting` : pas d'`host_permissions`, pas de `tabs`, de stockage ni de réseau.
  - L'extension n'agit qu'au clic sur une page https. `reader.js` s'exécute dans le monde isolé de l'extension, que la page ne peut pas modifier.
  - Le background n'ouvre que `ascend://bracket-import?d=`.
- **Processus principal.**
  - `inflateRawSync` est plafonné à 1 Mo (bombe de décompression écartée), sur une entrée de 30 000 caractères au plus.
  - zod `.strict()` borne tout : textes nettoyés des caractères de contrôle, URL en https, nombres finis. Une erreur ne laisse rien passer.
  - Le payload n'est gardé que 10 min et ne peut être pris qu'une fois. Le signal `incoming` ne transporte aucune donnée.
- **Écran.**
  - Seuls les gestionnaires (`canManageTournaments`) importent.
  - L'URL n'est ni ouverte ni rendue en lien : seul son nom d'hôte est affiché, en texte.
  - Rien n'est écrit avant la confirmation.

**Verdicts**
- Extension et lien `ascend://` : **OK à diffuser** après le go de l'utilisateur. DL1 et DL2 sont recommandés, sans être bloquants.
- Import par lien (TV1 à TV5) : **OK**.

## Revue Tournois v2, dernier lot (06/12) : purge des rosters, reachableTeams, poules, politique 0.5

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué ni publié.

**Bloquant pour publier la politique 0.5**
- **PP1 : la purge promise est désactivée.**
  - Le § 7 (fr, en, site) affirme que les rosters adverses sont « supprimés 6 mois après la fin du tournoi ».
  - Or le job 20261206010000 est livré éteint : `tournament_roster_purge_enabled()` renvoie false jusqu'à une migration ultérieure.
  - Publier la 0.5 avant d'allumer la purge serait une promesse fausse.
  - Correctif : publier la 0.5 en même temps que la migration qui allume la purge, ou les deux le même jour sur le go de l'utilisateur.
- **PP2 : l'import par lien n'est pas décrit.**
  - Il passe par notre relais Cloudflare : `/bracket` vers l'API Leamateur et l'API viewer de Toornament.
  - La politique ne cite que l'extension et le copier-coller (ligne « Tournois », § 3), et ne présente Cloudflare que comme relais de l'API Riot (§ 5).
  - Correctif : ajouter « ou un lien vers le tournoi, lu par notre relais » et « relais vers Leamateur et Toornament pour l'import de tournois ».

**À corriger (faible)**
- **PP3 : « ne garde le roster que des équipes que la vôtre peut encore croiser » est trop fort.**
  - Un roster importé quand l'équipe était atteignable reste après l'élimination, jusqu'à la purge.
  - Le staff peut aussi saisir à la main le roster de n'importe quelle équipe.
  - Formulation proposée : « n'importe le roster que des équipes que la vôtre peut croiser au moment de l'import ».
- **PP4 : la conservation peut dépasser 10 minutes.**
  - Le processus principal garde le lien 10 min, puis l'écran le garde encore 10 min à partir de sa prise (`bracketIncoming.ts`, `at: now`). Cela peut faire 20 min au total si l'écran Tournois n'était pas monté.
  - Correctif : transmettre l'heure de réception du processus principal, ou écrire « 20 minutes au plus ».
- **RP1 : la date de départ de la purge.**
  - `finish_tournament` garde le premier `finished_at` (coalesce), et `save_tournament` ne le remet pas à zéro quand un tournoi est rouvert.
  - Un tournoi rouvert et rejoué compte donc ses 6 mois depuis la première clôture. C'est rare, mais la purge peut arriver avant la fin réelle.
  - Correctif : effacer `finished_at` à la réouverture, ou prendre `greatest(finished_at, ends_on)`.
- **RP2 : `tournament_roster_purge_enabled()` est déclarée `immutable`.**
  - Une session qui a planifié l'appel peut garder la constante en cache après le `create or replace` qui l'allume.
  - pg_cron ouvre une connexion par exécution, donc le risque est faible.
  - Correctif : la déclarer `stable`.

**Information**
- L'index `(ends_on, finished_at)` ne sert pas : le prédicat passe par une fonction. Le volume est faible, et ce n'est pas un problème de sécurité.
- `team_scouting` et `opponent_dossiers` (dossiers adverses saisis à la main, antérieurs) n'ont pas de durée de conservation dans la politique. Ils sont hors du périmètre de ce lot : à trancher séparément.

**Vérifié OK**
- **Purge.**
  - `run_tournament_roster_purge` : definer, `search_path = ''`, exécution retirée à public, anon et authenticated.
  - La jointure se fait sur `tournament_id` et `group_id`.
  - `players` est vidé ; `opgg_url` n'est remis à null que s'il contient un chemin ou une requête.
  - Les noms, les poules, les seeds et les résultats restent.
  - Le job est planifié seulement si pg_cron existe ; le rollback le déplanifie et peut être relancé.
- **reachableTeams.** Le filtre est appliqué deux fois : dans `fillRosters`, à la lecture, et dans `planImport`, à l'écriture.
  - Toute écriture d'import passe par `planImport` : lien, extension et texte collé, via `writeImport`.
  - Une équipe hors du chemin arrive sans joueurs.
  - Une équipe existante garde le roster du staff, et rien n'y est ajouté.
  - Si notre équipe est inconnue, aucun roster n'est gardé.
  - Les rosters saisis à la main relèvent du staff et sont hors du périmètre.
- **Poules.**
  - Les lecteurs `reader.js` ne lisent que des noms, des classements et des scores. Ils écartent e-mails et téléphones.
  - Côté app, `looksPersonal` refiltre (`bracketTextCore`).
  - Le champ `pools` est en zod `.strict()` : 32 poules, 64 lignes de classement, 40 tours, nombres bornés. Il reste sous le plafond d'inflate de 1 Mo, et `(sections|pools)` reste exclusif de `tokens`.
- **Pages reçues.** Elles restent en mémoire seulement : 24 au plus, 10 min, dédoublonnées, effacées par « Ignorer » ou par l'import.
- **DL2.** Corrigé : `linkDecision` ignore les liens rapprochés et n'arrache plus le focus quand une page est déjà en attente.

**Verdicts**
- Migration 20261206010000 : **OK à appliquer**, éteinte, après le go de l'utilisateur. RP1 et RP2 sont recommandés avant de l'allumer.
- reachableTeams, poules, expiration : **OK**.
- Politique 0.5 : **à ne publier qu'après PP1 et PP2**. PP3 et PP4 sont des corrections de texte.

## Revue XP du staff sur le serveur (06/12) : migration 20261206180000

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Rien de bloquant.**

**À corriger (moyen)**
- **SX1 : chaque déclencheur ouvre une sous-transaction, une par ligne écrite.**
  - En cause : le bloc `exception when others`.
  - Une suppression en cascade dans une seule transaction en déclenche des centaines : un groupe supprimé, ou un compte supprimé via `auth.users`, efface sessions, commentaires, tâches, matchs…
  - Au-delà de 64 sous-transactions, le cache de sous-transactions déborde (overflow), ce qui ralentit toutes les sessions de la base tant que la transaction dure.
  - L'isolation des erreurs est correcte, mais son coût n'est pas borné.
  - Correctif possible :
    - ne rien faire dans les déclencheurs de suppression quand le parent disparaît (`pg_trigger_depth() > 1`, ou groupe absent) ;
    - ou retirer le bloc d'exception des chemins `take_back` (un simple UPDATE indexé) ;
    - ou passer les suppressions en déclencheurs par instruction avec tables de transition.

**À corriger (faible)**
- **SX2 : farming avec un groupe en solo.**
  - N'importe qui peut créer un groupe et en devenir owner, donc faire toutes les actions de staff sur des objets jetables, gardés plus de 24 h.
  - Cela rapporte jusqu'à 300 XP par jour, soit environ 2 100 par semaine, contre 600 à 1 000 pour un joueur actif.
  - Les plafonds tiennent, et le niveau est cosmétique et privé.
  - C'est un choix à faire : ne payer que dans un groupe d'au moins 2 membres, ou baisser le plafond global.
- **SX3 : la reprise vise parfois celui qui supprime au lieu du créateur.**
  - Cas concernés : `tournament_teams` et `vod_review_assignments` (argument `'-'`), `dev_plan_axes`, `team_sessions`.
  - L'XP n'est alors pas reprise au créateur quand un autre membre du staff supprime l'objet dans les 24 h. L'effet reste borné par les plafonds.
  - Correctif : utiliser `created_by` quand la colonne existe.
- **SX4 : l'import unique est ouvert à tous.**
  - `import_local_staff_xp` est ouvert à tous les comptes jusqu'au 01/03/2027, pas seulement aux builds de dev du 06/12.
  - N'importe qui peut donc s'attribuer jusqu'à 2 000 XP « source import » fabriquées.
  - L'impact est nul au-delà de ce que permet déjà `set_my_local_xp`, qui est déclaratif et assumé dans les notes. Mais cela contredit « l'XP de staff n'est jamais déclarée par le client ».
  - Correctif : une liste de comptes autorisés, ou une fenêtre courte (fin décembre) et un plafond de 500.

**Information**
- `set_my_local_xp` est déclaratif (de 0 à 10 M). Le niveau total peut donc être gonflé côté joueur, comme avant. Cela n'ouvre que des éléments cosmétiques, et le choix est documenté (`XP_STAFF_BAREME`, ligne 147).
- Les `raise warning` renvoient `sqlerrm` au client sous forme de notice. Le risque est négligeable.

**Vérifié OK**
- **Aucune voie pour se payer soi-même.**
  - Le grand livre n'a aucune politique d'écriture, et insert, update, delete et truncate sont retirés.
  - Les fonctions `private.staff_xp_*` sont retirées à public, anon et authenticated.
  - Aucune RPC ne paie, et un client ne peut pas forcer `source`.
- **Paiement dans la transaction de l'action.**
  - Une action refusée ou annulée ne paie rien.
  - Le cron et le service role n'ont pas d'`auth.uid()` et ne paient rien.
- **Unicité et plafonds.**
  - La contrainte `unique (user_id, action, object_id)` impose un paiement par objet, même après suppression.
  - Plafonds par action et global de 300 par jour, en comptant les lignes reprises.
  - Un verrou consultatif par utilisateur empêche de passer un plafond par des appels parallèles.
  - Les objets sont bien choisis : ceux qui valent « une fois par jour » portent la date ; statut et lineup font partie de l'objet ; la demande de review est bloquée pour authenticated par TR3.
- **RLS.**
  - Le grand livre et `user_xp_totals` ne sont lisibles que sur sa propre ligne.
  - Le barème est lisible par tout compte connecté.
  - `my_xp` s'exécute avec les droits de l'appelant (invoker).
- **Import.**
  - Un seul appel, sous verrou, avec au plus 500 lignes.
  - Dates comprises entre le 06/12 et maintenant, actions vérifiées dans le barème.
  - Un paiement par objet (préfixe `local:`), plafonds par jour réel, total au plus 2 000.
- **Isolation des erreurs.** Toute erreur XP devient un warning, et l'action passe. Seule une annulation (`query_canceled`) n'est pas interceptée, ce qui est normal.
- **Rollback.** Relançable ; la perte du grand livre est annoncée.

**Verdict.** OK à appliquer après le go de l'utilisateur. SX1 est recommandé avant, pour les suppressions de groupe et de compte. SX2 est un choix pour l'utilisateur ; SX3 et SX4 sont faibles.

## Revue course hebdo partagée (06/12) : migration 20261206200000_group_live_awards

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Rien de bloquant pour la migration.** Le risque accepté existe déjà : un membre peut publier une course fausse (en-tête de la migration). Trois points le rendent plus fort que ce qui est écrit.

**À corriger (moyen)**
- **LA1 : un faux leader peut être épinglé.**
  - `computed_at` est fourni par le client et accepté jusqu'à now + 5 min.
  - Un membre qui envoie now + 5 min, puis recommence chaque minute (la limite de 1 par minute ne l'en empêche pas), garde toujours le `computed_at` le plus récent.
  - Les calculs honnêtes, datés de leur propre now, sont alors toujours refusés par la clause `where` de l'upsert.
  - « Le prochain calcul honnête le remplace » est donc faux dès que l'attaquant décale l'heure.
  - Correctif : `least(p_computed_at, now())` côté serveur, ou bien départager par `written_at` (heure du serveur) à règle égale.
  - Un attaquant scripté gardera toujours l'avantage : c'est le risque accepté, et `computed_by` le trace.
- **LA3 : la nouvelle source du MVP se fabrique.**
  - Les parties de session (`team_session_games.match_json`, y compris les customs queue 0) sont insérées par n'importe quel membre avec un JSON fourni par le client (politique `team_session_games_insert` : `reported_by` est l'appelant, et seule l'appartenance au groupe est exigée).
  - Le serveur ne revérifie rien auprès de Riot, et une custom ne peut de toute façon pas être revérifiée.
  - Un membre peut donc ajouter à une session, même passée, une partie fabriquée avec des stats gonflées, et devenir MVP de la semaine en cours comme de la semaine terminée.
  - Le MVP est ensuite annoncé avec sa carte sur le Discord de l'équipe.
  - Avec la règle 3 (parties classées lues chez Riot par chaque PC), ce n'était pas possible : l'élargissement vient de la règle 4.
  - Correctifs possibles :
    - ne compter pour le MVP que les parties ajoutées par le staff (`can_manage_session`) ou par la session automatique ;
    - ou exiger que l'auteur figure parmi les participants et que la partie tombe dans la fenêtre de la session ;
    - au minimum, afficher `reported_by` sur la partie qui fait le MVP.

**À corriger (faible)**
- **LA2 : la limite de 1 par minute ne vaut que pour le dernier auteur.**
  - Elle ne joue que si la ligne stockée est celle de l'appelant.
  - Un membre dont l'écriture est refusée (`computed_at` plus ancien), ou qui n'est pas le dernier auteur, peut appeler la RPC sans limite.
  - Chaque appel relit les joueurs du groupe, valide, tente l'upsert et purge. Le coût est faible, mais il n'est pas borné.
  - Correctif : une limite par utilisateur, indépendante de l'auteur stocké.

**Vérifié OK**
- **Un seul groupe.** Écriture refusée hors du groupe (`group_role` est null) : un membre ne touche qu'aux groupes dont il fait partie.
- **Contrôles d'entrée.**
  - Semaine : la semaine en cours, ou la précédente jusqu'à 24 h après sa fin.
  - Règle : au plus le maximum du serveur, et jamais remplacée par une règle plus ancienne.
  - Roster : identique aux puuids vérifiés, chaque entrée en fait partie, sans doublon.
  - Course : exactement trois clés, 20 entrées au plus chacune, valeurs bornées. Le JSON est reconstruit, donc aucun champ libre n'est stocké.
- **Purge.** Les lignes de plus de 8 semaines sont supprimées.
- **Droits sur la table.** Tout est retiré, sauf `select` pour authenticated.
- **RLS en lecture.** Membres du groupe seulement.
- **RPC.** definer, `search_path = ''`, exécution réservée à authenticated.
- **Rollback.** Relançable, et la règle repasse à 3.

**Verdict.** OK à appliquer après le go de l'utilisateur. LA1 est recommandé avant, en une ligne. LA3 est à trancher avec l'utilisateur avant que la règle 4 ne compte pour l'annonce Discord. LA2 est faible.

## Revue bien-être et alertes sur le planning (07/12) : migrations 20261207120000 et 20261207120100

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Bloquant (art. 9)**
- **W1 : sans partage, le staff apprend quand même l'état de santé.**
  - Pour un joueur qui ne partage pas son bien-être avec le groupe, seule la première notice est réduite à « possible indisponibilité ».
  - Les notices suivantes partent au staff sans tenir compte du partage, dans l'app (fr.json, `notifications.*`) comme en message privé Discord (`discordBotCore.directMessageText`) :
    - `wellbeing_scrim_cancel_planned` (reason `not_better`) : « {joueur} ne va pas mieux » / « is not feeling better » ;
    - `wellbeing_scrim_auto_cancelled` : « ne va pas mieux » ;
    - `wellbeing_event_cleared` : « {joueur} va mieux » / « is feeling better ».
  - De plus, la RLS de `wellbeing_event_alerts` (`is_group_staff`, analystes compris) laisse le staff lire `answer` et `outcome_reason` (`answered_no` / `answered_unsure`), quel que soit le partage.
  - Ce sont des informations de santé, envoyées sans le consentement au partage, dont une partie chez Discord.
  - Cela contredit la politique 0.5, § 3 bis : « sinon seulement « possible indisponibilité », sans aucun détail » et « Les messages Discord ne contiennent jamais l'état ni sa valeur ».
  - Le retrait du consentement ne supprime pas ces notices (elles n'ont pas de `states`), et un message privé Discord ne peut pas être repris.
  - Correctif proposé quand le joueur ne partage pas :
    - des textes neutres : « {joueur} reste indisponible pour… », « {joueur} est de nouveau disponible pour… », « {joueur} n'a pas confirmé sa présence » ;
    - `reason` retiré des données ;
    - les colonnes `answer` et `outcome_reason` cachées au staff (une vue, ou des droits par colonne) ;
    - les notices `wellbeing_*` du joueur supprimées au retrait du consentement.
  - Le plus simple : ne jamais mettre « va mieux / ne va pas mieux » dans un texte destiné au staff, même avec partage. Cela couvre aussi Discord.

**À corriger (moyen)**
- **W2 : lecture plus large que la liste de diffusion.**
  - Les lignes d'alerte sont lisibles par tout le staff (`is_group_staff`, analystes compris).
  - Or la politique et la liste de diffusion ne nomment que le coach, les managers, et le propriétaire s'il n'y a pas de manager.
  - Correctif : aligner la RLS sur `wellbeing_staff_recipients`, avec `can_edit_calendar` pour griser le planning.
- **W3 : une erreur dans le déclencheur bloque le check-in.**
  - Le déclencheur AFTER INSERT sur `wellbeing_checkins` n'a pas de bloc d'exception : une erreur dans la logique des alertes fait échouer le check-in du joueur.
  - `wellbeing_low_suggestion` parcourt aussi `notifications` sur des clés jsonb sans index ; le coût augmente avec la table.
  - Correctif : un bloc d'exception qui convertit l'erreur en warning (une seule ligne par check-in, sans le coût de SX1), et un filtre par `user_id` du destinataire ou un index.

**Choix produit, et non une faille**
- Un joueur peut, à lui seul, faire annuler un scrim qui le concerne : un 0, puis « Non ». Le staff est prévenu avant et peut le garder.
- Il ne peut ni griser ni annuler l'événement d'un autre : les alertes ne naissent que de ses propres check-ins, et chaque réponse est vérifiée contre `user_id` (application et Discord).

**Vérifié OK**
- **Table des alertes.**
  - Aucune écriture client : tout est retiré, sauf `select`.
  - Les fonctions privées sont retirées à public, anon et authenticated.
  - `run_wellbeing_planning_checks` n'est exécutable que par cron et service_role.
- **Annulation.** Seul le job annule, en passant par le flux existant (`scrims.status`). Tous les membres reçoivent une notice générique, sans motif.
- **« Garder le scrim ».** Réservé à `can_edit_calendar` ou aux destinataires staff.
- **Réponses.**
  - `answer_wellbeing_recovery` : sur sa propre alerte, jusqu'au début de l'événement.
  - Version Discord : réservée à service_role. L'identité vient de l'interaction signée (Ed25519 vérifiée), et c'est l'utilisateur qui a cliqué qui est pris en compte, jamais le destinataire du message.
- **Consentement.**
  - La première notice et la suggestion ne portent l'état que si `share_wellbeing` est actif.
  - Le retrait supprime les alertes et les notices qui portent `states`, et l'arrêt du partage supprime celles du groupe.
- **Fonctionnement.**
  - Purge 30 jours après l'événement.
  - Tout reste éteint tant que l'interrupteur n'est pas activé, déclencheur compris.
  - Le correctif `is distinct from` dans `notify_scrim_members` est juste.
  - Le rollback peut être relancé.

**Verdict.** Ne pas appliquer 20261207120100 (l'interrupteur) ni publier le § 3 bis tant que W1 n'est pas corrigé. Appliquer 20261207120000, qui reste éteinte, est possible après le go de l'utilisateur. W2 et W3 sont recommandés.

## Recontrôle bien-être et alertes (07/12) : W1 à W3

- **W1 : corrigé.**
  - Plus aucun champ `reason` dans les notices staff.
  - Les textes fr, en et Discord sont neutres : « n'a pas confirmé sa présence », « reste indisponible ou n'a pas confirmé », « est de nouveau disponible ». Aucun « va mieux » adressé au staff.
  - La RLS de la table ne laisse plus lire que ses propres lignes.
  - Le staff passe par `list_wellbeing_event_alerts` : definer, destinataires seulement, sans `answer` ni `outcome_reason`. Le client l'utilise (`wellbeingCore.listEventAlerts`).
  - Le retrait du consentement ou du partage supprime toutes les notices `wellbeing_*` du joueur.
- **W2 : corrigé.** Lecture réservée au joueur et aux destinataires : coach, managers, et le propriétaire s'il n'y a pas de manager.
- **W3 : corrigé.**
  - Le déclencheur a son bloc d'exception : le check-in est toujours enregistré, et le job à 15 min rattrape un 0 manqué.
  - Un index partiel sur `notifications (data->>'playerId', created_at)` couvre les types `wellbeing_*`.
- **Résiduel, accepté.** Le moment des notices trahit en partie la réponse : une annulation prévue ou une demande de sub juste après la question laisse deviner un « Non ». Cela ne révèle aucun état de santé, seulement une indisponibilité, ce qui est le but de la fonction.
- **Politique 0.5, § 3 bis.** Le texte correspond au code : messages neutres, Discord sans état, suppression de toutes les notifications au retrait du consentement.
- **Verdict.** 20261207120100 (l'interrupteur) et le § 3 bis peuvent partir ensemble, après le go de l'utilisateur et la sortie de l'app qui affiche l'échelle 0-5. Le bot doit être redéployé après la migration.

## Revue purge du scouting à 1 mois et paquet Chrome Web Store (07/12)

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué ni publié.

**Purge à 1 mois (20261207170000 éteinte, 20261207170100 allumée) : OK**
- `run_scouting_purge` : definer, `search_path = ''`, exécution retirée à public, anon et authenticated. Elle ne fait rien tant que l'interrupteur est éteint (`stable`, et non `immutable`, comme le demandait RP2).
- **Dernière activité prise en compte.**
  - Fiche : son `updated_at`, celui de ses rosters (déclencheurs `*_touch` présents), et un scrim lié à venir, qui la garde jusqu'à 1 mois après.
  - Dossier : le plus récent de `updated_at`, `published_at` et `snapshot_at`.
  - Les suppressions passent en cascade aux rosters scoutés ; les drafts et scrims liés ne perdent que le lien.
- **Rollbacks.** Relançables, dans l'ordre on puis base, et la perte est annoncée.
- **§ 7, ligne « Scouting… 1 mois ».** Identique en app, site, FR et EN, et conforme au code.
- **Points d'attention (faibles).**
  - Une modification du pool de champions d'un roster scouté ne compte comme activité que si elle touche `team_rosters.updated_at`.
  - Le premier passage supprime d'un coup tout ce qui a plus d'un mois. Prévenir le staff avant d'allumer serait plus correct.
  - Comme pour la purge des tournois (PP1), il faut publier la politique et allumer la purge le même jour.

**Paquet Chrome Web Store (0.2.0) : OK**
- **Contenu du zip.** 9 fichiers seulement : manifest, background, reader, deux fichiers `_locales`, quatre icônes. Fichiers identiques octet par octet à `browser-extension/`. Aucun README, `STORE.md`, `PUBLISH.md`, capture ni fichier caché.
- **Manifest du zip.** MV3, avec seulement `activeTab` et `scripting`. Pas de `host_permissions`, de `content_scripts`, de `web_accessible_resources` ni de `externally_connectable`. Les clés Firefox sont retirées.
- **Le build refuse le code distant et le réseau** : eval, Function, import(), fetch, XHR, WebSocket.
- **Les déclarations correspondent au code.**
  - L'extension ne lit l'onglet actif qu'au moment du clic.
  - Elle n'envoie rien sur le réseau et ne stocke rien.
  - Elle écarte e-mails et téléphones, et seuls noms, scores et classements passent.
  - La seule cible est `ascend://` ; « No remote code » est exact.
  - « Website content » est la bonne case pour Chrome, l'app enregistrant ensuite ce que le staff confirme. `data_collection: none` est exact pour Firefox.
- **À corriger (faible).**
  - Les captures (par exemple `fr-2-bracket.png`) montrent les vraies équipes d'un tournoi Leamateur public ainsi que le pseudo de l'utilisateur en bas de la barre latérale.
  - `PUBLISH.md` parle pourtant d'« équipes de démonstration ».
  - Ce sont des noms d'équipes publics, sans donnée personnelle de tiers, mais il vaut mieux des équipes fictives et un compte de démo, ou corriger le texte.
- **Rappel.** Soumettre seulement quand la politique 0.5 est en ligne. Le paiement des 5 $ et le compte développeur restent à l'utilisateur, avec « Publish automatically » décoché, comme prévu.

**Verdict.** Les deux sont OK, après le go de l'utilisateur.

## Revue cartes de tournoi (07/12) : migration 20261207150000

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Rien de bloquant au sens de la sécurité des données.** Les points ci-dessous touchent l'intégrité du système de rareté.

**À corriger (moyen)**
- **TC1 : le tirage du staff est prévisible et se refait en recréant le tournoi.**
  - Le tirage vaut `md5('tournament-card:rarity:' || tournament_id || ':' || user_id)`. Les deux identifiants sont connus des membres, et la formule est dans le dépôt.
  - Un manager peut donc calculer la rareté avant de remettre les cartes. Si elle ne lui convient pas, il supprime le tournoi et en recrée un (nouvel id) jusqu'à tomber sur « mythique » pour lui-même ou un autre.
  - Rien n'exige un vrai tournoi : `players` peut être vide, sans MVP et sans match. Créer, terminer et remettre suffit à distribuer des cartes staff, et les cartes survivent à la suppression du tournoi.
  - « Jamais re-tirable » ne vaut donc que pour un tournoi donné.
  - Correctifs possibles :
    - tirer au moment de la remise avec `gen_random_bytes` et stocker le résultat (une seule remise par tournoi, imprévisible) ;
    - exiger un tournoi réel : au moins un match avec résultat, ou au moins un joueur avec des parties ;
    - éventuellement, plafonner les remises par groupe et par semaine.
- **TC2 : la combinaison du MVP et le cadre participant sont choisis par le client.**
  - Le serveur prend la première combinaison jamais reçue parmi celles que l'app envoie, et accepte le `frame` (1 à 3) envoyé pour chaque joueur.
  - Ces valeurs sont « seeded » côté app (`participantFrame(seed)`, combinaisons), mais un manager peut envoyer la combinaison ou le cadre qu'il veut, y compris la meilleure finition.
  - Correctif : recalculer `frame` et l'ordre des candidats côté serveur à partir du seed (`tournament:user`), ou au minimum refuser ce qui diffère du seed.

**Accepté (confiance faite au manager, déjà documentée)**
- Les statistiques par joueur viennent du client (clés connues, bornées), ainsi que la place finale et les résultats qui donnent l'édition « couronnée » ou « invaincu ».
- Le choix du MVP par le manager est encadré par le serveur : au moins 60 % des parties d'après `tournament_player_records`, et un remplacement du choix automatique est tracé (`overridden`, lisible par les membres).
- Un simple membre ne peut rien.
- Les parties comptées dans les records peuvent venir de parties de session fabriquées (voir LA3).

**Vérifié OK**
- **Remise.**
  - `award_tournament_cards` : definer, `search_path = ''`, réservée à `can_manage_tournaments`.
  - Tournoi verrouillé (`for update`) et terminé seulement (`status = 'finished'`).
  - Une seule remise par tournoi (DUPLICATE, et index MVP unique), et pas de nouvelle remise après réouverture.
  - Chaque joueur doit avoir un record avec des parties, sans doublon et 64 au plus.
  - Statistiques sur liste blanche et bornées, 4 Ko au plus.
  - `awarded_by` n'est jamais renvoyé.
- **Contribution du staff.** Lue dans le grand livre d'XP, limitée aux objets de ce groupe et à la fenêtre du tournoi.
- **RLS.**
  - Cartes : membres du groupe, ou le titulaire.
  - `get_player_tournament_cards` suit la règle de la salle des trophées (soi-même, co-membre, ou salle publique), et `seen_at` est caché aux autres.
  - `mark_seen` ne touche que ses propres cartes.
  - Écritures client retirées.
- **Rollback.** Relançable, et la perte est annoncée.

**Verdict.** OK à appliquer après le go de l'utilisateur. TC1 est recommandé avant, sinon la rareté « mythique » ne vaut rien ; TC2 aussi.

## Revue profil joueur compétitif (07/12) : migration 20261207190000, et recontrôle TC1/TC2

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Profil joueur : OK, avec un point à trancher**
- **Table.** `player_competitive_games` n'a ni politique ni droit d'accès. Les fonctions de capture et de déclenchement sont privées, definer, avec `search_path = ''`, et retirées à public, anon et authenticated.
- **Aucune fuite d'un autre joueur.**
  - La RPC ne renvoie que les lignes du joueur : ses propres chiffres, son champion, le champion en face et les percentiles du lobby.
  - Jamais de `match_json`, de puuid, de nom ou de ligne d'un autre joueur.
  - Un percentile ne permet pas de retrouver les chiffres des autres.
  - Pour les tournois : nom, place, et pour chaque match le nom de l'équipe adverse, la phase, le BO, le résultat et les scores.
- **Accès.**
  - Le joueur lui-même, ou un co-membre d'un groupe actuel (jointure `group_members`, quel que soit le rôle).
  - Quitter le groupe retire l'accès aussitôt, puisque la ligne de membre disparaît.
  - Sinon, l'accès dépend de `trophies_public`, désactivé par défaut.
  - Pas d'accès anonyme (`FORBIDDEN` sans `auth.uid()`, exécution retirée à anon).
- **PJ1 (moyen) : les dates des matchs à venir du groupe B sortent.**
  - Les `matches` des tournois prennent `coalesce(m.played_at, e.starts_at)` et incluent les tournois en cours.
  - Un membre du groupe A, ou n'importe quel compte quand le profil est public, voit donc les créneaux à venir du groupe B : date de l'événement du planning, adversaire, phase.
  - Une équipe rivale peut ainsi lire le planning de tournoi d'une autre équipe à travers le profil public d'un de ses joueurs.
  - Correctif : ne renvoyer que les matchs joués (résultat ou `played_at`), sans `starts_at` du planning ; ou n'exposer les tournois en cours qu'aux co-membres, pas au public.
- **PJ2 (faible) : les parties fabriquées alimentent aussi le profil.**
  - Les parties de session viennent du JSON envoyé par le membre qui les ajoute (LA3). Un membre peut donc créer une partie fausse qui pèse sur le profil d'un coéquipier, y compris son profil public.
  - Les capitaines et le staff peuvent supprimer la partie, ce qui l'efface du profil.
  - Même correctif que LA3 : retenir l'auteur de la partie, ou la limiter au staff ou à la session automatique.
- **PJ3 (faible) : la politique est incomplète.**
  - Les lignes § 5 et § 7 de l'app correspondent au code, mais ne disent pas que les viewers voient aussi les noms des groupes, des tournois et des équipes adverses, ainsi que les scores.
  - Le site n'est pas encore mis à jour, et la version reste à monter.

**Cartes de tournoi, recontrôle**
- **TC1 : corrigé.**
  - `tournament_card_random_roll()` est `volatile` et s'appuie sur `gen_random_uuid` (les 32 bits aléatoires d'un UUID v4, biais du modulo négligeable).
  - Le tirage est fait à la remise et stocké : il est imprévisible et ne se refait pas.
  - Un tournoi réel est exigé : un match avec résultat, et un joueur avec des parties.
  - Au plus 3 remises par groupe sur 7 jours glissants (LIMIT).
  - Reste : un manager peut toujours monter de vrais tournois pour retenter, dans la limite de 3 par semaine et par groupe. Les records peuvent venir de parties fabriquées (LA3). C'est un coût réel, et c'est accepté.
- **TC2 : corrigé.** La combinaison du MVP (`tournament_card_combo`, md5 du seed et de k) et le cadre (`tournament_card_frame`) sont recalculés par le serveur. Ce qu'envoie le client est ignoré.

**Verdicts**
- Profil : OK à appliquer après le go de l'utilisateur. PJ1 est à corriger ou à trancher avant, à cause du profil public.
- Cartes : OK à appliquer après le go de l'utilisateur.

## Revue avant v2.0 (10/12) : packs de liens d'équipe, invitations révoquées, sessions non planifiées, dispos du staff

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué. Les cas PGlite manquants sont listés ci-dessous, sans être écrits : les scripts appartiennent à leurs sessions.

**Packs de liens d'équipe (20261210183100) : OK, rien de bloquant**
- **Création.** `create_team_invite_pack` est réservée aux admins de l'app.
  - Verrou consultatif ; 3 packs par 24 h ; quota de 20 liens en attente ; 10 groupes possédés au plus.
  - Jetons : 32 octets de `gen_random_bytes`, renvoyés une seule fois ; seul leur sha256 est stocké.
  - Expiration de 1 à 14 jours.
- **Pas d'élévation de droits.**
  - `bind_invite_link_user` est réservée à service_role. Elle lie un seul compte (`used_by is null`) et n'agit que sur un lien déjà réclamé (`claim_invite_link`, atomique).
  - L'Edge Function ne lie que le compte qu'elle vient de créer : un compte existant ne peut pas entrer dans un groupe par un lien (`account_exists` → `release_invite_link` et tentative comptée).
  - Une fuite de jeton permet seulement à un inconnu de créer un compte « joueur » dans ce groupe. La révocation par lien ou par pack le couvre.
- **Transfert de propriété.** `transfer_group_ownership` : appelant owner seulement, cible déjà membre, ni soi-même ni « owner » comme nouveau rôle, limite de 10 groupes chez la cible. Un seul owner (déclencheur différé) ; `created_by` suit.
- **Configuration.** Toutes les RPC sont definer, avec `search_path = ''`, exécution retirée à anon. La RLS des packs est « créateur et admin ».
- **IP1 (moyen, vie privée, à trancher) : l'admin reste dans l'équipe sans que les joueurs le sachent.**
  - Après le transfert, l'admin qui a généré le pack reste analyste par défaut, donc staff (`is_group_staff`).
  - Il lit alors tout ce que les joueurs partagent avec le staff, y compris le bien-être partagé (art. 9), les reviews et les notes.
  - Les 7 joueurs ont été invités par l'admin et ne l'ont pas forcément choisi comme staff.
  - Il faut au minimum le dire au moment de rejoindre (« l'équipe Ascend reste analyste pendant la bêta »), et une ligne dans la politique.
  - Mieux : choisir « player » ou une sortie par défaut, et laisser le nouvel owner le retirer (il peut déjà le faire avec `remove_member`, à vérifier).
- **IP2 (faible) : transfert imposé.** Le transfert ne demande pas l'accord de la cible : elle devient owner (responsabilités, limite de 10 groupes) sans le savoir. Une notification au minimum.
- **Nit.** `private.team_pack_daily_limit()` n'a pas de `revoke` (le schéma `private` n'est pas exposé, la fonction est inoffensive), et elle n'a pas de `search_path` explicite au-delà de `set search_path = ''`, qui est bien présent.

**Invitations révoquées supprimées (20261210183000) : OK**
- Le déclencheur est definer avec `search_path = ''`, et la fonction est retirée aux clients.
- Les liens utilisés restent.
- Un code `access_invites` utilisé puis révoqué est supprimé lui aussi (le compteur `uses` disparaît), ce qui va dans le sens de la décision.

**Sessions d'équipe non planifiées (20261210170000) : OK, deux points faibles**
- Création par tout membre (`group_role`). Fin par le créateur, les responsables ou le staff. Retour en solo par le créateur ou le staff. Toutes definer avec `search_path = ''`, exécution retirée à anon, et aucune écriture directe.
- **US1 (faible) : un joueur peut effacer le travail des autres.**
  - Le créateur, simple joueur, peut revenir en solo après que des coéquipiers ont rejoint la session et écrit des reviews ou des retours.
  - La cascade efface alors leur travail.
  - Correctif : réserver le retour au staff dès qu'un autre responsable existe ou qu'une review ou un retour est enregistré.
- **US2 (faible) : aucune limite de création, et des dates très anciennes acceptées.**
  - Un membre peut créer des sessions sans limite (50 parties chacune) et les dater jusqu'à 400 jours en arrière.
  - Il peut aussi ajouter des parties à la session d'un coéquipier en citant un seul identifiant de partie déjà présent.
  - Correctif : un plafond par utilisateur et par jour (par exemple 20), et un `p_started_at` limité à 14 jours.

**Dispos du staff : OK**
- Pas de migration : la RLS `availability_rules` impose déjà l'appartenance au groupe, et l'écriture se fait pour soi ou par ceux qui ont `can_edit_calendar`.

**Cas PGlite manquants, à ajouter par leurs sessions**
- Packs :
  - transfert vers un membre qui possède déjà 10 groupes (`too many groups`) ;
  - lier un lien d'un pack dont le groupe a été supprimé (cascade du pack, aucune insertion) ;
  - l'ancien owner devenu analyste ne peut plus révoquer ni transférer ;
  - le nouvel owner retire l'ancien owner (`remove_member`).
- Sessions non planifiées :
  - le créateur revient en solo alors qu'un autre responsable a écrit une review (comportement attendu après US1) ;
  - ajout de parties par un membre qui cite un identifiant d'une session existante.

**Verdict.** Les trois migrations sont OK à appliquer après le go de l'utilisateur. IP1 est à trancher avant la v2.0, car c'est un sujet de transparence et de RGPD. US1 et US2 sont recommandés.

## Revue « Envoyer une review au coach » (10/12) : migration 20261210214500_shared_reviews, et tâches du Planning

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué.

**Rien de bloquant.**

**Vérifié OK**
- **Lecture des reviews partagées.**
  - Le joueur qui l'a envoyée, ou le staff du groupe (`is_group_staff`) tant que ce joueur en est encore membre.
  - Les notes du coach suivent la même règle : la politique relit `shared_reviews` sous sa propre RLS.
  - Les tables n'accordent que `select` ; les tables privées de comptage sont retirées à tous.
- **Partage.**
  - `share_review` exige que l'appelant joue dans le groupe : rôle joueur, owner qui joue aussi, ou roster titulaire, remplaçant ou essai.
  - Les entrées sont validées : regex, longueurs, 300 notes au plus, 64 Ko. Les notes sont reconstruites à partir de leurs seuls champs connus.
- **Tâche complétée.** Ce ne peut être que la propre tâche du joueur : `assignee_id = auth.uid()`, ouverte, du même groupe, jamais une `review_request`. Un index unique sur `task_id` empêche une deuxième review de prendre la même tâche : impossible de compléter la tâche d'un autre.
- **Retrait par le joueur.** `unshare_review` ne touche que ses propres lignes. Elle supprime la review et les notes du coach (cascade), rouvre la tâche et supprime les notifications liées.
- **Notes du coach.** Ajout et modification passent par `shared_review_for_staff` (staff du groupe, joueur encore membre). Chacun ne modifie ou ne supprime que ses propres notes.
- **Limites.**
  - Envois : 10 par heure, 40 par jour, 100 reviews par joueur et par groupe.
  - Notes : 60 par heure et 300 par jour par auteur, 300 par review.
  - Notifications : seulement au premier envoi ou au rattachement d'une tâche ; une seule ligne non lue par review chez le joueur.
- **Fonctions.** Toutes definer, avec `search_path = ''`, exécution retirée à anon. Rollback relançable.
- **YouTube.**
  - Le serveur ne stocke que l'identifiant (exactement 11 caractères `[A-Za-z0-9_-]`), jamais une URL.
  - Le lecteur construit lui-même `https://www.youtube-nocookie.com/embed/<id>` (`youTubeEmbedSrc`, avec `encodeURIComponent`).
  - `useYouTubePlayer` ne lit un `postMessage` que s'il vient de l'origine de l'embed et de la fenêtre de cet iframe.
  - La CSP `frame-src` est limitée à youtube et youtube-nocookie, sur le bureau comme sur le web.
  - Aucun autre hôte n'est possible, et aucun script n'est injecté.
- **Tâches du Planning (Accès).** `planningView.myTasksByDay` n'affiche que `task.assigneeId === myUserId`. C'est un filtre d'affichage (la RLS des tâches est inchangée) : le staff ne voit plus les tâches des autres dans son propre Planning. Conforme à la demande.

**Faible ou information**
- **SR1 : le champ `meta` n'est pas contrôlé en détail.** C'est un objet libre de 2 Ko au plus, affiché chez le coach. Aujourd'hui il est rendu en texte React (pas de `href`, pas de `dangerouslySetInnerHTML`). Il ne faudra jamais en tirer un lien sans le valider.
- **SR2 : l'admin d'un pack lit aussi ces reviews.** `is_group_staff` inclut les analystes, donc l'admin d'un pack resté analyste (IP1) lit aussi les reviews envoyées au coach. Même décision que IP1.
- **SR3 : la confidentialité repose sur l'identifiant.** Une vidéo non répertoriée reste lisible par quiconque connaît son identifiant. Le texte du dialogue d'envoi devrait le rappeler.

**Verdict.** OK à appliquer après le go de l'utilisateur. SR2 est lié à IP1.

## Revue « Fiches matchup » (10/12) : LCU, fenêtre second écran, partage, exports

Relu sans rien corriger, à la demande du Chief. Rien n'est appliqué ni publié.

**Rien de bloquant.**

**Vérifié OK**
- **LCU (`lcuClient.ts`, `lcuRunesCore.ts`).**
  - Uniquement 127.0.0.1, sur le port et avec le mot de passe du lockfile, relus à chaque appel. Le mot de passe ne sort que dans l'en-tête Basic.
  - Ni le mot de passe ni les chemins n'atteignent un log ou le renderer, et aucun `console` n'est ajouté.
  - Corps de réponse borné, délai d'expiration, `rejectUnauthorized: false` limité à 127.0.0.1.
  - Chemins fixes construits dans le module :
    - lecture : session de champ select, pages et inventaire des runes ;
    - suppression : `pages/<int>`, uniquement pour une page « Ascend · … » (`importPlan`) ;
    - écriture : création d'une page dont le corps est revalidé (nom de 25 caractères au plus, 9 perks entiers bornés, styles entiers).
  - Les pages du joueur ne sont jamais touchées (`no-slot`). Limiteur propre : une écriture à la fois, 3 s d'écart.
- **Import automatique.** Désactivé par défaut et réservé à la page enregistrée par le joueur lui-même. Le champ select n'est lu qu'avec l'option active, et seuls les ennemis déjà affichés sont lus.
- **Fenêtre second écran (`matchupLive.ts`).**
  - Fenêtre normale : pas `alwaysOnTop`, pas transparente, pas d'overlay sur le jeu.
  - `contextIsolation`, `sandbox`, pas de `nodeIntegration`.
  - `setWindowOpenHandler` refuse tout, `will-navigate` est bloqué.
  - Preload dédié à 3 appels, et les IPC ne répondent qu'à ce `webContents` (`fromLive`).
  - `choose` est validé par regex. Live Client lu en local (127.0.0.1:2999), toutes les 15 s, et seulement en partie.
- **Partage (20261210230000).**
  - Lecture : membres du groupe tant que le propriétaire en est membre.
  - Écriture : le propriétaire seul, dans un groupe dont il fait partie.
  - Propriétaire et groupe sont figés (déclencheur), 60 fiches au plus par propriétaire et par groupe, 256 Ko par fiche.
  - Déclencheur definer avec `search_path = ''`, aucun droit pour anon, cascade à la suppression du compte.
  - À la lecture, l'app revérifie chaque champ (`matchupShareCore.readSharedRow`).
- **CSV.** `csvCell` met chaque cellule entre guillemets, double les guillemets internes et préfixe d'une apostrophe toute cellule qui commence par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot.
- **PDF.** Fenêtre cachée, sandbox, `javascript: false`, URL `data:`, aucune image, tout le texte échappé.

**Faible ou information**
- **MB1 : aucune limite de fréquence en écriture.** Les fiches partagées n'en ont pas, seulement un plafond de volume (60 × 256 Ko). Un membre peut les réécrire en boucle ; le volume reste borné. Une limite par minute serait plus propre.
- **MB2 : `importPlan` peut écraser une page du joueur.** Il remplace la première page dont le nom commence par « Ascend · ». Une page que le joueur aurait nommée ainsi lui-même serait écrasée. C'est marginal ; un id mémorisé localement serait plus sûr.
- **MB3 : politique Riot, à faire avant la sortie.**
  - Déclarer dans l'enregistrement du Developer Portal les endpoints `lol-champ-select`, `lol-perks` et Live Client.
  - L'import automatique reste un choix du joueur, de sa propre page : c'est conforme à « ne pas retirer de décision de jeu ».
  - Rien n'a encore été testé sur un vrai client.

**Verdict.** OK à appliquer et à livrer après le go de l'utilisateur, une fois MB3 (déclaration à Riot) faite.

## Revue relais du lecteur YouTube (10/12) : bloquant v2.0 « Error 153 »

Relu sans rien corriger, à la demande de la session « Envoyer une review au coach ». Rien n'est commité.

**OK, rien de bloquant.**

**Vérifié**
- **Portée de l'interception.** `protocol.handle('http')` n'est posé que pour le renderer packagé (pas de `ELECTRON_RENDERER_URL`).
  - L'hôte exact `ascend-player.localhost`, sans port, en GET sur `/embed/yt`, reçoit la page.
  - Le reste de cet hôte répond 404.
  - Tout autre http repasse par `net.fetch` avec `bypassCustomProtocolHandlers`, et https n'est jamais touché.
  - Le trafic réel de l'app ne passe pas par là : https côté renderer, et https Node pour le LCU et le Live Client. Le passage ne donne au renderer aucun accès nouveau, puisque sa CSP (`connect-src`, `frame-src`) filtre avant le handler.
- **La page.**
  - CSP `default-src 'none'`, script par hash seulement, `frame-src` limité à youtube-nocookie, `base-uri` et `form-action` à `'none'`, ainsi que nosniff, no-store et referrer-policy.
  - L'id est revérifié (11 caractères). `start` et `end` sont des entiers de 1 à 86 400 ; `autoplay`, `mute` et `api` sont des drapeaux.
  - `origin` vaut l'origine de la page.
- **Côté renderer.**
  - `appEmbedUrl` ne réécrit que sous file://, et seulement les URL https d'un hôte YouTube en `/embed/<11>`.
  - `useYouTubePlayer` vérifie à la fois l'origine (`playerOriginOf`) et la source (`contentWindow` de l'iframe).
  - CSP `frame-src` : uniquement l'hôte du relais en plus.
- **Cible « * » (YouTube → parent) : acceptable.**
  - Ne passent que les messages de l'iframe YouTube, à l'origine youtube-nocookie.
  - Ils portent l'état du lecteur (temps, état, et dans `infoDelivery` l'id et le titre de la vidéo).
  - Le destinataire est forcément la page qui encadre le relais, qui a elle-même fourni l'id.
- **Origine `null` acceptée (parent → YouTube) : acceptable.** Uniquement depuis `window.parent`, une chaîne de 4 Ko au plus, et seulement `listening`, `seekTo`, `pauseVideo` ou `playVideo`. Même un parent étranger ne pourrait que piloter la lecture de la vidéo qu'il a lui-même chargée.

**Faible ou information**
- **YR1 : un POST http avec corps pourrait échouer.** Le passage par `net.fetch(request)` d'une requête http avec un corps en flux peut demander `duplex: 'half'`. C'est un point de fonctionnement, non de sécurité ; il n'y a pas de trafic http connu en production.
- **YR2 : la page peut être encadrée par n'importe quel contenu de l'app.** Elle n'a pas de `frame-ancestors` (file:// n'est pas exprimable). Elle ne porte aucune donnée sensible, donc c'est acceptable.
- **YR3 : les sous-domaines de `.localhost` vont vers le loopback.** Une requête http vers `x.ascend-player.localhost` ou `*.localhost` repasse par `net.fetch` vers le loopback local. La CSP du renderer l'empêche déjà. Il faudrait la garder ainsi : ne jamais ajouter `http://*.localhost` à `connect-src`.

**Verdict.** OK à livrer avec la v2.0.

## Revue « Affichage des inputs clavier/souris » (10/12) : hook, verrou du chat, surveillance du focus, fichier annexe

Relu sans rien corriger, à la demande de la session « Inputs ». Rien n'est commité.

**Rien de bloquant.** La conception est sobre : écoute seule, désactivée par défaut, active seulement pendant une partie enregistrée, données locales.

**Vérifié OK**
- **Hook.**
  - `uiohook-napi` est chargé à la demande, uniquement si l'option est active.
  - Il démarre à `onGameStart` et s'arrête en premier dans `onGameRawEnd` et `before-quit`. Le compteur de génération empêche un démarrage tardif.
  - `removeAllListeners` est appelé à l'arrêt.
  - Il n'injecte, ne bloque et ne modifie aucune entrée, et ne lit aucune position de souris.
  - Les codes inconnus sont ignorés. Le log ne compte que des événements, jamais des touches.
- **Focus.**
  - La session démarre « non focus » (`focused = false`) : rien n'est gardé tant que le watcher n'a pas vu « League of Legends » au premier plan.
  - Perte du focus, arrêt ou erreur du watcher : toutes les touches sont relâchées et plus rien n'est gardé.
- **Watcher PowerShell.**
  - Script fixe passé sur stdin (pas de fichier, pas d'`-EncodedCommand`). Seule valeur injectée : le pid, un entier borné.
  - Deux lectures user32, `Get-Process` pour le nom.
  - Il s'arrête quand Ascend disparaît, il est tué à l'arrêt, et un seul tourne à la fois.
- **Chat.** `ChatGate` jette tout, souris comprise, entre Entrée (ou Maj+Entrée) et Entrée ou Échap, sans garder la touche Entrée elle-même.
- **Fichier annexe.**
  - `.inputs.json` est local, à côté de la vidéo, et supprimé avec elle. Il n'est jamais envoyé.
  - Il n'est lu que par l'id d'un enregistrement (le chemin vient de la base, pas du renderer), dans la limite de 8 Mo, puis revalidé par `decodeInputTrack`.
  - Les préférences d'overlay sont validées par zod.

**À corriger ou à trancher**
- **IN1 (moyen, réputation) : la signature ressemble à celle d'un keylogger.**
  - Un hook clavier bas niveau, plus un PowerShell caché qui fait `Add-Type` de `GetForegroundWindow`, le tout dans une app non signée (signature de code reportée) : c'est le schéma qu'utilisent les heuristiques antivirus (Defender, EDR) pour repérer les keyloggers.
  - Risque : l'app mise en quarantaine ou signalée chez certains joueurs, ce qui coûte de la confiance.
  - Pistes :
    - lire le premier plan sans PowerShell (appel natif via le module, ou un petit binaire signé) ;
    - au minimum, tester la build packagée avec Defender et VirusTotal avant de l'activer pour tous ;
    - un texte clair dans le réglage (« écoute seule, pendant tes parties, local »).
- **IN2 (faible) : jusqu'à 250 ms de frappe dans une autre fenêtre peuvent être gardées.**
  - Après un alt-tab, le focus n'est vu qu'au tick suivant : jusqu'à 250 ms de touches tapées dans une autre fenêtre (un début de mot de passe, par exemple) restent comptées comme jeu.
  - Correctif simple : quand le watcher signale la perte du focus, retirer de la piste les événements des 250 dernières millisecondes (la piste est en mémoire jusqu'à la fin).
- **IN3 (faible) : le chat peut se désynchroniser.**
  - Le chat peut s'ouvrir autrement que par Entrée, par exemple d'un clic dans la zone de chat, ou en revenant d'un alt-tab avec le chat déjà ouvert. Les lettres du message seraient alors enregistrées, et on pourrait reconstituer le texte depuis la piste locale.
  - Piste : jeter les touches alphanumériques et la barre d'espace tapées en rafale (au-delà d'environ 6 lettres de suite sans touche de sort) ; ou ne garder, des lettres, que les touches de la disposition de l'overlay (sorts, objets, caméra).
- **Info.**
  - Riot et Vanguard : un hook en écoute seule, comme Discord ou OBS input-overlay, rien d'affiché en jeu, aucune lecture de mémoire. C'est conforme aux règles générales.
  - La build packagée reste à vérifier : `asarUnpack` et le prebuild.

**Verdict.** OK pour la v2.0 en option désactivée par défaut. IN1 est à vérifier sur la build packagée (Defender et VirusTotal) avant de la mettre en avant. IN2 et IN3 sont recommandés.
- **Recontrôle (10/12).**
  - **IN2 : corrigé.** À la perte du focus, `dropSince(maintenant − 350 ms)` est appliqué, puis `releaseAll`.
  - **IN3 : corrigé.**
    - Seules les touches de l'overlay (preset ou réglage du joueur au départ) et les modificateurs sont gardées.
    - Un détecteur de frappe se déclenche à partir de 6 lettres ou espaces, chacune à 300 ms au plus de la précédente, avec au moins 3 lettres distinctes hors QWERDF. Il efface la rafale et ignore la suite.
    - Les relâchements orphelins sont ignorés par le builder.
    - Reste : quelques lettres de l'overlay tapées sous le seuil, ce qui est acceptable.
  - **IN1 : en partie fait.**
    - Le texte du réglage est clarifié.
    - Le scan Defender et VirusTotal de la build packagée reste à faire, avec l'accord de l'utilisateur pour VirusTotal, car l'envoi est public. À faire avant de mettre l'option en avant.

### 10/12 — Revue « Replays .rofl d'équipe » (migration 20261210234500_team_session_rofls, non appliquée)

**Verdict : OK pour la v2.0 derrière un réglage désactivé par défaut, après RF1, RF2 et RF3. RF4 avant d'activer le réglage pour tous.**
Fichiers revus : `supabase/migrations/20261210234500_team_session_rofls.sql`, `electron/main/teamRofl.ts`, `electron/main/teamRoflCore.ts`,
`electron/main/replayWatch.ts` (launchReplay), `src/components/TeamSession/SessionReplays.tsx`, `docs/prod/RAPPORT_ROFL_EQUIPE_10-12.md`.

- **RF1 (moyen) : un ancien membre garde l'accès.** Les branches « responsable de la session » (`auth.uid() = any(s.responsible_user_ids)`) et
  « téléverseur » (`uploaded_by = auth.uid()`) de `can_read_team_rofl_object`, ainsi que la branche responsable de `can_store_team_rofl`,
  ne vérifient pas que l'appelant est encore membre du groupe. Quitter le groupe ne vide pas `responsible_user_ids` : il peut encore
  télécharger les replays de ses anciennes sessions et en téléverser. **Correctif :** ajouter `private.group_role(group_id) is not null` à ces
  branches (lecture, écriture de la ligne, écriture de l'objet). La suppression par le téléverseur peut rester sans condition.
- **RF2 (moyen) : la réécriture des puuid est à retirer.** Elle ne sert à rien : les puuid des 10 joueurs sont déjà dans
  `team_session_games.match_json`, lisible par tout le groupe, et les Riot ID (noms en jeu) restent dans `statsJson`, donc le fichier
  n'est pas anonymisé. Et elle coûte : on modifie un fichier de données du jeu (les conditions de Riot interdisent de modifier les fichiers
  du jeu ; aucune règle publiée ne couvre le .rofl, on ne prend pas ce risque), et le client peut refuser le fichier réécrit (non testé,
  et alors tout le partage tombe). **Correctif :** téléverser le fichier d'origine, sans modification ; garder taille, SHA-256 et contrôles.
  Ma recommandation M1 du 03/12 visait le stockage hors du groupe ; elle ne s'applique pas à un bucket privé limité au groupe.
- **RF3 (moyen) : le téléchargement automatique est activé par défaut** (`getAutoDownload` : `row?.value !== 'false'`). Il consomme le quota
  Riot du responsable (8 par heure) et envoie ses fichiers sans qu'il l'ait choisi. **Correctif :** désactivé par défaut, avec une phrase
  qui dit ce qui part et qui le voit.
- **RF4 (moyen) : la purge dépend des apps.** Rien côté serveur ne garantit les 30 jours : si personne d'autorisé n'ouvre l'app, les fichiers
  restent. Si le groupe est supprimé, les lignes partent en cascade mais les fichiers restent, et plus personne ne peut les effacer
  (`can_manage_session` d'un groupe disparu est faux). **Correctif :** une purge serveur planifiée (Edge Function appelée par pg_cron,
  API Storage) des objets de plus de 30 jours et des orphelins. À faire avant que la politique de confidentialité promette 30 jours.
- **RF5 (bas) : le plafond de 40 n'est pas atomique.** Deux insertions simultanées passent le `count(*) < 40`. Borné par la taille du bucket.
  Correctif possible : `pg_advisory_xact_lock` sur le groupe dans un trigger d'insertion.
- **RF6 (bas) : bloc d'exception par ligne.** `team_rofl_of_path` attrape l'échec du cast uuid dans un bloc `exception`, évalué pour chaque
  objet du bucket listé (une sous-transaction par ligne). Remplacer par une regex uuid stricte (8-4-4-4-12) et retirer le bloc.
- **Contrôles avant lecture : OK.** Taille (égale à la ligne, plafond 60 Mo, bucket à 60 Mo), SHA-256 de la ligne, en-tête, version, puis
  10 champions et durée à 3 s quand `match_json` existe. Le nom de fichier vient de la regex du match id (`PLATEFORME-chiffres.rofl`), jamais du
  serveur ni du renderer ; copie privée dans `userData/team-rofls`, contrôle avant copie, `COPYFILE_EXCL`, contrôle de la copie, suppression
  si échec, copie privée effacée. Réserve acceptée : `match_json` est modifiable par tout membre et le contrôle champions/durée saute pour une
  custom sans `match_json` ; le hash lie quand même le fichier à la ligne du responsable. Lancement : LCU watch ou exécutable du jeu issu de
  la liste d'installation de Riot, jamais d'un chemin fourni. OK.
- **Bucket : OK sur le reste.** Privé, 60 Mo, chemin canonique en minuscules vérifié, objet écrit seulement pour une ligne du téléverseur,
  jamais écrasé (pas de politique update), lecture limitée au staff, aux responsables et au téléverseur (sous RF1). La table est lisible par
  tous les membres, métadonnées seulement : acceptable. Avant d'appliquer : vérifier que la limite globale de taille de fichier du projet
  Supabase est au moins 60 Mo.
- **Enregistrement de l'écran entier.** Le consentement est celui du coach, sur son propre écran, et le texte le dit (« tout l'écran est
  filmé avec ton micro »). L'enregistrement reste local (`recordingLocalPath`). Deux manques : (1) le seul indicateur est la barre REC dans
  Ascend, cachée sous le replay pendant tout l'enregistrement ; ajouter un indicateur visible au-dessus (icône de la barre des tâches rouge
  ou petite pastille REC toujours au premier plan, exclue de la capture) ; (2) les notifications (Discord, Windows) et toute fenêtre ouverte
  sur cet écran sont filmées : ajouter au texte du choix « active Ne pas déranger de Windows avant de lancer ». À vérifier : si l'audio du
  bureau est capté, la voix des joueurs dans un appel Discord l'est aussi ; dans ce cas, le dire ou se limiter au micro.
- **Politique de confidentialité : oui, une ligne.** Les replays des parties de session d'équipe sont stockés sur nos serveurs au plus
  30 jours (supprimés plus tôt au patch suivant), visibles des responsables de session, des coachs assistants et des responsables de la
  session ; ils contiennent les noms en jeu des 10 joueurs de la partie, adversaires compris. L'enregistrement de la review reste sur le PC
  du coach.

## IN1 clos (10/12) : VirusTotal sur l'installeur v2.0

`Ascend-Setup-2.0.0-beta.1.exe` (SHA-256 `7eef8ce0e8633cb245451c4d3442a53db619294e625ce815d4edf9b07db2ca32`, celui publié sur GitHub) envoyé par l'utilisateur le 10/12 : **0 / 60**, aucun éditeur ne le signale (Microsoft, BitDefender, ESET, Kaspersky… « Undetected »). L'affichage des inputs (uiohook-napi) ne déclenche pas d'heuristique keylogger sur l'installeur. Reste : un test réel avec Defender actif à la première activation.

### 11/12 — Revue lien d'invitation de groupe, compte DevAdmin et correctifs d'inscription (migrations 20261211100000 et 20261211100100, non appliquées)

**Verdict : lien de groupe BLOQUÉ par GI1 ; DevAdmin OK après DA1 et DA2 ; correctif d'inscription OK.**
Fichiers revus : les deux migrations et leurs rollbacks, `supabase/functions/redeem-invite-link/index.ts`, les Edge Functions
qui écrivent avec la clé service (verify-member-puuid, resolve-guest-puuid, team-report, team-calendar-ics, web-handoff, delete-account),
`electron/main/cloud/devadmin.ts`, `electron/main/cloud/supabase.ts`, `src/lib/devadminCore.ts`, `src/lib/accessCore.ts` (sendSignInCode, otpLength).

**Lien d'invitation de groupe**
- **OK :** jeton de 256 bits (`gen_random_bytes(32)`), seul son sha256 est stocké, montré une fois. Les 10 places sont prises sous le verrou
  de la ligne du groupe (`for update`, puis comptage) : pas de dépassement en concurrence. La révocation vide le hash, effet immédiat ;
  un nouveau lien remplace l'ancien ; expiration de 1 à 30 jours ; 5 régénérations par jour. Les places restent prises quand un membre part
  ou supprime son compte (pas de recyclage). Tables sans politique, tout passe par des fonctions definer ; `search_path = ''` partout.
- **GI1 (élevé, bloquant) : le lien contourne la bêta fermée en chaîne.** N'importe quel compte peut créer 10 groupes (`create_group`), donc
  10 liens de 10 places : 100 comptes sans code d'accès. Et chaque compte créé par un lien peut refaire pareil : la croissance n'a pas de
  limite. **Correctif :** ne permettre `create_group_invite_link` qu'aux groupes dont le propriétaire est entré par la porte bêta (code
  d'accès, lien unique ou admin), par exemple un drapeau `private.beta_access(user_id)` posé par redeem-invite et redeem-invite-link
  (lien unique) mais pas par un lien de groupe ; en plus, un plafond global de places de lien de groupe par jour.
- **GI2 (moyen) : aucune preuve que l'adresse e-mail appartient à la personne.** `createUser(..., email_confirm: true)` : avec un lien qui
  circule (Discord), quelqu'un peut prendre l'adresse d'un autre et lui bloquer l'inscription. C'était acceptable pour un lien à usage
  unique remis à une personne ; ça l'est moins pour 10 places. **Correctif :** pour un lien de groupe, créer le compte non confirmé et
  envoyer le code par e-mail ; la place n'est liée qu'après la confirmation (ou libérée au bout de 24 h).
- **GI3 (bas) : une place peut rester bloquée.** Une place réservée (`user_id` null) n'est rendue que si la fonction arrive à
  `release_group_invite_link` ; si elle plante entre les deux, la place est perdue pour toujours. Ne compter que les places liées ou réservées
  depuis moins de 10 minutes. Au passage, `group_invite_link_info` ne compte que les places liées, alors que le plafond compte aussi les
  réservées : l'écran peut afficher 9/10 sur un lien plein.

**Compte DevAdmin**
- **OK :** la porte est `public.app_admins` (aucune politique d'écriture, ajout à la main par le propriétaire du projet). La vue ne répond que
  dans une transaction en lecture seule (GET et HEAD de PostgREST) ; dans une transaction en écriture, l'admin n'est membre de rien. Le
  trigger par instruction `devadmin_guard` refuse toute écriture faite avec son jeton sur le schéma public pendant que la vue est ouverte,
  fonctions definer comprises, donc aucune notification. Les Edge Functions qui écrivent avec la clé service vérifient l'appelant dans
  `group_members` directement : l'admin n'y est pas, elles refusent. Le seul `net.http_post` est la purge des replays (cron). L'accès est
  journalisé (admin, groupe, rôle, heure), lisible par l'admin seul ; la vue expire au bout de 2 h. Les lectures qui passent par
  `group_members` directement donnent moins à l'admin, jamais plus. Verrou réseau dans l'app en plus : seuls GET, le rafraîchissement du
  jeton et l'ouverture et la fermeture de la vue partent.
- **DA1 (élevé, RGPD art. 9) : l'admin lit le bien-être.** La branche DevAdmin de `can_read_wellbeing` donne aux vues coach et analyste les
  check-ins partagés. Le joueur a consenti à un partage avec le staff de son groupe, pas avec l'éditeur d'Ascend. **Correctif :** retirer cette
  branche (la vue montre alors l'écran « non partagé »), et tester le bien-être sur un groupe de test avec des données factices.
- **DA2 (moyen) : un seul compte lit tous les groupes, et rien n'exige une double authentification.** Exiger `auth.jwt() ->> 'aal' = 'aal2'`
  dans `devadmin_open`, `devadmin_view` et `devadmin_groups` (MFA TOTP sur le compte admin).
- **DA3 (moyen, à vérifier avant d'appliquer) : le trigger sur `storage.objects`.** Sur Supabase, le rôle des migrations n'est plus
  propriétaire de `storage.objects` : `create trigger` peut y être refusé et faire échouer toute la migration au moment de
  `devadmin_guard_all()`. Tester sur une branche Supabase, pas seulement dans PGlite. Si c'est refusé, les politiques du stockage refusent
  déjà l'écriture à l'admin, qui n'est membre de rien en écriture.
- **DA4 (bas) : les tables créées plus tard n'ont pas le trigger** tant que personne n'appelle `devadmin_guard_all()`. Ajouter un test
  (PGlite ou CI) qui échoue si une table du schéma public n'a pas `devadmin_guard`.
- **DA5 (bas) : ce qui ne passe pas par Supabase.** Webhooks Discord, envoi YouTube, proxy Riot : seul le verrou des boutons de l'app les
  arrête. Ce sont les comptes de l'admin lui-même, pas ceux du groupe : acceptable. Les jetons que le staff peut lire (lien de calendrier
  ICS, partages de rapport) sont aussi lisibles dans la vue : à savoir.
- **Politique de confidentialité :** une ligne qui dit que l'éditeur peut consulter un groupe pour le support et les tests, en lecture seule,
  avec un journal des accès ; préciser la durée de conservation du journal (par exemple 12 mois) et ajouter cette purge.

**Inscription et code e-mail : OK.** Quand le code d'accès est refusé (déjà consommé), l'app demande le code de connexion
(`signInWithOtp`, `shouldCreateUser: false`). Sans compte, la réponse reste « il faut une invitation », comme une connexion ordinaire : rien
de plus n'est révélé, et le code d'accès n'est pas consommé deux fois. La longueur du code vient de `VITE_OTP_LENGTH`, l'app accepte de 6 à
10 chiffres, et le serveur vérifie.
- **Recontrôle (11/12) des six points.** GI1 corrigé : `private.beta_access` (comptes existants, code d'accès via redeem-invite, lien unique,
  admin) ; un lien de groupe exige que l'appelant ET le propriétaire y soient ; un compte venu d'un lien de groupe n'y est jamais ; plafond
  global de 50 places par 24 h sous verrou consultatif. GI2 corrigé : compte créé non confirmé, code e-mail envoyé, place liée par un
  trigger sur `auth.users` à la confirmation, dans les 24 h. GI3 corrigé : place réservée 10 min, en attente 24 h, places mortes effacées
  sous verrou ; l'écran montre liées et en attente. DA1 corrigé : aucune branche DevAdmin dans `can_read_wellbeing`, et les alertes de
  bien-être passent par `wellbeing_staff_recipients` (lit `group_members`), donc rien non plus par là. DA2 corrigé : `aal2` exigé dans
  `devadmin_view`, `devadmin_groups` et `devadmin_open`.
  **DA3 non traité :** le `create trigger` sur `storage.objects` est inchangé et n'a été testé que dans PGlite. S'il est refusé, la migration
  échoue en entier (proprement, rien n'est appliqué). Avant le go : la passer sur une branche Supabase, ou entourer ce bloc d'un
  `exception when insufficient_privilege` qui le saute (les politiques du stockage refusent déjà l'écriture à l'admin).
  **Reste GI2 (moyen, non bloquant) :** un compte qui confirme après 24 h existe sans groupe et sans `beta_access` : c'est un compte solo
  hors bêta, jusqu'à 50 par jour. À suivre : supprimer les comptes non confirmés d'un lien de groupe après 24 h.
- **DA3, précision (11/12).** En prod, `postgres` a le privilège TRIGGER sur `storage.objects` (propriétaire `supabase_storage_admin`) : le
  `create trigger` passe. Mais `drop trigger` exige d'être propriétaire de la table : une fois le trigger posé, la ré-exécution de la
  migration et le rollback (`20261211100100_rollback.sql`, ligne 13) échouent, et le trigger resterait. Correctif demandé : attraper
  `insufficient_privilege` autour du drop comme du create, ne créer que si `pg_trigger` ne l'a pas, et dans le rollback garder
  `private.devadmin_guard` en fonction vide si le drop est refusé.

### 11/12 — Revue « Labo d'équipe : tout le roster » (migration 20261211120000_team_lab_peer_detection, non appliquée)

**Verdict : GO pour la beta.2 après TL1 ; TL2 à TL4 conseillés, non bloquants.**
Fichiers revus : la migration et son rollback, `20261205230000_team_mistake_lab.sql` (team_lab_players, contraintes de team_lab_mistakes),
`docs/notes/BROUILLON_CONFIDENTIALITE_LABO_EQUIPE_11-12.md`, le texte du réglage (fr.json `peerTitle` / `peerHint`).

- **OK :** l'expéditeur doit être membre, titulaire ou remplaçant avec un puuid vérifié, et partager ses reviews. La cible est un AUTRE
  joueur du roster avec un compte (`team_lab_players` ne donne pas d'user_id aux invités ; joueurs à l'essai, staff et non-membres exclus),
  qui partage ses reviews et n'a pas refusé. Le puuid de la partie est un puuid vérifié de la cible, parmi les 5 alliés, avec un puuid de
  l'expéditeur dans le même camp et 5 joueurs du roster. Lignes forcées en auto-détectées et sans vidéo. La ligne du joueur gagne toujours :
  son envoi remplace la copie d'un coéquipier, et la copie d'un coéquipier n'écrase que la sienne (`on conflict ... where submitted_by =
  v_uid`, verrou de ligne : pas de course). Le refus efface les détections (les erreurs suivent par cascade) et les verdicts, et bloque les
  envois suivants. Verdicts et refus : lecture du seul intéressé, aucune écriture directe, correction réservée à la cible sur une ligne
  détectée. Départ du groupe : les copies envoyées par le partant sont effacées. `search_path = ''` partout ; tables sans droit d'écriture ;
  rollback correct (efface les copies, rend les deux fonctions d'origine).
- **TL1 (moyen, à corriger avant la beta.2) : texte libre au nom d'un autre.** `tag_label` (60 caractères) et `tag_category` viennent de
  l'expéditeur et s'affichent sous le nom de la cible, pour tout le roster et le staff. Un coéquipier peut y écrire n'importe quoi.
  **Correctif :** pour une copie de coéquipier, n'accepter que les slugs connus du catalogue des détecteurs et prendre libellé et
  catégorie côté serveur (table de référence), ou les ignorer et laisser l'app les afficher à partir du slug.
- **TL2 (bas) : course avec le refus.** Un envoi qui a passé `team_lab_peer_target_ok` avant que le refus soit validé écrit après
  l'effacement : une détection survit au refus. **Correctif :** `pg_advisory_xact_lock` sur la cible dans les deux fonctions (envoi et
  refus), ou revérifier le refus juste avant l'insertion.
- **TL3 (bas, préexistant) :** « vérifié » prouve que le Riot ID existe, pas qu'il appartient au membre (B1). Un membre qui a déclaré le
  Riot ID d'un autre joueur de la partie peut passer le contrôle « l'expéditeur a joué ». C'est le modèle de confiance du Labo, borné par la
  règle des 5 joueurs du roster et par le droit de retrait de la cible.
- **TL4 (bas) : pas de limite dans le temps.** Seuls des plafonds de volume (200 lignes par envoi, 15 000 par expéditeur, 50 000 par
  groupe). Acceptable ; une limite d'envois par heure et par expéditeur serait plus propre. Au passage, l'erreur `TARGET_OPTED_OUT` dit à
  l'expéditeur que ce coéquipier a refusé : la fondre dans un code unique (`detect` dans le roster mêle déjà refus, consentement et roster).
- **Brouillon de confidentialité : OK sur le fond.** Base 6.1.f avec opposition immédiate et effaçante, ce qui va avec « activé par
  défaut, peut refuser ». À ajouter : « une erreur détectée par un coéquipier est marquée comme telle dans le Labo ». À corriger aussi : la
  ligne actuelle du § 5 « jamais vos reviews personnelles » ne tient plus pour le Labo, il faut la nuancer.

### 11/12 — Revue avant beta.2 : lien d'équipe admin (20261211100000 refaite, 100200/100300), rôles de pool partagés (20261211130000), purge des tentatives d'invitation (20261211140000/140100) — non appliquées

**Verdict : GO pour la beta.2 sur les trois, avec TA1 traité côté usage avant le premier lien remis à une équipe inconnue.**

**Lien d'équipe admin**
- **OK :** création réservée à un admin avec une session `aal2` (`team_link_admin_ok`), groupe neuf et vide, l'admin n'y est jamais
  membre, 10 liens par admin et par 24 h ; l'ancien lien fait par le propriétaire est supprimé. Jeton de 256 bits, seul le sha256 est
  stocké. Plafonds (7 joueurs dont 5 titulaires, 3 staff) comptés par rôle sous le verrou de la ligne du lien ; plafond global de 50 places
  par 24 h sous verrou consultatif : pas de dépassement en concurrence. Liaison seulement à la confirmation de l'e-mail, dans les 24 h,
  sous le même verrou ; le passage de propriété automatique lit le propriétaire APRÈS le verrou, donc deux confirmations simultanées se
  suivent. Le passage s'arrête dès qu'un propriétaire transmet à la main (`auto_owner`). Chaîne GI1 fermée : un compte venu d'un lien n'a
  pas de `beta_access` et seuls les admins font des liens. `/invite` n'apprend que les rôles complets. Purge des comptes non confirmés :
  plus de 24 h, sans accès bêta, sans groupe, jamais un admin ; désactivée jusqu'à `_on`.
- **TA1 (moyen) : la propriété se prend en se déclarant coach.** Quiconque tient le lien choisit « coach » ; le premier coach confirmé
  devient propriétaire, et un coach arrivé plus tard ne le remplace pas. Avant l'arrivée d'un coach, le propriétaire provisoire peut aussi
  transmettre à la main à un complice : le passage automatique s'arrête et le vrai coach ne devient jamais propriétaire. Ce qui borne le
  risque : seul un admin fait le lien, il est révocable, il expire en 30 jours au plus, il y a 3 places staff. Ce qui manque : l'admin ne voit
  ni les noms ni le propriétaire (`admin_team_links` ne donne que des nombres), et n'a aucun moyen de reprendre la main (la vue DevAdmin est
  en lecture seule). **À faire :** (1) en usage, envoyer le lien au seul contact connu de l'équipe, avec une durée courte (3 à 7 jours) ;
  (2) ajouter le nom affiché du propriétaire et des inscrits à `admin_team_links` ; (3) une fonction admin `aal2`, journalisée, qui
  désigne le propriétaire ou retire une place d'une équipe faite par lien.
- **TA2 (bas) :** un compte qui confirme entre la 24e heure et la purge suivante (tous les jours à 04:20) existe sans groupe et sans accès
  bêta. La fenêtre peut aller jusqu'à 24 h de plus. Passer la purge à l'heure, ou refuser dans l'app un compte sans `beta_access` ni groupe.
- **TA3 (bas, produit) :** une place prise reste prise quand le membre quitte l'équipe : l'équipe ne peut plus se compléter par le lien.
  Pas un problème de sécurité ; à décider.

**Rôles de pool partagés (20261211130000) : OK.** Écriture seulement par `set_group_pool_roles`, staff vérifié sur la ligne de membre
elle-même (la vue DevAdmin ne l'élargit pas), clé de joueur et voies contrôlées par regex et liste fermée, 300 lignes par groupe, lecture par
les membres du groupe, aucune écriture directe, `search_path = ''`. Le plafond de 300 n'est pas sous verrou : sans gravité.

**Purge des tentatives d'invitation à 30 jours (20261211140000/140100) : OK.** Interrupteur STABLE, désactivé jusqu'à `_on`, index
sur `created_at`, rien n'est exposé. Les limites de débit lisent la dernière heure : non touchées.

### 11/12 — Revue onglet DevAdmin « Demandes d'accès » (migration 20261211150000, non appliquée)

**Verdict : OK, deux petits correctifs conseillés (AR1, AR2), rien de bloquant. Politique de confidentialité : pas de changement.**
Fichiers revus : la migration et son rollback, `create_access_invite_link` (20261202170000), `private.devadmin_guard_all` (20261211100100),
`cloudflare/discord-bot/src/accessRequests.ts`, `private.purge_access_requests`, `electron/main/ipc/cloud.ipc.ts` (l. 142-146),
`src/pages/DevAdmin/AccessRequestsTab.tsx`.

- **OK :** les trois fonctions definer passent d'abord par `team_link_admin_ok()` (admin de l'app en `aal2`) ; la table reste fermée (RLS, aucun
  droit pour anon ni authenticated) ; statut contrôlé par une liste fermée ; « Inviter » verrouille la ligne, écrit le statut AVANT de créer le
  lien (une vue « essai à blanc » est refusée par `devadmin_guard` avant qu'un jeton existe) et tout part dans la même transaction (un échec
  annule aussi le statut). Le jeton n'est rendu qu'une fois, seul le sha256 est stocké. IPC validés par zod ; le contact s'affiche en texte et
  se copie, aucun lien cliquable ni HTML. `search_path = ''` partout. La relance de `devadmin_guard_all()` est sûre depuis le correctif DA3
  (création seulement si le trigger manque, jamais de drop sur `storage.objects`).
- **AR1 (bas) : « Inviter à nouveau » laisse l'ancien lien valable.** Une demande peut donc produire plusieurs comptes. Correctif : garder
  `invite_link_id` sur la demande et révoquer l'ancien lien s'il n'a pas servi avant d'en créer un nouveau.
- **AR2 (bas, préexistant) : `create_access_invite_link` et `create_access_invite` (Paramètres) n'exigent pas `aal2`.** Le mot de passe
  admin seul suffit à ouvrir la bêta par ce chemin, ce qui contourne la double authentification exigée ici. Correctif : la même garde
  `aal2` dans ces deux fonctions.
- **AR3 (bas) : la note du lien contient le Riot ID** (`'Demande ' || riot_id`) et vit avec le lien, au-delà de la purge des demandes à 180 jours.
  Mettre plutôt l'id de la demande dans la note.
- **Points de la session :** (1) le rollback efface `handled_at` et `handled_by` : acceptable pour un retour arrière d'urgence ; on peut aussi
  garder les colonnes, qui ne gênent rien. (4) Le post Discord ne contient que Riot ID, région, rôle et id (Cyber M2), sans contact, et la
  durée de 175 jours est déjà prévue : acceptable ; le supprimer plus tôt pour un statut « spam » serait un plus.
- **Confidentialité :** `handled_by` est l'id de l'admin lui-même, une donnée interne ; rien de neuf sur la personne qui demande (même
  finalité, même durée de 180 jours). Aucune ligne à ajouter.

### 12/12 — Revue lot 1 des structures : limites de groupe côté serveur (20261212100000 group_caps, 20261212100100 team_link_caps_v2, non appliquées)

**Verdict : OK après GC1 ; GC2 à GC4 conseillés, non bloquants.**

- **OK :** un seul garde (`private.group_caps_guard`) en BEFORE sur `group_members` et `group_guest_players`, nommé pour passer après les
  triggers de synchronisation des rôles, donc tous les chemins sont couverts (code de groupe, rôles, invités, fusion, essais, transfert, lien).
  Il verrouille la ligne du groupe (`for no key update`, qui n'entre pas en conflit avec le `key share` des clés étrangères : pas d'interblocage),
  puis compte avec un instantané pris après le verrou (fonction plpgsql volatile, READ COMMITTED) : deux ajouts simultanés ne prennent pas tous
  les deux la dernière place. Ordre des verrous cohérent partout (ligne du lien puis ligne du groupe). Le refus n'a lieu que si le quota
  dépasse ET augmente : un groupe déjà au-delà est gelé, jamais cassé. `group_caps_status` : membres seulement, des nombres sans nom.
  `search_path = ''` partout.
- **Écarts signalés :** (b) la confirmation n'échoue jamais : le bloc attrape `GROUP_FULL` (P0001) dans une sous-transaction qui annule aussi
  la rétrogradation de l'ancien owner, puis libère la place : correct (voir GC3). (c) promouvoir le nouvel owner avant de rétrograder
  l'ancien est sûr, la règle d'un seul owner est différée au commit. (e) le verrou est juste ; PGlite n'a qu'une connexion, donc faire
  un essai à deux sessions sur une branche Supabase avant la mise en prod (non bloquant).
- **GC1 (bas-moyen, à corriger) : `admin_team_link_set_owner` réécrit les rôles à partir de `team_link_picked`, avec « sub » par défaut.**
  Un membre venu par un code de groupe (aucun rôle choisi sur le lien) perd ses vrais rôles : un coach devient « sub », en nouvel ou en
  ancien owner, et le passage peut buter sur `GROUP_FULL` (subs). Partir des rôles actuels : ajouter ou retirer 'owner', garder le reste.
- **GC2 (bas) : contourner le plafond par le puuid, avec (a) et (d).** Un invité qui porte le puuid vérifié d'un membre n'est pas compté, et
  un changement de puuid n'est jamais contrôlé. Le staff peut donc ajouter un invité compté, lui donner le puuid d'un membre (il sort du
  compte), puis en ajouter un autre. Ce n'est qu'une limite produit du groupe, sans accès aux données d'autrui. Correctif : sur
  `group_guest_players`, contrôler aussi un changement de `puuid`, `puuid_status` ou `merge_candidate_user_id` (même règle : refus
  seulement si le compte augmente), et ne fondre un invité dans un membre que si le puuid de l'invité est lui aussi vérifié.
- **GC3 (bas) :** un compte confirmé sans groupe (cas b) n'a ni groupe ni accès bêta, et la purge ne prend que les comptes NON confirmés.
  C'est le même reste que TA2 : le faire entrer dans la purge, ou limiter dans l'app un compte sans `beta_access` ni groupe.
- **GC4 (bas, vient de 20261211100000) : `admin_team_link_set_owner` efface `request.jwt.claims` le temps des écritures.** `auth.uid()`
  vaut donc null pendant ces mises à jour : les triggers qui lisent l'auteur ne le voient plus, et `devadmin_guard` serait sauté sur ces
  instructions (ici, les écritures faites avant sur des tables publiques le déclenchent quand même, donc rien d'exploitable). C'est fragile
  à la prochaine modification : préférer un drapeau local (`set_config('app.owner_handover', 'on', true)`) lu par le trigger concerné.
- **Produit :** un groupe « coaching » n'a aucune limite et se choisit à la création (`create_group(p_kind)`). Si un groupe coaching peut
  porter titulaires et subs, les plafonds se contournent en le choisissant. À confirmer avec la spec.
- **Recontrôle (12/12) du lot 1 complet : OK.** GC1 corrigé : on part des rôles actuels (ajout ou retrait de 'owner') ; « sub » n'est plus
  donné qu'à un ancien owner qui n'a plus aucun rôle. GC2 corrigé : le puuid doit être vérifié des deux côtés, la personne compte une fois
  avec les rôles des deux, un seul invité par puuid (index unique), et un changement de puuid, `puuid_status` ou proposition de fusion est
  contrôlé. GC4 corrigé : l'identité n'est plus effacée ; un drapeau local à la transaction (`app.owner_handover`), exigé AVEC
  `team_link_admin_ok()`, ouvre seulement la règle B1, et il est remis à vide juste après. GC3 (décision utilisateur, option a) :
  `group_link_refused` et la purge horaire suppriment le compte 24 h après la confirmation ; accès bêta, groupe et autre place de lien
  sont revérifiés dans l'instruction même du `delete` ; le rollback rend son corps d'origine à la purge.
  Deux détails, non bloquants : (1) `group_link_refused.group_id` est en `on delete cascade` : si l'équipe est supprimée avant la purge,
  la trace part et le compte reste pour toujours sans groupe. Passer `group_id` en nullable `on delete set null`, ou sans clé étrangère.
  (2) Le `delete` ne revérifie pas `app_admins` (la liste le fait), et la fonction renvoie le nombre de comptes listés, pas supprimés.
  Texte de politique proposé : juste. Reformulation suggérée : « … votre compte est créé sans rejoindre l'équipe, puis supprimé
  automatiquement environ 24 heures après la confirmation, sauf si vous avez entre-temps rejoint un groupe ou obtenu un autre accès à la bêta. »

### 12/12 — Revue Drafter lots 1 et 2 (cloudflare/draft-room, migration 20261212110000_draft_series, rien de déployé ni appliqué)

**Verdict : OK pour continuer ; DR1 à DR3 à corriger avant le premier déploiement (lot 4), et une purge en base à écrire.**

- **Fuite de stratégie (§ 4.1, 4.2) : tenue par construction.** Le protocole client est une liste fermée de 19 messages, champs typés (champion
  par regex et liste, camp, équipe, lien, booléens) : aucun texte libre ne peut porter l'aide. L'état est envoyé par acteur
  (`snapshotFor`) ; `linkRegenerated` ne part qu'au socket qui a révoqué le lien. Jetons de lien de 192 bits, stockés en sha256, durée
  24 h ; id de série de 96 bits ; `game-ended` protégé par un secret comparé en temps constant, refusé sans secret, corps borné et champs
  en liste fermée ; Authorizer par défaut = tout refuser ; 30 sockets par salle, limite de débit par socket, effacement à 7 jours par alarme.
- **DR1 (moyen-bas) : la salle peut être saturée sans s'identifier.** Les sockets sans `hello` comptent dans les 30, sans délai. Quiconque a
  l'id de série (il est dans le lien spectateur) peut ouvrir 30 sockets muets et empêcher le responsable d'entrer. Correctif : fermer un
  socket sans `hello` valide au bout de 10 s, et garder des places pour l'équipe A et le lien adverse.
- **DR2 (bas) : revérification au lot 4.** `transferAnswer` et `takeOver` revérifient l'appartenance, et c'est suffisant, mais au lot 4 cette
  vérification passe par `draft_member_check`, sous le JWT de l'utilisateur. Le JWT du `hello` expire au bout d'une heure, alors que la
  connexion dure plus longtemps : exiger un JWT frais (champ `jwt` dans ces deux messages, ou un message de rafraîchissement) et refuser s'il
  est expiré. Ne jamais revérifier avec la clé service.
- **DR3 (bas) : le mode test ne doit pas pouvoir partir en production.** Il ne dépend que de `AUTH_MODE=test`, qu'un `[vars]` ou un
  `wrangler secret put` suffit à activer. Ajouter un garde-fou : refuser `AUTH_MODE=test` quand `SUPABASE_URL` est celle du projet de
  prod, ou faire échouer le déploiement (contrôle dans le script de déploiement).
- **Lot 2, base : OK.** Tables en lecture seule pour les membres confirmés (e-mail confirmé et ligne dans `group_members`, lue directement :
  la vue DevAdmin n'y entre pas), aucune écriture directe ; `create_draft_series` contrôle chaque option en liste fermée (nom d'équipe B
  sans `< > & "` ni caractère de contrôle), limite 20 par jour UTC et par groupe sous verrou consultatif, id de 96 bits ; `draft_member_check`
  ne répond que pour l'appelant ; `set_draft_holder` réservée au service role, revérifie membre confirmé et série ouverte sous verrou de
  ligne. `search_path = ''` partout. Au lot 4, le worker doit prendre l'id renvoyé par `create_draft_series` (appelée avec le JWT du
  créateur), pas en tirer un lui-même.
- **Transport de `set_draft_holder` : d'accord pour l'Edge Function, pas de clé service dans le worker.** Conditions : un secret dédié
  (32 octets ou plus, comparé en temps constant), une seule action, entrée validée ; le worker transmet aussi le JWT de la cible, et la
  fonction vérifie que son `sub` est bien `p_holder`, ce qui fait deux preuves ; ajouter une limite de débit.
- **Rétention :** les 7 jours valent pour l'état vivant de la salle. En base, une série terminée fait partie de l'historique d'équipe (comme
  `draft_log`) et peut suivre sa durée ; mais une série restée `open` (abandonnée) doit être purgée à 7 jours, par une purge pg_cron avec
  interrupteur. Mettre la durée dans la politique de confidentialité.

## 12/12 — Revue Drafter lot 4 (serveur, Edge draft-holder, front) et lot 3 léger (salle web)

Lu : cloudflare/draft-room/src (index, auth, authFactory, realAuthorizer, jwtVerify, admission, connect, context, holderSync, room, snapshot, budget, machine pour revokeLink / transferAnswer / takeOver), wrangler.toml ; supabase/functions/draft-holder (index, core) ; migration 20261212110300_draft_series_context ; set_draft_holder (110000) ; src/lib/draftLaunchCore.ts, electron collab draftLaunch ; web/src/draft/useDraftRoom.ts, Holder.tsx, web/public/_headers, cloudflare/shared/draftShortLink.ts ; docs/notes/DRAFTER_DEPLOIEMENT_LOT4.md. Rien n'a été exécuté contre la production.

Ce qui tient :
- JWT : jose, issuer `<SUPABASE_URL>/auth/v1` et audience `authenticated` vérifiés, expiration vérifiée ; les clés anon et service (iss `supabase`) sont donc refusées. HS256 seulement si SUPABASE_JWT_SECRET est posé, sinon JWKS ; toute erreur refuse.
- POST /v1/series : corps limité à seriesId, champions, ddragonVersion ; la série est relue sous le JWT de l'appelant (RLS), doit être `open` et tenue par l'appelant ; les options viennent de la ligne, pas du client ; budget global 300 par jour ; jetons rendus une seule fois, seule leur empreinte est gardée.
- DR1 : fermeture à 10 s sans hello, places réservées (A : 6, capitaine B : 4). DR2 : transferAnswer et takeOver exigent un JWT valide maintenant, dont le sub est celui de la connexion, vérifié membre avec son propre jeton ; le front rafraîchit la session avant. DR3 : AUTH_MODE=test refuse de démarrer hors d'une adresse locale.
- connectedMembers n'est envoyé qu'au responsable ; le titre de l'événement qu'à l'équipe A ; context est filtré par parseContext (forme fermée, longueurs bornées).
- draft_series_context : definer, search_path vide, membre confirmé de A, une seule réponse pour inconnu et refusé, ni Riot ID, tag, région ni puuid ; rien sur l'adversaire.
- Edge draft-holder : secret dédié de 32 caractères minimum comparé en temps constant, corps de deux clés exactement, JWT de la cible vérifié par Auth et sub = holderUid, une seule RPC, set_draft_holder réservée à service_role et qui revérifie série ouverte et membre confirmé. --no-verify-jwt justifié.
- Salle web : connect-src limité à wss://draft.asc3nd.app et à l'adresse workers.dev ; /draft/* en no-referrer, noindex, no-store ; lien court 302 sans cache, le fragment suit la redirection et n'atteint aucun serveur.

À corriger avant le déploiement :
- DL1 (moyen) : pendant le hello d'un membre (vérification JWT puis RPC, jusqu'à 5 s), sa socket compte encore comme « non identifiée » et peut être évincée par une rafale de nouvelles connexions (il suffit de plus de 30 connexions pendant ce délai ; l'id de série est dans le lien spectateur). La rafale consomme aussi le quota de requêtes Durable Objects. Correctif : marquer la socket « hello en cours » avant l'await et l'exclure de chooseEviction ; ajouter une règle de limitation de débit Cloudflare (une règle gratuite) sur draft.asc3nd.app/v1/*.
- DL3 (faible, liste de déploiement) : avec l'option A (domaine personnalisé), passer `workers_dev = false` dans wrangler.toml, sinon l'adresse workers.dev contourne la règle de débit ; retirer alors wss://ascend-draft…workers.dev du connect-src. Mettre à jour l'étape 0 (« revue lot 4 serveur reste à faire »).

À noter dans la politique de confidentialité :
- DL2 : team_rosters.display_name est rempli avec le pseudo en jeu (20261119224007 : display_name = ign). Les noms et postes de l'équipe A partent donc à toute personne qui a le lien adverse ou spectateur. Pas de Riot ID complet, mais le pseudo en jeu en est la première moitié. Soit une ligne dans la politique (« les pseudos et postes de votre équipe sont visibles des personnes à qui vous envoyez un lien de draft »), soit ne les envoyer qu'à A et au capitaine B.

Remarques (non bloquantes) :
- jwtVerify : fixer `algorithms` (['HS256'] avec le secret, ['ES256','RS256'] avec le JWKS) en défense en profondeur.
- Le jeton du lien reste dans la barre d'adresse et l'historique : history.replaceState après l'avoir mis en sessionStorage.
- DRAFT_WORKER_URL (desktop) envoie le JWT à n'importe quelle adresse : ne le lire que si l'app n'est pas packagée.
- Un second hello sur une socket déjà identifiée est accepté (changement de rôle) ; deux hellos simultanés peuvent dépasser une place réservée d'une unité. Sans conséquence de sécurité.
- Si le projet signe en clés asymétriques, ne pas poser SUPABASE_JWT_SECRET (sinon tout est refusé : sûr mais cassé).

Verdict : à corriger avant déploiement (DL1, DL3), DL2 à trancher ; le reste est OK.

## 12/12 — Revue Drafter lots 5, 6, 9 et 10 (rien de commité, appliqué ni déployé)

Lu : migrations 20261212130000, 130100, 130200, 140000 ; cloudflare/draft-room/src (index, room, machine : onGameEnded, lanesFix, recordSeries, autoRecord, onRecorded ; record, recordSync, wrangler.toml) ; supabase/functions/draft-record (index, core) ; docs/notes/DRAFTER_DEPLOIEMENT_LOT6.md ; src/lib/draftFileCore.ts, draftExportCore.ts, csvCell et esc de matchupExportCore.ts, draftSeriesCore.ts (planImport), analystCore.importDrafts et syncDraftsFromGames ; electron/main/ipc/draftFiles.ipc.ts, le schéma `analyst:draft-log-import`, le preload ; DraftSeriesJournal.tsx et DraftViewer.tsx (ouverture, enregistrement, impression web). Les droits existants de `team_session_games` (20261119223819) et de `draft_log` ont été relus. Production : SELECT seulement (extensions installées).

### Lot 5 — trigger game-ended et route du worker

Ce qui tient :
- Le trigger est éteint par défaut et ne fait jamais échouer l'insert d'un joueur (exception attrapée, warning sans le secret). La fonction est en `security definer`, avec `search_path` vide et le droit d'exécution retiré à public, anon et authenticated.
- Le secret vient du Vault. L'URL doit être en https sans chemin, le secret doit faire 32 caractères ou plus, et le match_id respecte la même regex que le worker.
- L'id de série vient de la table, jamais du client. Le trigger appelle seulement les séries `open` de cette session, 3 au plus.
- Route : secret comparé en temps constant, refus si le secret manque, corps de 1 000 octets au plus, clés en liste fermée. Un rapport déjà vu est sans effet, sauf pour le résultat tardif décrit en 8.3.

Point déjà signalé, confirmé et élargi : tout membre du groupe A (le rôle ne compte pas) peut insérer dans `team_session_games` une ligne avec un match_id quelconque et un `match_json` forgé, dès l'insert, et peut aussi mettre à jour `match_json` (droit sur la colonne, auteur de la ligne). Il peut donc (a) terminer la game en cours dans la salle, (b) imposer le gagnant, y compris un gagnant qui termine un Bo3 ou un Bo5 et prive l'équipe B de la game suivante, et (c) envoyer à volonté des appels pg_net vers le worker. Un membre qui n'est pas responsable obtient ainsi un pouvoir que seul le responsable avait (`closeSeries`, `nextGame`).

Correctifs, avant d'appliquer 130100 :
1. **L5-1 (bas) : un résultat venu de la base qui termine la série doit être confirmé.** Quand le gagnant venu de `game-ended` fait gagner la série, la salle le propose au responsable de A (un clic, sur le modèle de « Qui a gagné ? ») au lieu de l'appliquer seule. Dans le trigger, ne lire le gagnant que si `match_json->'metadata'->>'matchId' = new.match_id`, un contrôle de cohérence qui ne coûte rien.
2. **L5-2 (bas) : un délai minimal et un frein.** Dans `onGameEnded`, en phase `playing`, ignorer un rapport qui arrive moins de 2 minutes après la fin de la phase de lanes : aucune partie réelle n'est aussi courte, et cela neutralise une fin forcée juste après la draft. Dans le trigger, n'appeler le worker que si le match_id a la forme Riot (`^[A-Z0-9]{2,5}_[0-9]{1,15}$`) ou celle de l'id provisoire des parties personnalisées.
3. **L5-3 (liste de déploiement) : droits sur pg_net.** pg_net n'est pas encore installé en production. Après l'avoir activé, vérifier par SELECT que anon et authenticated n'ont ni USAGE sur le schéma `net`, ni EXECUTE sur `net.http_*`, ni SELECT sur `net.http_request_queue` et `net._http_response`, et retirer ces droits s'ils existent. Corriger aussi la phrase « jamais les en-têtes » du document : la requête, avec l'en-tête `x-draft-secret`, attend dans `net.http_request_queue` jusqu'à son envoi.

**Verdict lot 5 : OK pour appliquer 130000, qui reste éteint. 130100 (allumage) attend L5-1 à L5-3.**

### Lot 6 — draft_log.actions, record_draft_series, Edge draft-record, phases review et recorded

Ce qui tient :
- `is_draft_actions` est un validateur strict : 20 étapes dans l'ordre de DRAFT_SEQUENCE, camp cohérent avec le côté, clés en liste fermée, champions selon une regex, 30 événements au plus. La contrainte CHECK s'applique aussi aux écritures du staff.
- `record_draft_series` : appel réservé au service role, `security definer`, `search_path` vide. La ligne de la série est verrouillée (`for update`) et doit être `open`. Une deuxième écriture est refusée, et tout est écrit ou rien. Les lanes doivent être une permutation exacte des picks, et chaque lane doit correspondre à son pick. Les textes sont bornés et nettoyés des caractères de contrôle. Le groupe vient de la série, jamais du corps de la requête : aucune écriture ne peut toucher un autre groupe.
- Edge `draft-record` : secret dédié de 32 caractères au moins, comparé en temps constant ; corps de deux clés exactement ; une seule RPC ; limite de 5 appels par minute et par série ; le texte d'erreur de la base n'est jamais renvoyé. Lancer le déploiement avec `--no-verify-jwt` est justifié.
- Worker : aucune clé service. `lanesFix` ne sert que pour son propre camp (le responsable de A peut aussi corriger B, et c'est noté), doit être une permutation exacte et est refusé pendant et après le rangement. `recordSeries` est réservé au responsable et sans effet s'il est déjà demandé. Le rangement automatique est retenté 5 fois. Le mode test ne range rien (DR3 empêche ce mode en production). `workers_dev = false` (DL3 traité).

Correctifs :
4. **L6-1 (moyen-bas, avant déploiement) : un joueur peut réécrire une ligne du journal qu'il n'a pas le droit de modifier.** Le match_id d'une game de la salle vient de `team_session_games`, où tout membre peut l'écrire (L5). Un joueur peut donc y mettre le match_id d'une ligne `draft_log` déjà présente dans son groupe. Au rangement, `record_draft_series` « complète » alors cette ligne sans lien avec la série : picks, bans, ordre, `actions`, `series_id`, notes. Cette écriture est normalement réservée au staff. Correctif : ne compléter une ligne existante que si `series_id is null` et `played_at >= série.created_at - interval '1 hour'`. Sinon, écrire une nouvelle ligne sans match_id, comme dans le cas où le côté diffère.
5. **L6-2 (bas) : `series_id` et `game_number` peuvent être écrits par le client.** L'INSERT du staff porte sur toute la table et l'UPDATE garde sa liste de colonnes. Un staff peut donc créer une ligne avec le `series_id` et le `game_number` d'une série ouverte. L'index `draft_log_series_game_uniq` fait alors échouer le rangement de cette série, à chaque essai. Correctif : un trigger `before insert or update` qui refuse un `series_id` non nul quand l'appelant n'est pas `record_draft_series`. Par exemple, accepter seulement si `current_user` est le propriétaire de la fonction definer, ou retirer la colonne du droit d'INSERT et passer l'import par une liste de colonnes.
6. **L6-3 (remarque) : une date mal formée fait échouer toute la série.** Le cast `(g ->> 'endedAt')::timestamptz` peut lever une erreur sur une date impossible qui passe la regex, et c'est alors toute la série qui échoue. Le JSON est construit par le worker, donc sans risque réel ; l'entourer quand même d'un bloc qui met la date à null.

**Verdict lot 6 : à corriger avant déploiement (L6-1). L6-2 est à corriger, mais il ne bloque pas.**

### Lots 9 et 10 — import .ascdraft, IPC de fichiers, « Enregistrer dans le journal », exports, stats

Ce qui tient (règles Cyber 1 à 13 de la spec 6.7) :
- IPC : aucun chemin ne vient de la page. `draftfile:open` passe seulement par la boîte de dialogue, avec un filtre d'extension, et vérifie la taille (256 Ko) avant la lecture. `draftfile:save` et `draftfile:save-pdf` ne prennent qu'un nom de base, nettoyé, comme `defaultPath`, et le chemin final vient de la boîte de dialogue. Les paramètres passent par des zod bornés (`validatedHandle`).
- PDF : fenêtre cachée `sandbox`, `javascript: false`, sans preload, navigation et fenêtres bloquées, détruite dans `finally`. Tout le texte qui vient des données passe par `esc` ; les seules valeurs non échappées sont des nombres et des énumérations. L'impression web passe par une fenêtre `about:blank` qui ne contient que du HTML échappé.
- Analyse du fichier : taille vérifiée avant l'analyse (main process et web), `JSON.parse` seulement, clés `__proto__`, `constructor` et `prototype` refusées avec une profondeur limitée, schéma zod `.strict()` borné (7 games, 20 actions, 30 événements, notes de 4 000 caractères), version plus récente refusée, sha256 vérifié. Chaque champion est ramené à une clé Data Dragon de l'app, sinon le fichier est refusé. Le schéma n'a aucun champ d'URL.
- Écriture : sous la RLS du staff, sans clé service ni definer. Le groupe vient du choix de l'utilisateur, jamais du fichier. Le schéma zod de l'IPC est repassé (et `actions` est revalidé par la contrainte de la base). L'index `(group_id, import_ref, game_number)` empêche un double import. La date est vérifiée par le trigger.
- CSV : `csvCell` met chaque cellule entre guillemets, double les guillemets et neutralise un `= + - @`, une tabulation ou un retour chariot en tête. Le nom de l'adversaire (texte libre) passe par là. Pas d'injection de formule.
- Stats (lot 9) : calcul pur sur les lignes que Journal lit déjà, sans nouvelle requête.

Correctifs :
7. **L10-1 (bas) : un fichier reçu peut prendre la place d'une vraie game.** L'équipe adverse peut envoyer le .ascdraft d'un scrim joué ensemble, avec le vrai match_id et une draft ou un résultat modifiés. S'il est importé avant la synchronisation, `syncDraftsFromGames` saute ce match_id, et `record_draft_series` garde le `win` du fichier (`coalesce`). Correctif : une ligne importée (`import_ref` non nul) cède toujours la place. La synchronisation la complète avec les données Riot au lieu de la sauter. `record_draft_series` remplace aussi `win` et remet `import_ref` à null quand la ligne existante vient d'un fichier.
8. **L10-2 (bas) : le plafond de 50 imports par jour peut être contourné.** Le trigger compte selon `created_at`, que le client peut fixer, puisque l'INSERT porte sur toute la table. Correctif : dans `draft_log_import_guard`, forcer `new.created_at := now()` avant de compter. À savoir : ce plafond ne vise que le bouton d'import, puisqu'un staff peut déjà écrire des lignes manuelles sans limite.
9. **L10-3 (remarque) : lecture du fichier.** Dans `draftfile:open`, ouvrir le fichier une seule fois (`openSync`, `fstatSync().isFile()`, puis lire 256 Ko + 1 octet au plus) au lieu de `statSync` puis `readFileSync`. Cela évite qu'un fichier grossisse entre la vérification et la lecture, et refuse les fichiers spéciaux.
10. **L10-4 (remarque) : défense en profondeur du PDF.** Ajouter `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">` en tête de `seriesHtml`. Aucune fuite n'est possible aujourd'hui, mais cela protège contre un futur `esc` oublié, qui ferait sinon charger une ressource distante par la fenêtre cachée ou la page imprimée.

Remarque hors sécurité, pour le Back : `roster_count` n'est rempli nulle part, ni par `syncDraftsFromGames` ni par `record_draft_series`, alors que le commentaire de 140000 dit le contraire. Le filtre « min du roster » ne verra donc que « roster inconnu ».

**Verdict lots 9 et 10 : OK. L10-1 et L10-2 sont à corriger avant d'appliquer 140000. L10-3 et L10-4 sont recommandés.**

### 12/12 — Contre-vérification des correctifs des lots 5, 6, 9 et 10 (rien d'appliqué)

Relu : 130000, 130200 (trigger `draft_log_series_guard`), 140000, 150000 (diff complet de la RPC avec 130200), machine.ts (`onGameEnded`, `wouldClinch`, `confirmWinner`, `MIN_GAME_MS`), DRAFTER_DEPLOIEMENT_LOT6.md, `syncDraftsFromGames`, electron/main/ipc/draftFileRead.ts et draftFiles.ipc.ts, `seriesHtml`.

Corrigés et vérifiés :
- **L5-1** : un gagnant venu de la base qui ferait gagner la série devient `winnerProposal` et attend le clic du responsable de A ; la réclamation de l'autre camp passe en premier. Le trigger lit le gagnant seulement si `metadata.matchId` correspond à la ligne.
- **L5-2** : la salle ignore un rapport arrivé moins de 2 minutes après le passage en `playing`, sans le mémoriser. Le trigger n'appelle le worker que pour un id Riot ou `live_<heure>`, la forme de `gameDetector`.
- **L5-3** : la liste de déploiement contient les requêtes de vérification et les `revoke` pour le schéma `net`, et la phrase sur les en-têtes est corrigée.
- **L6-1** : une ligne existante n'est complétée que si elle n'a pas de `series_id` et date de la série.
- **L6-2** : seul le rangement peut poser `series_id` ; le trigger refuse les rôles `authenticated` et `anon`.
- **L6-3** : une date impossible est ignorée au lieu de faire échouer la série.
- 150000 ne diffère de 130200 que par `roster_count`. La RPC garde donc les correctifs quand 150000 la remplace.
- **L10-2** : `created_at` est forcé à l'heure du serveur.
- **L10-3** : le fichier est ouvert une seule fois, avec `isFile`, la taille vérifiée sur ce même descripteur et une lecture plafonnée à la limite plus un octet.
- **L10-4** : la CSP `default-src 'none'; style-src 'unsafe-inline'` est en tête de `seriesHtml`.

Reste à corriger avant d'appliquer 140000 :
1. **R1 (bloquant) : 140000 ne passe pas.** La fonction `private.draft_log_release_import` s'ouvre par `as $` (ligne 71) et se ferme par `$;` (ligne 80), au lieu de `$$` : c'est une erreur de syntaxe, et la transaction entière échoue. Les `$$` ont sans doute été mangés par un heredoc. Il faut réécrire le fichier avec l'outil d'écriture.
2. **R2 (L10-1 incomplet) : le trigger de libération peut blanchir une ligne importée.** Il retire `import_ref` et `win` même quand le rangement ne complétera pas la ligne. C'est le cas d'un autre côté, ou d'un `played_at` choisi par le fichier hors de la fenêtre de L6-1. La ligne garde alors les picks du fichier, perd le badge « Importé », et la synchronisation ne la touche plus. Correctif : ajouter `and side = new.side` et faire `set ..., played_at = new.played_at`, pour que la ligne libérée soit toujours celle que la RPC complète. Sinon, ne pas libérer.
3. **R3 (L10-1 incomplet) : la synchronisation peut se bloquer pour tout le groupe.** Le remplacement d'une ligne importée garde `actions`, `pick_order` et `game_number` du fichier. Si le côté Riot diffère de celui du fichier, la contrainte `draft_log_actions_check` refuse la mise à jour, et `fail()` arrête la synchronisation du groupe à chaque passage. Correctif : ajouter `actions: null, pick_order: null, game_number: null` au patch de remplacement.

**Verdict : OK pour appliquer 130000 et 130200, puis 130100 une fois la vérification des droits sur `net` faite (ils ne dépendent pas de 140000). 140000 attend R1 à R3, et 150000 la suit (il a besoin de la colonne `roster_count`).**

### 12/12 — Contre-vérification de R1 à R3 (chaîne 130000 → 130200 → 140000 → 150000 → 130100)

- **R1** : 140000 n'a plus la fonction de libération, et son seul corps plpgsql (`draft_log_import_guard`) est bien délimité par `$$`.
- **R2** : la libération est maintenant faite par `record_draft_series` dans 150000. Dans `ON CONFLICT DO UPDATE`, une ligne importée prend le `win` et le `played_at` de la salle et perd son `import_ref`. Cela ne vaut que sous la clause `where` de L6-1 : même côté, `series_id` vide, ligne datée de la série. Une ligne importée qui ne remplit pas ces conditions reste intacte, avec son badge, et la salle écrit une nouvelle ligne sans match_id. Rien n'est donc blanchi, et la synchronisation remplace toujours cette ligne grâce à R3. Le trigger d'import ne s'applique qu'à l'INSERT, pas à la branche de mise à jour : aucune interaction.
- **R3** : le remplacement fait par `syncDraftsFromGames` vide `actions`, `pick_order` et `game_number`, ce qui écarte la violation de `draft_log_actions_check`.
- Remarque : le rollback de 150000 remet la RPC de 130200, qui garde le `win` d'une ligne importée. Si on annule 150000 en gardant 140000, L10-1 se rouvre pour le rangement, la synchronisation restant corrigée. C'est acceptable pour un rollback temporaire.

**Verdict : OK pour appliquer toute la chaîne dans l'ordre 130000, 130200, 140000, 150000, puis 130100 après la vérification des droits sur `net` (liste de déploiement, étape 4).**


## 12/12 — Revue Drafter lot 7 (Réponses et Compositions), migration 20261216000000

Fichiers relus : `supabase/migrations/20261216000000_draft_answers.sql`, `supabase/rollback/20261216000000_rollback.sql`, `scripts/test-draft-answers.mjs`. Tests relancés ici avec le PGlite du Drafter : 84 PASS, 0 FAIL.

**Ce qui tient**
- RLS : lecture par `private.group_role(group_id) is not null`, et écriture par `private.is_group_staff` sur l'insertion, la mise à jour (USING et WITH CHECK) et la suppression. Aucun SECURITY DEFINER.
- Grants par colonne : `group_id` et `champion` ne peuvent pas être modifiés. Le client n'écrit jamais `updated_by`, `updated_at`, `created_at` ni `id`. Le trigger pose `updated_by` avec `auth.uid()`, ce qui empêche de se faire passer pour un autre membre du staff. anon n'a aucun droit (et un test le vérifie).
- Validateurs : immutables, avec `search_path = ''`, sans EXECUTE pour public et anon. Les clés hors liste sont refusées, les clés Data Dragon sont bornées par la regex et les tailles sont vérifiées avant les boucles (réponses 8, synergies 5, alternatives 4, bans 5, menaces 6). Le CHECK en second verrou couvre une écriture qui contournerait le trigger. Seul `links` n'a pas de borne avant le calcul du degré, mais le corps de requête plafonne déjà la charge et le coût reste linéaire : pas de risque de déni de service.
- Plafonds : le verrou consultatif est pris par groupe et le comptage se fait sous la RLS de l'appelant. Le trigger BEFORE passe avant le WITH CHECK, mais un non-membre ne voit aucune ligne, et un joueur ne voit le plafond atteint que sur des données qu'il peut déjà lire : aucune fuite. Pour un non-membre, le verrou ne dure qu'une instruction PostgREST : négligeable.
- Realtime : la RLS de SELECT filtre INSERT et UPDATE. Sur DELETE, le résidu connu M1 se limite à l'id (uuid), sans donnée.
- Rollback : retire les tables de la publication avant de les supprimer, puis supprime les fonctions dans l'ordre. Cohérent.

**Correctifs**
1. **L7-1 (bas, convention du projet)** : les privilèges par défaut de Supabase laissent à `authenticated` les droits `truncate`, `references` et `trigger` sur les deux tables, et TRUNCATE passe outre la RLS. PostgREST ne permet pas de s'en servir, mais le projet les retire déjà sur ses autres tables (migrations du 29/11, du 30/11 et du 06/12). À ajouter : `revoke truncate, references, trigger on public.draft_answers, public.draft_compositions from authenticated;`.

**Remarques non bloquantes**
- Côté app : je ne trouve pas encore le jeu de canaux `group-draftlib:` dans `src/lib/realtimeCore.ts` de ce dossier, donc il n'est pas relu. Je le relirai quand il sera livré, avec le contrôle habituel : filtre `group_id=eq.<gid>`, et uniquement sur les groupes du membre.
- `opponent_key`, `name` et les notes sont du texte libre. React les échappe, mais un futur export HTML ou PDF (comme `seriesHtml`) devra passer par `esc`.
- Fonctionnel : un upsert `on conflict (group_id, champion)` déclenche le trigger d'INSERT, donc le plafond de 300 bloque aussi la mise à jour d'une menace existante quand le groupe est plein. Mieux vaut utiliser UPDATE pour l'édition.

**Verdict : OK pour appliquer après L7-1 (une ligne). Le côté app reste à relire quand il sera livré.**


## 12/12 — Revue Drafter lot 11 (Préparations), migration 20261217000000

Fichiers relus : `supabase/migrations/20261217000000_draft_preps.sql`, `supabase/rollback/20261217000000_rollback.sql`, `scripts/test-draft-preps.mjs`. Tests relancés ici : 81 passed, 0 failed. Production, en SELECT seul : `team_drafts` a 0 ligne, donc aujourd'hui la copie ne fera rien.

**Ce qui tient**
- `draft_preps` : les membres lisent et le staff écrit (USING et WITH CHECK). Le trigger de tampon fige `group_id`, `created_at` et `legacy_draft_id` à la mise à jour, et pose `updated_by` à `auth.uid()`.
- `draft_prep_suggestions` : un membre insère seulement en son nom (`created_by = auth.uid()`), et seuls l'auteur ou le staff suppriment. L'UPDATE est retiré. La garde BEFORE lit la prépa sous la RLS de l'appelant : une prépa d'un autre groupe répond « not found », sans oracle utile. Le groupe est imposé et le payload est validé contre la prépa, avec une forme fermée et bornée pour les trois types. Le plafond de 10 se compte sous verrou, sur des lignes que l'appelant peut déjà lire.
- `keep_prep_suggestion` est en SECURITY INVOKER avec `search_path = ''`. Le contrôle staff est explicite, puis la RLS staff et les CHECK de `draft_preps` revalident la fusion. Si la prépa a changé entre la suggestion et la fusion (doublon, 9e plan, plan passé de simulation à libre), une exception annule tout. Un staff d'un autre groupe ne voit pas la suggestion.
- Validateurs immuables avec `search_path = ''` : les clés hors liste sont refusées, et la séquence des 20 étapes, les côtés et les tailles sont vérifiés. Le switch ne pointe que vers les plans de la prépa.
- Realtime : la RLS de SELECT s'applique. Sur DELETE, le résidu M1 se limite à l'id.
- La salle du lot 8 ne lit que `draft_preps` : la suggestion d'un joueur ne peut donc pas atteindre l'aide en salle. Je le vérifierai à la revue du lot 8, avec le filtre `active` et le groupe sous le compte du responsable.

**Correctifs**
1. **L11-1 (bas)** : `draft_preps` n'a pas de grants par colonne. À l'INSERT, un membre du staff peut donc poser lui-même `id`, `created_at` et `legacy_draft_id`. Avec un `legacy_draft_id` choisi, il peut occuper l'identifiant du `team_drafts` d'un autre groupe et bloquer sa copie si la migration est relancée. Correctif : `revoke insert, update on public.draft_preps from authenticated`, puis grant insert sur (group_id, name, note, position, opponent_key, opponent_name, event_id, active, threats, scenarios, switch) et grant update sur les mêmes colonnes sans group_id. Ajouter aussi `new.created_at := now()` à l'INSERT dans le tampon, quand `auth.uid()` n'est pas nul, pour que la copie garde ses dates.
2. **L11-2 (bas)** : la clé étrangère `event_id` ne passe pas par la RLS. Un membre du staff peut donc rattacher sa prépa à l'événement d'un autre groupe, et l'erreur de clé étrangère révèle aussi si un uuid existe. Correctif : dans le tampon, vérifier que l'événement existe et appartient au même groupe (`exists (select 1 from public.calendar_events where id = new.event_id and group_id = new.group_id)`), sinon lever une exception.
3. **L11-3 (convention, comme L7-1)** : `revoke truncate, references, trigger on public.draft_preps, public.draft_prep_suggestions from authenticated;`.
4. **L11-4 (défense)** : dans la copie, la jointure sur `team_scouting` doit aussi demander `and s.group_id = d.group_id`. Ainsi, un nom de scouting d'un autre groupe ne peut jamais être recopié. Aujourd'hui 0 ligne est concernée, mais rien dans `team_drafts` n'impose ce même groupe.

**Remarques non bloquantes**
- `name`, `note`, `opponent_name` et les notes des menaces et des plans sont du texte libre : un export HTML ou PDF devra les passer par `esc`.
- Pas de purge : les auteurs de suggestions sont supprimés en cascade avec leur compte, ce qui suffit.

**Verdict : OK pour appliquer après L11-1 à L11-4. Ces quatre correctifs sont petits : un coup d'œil suffira, sans nouvelle revue complète.**


## 12/12 — Revue Drafter lot 8 (aide en salle en bulles), contrôles 4.1 et 4.2

Fichiers relus : `web/src/draft/helpData.ts`, `useHelp.ts`, `HelpBubbles.tsx` et les appels de `draftHelpCore.ts`, les branchements dans Board, Center et DraftRoomPage, puis les lectures de `src/lib/draftPrepData.ts` et `src/lib/draftLibraryCore.ts`. Rien n'est commité. Tests relancés : `tests/unit/draftHelpCore.test.ts`, 74/74.

**Ce qui tient**
- 4.1, lecture : `useHelpData` ne lit rien tant que `enabled` est faux, c'est-à-dire tant que `snap.tonRole !== 'holderA'`. Ce rôle vient du snapshot du serveur, pas d'un choix du client. Les seules tables lues sont `draft_series` (groupe et événement), `draft_preps` (via `listPreps`), `draft_answers` et `draft_compositions` (via `loadDraftLibrary`), plus l'événement de match. Le chemin de l'aide ne lit jamais `draft_prep_suggestions`. Le filtre `active` s'applique avant le core. Toutes ces lectures passent par la session Supabase du responsable : la RLS reste la barrière.
- Après une transmission, le hook passe à `null`. Les données repassent à `EMPTY_HELP`, le choix local de prépa est effacé et le nouveau responsable relit avec son propre compte.
- Protocole : seul `onClick` sur un champion d'une bulle appelle `api.hover`, sous condition `allowed.includes('hover') && !paused`. Le survol à la souris n'envoie rien, le type de message n'est pas nouveau et le champion vient de clés validées par les CHECK des lots 7 et 11 (`^[A-Za-z0-9]{1,32}$`). `cloudflare/draft-room` n'est pas touché, donc les refus du 4.2 restent ceux du serveur du lot 4, déjà testés.
- Affichage : pas de `dangerouslySetInnerHTML` ni de lien construit à partir des données. Les textes passent par React et i18n, et les images par `assets.icon` sur des clés validées.
- La fixture `localStorage` est derrière `import.meta.env.DEV`, remplacé à la compilation : un build de production ne la lit pas.

**Correctifs** : aucun.

**Remarques**
1. Si le capitaine B est aussi membre du groupe A, il n'est plus arrêté par la RLS, seulement par la porte du hook côté client. C'est acceptable : il peut déjà lire ces préparations dans l'app. À noter dans la spec comme limite connue.
2. À refaire après l'application des migrations 20261216000000 et 20261217000000, sur une vraie base : la capture réseau avec un capitaine B hors du groupe A et un spectateur. Il faut zéro requête vers les tables d'aide et aucun mot de préparation. Il faut aussi vérifier que la RLS de `draft_series` laisse bien le responsable lire `team_a_group_id`.
3. Le rechargement à chaque `visibilitychange` n'est pas limité. Ce n'est pas un risque, mais un petit délai minimal entre deux rechargements économiserait des requêtes.

**Verdict : OK pour le lot 8, sans correctif. La vérification sur une vraie base (remarque 2) reste à faire après les migrations des lots 7 et 11.**

### 12/12 — Contre-vérification des correctifs du lot 11

- **L11-1** : les grants sont posés colonne par colonne. L'insert couvre group_id et les 10 colonnes métier, l'update les mêmes sans group_id. `id`, `legacy_draft_id`, `created_at`, `updated_by` et `updated_at` ne sont plus accessibles au client. Le tampon pose `created_at := now()` à l'insert quand `auth.uid()` n'est pas nul, ce qui laisse ses dates à la copie. Les colonnes que l'app écrit (`prepToRow`, `createPrep`) et celles que touche `keep_prep_suggestion` (threats, scenarios) sont toutes accordées.
- **L11-2** : à l'insert et quand `event_id` change, le tampon refuse un événement qui n'existe pas ou qui appartient à un autre groupe (`PREP_BAD_EVENT`). La lecture de `calendar_events` se fait sous la RLS de l'appelant : il n'y a donc pas d'oracle au-delà de ce que le staff lit déjà.
- **L11-3** : truncate, references et trigger sont retirés sur les deux tables.
- **L11-4** : la jointure de la copie exige `s.group_id = d.group_id`.
- Tests relancés : 86 passed, 0 failed.

**Verdict : OK pour appliquer 20261217000000.**

### 12/12 — Contre-vérification du lot 7 (L7-1 et canaux `group-draftlib`)

- **L7-1** : le revoke de truncate, references et trigger sur les deux tables est présent (ligne 322 de la migration).
- **Côté app** (`src/lib/realtimeCore.ts`) : un canal `group-draftlib:<gid>` par groupe, sans canal utilisateur. Le filtre `group_id=eq.<gid>` n'est posé que pour les ids qui passent `SAFE_ID`. Seuls INSERT et UPDATE sont écoutés, et la RLS de SELECT s'applique à chaque abonné : le filtre ne fait que réduire le volume, il ne donne aucun droit. `channelGroup` reconnaît le nouveau préfixe.
- Pour l'édition, l'app utilise UPDATE (`saveThreat`, `saveComposition`) avec un contrôle sur `updated_at`, et jamais d'upsert. La remarque sur le plafond est donc sans objet.

**Verdict : OK pour appliquer 20261216000000, côté app compris.**


## 12/12 — Revue Drafter : lien créé avec l'événement (migration 20261218000000 et worker)

Fichiers relus : `supabase/migrations/20261218000000_draft_series_autolink.sql`, son rollback, `cloudflare/draft-room/src/{index,realAuthorizer,auth,links}.ts`. Tests relancés : `scripts/test-draft-autolink.mjs` 89/0, `tests/unit/draftRoomAutolink.test.ts` 10/10. Rien n'est appliqué ni déployé.

**Ce qui tient**
- Jetons : 24 octets aléatoires (`gen_random_bytes`), 32 caractères au format exigé par le CHECK. L'id de série fait 12 octets aléatoires. Ni l'un ni l'autre ne peut être deviné. La salle ne garde que les hachages (`linkHashes`).
- `draft_series_gate` (anon) : sans jeton valide ni appartenance au groupe A, il ne répond que unknown, manual ou forbidden. Cela révèle l'existence d'un id de 96 bits, ce qui n'a pas de portée. La comparaison en `=` n'est pas à temps constant, mais un jeton de 192 bits ne peut pas être attaqué par le temps de réponse à travers PostgREST.
- `claim_draft_series` : seuls les membres confirmés de A, avec un verrou `for update`. Avant l'heure, seuls le responsable, le staff ou les éditeurs du calendrier peuvent ouvrir. L'ouverture n'a lieu qu'une fois (`opened_at`).
- `draft_series_room_links` : le responsable seulement, avec son JWT, et la série doit être ouverte. Côté worker, la réponse est vérifiée strictement (deux jetons de 32 caractères, différents l'un de l'autre). Un 401 ou un 403 donne forbidden. Toute autre erreur donne 503 sans salle et sans consommer le budget. Le contrôle `holderUid === uid` du worker reste avant tout.
- `draft_series_links` : seuls les membres confirmés de A ont le SELECT, rien en écriture, pas de Realtime.
- Triggers SECURITY DEFINER avec `search_path = ''`. Les plafonds (20 par jour prévu, 200 non ouvertes) sont comptés sous verrou. Le nom de l'équipe B est nettoyé (`<>&"` et caractères de contrôle retirés, 40 caractères au plus). `create_draft_series` n'a pas changé, sauf « and not auto ». La purge reste désactivée et part du plus tardif entre l'heure prévue et l'ouverture.

**Correctifs**
1. **AL-1 (moyen)** : un scrim d'un autre groupe peut viser l'événement de A. `scrims.calendar_event_id` est une clé étrangère sans contrôle de groupe : la FK passe outre la RLS, et la politique de scrims ne vérifie que `scrims.group_id`. Un membre du staff complet d'un groupe X qui connaît l'uuid d'un événement de A (un ancien membre, par exemple) peut donc pointer son scrim dessus. Le trigger `draft_autolink_from_scrim`, en definer, réécrit alors `team_b_name` et `format` de la série de A. `draft_autolink` et `ensure_event_draft_series` reprennent aussi ce scrim. Correctif : exiger le même groupe aux trois endroits. Dans le trigger, `where s.event_id = new.calendar_event_id and s.team_a_group_id = new.group_id`. Dans les deux lectures, `and c.group_id = v_event.group_id`.
2. **AL-2 (bas)** : le responsable vient de `calendar_events.created_by`, que le client choisit. La politique d'insertion ne vérifie que `can_edit_calendar(group_id)`. Un éditeur peut donc désigner n'importe quel uuid comme responsable et `created_by` de la série. Correctif : dans `draft_autolink`, prendre `coalesce(auth.uid(), v_event.created_by)` et ne garder ce responsable que s'il est un membre confirmé du groupe. Sinon, laisser le champ vide et passer par la réclamation.
3. **AL-3 (moyen, à trancher par l'utilisateur)** : les deux jetons en clair sont lisibles par tous les membres confirmés de A, joueurs compris. N'importe quel joueur de A peut donc occuper le siège du capitaine B dans son propre scrim, ou faire circuler le lien spectateur. La décision du 11/12 ne prévoit pas ce cas. Proposition : limiter la lecture de `draft_series_links` au responsable, au staff et aux éditeurs du calendrier, c'est-à-dire ceux qui partagent le lien. Les joueurs de A entrent par l'app, pas par ce lien. Sinon, le Chief inscrit ce risque comme accepté dans DECISIONS.

**Remarques non bloquantes**
- `draft_autolink_on_update` et `on_delete` ne sont pas entourés d'un `exception when others`, contrairement à l'insertion. Leurs instructions sont simples, mais l'affirmation « ne fait jamais échouer l'événement » n'y est pas garantie.
- Si `draft_series_room_links` pose `opened_at` et que le budget du worker répond ensuite 429, la série passe ouverte sans salle. Les triggers ne la suppriment plus et ne la déplacent plus quand l'événement change. Le responsable peut réessayer, ce n'est donc pas un problème de sécurité, mais il vaudrait mieux poser `opened_at` après la création, ou tester le budget avant.
- Limite connue : un lien régénéré dans la salle n'est pas reporté en base. L'ancien jeton ne permet plus d'entrer dans la salle, mais `draft_series_gate` l'accepte encore et montre l'heure et les noms des équipes. C'est acceptable.
- Le 404 traité comme « série manuelle » est un repli temporaire. Une fois la migration appliquée, mieux vaut que le worker refuse un 404 (503).

**Verdict : OK pour appliquer après AL-1 et AL-2. AL-3 doit être tranché par l'utilisateur avant l'application : soit on restreint la lecture, soit le risque est inscrit comme accepté dans DECISIONS.**

### 12/12 — Contre-vérification du lien créé avec l'événement (AL-1, AL-2)

- **AL-1** : le trigger venant des scrims filtre `team_a_group_id = new.group_id`. `draft_autolink` ne lit que le scrim de `v_event.group_id`, et `ensure_event_draft_series` exige `c.group_id = v_event.group_id`. Un scrim d'un autre groupe ne touche plus la série.
- **AL-2** : le responsable est `coalesce(auth.uid(), created_by)`, gardé seulement s'il est un membre confirmé du groupe, sinon NULL. Les colonnes `holder_a_user_id` et `created_by` acceptent NULL. Avec un responsable NULL, le worker refuse la création (`rowToSeries` exige un uid) jusqu'à la réclamation par un membre.
- Remarques appliquées : les triggers update et delete ont leur garde d'exception. Le budget est pris avant `loadRoomLinks`, donc `opened_at` n'est plus posé pour une salle refusée. Une place du budget peut être perdue si la lecture des liens échoue après coup, mais ce n'est pas un problème de sécurité.
- Tests relancés : 96/0 en PGlite et 10/10 en unitaires.
- Restent ouverts : **AL-3**, à trancher par l'utilisateur, ainsi que le 404 du worker à transformer en refus après l'application.

**Verdict : OK pour appliquer après la décision sur AL-3 (restreindre la lecture des jetons, ou inscrire le risque comme accepté).**

### 12/12 — Contre-vérification d'AL-3 (lien créé avec l'événement)

- La politique `draft_series_links_read` exige un membre confirmé de A, et en plus d'être responsable de la série, membre du staff ou éditeur du calendrier. C'est la décision du 11/12 inscrite dans DECISIONS. Pas d'écriture et pas de Realtime.
- Front : `toEventDraftLink` accepte que la ligne des liens soit absente (masquée par la RLS) et ne donne alors que le lien membre, sans jeton. Une ligne présente mais malformée donne toujours null.
- Pas de changement pour le gate, `claim_draft_series` et `draft_series_room_links`. Un joueur qui devient responsable par la réclamation lit les jetons de sa seule série, comme prévu.
- Tests relancés : 100/0 en PGlite et 19/19 en unitaires (core du lien et worker).

**Verdict : OK pour appliquer 20261218000000.** À la mise en ligne, le 404 du worker doit devenir un refus.

## 12/12 — Revue de la release 2.0.0-beta.3 (front, IPC Electron, CSP, web, CORS du worker)

Revue en lecture seule du diff avant commit (HEAD 24ea7939). Le détail est dans la note de session `cyber-beta3.md`.

- **IPC** : chaque nouveau canal (`draft-library:*`, `draft-prep:*`, `draft:launch`, `draft:event-link`, `draft:ensure-event-link`, `devadmin:access-request*`, `analyst:draft-log-import`, `draftfile:*`) passe par `validatedHandle` avec un schéma zod strict, aux bornes de la base. Les droits restent ceux de la RLS et des RPC (lots 7 et 11, `admin_*` avec aal2). L'uid d'une suggestion vient de la session, jamais du renderer. `draft:launch` part du process main ; dans une app packagée, l'URL du worker est figée (`draftWorkerUrl`). Les fichiers et le PDF n'ont pas changé depuis la revue des lots 9-10.
- **Web** : le jeton est retiré du fragment par `replaceState` et gardé dans le `sessionStorage`. `devjwt` et le port local n'existent que sous `import.meta.env.DEV`. `/draft/*` est servi en `no-referrer`, `noindex` et `no-store`. `envPrefix` reste limité à `WEB_` et `MAIN_VITE_SUPABASE_`.
- **CORS du worker** (`cloudflare/draft-room/src/cors.ts`) : validé. Il ne porte que sur `/v1/series`. L'origine est comparée exactement à `https://app.asc3nd.app`, sans écho, et les origines locales ne passent qu'en `AUTH_MODE=test` (absent de `wrangler.toml`). Pas de credentials, `Vary: Origin`, et seulement POST avec `authorization` et `content-type`. `connect-src https://draft.asc3nd.app` est ajouté à `web/public/_headers`, ce qui est cohérent. Le worker doit être redéployé avant ou avec le web.
- **Desktop** : la CSP du renderer est inchangée et le renderer n'appelle aucun nouvel hôte.
- **Fonctions retirées** (annonces, MySpace) : aucun canal orphelin. Hors de cette release, cinq handlers anciens ne sont pas exposés et sont inatteignables : `prefs:get-player-filters`, `prefs:set-player-filters`, `stats:list-followed-players`, `stats:add-followed-player`, `stats:remove-followed-player`. À nettoyer plus tard.

**Verdict : OK pour la beta.3, aucun correctif bloquant.** À la mise en ligne, le 404 de `draft_series_room_links` doit devenir un refus une fois 20261218000000 appliquée.

## 12/12 — Revue du plan anti-copie (`docs/notes/PLAN_ANTI_COPIE.md`)

Revue en lecture seule, sans rien changer en production. Ce que j'ai vérifié :
- `origin` = `ExCiiD/nexusmind` ; deux checkouts (`NexusMind`, `nm-release-41`, worktree du même dépôt) ; 7 branches, 113 tags.
- Le secret scanning GitHub est **désactivé** sur le dépôt (l'API répond 404).
- Recherche rapide dans l'historique de toutes les branches (clés Riot, GitHub, Google et Anthropic, `service_role`, clés privées) : une seule trace, une donnée de test factice (`28d603aa`). Aucun `.env`, `.pem` ni `.key` n'a jamais été commité.
- Le relais vérifie le JWT localement (`jwtVerify`, secret ou JWKS), donc un claim personnalisé sera lisible.

- **§ 1, option A : OK, avec quatre points à corriger avant l'opération.**
  - A1. Le ruleset du dépôt public doit couvrir **les tags autant que les branches**. Pousser un tag depuis un checkout du code enverrait les commits du code, qu'on pourrait alors parcourir et télécharger en zip. Branches `~ALL` : bloquer créations, mises à jour, suppressions et force push. Tags : bloquer mises à jour et suppressions. Tester aussi le blocage des créations : il est probable qu'il empêche `gh release create`, qui crée le tag par l'API. Dans ce cas, A2 reste la protection.
  - A2. Ajouter un garde-fou côté poste qui ne dépend pas de l'`origin` : `git config --global url."https://push-interdit.invalid/".pushInsteadOf https://github.com/ExCiiD/nexusmind`, plus la variante `git@github.com:ExCiiD/nexusmind`. Tout push vers le dépôt public échoue alors, même depuis un clone oublié. `gh release create --repo` passe par l'API et n'est pas touché.
  - A3. Scan de secrets : **activer le secret scanning du dépôt (gratuit tant qu'il est public) avant de le rendre privé**, puis lancer `gitleaks detect --log-opts="--all"` sur toutes les branches et tous les tags. Ma recherche ne remplace pas ce scan. Tout secret trouvé se révoque, même une fois le dépôt privé : le code est public depuis mars, des copies existent (clones, archives publiques).
  - A4. Dépôt de releases : désactiver Issues, Wiki, Projects et Actions, sans secret. `release.ps1` utilise un token fine-grained limité à `contents:write` sur ce dépôt. Activer les releases immuables si le compte le permet : l'exe n'est pas signé, et le `sha512` de `latest.yml` est le seul contrôle d'intégrité.
  - L'ordre des étapes est bon : `set-url` avant la création du nouveau dépôt, et le retour arrière est possible. Retirer `--target` est correct.
  - Note : `docs/` (cet audit compris) et les migrations sont publics depuis mars. Aucun reste ouvert de gravité moyenne ou plus n'y figure, donc rien à faire de plus.
- **§ 4.1, claim `beta` : OK sur le principe, à corriger dans l'implémentation.**
  - Le hook est de préférence en `security invoker`, avec des droits explicites : `grant usage` sur `private` et `select` sur `private.beta_access` à `supabase_auth_admin`, `grant execute` à `supabase_auth_admin`, et `revoke execute` de `public`, `anon` et `authenticated`. Sinon, il serait appelable en RPC et dirait qui a l'accès. En `definer`, mêmes `revoke` et `search_path=''`.
  - Il ne doit jamais échouer : une erreur bloque toutes les connexions et tous les rafraîchissements, donc panne générale. `coalesce`, aucun `raise` ; test PGlite ; essai sur une branche Supabase d'abord.
  - Le relais n'accepte que `payload.beta === true` au premier niveau, jamais `user_metadata`, que l'utilisateur peut modifier.
  - Déploiement : activer le hook, attendre plus d'une heure (expiration des jetons), **puis** faire appliquer la règle par le relais. Sinon, tout le monde est bloqué jusqu'au rafraîchissement.
  - Portée : cela ne ferme que le relais Riot. La RLS (équipes, sync, draft), les fonctions Edge et le worker draft acceptent toujours tout compte authentifié. Accepter ce reste explicitement, ou ajouter plus tard un `private.has_beta()` lu depuis `auth.jwt()` sur les chemins principaux.
- **§ 4.2 : OK.** Le risque est accepté : tout ce qui a de la valeur en ligne est contrôlé côté serveur.
- **§ 5 : OK.**
  - Minifier le process principal : oui.
  - Bytecode V8 : oui, en build de test, à condition que :
    - la sortie du process principal soit en CommonJS (exigé par `bytecodePlugin`) ;
    - le test se fasse sur l'exe empaqueté, sur une machine propre : un bytecode rejeté par V8 donne des fonctions vides, donc un crash ;
    - le fusible d'intégrité de l'asar reste allumé ;
    - aucune source map ne soit livrée.
  - Le gain est réel mais limité : chaînes et constantes numériques (les seuils) restent lisibles avec un désassembleur.
  - Refus de `javascript-obfuscator` : d'accord (faux positifs antivirus sur un exe non signé, traces illisibles).
- **§ 2 : OK côté sécurité.**
  - La réserve de l'art. L.122-6-1 CPI est bien posée, dans la LICENSE et dans les conditions.
  - Ajouter une ligne de contact sécurité (signaler une faille), pour que l'interdiction de décompiler ne décourage pas les signalements.
  - Livrer `THIRD_PARTY_NOTICES` avant la release, en vérifiant si la build FFmpeg est LGPL ou GPL (GPL : offre des sources).
  - Hors Cyber : vérifier que « ExCiiD » désigne bien le titulaire des droits.

**Verdict : aucun point bloquant.** Avant l'option A : A1 à A4. Avant le § 4.1 : les règles du hook et l'ordre de déploiement.

### Complément (plan mis à jour : LICENSE commitée `c2201e7c`, ordre de l'option B)

- **Option B : OK comme solution de repli, avec trois points.**
  - Le bucket public de téléchargement doit être un **bucket séparé**. Ne jamais rendre public `nexusmind-riot-matches` : seul le quota gratuit est partagé.
  - Le token d'envoi est un token R2 limité à ce bucket, en écriture.
  - Pendant la transition (au moins deux semaines), le code reste public : l'exposition continue jusqu'à l'étape 5. C'est une raison de plus de préférer A.
- **LICENSE commitée : OK.** Une remarque : la réserve « except to the extent that applicable law expressly allows it » ne s'applique qu'à l'interdiction 4. Or l'art. L.122-6-1 protège aussi la copie de sauvegarde et l'étude du fonctionnement, qui relèvent des interdictions 1 et 4. Mieux vaut placer la réserve en tête de la liste, comme dans la clause des conditions. Ce point est mineur et n'est pas bloquant.
- **Clause des conditions (§ 2) : OK**, alignée sur la LICENSE, avec la réserve globale. Mes remarques précédentes restent valables : contact sécurité, `THIRD_PARTY_NOTICES`, titulaire des droits.

## 12/12 — Revue de la beta.4 de transition (claim `beta`, relais, bytecode ; non commitée)

Vérifications :
- PGlite `scripts/test-beta-access-claim.mjs` : tous les tests passent, rollback compris.
- vitest `riotProxyBetaGate.test.ts` : 9/9.
- SELECT en production : 7 comptes non anonymes, **7 avec `has_beta_access`, 0 sans**. Le hook n'existe pas encore.

- **1. Migration `20261219100000_beta_access_claim.sql` + rollback : OK.**
  - Les droits sont corrects : `security invoker`, `search_path=''`, `execute` retiré de `public`, `anon`, `authenticated` et `service_role` et accordé à `supabase_auth_admin` seulement. Celui-ci n'a ni accès aux tables ni accès à `has_beta_access` (definer, existant) pour les autres rôles.
  - Le claim est écrit au premier niveau et recalculé à chaque fois : une valeur injectée est écrasée.
  - Comportement en cas d'échec : une erreur pendant la vérification de l'accès donne `beta: false` ; toute autre erreur renvoie l'événement tel quel, donc sans `beta`, et le relais refuse. La connexion reste possible, le relais reste fermé. C'est le bon sens.
  - Le rollback rappelle de désactiver le hook d'abord.
- **2. Relais : OK. Un point à corriger AVANT de passer `REQUIRE_BETA_CLAIM` à `on` (pas avant la beta.4).**
  - Seul `user.beta === true` passe. Le contrôle vient après le 401, sur les deux seules routes (`handleRequest`, `handleBracket`), avant les limites. Le défaut est `off`.
  - Côté app : le 403 `beta_required` est reconnu avant la reprise sur une autre région, desktop et web.
  - **B1 :** aucun chemin du **lien d'équipe** n'écrit dans `private.beta_access`. GI1 exclut même ces comptes du remplissage initial, et seuls `redeem-invite` et le lien d'invitation appellent `grant_beta_access`. Une fois le contrôle allumé, un joueur **accepté** dans une équipe par le lien d'équipe recevrait `beta: false` et serait refusé par le relais. Aucun compte n'est concerné aujourd'hui (0 sans accès). Correctif : accorder l'accès à la confirmation du membre (`grant_beta_access(..., 'team_link')` dans le même chemin que l'insertion dans `group_members`), ou ajouter dans `has_beta_access` une appartenance confirmée.
  - Rappel : `REQUIRE_BETA_CLAIM` est une variable de `wrangler.toml`. L'allumer passe par le fichier et un déploiement : une valeur réglée dans le tableau de bord serait écrasée au déploiement suivant.
- **3. Bytecode et minification du process principal : OK** pour la beta.4. Sortie CommonJS, sans source maps, `keepNames`. L'exe empaqueté démarre et le worker minimap fonctionne.
  - Aucun usage de `Function.prototype.toString` dans `electron/main`.
  - Antivirus non testé : avant publication, passer l'installeur dans VirusTotal ou Defender sur une autre machine.
- **Hors revue.**
  - **G1 :** `git-push-guard.ps1` met `excid/ascend` comme variante minuscule, mais la minuscule de `ExCiiD` est **`exciid`**. Cette variante n'est donc pas couverte. `pushInsteadOf` est sensible à la casse, et GitHub ne l'est pas : le ruleset côté serveur (A1) reste la vraie protection.
  - Le contrôle du nom du titulaire dans `release.ps1` et `THIRD_PARTY_NOTICES` (FFmpeg GPLv3 avec offre de source) sont bons.

**Verdict : aucun point bloquant pour la beta.4.** À corriger : G1. B1 doit être corrigé avant d'allumer `REQUIRE_BETA_CLAIM`.

## 12/12 — Revue de 20261220100000_team_eval_grid_player_evals (grille d'équipe, évaluations des joueurs)

PGlite `scripts/test-team-eval.mjs` : 55 PASS, 0 FAIL, rollback compris. Rien n'est appliqué en production.

Les six points demandés sont **OK** :
- **Lecture par le joueur :** seulement ses rounds (`player_id = uid`), `visible_to_player`, et tant qu'il est membre du groupe. Le contrôle est le même pour les rounds et pour les notes (`can_read_eval_round`).
- **Écriture des notes :** seulement l'auteur, tant qu'il a `can_manage_trials`. L'auteur est forcé par le trigger ; les clés, le groupe et le joueur sont immuables.
- **Grille :** lue par les membres, écrite par `can_manage_trials`, jamais supprimée.
- **Clé étrangère `(group_id, family_key)` :** pas de référence d'un groupe à l'autre.
- **Mode DevAdmin :** passe par `group_role` et `has_group_role`, comme les autres tables.
- **Realtime :** INSERT et UPDATE sont filtrés par la RLS.

Corrections :
- **TE-1 (moyen, à corriger avant d'appliquer) :** il manque `revoke truncate, references, trigger on public.team_eval_families, public.team_eval_criteria, public.player_eval_rounds, public.player_eval_scores from authenticated;`. Les privilèges par défaut de Supabase donnent TRUNCATE à `authenticated`, et TRUNCATE ignore la RLS : n'importe quel compte connecté pourrait vider les évaluations de tous les groupes. C'est la même convention que L7-1 et L11-3. Ajouter un test PGlite qui vérifie `has_table_privilege('authenticated', …, 'TRUNCATE') = false` après avoir rejoué les privilèges par défaut.
- **TE-2 (faible, recommandé) :** le trigger BEFORE INSERT de `player_eval_rounds` s'exécute avant la vérification de la RLS. Un compte sans droit peut donc distinguer `NOT_A_MEMBER` d'un refus RLS, et savoir si un utilisateur est membre d'un groupe dont il connaît les deux uuid. Correctif : commencer le trigger par `if not private.can_manage_trials(new.group_id) then raise exception … using errcode = '42501'`. Même remarque, sans enjeu, pour `LIMIT` dans `team_eval_grid_guard`.
- **TE-3 (faible) :** les plafonds de 12 catégories et 60 critères comptent sans verrou : deux insertions simultanées peuvent les dépasser. Ajouter `pg_advisory_xact_lock(hashtext('team_eval_grid:' || new.group_id))`, comme pour les plafonds du Drafter. Les notes par round et les rounds par groupe n'ont **aucun plafond** : seul le staff écrit, mais un plafond (par exemple 80 notes par round, 2 000 rounds par groupe) évite les gonflements.
- **Remarques sans correction :**
  - DELETE en Realtime : c'est le reste M1 connu, seule la clé primaire part (`round_id`, `criterion`).
  - Un gestionnaire du roster qui n'est pas l'auteur peut changer `note` et `lane` d'un round en plus de la visibilité. Le trigger le permet, et la conception dit visibilité seulement : si ce n'est pas voulu, limiter le non-auteur à `visible_to_player`.

**Verdict : go après TE-1.** TE-2 et TE-3 sont recommandés dans la même passe.

### Recontrôle (TE-1 à TE-3, et décisions de l'utilisateur du 12/12)

PGlite : 70 PASS, 0 FAIL. Le rollback supprime aussi `my_team_evaluations`, `can_edit_team_grid` et `player_eval_scores_guard`.

- **TE-1 : corrigé.** TRUNCATE, REFERENCES et TRIGGER sont retirés à `authenticated` sur les 4 tables, avec un test.
- **TE-2 : corrigé.** `FORBIDDEN` (42501) sort avant toute recherche : la réponse est la même que la cible soit membre ou non.
- **TE-3 : corrigé.** Un verrou advisory protège chaque plafond (grille par groupe, 2 000 rounds par groupe, 80 notes par round).
- **`AUTHOR_ONLY` : corrigé.** Un gestionnaire qui n'est pas l'auteur ne change que la visibilité.
- **Auteur masqué côté joueur : OK.**
  - Les policies select des rounds et des notes sont réservées au staff (`can_read_trials`). Le joueur ne reçoit donc plus non plus d'événements Realtime sur ces tables.
  - `my_team_evaluations` est en definer, `search_path=''`, sans `created_by`. Elle filtre sur `player_id = auth.uid()`, `visible_to_player` et l'appartenance actuelle au groupe. `p_group` ne sert qu'à filtrer.
  - Remarque fonctionnelle : la jointure est interne, donc un round visible sans note n'apparaît pas au joueur, même avec une note de round. Mettre un `left join` si c'est voulu.
- **Grille réservée à l'owner et au head coach : OK.** `can_edit_team_grid` remplace l'ancien droit dans les policies insert et update des deux tables ; la lecture reste ouverte aux membres.
- **Restes négligeables, acceptés :**
  - `player_eval_scores_guard` ne s'applique qu'à l'insertion. Un UPDATE qui déplace des notes vers un autre round du même auteur pourrait dépasser le plafond de 80, mais seulement par l'auteur, déjà limité par la RLS.
  - Les triggers de plafond prennent leur verrou avant la vérification RLS. Le `LIMIT` de la grille révèle seulement qu'un groupe a atteint 12 ou 60, à qui connaît son uuid.

**Verdict : go pour appliquer 20261220100000** (après le go de l'utilisateur).

## 12/12 — Revue de l'IPC d'export des stats (`electron/main/ipc/statsExport.ipc.ts`, non commitée)

**Ce qui est bien fait :**
- Le chemin vient uniquement de `showSaveDialog`.
- L'extension est imposée par une liste fermée et ajoutée si l'utilisateur en tape une autre (`x.exe` devient `x.exe.csv`).
- Le nom proposé est nettoyé.
- Les schémas zod sont stricts (tuple, enum, plafonds) : 12 Mo pour le base64 du PNG, avec la signature vérifiée ; 8 Mo pour le texte ; 4 Mo pour le HTML.
- Rien n'est lu et rien n'est envoyé.
- Le preload n'expose que les deux canaux.
- Fenêtre PDF : `sandbox`, `contextIsolation`, `javascript:false`, sans preload, `will-navigate` et `window.open` bloqués, `destroy` dans un `finally`.
- Texte : tout passe par `esc` (`matchupExportCore`), l'accent est une constante et le CSV passe par `csvCell`.

**Correctifs :**
- **SE-1 (faible, défense en profondeur) :** la fenêtre cachée du PDF peut encore charger des ressources réseau si le HTML en contient un jour : `<img src=https…>`, `url()` en CSS, `<meta http-equiv=refresh>`. Le HTML d'aujourd'hui n'en contient aucune, mais le main ne doit pas dépendre du renderer pour cela.
  - Donner à la fenêtre une partition en mémoire dédiée (`partition: 'statsexport-pdf'`, sans `persist:`), et y annuler par `session.webRequest.onBeforeRequest` toute URL qui ne commence pas par `data:`.
  - Ajouter dans `pdf.ts` un `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`.
- **SE-2 (faible) :** `img()` et les `@font-face` de `card.ts` acceptent n'importe quelle URL. Les limiter à `data:image/` et `data:font/` (ou `data:application/font`), en laissant de côté une ressource qui ne commence pas ainsi. Le SVG exporté reste alors autonome, et un SVG ouvert ailleurs ne contacte aucun hôte.
- **SE-3 (mineur) :**
  - Rattacher les deux boîtes de dialogue à la fenêtre qui fait la demande (`BrowserWindow.fromWebContents(e.sender)`), plutôt qu'à la fenêtre qui a le focus.
  - Prévoir un délai maximal, par exemple 20 s, sur `loadURL` et `printToPDF`, pour qu'une fenêtre cachée ne reste jamais ouverte.

**Remarque retirée (corrigée le 12/12) :** j'avais écrit que le `connect-src` du web n'autorisait pas `ddragon.leagueoflegends.com`. C'était faux : `web/public/_headers` l'autorise, comme la CSP du desktop. Ma recherche avait tronqué la ligne.

**Verdict : OK après SE-1 et SE-2**, SE-3 dans la même passe si possible. Rien de bloquant côté écriture de fichiers.

### Recontrôle (SE-1 à SE-3)

- **SE-1 : corrigé.**
  - La fenêtre PDF a sa partition en mémoire `statsexport-pdf` : toute requête autre que `data:` est annulée et toute permission refusée.
  - `pdf.ts` porte une CSP meta `default-src 'none'`.
- **SE-2 : corrigé.** `img()` et `@font-face` n'acceptent que `data:image/` et `data:font/` (ainsi que `data:application/font…`).
- **SE-3 : corrigé.** Les boîtes sont rattachées à `fromWebContents(e.sender)`, avec un délai maximal de 20 s sur le chargement et l'impression.

**Verdict : OK.**

## 12/12 — Revue de 20261222100000_staff_linked_accounts (comptes reliés par le staff) + `resolve-staff-linked-account`

PGlite `scripts/test-staff-linked-accounts.mjs` : tout passe, rollback et ré-application compris. Rien n'est appliqué ni déployé.

**Ce qui est bien fait :**
- Aucune écriture client : `revoke all` puis `select` seul, ce qui retire aussi TRUNCATE.
- Le puuid n'est jamais fourni par un client. Il vient de la fonction Edge (service role) ou du `match_json` d'une session **du groupe**, avec un contrôle `NOT_IN_GAME` et `SAME_GAME`.
- La garde BEFORE ne dépend pas de l'écrivain : « main wins », compte vérifié d'un autre utilisateur, main d'un autre invité, refus.
- Libération dans l'autre sens, par trigger AFTER sur `group_members` et `member_riot_accounts`.
- Index uniques par puuid et par Riot ID normalisé.
- Plafonds 10/100 sous verrou advisory. Pas de Realtime.
- `refuse_staff_linked_account` est réservée à la cible : la réponse `NOT_FOUND` est la même dans tous les cas, et le refus est définitif car le staff ne peut ni supprimer ni réécrire un refus.
- Fonction Edge :
  - CORS sur liste ;
  - `getUser` ;
  - rôle lu comme `has_group_role` (`role` + `staff_roles`) ;
  - 404 hors du groupe ;
  - Riot ID encodé (règle RI1) ;
  - écriture conditionnée à l'état lu ;
  - le statut final est celui que la garde a décidé.

**Points demandés :**
- **(a) Compte d'un tiers attaché à un joueur : acceptable.** Ce sont des données Riot publiques, que le staff peut déjà scouter, et le joueur confirmé peut refuser. Condition côté app : le lien doit être **visible pour le joueur** (« relié par X », avec le bouton Refuser), idéalement avec une notification. Sinon le refus reste théorique. Pour un invité, le staff est seul responsable, ce qui est accepté.
- **(b) Côté client : OK sous conditions.**
  - Ces comptes sont marqués comme reliés par le staff dans les comptes locaux.
  - Ils sont relus à chaque ouverture et **retirés localement** quand le lien disparaît : délien, refus, départ du groupe ou statut `conflict`/`refused`.
  - Ils ne sont jamais republiés dans `member_riot_accounts`, ni repris d'une sauvegarde cloud qui les republierait.
- **(c) Lecture ouverte au groupe avec `linked_by` : OK.** C'est la même portée que `member_riot_accounts` (`shares_group_with`). À savoir pour l'utilisateur : les smurfs d'un joueur sont visibles de tout le groupe, candidats en essai compris.

**Correctifs :**
- **SL-1 (faible-moyen, intégrité) :** aucun trigger de libération sur `group_guest_players`. Si le main d'un invité est vérifié **après** qu'un lien du staff a donné ce puuid à un autre joueur du groupe, les parties comptent pour les deux. Ajouter la même libération (même groupe, `target_guest_id` différent, invité non fusionné) sur insert et update de `puuid`/`puuid_status`.
- **SL-2 (faible) :** le garde-fou DevAdmin n'est pas posé sur les deux nouvelles tables. La convention de 20261211100100 dit de terminer par `select private.devadmin_guard_all();`. Sans lui, un admin qui a une vue ouverte peut encore appeler les RPC d'écriture dans ses vrais groupes. Même oubli dans 20261220100000 (évaluations d'équipe) : l'ajouter aux deux, ou faire que le Chief relance `devadmin_guard_all()` après chaque application.
- **SL-3 (faible, à décider) :**
  - Un refus fait quand le lien n'était pas encore résolu (puuid null) ne bloque que par Riot ID. Après un changement de Riot ID, le même compte peut être relié de nouveau. À accepter, ou résoudre le puuid du refus quand la fonction Edge le connaît.
  - Les liens vers un invité ensuite **fusionné** restent sur l'invité. Les transférer au membre (en repassant par la garde, refus compris) ou les supprimer à la fusion.

**Verdict : go après SL-1 et SL-2**, SL-3 au choix. Les conditions (a) et (b) sont à tenir dans l'app.

### Recontrôle (SL-1 à SL-3, et conditions (a) et (b))

PGlite : tout passe, rollback et ré-application compris.

- **SL-1 : corrigé.** `staff_links_release_on_guest_main` passe en `conflict` les liens du même groupe vers une autre cible, quand le main d'un invité non fusionné devient vérifié.
- **SL-2 : corrigé.** `select private.devadmin_guard_all();` termine la migration. Rappel au Chief : l'ajouter aussi à 20261220100000, ou le relancer après l'avoir appliquée.
- **SL-3 : corrigé.**
  - La garde refuse aussi par Riot ID tant que le refus n'a pas de puuid, puis lui donne le puuid résolu.
  - `staff_refusal_applies` passe en `refused` les liens existants dès qu'un refus apprend son puuid.
  - `resolveRefusal` (fonction Edge) n'est accessible qu'au joueur qui a refusé : 404 pour les autres. L'écriture se fait sous condition `puuid is null`, et un doublon supprime le refus en double sans jamais retirer le blocage.
  - À la fusion d'un invité, ses liens passent au membre par un UPDATE de la cible, qui repasse par la garde (membre, refus, « main wins »).
  - Reste accepté : si le compte a changé de Riot ID entre le refus et sa résolution, le puuid trouvé peut être celui d'un autre compte. Cela ne bloque alors qu'un lien vers ce joueur, sans effet ailleurs. Autre reste : le plafond de 10 liens par joueur n'est pas revérifié à la fusion.
- **(a) et (b) : tenus côté app**, d'après la session qui les a écrits. Je ne les ai pas relus dans le code client. Le lien est affiché avec un refus confirmé. `myStaffTiedPuuids` empêche toute republication, même depuis une sauvegarde cloud. Les comptes locaux sont retirés quand le lien n'est plus vérifié. La notification est proposée pour plus tard.

**Verdict : go pour appliquer 20261222100000 et déployer `resolve-staff-linked-account`**, après le go de l'utilisateur.

## 12/12 — Revue de 20261221100000_trial_close_drops_tryout (un essai clos retire le rôle `tryout`)

Correction de mon rappel précédent : 20261220100000 se termine bien par `devadmin_guard_all()` (ligne 326).

- **Sécurité : OK.**
  - Trigger AFTER `update of status` en `security definer`, avec `search_path=''`, `revoke` de `public`, `anon` et `authenticated`.
  - Il ne s'exécute que sur une transition vers `kept` ou `rejected`, déjà réservée à `can_manage_trials` par la RLS de `trial_candidates`.
  - Il ne touche que `roles`, le rôle de roster (starter, sub, tryout), jamais `role` ni `staff_roles` : **aucune élévation de droits possible**.
  - Il est limité au même groupe et à la personne du dossier, et seulement si elle porte `tryout` sans autre essai ouvert.
  - Un membre garde toujours au moins un rôle. Les invités fusionnés sont exclus.
  - Pas de nouvelle table, donc pas de garde DevAdmin à ajouter.
  - Les XP de staff (`member_roles`) restent dédoublonnés par `staff_xp_pay_row`, et il n'y a pas de boucle possible : `tryout` disparaît après le premier passage.
  - Rollback correct.
- **À savoir (décision utilisateur, déjà notée « PROPOSAL » dans le fichier) :** l'assistant coach, qui a `can_manage_trials` mais pas `can_manage_roster`, fait passer un joueur de `tryout` à `sub` en le marquant gardé. C'est un petit changement de roster qu'il ne pouvait pas faire jusqu'ici. Acceptable si « gardé = sub » est confirmé.
- **À corriger (TC-1, faible) :** aucun test PGlite ne couvre ce trigger. Ajouter à `scripts/test-tryouts-guests.mjs` :
  - un essai rejeté qui retire `tryout` ;
  - un essai gardé qui donne `sub` ;
  - le cas d'un autre essai ouvert qui garde le rôle ;
  - un membre dont `tryout` est le seul rôle ;
  - le cas d'un invité fusionné ;
  - le rollback.

**Verdict : go après TC-1** (les tests), sous réserve que l'utilisateur confirme « gardé = sub ».

### Ajout : notification `staff_account_linked` (point (a))

PGlite d'après la session : 79/79, rollback compris.

- **Liste des types : OK.** Je l'ai comparée à `pg_get_constraintdef` en production (SELECT, 12/12) : identique, plus `staff_account_linked`. Aucune autre migration en attente ne réécrit cette liste. Le rollback supprime les notifications de ce type, puis remet la liste de production.
- **Trigger : OK.**
  - `staff_link_notify` est en definer, avec `search_path=''`, `revoke` fait.
  - Il passe par `private.notify` (préférences, heures calmes).
  - Il n'envoie qu'à la cible membre, seulement quand le lien devient `verified`, jamais à un membre du staff qui relie son propre compte.
  - Il n'envoie qu'une fois par lien et par cible.
- **Contenu : OK.** `linkId`, le Riot ID, le nom du groupe et `byName` ne sont lus que par le destinataire (RLS de `notifications`). Le refus depuis la cloche passe par `refuse_staff_linked_account`, qui revérifie que l'appelant est la cible.
- **N-1 (faible, recommandé) :** un membre du staff peut répéter délier/relier, ce qui envoie une notification à chaque nouveau lien. Le plafond de 10 liens ne joue pas, puisque chaque délien libère une place. Ajouter un dédoublonnage dans `staff_link_notify` : ne pas renvoyer si une notification `staff_account_linked` pour la même cible et le même Riot ID (ou le même groupe) existe depuis moins de 24 h.

**Verdict : OK pour l'ajout, N-1 recommandé.** Le go global de 20261222100000 tient toujours.

### Recontrôle 20261221100000 (TC-1 et bloc d'exception GROUP_FULL)

- **Tests TC-1 : faits** (20/20 d'après la session roster). L'utilisateur a confirmé « gardé = sub ».
- **Bloc d'exception : OK.**
  - Il n'attrape que `P0001` dont le message est exactement `GROUP_FULL`, l'erreur que lève `group_caps_guard` (20261212100000) quand les places de sub sont prises. Toute autre erreur est relancée par `raise;`.
  - Le sous-bloc annule seulement la mise à jour des rôles : le joueur garde `tryout`, et le statut `kept` est enregistré.
  - Rien d'autre n'est avalé. Aucun contournement de plafond n'est possible, puisque l'échec laisse les rôles intacts.

**Verdict : go pour appliquer 20261221100000.**

## 12/12 — Revue de la release 2.0.0-beta.5 (diff `origin/main..` + non commité, 117 fichiers, hors docs/site/migrations)

1. **IPC d'export (`statsExport.ipc.ts`) : OK.** SE-1 à SE-3 sont bien dans le diff :
   - partition `statsexport-pdf` qui ne laisse passer que `data:`, toute permission refusée ;
   - `fromWebContents(e.sender)` ;
   - délai de 20 s ;
   - CSP meta du PDF ;
   - `safeImage` et `safeFont`, testés avec des URL `https://` refusées.

   Le preload n'expose que les deux canaux.
2. **IPC `teamEval` et `staffLinks` : OK.**
   - Tous les handlers passent par `validatedHandle` avec des tuples zod stricts (uuid, puuid regex, `max(80)` notes, `max(50)` joueurs).
   - Les droits restent côté serveur (RLS et RPC), sans service role côté client.
   - Contrôle croisé : aucun canal du preload sans handler, aucun handler sans preload, pour `staffLinks`, `team-grid`, `player-evals`, `statsexport`, `trials` et `roster`.
3. **Comptes reliés en local (`cloud/staffLinks.ts`, `staff-linked-local.json`) : OK.**
   - Le fichier est dans `userData` et ne contient que des puuids.
   - Seuls les comptes que la synchro a ajoutés sont retirés : `Account` n'a aucune relation en cascade, donc rien d'autre n'est perdu.
   - La publication (`linkedAccounts.ts`) exclut les puuids ajoutés par la synchro et ceux liés par un lien ou un refus (`myStaffTiedPuuids`).
4. **Front : OK.**
   - Échappement par `esc` ; `csvCell` contre l'injection de formules.
   - `assertSafeColumns` refuse puuid, données brutes et préparation de draft.
   - Pseudos adverses masqués par défaut (`publicCard`).
   - Presse-papiers et téléchargement seulement sur action de l'utilisateur.
   - `MyEvalTab` et `my_team_evaluations` sans auteur.
   - La grille du staff part dans les données et le PDF, jamais dans l'image (CompareView).
   - Aucun `innerHTML`, `dangerouslySetInnerHTML`, `eval` ni `openExternal` ajouté.
5. **Web : OK.** Les mêmes cœurs partagés et les mêmes RPC. Aucun nouvel hôte.
6. **CSP : inchangée** (ni `index.html` ni `_headers` dans le diff). L'icône DDragon et les polices `data:` sont déjà autorisées des deux côtés.
7. **`release.ps1` : mieux qu'avant.** `-PublishOnly` envoie les fichiers de `release/` octet pour octet, l'installeur scanné, après avoir vérifié que le `sha512` de `latest.yml` est celui de l'exe. `latest.yml` part en dernier.

**Non bloquant :**
- **B5-1 (faible) :** dans `syncStaffLinkedLocal`, si `myStaffTiedPuuids` échoue (`.catch(() => [])`), un compte lié par le staff revenu d'une sauvegarde cloud peut être republié dans `member_riot_accounts`. C'est sans effet côté serveur : même utilisateur, la garde ne libère pas le lien et rien ne fuit. Mieux vaut quand même **ne pas publier** quand la liste liée n'a pas pu être lue (renvoyer un signal d'échec et sauter `syncMyLinkedAccounts`).
- **B5-2 (déjà là avant, hors sécurité) :** `csvCell` préfixe aussi les nombres négatifs d'une apostrophe (`'-3`), ce qui les transforme en texte dans Excel. Préfixer seulement les cellules texte.

**Verdict : go pour la beta.5.** B5-1 est recommandé avant le commit s'il est rapide, sinon dans la suivante.

## 12/12 — Avis court : parties à puuid factice (`lcu-unknown-N`) et comptes reliés (beta.6)

**OK pour (a) et (b).**
- (a) : nom **et** tag doivent correspondre quand les deux côtés ont un tag. La comparaison doit être normalisée (casse, espaces, NFC), comme `riotIdPath`.
- (b) : les puuid factices sont ignorés dans `matchParticipantToMember`.
- Le serveur ne peut pas être trompé : `staff_link_session_account` refuse un puuid hors de `^[A-Za-z0-9_-]{20,100}$`, donc tout `lcu-unknown-N`. Le seul chemin est `staff_link_account` par Riot ID, résolu par la fonction Edge. `isRealPuuid` doit rester au moins aussi stricte que ce motif, et un puuid factice ne doit jamais être envoyé à la RPC de session.
- L'effet de bord de (a) (tag changé depuis la partie) est acceptable.
