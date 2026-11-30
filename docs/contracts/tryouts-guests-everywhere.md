# Joueurs à l'essai sans compte Ascend : les faire apparaître partout (audit Back, 30/11)

Demande de l'utilisateur : les joueurs à l'essai sans compte (les **invités**, `group_guest_players`) doivent apparaître
dans Essais, la création d'événements et ses « personnes concernées », le Champion Pool, les stats collectives et les
fiches de session collectives. Leurs infos viennent des parties où leur pseudo apparaît, à l'aide du Riot ID de leur
fiche d'essai.

Le rapport (§ 0 à § 7) a été écrit avant le code. Le go de l'utilisateur est arrivé le 30/11 : ce qui est livré, et le
contrat Front de chaque partie, est au **§ 8**.

> Correction après lecture du code (§ 4) : la synchronisation de l'équipe locale du desktop (`GroupTeamGate`) ajoutait
> déjà les invités non fusionnés à l'équipe, et le staff publie cette équipe. La lacune réelle des stats collectives
> était donc moindre que décrite : un invité ajouté depuis la dernière publication manquait sur le web, et la règle
> « qui compte » n'existait pas (tous les invités comptaient, même un essai refusé).

## 0. Ce qui existe déjà (le socle)

- **L'identité** : `group_guest_players`, avec `game_name`, `tag_line`, `platform`, et le `puuid` écrit
  uniquement par l'edge function `resolve-guest-puuid`, avec un `puuid_status`. Il y a un invité par compte Riot et
  par groupe.
- **Un essai à partir d'un Riot ID** : quand le staff entre un Riot ID ou un lien op.gg, `trialsCore` crée l'invité
  et sa fiche (`trial_candidates.guest_id`, statut `invited`). Le puuid est ensuite résolu.
  - `trial_candidates` n'a pas de colonne Riot ID. Le Riot ID d'une fiche, c'est celui de son invité.
  - Une fiche ancienne, créée avec un simple nom (ni `guest_id` ni `user_id`), n'a donc aucune identité Riot.
- **Les parties trouvées** : `group_guest_games` contient le `match_id`, la file, la date, la victoire, le nombre de
  coéquipiers du groupe, et (T-6, migration `20261129235000`, en attente du go) le champion, les K/D/A et les noms et
  puuids des coéquipiers.
  - La détection (`guestDetectGames`) se fait **uniquement sur le desktop**. Elle parcourt le `MatchCache` local à
    la recherche du puuid de l'invité.
  - Sur le web, elle ne fait rien (`{ scanned: 0 }`).
  - Une partie n'est donc trouvée que si un membre du staff l'a déjà en cache sur son PC.
- **Le roster du groupe** (`buildRoster`) contient déjà les invités non fusionnés. Ils ont une clé de stats (puuid,
  sinon Riot ID), une lane, des rôles et un statut titulaire ou sub.
- **Les données de chaque partie**, selon la source :
  - parties Riot : le corps complet de match-v5 (les 10 participants), en cache local sur le desktop (`MatchCache`)
    et, sur le web, dans le LRU puis R2 ;
  - scrims et tournois importés : `team_custom_games.participants_json`, avec les participants par pseudo ;
  - parties de session : `team_session_games.match_json`, le corps complet stocké en base.

  **Les participants sont donc déjà stockés pour chaque partie.** Il n'y a rien de nouveau à récupérer pour les
  parties déjà connues. Ce qui manque, c'est de **trouver** les parties d'un invité quand personne ne les a en cache
  (voir § 6).

## 1. Essais : présents ✅

- La liste, la fiche et la fiche SoloQ (`trialSoloqCore`) fonctionnent avec un invité.
- L'onglet Équipe passe par `trialsTeamStats` : les parties d'invité (`group_guest_games`), plus les scrims et
  tournois où son pseudo apparaît, plus la base de comparaison (le titulaire du rôle).

**Lacune** : une fiche ancienne, sans Riot ID, n'a aucune donnée.
- Proposition : sur la fiche, un champ « Riot ID » qui crée l'invité (`add_group_guest`, qui existe déjà), puis
  renseigne `guest_id` (`trialsUpdate({ guestId })`, qui existe déjà). La résolution du puuid et le rattrapage des
  parties suivent automatiquement (`withCatchUp`).
