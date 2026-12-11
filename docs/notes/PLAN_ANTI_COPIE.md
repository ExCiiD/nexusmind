# Plan anti-copie (12/12/2026)

Demande de l'utilisateur (INBOX 12/12, « Protection contre la copie ») : empêcher que d'autres copient Ascend avant d'ouvrir la bêta fermée à plus de monde. **Plan seulement : rien n'est changé en production.** Le Chief le présente à l'utilisateur ; chaque étape attend son go.

## 0. Constat (vérifié le 12/12)

- `ExCiiD/nexusmind` est **public, sans licence**, depuis le 29/03/2026 : tout le code source, l'historique git, `docs/` (moteur, recherches, décisions, **audits de sécurité**), `supabase/migrations` (schéma, RLS) et les workflows CI.
- Trafic GitHub sur 14 jours : **249 clones (87 uniques)**, 17 vues (10 uniques), 0 fork, 0 étoile. Beaucoup de clones sont sans doute des robots, mais **ce qui a été public depuis mars peut déjà avoir été copié** : le plan protège la suite, il ne rappelle pas les copies passées.
- Sans licence, la loi protège déjà le code (droit d'auteur : personne n'a le droit de le copier ou de le réutiliser). Le problème est pratique : le code est lisible et téléchargeable en un clic.
- Le même dépôt sert à l'auto-update (`electron-builder.yml` : `provider: github`, `owner: ExCiiD`, `repo: nexusmind`, prerelease) et aux liens de téléchargement : site (`site/src/release.mjs`, `site/src/client/main.js` qui interroge `api.github.com`), web app (`web/src/useLatestRelease.ts`, CSP `connect-src https://api.github.com` dans `web/public/_headers`), notes de version dans l'app (`electron/main/autoUpdatePolicy.ts` `releaseNotesUrl`), `scripts/release.ps1` (`gh release create --repo ExCiiD/nexusmind --target <commit source>`).
- Chaque release GitHub expose aussi automatiquement le **code source du tag** (« Source code (zip) ») : tant que les installeurs sont publiés dans le dépôt du code, le code reste téléchargeable.

Ordre de valeur des fuites : **1) le dépôt public** (tout, en clair, avec la doc) ≫ 2) `app.asar` (code compilé, process principal non minifié) > 3) le bundle de la web app.

## 1. Dépôt privé : où mettre installeurs et `latest.yml`

Les apps installées (beta.1, beta.2, beta.3) ont `app-update.yml` figé dans leurs ressources : elles liront **toujours** `github.com/ExCiiD/nexusmind/releases.atom` puis `…/releases/download/vX/latest.yml`. Rendre `nexusmind` privé sans précaution casse leurs mises à jour (404 non authentifié).

### Option retenue (décision de l'utilisateur, 12/12) : dépôt public `ExCiiD/ascend` pour les releases seules, beta.4 de transition

Le dépôt public qui ne contient que les releases s'appelle **`ascend`**, et `nexusmind` est l'ancien nom. Les apps beta.1 à beta.3 lisent `nexusmind` : il faut donc une **beta.4 de transition**. Elle est publiée encore sur `nexusmind`, mais son auto-update pointe vers `ascend`.

**Nom proposé pour le dépôt du code : `nexusmind-src`.** On évite `ascend-src`, et ce n'est pas qu'une question de goût. Le garde-fou git de Cyber (`pushInsteadOf`) compare des **débuts d'adresse** : une règle qui bloque les push vers `https://github.com/ExCiiD/ascend` bloquerait aussi `…/ascend-src`. Il faut aussi qu'aucun des deux noms ne soit le début de l'autre.

Coût : **0 €** (releases GitHub publiques gratuites ; Actions du dépôt privé : ~100 min/mois comptées, Windows double, pour 2 000 gratuites ; limite de dépense laissée à 0 €).

#### Ordre exact

**Étape 0 : préparation, sans prod.**
- Activer le secret scanning GitHub sur `nexusmind`, puis lancer `gitleaks detect --log-opts="--all"` sur toutes les branches et tous les tags (Cyber A3). Tout secret trouvé se **révoque**, puisque le code est public depuis mars.
- Préparer le code de la beta.4 sur une branche, sans le publier :
  - `electron-builder.yml` → `publish: { provider: github, owner: ExCiiD, repo: ascend, releaseType: prerelease }` ;
  - `electron/main/autoUpdatePolicy.ts` `releaseNotesUrl` → `ExCiiD/ascend` ;
  - `site/src/release.mjs` `REPO` (liens de téléchargement, notes de version, appel `api.github.com`) et `web/src/useLatestRelease.ts` → `ExCiiD/ascend` (la CSP `api.github.com` ne change pas) ;
  - `scripts/release.ps1` : `--repo ExCiiD/ascend`, et retirer `--target (git rev-parse HEAD)`, puisque le commit du code n'existe pas dans `ascend` (la release se tague sur le commit README du dépôt de releases).
