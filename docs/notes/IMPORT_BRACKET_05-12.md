# Import de brackets externes : conception (05/12/2026)

Phase 2 de « Tournois v2 » (DECISIONS 05/12, demande `DEMANDE_TOURNOIS_V2_05-12.md` point 8). Sources retenues par
l'utilisateur : **Toornament** (API viewer v2) et **Leamateur** (https://lol.leamateur.pro, le « ouat » de la demande :
la ligue « OUATventure » y est hébergée). Lecture seule, sans nouvel hébergement, sans coût (plafond 2 €).

## 1. Ce que chaque source expose (étudié le 05/12)

### Leamateur : une API JSON publique, sans clé
Le site est une application React qui lit `https://api.leamateur.pro` sans authentification :

| Appel | Contenu utile |
|---|---|
| `GET /tournaments` | les tournois (id, name, start, end, status, format `REGULAR_SEASON_AND_PLAYOFFS`) |
| `GET /calendar/byTournament/{id}` | le tournoi → `division[]` (id, name, `playoffsId`) → `group[]` (poules « 1A ») → `round[]` (semaine) → `calendar[]` (match : id, date, isPlayed, `playoffsGameId`, `calendarTeam[2]` : teamId, score, team{id, name, abbreviation}) |
| `GET /playoffs/{playoffsId}` | le bracket d'une division : matchs {id, nextMatchId, `tournamentRoundText` « 1 »…« 4 », state `DONE` / `WALK_OVER` / …, `totalGames` (BO), participants[] {id, name, resultText (score), isWinner}} ; un `WALK_OVER` à un seul participant = un exempt (bye) |
| `GET /team/{id}` | l'équipe et ses joueurs actuels : `players[].user.summonerName` (Riot ID), `position` (Top, Jungle, Mid, Adc, Support) |

Les pages `/calendar` et `/play-off` du site n'ont pas l'id dans leur adresse (choix dans une liste). Le lien accepté
est donc celui d'un tournoi (`lol.leamateur.pro/tournaments/{id}`) ou l'id seul ; la division se choisit ensuite dans
le dialogue (une division = un bracket de playoffs et ses poules).

**Données personnelles ignorées** : `contact` (pseudo Discord du capitaine), `owner`, `ownerId`, avatars, twitter, twitch,
nickname, ctName. Le mapping zod ne garde que les noms d'équipe, les Riot ID et les rôles (déjà publics, et ce que
l'équipe saisit aujourd'hui à la main).

### Toornament : API viewer v2, avec clé
`https://api.toornament.com/viewer/v2/tournaments/{id}` et `/participants`, `/stages`, `/groups`, `/rounds`, `/matches`
(en-tête `X-Api-Key`, pagination par en-tête `Range: participants=0-49` (max 50) / `matches=0-127` (max 128), réponse
206 avec `Content-Range`). Match : stage_id, group_id, round_id, number, `type` (duel / bye), status
(pending / running / completed), scheduled_datetime, played_at, opponents[] {number, participant{id, name}, result
(win / draw / loss), forfeit, score}. Participant : id, name, lineup[] {name, custom_fields}.

**Risque** : la documentation marque toute l'API viewer « Legacy » et annonce que l'accès aux données publiques sera
bientôt fermé. Si elle ferme, il ne restera que l'API organisateur (OAuth, seulement pour les tournois que l'équipe
organise). Le code isole Toornament dans un adaptateur : il suffira de le remplacer ou de le retirer.

À vérifier avec une vraie clé (non confirmé par la doc) : en double élimination, groupe 1 = winner bracket,
groupe 2 = loser bracket, groupe 3 = grande finale (convention de l'interface Toornament) ; le Riot ID d'un joueur de
la lineup (custom field, nom variable selon l'organisateur : on prend `name` s'il contient un `#`).

## 2. Proxy : une route de plus sur le Worker existant `nexusmind-riot-proxy`

Pas de nouveau Worker ni de nouvel hébergement. Le Worker vérifie déjà le jeton Supabase (compte non anonyme requis).

- `GET /bracket/leamateur/{tournaments | calendar/byTournament/{id} | playoffs/{id} | team/{id}}` → `https://api.leamateur.pro/…`
- `GET /bracket/toornament/tournaments/{id}[/participants|/stages|/groups|/rounds|/matches]` → `https://api.toornament.com/viewer/v2/…`,
  avec la clé ajoutée par le Worker. L'en-tête `Range` du client est relayé seulement s'il a la forme
  `(participants|groups|rounds|matches)=a-b` (b − a < 128) ; `Content-Range` est renvoyé.
- **GET seulement**, liste blanche de chemins (ids numériques, ≤ 20 chiffres), aucune requête (query) relayée,
  réponse ≤ 2 Mo, délai 10 s, seuls `content-type` et `content-range` reviennent. Pas de cache côté Worker (sur une
  adresse workers.dev le Cache API ne fait rien, et R2 est réservé aux parties).
- Limite par compte : nouveau binding `BRACKET_LIMITER` (gratuit) de 60 appels / min, séparé du budget Riot ; un
  import Leamateur fait 2 + (nombre d'équipes) appels.
- Sans `TOORNAMENT_API_KEY`, les routes Toornament répondent 503 `not_configured` (Leamateur reste utilisable).

**Secret à poser par l'utilisateur** (jamais dans l'app) : `TOORNAMENT_API_KEY` sur le Worker `nexusmind-riot-proxy`
(`npx wrangler secret put TOORNAMENT_API_KEY`, depuis `cloudflare/riot-proxy`, avec la copie de wrangler de
`cloudflare/*/node_modules`). Clé créée sur developer.toornament.com (application, accès « viewer »).

Coût : quelques centaines de requêtes Workers par mois au plus, dans l'offre gratuite (100 000 / jour). Rien d'autre.

## 3. Mapping (app, `src/lib/bracketImportCore.ts`, schémas zod)

Chaque réponse passe par un schéma zod (les champs inconnus tombent, une réponse invalide → erreur `IMPORT_INVALID`),
puis vers un `ImportedBracket` commun :

- tournoi : nom, dates (du / au), format (`pools_single` / `pools_double` / `single_elim` / `double_elim` / `league`),
  nombre d'équipes du bracket (byes compris, cf. `bracketCore`), BO par phase (le `totalGames` le plus fréquent par
  tour de playoffs ; finale à part) ;
