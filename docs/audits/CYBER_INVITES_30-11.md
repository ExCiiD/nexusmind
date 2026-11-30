# Revue Cyber : invités partout (30/11/2026)

Revue groupée demandée par le Chief. Contexte : `docs/contracts/tryouts-guests-everywhere.md` (§ 2, 5 et 8). Rien n'est
commité ni appliqué.

**Méthode.**
- Les deux migrations ont été testées sur la production dans un seul bloc annulé : migrations, scénarios, puis
  `raise exception`.
- Fixtures créées dans le bloc :
  - un second groupe, avec un événement et une session ;
  - trois invités : un du groupe, un de l'autre groupe, un fusionné.
- Une lecture seule faite ensuite confirme que la production est inchangée : pas de table, 1 groupe, 0 invité,
  45 tables publiées, rôles staff intacts.
- Le reste est une relecture du diff non commité. Je n'ai relancé aucun test.

## Verdict par point

| # | Point | Verdict |
| --- | --- | --- |
| 1a | `20261130150000_event_guest_attendees.sql` | **Correctif requis** : C1 et C2, plus C3 (faible) |
| 1b | `20261130151000_team_session_guest_attendance.sql` | **Correctif requis** : C1 et C2 |
| 2a | Détection des parties d'invités (`guestDetectData.ts`, desktop et web) | OK, avec D1 recommandé |
| 2b | Invités dans les stats collectives (`teamCollectiveStatsCore.ts`, `web/src/teamStatsWeb.ts`) | OK |
| 2c | Correspondance par puuid dans les sessions (`sessionRosterCore.ts`) | OK, avec D2 (faible) |
| 2d | Lots 11 et 12 : `RiotIdField`, `GuestMark`, `guestAttendanceApi`, invités dans `EventPopup` | OK |
| 2e | Tâches de fond du scout (`runSynergy`, régions en parallèle dans `team.ipc.ts`) | OK, avec une remarque mineure |
| 2f | Entrée `tsconfig.node.json` pour `sessionRosterCore.ts` | Légitime, avec un doublon à retirer |

## 1. Migrations

### Ce qui est vérifié et correct (1a et 1b)

- **Lecture :**
  - un membre lit les lignes de son groupe : le joueur et le capitaine en lisent une ;
  - un utilisateur hors groupe lit 0 ligne et reçoit `FORBIDDEN` sur la RPC ;
  - anon est refusé (42501).
- **Écriture :** `can_edit_calendar` pour les événements, `can_manage_session` pour la présence, soit owner, coach,
  manager ou capitaine, la même règle que `calendar_event_attendees` et `team_session_attendance` (définitions lues
  sur la production). Le « joueur » qui a pu écrire dans le test est capitaine (`is_captain = true`) : c'est attendu.
- **Clé étrangère composite et `group_id` :**
  - le trigger impose le `group_id` de l'événement ou de la session ;
  - un `group_id` falsifié vers l'invité d'un autre groupe donne 23503 (E5 et S2) ;
  - un événement ou une session d'un autre groupe donne 42501 (E6 et S5) ;
  - déplacer une présence vers une session d'un autre groupe donne 42501 (S4).
- **`set_event_guest_attendees` :**
  - `security definer` avec `search_path` vide ;
  - un invité d'un autre groupe ou fusionné donne `INVALID_GUEST`, et l'événement d'un autre groupe `FORBIDDEN` ;
  - 30 invités au plus ;
  - exécutable par authenticated et service_role seulement.
- **Présence :** `marked_by` est imposé par le trigger : un `marked_by` falsifié est remplacé par l'appelant (S1). Un
  invité fusionné est refusé (`INVALID_GUEST`).
- **B1 (rien ne se transforme en données de membre) :** les deux tables ne touchent à aucune ligne de
  `group_members`, et un invité fusionné est refusé partout par la RPC. À la fusion, les lignes d'événement de
  l'invité disparaissent. Ses présences restent rattachées à l'invité, sans devenir celles du membre : c'est de
  l'historique, supprimé avec l'invité (`on delete cascade`).

### C1 (requis, 1a et 1b) : pas de fichier de rollback

