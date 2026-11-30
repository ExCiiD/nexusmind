# Contrat — Realtime à la place du polling (lot 1 de scalabilité)

Back-end, 20/11/2026. Validé par l'utilisateur (« lance-le »).

## Fichiers

- calculs partagés : `src/lib/realtimeCore.ts` (canaux, reconnexion, repli) ;
- desktop : `electron/main/cloud/realtime.ts` (le hub vit dans le process principal), avec IPC `cloud:realtime`,
  `cloud:realtime-status` et le preload ;
- web : `web/src/realtimeWeb.ts`. Le Front ajoute `...realtimeWebApi` à `web/src/api.ts` ;
- hook pour les écrans : `src/hooks/useRealtimeRefresh.ts` ;
- migration : `supabase/migrations/20261120130207_realtime_publication.sql`, avec son retour arrière et le test
  `scripts/test-realtime-publication.mjs` (16 contrôles). **Elle n'est pas appliquée.**

## API (desktop et web, mêmes noms)

```ts
onCloudRealtime?(cb: (e: RealtimeEvent) => void): () => void
onCloudRealtimeStatus?(cb: (s: RealtimeStatus) => void): () => void
cloudRealtimeStatus?(): Promise<RealtimeStatus>          // 'stopped' | 'connecting' | 'live' | 'fallback'

interface RealtimeEvent {
  topic: 'notifications' | 'team_sessions' | 'calendar' | 'announcements' | 'team_session_reviews'
       | 'members' | 'team' | 'coaching'        // 29/11, voir « Lot 2 » plus bas
  table: string                 // '' pour un POLL
  event: 'INSERT' | 'UPDATE' | 'POLL'
  groupId: string | null        // le groupe de la ligne quand la table en a un
  id: string | null             // l'id de la ligne (event_id pour une réponse au calendrier)
}
```

- **L'événement est léger** : il ne contient pas la ligne. L'écran recharge ce qu'il affiche avec les appels qui
  existent déjà, donc une requête par vrai changement au lieu d'une par tour de polling.
- **`POLL`** veut dire « recharge » :
  - toutes les 3 min, tant qu'un canal est tombé ;
  - une fois au retour du canal, pour rattraper ce qui a été manqué.
- **« live » seulement après confirmation** : un canal compte comme live quand le serveur a confirmé l'abonnement aux changements (message `system` `ok`). Une erreur `system` (« Unable to subscribe… », publication vide avant la migration ou après son retour arrière) est traitée comme une panne : polling de secours et nouvel essai avec un délai croissant. Sans confirmation, l'état reste `connecting`, et les écrans gardent leur polling normal.
- **Les suppressions n'arrivent pas** : Supabase ne filtre pas les DELETE, ni par colonne ni par RLS. Une suppression
  se voit au prochain rechargement : `POLL`, retour sur la fenêtre, ou le polling de secours.

## Pour le Front : remplacer `useVisiblePolling`

```ts
useRealtimeRefresh(topics, fn, intervalMs, { enabled?, groupId? }): RealtimeStatus
```