- Tests de l'auto-update de la beta.4 : depuis une build de test, voir sur Windows qu'une app réglée sur `ascend` lit `releases.atom` et télécharge `latest.yml`.

**Étape 1 : créer le dépôt public `ExCiiD/ascend`, releases seules.**
- README + `LICENSE`, créés depuis l'interface web : aucun push depuis un checkout du code.
- Désactiver Issues, Wiki et Actions (Cyber A4).
- Ruleset sans contournement, administrateur compris : bloquer la mise à jour et la suppression de toutes les branches, et la **création, la mise à jour et la suppression des tags** (Cyber A1). Tester tout de suite qu'un `gh release create` reste possible. Si bloquer la création de tags le casse, autoriser la création de tags mais garder le blocage des branches et du push, ainsi que le garde-fou de l'étape 1 bis.
- Releases immuables si GitHub le propose. Token de publication fine-grained limité à `ExCiiD/ascend`, `contents:write` (A4).
- **1 bis : garde-fou git** sur chaque PC qui a un checkout (Cyber A2, adapté au nouveau nom) :
  `git config --global url."https://push-interdit.invalid/".pushInsteadOf https://github.com/ExCiiD/ascend`, plus la variante `git@github.com:ExCiiD/ascend`. Tout `git push` vers le dépôt public échoue, même depuis un clone oublié. Il ne touche pas `nexusmind` ni `nexusmind-src`. `gh release` passe par l'API, il n'est donc pas bloqué.
  **Prêt :** `scripts/git-push-guard.ps1` (installer / `-Check` / `-Remove`). Il pose les 6 variantes (https, ssh, deux casses du compte) et vérifie, sans réseau, que `ascend` est bloqué et `nexusmind-src` toujours poussable. Testé sur une config git isolée le 12/12. Limite : git compare la casse, donc une adresse écrite avec une autre casse que `ExCiiD` ou `excid` passerait.
- **1 ter : republier beta.3 sur `ascend`** (exe, blockmap, `latest.yml`, mêmes fichiers). Le code du site et de la web app pointe déjà vers `ascend` (beta.4 préparée le 12/12) : sans cette release, un redéploiement du site pour une autre raison donnerait un lien de téléchargement mort.

**Étape 2 : beta.4, publiée sur `ascend` ET sur `nexusmind`.**
- `npm run release` publie dans `ascend`, comme configuré.
- Puis, à la main, la même release `v2.0.0-beta.4` en prerelease sur `nexusmind`, avec **les mêmes fichiers** : `gh release upload` de l'exe, du blockmap et de `latest.yml`, envoyé **en dernier**. `latest.yml` ne contient que le nom du fichier et son sha512 : il est valable dans les deux dépôts.
- Vérifier comme une app beta.3, sans être connecté : `nexusmind/releases.atom` liste beta.4 et `latest.yml` se télécharge. Puis, après la mise à jour d'un PC de test, vérifier que l'app beta.4 lit bien `ascend` (`updater.log`).

**Étape 3 : site et web app vers `ascend`.**
- Déployer le site (`asc3nd.app`) et la web app construits à l'étape 0. Le bouton Télécharger, les notes de version et le JSON-LD pointent vers `ascend`.
- Vérifier que le téléchargement depuis le site donne bien l'installeur beta.4.

**Étape 4 : délai de transition.**
- **2 semaines au minimum.** L'app vérifie au démarrage puis toutes les 45 min, et installe en silence au premier moment sûr. Tout testeur qui lance Ascend passe donc en beta.4 dans la journée.
- Suivi : le compteur de téléchargements de `latest.yml` et de l'exe beta.4 sur `nexusmind`, et la version des sauvegardes (`cloud_backups.app_version`, dernière sauvegarde par compte). Passer à l'étape 5 quand les comptes actifs des 7 derniers jours sont en beta.4, ou à la date que choisit l'utilisateur.
- Les releases suivantes (beta.5, …) ne vont plus que sur `ascend`.

