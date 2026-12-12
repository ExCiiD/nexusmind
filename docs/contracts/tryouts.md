# Contrat — tryouts, joueurs invités, titulaires / subs, sélection des stats d'équipe

Back-end, 29/11/2026. Demande de l'utilisateur du 29/11 (`docs/DECISIONS.md`, « Tryouts ») : « ajoute un vrai système de
tryouts en peaufinant la page essais, permets l'ajout de personnes dans le groupe et son affichage dans les stats team
via son opgg […] ajouter rôles sub/titulaires. quand plus de 5 joueurs permettre de choisir les joueurs à afficher dans
les stats, afficher les titulaires par défaut. »

Pour Graphic Design (maquette) et Front (écrans). Aucune interface n'est livrée ici.

## Fichiers

| Rôle | Fichier |
|---|---|
| Types (le contrat en TypeScript) | `src/lib/trials.ts` (`TrialsApi` étendu : il fait partie de `window.api`) |
| Logique pure, testée | `src/lib/tryoutsLogic.ts` (`tests/unit/tryoutsLogic.test.ts`) |
| Appels Supabase partagés desktop / web | `src/lib/tryoutsCore.ts`, `src/lib/trialsCore.ts` (`tests/unit/tryoutsCore.test.ts`, `trialsCore.test.ts`) |
| Desktop | `electron/main/cloud/tryouts.ts`, `electron/main/ipc/tryouts.ipc.ts`, preload (`electron/preload/index.ts`) |
| Web | `web/src/tryoutsWeb.ts`, déjà branché dans `web/src/api.ts` |
| Migration | `supabase/migrations/20261129200000_tryouts_guests_lineup.sql`, rollback `supabase/rollback/20261129200000_rollback.sql`, test PGlite `node scripts/test-tryouts-guests.mjs <dossier pglite>` (90 vérifications, dont l'attaque B1 de Cyber) |
| Migration des détails (T-6) | `supabase/migrations/20261129235000_guest_games_details.sql`, rollback `supabase/rollback/20261129235000_rollback.sql`, test PGlite `node scripts/test-guest-games-details.mjs <dossier pglite>` (47 vérifications) |
| Edge Function | `supabase/functions/resolve-guest-puuid/index.ts` |

**Rien n'est appliqué en production.** Avant la migration : les lectures renvoient des listes vides (`guestsList`,
`rosterList` sans invités, `guestGamesList`, `statsSelectionGet` → `null`), `trialsList` marche comme avant (champs neufs à
`null` / `[]`), les écritures neuves rejettent `NOT_AVAILABLE`. Avant le déploiement de la fonction : un invité est créé
mais reste sans puuid (`resolve: 'pending'`) ; `guestResolve` relance la recherche.

## Qui fait quoi (vérifié côté serveur : RLS et RPC)

| Action | Propriétaire | Coach | Manager | Analyste | Joueur |
|---|---|---|---|---|---|
| Voir le roster (membres + invités), les parties trouvées | oui | oui | oui | oui | oui |
| Ajouter / modifier / retirer un invité, titulaire / sub | oui | oui | oui | non | non |
| Voir les tryouts (fiches, évaluations) | oui | oui | oui | **lecture** | non |
| Créer / modifier les tryouts, évaluer | oui | oui | oui | non | non |
| Enregistrer les parties trouvées (desktop) | oui | oui | oui | non | non |
| Confirmer ou annuler la fusion d'un invité avec un membre | oui | oui | oui | non | non |
| Sa propre sélection de joueurs dans les stats | chacun la sienne | | | | |

« Coach », « manager », « analyste » : rôle principal **ou** rôle staff ajouté (`private.has_group_role`).
**Changement de droits** : avant, les tryouts étaient lus et écrits par propriétaire, coach et analyste
(`is_group_staff`), et le manager ne les voyait pas. Maintenant, le manager écrit et l'analyste lit seulement.
Le Front cache les boutons d'écriture à l'analyste. Le prédicat client équivalent est
`has(['owner','coach','manager'])` sur `myRole` + `myStaffRoles`.

## Joueurs invités (sans compte Ascend)

- Le staff tape un **Riot ID** (`Nom#TAG`) ou colle un **lien op.gg** de profil (`op.gg/summoners/euw/Nom-TAG`,
  `op.gg/lol/summoners/…`, `op.gg/fr/lol/summoners/…`). Le lien donne la région. Pour un Riot ID, le Front propose
  la région (par défaut EUW1).
- Pour un aperçu avant l'envoi, `parseGuestInput(texte)` (`tryoutsLogic.ts`) renvoie
  `{ ok, gameName, tagLine, platform, source }` ou `{ ok: false, error }`. `error` vaut :
  - `empty` : rien n'est saisi ;
  - `no_tag` : il manque le `#TAG`, ou c'est un ancien lien `userName=` ;
  - `invalid` : la longueur ou le format ne va pas, ou le site n'est pas op.gg ;
  - `multi` : c'est un lien multisearch. Un seul joueur à la fois.
