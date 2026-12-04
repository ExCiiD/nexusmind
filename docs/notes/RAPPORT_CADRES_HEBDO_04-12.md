# Cadres MVP / Grinder / Addicted différents selon le PC — rapport Back (04/12/2026)

Demande du Chief : confirmer les causes, proposer une source unique, chiffrer et préparer la migration, et dire s'il
existe un correctif local en attendant. Rien n'a été modifié : ni code, ni prod, ni commit. Les constats viennent de la
base Supabase (lecture seule) et de la base locale de ton PC (`%APPDATA%\nexusmind\data\nexusmind.db`, lecture seule).

## 1. Les causes, confirmées

Le groupe « AscendTest » compte 4 membres, tous vérifiés : 3XC (toi), Njörd, AYURA et kzy, affiché « SuoMa1 ». C'est
lui, « Suoma ». S'y ajoutent l'invité Sxynix (titulaire) et deux joueurs en essai, Gridouu et TFT Gragas. Njörd est
désormais **vérifié** : il a mis l'app à jour.

Les cadres affichés aujourd'hui sont ceux de la **dernière semaine terminée, celle du 23/11**. Chaque PC calcule cette
semaine seul (`electron/main/weeklyAwards.ts`), puis la **fige** : une semaine stockée n'est plus jamais recalculée
(`storeWeeks`, `update: {}`).

### MVP — trois résultats différents (kzy chez toi, toi chez Njörd, personne chez Ayura)

