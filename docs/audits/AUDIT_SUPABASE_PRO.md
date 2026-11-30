# Rentabiliser Supabase Pro : inventaire (29/11/2026)

Session Back-end. Demande de l'utilisateur (DECISIONS 29/11) : « rentabilise l'abonnement pro de supabase (il y a des choses codées basées sur le fait qu'on utilise la version gratuite) ».

**Budget : zéro coût en plus** (précisé par l'utilisateur le 29/11, via le Chief). La facture reste exactement le Pro de base. Pas d'option, pas d'instance plus grosse, aucun dépassement : même le plafond de 2 € ne s'applique pas ici. Chaque limite relevée tient dans les quotas inclus, avec une marge (§ 2 bis). Le spend cap reste activé en dernier filet.

**Rien n'est appliqué en prod, rien n'est commité.** La migration de ce lot attend la revue Cyber, puis le Chief l'applique après le feu vert de l'utilisateur.

## En bref

1. **Très peu de choses étaient vraiment bridées par le plan gratuit.** La seule limite écrite « pour le gratuit » est la taille d'une sauvegarde cloud (50 Mo). Elle passe à 200 Mo, avec en plus un quota vérifié par le serveur (12 fichiers et 250 Mo stockés au plus par compte), qui manquait jusqu'ici (Cyber P1).
2. **Les cadences de sync et de sondage ne sont pas liées au plan.** Elles protègent la puissance du serveur (instance Micro). Pro inclut la même instance Micro que celle qu'on paie déjà avec le crédit de 10 $. Si on les accélère, on finit par devoir payer une instance plus grosse. Elles restent donc telles quelles. Pour la vitesse, la piste est le Realtime (voir § 4).
3. **Bug trouvé au passage : des données coupées à 1 000 lignes.** Le tableau staff et le rapport d'équipe demandaient « jusqu'à 20 000 lignes ». L'API Supabase en renvoie **1 000 au plus par requête**, sur tous les plans. Un groupe en avait déjà **943** le 29/11, donc la coupure était proche. C'est corrigé : la lecture se fait par pages de 1 000, en parallèle. Toutes les données arrivent, et c'est rapide.
4. **Tout le reste du Pro est utilisé à moins de 1 %.** Base 24 Mo sur 8 Go, stockage 0,2 Mo sur 100 Go, 6 comptes sur 100 000 MAU.
5. **À faire à la main dans le tableau de bord (gratuit, 2 minutes)** : régler la limite globale de taille de fichier à 200 Mo, vérifier que la protection des mots de passe fuités est active et que le spend cap est bien activé (détail en § 5).

## 1. État réel du projet (mesuré le 29/11)

| Élément | Valeur | Source |
|---|---|---|
| Plan de l'organisation | **Pro** (`tier_pro`) | `get_organization` |
| Instance NexusMind | **Micro** (`max_connections = 60`), Postgres 17.6, région eu-central-2 | `get_project`, `pg_settings` |
| Autres projets actifs de l'organisation | **NatFitSport** actif (ezRes et « ExCiiD's Project » en pause) | `list_projects` |
| Taille de la base | **24 Mo** (`sync_records` : 1 935 lignes actives, 853 marqueurs de suppression, 2,3 Mo) | SQL |
| Stockage de fichiers | `backups` : 8 fichiers, 0,16 Mo ; `group-logos` : 1 fichier, 10 Ko | SQL `storage.objects` |
| Comptes | 6 | SQL `auth.users` |
| Notifications | 15 lignes, la plus ancienne du 18/11 (aucune purge) | SQL |
| Tâches pg_cron | 9 (rappels de scrims toutes les 15 min, cycle des sessions d'équipe chaque minute, 7 contrôles quotidiens). Aucune purge planifiée. | SQL `cron.job` |
| Délais de requête | `authenticated` 8 s, `anon` 3 s | SQL `pg_roles` |
| Sauvegardes Supabase | quotidiennes, **7 jours** gardés (inclus dans Pro, rien à activer) | doc « Database Backups » |
| Spend cap | **non lisible par les outils**, à vérifier dans Billing (§ 5) | — |

> **Facture :** le crédit compute de 10 $ ne couvre **qu'une** instance Micro par organisation. NatFitSport est actif dans la même organisation, donc sa propre instance (~10 $/mois) est probablement déjà facturée en plus. Ce coût ne vient pas d'Ascend et ce lot n'y change rien.

## 2. Inventaire : limite Pro à côté de la valeur actuelle

Sources : doc Supabase lue le 29/11 via `search_docs` (pages « Storage › Limits », « Realtime Limits », « Edge Functions › Limits », « Database Backups », « Manage Compute usage », « Control your costs ») et `docs/archive/RAPPORT_SUPABASE_WEB.md` pour les quotas inclus.

| # | Où | Valeur actuelle | Limite Pro | Lié au plan gratuit ? | Décision |
|---|---|---|---|---|---|
| 1 | `electron/main/cloud/cloudBackup.ts` (`MAX_BACKUP_BYTES`) + bucket `backups` (`file_size_limit`) | 50 Mo par sauvegarde | 500 Go par fichier (gratuit : 50 Mo) | **Oui**, écrit « Supabase free plan » | **Fait** : 200 Mo (code + migration `20261129230000`). Une sauvegarde pèse ~20 Ko aujourd'hui. |
| 2 | `staffDashboardCore.ts`, `reportCore.ts` : `.limit(20000)` / `.limit(2000)` | coupé à **1 000** par l'API | 1 000 lignes par requête sur **tous** les plans (réglage « Max rows ») | Non, mais c'est une perte de données silencieuse | **Fait** : lecture par pages (`src/lib/supabasePages.ts`), plafond de garde gardé (20 000 / 2 000). |
| 3 | Cadences : `livePollDelay` (15 s / 60 s / 5 min), `nextSyncDelay` (60 s / 5 min avec Realtime), sondage de secours Realtime 3 min | ≤ 3 requêtes/min au repos par client | Requêtes API **illimitées** sur tous les plans ; la vraie limite est l'**instance Micro** (budget disque saturé les 17-18/11) | **Non** : c'est la puissance de l'instance | **Inchangé.** Accélérer = risque de devoir passer en Small (+5 $/mois). La synchro au retour sur la fenêtre (29/11) couvre déjà l'attente perçue. |
| 4 | Realtime : `src/lib/realtimeCore.ts`, 2 + 2 × groupes canaux par client | ~4 à 6 canaux par client, 6 comptes | 500 connexions simultanées, 500 messages/s, 100 canaux par connexion, 5 M messages/mois (gratuit : 200 connexions, 100 msg/s, 100 canaux) | Non : la limite de canaux est la même sur les deux plans | **Inchangé**, large marge. Pro permet d'en faire plus (§ 4, idée A). |
| 5 | Purge des marqueurs de suppression (`private.purge_sync_tombstones`, 90 j par défaut, 30 j minimum) | jamais lancée (pas de cron) ; 853 lignes | 8 Go de base inclus | Non | **Inchangé.** Avec 8 Go, rien ne presse ; garder les marqueurs plus longtemps est même plus sûr pour un PC resté hors ligne. |
| 6 | Notifications, historique d'équipe | aucune purge, listes à 50-100 éléments affichés | 8 Go | Non | **Inchangé.** Rien n'est supprimé côté serveur. |
| 7 | Logos de groupe (`GROUP_LOGO_MAX_BYTES`, bucket `group-logos`) | 512 Ko | 500 Go par fichier | Non : choix produit (un logo est petit) | **Inchangé.** |
| 8 | Edge functions (7 fonctions) | appels ponctuels, aucune longue tâche | 400 s par worker (gratuit : 150 s), 2 s de CPU, 500 fonctions, 2 M appels/mois | Non : rien n'est découpé pour tenir dans 150 s | **Inchangé.** |
| 9 | Sauvegardes du compte (`MAX_CLOUD_BACKUPS = 10`, une par jour) | 10 copies | Stockage 100 Go inclus | Non | **Inchangé** : garde contre l'abus de stockage. |
| 10 | Cache des matchs Riot sur Cloudflare R2 (choisi au départ pour la bande passante du gratuit) | R2 + Workers | Egress Pro 250 Go/mois, stockage 100 Go | **Oui, à l'origine** | **Garder R2.** Sa sortie est gratuite et il est à côté du proxy (plus rapide). Le passer sur Supabase consommerait l'egress et ajouterait un aller-retour. |
| 11 | Délais de requête `authenticated` 8 s / `anon` 3 s | 8 s / 3 s | réglables | Non | **Inchangé** : garde contre les requêtes qui bloquent l'instance. |

## 2 bis. Marges par rapport aux quotas du Pro de base

Quotas inclus : page Pricing (repris de `RAPPORT_SUPABASE_WEB.md`) et doc « Realtime Limits », « Edge Functions › Limits ». « Pire cas » = un compte qui pousse chaque limite au maximum.

| Quota inclus | Usage le 29/11 | Ce que ce lot ajoute | Pire cas après le lot | Marge |
|---|---|---|---|---|
| **Base de données : 8 Go** | 24 Mo (0,3 %) | rien (aucune ligne en plus, la pagination lit les mêmes lignes) | inchangé | **> 99 %** |
| **Stockage : 100 Go** | 0,17 Mo | sauvegardes jusqu'à 200 Mo par fichier, **250 Mo au total par compte** (nouveau plafond, `cloudBackupPrune.ts`) | **Plafond imposé par le serveur** (Cyber P1) : 450 Mo par compte au plus (250 Mo déjà stockés + un dernier fichier de 200 Mo, 12 fichiers au plus). 450 Mo × 6 comptes = 2,7 Go (2,7 %). 100 Go tiennent **222 comptes** au pire cas, même avec un client modifié. À la taille réelle (~20 Ko × 10 copies = 0,2 Mo par compte) : **~500 000 comptes**. | **97 %** au pire cas aujourd'hui |
| **Egress : 250 Go/mois** (+ 250 Go en cache) | < 1 Go/mois estimé (non lisible en SQL) | tableau staff et rapport : les lignes au-delà de 1 000 arrivent (≈ 0,2 Ko par ligne projetée, donc +0,2 Mo par ouverture pour 1 000 lignes de plus) ; sauvegarde : l'envoi est entrant (non compté), le téléchargement n'a lieu qu'à la restauration | < 1,5 Go/mois à 6 comptes ; ~50 Go/mois vers 1 000 comptes actifs (rapport du 19/11) | **> 99 %** aujourd'hui, **80 %** à 1 000 comptes |
| **Realtime : 500 connexions, 5 M messages/mois** | ~4 connexions, quelques milliers de messages | rien | inchangé | **> 99 %** |
| **Edge functions : 2 M appels/mois** | appels ponctuels (invitations, rapports, calendrier) | rien | inchangé | **> 99 %** |
| **MAU : 100 000** | 4 à 6 | rien | inchangé | **> 99 %** |
| **Compute : Micro (payée par le crédit de 10 $)** | budget disque saturé une fois (17-18/11), corrigé depuis | 4 pages en parallèle au lieu d'une requête, seulement au-delà de 1 000 lignes, et seulement à l'ouverture du tableau staff ou du rapport | négligeable | Les cadences restent inchangées **pour ne pas risquer** d'avoir à payer une instance Small |

Le seul quota qu'un compte malveillant pourrait faire grimper est le stockage. Avant ce lot, **le serveur ne limitait rien** : avec son propre jeton, un compte pouvait empiler autant de fichiers de 50 Mo qu'il voulait (Cyber P1, `docs/AUDIT_SECURITE.md`). La migration ajoute donc un **quota vérifié par le serveur** dans la politique d'envoi du bucket : moins de 12 fichiers dans son dossier (10 gardés + 2 pour l'envoi qui précède la suppression des anciens) et moins de 250 Mo déjà stockés. La fonction `private.backup_quota_ok()` ne prend pas d'argument : elle ne compte que le dossier de l'appelant, donc personne ne peut lire l'usage d'un autre compte. L'app applique déjà les mêmes plafonds de son côté (`cloudBackupPrune.ts`). Le **spend cap** reste le dernier filet.

**Pourquoi 200 Mo et pas 50 Mo** (alternative proposée par Cyber, puisqu'une sauvegarde pèse ~20 Ko) : (1) la décision du 29/11 cite en premier « la taille des sauvegardes » parmi les limites du gratuit à relever ; (2) le risque se règle avec le quota serveur, pas avec la taille du fichier. Avec 50 Mo et seulement la limite de 12 fichiers, un compte monterait à 600 Mo ; avec 200 Mo, la limite de 12 fichiers et les 250 Mo stockés au plus, il plafonne à **450 Mo**. 200 Mo par fichier est donc plus sûr que 50 Mo sans plafond total. (3) Une sauvegarde complète ne tombera jamais en panne d'un coup le jour où un compte bien rempli dépasse 50 Mo.

**Garde-fous conservés ou ajoutés** : 10 sauvegardes par compte et 250 Mo au total (appliqués par l'app **et** par le serveur), plafonds de lecture (20 000 / 2 000), limite d'essais d'invitation (10/h, `redeem-invite`), délais de requête, budget du proxy Riot.

## 3. Ce qui est inclus dans Pro et ce qui coûte en plus

### Inclus dans Pro, sans coût en plus

| Élément | État |
|---|---|
| Sauvegarde cloud jusqu'à 200 Mo | **fait** (code + migration à appliquer + réglage manuel § 5) |
| Lecture complète du tableau staff et du rapport | **fait** (code) |
| Sauvegardes quotidiennes Supabase, 7 jours | déjà actif, rien à faire |
| Protection des mots de passe fuités (HaveIBeenPwned) | **Pro seulement**, à vérifier dans Auth (§ 5) |
| Edge functions jusqu'à 400 s | disponible, pas encore utile |
| Realtime 500 connexions / 5 M messages | utilisé à ~1 % |
| Logs gardés plus longtemps que le gratuit | disponible, rien à faire |

### Coûte en plus : **à ne pas activer**

| Option | Prix mensuel | Pourquoi non |
|---|---|---|
| Instance Small | ~15 $/mois, soit **~5 $** de plus après le crédit de 10 $ | budget zéro coût en plus. Inutile à 6 comptes. |
| Instance Medium | ~60 $/mois (~50 $ de plus) | idem |
| PITR (restauration à la seconde) | ~100 $/mois (7 jours), et il faut au moins une instance Small | idem ; les 7 jours de sauvegardes quotidiennes suffisent |
| Branching (bases de test) | facturé à l'heure de compute par branche (~0,01344 $/h en Micro, soit ~10 $/mois si une branche reste ouverte) | idem ; les tests passent par PGlite en local |
| Read replica | prix d'une instance en plus | idem |
| IPv4 dédiée, domaine personnalisé, IOPS en plus | payants hors spend cap | idem |
| Couper le spend cap | dépassements facturés (egress 0,09 $/Go, stockage 0,0213 $/Go, base 0,125 $/Go…) | **le spend cap reste activé** |

Les options de compute, PITR, branching et IOPS ne sont **pas couvertes par le spend cap** : même spend cap activé, les allumer coûte de l'argent. Il ne faut pas les toucher.

## 4. Idées que Pro permet (rien n'est construit)

| Idée | Ce que ça change | Coût | Avis |
|---|---|---|---|
| **A. Synchro instantanée entre ses propres PC.** Publier `sync_records` en Realtime, filtré sur `user_id`. | Un changement sur le PC 1 arrive sur le PC 2 en ~1 s, au lieu de 5 min au plus aujourd'hui. Moins de sondages, donc moins de charge. | 0 € (messages largement dans les 5 M) | **Recommandé**, le meilleur gain de vitesse. Migration + RLS, donc revue Cyber. Attention à la taille des données (1 Mo max par message, sinon on relit la ligne). |
| B. Sauvegarde cloud plus complète, ou plus de copies (30 au lieu de 10) | Plus d'historique de restauration | 0 € tant que < 100 Go | Utile seulement si les sauvegardes grossissent. Pas maintenant. |
| C. Clips vidéo courts dans Storage (partage d'un moment à l'équipe) | Partage sans YouTube | Rapidement payant : 100 Go = ~110 clips de 1080p éco, et l'egress compte à chaque lecture | **Non**, sauf petits clips très compressés avec quota par compte. |
| D. Tâches serveur plus longues (edge functions 400 s), ex. rapport hebdo calculé côté serveur | Rapports prêts à l'ouverture | 0 € | Possible plus tard, pas urgent. |
| E. Planifier la purge des marqueurs de suppression (180 j) | Base plus propre | 0 € | Pas utile avant des centaines de milliers de lignes. |

## 5. À faire à la main (utilisateur ou Chief, gratuit)

1. **Storage › Settings › Global file size limit : 200 MB** (ou plus). Sinon la nouvelle limite du bucket ne s'applique pas. Le projet a été créé pendant qu'il était peut-être encore au gratuit : la limite globale y est sans doute restée à 50 Mo.
2. **Organisation › Billing › Cost Control : vérifier que le spend cap est activé.** Avec le spend cap, le Realtime reste plafonné à 500 connexions, ce qui suffit largement.
3. **Authentication › Providers › Email : activer « Prevent use of leaked passwords »** s'il ne l'est pas (inclus dans Pro).
4. Après application de la migration, relire `select file_size_limit from storage.buckets where id = 'backups'` (attendu : 209715200).

## 6. Fichiers du lot (non commités)

- `src/lib/supabasePages.ts` (nouveau) : lecture par pages de 1 000 lignes, 4 pages en parallèle, avec un plafond de garde.
- `src/lib/staffDashboardCore.ts`, `src/lib/reportCore.ts` : lectures de `sync_records` et `assigned_objectives` par pages, triées sur une colonne unique (`seq`, `id`).
- `electron/main/cloud/cloudBackup.ts` : `MAX_BACKUP_BYTES` à 200 Mo, `MAX_ACCOUNT_BACKUP_BYTES` à 250 Mo, message d'erreur tiré de la constante.
- `electron/main/cloud/cloudBackupPrune.ts` (nouveau) : choisit les copies à supprimer (10 au plus, 250 Mo au total, la plus récente toujours gardée) ; test `tests/unit/cloudBackupPrune.test.ts`.
- `supabase/migrations/20261129230000_backups_bucket_pro_limit.sql` (bucket à 200 Mo + quota serveur `private.backup_quota_ok()` dans la politique d'envoi) et `supabase/rollback/20261129230000_rollback.sql` (50 Mo, ancienne politique, fonction supprimée).
- `scripts/test-backups-quota.mjs` : 17 vérifications sur PGlite (Postgres 17 jetable, jamais la prod), dont le refus du 13ᵉ envoi, le refus au-delà de 250 Mo stockés, l'isolement entre comptes et la migration et le rollback appliqués deux fois. Lancer `node scripts/test-backups-quota.mjs %TEMP%\pg` : 17/17.
- Tests : `tests/unit/supabasePages.test.ts` (nouveau) ; les faux clients de `staffDashboardCore.test.ts` et `reportCore.test.ts` savent maintenant faire `order` / `range`.

**Ordre de mise en prod** : (1) le réglage global à 200 Mo et la migration, (2) puis la release de l'app. Sans la migration, une sauvegarde entre 50 et 200 Mo est refusée par le serveur avec un message clair. Ça ne casse rien, mais aucune sauvegarde n'approche 50 Mo aujourd'hui.

**Non vérifié** : la valeur exacte du réglage « Max rows » de l'API (1 000 par défaut, non lisible en SQL). La pagination marche quelle que soit cette valeur.