`supabase/rollback/` ne contient ni `20261130150000_rollback.sql` ni `20261130151000_rollback.sql`.

**Correctif :** écrire les deux fichiers, encadrés par `begin` et `commit`. Dans l'ordre :
1. retirer la table de `supabase_realtime` si elle y est ;
2. `drop table` ;
3. supprimer les fonctions `private.calendar_event_guest_attendees_group`,
   `private.group_guest_merged_drop_event_rows` (et son trigger sur `group_guest_players`),
   `private.team_session_guest_attendance_fill` et `public.set_event_guest_attendees`.

### C2 (requis, 1a et 1b) : les deux tables entrent dans la publication Realtime pendant l'incident d'IO

- Le test confirme que la publication passe de 45 à 47 tables.
- Or le plan d'urgence n° 1 du même jour retire 39 tables pour réduire les abonnements créés à chaque reconnexion.
  Chaque table ajoutée en recrée.
- Les événements DELETE n'étant pas filtrés par la RLS (constat M1 du 29/11), un utilisateur connecté hors du groupe
  reçoit aussi les clés `(event_id, guest_id)` et `(session_id, guest_id)`. C'est le même résidu accepté que M1, mais
  sans aucun besoin ici.

**Correctif :** retirer les deux blocs `alter publication … add table` de ces migrations. Ajouter ces tables dans une
migration à part, après la publication de l'app corrigée et le retour arrière du plan n° 1, comme les 39 autres. Les
écrans rechargent déjà par interrogation périodique.

### C3 (faible, 1a) : un INSERT direct accepte un invité fusionné

- La RPC refuse un invité fusionné, mais un INSERT direct est accepté (E7).
- La table de présence, elle, le refuse dans son trigger.

**Correctif :** ajouter dans `private.calendar_event_guest_attendees_group()` le même contrôle que dans
`team_session_guest_attendance_fill()` : `merged_user_id is not null`, qui lève `INVALID_GUEST`.

### Remarque

`p_guest_ids` n'a pas été ajouté au RPC des scrims, remplacé par un appel séparé à `set_event_guest_attendees` : c'est
acceptable. L'enregistrement n'est simplement pas atomique : si le second appel échoue, le scrim est enregistré sans
ses invités. L'interface doit le signaler.

## 2. Code

### 2a. Détection des parties d'invités : OK, avec D1 recommandé

- **Saison en cours seulement :**
  - `sinceSec = seasonStartMs(now)` est passé à la liste Riot ;
  - toute partie dont `playedAt` est antérieur au début de saison est ignorée, quelle que soit la source.
- **Quotas Riot :**
  - file 440 seulement, 10 pages de 100 au plus par compte ;
  - liste mise en cache 5 min, et une seule exécution à la fois par groupe (`inFlight`, desktop et web) ;
  - `withRiotPriority('background')` sur desktop, `riot.BACKGROUND` sur web ;
  - seuls les corps des candidats sont lus, cache d'abord.
- **Enregistrement :** il n'a lieu que si l'appelant est owner, coach ou manager. La RPC `record_guest_games` revérifie,
  comme vu dans la revue T-6.
- **D1 (recommandé).** N'importe quel membre peut lancer la détection, y compris la source b, qui appelle Riot pour
  tous les comptes du groupe. Un joueur dépense donc le quota Riot pour un résultat qu'il ne peut pas enregistrer.
  **Correctif :** dans `detectGuestGames`, si `canRecord` est faux, s'arrêter avant la source b et ne renvoyer que ce
  que la source a trouve.

### 2b. Stats collectives : OK

- `listTeamGuests` applique la décision 1 avec les droits de l'appelant.
- Les statuts d'essai ne sont lus que par les rôles qui y ont accès, et sinon valent `null`, comme la RLS.
- Les invités ajoutés au roster web portent la clé `guest:<id>`, leur puuid vérifié et leur plateforme. Rien n'est
  écrit en base.

### 2c. Correspondance par puuid : OK, avec D2 (faible)