C'est la même signature que `useVisiblePolling`, avec les topics en premier :
- `fn` tourne environ 1 s après un changement de ces topics (une rafale ne donne qu'un appel) ;
- `groupId` limite aux changements de ce groupe ;
- tant que Realtime n'est pas `live`, le polling garde `intervalMs` ;
- quand Realtime est `live`, le polling passe à 15 min : ce n'est plus qu'un filet de sécurité.

| Écran | Aujourd'hui | Remplacer par |
|---|---|---|
| `NotificationBell` | `useVisiblePolling(refreshCount, 120_000)` | `useRealtimeRefresh(['notifications'], refreshCount, 120_000, …)` |
| `AnnouncementBubbleStack` | 10 min | `useRealtimeRefresh(['announcements'], load, 600_000, …)` |
| `TeamSessionBanner` | `REVIEWS_SAFETY_MS` | `useRealtimeRefresh(['team_session_reviews'], refreshReviews, …)` |
| `TeamSessionPage` | `setInterval(load, 15_000)` | `useRealtimeRefresh(['team_sessions', 'team_session_reviews'], load, 15_000, { groupId })` |
| Planning, calendrier | rechargement à l'ouverture | `['calendar']` si l'écran reste ouvert |

Le badge des sessions live (`team-session:live`) ne change pas pour le Front. Sur le desktop, c'est maintenant un
événement `team_sessions` qui le rafraîchit, au lieu d'un polling rapide.

## Web : lectures allégées (WSC-08)

- **Accueil** : `listUpcomingScrims(groupIds, 3)` (`web/src/scrims.ts`) remplace `listScrims(...)` suivi du filtrage
  et du `slice(0, 3)` dans `HomePage.tsx`. Le filtre se fait côté serveur, avec la même fenêtre (à partir de
  3 h avant maintenant).
- **Mes revues** : `getPlayerSessions` ne lit plus que les parties et les revues des 30 dernières sessions, au lieu de
  5 000 lignes.
  - `PlayerSessionView.offSession` est vrai pour le conteneur des parties hors session : badge « Hors session », pas
    d'objectif.
  - Ce conteneur est toujours listé, placé selon sa dernière partie.

## Ce que le serveur garantit

- **Tables publiées** : `notifications`, `team_sessions`, `calendar_events`, `calendar_event_responses`,
  `announcements`, `team_session_reviews` ; depuis le lot 2 (29/11), 39 tables de plus (liste plus bas).
- **`sync_records` n'est pas publiée, c'est voulu** :
  - ses lignes contiennent un gros JSON ;
  - chaque envoi reviendrait à l'appareil qui l'a fait ;
  - la synchronisation entre appareils reste un polling, ralenti à 5 min (1 min pendant une session live) quand
    Realtime est `live`.
- **RLS** : chacune de ces tables a la RLS active. Realtime applique les politiques SELECT de l'abonné à chaque INSERT
  et UPDATE : on ne reçoit que ses notifications et les lignes de ses groupes (vérifié sur PGlite, voir le test). Le
  filtre de canal (`group_id=eq.…`, `user_id=eq.…`) réduit seulement ce que le serveur évalue, il n'élargit jamais.
- **Canaux** :
  - un canal par utilisateur : `user:<uid>` ;
  - un canal par groupe : `group:<gid>` ;
  - liste des groupes relue toutes les 15 min, ou après avoir créé, rejoint, quitté ou supprimé un groupe ;
  - les ids sont validés avant d'entrer dans un filtre.
- **Coût** : Realtime gratuit (200 connexions simultanées, 2 M messages par mois). Les tables publiées changent peu.

## Mise en production

1. **Migration**, avec l'accord de l'utilisateur.
   - Contrôle après application : `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`
     donne les 6 tables.
   - Puis deux comptes, chacun dans un groupe différent. Une annonce créée dans le groupe A n'arrive qu'aux membres de
     A, et une notification n'arrive qu'à son destinataire.
   - Retour arrière : `supabase/rollback/20261120130207_rollback.sql`. Les apps repassent d'elles-mêmes au polling.
2. **Desktop** : le client Supabase du process principal reçoit le transport `ws`, parce qu'Electron 33 tourne sur
   Node 20, qui n'a pas de WebSocket. `ws` arrive aujourd'hui avec `@supabase/realtime-js`. Vérifier le build
   (`electron-vite build`) et, au besoin, l'ajouter aux dépendances directes.
3. **Front** : l'adoption de `useRealtimeRefresh` et de `listUpcomingScrims`, et `...realtimeWebApi` dans
   `web/src/api.ts`.

## Mesures (production, 24 h jusqu'au 20/11 vers 12 h UTC, journaux de l'API)

- **Requêtes de polling** :

  | Table | Requêtes en 24 h |
  |---|---|
  | `team_sessions` | 7 382 (GET + HEAD) |
  | `sync_records` | 5 152 |
  | `announcements` et leurs masquages | 5 538 |
  | `notifications` (HEAD) | 2 800 |
  | `team_session_reviews` | 2 640 |

  Environ 23 500 au total, quasi toutes sur des tables de moins de 10 lignes.
- **Gain attendu**, une fois le Front branché : environ −75 %, soit autour de 5 000 par jour. Cela vient de la cloche
  (2 min → 15 min), des sessions d'équipe (15 s → 15 min, hors vrais changements) et de la synchronisation
  (1 min → 5 min).
- **`/auth/v1/user`** : 2 264 appels, venus d'une seule installation desktop (`supabase-js-node`, environ toutes les
  30 s), arrêtés depuis le 20/11 à 01 h UTC. Le correctif L15 (uid de la session locale) est déjà en place dans les
  Core. Il restait 3 appels web : `createScrim` passe à la session locale ; `webIdentity` et `cloudSetPassword` dans
  `web/src/api.ts` sont au Front, mais sont rares.
