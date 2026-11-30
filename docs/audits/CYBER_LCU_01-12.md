# Revue Cyber : lecture du client LoL (LCU) pour les parties personnalisées (01/12/2026)

Demandée par le Chief (décision utilisateur « Oui, lecture LCU », en lecture seule).

- **Code relu :** `electron/main/lcuClient.ts`, `lcuCore.ts` et `lcuImport.ts`, le diff de `electron/main/index.ts`,
  `teamRoutingCore.ts`, ainsi que le texte du site (`site/src/copy/fr.mjs` et `en.mjs`, `site/src/legal/`).
- **Non fait :** je n'ai rien commité et je n'ai relancé aucun test.
- **Voir aussi :** la première revue, faite à la demande de Back, est dans `docs/AUDIT_SECURITE.md`, section du 01/12
  (constats L1 à L4).

**Verdict d'ensemble : OK pour le code. Un correctif est requis sur le texte (T1), deux recommandations restent (M1 et L1).**

| Point | Verdict |
| --- | --- |
| Lockfile, port et jeton | OK |
| TLS sur certificat auto-signé | OK (portée limitée à la requête) |
| Liste blanche des GET | OK |
| Aucune route d'écriture accessible | OK |
| Contenu de `match_json` envoyé à Supabase | OK, avec M1 recommandé |
| Texte du site | **Correctif requis (T1)** |

## Lockfile, port et jeton : OK

- **Lecture du lockfile :**
  - `readLockfile` lit le fichier `lockfile` du dossier d'installation, et refuse tout fichier de plus de 512 octets.
  - `parseLockfile` exige 5 champs, un port entier entre 1024 et 65535, un mot de passe conforme à
    `^[A-Za-z0-9_-]{8,128}$` et le protocole `https`.
  - Le fichier est relu à chaque appel.
- **Le mot de passe ne sert qu'à un endroit :** l'en-tête `Authorization: Basic` de la requête vers `127.0.0.1`
  (`lcuClient.ts:42`).
  - Il n'est jamais journalisé : aucun `console.*` ne contient `lock` ni `password` dans les trois modules ni dans
    `index.ts`.
  - Il n'est jamais renvoyé : `lcuGet` ne rend que le JSON lu, ou `null`.
  - Il n'est jamais envoyé ailleurs.
- **Il reste dans le processus main :** aucun IPC n'appelle `lcuGet` ni ne lit le lockfile (grep sur `electron` et
  `src`). Le renderer n'y a pas accès.

## TLS sur certificat auto-signé : OK

- `rejectUnauthorized: false` est passé **dans les options de la requête** (`lcuClient.ts:43`), avec
  `host: '127.0.0.1'` écrit en dur. Il ne s'applique donc qu'à cette requête.
- Il n'y a aucun `NODE_TLS_REJECT_UNAUTHORIZED` ni réglage global (grep sur `electron` et `src`). Le seul autre usage
  est préexistant et local lui aussi : `gameDetector.ts:45`, pour l'API de jeu en direct.
- **Optionnel :** épingler l'autorité de certification publique de Riot (`riotgames.pem`) avec `ca` et un
  `checkServerIdentity` adapté. Le risque restant est minime : si le client est fermé, un processus local qui
  reprendrait son port ne recevrait qu'un mot de passe déjà périmé, et ses réponses sont filtrées par `lcuCore`.

## Liste blanche des GET : OK

- Trois expressions ancrées par `^…$` (`lcuClient.ts:34`), vérifiées avant toute connexion :
  - `/lol-match-history/v1/games/\d{5,15}` ;
  - `/lol-match-history/v1/game-timelines/\d{5,15}` ;
  - `/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=\d{1,2}`.
- Un chemin hors de la liste rend `null` sans requête. Les ancres et les seuls chiffres autorisés empêchent toute
  traversée (`..`), tout paramètre en plus et toute autre route.
- Les identifiants viennent de `riotMatchId.split('_')[1]` et de `lcuRecentGames`, qui borne entre 1 et 50.