- Seuls les puuids `verified` comptent.
- Le puuid d'un invité est ignoré si un membre a déjà vérifié le même compte, ce qui est cohérent avec B1.
- **D2 (faible).** Le repli par nom en jeu passe les membres en premier. Si le puuid d'un invité n'est pas vérifié, un
  membre qui déclare le Riot ID de cet invité récupère ses parties dans les fiches de session. C'est une mauvaise
  attribution de stats seulement, sans effet sur les droits. **Correctif possible :** dans le repli par nom, ignorer un
  membre dont le Riot ID est aussi celui d'un invité du groupe, ou au minimum signaler le doublon au staff.

### 2d. Lots 11 et 12 (interface) : OK

- Aucun `dangerouslySetInnerHTML` ni `innerHTML`, et aucune ouverture externe.
- Le seul lien construit (`GuestMark.tsx:39`) est une route interne, avec `encodeURIComponent`.
- Les appels de présence sont détectés avant usage (`canSetEventGuests`, `canSetSessionGuests`) et masqués tant que les
  migrations ne sont pas appliquées.

### 2e. Tâches de fond du scout : OK

- `runSynergy` ne lance qu'un calcul à la fois par paire `teamId:minTogether`, et un scout déjà en cours n'est pas
  relancé.
- Les régions sont interrogées en parallèle : chaque cluster Riot a son propre seau de limite, et le cache est lu
  d'abord.
- **Remarque mineure :** deux seuils `minTogether` différents pour la même équipe donnent deux calculs en parallèle sur
  les mêmes parties. Le cache limite les appels en double. Si on veut l'éviter, dédoublonner sur `teamId` seul.

### 2f. `tsconfig.node.json` : légitime

- `sessionRosterCore.ts` est importé par `teamCollectiveStatsCore.ts`, déjà dans l'`include` du processus main, et
  `guestDetectData.ts` par `electron/main/cloud/tryouts.ts`. Les deux entrées sont donc nécessaires.
- **Petit défaut :** `src/lib/sessionRosterCore.ts` apparaît deux fois dans la liste (après `trialTeamStatsData.ts` et
  après `playerSessionStatsCore.ts`). C'est sans effet, mais une des deux entrées est à retirer.

## Contre-revue des correctifs (01/12/2026)

**Verdict : OK. 20261130150000 et 20261130151000 peuvent être appliquées** (après le go de l'utilisateur).
`20261130152000_guest_attendance_realtime.sql` reste **pour plus tard** : à appliquer après la publication de l'app
corrigée et le retour arrière du plan IO n° 1.

Test sur la production dans un bloc annulé, avec les migrations corrigées, puis 152000, puis les trois rollbacks. Une
lecture seule faite ensuite confirme que la production est inchangée : pas de table, 0 invité, 45 tables publiées.

| Point | Vérification | Résultat |
| --- | --- | --- |
| C1 | `supabase/rollback/20261130150000_rollback.sql` et `…151000_rollback.sql`, encadrés par `begin`/`commit`, relançables | OK : ils retirent tables, fonctions et trigger sur `group_guest_players`, et il ne reste que les triggers d'origine (`group_guest_players_sync_roles`, `group_guest_players_touch`) |
| C2 | Les blocs de publication sont sortis vers `20261130152000` (et son rollback) | OK : 150000 et 151000 laissent la publication à 45 tables, 152000 la fait passer à 47 et son rollback la ramène à 45 |
| C3 | Contrôle `merged_user_id` dans `private.calendar_event_guest_attendees_group()` | OK : un INSERT direct d'un invité fusionné donne `INVALID_GUEST`, et la RPC fonctionne toujours (1) |
| D1 | `guestDetectData.ts:144-152` : la source b n'est lancée que si `canRecord` (owner, coach ou manager) | OK : un joueur ne fait plus aucun appel Riot de liste, et aucun corps de partie n'est lu |
| D2 | `teamSessionStatsCore.ts` `matchParticipantToMember` : un nom déclaré à la fois par un membre et par un invité ne correspond à personne | OK : le puuid vérifié passe toujours en premier, et un nom ambigu ne donne plus les parties ni à l'un ni à l'autre |
| tsconfig | `sessionRosterCore.ts` | OK : une seule entrée |

Remarque : le test montre que `20261130120000` (rôles du roster) est déjà appliquée en production, puisque le trigger
`group_guest_players_sync_roles` est présent.