- **Index** : aucun ajouté.
  - Les requêtes les plus fréquentes (notifications non lues, sessions live, annonces, sync) utilisent déjà un index :
    l'historique compte 43 055 lectures par index sur `notifications`, contre 95 parcours complets.
  - Les tables comptent de 0 à 1 375 lignes, avec des temps moyens de 0,7 à 2,9 ms.
  - À refaire au-delà de quelques milliers de lignes par table.

---

# Lot 2 — toutes les données d'équipe en temps réel (29/11/2026)

Back-end, 29/11. Demande de l'utilisateur : « le lobby d'équipe ne change pas alors que des modifications ont été
faites par d'autres joueurs. la synchro est lente. tu n'étais pas passé en real time ? »

**Rien n'est appliqué en production.** Migration à relire par Cyber, puis à appliquer par le Chief avec le go de
l'utilisateur, **avant** de publier l'app qui l'utilise (voir « Mise en production »).

## Cause

1. Le lot 1 ne publiait que 6 tables. Le Lobby lit d'autres données : `groups`, `group_members` (rôles, rôles staff,
   Riot ID, looks des cartes, champion de carte) et `team_rosters` (lanes publiées par le staff).
2. **La liste des groupes (`useCollab`) n'était lue qu'au démarrage de l'app** et après une action de l'utilisateur
   lui-même. Le changement de rôle, l'arrivée d'un joueur ou le look d'une carte faits par un autre membre ne
   s'affichaient donc qu'au redémarrage. Le délai de 5 min de la synchro n'y était pour rien.
3. **Les lanes changées par le staff ne descendaient jamais** sur les autres appareils : `planGroupTeamSync` laissait
   les lanes locales en place. Pire, la publication suivante d'un autre membre du staff remettait les anciennes.
4. La synchro (`sync_records`, 5 min avec Realtime live) ne transporte que les données de **ce compte** depuis ses
   autres appareils, filtrées par uid. Aucune donnée d'équipe ne passe par elle : la raccourcir n'aurait rien changé
   pour le Lobby.

## Inventaire des données partagées

« Avant » est mesuré dans le code au 29/11. « Après » vaut une fois la migration appliquée.

| Données | Tables | Écrans (desktop + web, mêmes composants) | Avant | Après |
|---|---|---|---|---|
| Groupe, membres, rôles, rôles staff, Riot ID, looks et champion des cartes | `groups` (publiée), `group_members` (**non publiée**, Cyber M1 : son déclencheur tamponne `groups.members_changed_at`) | Lobby (`TeamSpaceSection` → `GroupTeamGate` → `RosterTab`), Management › Groupes, en-têtes de section, noms partout (`useCollab`) | au démarrage seulement | `members` → liste des groupes rechargée (`RealtimeCacheBridge`), looks rechargés, Lobby re-synchronisé |
| Roster publié (lanes), scouting, drafts, dossiers adverses, journal de draft, codex, customs | `team_rosters`, `team_scouting`, `team_drafts`, `opponent_dossiers`, `draft_log`, `team_codex_rules`, `team_custom_games` | Lobby (lanes), web › Équipe (roster, pool, draft, scouting), Codex d'équipe, Prépa de session | Lobby : jamais (lanes) ; web : à l'ouverture | `team` → `GroupTeamGate` re-synchronise (lanes adoptées), web › Équipe recharge, Codex recharge |
| Pools partagés | `team_pool_entries` | web › Équipe › Pool | à l'ouverture | **non publiée** (voir plus bas) : arrive avec le `team_rosters` de la même publication, ou au retour sur l'onglet |
| Fil de discussion | `team_discussion_comments` | `DiscussionThread` | à l'ouverture | `team` |
| Session d'équipe et son contenu | `team_sessions` (lot 1), `team_session_games`, `_attendance`, `_objectives`, `_player_objectives`, `_objective_results`, `_drafts`, `_prep_notes`, `_feedback`, `team_session_reviews` (lot 1) | `TeamSessionPage`, `SessionPrepPanel`, `SessionReviewPanel`, historique (`TeamSessionHistoryView`, `PlayerSheetPage`), liste (`TeamSessionsPage`) | ligne de session : temps réel ; contenu : sondage de secours 15 min (ou 15 s hors live) sur la page live, à l'ouverture ailleurs | `team_sessions` → rechargement de tous ces écrans |
| Planning | `calendar_events`, `calendar_event_responses` (lot 1), `scrims`, `availability_rules`, `availability_exceptions`, `calendar_event_requests`, `calendar_event_attendees`, `scrim_availability` | `PlanningSection`, Mon espace, Organisation, `EventRequestsQueue`, web › Accueil (prochains scrims) | événements : temps réel ; scrims, dispos, demandes : sondage 10 min du Planning, à l'ouverture ailleurs | `calendar` |
| Coaching | `tasks`, `staff_notes`, `dev_plans`, `dev_plan_axes`, `dev_plan_progress`, `dev_plan_checkins`, `assigned_objectives`, `review_comments`, `vod_review_sessions`, `vod_review_assignments`, `vod_review_action_items`, `vod_review_comments`, `trial_candidates`, `trial_evaluations`, `group_fundamentals`, `micro_review_verdicts` | Team Ops, Mon espace, Joueurs (notes staff, objectifs, plan), `DevPlanCard`, `AssignedObjectivesCard`, `CommentThread`, VOD reviews, Essais, Mon plan, web › Accueil et Mes revues | à l'ouverture (cache 30 s pour tâches et essais) | `coaching` → clés `tasks` / `org:tasks` / `trials` invalidées, autres écrans rechargés |
| Bien-être | `wellbeing_checkins` | Staff › Bien-être | à l'ouverture | **non publiée** (consentement, données de santé) : à l'ouverture |
| Stats des joueurs pour le staff | `sync_records` (données de chaque joueur) | Tableau staff, Joueurs, Rapport hebdo | à l'ouverture | **non publiée** : à l'ouverture et au retour sur la fenêtre (tableau staff, Joueurs) |

