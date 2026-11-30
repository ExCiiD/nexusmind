# Incident du 30/11/2026 : base Supabase de prod hors service ~11 h

Projet `zwubyzrfpelhxjjezvrh` (Pro, compute Micro). Analyse en lecture seule par Back, le 30/11 vers 11:35 UTC. Rien n'a été
modifié en prod. Sources : journaux Supabase (edge, postgres, realtime), `pg_stat_*`, `cron.job`, advisors, code de l'app.

## En bref

**Cause la plus probable : une boucle de reconnexion Realtime dans l'app de bureau.** Deux apps de bureau
(`supabase-js-node`, deux adresses IP) ont rejoint leurs canaux Realtime en boucle à partir de 00:15 UTC. Chaque reconnexion
recrée côté base des dizaines d'abonnements `postgres_changes` et déclenche un rechargement complet des écrans (8 requêtes).
Sur un compute Micro, la base a saturé en 9 minutes et ne répondait plus à 00:24. Ce n'est ni le disque (26 Mo), ni les
connexions (20 sur 60 aujourd'hui), ni une panne annoncée par Supabase, ni le cron.

Ce n'était pas la première fois : la même boucle a eu lieu le 29/11 vers 03 h et vers 06 h, et la base avait tenu. Tant que le
client n'est pas corrigé, ça peut recommencer à chaque coupure de Realtime.

## Chronologie (UTC)

| Heure | Ce qui se passe | Source |
| --- | --- | --- |
| 29/11 03 h | 1 354 requêtes en 1 h (100 à 300 d'habitude), 177 refus « Too many joins on this socket », 39 « Too many database timeouts ». La base tient. | edge, realtime |
| 29/11 06 h–07 h | 4 687 puis 871 requêtes, 765 + 153 refus de connexion de canal. La base tient. | edge, realtime |
| 30/11 00:00–00:15 | Trafic normal (5 à 25 requêtes par 5 min), **aucune erreur** : les 504 ne commencent pas à 00:00. | edge |
| 00:15:40 | Deux websockets Realtime s'ouvrent. À 00:15:41, Realtime recrée son slot de réplication (redémarrage côté Realtime). | edge, postgres |
| 00:15:45 → 00:24:27 | **807 puis 594 requêtes en 10 min**, toutes `GET`/`HEAD` en lecture : `group_members` 292, `team_sessions` 216, `team_session_reviews` 153, `notifications` 149, `announcements` 146, `group_sharing` 145, `groups` 144, `announcement_dismissals` 144. Le même lot de 8 requêtes environ toutes les 3,7 s, depuis 2 IP `supabase-js-node/2.100.1` : c'est l'app de bureau. | edge |
| 00:17 → 00:24 | 276 × « SocketJoinRateLimitReached: Too many joins on this socket ». | realtime |
| 00:18 et 00:23 | Les checkpoints passent de 2 à 6 s à 50 à 57 s, et ~45 Mo de WAL par tranche de 5 min pour une base de 26 Mo. | postgres |
| 00:24:21 | Dernière ligne postgres (fin de checkpoint). Le cron de 00:25 n'apparaît même plus : la base est figée, pas seulement lente. | postgres |
| 00:24:42 → 01:16 | Realtime : « Too many database timeouts » (94), « connection not available » (118 + 79), « Database pool connection lost » (11 fois). | realtime |
| 00:25 → 11:23 | Toutes les requêtes en 504/522/524. | edge |
| 11:23:23 | Redémarrage du postmaster (à confirmer : redémarrage manuel depuis le tableau de bord ou automatique par Supabase). Depuis, calme : 6 abonnements Realtime, slots sans retard, aucun refus de canal. | `pg_postmaster_start_time()` |

## Les preuves côté base

- `realtime.subscription` : **1 032 418 insertions et 1 032 372 suppressions** cumulées (compteurs conservés depuis le
  12/11, donc l'arrêt de 11:23 était propre). Il reste 6 lignes. Chaque connexion d'un canal `postgres_changes` écrit une
  ligne par table et par type d'événement : c'est la trace de dizaines de milliers de reconnexions.
- Rien d'autre n'écrit fort : `cron.job_run_details` 16 k lignes, `sync_records` ~6 k écritures. La base fait 26 Mo,
  `statement_timeout` est à 8 s pour `authenticated` et 3 s pour `anon`, les slots de réplication n'ont aucun retard.
- Les advisors santé sont vides. Les advisors performance listent 72 index jamais utilisés et 3 clés étrangères sans
  index : rien à voir avec l'incident.
- Le cron `team-session-lifecycle` (toutes les minutes) tourne en moins d'une seconde jusqu'à 00:24. Il n'est pas en cause.

## Le mécanisme dans le code (`src/lib/realtimeCore.ts`, `electron/main/cloud/realtime.ts`)

1. **Beaucoup de connexions d'un coup.** Un utilisateur ouvre 2 + 2 × (ses groupes) canaux sur le même socket.
   Chaque canal porte une liaison par table et par événement (INSERT, UPDATE). Pour 2 groupes, cela fait environ 150
   abonnements côté base, recréés à chaque reconnexion complète. Le serveur limite le rythme de connexion des canaux par
   socket (« Too many joins on this socket »).
2. **Le délai d'attente ne grandit jamais.** `confirm()` remet `attempt` à 0 dès qu'un canal est confirmé. Un canal qui
   se confirme puis retombe (serveur saturé, refus de connexion) repart à chaque fois avec 1 s d'attente, au lieu de
   monter vers 60 s. Il n'y a pas non plus d'aléa : deux apps retentent au même rythme.
3. **Deux mécanismes relancent en même temps.** supabase-js reconnecte lui-même ses canaux quand le socket revient, et
   le hub supprime puis recrée le canal sur `CLOSED`, `CHANNEL_ERROR` et `TIMED_OUT`. Après une coupure de Realtime (ici
   à 00:15:41), les deux se cumulent.
4. **Chaque reprise recharge tout.** Une reprise émet un `POLL` par sujet, et chaque écran recharge ses données. Les
   8 requêtes du tableau ci-dessus reviennent à chaque battement de la boucle.

Résultat : la boucle remplit `realtime.subscription`, occupe le pool de connexions de Realtime et fait relire les
politiques RLS de chaque abonné, alors que l'app lance en parallèle des rechargements complets. Un compute Micro
(~1 Go de RAM, CPU partagé) n'a pas suivi. Pour confirmer, le graphique mémoire et CPU de 00:15 à 00:30 est dans le
tableau de bord : Reports, Database. Les journaux ne montrent pas de ligne « out of memory », la machine semble s'être figée
avant.

## Correctifs proposés, tous à 0 €

### A. Côté app : le vrai correctif (Front ou Back, une version de l'app)

1. **Délai qui grandit vraiment** : ne remettre `attempt` à 0 qu'après **2 min** de canal stable. Premier délai à 5 s, puis
   jusqu'à 60 s, avec ±30 % d'aléa. Sur un refus « Too many joins » ou « Too many », passer directement à 60 s.
2. **Un seul mécanisme de reconnexion** : sur `CLOSED` venant d'une coupure du socket, laisser supabase-js rejoindre seul.
   Le hub ne recrée le canal que sur `CHANNEL_ERROR` ou `TIMED_OUT`, et jamais deux fois en moins de 5 s.
3. **Rattrapage limité** : au plus un `POLL` par sujet toutes les **60 s**, et seulement après une coupure d'au moins
   30 s.
4. **Connexions étalées** : au démarrage, ouvrir les canaux à 250 ms d'écart plutôt que tous à la fois.
5. **Moins de liaisons** : fusionner les ensembles `core` et `shared` en un canal par portée, ce qui divise les connexions
   par deux. Retirer de la publication les tables qui changent rarement et dont l'écran recharge déjà au focus
   (`dev_plan_axes`, `dev_plan_checkins`, `group_fundamentals`, `team_codex_rules`…).
6. **Interrupteur à distance** : un réglage lu par l'app au démarrage et toutes les 15 min (une ligne d'une table de
   configuration lisible par `authenticated`) qui coupe Realtime et repasse en sondage, **sans nouvelle version**. C'est
   la manette d'urgence qui a manqué cette nuit.
7. À moyen terme : passer de `postgres_changes` à **Broadcast from Database** (des triggers qui appellent
   `realtime.broadcast_changes` sur des canaux privés `group:<gid>`). Il n'y a alors plus de ligne dans
   `realtime.subscription` par abonné, ni de lecture RLS par abonné et par changement : c'est la voie que Supabase
   recommande pour monter en charge.

Tests à ajouter dans `tests/unit/realtimeCore*` : un canal qui se confirme puis retombe 20 fois doit attendre de plus en
plus. Un « Too many joins » doit donner 60 s. Dix reprises en une minute ne doivent émettre qu'un `POLL` par sujet.

### B. Côté base : immédiat, migrations à faire passer par Cyber

1. `alter database postgres set idle_in_transaction_session_timeout = '60s'` (aujourd'hui 0) : une transaction oubliée
   ne bloque plus la base.
2. Purge quotidienne de `cron.job_run_details` au-delà de 7 jours (16 k lignes, jamais purgées ; recommandation de
   Supabase). Le cron `team-session-lifecycle` peut rester toutes les minutes : il n'est pas en cause.
3. **Manette d'urgence sans version** : retirer les 39 tables « shared » de la publication avec le retour arrière de
   `20261129120000` (lancer en premier la commande de retrait de la publication de ce fichier). Les canaux `shared` sont
   alors refusés, mais leur délai monte bien à 60 s puisqu'ils ne se confirment jamais, et les canaux `core` restent. À
   garder pour une nouvelle tempête avant que A soit livré, pas à appliquer à froid : la Lobby et le Planning ne seraient
   plus en direct.
4. Tableau de bord → Project Settings → Realtime : si la page propose une **taille du pool de connexions de Realtime**,
   la garder au minimum pour que Realtime ne puisse pas prendre toutes les connexions de la base. Ne pas monter de compute,
   ce serait payant.

### C. Alerte de panne gratuite (pour l'apprendre en minutes, pas en 10 h)

1. **Petite fonction de santé** (migration, Cyber) : `public.health()`, `language sql stable`, `select true`, exécutable
   par `anon`. Elle touche vraiment la base, contrairement à `/auth/v1/health`.
2. **UptimeRobot, plan gratuit** : 50 sondes, une vérification toutes les 5 min, alerte par e-mail, appli mobile et
   webhook Discord. Sonde HTTP de type « Keyword » sur
   `POST https://zwubyzrfpelhxjjezvrh.supabase.co/rest/v1/rpc/health`, avec l'en-tête `apikey` contenant la clé publique,
   mot attendu `true`, alerte après 2 échecs. Panne connue en moins de 10 min.
3. En secours, sans compte tiers : le bot Discord (cron toutes les 15 min, déjà payé par le plan gratuit) appelle la même
   fonction et envoie un message privé au propriétaire après 2 échecs de suite. Ce serait plus lent (15 à 30 min), mais
   indépendant de Supabase.
4. S'abonner par e-mail à status.supabase.com (gratuit) pour les pannes de la plateforme.

## À savoir aujourd'hui

- Une **maintenance Supabase** est annoncée le 30/11 de 17:00 à 19:00, heure locale, soit 13:00–15:00 UTC si l'heure est
  celle de La Réunion. Une courte coupure à ce moment-là est attendue. Ce sera aussi une coupure de Realtime, donc le
  déclencheur exact de la boucle. Tant que A n'est pas livré, il faut surveiller la base juste après. En cas de nouvelle
  tempête (pics sur `group_members` ou `team_sessions`, « Too many joins »), appliquer B3 et fermer les apps de bureau
  des deux comptes concernés.
- Qui a redémarré la base à 11:23 : à confirmer avec l'utilisateur. Si c'est lui, la base ne revient pas seule de cet
  état sur un compute Micro, d'où l'importance de C.

## Ce qui est prêt (30/11, code seulement, rien d'appliqué ni de publié)

### Dans l'app : `src/lib/realtimeCore.ts`, `electron/main/cloud/realtime.ts`, `web/src/realtimeWeb.ts`

- **Délai qui grandit vraiment** : 5 s, 10 s, 20 s, 40 s, puis 60 s, avec ±30 % d'aléa. Il ne repart de 5 s qu'après
  **2 min** de canal stable. Sur « Too many joins », c'est directement 60 s.
- **Un seul chemin de reconnexion** : un canal en échec est retiré tout de suite, donc supabase-js ne peut plus le
  rejoindre de son côté. Seul le hub en rouvre un, après son délai.
- **Rattrapage limité** : au plus un `POLL` par sujet et par groupe et par minute. Les suivants attendent la fin de la
  minute, aucun n'est perdu.
- **Connexions étalées** : un canal tous les 250 ms, au démarrage comme après les reprises, donc 4 par seconde au plus.
- **Interrupteur à distance** : la ligne `realtime` de `public.app_flags`. L'app la lit avant de se connecter, puis
  toutes les 5 min. À `false`, tous les canaux se ferment et les écrans repassent en sondage. Si elle est illisible
  (base en panne), l'app garde son état.
- **Canaux core et shared gardés séparés, volontairement** : la manette B3 (retirer les tables shared de la publication)
  ne coupe aujourd'hui que les canaux shared. Avec des canaux fusionnés, elle couperait aussi les notifications et les
  sessions d'équipe. Les connexions étalées et le délai suffisent à borner le rythme.
- **Preuve** : `tests/unit/realtimeStorm.test.ts` rejoue la tempête : 6 canaux qui se confirment puis tombent toutes les
  2 s pendant 10 min. Avant : environ 190 connexions par canal (~1 160 au total). Maintenant : 14 au plus par canal, 4
  par seconde au plus, et 11 rechargements au plus par sujet. D'autres tests couvrent l'aléa entre deux apps, le
  « Too many joins », le retrait immédiat, la remise à 5 s après 2 min et l'interrupteur.

### Dans la base : `supabase/migrations/20261130130000_incident_hardening.sql` (retour arrière prêt, revue Cyber)

`idle_in_transaction_session_timeout` passe à 60 s. La table `public.app_flags` porte l'interrupteur. `public.health()`
sert à la sonde. `cron.job_run_details` est purgé au-delà de 7 jours, chaque jour. Test : `scripts/test-incident-hardening.mjs`.

En cas de nouvelle tempête, une fois la migration appliquée et l'app publiée, dans l'éditeur SQL :

```sql
update public.app_flags set enabled = false, updated_at = now() where key = 'realtime';
```

Toutes les apps ferment leurs canaux dans les 5 min. Pour rallumer, même commande avec `true`.

## Mise en place de l'alerte UptimeRobot (toi, 10 min, gratuit)

À faire après l'application de la migration `20261130130000` (elle crée `public.health()`).

1. Crée un compte sur uptimerobot.com, plan **Free**. Il n'y a pas de carte bancaire à donner.
2. **+ New monitor**, type **HTTP(S) - Keyword**.
   - Friendly name : `Ascend base Supabase`
   - URL : `https://zwubyzrfpelhxjjezvrh.supabase.co/rest/v1/rpc/health`
   - Keyword : `true`, alerter quand le mot est **absent** (« Keyword not exists »).
   - Monitoring interval : **5 minutes** (le minimum du plan gratuit).
   - Dans les réglages avancés :
     - HTTP method : **POST** ;
     - Request body : `{}` (type JSON) ;
     - Custom HTTP headers : `apikey: sb_publishable_XgtLnRRInsCQsOetbaMq5A_Wy2BRzyW` et
       `Content-Type: application/json`. C'est la clé publique du projet, déjà dans le site et l'app : rien de secret.
3. **Alert contacts** :
   - ton e-mail (déjà proposé) ;
   - l'appli mobile UptimeRobot pour les notifications sur le téléphone ;
   - éventuellement un webhook Discord : dans le salon privé, Paramètres du salon → Intégrations → Webhooks → copier
     l'URL, puis chez UptimeRobot, My Settings → Alert Contacts → Discord.
4. Pour éviter une fausse alerte sur une seule requête lente, mets **2** dans « Notify when down for » (soit environ
   10 min) si le plan le propose. Sinon, garde l'alerte immédiate.
5. Vérifie que la sonde passe au vert dans les 5 min. Pour tester l'alerte, mets temporairement le mot attendu à `false` :
   tu dois recevoir l'e-mail, puis remets `true`.

En complément, abonne-toi aux alertes par e-mail sur status.supabase.com (Subscribe to updates) pour les pannes de la
plateforme.

## Complément du 30/11 vers 11:50 UTC : la taille de l'instance et le budget d'IO disque

### Ce qu'on sait maintenant

- **Pendant l'incident, l'instance était en Nano**, pas en Micro : jusqu'à 0,5 Go de RAM, CPU partagé et un budget d'IO
  disque plus petit. L'utilisateur l'a passée en Micro (1 Go, 2 cœurs ARM partagés) et l'a redémarrée lui-même à
  11:23 UTC. C'est donc lui qui a relancé la base, pas Supabase. Avec si peu de mémoire et un budget d'IO vide, la
  tempête Realtime suffisait à figer la machine.
- **Coût** : la doc Supabase dit qu'en organisation payante, Nano est facturé au même prix que Micro (~10 $ par mois),
  et que les 10 $ de crédits de compute couvrent un projet en Micro ou Nano. Le passage en Micro ne change donc rien à la
  facture. Les crédits ne couvrent qu'un seul projet : NatFitSport, aussi actif dans l'organisation, coûtait déjà ses
  ~10 $ avant ce changement. À vérifier dans Billing.
- **Tableau de bord juste après le passage en Micro** : Disk IO balance à 4 %, CPU 31 %, mémoire 48 %. Disque :
  base 40,9 Mo, WAL 1 Go.

### D'où vient l'IO : mesuré avec `pg_stat_statements` (cumul depuis le 12/11)

| Requête | Appels | WAL écrit |
| --- | --- | --- |
| Création d'abonnement Realtime (`with candidates as (select … from pg_publication_tables …)`, l'insertion dans `realtime.subscription`) | 994 776 | **1 135 Mo (77 % de tout le WAL)** |
| `delete from realtime.subscription …` | 10 059 | 83 Mo |
| Tout l'historique du cron (`cron.job_run_details`, insert + 4 updates par exécution) | ~16 000 × 5 | ~24 Mo en 18 jours |
| Tout le reste (sync, auth, PostgREST) | — | < 20 Mo |

- **C'est la boucle de reconnexion qui a vidé le budget d'IO**, et non le cron : celui-ci pèse moins de 2 % du WAL.
- **Le Go de WAL sur le disque n'est pas une fuite.** C'est `min_wal_size` = 1 Go : Postgres garde 64 fichiers de 16 Mo
  prêts à être recyclés (67 fichiers aujourd'hui). Le slot de réplication n'a aucun retard. Ce Go occupe du disque mais
  ne consomme pas d'IO.
- **Mesure à 11:45–11:46** : 0 Mo de WAL écrit en 35 s, 12 abonnements Realtime. La base est calme et le budget se
  remplit.

### Le budget d'IO se recharge-t-il seul ?

Oui. D'après la doc Supabase, les instances Nano à Medium peuvent dépasser leur débit de base pendant de courtes
périodes, puis reviennent au débit de base une fois le budget épuisé. Le budget se reconstitue quand l'activité reste
sous ce débit de base. La doc ne donne pas de vitesse. Sur le modèle AWS de ces petites instances (environ 30 minutes
de rafale à pleine vitesse par période de 24 h), un budget presque vide revient à 100 % en **quelques heures à 24 h**
si l'activité reste faible, comme maintenant. La bonne mesure est le graphique « Disk IO % consumed » ou « IO balance » dans
Reports, Database. Il doit remonter dans l'après-midi. Ne pas acheter d'IOPS ni de débit : ce serait payant, hors spend
cap, et ce n'est pas le problème.

### Réduction d'IO d'urgence, à 0 €, classée par effet puis par risque

**1. Retirer les 39 tables « shared » de la publication avant la maintenance de 13:00–15:00 UTC, tant que l'app
corrigée n'est pas publiée. Effet : fort. Risque : moyen, réversible.**

Pour un utilisateur dans un groupe, une reconnexion complète crée 90 abonnements, dont 78 (87 %) viennent des tables
shared. Sans elles, chaque reconnexion d'une app actuelle écrit environ 7 fois moins dans `realtime.subscription`.
Les canaux shared sont refusés, et l'app actuelle les retente avec un délai qui grandit jusqu'à 60 s, puisqu'ils ne se
confirment jamais. Les notifications, les sessions d'équipe, le Planning de base et les annonces restent en direct.
Contrepartie : la Lobby, le contenu des sessions, le coaching et le scouting ne sont plus en direct. Ils se rechargent
toutes les 3 min et au retour sur la fenêtre, comme avant le 29/11.

```sql
alter publication supabase_realtime drop table
  public.assigned_objectives, public.availability_exceptions, public.availability_rules, public.calendar_event_attendees,
  public.calendar_event_requests, public.dev_plan_axes, public.dev_plan_checkins, public.dev_plan_progress, public.dev_plans,
  public.draft_log, public.group_fundamentals, public.groups, public.micro_review_verdicts, public.opponent_dossiers,
  public.review_comments, public.scrim_availability, public.scrims, public.staff_notes, public.tasks, public.team_codex_rules,
  public.team_custom_games, public.team_discussion_comments, public.team_drafts, public.team_rosters, public.team_scouting,
  public.team_session_attendance, public.team_session_drafts, public.team_session_feedback, public.team_session_games,
  public.team_session_objective_results, public.team_session_objectives, public.team_session_player_objectives,
  public.team_session_prep_notes, public.trial_candidates, public.trial_evaluations, public.vod_review_action_items,
  public.vod_review_assignments, public.vod_review_comments, public.vod_review_sessions;
```

Retour arrière : la même liste avec `alter publication supabase_realtime add table`. Vérification :
`select count(*) from pg_publication_tables where pubname = 'supabase_realtime'` doit donner 6 après le retrait, puis 45
après le retour arrière. Ne touche pas aux droits `anon` de la migration du 29/11, qui restent retirés : c'est voulu.

Revue Cyber du 30/11 : OK, testé en prod dans un bloc annulé. Aucun contrôle de sécurité ne dépend de la publication.
Retirer des tables réduit même l'exposition aux événements DELETE, qui ne passent pas par RLS. Le retour arrière rend
exactement les 45 tables, et `group_members` reste hors publication. Deux points :

- **Vérifier que le compte est bien à 6 avant le retour arrière** : `add table` échoue pour toute la liste si une seule
  table est déjà revenue.
- Avec `groups` retirée, le signal `members_changed_at` de la Lobby n'arrive plus en direct : la Lobby se recharge par
  sondage.

**2. Appliquer `20261130130000_incident_hardening.sql` (après la revue Cyber). Effet : faible sur l'IO. Risque : faible.**

La purge de `cron.job_run_details` et le délai de 60 s pour les transactions inactives ne pèsent presque rien sur l'IO,
mais ils apportent l'interrupteur `app_flags` et la sonde `health()` pour UptimeRobot. Retour arrière :
`supabase/rollback/20261130130000_rollback.sql`.

**3. Publier l'app corrigée (décision de l'utilisateur). Effet : décisif. Risque : faible (tests de tempête).**

C'est le seul correctif de fond. Après publication, on remet les 39 tables (retour arrière de 1).

**Écartés, avec la raison :**

- **`cron.log_run = off`** : il faudrait `ALTER SYSTEM`, interdit au rôle `postgres` sur Supabase (passage par le
  support). Gain : moins de 2 % du WAL. Ne vaut pas la démarche, la purge de la migration suffit.
- **`team-session-lifecycle` toutes les 5 min au lieu de chaque minute** : ~0,5 Mo de WAL par jour gagné, pour des
  sessions d'équipe qui démarreraient et finiraient avec jusqu'à 5 min de retard. Gain négligeable, défaut visible :
  non. Si on le veut quand même :
  `select cron.alter_job((select jobid from cron.job where jobname = 'team-session-lifecycle'), schedule := '*/5 * * * *');`
  retour arrière avec `schedule := '* * * * *'`.
- **Réglages de checkpoint et de WAL** (`checkpoint_timeout`, `min_wal_size`, `max_wal_size`) : modifiables seulement
  par la CLI Supabase (`postgres-config`), avec redémarrage. Allonger `checkpoint_timeout` réduirait un peu les pages
  complètes réécrites dans le WAL, mais rien de mesurable sur une base calme de 40 Mo. Baisser `min_wal_size` libère du
  disque, pas de l'IO. Pas aujourd'hui.
- **Monter en Small ou acheter des IOPS** : payant, et ce n'est pas la cause.

### Plan pour la maintenance de 13:00–15:00 UTC

1. Avant 13:00 UTC, avec le feu vert de l'utilisateur : appliquer **1** si l'app corrigée n'est pas publiée.
2. Après la maintenance, surveiller « Too many joins » dans les journaux Realtime et les pics de requêtes sur
   `group_members` et `team_sessions`.
3. Le soir ou le lendemain, une fois l'app publiée : remettre les 39 tables (retour arrière de 1) et appliquer **2**.