- **Uniquement côté Front**, sans migration. Le contrôle doit suivre le style de la fiche, donc une petite maquette
  Graphic est nécessaire.

## 2. Création d'événements et « personnes concernées » : absents ❌

- `calendar_event_attendees` a pour clé `(event_id, user_id)`, et `user_id` référence `auth.users`. Un invité ne
  peut donc pas y figurer.
- `PlanningSection` filtre le roster sur `m.userId` (ligne 102). Les invités disparaissent donc :
  - du sélecteur,
  - des cases « Notre roster » d'un Scrim ou d'un Officiel (`starterSlots`),
  - des créneaux communs.
- Le RPC des scrims dans le Planning (`20261119224007`) prend lui aussi des `uuid[]` d'utilisateurs.
- La demande d'événement (`calendar_event_requests.people_concerned`) est du texte libre en jsonb. Un nom d'invité
  peut déjà y être tapé, mais ce n'est pas un lien.

**Chemin proposé** :
1. **Migration** : une table `calendar_event_guest_attendees (event_id, guest_id, group_id)`.
   - Clé étrangère composite `(guest_id, group_id)` vers `group_guest_players`, comme pour `group_guest_games`.
   - RLS :
     - lecture : `group_role` non nul ;
     - écriture : `can_edit_calendar(group_id)`.
   - Un trigger, ou un `check` dans le RPC, impose que le `group_id` soit celui de l'événement.
   - Le RPC des scrims accepte un `p_guest_ids uuid[]` en plus.
   - **Revue Cyber.**
   - Une table séparée plutôt qu'une colonne nullable : la clé primaire et la clé étrangère `auth.users` des
     participants actuels restent intactes.
2. **Back** : `calendarCore` lit et écrit `attendeeGuestIds` à côté de `attendeeUserIds`, sur le desktop comme sur
   le web.
   - `resolveAttendeeScope('all_players')` inclut les invités du roster ayant une lane ou un statut titulaire/sub,
     ainsi que les invités en essai (`invited` ou `trialing`).
3. **Front** :
   - le sélecteur et `starterSlots` utilisent `RosterEntry`, dont la clé est `userId` ou `guestId` ;
   - un invité n'a ni disponibilités ni réponse à donner, puisqu'il n'a pas de compte : il est listé avec la mention
     « sans compte ».
   - **Maquette Graphic** : l'étiquette invité ou essai dans le sélecteur et dans « Notre roster ».

## 3. Champion Pool : en cours (Lot 11, [front-pool-essais](#local_907cb2f8-ea88-41bd-844b-4292cbf614b7))

`trialPoolCore` construit le pool d'un joueur à l'essai à partir de ses parties SoloQ et de ses parties avec
l'équipe, compare avec le titulaire, et suit la maquette v2/36. Rien à ajouter côté Back pour l'instant.

Deux points à surveiller :
- le pool « avec l'équipe » d'un invité ne contient que ce que `group_guest_games` a trouvé (voir la limite de
  détection, § 6) ;
- après le go sur `20261129235000`, la colonne `champion` de `group_guest_games` donne ce pool sans relire les corps de
  partie.

## 4. Stats collectives (page Stats d'équipe) : partiellement présents ⚠️

- Le sélecteur de joueurs (`StatsPlayerPicker`, `team_stats_selection`) liste déjà les invités, puisqu'il lit le
  roster du groupe.
- En revanche, les lignes de la table sont calculées sur les membres du **roster publié** (`team_rosters`) : sur le
  desktop, l'équipe Prisma locale (`team.ipc.ts`), sur le web, `teamStatsWeb.rosterOf`.
- Un invité n'a donc une ligne que si le staff l'a ajouté à la main dans « Mon équipe ». Sinon, il est coché dans le
  sélecteur mais n'a aucune ligne.
- Les stats nuit (`statsNightCore`) gèrent déjà les invités comme coéquipiers.

**Chemin proposé** (Back seulement, sans migration) :
- Dans `compute-synergy-stats`, `compute-custom-stats` et `compute-combined-stats` (desktop et web), ajouter au
  roster de l'agrégateur les **invités du groupe dont le puuid est vérifié** et qui ne sont pas déjà dans le roster
  publié :
  - leur id est `guest:<id>` ;
  - leur `ign` est `game_name`, qui sert à les reconnaître dans les scrims et tournois importés ;
  - leur `puuid` est celui de l'invité.
  - `aggregateMatchLike` fait le reste, avec le même calcul que pour les autres joueurs.