- **Le puuid est trouvé par le serveur** : la fonction `resolve-guest-puuid` passe par le proxy Riot, qui garde la clé.
  Aucune clé côté client, et le client n'écrit jamais le puuid. Le retour :
  - `verified` : le puuid est trouvé ;
  - `member_match` : le puuid est trouvé, et un membre du groupe **déclare** ce même compte Riot. C'est seulement une
    proposition de fusion (`mergeCandidateUserId`), que le staff confirme ou non ;
  - `merged` : l'invité a déjà été fusionné par le staff, rien n'est fait ;
  - `not_found` : ce Riot ID n'existe pas ;
  - `conflict` : un autre invité du groupe a déjà ce compte ;
  - `pending` : la recherche n'a pas pu tourner. On relance avec `guestResolve`.
- Changer le Riot ID ou la région efface le puuid, puis relance la recherche.
- 30 invités non fusionnés au plus par groupe (`LIMIT`). Un même Riot ID deux fois dans le groupe donne `DUPLICATE`.

### Fusion quand l'invité rejoint Ascend : une action du staff (revue Cyber B1)

Il n'existe aujourd'hui aucune preuve qu'un compte Riot appartient à l'utilisateur Ascend qui le déclare. Le statut
`verified` de `group_members.puuid` prouve seulement que le Riot ID **déclaré** existe. La vraie preuve, Riot Sign-On,
demande la clé de production (#38). Donc **rien ne fusionne tout seul**. Sans cette règle, un joueur du groupe pourrait
déclarer le Riot ID d'un invité pour prendre sa place, son historique et sa fiche de tryout.

- **Proposition**. Quand un membre du groupe a un puuid vérifié égal à celui d'un invité, l'invité reçoit
  `mergeCandidateUserId`, et le roster aussi (`RosterEntry.mergeCandidateUserId`). Ce n'est qu'un indice :
  - la proposition disparaît si le membre change de Riot ID ou quitte le groupe ;
  - pendant ce temps, l'invité **reste** dans le roster, garde sa place et ses parties ;
  - dans l'équipe locale, l'invité passe avant le membre (`teamSyncMembers`) ;
  - la détection ne compte pas le compte de l'invité comme celui d'un membre (`detectionMemberPuuids`).
- **Confirmation** : `guestConfirmMerge(guestId, userId)`, réservée au propriétaire, au coach et au manager. Le staff
  atteste que c'est la même personne. Le serveur revérifie que le membre est dans le groupe et détient, vérifié, le puuid
  de l'invité (`NOT_MATCHING` sinon). La fusion :
  - marque l'invité fusionné (`mergedUserId`, et `merged_by` en base) et le sort du roster, sans le supprimer ;
  - donne au membre le titulaire / sub de l'invité, s'il n'en avait pas ;
  - donne le compte du membre à la fiche de tryout ;
  - laisse les parties trouvées attachées.
- **Annulation** : `guestUndoMerge(guestId)`, réservée au même staff. Elle remet l'invité dans le roster, et remet le
  lineup et le compte de la fiche tels qu'ils étaient avant la fusion.
- **Écran (Front)** : sur un invité qui a une proposition, afficher « *Nom du membre* déclare ce compte Riot » avec le
  bouton « C'est la même personne ». Ajouter un avertissement : le Riot ID déclaré ne prouve pas l'identité, il faut
  vérifier en dehors de l'app (Discord, vocal).
- **Données personnelles (Cyber F2, à trancher par l'utilisateur)** : retirer un invité garde aujourd'hui sa fiche de
  tryout (nom, notes du staff), et un invité fusionné garde son puuid sans limite de durée.

## Détection dans les parties (flex et scrim)

- Une partie compte quand un invité y joue :
  - en **flex** (queue 440) ou en **custom** (queue 0 : scrims, tournois) ;
  - du **même côté** qu'au moins **2 joueurs du groupe**, dont au moins **un vrai membre** (les autres invités comptent) ;
  - et que la partie dure 5 min ou plus (pas les remakes).
- Le joueur est reconnu par son **puuid**, jamais par son pseudo, qui peut changer (`findGuestsInMatch`).
- `guestDetectGames(groupId)` (desktop seulement) lit les parties **déjà en cache sur ce PC**. Elle ne fait aucune
  requête Riot. Elle tourne d'elle-même après `guestAdd` et `trialsInvite` (`gamesFound`), ce qui rattrape les parties
  déjà jouées. Le Front peut aussi la lancer à l'ouverture de la page Tryouts. Elle enregistre les parties seulement si
  l'utilisateur est propriétaire, coach ou manager (`recorded`) ; sinon, elle les compte (`found`). Sur le web, elle ne
  trouve rien : le web lit les parties enregistrées par le desktop du staff.
- **Détails de chaque partie (T-6, maquette tryouts-1)** : la détection lit aussi, dans le même corps de partie déjà
  en cache, le **champion** de l'invité, son **K/D/A** et les **joueurs du groupe à ses côtés**. Aucune requête Riot
  de plus. Ils sont envoyés avec la partie à `record_guest_games`, toujours réservée au staff (propriétaire, coach,
  manager) et validée par le serveur (voir « Parties en équipe » plus bas). Une partie enregistrée avant ces détails est
  renvoyée au passage suivant de la détection, qui la complète ; des détails déjà là ne sont jamais écrasés.
- Les stats d'équipe (`team:compute-*-stats`) n'ont rien à apprendre : un invité ajouté à l'équipe locale (voir
  « Intégration Front ») est un membre comme les autres, avec son puuid et sa région. Sa liste flex est lue une fois
  (en cache), et ses parties avec le groupe entrent dans les stats.

## Tryouts

Statuts : `invited` (invité) → `trialing` (en essai) → `kept` (retenu) / `rejected` (refusé), dans n'importe quel ordre.
`decidedAt` est posé par le serveur au passage à `kept` ou `rejected`, et effacé si la fiche revient en essai ou en
invitation. Chaque fiche a :

- un rôle visé (`role`) ;
- des notes du staff (`notes`, 4 000 caractères au plus) ;
- des dates d'essai (`periodStart`, `periodEnd`), plus `createdAt` et `decidedAt` ;
- des évaluations notées de 1 à 5 par critère (inchangées) ;
- si c'est un invité : `guest` et les **parties jouées avec l'équipe** (`games`, les plus récentes d'abord).

Pour les chiffres d'une période : `gamesInPeriod(games, periodStart, periodEnd)` et `winRateOf(games)`. Une fiche par
invité au plus (`DUPLICATE`). Retenir un candidat ne l'ajoute pas tout seul au roster : le Front propose de le passer
titulaire ou sub (`rosterSetLineup({ guestId }, …)`). Retirer l'invité garde sa fiche, qui perd juste son lien.

### Parties en équipe d'une fiche (revue UI/UX T-6, 29/11)

Chaque ligne de l'onglet **Équipe** (`candidate.games`, ou `guestGamesList`) est un `GuestGame` (`src/lib/trials.ts`) :
- `playedAt`, `queueId` (440 flex, 0 scrim), `win`, `teammates` (nombre de joueurs du groupe à ses côtés) ;
- `champion` : id Data Dragon du champion de l'invité (`MonkeyKing` pour Wukong), ou `null` ;
- `kills`, `deaths`, `assists` : les trois, ou les trois à `null` ;
- `teammateList` : `[{ puuid, name }]`, autant que `teammates`, ou `null`. Pour le nom affiché, prendre **le nom
  actuel du roster** pour ce puuid (`RosterEntry.puuid` → `displayName`) ; à défaut (joueur parti du groupe), `name`,
  le pseudo Riot vu dans cette partie (`?` si la partie n'en a pas).

Les parties enregistrées avant la migration `20261129235000` ont ces champs à `null` jusqu'au prochain passage de la
détection sur un desktop du staff : afficher « — ». Avant la migration, `guestGamesList` lit les anciennes colonnes et
renvoie les mêmes parties, détails à `null`.

Côté serveur (`group_guest_games`) : colonnes `champion`, `kills`, `deaths`, `assists`, `teammate_puuids` et
`teammate_names` (même ordre). Contraintes : champion `^[A-Za-z0-9_]{1,30}$`, K/D/A entre 0 et 200 (les trois ou
aucun), puuids `^[A-Za-z0-9_-]{30,100}$`, noms de 1 à 32 caractères sans caractère de contrôle, deux tableaux de
`teammates` éléments ou tous deux nuls. Tout écart répond `INVALID` et rien n'est écrit. Lecture : les membres du
groupe, comme avant. Écriture : `record_guest_games` seulement, pas de droit insert ou update direct.

### Stats d'équipe d'une fiche (30/11, maquette v2/35, DIRECTION « Lot 10 »)

L'onglet **Équipe** d'une fiche montre les stats du joueur avec l'équipe : la même table que « Stats des joueurs » de
la page Stats d'équipe, comparée au titulaire du même rôle.

`trialsTeamStats(candidateId)` (desktop et web) renvoie un `TrialTeamStats` (`src/lib/trialTeamStatsCore.ts`) :
- `stats` : un `SynergyPlayerStats`, la même forme et **le même calcul** (`aggregateMatchLike`) que les lignes de la
  page d'équipe. On y trouve WR, K/D/A, KDA, CS, CS/M, Gold, G/M, Dmg, Dmg/M, Tank (`damageTaken`), %Tank, KP, %Gold,
  %Dmg, Eff. (`damagePerGold`), XP/M, VS, WP, WK et Pink (`controlWards`). Il vaut `null` sans partie en équipe ;
- `games` (N), `sources` `{ flex, scrim, tournament }` et `sourceWins` : le nombre de victoires par source
  (« 4 flex · 75 % ») ;
- `avgDurationSec` : la durée moyenne des parties en secondes (`null` sans partie). Une valeur par minute de la table
  se tire de sa moyenne : VS/min = `stats.averages.visionScore / (avgDurationSec / 60)` ;
- `window` `{ from, to }` (ms) : la période d'essai, du jour de début au jour de fin inclus (ou jusqu'à maintenant),
  sinon la saison en cours. Toutes les valeurs sont calculées sur cette fenêtre ;
- `perGame[]` : une ligne par partie, **dans l'ordre des dates**, pour la courbe. Chaque ligne a la forme
  `{ matchId, playedAt, source, win, durationSec, values }`, où `durationSec` est la durée de la partie en secondes et
  `values` la ligne de la table calculée sur cette partie seule (`gamesPlayed` 1). Exemples :
  `values.averages.damagePerMin`, `values.averages.kda`, `values.averages.csPerMin`, et pour VS/min ou Tank/min,
  `values.averages.visionScore` ou `damageTaken` divisé par `durationSec / 60` ;
- `reference` : la base de comparaison, à mentionner dans l'en-tête (« réf. : l'ADC titulaire, 18 parties ») :
  - `kind: 'starter'` : le titulaire de ce rôle (roster publié de l'équipe), sur la **même fenêtre**, s'il y a au moins
    5 parties. `displayName` et `games` sont donnés ;
  - `kind: 'roleRoster'` : sinon, les joueurs de ce rôle dans le roster (titulaires et subs) mis en commun, sur les
    **30 derniers jours** (`window` le dit). `players` et `games` sont donnés ;
  - `kind: 'none'` : sinon, ou sans rôle visé. Pas de comparaison : afficher les valeurs seules.

  Ce n'est **jamais** la moyenne de toute l'équipe tous rôles confondus. `reference.stats` a les mêmes champs que
  `stats`, en moyennes par partie, et `reference.avgDurationSec` la durée moyenne de ses parties ;
- `starters[]` : chaque titulaire avec `{ id, displayName, role, games, goldPct, damagePct }` sur la fenêtre, pour le
  nuage « Gold rendu en dégâts ». Le joueur à l'essai est `stats.shares.goldPct` / `damagePct`.

Les parties du joueur à l'essai :
- un invité : les parties trouvées avec l'équipe (`group_guest_games` : flex, et parties personnalisées de l'API
  comptées en scrim) ;
- un membre : ses parties flex en équipe (3 joueurs du groupe ou plus du même côté, la règle du Lobby) ;
- un invité fusionné : l'union des deux ;
- dans tous les cas, les scrims et tournois du groupe (`team_custom_games`) où il apparaît, reconnu par son pseudo. Un
  scrim trouvé à la fois sur Riot et dans les imports (même durée, même champion) ne compte qu'une fois.

Les titulaires sont pris de la même façon : leurs parties flex en équipe et les scrims et tournois où ils apparaissent.

Une différence avec la page d'équipe : pas de filtre sur le rôle attribué, puisqu'un joueur en essai est testé à
plusieurs rôles.

**Moins de 5 parties** (maquette) : le Front masque les écarts et la courbe. Les données arrivent quand même.

Coût : **cache seulement**. Le desktop lit `MatchCache` et n'appelle jamais Riot ici : le Lobby et les stats d'équipe
ont déjà mis en cache les parties de l'équipe. Le web lit le LRU de l'onglet, puis le magasin R2 du proxy. Droits :
ceux de la lecture des essais (`NOT_FOUND` pour un joueur).

### Grille d'évaluation par lane (décision du 29/11)

Trois familles fixes, **Technical / Tactical / Mental**, et des critères adaptés au rôle visé de la fiche. Chaque
critère est noté de 1 à 5, avec une note facultative. Le stockage ne change pas : `criterion` reçoit la clé stable
(`technical.mechanics`, …), traduite à l'affichage ; un critère libre reste possible (texte saisi, hors grille). Le
jargon reste en anglais dans l'interface FR. Grille de départ du top fournie par l'utilisateur, adaptée aux autres lanes.

| Famille | TOP | JUNGLE | MID | ADC | SUPPORT |
|---|---|---|---|---|---|
| Technical | Mechanics (spacing, reaction time) | Mechanics (clear speed, kiting camps) | Mechanics (spacing, trades) | Mechanics (kiting, spacing, last hit) | Mechanics (spacing, reaction time, peel) |
| Technical | Ability usage & skillshot accuracy | Smite & objective control | Ability usage & skillshot accuracy | Ability usage & positioning in fights | Ability usage & engage/skillshot accuracy |
| Technical | Teamfight phases | Teamfight phases | Teamfight phases | Teamfight phases | Teamfight phases |
| Tactical | Engage angles / threat analysis | Gank angles / lane priority read | Lane matchups / prio | Lane matchups / 2v2 with support | Engage angles / threat analysis |
| Tactical | Lane matchups / jungle pathing | Jungle pathing / jungle tracking | Roams / side-lane timing | Wave management / side-lane farming | 2v2 lane / roam timing |
| Tactical | Map position / lane assignments / tempo | Objective setup / tempo | Map position / tempo | Map position / tempo | Map position / tempo |
| Tactical | Fog usage + vision | Fog usage + vision / counter-jungle | Fog usage + vision | Fog usage + vision (safe farming) | Vision control (wards, sweep, denial) |
| Mental | Concentration | Concentration / shotcalling | Concentration | Concentration | Concentration / communication |
| Mental | Low resource gameplay | Low resource gameplay | Low resource gameplay | Low resource gameplay | Low resource gameplay |
| Mental | High resource gameplay | High resource gameplay | High resource gameplay | High resource gameplay | High resource gameplay |

Sans rôle visé, la fiche propose la grille du top. Le résumé de la fiche montre la moyenne par famille (Technical,
Tactical, Mental) et la moyenne générale.

### Comparer (décision du 12/12, maquette `docs/notes/essais-comparaison/`)

Essais › **Comparer** : 2 à 4 joueurs d'un même poste, côte à côte. Ce sont des candidats en essai ou invités, et le
roster du poste : les subs, et le titulaire comme référence. Les joueurs du roster sont comparés **sur les stats
seulement** : ils n'ont pas de grille, donc aucune migration.
- `trialsCompare(groupId, players, window)`, sur desktop et web. `players` contient des
  `{ kind: 'trial', candidateId }` et des `{ kind: 'roster', rosterId }` (une ligne `team_rosters` du groupe, pas
  d'un adversaire scouté). Le calcul est celui de `trialsTeamStats` (`trialTeamStats`), sur **une seule fenêtre** pour
  tous. Il lit le cache seulement, sans requête Riot. Une fiche illisible sous RLS, ou une ligne de roster disparue,
  est laissée de côté. Retour : `{ window, players: [{ key, displayName, games, sources, avgDurationSec, stats }] }`.
- `rosterSoloqGames(groupId, rosterId, { offset?, refresh? })` : la même page de 12 que `trialsSoloqGames`. Le compte
  lu est le puuid de la ligne de roster, sinon le puuid vérifié du membre lié. Erreurs : `NOT_FOUND`, `NO_RIOT_ACCOUNT`.
- Réglages (`src/lib/trialCompare.ts`) :
  - `COMPARE_DEFAULT_PERIOD` vaut `'last7'` (décision du 12/12) : les 7 derniers jours. Les autres valeurs sont
    `'trials'` (du début du plus ancien essai comparé jusqu'à maintenant), `'last30'` et `'season'` ;
  - `COMPARE_MIN_GAMES` vaut 3 (décision du 12/12) : sous ce nombre de parties, un joueur est grisé et sort de la
    comparaison ;
  - un écart est net à partir de 1 point sur la grille (`GRID_GAP_NET`) et de 10 points de WR. Le seuil des autres
    stats est dans `STAT_ROWS`.

### Grille d'équipe partagée (12/12)

Depuis le 12/12, la grille d'un groupe se personnalise : Coaching › Joueurs › Évaluation › « Personnaliser la grille
d'équipe ». Elle sert aux Essais et à l'évaluation des joueurs du roster (`src/lib/teamEval.ts`, conception dans
`docs/notes/eval-joueurs/`, migration `20261220100000`).
- Tant que rien n'est enregistré, c'est la grille ci-dessus.
- Les clés ne changent jamais ; un critère retiré garde ses notes dans l'historique.
- La fiche, la grille « Évaluer » et « Comparer » lisent la grille du groupe (`useTeamGrid`). Dans « Comparer », les
  subs et le titulaire montrent leur moyenne d'évaluation quand ils en ont.

### Onglet SoloQ d'une fiche (décisions du 29/11)

La section « Parties » d'une fiche a deux onglets :
- **Équipe** : `candidate.games`, les parties flex et scrim jouées avec le groupe. On garde celles de la période avec
  `gamesInPeriod`.
- **SoloQ** : `trialsSoloqGames(candidateId, { offset?, refresh? })`, les parties classées solo/duo (queue 420) du
  candidat, **saison en cours seulement** (depuis le 1er janvier UTC), les plus récentes d'abord, **par pages de 12** :
  - à l'ouverture de l'onglet, `offset: 0` charge les 12 dernières ;
  - le bouton « Chercher plus de parties » s'affiche tant que `hasMore` est vrai, et appelle `{ offset: nextOffset }`
    (12, 24, 36…) ;
  - le Front ajoute les lignes de la nouvelle page sous les précédentes. Le résumé du haut se calcule sur toutes les
    lignes affichées avec `soloqSummary(lignes)` (`src/lib/trialSoloqCore.ts`). `summary` ne couvre que la page reçue ;
  - limite : `offset` 1 000 au plus, soit les 1 012 premières parties de la saison.

Le compte lu est :
- le puuid de l'invité, trouvé par le serveur ;
- sinon le puuid vérifié du membre lié à la fiche. C'est un Riot ID déclaré (voir B1) : l'écran peut l'indiquer
  avec `source: 'member'`.

Droits : les mêmes que pour lire les tryouts (propriétaire, coach, manager, analyste). La fiche est lue sous RLS
avant tout appel Riot.

Le retour (`SoloqGamesResult`, `src/lib/trials.ts`) :
- `games[]` : les parties de la page (12 au plus). Chaque ligne contient `champion` (id Data Dragon, `MonkeyKing`
  pour Wukong), `role` (lane ou `null`), `kills`, `deaths`, `assists`, `kda`, `csPerMin`, `win`, `remake` (moins de
  5 min), `durationSec`, `playedAt` (ISO) et `matchId`.
- `offset`, `nextOffset` (`null` s'il n'y a plus rien), `hasMore`.
- `summary` : `games`, `wins`, `winRate`, `kda` et `csPerMin` de la page, sans les remakes.
- `listed` et `unreadable` : si `unreadable` > 0, afficher « N parties n'ont pas pu être lues ».
- `source`, `riotId` et `fetchedAt`.

Erreurs :
- `NOT_FOUND` : la fiche n'existe pas, ou l'utilisateur n'a pas les droits ;
- `NO_RIOT_ACCOUNT` : pas de compte Riot vérifié. L'invité n'est pas encore résolu, la fiche n'a qu'un nom, ou le
  membre n'a pas de Riot ID vérifié. L'écran propose alors `guestResolve` ;
- les erreurs Riot habituelles, comme `rate-limited`. Une page en erreur n'est pas gardée : un nouveau clic la relance.

**Vitesse, sans réduire les données** :
- une requête d'ids en couvre 100, soit 8 pages : « Chercher plus » ne redemande la liste qu'au-delà de 96 parties ;
- seuls les corps de parties de la page demandée sont lus. Ils viennent d'abord du cache : `MatchCache` sur le
  desktop, le LRU de l'onglet sur le web (partagé avec les stats d'équipe), puis le magasin R2 du proxy. Les parties
  manquantes sont lues en parallèle, dans le budget du proxy. Une partie déjà en cours de téléchargement, ou une page
  demandée deux fois en même temps, est attendue au lieu d'être redemandée ;
- **réouverture de la fiche sans requête Riot** : les listes d'ids et les pages déjà chargées sont gardées 30 min, par
  compte. Les pages dont une partie n'a pas pu être lue font exception, pour être retentées. Après 30 min, ou après un
  redémarrage de l'app desktop, seule la liste d'ids est redemandée (1 requête) : les corps restent dans `MatchCache`
  (desktop) ou dans R2 (web) ;
- `refresh: true` (bouton « Actualiser ») oublie les pages et la liste du compte, pour afficher une partie jouée
  entre-temps.

Le Front affiche un squelette pendant le chargement d'une page, puis ses lignes.

## Titulaires et subs

> 30/11 : remplacé par les rôles cumulables, voir `docs/contracts/roster.md` (`groupRosterList`, `rosterSetRoles`).
> `rosterSetLineup` marche encore : il règle `starter` ou `sub` dans la liste de rôles.

`lineup` : `'starter'` (titulaire), `'sub'` ou `null` (non défini), pour un membre comme pour un invité. Le roster
(`rosterList`) les trie : titulaires, puis subs, puis le reste, par lane puis par nom.

## Sélection des joueurs dans les stats d'équipe

- Avec 5 joueurs ou moins, il n'y a rien à choisir : tout le monde est affiché.
- Au-delà, chaque utilisateur choisit les joueurs qu'il affiche. Son choix est gardé dans le cloud, par groupe, et le
  suit sur tous ses appareils et sur le web.
- Par défaut, ce sont les **titulaires**, ou tout le monde si aucun titulaire n'est défini.
- Les joueurs sont identifiés par une **clé de stats** (`statsPlayerKey`) : le puuid, sinon `rid:` suivi du Riot ID
  normalisé. Elle est la même sur desktop et web.

```ts
const roster = await window.api.rosterList(groupId)
const saved = await window.api.statsSelectionGet(groupId)            // null = défaut
const selection = resolveStatsSelection(roster, saved)               // { keys, source: 'saved' | 'starters' | 'all' }
const shown = filterStatsPlayers(stats.players, team.members, selection)   // stats = TeamSynergyStats, team = équipe locale
// Le joueur coche / décoche :
await window.api.statsSelectionSet(groupId, nextKeys)                // null ou [] = retour au défaut
```

`filterStatsPlayers` ne touche pas aux parties comptées ni aux totaux : il choisit seulement les lignes de joueurs
affichées.

## API (`window.api`, identique desktop et web sauf mention)

| Méthode | Retour | Erreurs |
|---|---|---|
| `trialsList(groupId)` | `TrialCandidate[]` (avec `guest`, `games`, `decidedAt`) | `FORBIDDEN` |
| `trialsCreate(groupId, { displayName, role, status?, guestId?, notes?, periodStart?, periodEnd? })` | id | `FORBIDDEN`, `DUPLICATE` |
| `trialsInvite(groupId, { input, platform?, role, displayName?, status?, notes?, periodStart?, periodEnd? })` | `{ candidateId, guest, resolve, gamesFound }` | voir `guestAdd` |
| `trialsSoloqGames(candidateId, { offset?, refresh? })` | `SoloqGamesResult` (une page de 12, saison en cours, `hasMore`, `nextOffset`) | `NOT_FOUND`, `NO_RIOT_ACCOUNT`, erreurs Riot |
| `trialsUpdate(id, patch)` | — | `FORBIDDEN`, `DUPLICATE` |
| `trialsSetStatus` / `trialsDelete` / `trialsAddEvaluation` / `trialsDeleteEvaluation` | inchangés (`'invited'` accepté) | `FORBIDDEN` |
| `rosterList(groupId)` | `RosterEntry[]` | — |
| `rosterSetLineup(groupId, { userId } \| { guestId }, 'starter' \| 'sub' \| null)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_AVAILABLE` |
| `guestsList(groupId)` | `GuestPlayer[]` (fusionnés compris) | — |
| `guestAdd(groupId, { input, platform?, displayName?, lane?, lineup? })` | `GuestAddResult` | `INVALID_INPUT:<raison>`, `INVALID_PLATFORM`, `DUPLICATE`, `LIMIT`, `FORBIDDEN`, `NOT_AVAILABLE` |
| `guestUpdate(guestId, { displayName?, input?, platform?, lane?, lineup? })` | statut de recherche si le Riot ID a changé, sinon `null` | idem + `NOT_FOUND` |
| `guestRemove(guestId)` | — | `FORBIDDEN`, `NOT_FOUND` |
| `guestConfirmMerge(guestId, userId)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_MATCHING`, `ALREADY_MERGED`, `NOT_AVAILABLE` |
| `guestUndoMerge(guestId)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_MERGED`, `NOT_AVAILABLE` |
| `guestResolve(guestId)` | `GuestResolveStatus` | `FORBIDDEN`, `NOT_FOUND` |
| `guestGamesList(groupId)` | `GuestGame[]`, avec `champion`, `kills`, `deaths`, `assists`, `teammateList` (T-6) | — |
| `guestDetectGames(groupId)` | `{ scanned, found, recorded }` : `found` = parties nouvelles, `recorded` = ajoutées ou complétées (web : zéros) | — |
| `statsSelectionGet(groupId)` / `statsSelectionSet(groupId, keys \| null)` | `string[] \| null` / — | — |

Les erreurs arrivent en `Error.message`. Le Front les traduit avec des clés i18n à créer, par exemple
`trials.errors.duplicate`, en gardant le jargon LoL en anglais.

## Intégration Front (fichiers Front, pas modifiés ici)

1. **Invités dans l'équipe locale, donc dans les stats d'équipe** (`src/components/team/GroupTeamGate.tsx`, `doSync`) :
   ```ts
   const guests = await window.api.guestsList(group.id).catch(() => [])
   const g = guestSyncInputs(guests)
   // Cyber B1 : les invités D'ABORD (teamSyncMembers), pour qu'un membre qui déclare le compte d'un invité ne prenne pas sa place.
   const plan = planGroupTeamSync(teamSyncMembers(group.members, guests), current,
     (k) => lanes.get(k) ?? g.lanes.get(k), { adoptPublishedLanes: true })
   for (const m of plan.add) await window.api.addTeamMember(team.id, { ...m, region: g.platforms.get(riotIdKey(m.ign, m.tagLine) ?? '') ?? region })
   ```
   Ajouter les invités à `membersKey`, sinon la synchro ne se relance pas quand un invité est ajouté.
2. **Page Essais devient Tryouts** (`src/pages/Coaching/TrialsSection.tsx`) :
   - ajout par Riot ID ou lien op.gg (`trialsInvite`) ;
   - les quatre statuts ;
   - les parties jouées avec l'équipe et leur winrate, sur la période. Chaque partie montre le champion de l'invité,
     son K/D/A et les noms des coéquipiers du groupe (voir « Parties en équipe d'une fiche ») ;
   - deux onglets dans « Parties » : **Équipe** (`candidate.games`) et **SoloQ** (`trialsSoloqGames`). L'onglet SoloQ
     charge 12 parties à son ouverture, puis 12 de plus à chaque clic sur « Chercher plus de parties » (affiché tant
     que `hasMore` est vrai). Le bouton « Actualiser » passe `refresh: true` et repart de `offset: 0` ;
   - après « Retenu », le choix titulaire ou sub ;
   - lecture seule pour l'analyste.
3. **Roster** (Lobby, Groupes) : badge Titulaire / Sub, badge « Invité » avec l'état de la recherche (`puuidStatus`), et
   la proposition de fusion, à confirmer par le staff (voir « Fusion »).
4. **Stats collectives** : un sélecteur de joueurs quand le groupe en a plus de 5 (voir la section « Sélection des joueurs
   dans les stats d'équipe »).

## Temps réel

Deux **tables partagées** sont à ajouter à la publication `supabase_realtime`, dans la prochaine migration Realtime
(elles n'y sont pas ici) : `group_guest_players` et `group_guest_games`. `trial_candidates` et `group_members`
(colonne `lineup`) sont déjà publiés. `team_stats_selection` est propre à chaque utilisateur et n'a pas besoin du temps
réel. Les clés de cache Front suggérées sont `groupKey(gid, 'roster')`, `groupKey(gid, 'trials')` et
`groupKey(gid, 'guestGames')`.

## Quotas Riot et coût

- **Ajout d'un invité** : 1 requête account-v1, passée par le proxy, au moment de l'ajout.
- **Détection** : 0 requête, elle lit le cache local, détails des parties compris (T-6).
- **Onglet SoloQ**, par pages de 12 :
  - première page à froid : 1 requête de liste d'ids (100 ids, + 1 détection de région si elle n'est pas en cache,
    gardée 10 min), puis 12 corps de parties au plus. Ceux qui sont déjà dans le magasin R2 du proxy ne touchent pas
    la clé Riot ;
  - chaque clic sur « Chercher plus de parties » : 12 corps au plus, et 1 requête d'ids de plus seulement toutes les
    8 pages ;
  - réouverture de la fiche dans les 30 min : 0 requête. Plus tard, ou après un redémarrage du desktop : 1 requête
    d'ids, les corps étant déjà en cache ;
  - tout est déclenché par une action de l'utilisateur, jamais en tâche de fond, et lissé par le limiteur du proxy
    (300 requêtes par minute et par utilisateur).
- **Coût de l'onglet SoloQ** : 0 €.
  - Les requêtes Workers restent dans l'offre gratuite. Au-delà, elles sont refusées, pas facturées.
  - Les lectures et écritures R2 passent par le garde de coût du proxy (`r2Guard.ts`), plafonné à 2 € par mois
    au-delà de l'offre gratuite. Au plafond, le proxy repasse directement par Riot.
  - Ni migration ni edge function, donc rien de nouveau pour Cyber sur la base.
- **Stats d'équipe** : 1 liste flex par invité, mise en cache comme pour les membres.
- **Coût** : aucune nouvelle ressource payante. Les invocations d'Edge Function restent dans l'offre gratuite.

## Mise en production (Chief, après le go de l'utilisateur et la revue Cyber)

1. Appliquer la migration `20261129200000`. Elle demande PostgreSQL 15 ou plus (`on delete set null (guest_id)`) ; la
   production tourne en 17.
2. Déployer `resolve-guest-puuid` avec `verify_jwt = false`. Elle utilise les mêmes secrets que `verify-member-puuid`
   (`RIOT_PROXY_URL`, `WEB_APP_ORIGINS`).
3. Ajouter les deux tables à la publication Realtime.
4. Après la revue Cyber, appliquer `20261129235000_guest_games_details` (détails des parties en équipe, T-6). Sans
   ordre imposé avec le desktop : un desktop plus ancien n'envoie pas les détails, un serveur plus ancien les ignore.