Le MVP ne compte que les **parties d'équipe**, c'est-à-dire les parties où au moins 3 joueurs du roster *local* étaient
du même côté (règle 2, #46). Le résultat dépend donc du roster que chaque PC avait **au moment où il a figé la
semaine**.

**Preuve sur ton PC.** La semaine du 23/11 a été figée le 30/11 à 03 h 32, heure de Maurice. L'équipe locale ne
contenait alors que Njörd, AYURA et kzy :
- toi, tu as été ajouté le 30/11 à 21 h 19 (heure de Maurice), quand le propriétaire qui joue (`also_plays`) est
  devenu un joueur de l'équipe ;
- Sxynix a été ajouté le 01/12.

Seules 3 parties avaient ces trois joueurs ensemble. kzy les gagne avec 48,5 de moyenne, contre 41,3 pour AYURA et
37,2 pour Njörd. Le résultat est figé à vie.

**Njörd** a calculé plus tard, avec la mise à jour qui a purgé ses MVP. Son roster te contenait (et sans doute Sxynix) :
il y a plus de parties d'équipe, et **tu** gagnes.

**Ayura** voit « personne ». Son PC a figé la semaine sans que personne n'atteigne 3 parties d'équipe : un roster
différent au moment du calcul, ou une version différente.

Facteurs secondaires qui jouent dans le même sens :
- la version de l'app : la règle MVP 2 date de la beta.10, et la beta.8 de Njörd comptait toutes les parties ;
- le moment où chaque PC est passé : la semaine est figée au premier passage après lundi 03 h (heure locale) ;
- un membre dont le Riot ID renvoie 404 est **ignoré sans bloquer** la mise à jour figée (`resolveMembers` ne compte
  comme échec que les erreurs autres que 404).

### Grinder — confirmé, il diverge forcément

Riot ne garde aucun historique de LP : le Grinder vient des relevés de rang (`RankSnapshot`) que **chaque PC** prend
seulement quand son app tourne. Ces relevés sont pris au démarrage puis toutes les 4 h, et jamais à moins de 20 min
d'un relevé précédent du même joueur.

La référence de début de semaine est le dernier relevé d'avant lundi, s'il a moins de 7 jours ; sinon c'est le premier
relevé de la semaine. Deux PC n'ont jamais les mêmes relevés, donc jamais les mêmes LP gagnés.

**Exemple chez toi :** 80 relevés en tout depuis le 19/11. Pour la semaine du 23/11, seule AYURA apparaît (+75 LP sur
64 parties). Njörd n'y figure pas, alors que son propre PC le relève bien plus souvent et le voit gagnant.

### Addicted — identique partout, comme prévu

Ce cadre ne dépend que du nombre de parties de chaque joueur dans l'historique Riot. Il ne passe ni par les parties
d'équipe ni par les relevés de rang, et AYURA domine nettement (66 parties contre 15).

### L'équipe locale correspond-elle au groupe Supabase ? Pas toujours

1. **Elle suit le groupe, mais avec du retard.** L'équipe locale n'est resynchronisée que quand un écran d'équipe
   s'ouvre (`GroupTeamGate`). Ses identifiants de membres sont propres à chaque PC ; heureusement, les résultats
   retrouvent le gagnant par son puuid.
2. **5 joueurs hors du groupe sur ton PC.** L'équipe locale contient HAB Blàst, SpicyGuts, Underrated, Sinami et soleil,
   ajoutés le 30/11. Ils ne sont ni membres ni invités du groupe.
   - Ils ont aussi été republiés le 03/12 dans le roster partagé (`team_rosters`).
   - Ils comptent dans le seuil « 3 joueurs du roster » du MVP.
   - Leur origine est à éclaircir côté Front : la synchronisation devrait les retirer. **Suivi proposé à part.**
3. **Le fuseau horaire.** Les semaines vont du lundi 00 h au lundi suivant **à l'heure locale du PC**. Ton PC est réglé
   sur Maurice (UTC+4). Si les autres sont en France (UTC+1), une partie jouée le dimanche entre 21 h et minuit (heure
   française) tombe dans une autre semaine chez toi.

## 2. Source unique proposée

L'idée : un résultat par groupe, par semaine et par cadre, écrit une seule fois dans Supabase et lu par tout le monde.
Pour le Grinder, on y ajoute des relevés de rang mis en commun.

### Table A — `public.group_weekly_awards` (les semaines terminées)

| colonne | rôle |
|---|---|
| `group_id uuid` | référence vers `groups`, supprimé avec le groupe |
| `week_key date` | le lundi de la semaine, dans **un seul fuseau pour tout le groupe** (proposé : Europe/Paris, décision ci-dessous) |
| `kind text` | `mvp`, `grinder` ou `addicted` (contrainte check) |
| `winner_puuid text null` | même contrainte de format que `group_members.puuid` ; null si personne ne se qualifie |
| `value numeric`, `games int` | les mêmes valeurs qu'aujourd'hui |
| `race jsonb` | le classement, clé = puuid, 20 entrées au maximum |
| `roster_puuids text[]` | le roster utilisé pour le calcul (audit, et vérification de complétude) |
| `rule_version int` | version de la règle (MVP 2 aujourd'hui) |
| `computed_by uuid`, `computed_at timestamptz` | qui a écrit le résultat, et quand |

La clé primaire est `(group_id, kind, week_key)`.

**Identité des joueurs.** On stocke le puuid, qui est le même sur tous les PC car tout passe par la même clé Riot via
le proxy. `group_members.puuid` et `group_guest_players.puuid` sont déjà dans la base partagée : ce n'est **pas** le
puuid brut du client, donc Cyber M1 est respecté.

**Écriture : aucune policy insert, update ou delete pour les clients.** Une seule fonction RPC security definer,
`submit_weekly_awards(p_group, p_week, p_rows jsonb)`. Elle vérifie que :
- l'appelant est membre du groupe (`private.group_role(group_id) is not null`) ;
- la semaine est terminée depuis au moins le délai de grâce, calculé côté serveur ;
- chaque puuid est dans le roster du groupe (membres vérifiés et invités qui jouent) ;
- le roster soumis contient **tous** les joueurs du groupe qui ont un puuid, sinon la fonction refuse : on ne fige plus
  avec un roster incomplet ;
- le nombre de lignes et de puuids reste borné.

Elle insère avec `on conflict do nothing` : le premier PC gagne. La seule exception : une ligne de `rule_version`
supérieure remplace une ancienne. Une ancienne version de l'app ne peut donc jamais écraser une nouvelle.

**Lecture :** `private.group_role(group_id) is not null`.

**Remise à zéro (option) :** une RPC réservée au staff (`private.is_group_staff`) qui supprime une semaine pour la
faire recalculer.

**Limite à connaître :** le calcul reste fait par un client. Un membre malveillant pourrait soumettre un faux MVP en
premier. L'enjeu est cosmétique ; on garde `computed_by`, la remise à zéro par le staff et les contrôles de roster.
Pour une confiance totale, il faudrait l'option C plus bas.

### Table B — `public.group_rank_readings` (relevés de rang mis en commun, pour le Grinder)

Colonnes : `group_id`, `puuid`, `queue` (`solo`), `ladder int`, `wins int`, `losses int`, `taken_at`, `seen_at`.

**Écriture :** une RPC `submit_rank_readings(p_group, rows)`. Elle accepte uniquement les puuids du roster du groupe
et des dates pas trop dans le futur. Elle reprend la logique locale actuelle : une ligne par changement de rang ;
sinon, elle avance `seen_at`.

**Lecture :** les membres du groupe.

**Rétention :** on supprime les relevés de plus de 6 semaines dans la même RPC, sans pg_cron.

**Effet :** tous les PC calculent le Grinder sur **la réunion des relevés** de tout le groupe. La course de la semaine
en cours devient la même partout, et celui qui fige la semaine a les meilleures données. Pour laisser aux PC le temps
d'envoyer leurs relevés, le Grinder ne serait figé qu'à lundi + 24 h ; MVP et Addicted gardent les 3 h actuelles.

### Option C (non recommandée pour l'instant) — calcul côté serveur

Une edge function planifiée calculerait les cadres de chaque groupe avec la clé Riot du serveur. C'est la seule
solution infalsifiable. En échange, il faut porter le score MVP en Deno, consommer le quota Riot du proxy et maintenir
un job. Les tables A et B donnent le même affichage pour bien moins de travail.

### Côté app (nouvelle version)

1. `team:weekly-awards` lit d'abord la table A pour le groupe de l'équipe (`Team.groupId`), puis fait correspondre les
   puuids aux membres locaux.
2. Si une semaine manque et qu'elle peut être figée, l'app la calcule avec le roster **du groupe**, pas l'équipe
   locale, puis la soumet. En cas de refus (roster incomplet), elle se rabat sur le calcul local actuel, sans le figer.
3. Les relevés de rang que l'app prend déjà (`readRanks`, et le chemin de `lft.ipc`) sont aussi envoyés dans la
   table B pour les joueurs du groupe. Au premier lancement, l'app envoie aussi l'historique local des 6 dernières
   semaines.
4. Le web pourra afficher les mêmes cadres en lisant les tables A et B : c'est un bonus, sans Riot ni base locale.

### Décision à prendre (pour le Chief et l'utilisateur)

Quel fuseau définit la semaine d'un groupe ?
- **Europe/Paris pour tout le monde** (recommandé, simple).
- Ou le fuseau du propriétaire du groupe, stocké dans `groups`.

Avec Paris, tes semaines à Maurice commenceraient le lundi à 03 h, heure locale.

## 3. Coût, migration, RLS, compatibilité

- **Coût Supabase : 0 €** dans le plan Pro.
  - Table A : 3 lignes par groupe et par semaine.
  - Table B : environ 5 à 10 joueurs × quelques changements de rang par jour, soit de l'ordre de 100 lignes par jour
    et par groupe, limité à 6 semaines.
  - Au total, quelques Mo au maximum, loin des 8 Go inclus.
  - Les requêtes s'ajoutent aux lectures existantes (une lecture toutes les 30 min quand l'écran est ouvert, une
    écriture toutes les 4 h).
  - Pas de Realtime nécessaire, pas d'edge function, pas de pg_cron.
- **Migration :** à écrire dans `supabase/migrations/2026120x_group_weekly_awards.sql`, avec son rollback. Elle contient
  les 2 tables, la RLS select uniquement, les 2 RPC (et en option la RPC de remise à zéro du staff), `revoke all` sur
  les fonctions pour `public` et `anon`, et `grant execute` pour `authenticated`.
  **Relecture de Cyber obligatoire** : RPC security definer, contrôle du roster, bornes de taille, rétention.
- **Compatibilité avec les anciennes versions :**
  - Elles ne connaissent pas ces tables : elles continuent leur calcul local et restent différentes jusqu'à leur mise à
    jour.
  - Elles n'écrivent jamais dans la table A, donc ne peuvent pas la polluer.
  - Aucune table existante ne change.
  - Les historiques locaux déjà figés ne sont **pas** envoyés : ce sont justement eux qui divergent. Le premier PC à
    jour recalcule les 4 dernières semaines depuis l'historique Riot. Pour le MVP et Addicted, le résultat est exact.
    Pour le Grinder, il vient des relevés mis en commun.

## 4. Correctif local en attendant, sans migration Supabase

Ce que l'on peut faire sans toucher à la prod (code seulement, vérifié par les tests, livré dans une beta) :

1. **Ne plus figer une semaine avec un roster incomplet.** Le renderer connaît le roster du groupe. Il transmet à
   `team:weekly-awards` les puuids des joueurs du groupe, ou bien l'app lit les membres du groupe déjà en cache. La
   semaine n'est figée que si chacun d'eux est présent dans l'équipe locale avec son puuid. Un membre en 404 bloque
   aussi la mise à jour figée, au lieu d'être ignoré.
2. **Recalculer une semaine figée si le roster a changé.** On stocke l'empreinte du roster utilisé : dans `raceJson`,
   qui n'est relu nulle part, ou dans un petit fichier JSON local. Une semaine encore dans la fenêtre de 4 semaines
   dont l'empreinte diffère du roster actuel est recalculée.
3. **Purge unique tout de suite :** passer `MVP_RULE_VERSION` à 3. Au démarrage de la nouvelle version, chaque PC
   recalcule ses MVP des 4 dernières semaines avec le roster actuel.
   - Cela corrige le MVP « kzy » figé chez toi.
   - Prix : les séries et totaux MVP au-delà de 4 semaines sont perdus, car ces semaines ne sont plus recalculables.
4. **Fuseau fixe :** calculer les semaines en Europe/Paris plutôt qu'à l'heure du PC (`Intl`, même règle partout).
   C'est la même décision que plus haut.
5. **Grinder :** **aucun correctif local ne le rend identique**, car chaque PC n'a que ses propres relevés. On peut
   seulement le rendre moins faux : ne pas attribuer le cadre quand le PC n'a aucun relevé à moins de 24 h du début de
   la semaine. Il vaut mieux « pas de Grinder » qu'un mauvais gagnant ; c'est une décision produit.

Avec les points 1 à 4 et des PC à jour, le **MVP et Addicted deviennent identiques** sur tous les PC, et le Grinder
reste approximatif. Avec les tables A et B, les **trois cadres** deviennent identiques.

## Suivi hors sujet

Les 5 joueurs hors du groupe dans l'équipe locale de ton PC (HAB Blàst, SpicyGuts, Underrated, Sinami, soleil)
viennent d'un chemin qui contourne la synchronisation avec le groupe. Ils ont aussi été publiés dans `team_rosters` le
03/12. C'est à vérifier côté Front ou Lineup.

## Mise en œuvre (04/12, go de l'utilisateur « Oui, les deux »)

Rien n'est appliqué ni commité.

**Correctif local** (`electron/main/weeklyAwards.ts`, `src/lib/weeklyAwardsCore.ts`) :
- les semaines se calculent en `AWARD_WEEK_TZ = 'Europe/Paris'`, une seule constante ;
- une équipe de groupe est calculée avec le roster **du groupe**, et non avec la copie locale de l'équipe ;
- une semaine n'est figée que si chaque joueur a un puuid vérifié ;
- chaque semaine stockée garde l'empreinte de son roster, et elle est recalculée quand le roster change ;
- `MVP_RULE_VERSION` passe à 3.

**Tables partagées :**
- la migration `supabase/migrations/20261204120000_group_weekly_awards.sql` et son rollback ;
- le client `electron/main/cloud/weeklyAwardsShared.ts` (IO) et `src/lib/weeklyAwardsSharedCore.ts` (logique pure).

Sans la migration, l'app lit le roster directement dans les tables du groupe et garde le calcul local. Elle ne
redemande pas les tables partagées avant une heure.

**Tests :**
- `tests/unit/weeklyAwardsCore.test.ts` : fuseau, heure d'été, empreinte du roster ;
- `tests/unit/weeklyAwardsSharedCore.test.ts` ;
- `tests/unit/weeklyAwardsGroup.test.ts` : roster du groupe, roster incomplet, recalcul quand le roster change,
  résultat du groupe prioritaire, tables absentes ;
- `tests/unit/weeklyAwardsIpc.test.ts`, mis à jour.

Le SQL a été testé en prod dans un bloc annulé (27 cas), puis envoyé à Cyber pour relecture.