## Canaux

- Les 6 tables du lot 1 restent sur `user:<uid>` et `group:<gid>`, inchangés.
- Les 39 nouvelles tables ont leur propre paire, `user-shared:<uid>` et `group-shared:<gid>` (`REALTIME_TABLES`,
  `set: 'shared'`). **Pourquoi séparés** : le serveur refuse **tout** un canal dont une table n'est pas publiée
  (mesuré le 29/11 sur `group_members` : « Unable to subscribe to changes… »). Une app publiée avant la migration,
  ou après son retour arrière, ne perd ainsi que les canaux partagés ; les canaux du lot 1 restent actifs.
- **Filtres** :
  - sur un canal de groupe, chaque table est filtrée sur sa colonne de groupe (`group_id=eq.<gid>`) ;
  - sur le canal utilisateur, en RLS seule : `groups` (la RLS la limite à mes groupes, y compris celui où l'on vient
    de m'ajouter et dont le canal n'est pas encore ouvert : le hub relit alors mes groupes, `joinsUnknownGroup`, 2 s)
    et les tables sans colonne de groupe (contenu des sessions, VOD, plans).
- **Le signal du Lobby (Cyber M1, 29/11)** : `group_members` n'est pas publiée. Un DELETE envoie sa clé
  (`group_id`, `user_id`) à tout abonné, sans RLS : n'importe qui verrait qui quitte quelle équipe. À la place, un
  déclencheur (`private.groups_touch_members_changed`) tamponne `groups.members_changed_at` à chaque arrivée,
  départ, changement de rôle, de Riot ID ou de look d'un membre. Une seule fois par transaction : une publication qui
  réécrit toute l'équipe donne un seul événement. Une écriture qui ne change rien ne tamponne rien. Le `groups`
  UPDATE n'arrive qu'aux membres du groupe (RLS), et il couvre aussi les **départs**, que le lot 2 ne voyait pas
  (on ne s'abonne jamais aux DELETE). Le membre retiré ne reçoit rien : son app le voit au retour sur la fenêtre ou
  au sondage.
- **Nombre** : 2 + 2 × groupes canaux sur **une seule connexion WebSocket** par app ou onglet (4 pour un joueur
  dans 1 équipe, 6 pour un coach dans 2). Avant : 1 + groupes.
- **Événement** : le `groupId` d'un événement vient du canal quand c'est un canal de groupe, sinon de la ligne
  (`group_id`, ou `id` pour `groups`).

## Écrans branchés

- **`RealtimeCacheBridge`** (desktop `App.tsx`, **et maintenant le web `WebLayout.tsx`**, où il manquait) :
  - `members` → liste des groupes rechargée et looks des cartes (`user:<uid>:member-looks`) invalidés ;
  - `coaching` → `tasks`, `org:tasks:`, `trials` du groupe invalidés ;
  - le reste comme au lot 1 ;
  - une rafale donne un passage 500 ms après le premier événement.
- **Process principal** : les écouteurs du main passent **avant** l'envoi aux fenêtres. Un `members` vide le cache
  des groupes de `collab.ts` (60 s), branché dans `collab.ipc.ts`. Le rechargement de la fenêtre lit donc la
  nouvelle liste.
- **`useSharedDataRefresh(topics, load, { groupId })`** (`src/hooks/useRealtimeRefresh.ts`) pour les écrans qui
  chargent au montage :
  - un rechargement environ 1 s après une rafale (`createRefreshTrigger`, testé), seulement pour les topics de
    l'écran, et pour son groupe quand il en a un ;
  - au retour sur la fenêtre (30 s d'écart au moins) ;
  - toutes les 2 min tant que Realtime n'est pas live, toutes les 15 min une fois live.
  Branché dans : `GroupTeamGate` (`team`), `VodReviewSection`, `PlayersSection` (et ses notes staff),
  `CommentThread`, `DiscussionThread`, `EventRequestsQueue`, `TeamSessionHistoryView`, `PlayerSheetPage`,
  `DevPlanCard`, `AssignedObjectivesCard`, `MyPlanPage` (actions VOD), `SessionPrepPanel`, `SessionReviewPanel`,
  `TeamCodexCard`, web `TeamPage`, `HomePage`, `MyReviewsPage`.
- **Rechargement silencieux** : `VodReviewSection` et `DevPlanCard` ne remettent plus leur spinner à chaque
  rechargement. `SessionReviewPanel` n'écrase plus le retour qu'on est en train d'écrire. Le web › Équipe recharge
  sans repasser par « chargement ».
- **Lobby** : `planGroupTeamSync(…, { adoptPublishedLanes: true })` applique les lanes du roster publié aux joueurs
  déjà présents. Un appareil du staff ne republie pas pour une lane qu'il vient de recevoir.
- **Pas d'écho** : `setMyLook` n'écrit plus `group_members` quand l'icône et la bannière n'ont pas changé. Avant, il
  écrivait à chaque lancement de l'app ; avec le déclencheur, chaque lancement aurait réveillé toute l'équipe.

## Rythme de la synchro : choix

**Choix : rechargement à l'ouverture et au retour sur la fenêtre, plutôt qu'un délai plus court.**
- La synchro `sync_records` ne porte que les données de ce compte depuis ses autres appareils. La raccourcir
  multiplierait les requêtes (2 par cycle, pour chaque app ouverte) sans rien changer aux données d'équipe.
- Ce qui n'est pas en temps réel (stats des joueurs pour le staff, bien-être, pools partagés) est relu par l'écran
  quand on l'ouvre ou qu'on revient dessus. Cela ne coûte rien quand personne ne regarde, et le délai vu tombe à 0
  au moment où l'utilisateur regarde.
- Le délai de 5 min reste, mais **un retour sur la fenêtre synchronise tout de suite** quand le dernier cycle a plus
  d'1 min (`syncOnFocus`). Avant, le retour ne raccourcissait que l'attente du mode masqué, jamais celle de Realtime
  live.
- **Si les canaux partagés tombent** (migration absente, coupure), le statut passe à `fallback`. Le hub émet alors
  des `POLL` toutes les 3 min, les écrans reprennent leur sondage normal (2 min pour les écrans d'équipe) et la
  synchro revient à 60 s. Aucune donnée partagée n'attend 5 min.

## Mesures

**Comment** :
- délais du client mesurés dans les tests, avec des timers simulés (`tests/unit/realtimeSharedTeamData.test.ts`) ;
- réseau mesuré contre la production en lecture seule (`node scripts/measure-realtime-latency.mjs read 11`, en
  anonyme : aucune écriture, aucune ligne lue).

| Mesure (29/11) | Valeur |
|---|---|
| Aller-retour REST d'un rechargement | médiane 312 ms (277–420), 815 ms pour le premier appel (TLS) |
| Jonction d'un canal + confirmation `postgres_changes` | médiane 274 ms (270–1 233) |
| `group_members` le 29/11 (avant la migration) | refusée (« Unable to subscribe ») : pas publiée, et ne le sera pas (M1) |

**Délai modification → affichage chez un autre membre :**

| Donnée | Avant | Après (estimé, à confirmer) |
|---|---|---|
| Rôles, membres, cartes du Lobby | au redémarrage de l'app (sans limite de temps) | transport Realtime + 0,5 s + rechargement des groupes (≈ 0,3–0,6 s) + re-sync du Lobby (≈ 0,3 s) ≈ **1,5–2,5 s** |
| Lanes du Lobby | jamais (et écrasées par la publication suivante) | transport + 1 s + re-sync ≈ **1,5–2 s** |
| Contenu d'une session d'équipe (parties, présence, objectifs) | jusqu'à 15 min (sondage de secours), ou au retour sur la fenêtre | transport + 1 s + 1 requête ≈ **1,5 s** |
| Scrims, disponibilités, demandes du Planning | jusqu'à 10 min | ≈ **1,5 s** |
| Coaching (tâches, notes, plans, VOD, commentaires) | à l'ouverture de l'écran seulement | ≈ **1,5 s** écran ouvert ; à l'ouverture sinon |
| Stats des joueurs (staff) | à l'ouverture | à l'ouverture **et au retour sur la fenêtre** |

**Le transport Realtime de bout en bout n'est pas mesuré** : il faut une écriture en production. Après la
migration, avec le go de l'utilisateur et deux comptes de test du même groupe :

```
MEASURE_TOKEN_A=… MEASURE_TOKEN_B=… MEASURE_GROUP=… MEASURE_UID_A=… node scripts/measure-realtime-latency.mjs e2e 10
```

Le script ajoute puis retire 10 fois une espace sans chasse à la fin du nom d'affichage de A (rien de visible). Chaque
écriture tamponne `groups`, comme une vraie arrivée. Il donne le délai entre l'écriture de A et l'événement `groups`
chez B. On y ajoute 1 s de debounce et un aller-retour.

## Coût (offre gratuite : 200 connexions simultanées, 2 M messages par mois)

- **Connexions** : inchangées, une par app ou onglet ouvert (le lot 2 ajoute des canaux, pas de connexions).
- **Volume d'écritures**, mesuré sur la production (`pg_stat_user_tables`, 18/11 → 28/11, 1 groupe, 4 membres) :
  - les tables publiées : 315 écritures en 10 jours, environ 32 par jour (mesure faite avec `group_members`, dont
    chaque écriture devient maintenant un `groups` UPDATE : le volume ne change pas) ;
  - `team_pool_entries` : 1 220 écritures, environ 122 par jour, soit 4 fois tout le reste réuni.
- **Messages** : une écriture donne un message par abonné qui a le droit de lire la ligne.
  - Aujourd'hui : environ 32 × 4 = 130 par jour, soit environ 4 000 par mois (0,2 % du quota).
  - Pour 50 équipes de 6 : environ 32 × 6 × 50 = 9 600 par jour, soit environ 290 000 par mois (15 %).
  - Avec les pools, il faudrait compter environ 4 fois plus : c'est pourquoi `team_pool_entries` reste hors
    publication.
- **Côté serveur** : les tables en RLS seule (sans colonne de groupe) font évaluer la RLS pour chaque abonné
  connecté, à chaque changement. C'est négligeable à cette échelle. À revoir au-delà de quelques centaines
  d'utilisateurs simultanés : colonne de groupe dénormalisée, ou passage à Broadcast.
- **Coût** : 0 €.

## RLS (à relire par Cyber)

- Vérifié sur la production (lecture seule, 29/11) : les 39 tables ont la RLS active, une politique SELECT limitée au
  groupe (`private.group_role`, `is_group_staff`, `can_*`) ou à l'utilisateur, et `authenticated` lit toutes les
  colonnes. Realtime ne transmet donc rien de plus que ce que l'API REST montre déjà au même membre.
- La migration **refuse de publier une table sans RLS** (`raise exception`).
- **Cyber M1 corrigé (29/11)** :
  - `group_members` hors publication, remplacée par le signal `groups.members_changed_at` (plus haut) ;
  - `anon` perd `SELECT` sur les 7 tables dont la clé contient un `user_id` : `group_members`,
    `scrim_availability`, `calendar_event_attendees`, `calendar_event_responses`, `team_session_feedback`,
    `team_session_attendance`, `team_session_player_objectives`. Realtime refuse alors l'abonnement d'`anon`.
    Vérifié avant (production, lecture seule) : leur RLS ne donne aucune ligne à `anon` (toutes les politiques
    demandent `auth.uid()` ou un rôle de groupe), aucune politique, vue ou fonction appelante ne les lit pour
    `anon`, et l'app et le web ne les lisent qu'une fois connectés. Les fonctions edge et le bot Discord passent par
    la clé service. `team_session_player_objectives` n'avait déjà aucun droit `anon` ; le rollback rend `SELECT`
    aux 6 autres ;
  - accepté : entre utilisateurs connectés, un DELETE sur les 6 autres tables à `user_id` dans la clé montre l'id
    opaque, jamais le contenu.
- Test `node scripts/test-realtime-shared-publication.mjs <pglite>` : **38/38**. Il vérifie :
  - les 45 tables publiées et 4 exclues (dont `group_members`) ;
  - `anon` sans `SELECT` sur les 7 tables, rendu sur 6 par le rollback ;
  - le signal du Lobby : une arrivée, un départ et un changement de rôle tamponnent le groupe, lu par ses membres
    seulement (le nouveau venu oui, le partant non, l'autre équipe non) ; une écriture sans changement ne tamponne
    rien ; plusieurs écritures dans une transaction donnent une seule mise à jour de `groups` ; la suppression d'un
    groupe passe toujours ; `authenticated` ne peut pas appeler la fonction ;
  - la RLS et une politique SELECT sur chaque table ;
  - sur deux équipes, pour `groups`, `group_members`, `team_rosters`, `team_scouting`, `team_drafts`, `scrims`,
    `tasks`, `availability_exceptions`, `team_session_games`, `team_session_attendance`, `vod_review_sessions` et
    `team_discussion_comments` : un joueur de G1 ne voit que G1, le propriétaire de G2 que G2, un étranger et anon
    rien ;
  - le refus d'une table sans RLS ;
  - la migration et le retour arrière appliqués deux fois.
- Toujours INSERT et UPDATE seulement, jamais DELETE : Realtime ne filtre pas les DELETE.

## Mise en production

1. **Cyber** relit `supabase/migrations/20261129120000_realtime_shared_team_data.sql` et
   `supabase/rollback/20261129120000_rollback.sql`.
2. **Le Chief applique la migration**, avec le go de l'utilisateur, **avant** de publier l'app. Une app publiée
   avant la migration marche quand même, mais ses canaux partagés restent refusés et l'app reste en `fallback`
   (sondage de secours partout).
   - Contrôle : `select count(*) from pg_publication_tables where pubname = 'supabase_realtime'` donne 45.
   - Puis `node scripts/measure-realtime-latency.mjs read` doit afficher « published ».
3. **Mesure de bout en bout** (`e2e`, ci-dessus), avec deux comptes de test.
4. **Retour arrière** : `supabase/rollback/20261129120000_rollback.sql`. Les 6 tables du lot 1 restent publiées.

## Garde-fous après l'incident du 30/11/2026

Voir `docs/audits/INCIDENT_2026-11-30_SUPABASE.md`. Une boucle de reconnexion de deux apps de bureau a figé la base pendant
11 h. Depuis, dans `src/lib/realtimeCore.ts` :

- reprise après 5, 10, 20, 40 puis 60 s, avec ±30 % d'aléa. Retour à 5 s seulement après 2 min de canal stable. 60 s
  d'emblée sur « Too many joins » ;
- un canal en échec est retiré tout de suite : le hub est le seul à le rouvrir, pas supabase-js ;
- un `POLL` de rattrapage par sujet et par groupe et par minute au plus : les suivants sont reportés, pas perdus ;
- les canaux s'ouvrent un par un, à 250 ms d'écart ;
- interrupteur à distance : `public.app_flags`, ligne `realtime`, lue au démarrage puis toutes les 5 min. À `false`, tous
  les canaux se ferment et l'état passe à `stopped` : les écrans sondent comme sans Realtime.

Test de non-régression : `tests/unit/realtimeStorm.test.ts`.