- équipes : nom, joueurs (Riot ID + rôle) ;
- matchs : étape du moteur (`pool` + nom de poule, `single` / `upper` / `lower` + `roundFromEnd`, `grand_final`),
  équipes A / B, scores, date, BO, joué ou non ; les byes (un seul participant) ne deviennent pas des matchs.

Leamateur : poules = `group` (nom « 1A »), playoffs = élimination directe ; `roundFromEnd = dernier tour − tour`.
Toornament : stage `pools` / `league` → poules, `single_elimination` → `single`, `double_elimination` → groupe 1
`upper`, groupe 2 `lower`, groupe 3 `grand_final` ; `roundFromEnd` compté depuis le dernier round du groupe.

**Notre équipe** : choisie dans le dialogue parmi les équipes importées (pré-sélection : le nom le plus proche du
groupe). Ses matchs deviennent « Notre parcours » (`tournament_matches` : étape, adversaire, date, résultat
« manager » quand il est connu) ; les autres deviennent le bracket complet (`tournament_other_matches`). Les équipes
vont dans `tournament_teams` (Riot ID et rôles, OP.GG calculé comme aujourd'hui).

`tournaments.import_source` (colonne de la migration v2) garde `{ provider, url, external_id }` ;
`external_id` = `{tournoi}-{division}-{équipe}` (Leamateur) ou `{tournoi}-{participant}` (Toornament), ce qu'il faut
pour actualiser sans redemander.

## 4. Actualisation

Bouton « Actualiser depuis Leamateur / Toornament » dans le dialogue de paramétrage d'un tournoi importé (et rien
d'automatique : pas de tâche planifiée, pas de coût de fond). L'actualisation relit la source et applique un plan
calculé par `planImport` (pur, testé) :

- équipes reconnues par leur nom (insensible à la casse) : mises à jour, ajoutées si nouvelles, jamais supprimées ;
- matchs reconnus par (étape, paire d'équipes) : score et date mis à jour, ajoutés si nouveaux ;
- un résultat déjà saisi par le staff n'est jamais écrasé ; un match de notre parcours déjà placé sur le Planning
  garde son créneau ;
- limites des RPC respectées (128 équipes, 128 matchs de notre parcours, 512 autres matchs) : au-delà, on s'arrête et
  on le dit.

## 5. Ce qui reste hors périmètre

- Déploiement du Worker : par le Chief, après la revue Cyber.
- Toornament : à valider avec une vraie clé (groupes de la double élimination, Riot ID dans la lineup).
- Formats suisses, gauntlet, FFA : refusés à l'import (« format non pris en charge »).

## 6. Sans clé Toornament (06/12, DECISIONS « Import de brackets sans payer »)

Pas de clé payante : les routes Toornament du Worker restent dans le code et répondent `not_configured` (l'app dit d'utiliser
le texte copié ou l'extension). Leamateur reste en import direct par lien. Pas d'OCR (« Oui, sans OCR »).

- **Moteur** `src/lib/bracketTextCore.ts` (pur, testé) : texte positionné (`parseTokens` : colonnes = tours, entrées
  rapprochées = match, nombre sur la ligne = score, titres « WB / LB Round n » et « Grand final », bruit de page écarté :
  dates, en-têtes répétés, minimap, menus au-dessus du premier tour, textes seuls sans score) et texte copié (`parseText` :
  titres de tour, une équipe par ligne avec son score, « A 2-1 B », « A vs B »). Noms rapprochés des équipes connues
  (accents, casse, coquille, forme courte) ; `bracketToImport` → le même `ImportedBracket` que le lien, donc le même
  `planImport` (ne remplit que le vide, n'écrase jamais le staff).
- **Écran de confirmation** `BracketReviewDialog` : sections, tours, matchs, noms (équipes connues proposées), scores, notre
  équipe ; rien n'est écrit avant « Utiliser ce bracket ».
- **Texte copié** : Paramétrage du tournoi › Importer › « Texte copié » (bureau et web).
- **Extension** `browser-extension/` (MV3, Firefox et Chromium, `activeTab` + `scripting`, au clic) : lecteurs dédiés
  Leamateur et Toornament + mode générique ; lien `ascend://bracket-import?d=` (deflate-raw, base64url, ≤ 30 000 caractères).
  L'app (`electron/main/bracketDeepLink.ts`) vérifie le lien (`bracketDeepLinkCore.deepLinkData`), décompresse avec un plafond
  de 1 Mo, valide avec zod (`bracketPayloadSchema`, objets stricts, https seulement, tailles bornées), puis Management ›
  Tournois affiche le bracket reçu ; le staff choisit le tournoi et vérifie.
- **Vérifié sur de vraies pages le 06/12** : Leamateur (OUATventure Saison 22, Division 1 : 15 matchs, finale ARK AKABU 2-1
  Origins Nebula, conforme à l'API) et Toornament (poLANd.tf 2027, « Qualification Play-ins » : 5 matchs « WB Round 1 »),
  en mode dédié et générique. Reste à voir : un double élimination Toornament terminé (WB, LB, grande finale réels) et
  d'autres sites en mode générique.