- Les parties flex de l'invité viennent de `group_guest_games.match_id`, en plus de leur liste de parties. Les corps
  viennent du cache, et Riot n'est appelé que pour une partie manquante, en priorité basse, dans les quotas.
- Une partie compte comme partie d'équipe selon la même règle que le Lobby : 3 joueurs ou plus du groupe du même
  côté.

**Décision à prendre (Chief ou utilisateur)** : un invité compte-t-il parmi ces 3 joueurs ?
- Je propose **oui pour un invité titulaire, sub ou en essai actif**. C'est le but des essais : une partie à 2
  membres + 1 invité en essai est une partie d'équipe.
- Cyber B1 reste respecté : un membre qui déclare le compte d'un invité ne transforme pas ses parties.

Côté Front : un badge « Essai » ou « Invité » sur la ligne (**maquette Graphic**, légère).

## 5. Fiches de session collectives : présents seulement sous leur pseudo brut ⚠️

- Les stats d'une partie de session viennent de `team_session_games.match_json`, le corps complet stocké en base.
  Les 10 participants y sont.
- Notre côté est relié aux joueurs par `matchParticipantToMember`, qui compare le Riot ID des **membres** du groupe
  (`TeamSessionGameCard`, `teamSessionHistoryCore.buildHistoryGame`).
  - Un invité apparaît bien dans la table, mais sous son nom en jeu.
  - Il n'est pas relié à sa fiche, n'a pas d'étiquette, et sa clé est le puuid sur la carte et le nom dans
    l'historique, donc ce n'est pas la même clé.
- `resolveOurTeamId` ne compte que les membres. Si les invités sont nombreux, le camp peut être mal reconnu.
- La présence (`team_session_attendance`) a pour clé `(session_id, user_id)`. **Un invité ne peut pas être marqué
  présent.**

**Chemin proposé** :
1. **Back et cœur pur, sans migration** : `matchParticipantToMember` et `resolveOurTeamId` reçoivent le roster
   complet (`RosterEntry`, invités compris).
   - La correspondance se fait d'abord **par puuid**, ce qui est fiable pour un invité vérifié, puis par nom en jeu
     comme aujourd'hui.
   - La clé d'un invité devient `guest:<id>`, la même sur la carte et dans l'historique, ce qui permet d'additionner
     ses parties d'une session à l'autre.
2. **Migration** : une table `team_session_guest_attendance (session_id, guest_id, group_id, present, marked_by,
   marked_at)`.
   - RLS : la même que `team_session_attendance`, plus le contrôle du groupe.
   - **Revue Cyber.**
   - Une table séparée, pour la même raison qu'au § 2.
3. **Bonus, sans coût** : les parties de session sont des parties d'équipe connues, stockées en base.
   - La détection des parties d'invité (§ 6) peut aussi lire `team_session_games.match_json` et `team_custom_games`.
   - Une partie de session où joue un invité alimente alors aussi ses stats d'essai, sur le web comme sur le desktop.
4. **Front** : l'étiquette invité dans la table de la carte, et la ligne de présence d'un invité (**maquette
   Graphic**).

## 6. Le chemin de données commun (Riot ID → puuid → parties → stats)

1. **Identité** : Riot ID de la fiche → invité → `resolve-guest-puuid` (existe déjà) → puuid vérifié.
2. **Trouver les parties** : c'est la vraie lacune aujourd'hui, puisque la détection lit seulement le cache local d'un
   PC du staff.

   Je propose une détection qui ne dépend plus de ce que quelqu'un a déjà en cache, identique sur le desktop et le
   web, en trois sources :
   - **a. les parties d'équipe déjà connues en base**, qui ne coûtent aucun appel Riot :
     - `team_session_games.match_json`,
     - `team_custom_games.participants_json` (par pseudo),
     - les `match_id` de la forme du Lobby ;
   - **b. la liste de parties de l'invité chez Riot** : match-v5 by-puuid, files 440 et 0, `startTime` = début de la
     saison en cours.
     - On la croise avec les identifiants de parties des membres (la forme du Lobby les a déjà).
     - On ne lit le corps (cache, sinon Riot) **que pour les parties en commun**.
     - Coût : environ un appel de liste par invité et par rafraîchissement, avec un cache de quelques minutes comme
       les autres listes ;
   - **c. le scan du `MatchCache` actuel sur le desktop**, qui est conservé.

   Les parties trouvées sont enregistrées par `record_guest_games`, qui existe déjà, avec les détails T-6. Sur le web,
   cela remplace la détection qui ne fait rien aujourd'hui.

   Aucune donnée n'est réduite, et seule la saison en cours est lue.