**Étape 5 : le dépôt du code devient privé.**
1. Relancer `gitleaks` sur les commits arrivés depuis l'étape 0.
2. Renommer `ExCiiD/nexusmind` → `ExCiiD/nexusmind-src`. Il est encore public quelques minutes.
3. Dans **chaque** checkout et worktree (`D:/DEV/NexusMind/NexusMind`, `nm-release-41`, les worktrees des sessions) : `git remote set-url origin https://github.com/ExCiiD/nexusmind-src.git`, puis vérifier avec `git remote -v`. La redirection de GitHub marcherait aussi, mais une adresse explicite évite les surprises.
4. Rendre `ExCiiD/nexusmind-src` **privé**. Les workflows CI continuent de tourner, dans les minutes gratuites.
5. Vérifier depuis un navigateur non connecté que `github.com/ExCiiD/nexusmind` et `…/nexusmind-src` répondent 404, et que `github.com/ExCiiD/ascend/releases` répond.

**Étape 6 : les apps restées en beta.1 à beta.3.**
- Elles lisent toujours `ExCiiD/nexusmind`. GitHub redirige l'ancien nom vers `nexusmind-src`, qui est privé : sans être connecté, la réponse est 404. Elles ne reçoivent **plus aucune mise à jour**.
- À chaque vérification, elles affichent la bannière d'erreur de mise à jour (`UpdateBanner`, état `error`, avec le message brut de GitHub) et l'écrivent dans `updater.log`. Ce n'est pas bloquant : l'app continue de marcher tant que le serveur accepte sa version.
- Remède : **réinstaller depuis le site.** L'installeur beta.4 ou plus récent écrase l'ancienne version, et les données locales (base, vidéos, réglages dans `userData`) sont gardées. À dire aux testeurs concernés (Discord, e-mail), avec le lien du site.

#### Redirections GitHub (documentation GitHub « Renaming a repository », à revérifier le jour J)

- Après un renommage, GitHub redirige l'ancien nom (pages web, API, `git clone/fetch/push`) vers le nouveau, **tant qu'aucun dépôt ne reprend l'ancien nom**. Ici, `nexusmind` → `nexusmind-src` : la redirection mène à un dépôt privé, donc 404 pour tout le monde sauf le propriétaire. Une fois la transition faite, c'est sans effet, et c'est même ce qu'on veut : l'ancien nom ne montre plus rien.
- Ne **jamais** créer un nouveau dépôt nommé `nexusmind` : il casserait la redirection et recevrait les requêtes des apps beta.1 à 3 (et un `git push` d'un checkout resté sur l'ancienne adresse).
- `ascend` est un dépôt neuf, sans redirection. Avant l'étape 1, vérifier que le nom est libre sur le compte (aucun ancien dépôt renommé depuis `ascend`).

#### Retour arrière

- Jusqu'à l'étape 4 : rien n'est privé. Si la beta.4 pose un problème, une beta.5 corrigée suit le même chemin.
- Après l'étape 5 : rendre `nexusmind-src` public et le renommer `nexusmind` rétablit l'état d'origine. Les apps beta.4 continuent de lire `ascend`.

### Option B (non retenue, repli) : Cloudflare R2 + provider `generic`

Bucket R2 public sur `dl.asc3nd.app`, `publish: provider generic`, envoi par script (`wrangler r2 object put` ou API S3).