## Aucune route d'écriture accessible : OK

- `method: 'GET'` est écrit en dur, et le module n'exporte aucune autre méthode HTTP : il n'y a ni POST, ni PUT, ni
  PATCH, ni DELETE.
- Les seuls appelants sont les trois fonctions de lecture (`lcuGame`, `lcuTimeline`, `lcuRecentGames`).
- Le test `tests/unit/lcuCustoms.test.ts` vérifie aussi qu'aucune méthode d'écriture n'existe. Je ne l'ai pas relancé.

## Contenu de `match_json` envoyé à Supabase : OK, avec M1 recommandé

- **Ce qui est envoyé** (`uploadTeamMatchJson`) : uniquement vers les lignes `team_session_games` de ce match qui
  n'ont pas encore de `match_json`. Ce sont les groupes du joueur, sous la RLS habituelle.
- **Le corps est construit par `lcuGameToMatch`, champ par champ, à partir d'une liste blanche.** Chaque participant
  contient :
  - `participantId`, `puuid`, `riotIdGameName`, `riotIdTagline`, `summonerName` ;
  - `championId`, `championName`, `teamId`, `win`, les positions, `summoner1Id`, `summoner2Id` ;
  - environ 50 compteurs de statistiques et 6 booléens.
- **Ce qui n'est pas copié :** `summonerId`, `accountId`, `currentAccountId`, `profileIcon`, `matchHistoryUri`, ni
  aucun autre champ de `player` du client. Il n'y a donc **pas plus de données personnelles** qu'un corps match-v5.
  `summonerName` existe aussi dans match-v5, et il est le plus souvent vide aujourd'hui.
- **M1 (recommandé).** Pour un joueur que l'app ne connaît pas (adversaire, joueur absent du roster), le `puuid`
  envoyé est le **puuid brut du client**. Or l'API Riot ne donne jamais ce puuid-là : elle renvoie un puuid chiffré
  propre à la clé de l'app.
  - Conséquence : on publie dans la base partagée un identifiant stable entre applications, que match-v5 ne fournit
    pas, et qui ne sert à rien à l'app puisque rien ne le compare.
  - **Correctif :** dans `lcuGameToMatch` (`lcuCore.ts:152`), remplacer `rawPuuid` par `lcu-unknown-<participantId>`
    quand le Riot ID n'est pas connu de l'app. Il reste possible de garder le puuid brut **uniquement en local**, si un
    usage le demande.
- **L1 (rappel de la première revue).** `cacheGameMatch` (`src/lib/teamSessionsCore.ts:174`) met la ligne à jour sans
  revérifier que `match_json` est vide. Un `match_json` rempli entre-temps par un autre membre serait écrasé. Correctif
  sur ce chemin : ajouter `.is('match_json', null)` à la mise à jour.

## Texte du site : correctif requis (T1)

- **FAQ en français et en anglais** (`site/src/copy/fr.mjs` et `en.mjs`, question « Est-ce un cheat ? ») : **exacte**.
  Elle dit « en lecture seule », parle de l'historique du client pour les parties personnalisées et précise que rien
  n'est écrit dans les fichiers ni les réglages, ce qui correspond au code.
- **Politique en français** (`site/src/legal/confidentialite.html`, nouvelle ligne) : **exacte**. Elle couvre la
  lecture seule, les statistiques des 10 joueurs et la chronologie, ainsi que le partage limité aux membres du groupe
  pour une partie d'une session d'équipe, ce qui correspond à `uploadTeamMatchJson`.
- **T1 (requis).** **La politique en anglais (`site/src/legal/privacy.html`) n'a pas reçu la même ligne.**
  `git diff --stat` ne touche que `confidentialite.html`. Les deux versions doivent dire la même chose. **Correctif :**
  ajouter à `privacy.html` la traduction de la ligne française. Si M1 n'est pas appliqué, mentionner aussi l'identifiant
  Riot des autres joueurs.