3. **Les stats** : elles viennent toujours des participants de ces parties, avec le même agrégateur
   (`aggregateMatchLike`). Seul le choix des parties change.

Coût Supabase : quelques lignes par partie trouvée et deux petites tables. Sur le plan Pro, c'est négligeable, sans
dépense supplémentaire. Les appels Riot passent par le proxy, dans les quotas, en priorité basse.

## 7. Récapitulatif

| Endroit | Aujourd'hui | Migration (revue Cyber) | Back | Front | Maquette Graphic |
|---|---|---|---|---|---|
| Essais | ✅, sauf fiche sans Riot ID | — | — | champ Riot ID sur la fiche | petite |
| Événements / personnes concernées | ❌ | `calendar_event_guest_attendees` + RPC scrims | `calendarCore` desktop et web | sélecteur, « Notre roster » | oui |
| Champion Pool | en cours (Lot 11) | — (go sur T-6 utile) | — | front-pool-essais | v2/36 existe |
| Stats collectives | ⚠️ sélecteur oui, lignes non | — | invités ajoutés au roster de l'agrégateur, desktop et web | badge sur la ligne | légère |
| Fiches de session | ⚠️ pseudo brut, pas de présence | `team_session_guest_attendance` | correspondance par puuid et roster complet | étiquette, ligne de présence | oui |
| Détection des parties (commun) | desktop seulement, cache local | — | sources a, b, c, desktop et web | — | — |

**Edge function** : aucune nouvelle. `resolve-guest-puuid` suffit.

**Ordre proposé** :
1. Détection commune (§ 6) et stats collectives (§ 4) : Back seul, sans migration.
2. Correspondance par puuid dans les sessions (§ 5.1).
3. Les deux migrations de présence (§ 2 et § 5.2), regroupées en une seule revue Cyber.
4. Le Front suit chaque contrat.

**Décisions** (prises le 30/11, voir docs/DECISIONS.md) :
1. Un invité titulaire, sub ou en essai actif compte dans la règle des 3 joueurs d'une partie d'équipe. Cyber B1 reste.
2. « Tous les joueurs » d'un événement inclut d'office les invités avec une lane ou un statut, plus les essais actifs,
   affichés « sans compte ».

## 8. Livré le 30/11 et contrat Front

Rien n'est commité. Les deux migrations sont **écrites, pas appliquées** : revue Cyber groupée, puis un go séparé de
l'utilisateur.

### 8.1 Qui compte : `tryoutsLogic` (pur)