- Coût : 0 € dans le gratuit R2 (10 Go, sortie gratuite) **partagé avec `nexusmind-riot-matches`** (le cache de matchs du relais) : vérifier sa taille avant ; garder 2 versions (~0,5 Go).
- Plus de travail et plus de risques : **release passerelle** obligatoire (beta.4 publiée sur GitHub avec la nouvelle config, attendre que les apps actives l'aient, sinon elles restent bloquées), `latest.yml` envoyé en **dernier** et jamais mis en cache (règle de cache), site + web app + CSP + notes de version à réécrire, nom du fichier de canal (`latest.yml` ou `beta.yml` en prerelease) à vérifier sur une build de test, limite de taille d'envoi de wrangler à vérifier (installeur 231 Mo).
- Seul intérêt : pouvoir un jour protéger le téléchargement derrière un compte (en-têtes de `autoUpdater`). Peu utile : l'installeur ne sert à rien sans compte validé (§ 4).

Ordre exact avec B (beta.4 de transition) :

1. Sans prod : scan de secrets ; bucket R2 + domaine `dl.asc3nd.app` + règle « pas de cache » sur `*.yml` ; script d'envoi (exe, blockmap, puis `latest.yml` en dernier) ; `electron-builder.yml` en `provider: generic, url: https://dl.asc3nd.app/` ; site, web app (`useLatestRelease`, CSP) et `releaseNotesUrl` lisent `dl.asc3nd.app` ; build de test qui se met à jour depuis un dossier de test du bucket (nom du fichier de canal vérifié).
2. Publier **beta.4** à la fois sur GitHub `ExCiiD/nexusmind` (pour que beta.1-3 la reçoivent) et sur R2 (pour la suite). Déployer le site et la web app dans la foulée.
3. Attendre que les joueurs actifs soient en beta.4 : au moins 2 semaines, suivi par le compteur de téléchargements de `latest.yml` sur GitHub et la version des sauvegardes (`cloud_backups.app_version`).
4. beta.5 publiée **sur R2 seulement** : vérifier qu'une beta.4 installée la reçoit.
5. Rendre `ExCiiD/nexusmind` privé. Les retardataires encore en beta.1-3 ne reçoivent plus rien : ils réinstallent depuis le site (leurs données locales restent).

B n'est pas retenue : même beta.4 de transition que l'option retenue, avec plus de travail (bucket, cache, script d'envoi). Cyber : bucket séparé, token limité à ce bucket (voir la revue).

## 2. Licence propriétaire et conditions d'utilisation

**Licence : déjà faite (12/12, commit `c2201e7c`).** `LICENSE` FR + EN, `"license": "UNLICENSED"` dans `package.json`, affichée « Other » par GitHub. Deux remarques à trancher par l'utilisateur, sans urgence :

- Titulaire : `LICENSE` dit « Ascend (GitHub: ExCiiD) », les conditions disent « édité par ExCiiD ». Ascend n'est pas une personne juridique : le titulaire des droits doit être une personne (l'auteur) ou une société. Aligner les deux sur la même identité (à décider par l'utilisateur, sans écrire son nom civil dans le dépôt s'il ne le veut pas : « ExCiiD, éditeur d'Ascend » suffit tant qu'il peut prouver que c'est lui).
- Composants tiers : l'installeur embarque FFmpeg 8.1 (`resources/ffmpeg-bin`, LGPL ou GPL selon la build), Electron et des dépendances npm. Leurs licences demandent de livrer leurs mentions : ajouter un `THIRD_PARTY_NOTICES` dans l'installeur.

Rappel juridique : en droit français, l'utilisateur légitime garde des droits qu'aucun contrat ne peut retirer (art. L.122-6-1 du Code de la propriété intellectuelle : observer le fonctionnement, décompiler pour l'interopérabilité). `LICENSE` les réserve déjà (« sauf dans la mesure où la loi applicable l'autorise expressément ») ; la clause ci-dessous aussi. Optionnel : une preuve d'antériorité datée (enveloppe e-Soleau de l'INPI, payante, environ 15 €, tarif à vérifier) ; l'historique git horodaté en tient déjà lieu en partie.

### Conditions d'utilisation : nouvel article (version 0.4, site `site/src/legal/` et app `src/legal/terms.*.md`)

Alignée sur les 5 interdictions de `LICENSE`, appliquée à l'app installée plutôt qu'au dépôt. L'article 9 actuel promet d'annoncer dans l'app les changements importants avant qu'ils s'appliquent : l'annonce in-app d'une nouvelle version des textes reste à construire (INBOX 11/12). Cet article entre dans la même nouvelle version que la politique 0.8.

**FR, à insérer après l'article 4 (« Usage acceptable ») :**

> ## 5. Propriété d'Ascend
>
> Ascend (l'application de bureau, l'application web, le site, leur code, les règles et les seuils de son moteur d'analyse, leurs textes, leurs visuels et leur documentation) appartient à son éditeur, ExCiiD, et est protégé par le droit d'auteur. Le détail figure dans la licence d'Ascend (fichier `LICENSE`).
>
> Nous vous accordons un droit personnel, gratuit, non exclusif et non transférable d'utiliser Ascend pour votre progression ou celle de votre équipe, tant que vous avez accès à la bêta. Ce droit ne vous rend propriétaire de rien et ne vous permet pas de céder Ascend à quelqu'un d'autre.
>
> Sauf autorisation écrite préalable de l'éditeur, et sauf dans la mesure où la loi vous y autorise expressément (notamment l'article L.122-6-1 du Code de la propriété intellectuelle), il est interdit :
> 1. de copier, reproduire ou dupliquer tout ou partie d'Ascend ;
> 2. de le modifier, l'adapter, le traduire ou en créer des œuvres dérivées ;
> 3. de le distribuer, publier, sous-licencier, vendre, louer ou mettre à disposition de quiconque, y compris son installeur ou une version modifiée ;
> 4. de décompiler, désassembler ou faire de l'ingénierie inverse de l'application, ou d'en extraire le code ou les règles depuis l'application installée ou ses paquets (`app.asar`) ;
> 5. d'en utiliser une partie pour construire, entraîner ou améliorer un autre produit ou service.
>
> L'installeur ne s'obtient que sur asc3nd.app. Une infraction entraîne la suspension ou la suppression du compte, sans préjudice des actions prévues par la loi.

**EN, same place:**

> ## 5. Ownership of Ascend
>
> Ascend (the desktop application, the web application, the website, their code, the rules and thresholds of its analysis engine, their texts, artwork and documentation) belongs to its publisher, ExCiiD, and is protected by copyright. Details are in the Ascend license (the `LICENSE` file).
>
> We grant you a personal, free, non-exclusive and non-transferable right to use Ascend for your own progress or your team's, for as long as you have access to the beta. This right does not make you the owner of anything and does not allow you to pass Ascend on to anyone else.
>
> Unless you have the publisher's prior written permission, and except to the extent that the law expressly allows it (in particular article L.122-6-1 of the French Intellectual Property Code), you may not:
> 1. copy, reproduce or mirror all or any part of Ascend;
> 2. modify, adapt, translate or create derivative works from it;
> 3. distribute, publish, sublicense, sell, rent or otherwise make it available to anyone, including its installer or a modified version;
> 4. decompile, disassemble or reverse engineer the application, or extract its code or rules from the installed application or its packages (`app.asar`);
> 5. use any part of it to build, train or improve another product or service.
>
> The installer is only available from asc3nd.app. Any breach leads to the suspension or deletion of the account, without prejudice to the remedies provided by law.

Les articles suivants sont renumérotés (5 → 6, etc.) ; vérifier les renvois internes. Si l'utilisateur change le titulaire dans `LICENSE`, reprendre le même nom ici.

## 3. Ce qui a de la valeur et se lit dans `app.asar`

`app.asar` s'ouvre avec `npx @electron/asar extract` en une commande.

- **Process principal, `out/main/index.js` (2,4 Mo) : non minifié.** Noms de fonctions et de variables intacts, seuls les commentaires disparaissent. Il contient le moteur : `electron/main/assistant/` (règles 973 lignes, poids, diagnostic, features, régression), `mistakeRules` / `mistakeDetector` / `mistakeAutoDetect` / `mistakeTiers` / `mistakeTuning`, `lanePhaseAnalyzer`, `eventExtractor`, `tempoFigures`, `minimap/minimapCore`, `seeds/mistakeTags`. Environ 7 500 lignes de logique métier, plus tous les seuils en constantes.
- **Renderer** : minifié (esbuild, `keepNames: true`, pas de source maps). Contient `scoutEngine`, `draftPrepCore`, `objectiveRuleFigures`, `teamCodexRules`, les KPIs d'Empreinte. Lisible avec un formateur, noms gardés.
- **Web app** (app.asc3nd.app) : le même code de scouting (`web/src/scoutingWeb.ts`, `api.ts`) est servi en JS à **tout visiteur**, connecté ou non (bundle statique).
- Côté serveur, déjà protégé : clé Riot (secret Cloudflare), fonctions Edge, RLS. Mais leur code et le schéma sont dans le dépôt public jusqu'au § 1.

### Ce qui pourrait passer côté serveur, et à quel prix

| Candidat | Faisable ? | Coût | Limites |
|---|---|---|---|
| Diagnostic et poids de l'assistant (`assistant/rules`, `weights`, `diagnosis`, `features`) : le plus spécifique à Ascend | Oui, en Supabase Edge Function (entrée : la timeline déjà lue par le relais) | **0 €** dans le gratuit (500 000 appels/mois, ~2 s de CPU par appel) | Plusieurs jours de travail (Back + Engine + tests) ; plus rien hors ligne ; latence ; dépendance au quota Supabase |
| Règles d'erreurs auto-détectées (`mistake*`) | Partiellement | 0 € | Utilisent des données locales (événements LCU, inputs, minimap lue dans la vidéo) qui ne partent pas sur le serveur |
| Lecture de minimap, transcription, enregistrement | Non | | Vidéo locale, poids et bande passante |
| Worker Cloudflare | Non | Gratuit limité à 10 ms de CPU par requête ; payant 5 $/mois, **au-delà du plafond** | |
| Envoyer seulement les seuils depuis le serveur | Inutile | 0 € | Ils arrivent dans la mémoire de l'app : lisibles par tout compte |

**Recommandation : pas maintenant.** Le gain réel est le § 1 (le dépôt public montre tout, docs comprises). Passer le diagnostic de l'assistant en Edge Function peut se faire plus tard, si un concurrent apparaît, sans coût.

## 4. App inutilisable sans accès validé

Ce qui existe déjà :

- Inscriptions publiques **désactivées** dans Supabase : un compte ne se crée que par un code d'accès personnel (`redeem-invite`), un lien d'invitation à usage unique (`redeem-invite-link`) ou un lien d'équipe (places limitées). Demandes d'accès par le formulaire du site (`/api/access` → `public.access_requests`) et validation dans DevAdmin › Demandes d'accès.
- L'app de bureau et la web app exigent une connexion (`CloudGate`, `src/main.tsx`).
- Le relais Riot exige un JWT Supabase valide (`cloudflare/riot-proxy/src/index.ts` `verifyUser`) : sans compte, pas de données de jeu.
- `private.beta_access` enregistre qui a l'accès (code, lien, comptes existants au 11/12).

Ce qui manque :

1. **`beta_access` n'est vérifié nulle part.** Le relais et la RLS acceptent **tout** compte authentifié. Les comptes du lien d'équipe refusés faute de place vivent ~24 h avec un accès complet, et retirer l'accès de quelqu'un oblige à supprimer son compte. Correctif : un Custom Access Token Hook Supabase (gratuit) qui ajoute `beta: true` au JWT d'après `private.beta_access` ; le relais refuse un JWT sans ce claim, `CloudGate` affiche « accès en attente ». Révocation effective au plus tard à l'expiration du jeton (1 h). Coût **0 €**. Avis Cyber requis (hook en `security definer`, `search_path` fixé).
2. Le contrôle de l'app est **côté interface** seulement : une app modifiée pourrait sauter l'écran de connexion et garder les fonctions locales (enregistrement, review). Le fusible `enableEmbeddedAsarIntegrityValidation` est déjà allumé (refuse un `app.asar` modifié), mais l'exe n'est pas signé, donc un attaquant peut aussi modifier l'exe. Acceptable : tout ce qui a de la valeur en ligne (données Riot, sync, équipes) est contrôlé côté serveur.
3. L'installeur est téléchargeable par tout le monde. Sans compte, il ne sert à rien : pas besoin de le cacher.

### Marque « bêta » : ce qui est prêt (12/12) et ordre de mise en ligne

Prêt, rien n'est en ligne :
- Migration `supabase/migrations/20261219100000_beta_access_claim.sql` : `public.custom_access_token_hook`, en `security invoker`, appelable par `supabase_auth_admin` seulement, qui lit `private.beta_claim`. Elle ne lève jamais d'erreur et pose `beta` au premier niveau du jeton. Rollback : `supabase/rollback/20261219100000_rollback.sql`. Tests PGlite : `node scripts/test-beta-access-claim.mjs <dossier pglite>`, toutes vertes, lien d'équipe compris. Revue Cyber du 12/12 : OK, rien de bloquant.
- Relais `cloudflare/riot-proxy` : `src/betaGate.ts`, vérifié sur les routes Riot et sur l'import de bracket. Le réglage `REQUIRE_BETA_CLAIM = "off"` est le réglage par défaut dans `wrangler.toml` : déployé tel quel, le relais se comporte comme avant. Tests : `tests/unit/riotProxyBetaGate.test.ts`.
- App beta.4 et web app : un 403 `beta_required` du relais affiche « Your Ascend account does not have access to the closed beta… ». Il ne déclenche plus la reprise sur une autre région, ni le message « clé Riot expirée ».

Le hook pose la marque sur **tous** les jetons, quelle que soit la version de l'app : une beta.3 reçoit `beta: true` comme une beta.4. L'ordre ne dépend donc pas de la transition, seulement de l'âge des jetons (1 h) :

1. Avant tout : vérifier en lecture que chaque compte actif a l'accès. Cyber l'a fait le 12/12 : 7 comptes non anonymes, 7 avec l'accès, 0 sans. À refaire juste avant l'étape 6 avec `private.beta_claim` : `select count(*) filter (where not private.beta_claim(id)) from auth.users where not coalesce(is_anonymous, false)`. Les comptes renvoyés seraient refusés : l'admin leur donne l'accès (`grant_beta_access(..., 'admin')`) ou accepte qu'ils le soient.
   Cyber B1 corrigé : un joueur accepté par **lien d'équipe** n'est jamais inscrit dans `private.beta_access`. Il a l'accès par son appartenance à un groupe (`private.beta_claim` = `has_beta_access` ou membre d'un groupe, la même règle que la purge des comptes du lien d'équipe). Un compte refusé faute de place n'a pas de groupe : `beta: false`.
2. Appliquer la migration (additive, sans effet tant que le hook est éteint).
3. Allumer le hook : Authentication › Hooks › Customize Access Token › `public.custom_access_token_hook`. Vérifier sur un compte de test qu'une connexion marche et que le jeton porte `beta: true`.
4. Déployer le relais avec `REQUIRE_BETA_CLAIM = "off"` (aucun changement de comportement).
5. Attendre **plus d'une heure** : tous les jetons émis avant le hook ont expiré.
6. Passer `REQUIRE_BETA_CLAIM = "on"` **dans `cloudflare/riot-proxy/wrangler.toml`**, commiter et redéployer le relais. Jamais par le tableau de bord : le déploiement suivant l'écraserait (Cyber). Retour arrière immédiat : repasser à `"off"` de la même façon.

Retour arrière complet : `REQUIRE_BETA_CLAIM = "off"`, puis éteindre le hook, puis le rollback SQL (dans cet ordre : supprimer la fonction pendant que le hook la vise bloquerait toutes les connexions).

Pas fait : l'écran « accès en attente » dans `CloudGate`. Le seul compte concerné serait un compte du lien d'équipe refusé faute de place, supprimé ~24 h plus tard ; il voit le message d'erreur Riot ci-dessus.

## 5. Obscurcissement du bundle

| Mesure | Intérêt | Risques | Avis |
|---|---|---|---|
| **Minifier le process principal** (esbuild, `keepNames` gardé) | Faible mais gratuit : constantes et structures moins lisibles | Aucun en perf ; les traces d'erreur gardent les noms | **Oui** |
| **Bytecode V8 pour le process principal** (`bytecodePlugin` d'electron-vite) | Réel : plus de JS dans `app.asar` pour le moteur ; décompiler du bytecode V8 demande des outils spécialisés | Lié à la version exacte d'Electron (livrés ensemble, donc sans effet) ; casse le code qui lit `Function.prototype.toString` ; traces d'erreur sans colonnes. Tests complets + un rapport de crash de test avant publication | **Oui, en build de test d'abord** |
| Obscurcisseur JS (`javascript-obfuscator`) | Ralentit un lecteur motivé, ne l'arrête pas | Moteur 1,5 à 3 fois plus lent, bundle ×2, traces d'erreur illisibles dans `feedback_reports`, et surtout **faux positifs antivirus** plus fréquents sur un exe non signé (SmartScreen, Defender) | **Non** |
| Renderer / web app | Déjà minifiés ; le bytecode ne s'applique pas au renderer | | En l'état |

**Fait le 12/12, beta.4 préparée.** Le process principal est minifié (noms gardés) et compilé en bytecode V8 (`build.bytecode` d'electron-vite 5, sortie CommonJS). Dans `app.asar`, il ne reste du process principal que `index.jsc` (4,7 Mo), `minimapWorker.jsc`, `chunks/minimapCore-*.jsc` et deux chargeurs de 2 lignes.
- Test sur la build empaquetée (`electron-builder --dir`), avec un profil vide (`NEXUSMIND_USER_DATA`) : l'app démarre, la base locale se crée, la fenêtre s'affiche. Démarrage → fenêtre en 1,8 s, contre 1,9 s pour la beta.2 installée.
- Le worker minimap (bytecode dans un worker thread) se charge sous Electron 45.4.1.
- **Pas vérifié** : le scan antivirus, car Defender est désactivé sur ce PC. À faire sur l'installeur beta.4 avant publication (VirusTotal, avec le go de l'utilisateur, puisque c'est un envoi à un service externe).

**Licences tierces, fait le 12/12.** `scripts/third-party-notices.mjs` écrit `build/THIRD_PARTY_NOTICES.txt`, copié dans l'installeur avec `LICENSE.txt`. Il couvre les 94 paquets npm livrés et les deux FFmpeg (8.1 et 6.1.1, builds gyan.dev **GPL v3**), avec où trouver leur source et une offre écrite de la fournir. Point d'attention : Ascend livre **deux** ffmpeg.exe (8.1 pour la capture, 6.1.1 en secours et pour la minimap). `release.ps1` refuse de construire tant que le nom légal du titulaire est un repère.

## Recommandation et ordre

1. Revue Cyber de ce plan, puis validation de la clause du § 2 par l'utilisateur (licence déjà en place, `c2201e7c`).
2. **Option retenue du § 1** : dépôt public `ascend`, beta.4 de transition, au moins 2 semaines d'attente, puis `nexusmind` → `nexusmind-src` privé (étapes 0 à 6). **0 €.**
3. Conditions 0.4 dans la prochaine version des textes (avec la politique 0.8), annoncée dans l'app ; `THIRD_PARTY_NOTICES` dans l'installeur.
4. Claim `beta` vérifié par le relais (§ 4.1). **0 €.**
5. Minification + bytecode du process principal, sur une build de test, dans une release normale. **0 €.**
6. Plus tard, si besoin : diagnostic de l'assistant côté serveur (§ 3). **0 €** dans le gratuit Supabase.

Coût total : **0 €** (seule dépense possible : e-Soleau, environ 15 €, facultative, au choix de l'utilisateur).

## Revue Cyber (12/12, aucun point bloquant)

Le détail est dans `docs/AUDIT_SECURITE.md`, section « 12/12 — Revue du plan anti-copie ». Ces points font partie du plan.

- **§ 1, option A : OK, avec 4 points à faire avant l'opération.**
  - A1 : le ruleset du dépôt public couvre aussi les **tags**, puisqu'un tag poussé depuis un checkout du code publierait le code. Tester d'abord que bloquer la création de tags ne casse pas `gh release create`.
  - A2 : garde-fou global sur chaque PC qui a un checkout : `git config --global url."https://push-interdit.invalid/".pushInsteadOf https://github.com/ExCiiD/nexusmind`, plus la variante ssh. Il protège même d'un clone oublié. **Mis à jour 12/12** : le dépôt public est désormais `ascend`, donc le garde-fou vise `https://github.com/ExCiiD/ascend` (§ 1, étape 1 bis). C'est pour ça que le dépôt du code ne s'appelle pas `ascend-src`.
  - A3 : activer le secret scanning GitHub (désactivé aujourd'hui) **avant** de rendre le dépôt privé, puis lancer `gitleaks` sur toutes les branches et tous les tags (`--all`). La recherche rapide de Cyber n'a trouvé qu'une donnée de test factice (28d603aa) ; aucun .env, .pem ni .key n'a jamais été commité. Tout secret trouvé se révoque.
  - A4 : dépôt de releases sans Issues, Wiki ni Actions. Token fine-grained limité à `contents:write`. Releases immuables si GitHub le permet.
- **§ 4.1 : OK sur le principe, à corriger dans l'implémentation.**
  - Hook de préférence en `security invoker`, avec les grants à `supabase_auth_admin` et un `revoke execute` de public, anon et authenticated. Sinon on pourrait l'appeler en RPC pour savoir qui a l'accès.
  - Le hook ne lève **jamais** d'erreur, car une erreur bloque toutes les connexions.
  - Le relais lit `payload.beta === true` au premier niveau, jamais dans `user_metadata`.
  - Ordre : activer le hook, attendre plus d'une heure, puis seulement faire appliquer la règle par le relais.
  - Portée : seul le relais est fermé. La RLS, les fonctions Edge et le worker draft restent ouverts à tout compte connecté. Soit on accepte ce reste, soit on ajoute plus tard `private.has_beta()`.
- **§ 5 : OK.**
  - Bytecode seulement si la sortie du process principal est en CommonJS.
  - Le tester sur l'exe empaqueté, sur une machine propre, sans source maps.
  - Gain limité : les constantes restent lisibles.
  - Le refus de javascript-obfuscator est approuvé.
- **§ 2 : OK**, la réserve L.122-6-1 est bien posée. À faire :
  - ajouter un contact sécurité ;
  - livrer `THIRD_PARTY_NOTICES` après avoir vérifié si FFmpeg est en LGPL ou en GPL ;
  - vérifier que « ExCiiD » désigne bien le titulaire des droits (hors Cyber, à l'utilisateur).
- **Complément Cyber après relecture :**
  - Option B : OK comme repli. Elle demande un bucket R2 public séparé (ne jamais rendre public `nexusmind-riot-matches`) et un token d'envoi limité à ce bucket. Avec B, le code reste public pendant les 2 semaines ou plus de la transition, ce qui renforce le choix de A.
  - `LICENSE` (`c2201e7c`) : OK. Point mineur : la réserve « sauf dans la mesure où la loi applicable l'autorise expressément » ne couvre que l'interdiction 4. La placer en tête de la liste, comme dans la clause des conditions, car L.122-6-1 couvre aussi la copie de sauvegarde et l'étude du fonctionnement.