- `guestCountsForTeam(guest, trialStatusByGuest)` (décision 1) : titulaire ou sub, ou essai `invited` / `trialing`.
  `trialStatusByGuest` vaut `null` quand l'appelant ne lit pas les essais (un joueur : la RLS les cache). Dans ce cas,
  un invité avec une lane compte (la lane d'un essai est le rôle testé).
- `guestIsEventPlayer(guest, trialStatusByGuest)` (décision 2) : une lane ou un statut, ou un essai actif. À utiliser
  pour résoudre « Tous les joueurs » dans le Planning (§ 8.5).
- `window.api.teamGuestsList(groupId)` (desktop et web) : les invités qui comptent pour l'équipe, la règle appliquée
  côté Back avec les droits de l'appelant.

### 8.2 Détection des parties (§ 6) : Back seul, rien à faire côté Front

`guestDetectGames(groupId)` lance maintenant la même détection sur le **desktop et le web**
(`src/lib/guestDetectData.ts`) :
- a. les parties de session stockées en base, sans appel Riot ;
- b. (staff seulement : owner, coach, manager, Cyber D1) les listes flex (440) de la saison chez Riot, invités et
  membres. Seules les parties en commun sont lues, avec le
  cache d'abord, en priorité basse et un cache de 5 minutes par liste ;
- c. le scan du cache local (desktop seulement).

Riot ne liste pas les parties personnalisées privées par compte : les scrims viennent de a et c, et les imports de
scrims et tournois restent reconnus par pseudo là où les stats sont calculées.

Le résultat a la même forme qu'avant (`{ scanned, found, recorded }`), avec la saison en cours seulement. Le web
rattrape aussi les parties juste après l'ajout d'un invité (`guestAdd` → `gamesFound`), comme le desktop.

Pour le Front : `TryoutsView` l'appelle déjà. Sur le web, « Rechercher les parties » trouve désormais des parties
(avant, la recherche renvoyait toujours 0) ; ne plus afficher de texte du type « seulement sur le desktop ».

### 8.3 Stats collectives (§ 4)

- Desktop : la synchronisation de l'équipe locale (`GroupTeamGate`) prend `teamGuestsList` au lieu de tous les
  invités. Un essai refusé quitte donc l'équipe locale, et un invité qui compte y entre. Les stats sont calculées
  comme avant sur l'équipe locale.
- Web : `rosterOf` (`web/src/teamStatsWeb.ts`) ajoute les invités qui comptent et qui manquent au roster publié, avec
  la clé `guest:<id>`, leur puuid vérifié et leur plateforme. Ils comptent dans `minTogether` comme les autres.
- **Contrat Front** :
  - une ligne de la table dont le `memberId` commence par `guest:` (web), ou dont le joueur est un invité du roster
    (desktop, même clé de stats `statsPlayerKey`), reçoit le badge **« Essai »** si un essai actif pointe vers lui,
    sinon **« Invité »** (maquette Graphic) ;
  - `StatsPlayerPicker` liste déjà les invités, rien à changer.

### 8.4 Fiches de session (§ 5.1) : Back livré, petite reprise Front

- `RiotIdMember` gagne `puuid` (vérifié seulement) et `guestId`. La clé `userId` d'un invité est `guest:<id>`
  (`sessionRosterCore.guestKey`, et `guestIdOfKey` pour la relire). C'est la **même clé** sur la carte de partie,
  l'historique, les stats collectives et les stats par joueur de session. Les parties d'un invité s'additionnent donc
  d'une session à l'autre.
- `matchParticipantToMember` reconnaît d'abord par puuid vérifié. Le nom en jeu ne sert que si le puuid du
  participant n'est celui de personne. Un nom déclaré à la fois par un membre et un invité ne reconnaît personne
  (Cyber D2) : les parties d'un invité non vérifié ne vont jamais à un membre, ni l'inverse.
  `resolveOurTeamId(participants, riotIds, puuids?)` compte aussi les puuids. `sideIdentity(members)` donne les deux.
- Chargés côté Back avec les invités (`loadSessionMembers`) : l'historique de session, les stats collectives d'une
  session, les stats par joueur, et la reconnaissance du camp par l'analyste.
- **Contrat Front** :
  - `TeamSessionGameCard` construit encore sa liste depuis `group.members` : passer
    `sessionMembers(groupMembersRows, guestRows)`, ou plus simple, membres puis invités au format `RiotIdMember`
    (`userId: guestKey(id)`, `riotId: "Nom#TAG"`, `puuid` vérifié), et `resolveOurTeamId` avec `sideIdentity(...)` ;
  - partout où une ligne a un `id` / `memberId` qui commence par `guest:`, afficher l'étiquette **« sans compte »**
    (maquette Graphic) et ne proposer aucune action de compte (message, profil, objectif personnel).

### 8.5 Migrations écrites, non appliquées (revue Cyber)

- `20261130150000_event_guest_attendees.sql` :
  - la table `calendar_event_guest_attendees (event_id, guest_id, group_id)` ;
  - le `group_id` est forcé depuis l'événement par un trigger, et la clé étrangère composite garantit que l'invité est
    du même groupe ;
  - RLS : lecture par tout membre, écriture par `can_edit_calendar` ;
  - le RPC `set_event_guest_attendees(p_event, p_guest_ids)` remplace la liste en un appel (au plus 30, invités du
    groupe non fusionnés, sinon `INVALID_GUEST`). Il sert à **tous** les événements : un Scrim ou un Officiel est
    enregistré par `save_match_event`, puis ses invités par ce RPC. Je n'ai pas redéfini ce RPC de 150 lignes pour un
    argument de plus : moins de risque, mêmes droits ;
  - une fusion supprime les lignes d'événement de l'invité (le membre est invité comme membre) ;
  - **pas** de Realtime (Cyber C2) : voir plus bas ;
- `20261130151000_team_session_guest_attendance.sql` :
  - la table `team_session_guest_attendance (session_id, guest_id, group_id, present, marked_by, marked_at)` ;
  - le groupe et `marked_by` sont forcés par un trigger, un invité fusionné est refusé ;
  - RLS : celle de `team_session_attendance` (lecture par tout membre, écriture par `can_manage_session`), sur
    `group_id` directement ;
  - **pas** de Realtime (Cyber C2) : voir plus bas ;
- **Realtime à part** (Cyber C2) : `20261130152000_guest_attendance_realtime.sql` ajoute les deux tables à la
  publication. **Ne pas l'appliquer avec les deux autres** : seulement après la publication de l'app corrigée et le
  retour arrière du plan d'urgence n° 1, avec l'accord de Cyber. Attention, un `supabase db push` appliquerait tous
  les fichiers en attente : appliquer les migrations une par une. D'ici là, l'interface recharge après chaque écriture.
- Un invité fusionné est refusé aussi sur un INSERT direct (Cyber C3).
- Rollbacks (Cyber C1) : `supabase/rollback/20261130150000_rollback.sql`, `…151000…` et `…152000…`, rejouables.
- Vérifiées dans PGlite : toutes les migrations du dépôt s'appliquent, et 28 contrôles de droits, de comportement et de rollback
  passent (lecture et écriture selon le rôle, invité d'un autre groupe, invité fusionné, groupe forcé, anon).

**Contrat Front, une fois les migrations appliquées** (le Back ajoutera alors la lecture et l'écriture dans
`calendarCore` et `teamSessions`, avec `attendeeGuestIds` sur `CalendarEvent` et une présence par `guestId`) :
- Planning : le sélecteur des personnes concernées liste les invités de `guestIsEventPlayer` sous les membres, avec
  l'étiquette « sans compte ».
  - « Tous les joueurs » les coche d'office (décision 2).
  - « Notre roster » d'un Scrim ou d'un Officiel prend aussi les invités titulaires par lane.
  - Ils n'ont ni disponibilités, ni réponse, ni notification.
- Session : une ligne de présence par invité attendu, avec la même case présent / absent (maquette Graphic).

**Noms d'API fixés le 30/11** (ajoutés au code avec le câblage qui suit l'application des migrations : avant, ils
n'existent pas, donc le Front teste leur présence avec `typeof window.api.X === 'function'`) :
- Planning :
  - `CalendarEvent.attendeeGuestIds?: string[]` (ids d'invités, absent avant la migration) ;
  - le même `attendeeGuestIds?: string[]` sur l'entrée de création et de modification d'un événement ordinaire
    (écrit après l'événement, par le RPC) ;
  - `window.api.calendarSetEventGuests(eventId: string, guestIds: string[]): Promise<number>`, pour un Scrim ou un
    Officiel après `save_match_event` (et utilisable pour tout événement). **C'est la méthode à tester.**
- Présence en session :
  - écriture : `window.api.teamSessionSetGuestAttendance(sessionId: string, guestId: string, present: boolean | null)`
    (`null` efface, comme `teamSessionSetAttendance`). **C'est la méthode à tester** ;
  - lecture : `teamSessionGetAttendance(sessionId)` garde sa forme `Record<string, boolean>`, et y ajoute les
    invités sous la clé `guest:<guestId>` (`guestKey`). Le même dictionnaire sert donc aux deux ; le détail de session
    (`attendance`) suit la même forme.

### 8.6 Essais : champ Riot ID d'une fiche ancienne (§ 1), Front seul

Une fiche sans `guestId` ni `userId` : un champ « Riot ID » qui appelle `guestAdd(groupId, { input: "Nom#TAG" ou lien op.gg,
platform, displayName, lane: role })`, puis `trialsUpdate(id, { guestId })`. La résolution du puuid et le rattrapage des parties suivent
automatiquement. Maquette Graphic.
