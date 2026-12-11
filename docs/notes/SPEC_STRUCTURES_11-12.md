# Spec — taille des groupes, nouveaux rôles staff et « structures » (11/12)

Session de spécification du Chief, 11/12/2026. Source : `docs/DECISIONS.md`, ligne du 11/12 « Taille des groupes et
"structures" » (remplace les limites du lien d'équipe du 10/12 : 7 joueurs + 3 staff). Aucun code, aucune migration
appliquée : la production a seulement été lue en SELECT (projet Supabase `zwubyzrfpelhxjjezvrh`, 11/12), sans recopier
de données personnelles.

Décisions prises en compte : « Taille des groupes et structures », « Structures, création et direction » et « Structures : réponses aux 12 questions » (11/12). Rappel : un groupe a **au plus 8 joueurs (5 titulaires + 3 subs) et 5 staff**. Rôles staff : coach,
**assistant coach**, **positional coach** (coache une seule lane), analyste, manager, en nombre libre par rôle dans la
limite de 5. Au-delà on crée un autre groupe ; une **structure** réunit et dirige plusieurs groupes et peut en créer.

---

## 1. L'existant

### 1.1 Les tables

- **`groups`** : nom, type (`team` ou `coaching`), créateur, logo, seuil de charge hebdo, **manager référent** (une
  personne, colonne `referent_manager`). Aucune notion de structure ni de groupe parent.
- **`group_members`** (une ligne par personne et par groupe) :
  - **`roles`** : la liste des rôles, **cumulables** (décision du 30/11) parmi owner, coach, manager, analyste,
    titulaire (`starter`), sub, essai (`tryout`). Titulaire et sub s'excluent. C'est la source de vérité.
  - **`role`** : le « siège » principal, déduit de `roles` par un trigger (owner > joueur > coach > manager >
    analyste). Les anciennes règles de sécurité lisent encore cette colonne.
  - **`staff_roles`**, **`also_plays`**, **`lineup`** : colonnes plus anciennes, tenues à jour par le même trigger à
    partir de `roles` (l'owner qui « joue aussi », titulaire ou sub).
  - **`coach_level`** : `head` ou `assistant`, seulement si la personne est coach (trigger : un coach sans niveau est
    `head`). **L'assistant coach existe donc déjà** depuis la décision du 04/12 (« voit Management, ne modifie que
    Tâches et Essais »), comme un niveau du rôle coach et non comme un rôle à part.
  - `is_captain` (capitaine, droits de planning), apparence de carte, Riot ID et PUUID vérifié.
- **`group_guest_players`** : invités sans compte Ascend (essais, ou titulaires et subs suivis par Riot ID). Rôles
  possibles : titulaire, sub, essai. Fusionnés dans `group_members` quand la personne rejoint Ascend.
- **`group_sharing`** : ce que chaque membre partage avec le groupe, dont `share_wellbeing`.

### 1.2 L'owner

Un seul owner par groupe (trigger `group_members_one_owner`). Il crée le groupe (`create_group`, 10 groupes possédés au
plus par personne), transmet son rôle (`transfer_group_ownership`, en disant ce qu'il devient : coach, manager,
analyste, joueur ou il quitte). Depuis le 02/12 il peut cocher des rôles staff « pour l'affichage » ; ses droits restent
ceux d'owner. Par le lien d'équipe, le premier coach confirmé devient owner, mais il reçoit alors les rôles `owner`
seuls : **son étiquette coach disparaît** (voir § 1.5, point d'attention).

### 1.3 Les manières d'entrer dans un groupe (et leurs limites actuelles)

| Chemin | Qui | Limite de taille vérifiée aujourd'hui |
|---|---|---|
| `create_group` | tout utilisateur | aucune (10 groupes possédés par personne) |
| Code de groupe (`create_group_invite` puis `join_group`) | owner, coach head, analyste créent le code ; seul l'owner invite un coach ou un manager | **aucune** : un code vaut jusqu'à 100 utilisations |
| Lien d'équipe admin (`admin_create_team_link`, Edge `redeem-invite-link` v3, page `site/public/invite.html`, trigger `group_link_bind_on_confirm`) | l'admin crée le lien d'un groupe vide ; chacun choisit son rôle à l'inscription | **oui** : 7 joueurs dont 5 titulaires, 3 staff (`private.team_link_cap`, `private.team_link_full`), comptés sous verrou, places en attente comprises |
| Changement de rôles (`set_roster_roles`) | owner, manager, head coach | aucune |
| Invité sans compte (`add_group_guest`) | owner, manager, head coach ; assistant coach pour les essais | 30 invités par groupe, tous rôles confondus |
| Fusion d'un invité en membre (`confirm_guest_merge`) | staff | aucune |

**Où les limites sont vérifiées** : uniquement pour le lien d'équipe, à trois endroits.
- SQL : `private.team_link_cap` (7 / 5 / 3) et `private.team_link_full` (rôles pleins), appelés par la réservation de
  place sous le verrou de la ligne du lien.
- Edge : `redeem-invite-link` renvoie « complet » et rend la place si le compte ne peut pas être créé.
- Front : la page `/invite` du site grise un rôle plein ; le texte « 7 joueurs au plus (dont 5 titulaires) et 3 membres
  du staff » est écrit en dur dans `site/public/invite.html` et dans `fr.json` / `en.json` (`ruleCaps`) ; l'onglet
  DevAdmin `TeamLinksTab.tsx` et `src/lib/teamLinkCore.ts` affichent les plafonds renvoyés par `admin_team_links`.

Aucun autre chemin ne compte les joueurs ni le staff : un groupe peut aujourd'hui dépasser 8 joueurs par un code de
groupe, un changement de rôle ou une fusion d'invité.

### 1.4 Les droits du staff aujourd'hui (fonctions de la base)

| Fonction | Qui passe |
|---|---|
| `is_group_staff` (lectures staff : reviews partagées, commentaires, suivi…) | owner, coach (tout niveau), analyste |
| `is_full_staff` (créer un code de groupe…) | `is_group_staff` sans l'assistant coach |
| `can_manage_roster` (rôles, titulaires/subs, invités) | owner, manager, head coach |
| `can_manage_trials` (essais) | `can_manage_roster` + assistant coach |
| `can_edit_calendar`, `can_manage_session` | owner, manager, head coach, capitaine |
| `can_manage_followup` (suivi d'équipe, page Coaching) | owner, head coach, manager référent |
| `can_manage_tournaments` | owner, manager, head coach |
| `can_read_wellbeing` (détails du check-in) | owner, coach (tout niveau), analyste, **qui ne jouent pas**, et seulement si le joueur partage son bien-être avec le groupe et a donné son consentement |
| `wellbeing_staff_recipients` (alertes bien-être du planning) | coachs (tout niveau) et managers ; l'owner s'il n'y a pas de manager |
| DevAdmin (`devadmin_view`) | l'admin, en lecture seule, avec MFA, vue coach / analyste / joueur / manager ; jamais le bien-être |

### 1.5 La production (lue le 11/12, SELECT seulement)

- **1 groupe** en tout (type équipe), 4 membres, 3 invités sans compte. Personne n'est dans plus d'un groupe.
- Au plus 4 joueurs (titulaires + subs, invités compris) et 3 staff dans ce groupe ; aucun essai seul.
- **0 groupe dépasse les nouvelles limites** (8 joueurs, 5 titulaires, 3 subs, 5 staff), et 0 ne dépassait les
  anciennes (7 + 3).
- 0 lien d'équipe créé, 0 place réservée, 0 code de groupe actif, 0 `coach_level` posé, 0 manager référent, 0 membre
  qui partage son bien-être avec le groupe. Un seul compte admin.

Points d'attention relevés en passant (à corriger dans le lot 1 ou 2, pas maintenant) :
1. Le coach qui devient owner par le lien d'équipe perd l'étiquette « coach » (`team_link_member_roles` donne
   `owner` seul) : il n'a donc pas de `coach_level` et n'apparaît pas comme coach dans les listes de destinataires.
2. Le code de groupe (`join_group`) n'a aucune limite de taille ni de rôle : il faudra le faire passer par la même
   vérification que les autres chemins.

---

## 2. Les limites (décidé)

### 2.1 Ce qu'on compte

Décisions du 11/12 (« Taille des groupes » et « réponses aux 12 questions », points 1 à 3) :

- **Joueurs** = membres et invités sans compte (non fusionnés) dont les rôles contiennent titulaire ou sub.
  **Titulaires ≤ 5, subs ≤ 3**, donc joueurs ≤ 8.
- **Staff** = membres qui ont au moins un rôle staff (coach, assistant coach, positional coach, analyste, manager)
  **et aucun rôle de joueur** : un joueur qui a aussi un rôle staff ne compte que comme joueur. **Staff ≤ 5**, sans
  limite par rôle.
- **Ne comptent dans aucun quota** :
  - **le rôle d'owner seul** : owner de groupe (il peut y en avoir plusieurs, § 5) et owner ou directeur de structure.
    L'owner reste une personne du groupe, il apparaît partout comme aujourd'hui. **Un owner qui joue (titulaire ou
    sub) compte comme joueur** (T4, décidé le 11/12) ; il ne compte jamais dans le staff, même avec une étiquette
    coach, manager ou analyste ;
  - **les essais** (un membre ou un invité dont le seul rôle de joueur est « essai ») sont hors des 8 joueurs, mais
    **5 essais au plus en même temps par groupe** (T1, décidé le 11/12) ; la limite actuelle de 30 invités reste ;
  - l'admin DevAdmin (jamais membre).
- **Une personne est comptée une fois** : un invité en cours de fusion avec un membre (le membre est son candidat à la
  fusion, ou détient le même PUUID vérifié, ce que `confirm_guest_merge` exige) n'est pas compté en plus du membre.
- **Comptées** : les places réservées ou en attente de confirmation par le lien d'équipe (10 minutes / 24 h, règle GI3
  inchangée), sauf celle d'une personne devenue owner.
- **Groupes de coaching** : aucune de ces limites.

### 2.2 Où on vérifie : côté serveur, sur tous les chemins

Une seule règle dans la base, déclenchée **avant chaque ajout ou changement de rôles** dans `group_members` et
`group_guest_players` (groupes « équipe » seulement). Elle verrouille la ligne du groupe (deux ajouts en même temps ne
peuvent pas prendre la dernière place), recompte et refuse avec le code **`GROUP_FULL`** et le quota plein
(`starters`, `subs`, `players`, `staff`). Posée sur les tables, elle couvre tous les chemins du § 1.3 : code de groupe
(`join_group`), lien d'équipe, changement de rôles, fusion d'invité, passation d'owner.

Le lien d'équipe garde son propre comptage (il réserve avant que le compte existe) mais lit les mêmes plafonds : une
seule source pour les nombres 5 / 3 / 8 / 5.

L'interface montre la règle avant l'erreur : rôle grisé « complet » dans le choix du rôle (Management, page `/invite`),
et le message « Ce groupe est complet (8 joueurs). Crée un autre groupe, ou réunis-les dans une structure. »

### 2.3 Les groupes qui dépassent déjà : gel des ajouts

Aucun aujourd'hui (§ 1.5), mais la règle existe pour les cas futurs.
- Une modification est refusée seulement si, après elle, un quota est dépassé **et** que le compte de ce quota
  augmente. Retirer quelqu'un, passer un titulaire en sub (si les subs ont de la place), retirer un rôle : toujours
  permis.
- Personne n'est retiré, rétrogradé ou déplacé par Ascend. Les personnes qui gèrent le roster voient dans Management :
  « Le groupe dépasse la limite : 9 joueurs pour 8. Aucun ajout possible tant qu'il n'est pas revenu à 8. » Les
  joueurs ne voient rien.
- La DevAdmin liste les groupes en dépassement (comptes seulement, sans noms).

---

## 3. Les nouveaux rôles staff (décidé)

### 3.1 Le modèle

L'assistant coach existe déjà comme **niveau de coach** (`coach_level = assistant`), et toutes les règles de sécurité
qui donnent une lecture « coach » passent par le rôle coach. On garde ce modèle et on l'étend :
- `coach_level` prend trois valeurs : `head`, `assistant`, `positional` ;
- **lanes du positional coach** : une lane (TOP, JUNGLE, MID, ADC, SUPPORT) ou le **duo bot** (ADC + SUPPORT), rien
  d'autre (décision, point 6) ; obligatoire pour `positional`, vide sinon ;
- l'interface présente trois rôles distincts (« Coach », « Assistant coach », « Positional coach · Mid ») ; une
  personne a un seul niveau de coach dans un groupe ;
- le lien d'équipe ajoute ces deux choix à l'inscription (le positional coach choisit sa lane ou le duo bot). Rang pour
  l'owner provisoire : coach (head) > manager > analyste > assistant ou positional coach > joueur.

Pourquoi pas deux nouveaux rôles dans `roles` : il faudrait les ajouter un par un dans des dizaines de règles de
lecture. Avec les niveaux, chaque écriture sensible est déjà réservée au head coach (`is_head_coach`) ; il reste à
**retirer explicitement** au positional coach ce qu'il ne doit pas lire et à limiter ses écritures à sa lane. La revue
Cyber vérifie ce retrait règle par règle.

### 3.2 Le tableau des droits (décidé, points 4 à 7)

« lane » : seulement pour les joueurs de sa lane (titulaires, subs, essais de cette lane). ✗ : non. En gras : ce qui
change par rapport à aujourd'hui. L'owner et le directeur de structure ont, sur les groupes de leur structure, les
droits de la colonne Owner (§ 4.2), sauf le bien-être (trou T3).

| Action | Owner | Coach (head) | Assistant coach | Positional coach | Analyste | Manager |
|---|---|---|---|---|---|---|
| Voir le roster, Management (lecture) | oui | oui | oui | **oui** | oui | oui |
| Changer rôles, titulaires/subs, invités | oui | oui | ✗ | **✗** | ✗ | oui |
| Essais (ajouter, noter, décider) | oui | oui | oui | **lane** | ✗ | oui |
| Tâches (créer, assigner) | oui | oui | oui | **lane** | ✗ | oui |
| Planning : créer, modifier | oui | oui | ✗ (demande) | **✗ (demande)** | ✗ (demande) | oui |
| Coaching : commentaires, objectifs, plan de dev, review envoyée au coach | oui | oui | oui | **lane** | oui | ✗ |
| Suivi d'équipe et page Coaching (modifier) | oui | oui | ✗ | **✗** | ✗ | référent |
| Rapport hebdo, Stats collectives, Labo d'équipe (lecture) | oui | oui | oui | **oui, toute l'équipe** | oui | oui |
| « À revoir » : supprimer un moment | oui | oui | oui | **lane** | oui | ✗ |
| Tournois (gérer) | oui | oui | ✗ | **✗** | ✗ | oui |
| Créer un code de groupe | oui | oui | ✗ | **✗** | oui | ✗ |
| Bien-être : détails du check-in (si le joueur partage) | oui* | oui* | oui* (inchangé) | **✗** | oui* | ✗ |
| Bien-être : alertes du planning | si pas de manager | oui | oui | **✗** | ✗ | oui |
| XP staff | oui | oui | oui | **oui** | oui | oui |

\* seulement s'il ne joue pas dans ce groupe (règle actuelle).

### 3.3 Sécurité des données (RLS) et bien-être

- **Lectures héritées** : comme coach, le positional coach hérite des lectures de `is_group_staff`. On l'en retire
  explicitement là où le tableau dit ✗, d'abord dans **`can_read_wellbeing`** et **`wellbeing_staff_recipients`**.
- **Écritures « lane »** : nouvelle condition « le joueur visé est dans mes lanes » sur les écritures de coaching
  (commentaires, objectifs, plan, essais, tâches, suppression de moments). La lane d'un joueur vient de son rôle de pool
  (`set_group_pool_roles`) ou de la lane de l'invité ; un joueur sans lane connue n'est pas dans la lane.
- **Bien-être (RGPD art. 9)** : le consentement a été donné pour « le staff du groupe » tel que la politique le décrit.
  L'assistant coach lit déjà ces détails (il est coach) : on garde, et la politique le nomme. Le positional coach ne
  les lit pas. Le DevAdmin reste exclu.

---

## 4. La structure (décidé)

### 4.1 Le modèle

- **Structure** : nom, logo facultatif (mêmes règles que le logo de groupe), créateur, date.
- **Groupe** : référence facultative vers **une seule** structure. Un groupe sans structure fonctionne comme
  aujourd'hui ; aucun groupe actuel n'est rattaché automatiquement.
- **Membres de la structure**, avec leurs propres rôles, séparés de ceux des groupes :
  - **owner de structure** : tous les droits sur tous les groupes de la structure ; il peut y en avoir plusieurs
    (point 2, trou T2 pour la façon de le devenir) ; le rôle se transmet à un directeur, et le nouvel owner est prévenu
    (point 8) ;
  - **directeur** : 3 au plus par structure ; nommé par un owner de structure ; **tous les droits sur tous les groupes
    de la structure**, y compris ceux qu'il n'a pas créés (point 9) ; crée de nouveaux groupes sous la structure.
  Ces rôles ne prennent aucune place dans les groupes (§ 2.1).
- **Plafonds** (point 11) : **1 structure possédée par personne**, **3 groupes par structure** pour l'instant. Un
  membre staff peut être dans plusieurs structures et plusieurs groupes.

### 4.2 Les droits sur les groupes de la structure

L'owner et les directeurs d'une structure ont, dans chaque groupe rattaché, les **droits de l'owner du groupe**
(§ 1.4), sans en être membres ni prendre de place, avec deux exceptions :
- **le bien-être** : ils ne lisent pas les détails des check-ins par ce seul titre (trou T3, § 7) ;
- **le rattachement** : lier ou délier un groupe et une structure reste une affaire d'owners (§ 4.3), pas des
  directeurs.

Techniquement, une seule fonction « a la main sur ce groupe par sa structure » est ajoutée à `has_group_role` avec le
sens « owner » : toutes les règles qui donnent un droit à l'owner le donnent donc aussi à la structure, et
`can_read_wellbeing`, qui ne passe pas par `has_group_role`, reste fermé par défaut.

### 4.3 Lier et délier un groupe et une structure (points 10 et 12)

- **Lier** : un owner du groupe ou un owner de la structure envoie une demande ; un owner de l'autre côté la confirme.
  Si la même personne est owner des deux côtés, elle fait le lien seule. Un owner de structure peut posséder un groupe
  sans le lier.
- Les membres du groupe sont prévenus : « {groupe} fait maintenant partie de {structure}. L'owner et les directeurs de
  la structure ont les mêmes droits que l'owner du groupe, sauf sur le bien-être. »
- **Délier** : un owner du groupe ou un owner de la structure, à tout moment ; les membres sont prévenus. Rien n'est
  supprimé.
- **Supprimer une structure** : ses groupes deviennent des groupes sans structure.
- **Créer un groupe dans la structure** (owner ou directeur) : groupe vide, déjà rattaché, dont la personne qui le crée
  est owner.
- **Lien d'équipe** : l'admin choisit, en créant le lien, la structure de rattachement (le groupe naît rattaché). Les
  protections GI1-GI3 et les plafonds restent.

### 4.4 Impact sur les écrans

| Écran | Changement |
|---|---|
| **Sidebar** | Une entrée « Structure » seulement pour les owners et directeurs d'une structure (page d'ensemble : groupes, places libres, résultats, planning combiné en lecture, demandes de rattachement). Rien pour les autres. |
| **Sélecteur de groupe** (`GroupSwitcher`) | Les groupes rangés sous le nom de leur structure ; un groupe sans structure reste en haut comme aujourd'hui. Les owners et directeurs voient aussi les groupes de leur structure dont ils ne sont pas membres. |
| **Lobby** | **Verrouillé : aucun changement.** Il montre toujours le groupe actif ; la structure n'y apparaît pas. |
| **Planning** | **Verrouillé : aucun changement** de la grille ni des contrôles du haut. Le planning combiné vit sur la page Structure. |
| **Stats collectives** | Inchangées (par groupe). La comparaison entre groupes est sur la page Structure. |
| **Management** | Choix des rôles : assistant coach, positional coach + lane ou duo bot ; rôles grisés « complet » ; bandeau de dépassement (§ 2.3). |
| **DevAdmin** | Structures et leurs groupes ; vues « owner de structure » et « directeur » en essai à blanc ; plafonds 5 / 3 / 8 / 5 dans l'onglet des liens d'équipe ; choix de la structure en créant un lien ; groupes en dépassement. |
| **Page `/invite` du site** | Nouveaux plafonds, deux nouveaux rôles staff, choix de lane pour le positional coach. |
| **Politique de confidentialité** | Version 0.8 : structures et droits de leurs owners et directeurs ; assistant coach et positional coach dans la liste du staff ; qui lit le bien-être (owner, coach, assistant coach, analyste, s'ils ne jouent pas) et qui ne le lit pas (positional coach, manager, structure, DevAdmin). |

---

## 5. Plusieurs owners (décidé, point 2)

Un groupe et une structure peuvent avoir **plusieurs owners**. Aujourd'hui la base l'interdit pour les groupes (trigger
`group_members_one_owner`, `transfer_group_ownership`, et des fonctions qui lisent « l'owner » au singulier : alertes
bien-être « l'owner s'il n'y a pas de manager », `groups.created_by`, propriétaire provisoire du lien d'équipe). Le lot
3 remplace « un seul owner » par « au moins un owner, au plus N » et passe ces lectures au pluriel. La façon de devenir
co-owner et le nombre maximum sont décidés (T2, § 7) : un owner nomme la personne, qui accepte, 2 owners au plus.

---

## 6. Le découpage en lots

Toutes les migrations sont **additives** (nouvelles colonnes facultatives, nouvelles tables, nouvelles fonctions,
valeurs ajoutées aux listes permises, fonctions remplacées par des versions compatibles). Chaque migration a son retour
arrière `supabase/rollback/<horodatage>_rollback.sql` et un test PGlite `scripts/test-*.mjs` (modèle :
`scripts/test-group-roster-roles.mjs`, base reconstruite depuis toutes les migrations, jamais la production). Les
horodatages ci-dessous suivent la dernière migration du dépôt (`20261211160000`) ; la session de code les ajuste si
d'autres arrivent avant. Rien n'est appliqué en production sans test PGlite, revue Cyber quand indiquée, puis go de
l'utilisateur.

Ordre : **1 → 2 → 3 → 4 → 5 → 6**. Les lots 1 et 2 peuvent partir dans la même version ; le lot 3 doit précéder le
lot 4 (une structure a plusieurs owners).

### Lot 1 — Limites serveur (codé le 11/12, en revue Cyber, rien d'appliqué)

**État** : migrations `20261212100000_group_caps.sql` et `20261212100100_team_link_caps_v2.sql` et leurs retours arrière, test `scripts/test-group-caps.mjs`. Ajouts par rapport au texte ci-dessous : quota `tryouts` (5, T1), owner joueur compté (T4), invité dédoublonné aussi par PUUID vérifié, lien d'équipe compté sur les comptes du groupe (`private.group_counts`, plus ses seules places), confirmation d'adresse jamais bloquée (place libérée si le groupe s'est rempli entre-temps), `admin_team_link_set_owner` promeut le nouvel owner avant de rétrograder l'ancien. Revue Cyber du 12/12 (GC1 à GC4) traitée : `admin_team_link_set_owner` part des rôles actuels (ajoute ou retire seulement owner) et ne vide plus les claims (drapeau local `app.owner_handover`, accepté par la règle B1 pour un admin aal2 seulement) ; un invité lié à un membre (proposition, ou même PUUID vérifié des deux côtés) compte une fois avec les rôles des deux réunis, et tout changement de puuid, puuid_status ou proposition d'un invité est contrôlé (sauf la proposition retirée par le trigger quand un membre change de Riot ID) ; les places refusées à la confirmation sont gardées dans `private.group_link_refused` et comptées dans `admin_team_links` (refused). GC3 décidé le 11/12 (option a) : la purge horaire des liens d'équipe (OFF jusqu'à 20261211100300) supprime ces comptes 24 h après leur confirmation, jamais s'ils ont entre-temps un groupe, un accès bêta, un rôle admin ou une autre place de lien. La politique de confidentialité doit le dire (ligne « Compte créé avec le lien d'une équipe… » de la rubrique durées). Front : seulement le message `GROUP_FULL` (grisage dans `RolesPicker` et bandeau de dépassement non faits) ; `test-group-invite-links.mjs` inchangé (il teste 20261211100000 seul, les nouveaux plafonds du lien sont dans `test-group-caps.mjs`).

**But** : 5 titulaires, 3 subs, 8 joueurs, 5 staff par groupe « équipe », vérifiés sur tous les chemins, gel des
groupes en dépassement, lien d'équipe aligné. Règles exactes : § 2.1 à 2.3.

**Migrations**
1. `20261212100000_group_caps.sql`
   - `private.group_cap(p_kind text)` : `starters` 5, `subs` 3, `players` 8, `staff` 5 (seule source des nombres).
   - `private.group_counts(p_group uuid)` → `{starters, subs, players, staff}` selon le § 2.1 : membres + invités non
     fusionnés ; owners jamais comptés ; staff = rôle coach/manager/analyst sans starter, sub ni tryout ; essais seuls
     exclus ; un invité dont `merge_candidate_user_id` est déjà membre du groupe n'est pas compté.
   - `private.group_caps_guard()` : trigger **BEFORE INSERT OR UPDATE OF roles** sur `group_members` et
     `group_guest_players` (et `UPDATE OF merged_user_id` sur les invités). Sort tout de suite si le groupe est de type
     `coaching`. Verrouille `groups` (`select … for update`), calcule les comptes avant et après la ligne, et lève
     `GROUP_FULL` (errcode `P0001`, le quota dans `DETAIL`) seulement si un quota dépasse après **et** augmente (§ 2.3).
   - `public.group_caps_status(p_group uuid)` : pour un membre du groupe (ou la vue DevAdmin), renvoie comptes,
     plafonds et quotas dépassés ; sert au grisage et au bandeau. `security definer`, `search_path = ''`.
2. `20261212100100_team_link_caps_v2.sql`
   - `private.team_link_cap` lit `private.group_cap` (ajoute `subs`) ; `private.team_link_full` grise « sub » à 3
     subs ; le staff du lien n'inclut pas la place de la personne devenue owner.
   - `private.team_link_member_roles` : le coach qui devient owner garde l'étiquette coach (`owner` + `coach`), correctif
     du § 1.5 point 1.
   - `public.admin_team_links` : renvoie aussi `subs` dans `caps`, et `overLimit` par groupe.

**Fichiers touchés**
- Base : les deux migrations ci-dessus, `supabase/rollback/20261212100000_rollback.sql`,
  `supabase/rollback/20261212100100_rollback.sql`.
- Tests : nouveau `scripts/test-group-caps.mjs` ; mise à jour de `scripts/test-group-invite-links.mjs` (7 → 8 joueurs,
  3 subs, 3 → 5 staff) et de `scripts/test-group-roster-roles.mjs` si un cas dépasse les quotas.
- Edge : `supabase/functions/redeem-invite-link/index.ts` (commentaires, rôle sub « complet »).
- Site : `site/public/invite.html` (texte des plafonds), `site/inviteHandler.ts` (grisage du sub).
- App : `src/lib/teamLinkCore.ts` et `src/pages/DevAdmin/TeamLinksTab.tsx` (plafonds, subs, dépassements) ;
  `src/lib/tryoutsCore.ts` et `src/lib/tryoutsLogic.ts` (code `GROUP_FULL`, précontrôle) ; `src/lib/groupQueries.ts`,
  `src/lib/collabCore.ts` (lecture de `group_caps_status`, erreur `GROUP_FULL` à l'entrée par code) ;
  `electron/main/cloud/tryouts.ts`, `electron/main/cloud/collab.ts` (transmission du code d'erreur) ;
  `web/src/api.ts`, `web/src/tryoutsWeb.ts` (même chose sur le web) ; `src/components/team/RolesPicker.tsx` (rôle
  grisé « complet ») ; l'écran de gestion du groupe dans Management (bandeau de dépassement).
- Textes : `src/i18n/locales/fr.json` et `en.json` (`ruleCaps`, « complet », message `GROUP_FULL` par quota, bandeau).

**Revue Cyber** : oui (trigger sur les membres, lien d'équipe, Edge).

**Critère de fin**
- `scripts/test-group-caps.mjs` passe, avec au moins : 6e titulaire refusé ; 4e sub refusé ; 9e joueur refusé ; 6e
  staff refusé ; joueur + coach compté comme joueur seulement ; owner (même titulaire) jamais compté ; essai seul hors
  quota ; invité en fusion compté une fois ; groupe de coaching sans limite ; groupe déjà à 9 joueurs : retrait permis,
  passage titulaire → sub permis, ajout refusé ; deux ajouts simultanés sur la dernière place : un seul passe ;
  `join_group`, `set_roster_roles`, `add_group_guest`, `confirm_guest_merge`, `transfer_group_ownership` et le lien
  d'équipe passent tous par la règle ; retour arrière propre.
- `scripts/test-group-invite-links.mjs` passe avec les nouveaux plafonds.
- `npm run typecheck`, `npm run lint`, `npm run check:i18n`, `npx vitest run` passent.
- Capture du harnais : `RolesPicker` avec un rôle « complet » et le bandeau de dépassement, sans chevauchement.
- Rien appliqué en production ; compte rendu au Chief.

### Lot 2 — Assistant coach et positional coach

**Migration** `20261212110000_coach_levels_positional.sql` : `coach_level` accepte `positional` ; nouvelle colonne
`coach_lanes text[]` (une lane, ou ADC + SUPPORT ; obligatoire pour `positional`, vide sinon) ;
`set_member_coach_level` étendu (lanes) ; `private.is_positional_coach`, `private.coach_lanes_of`,
`private.player_in_my_lanes(group, joueur)` ; `can_read_wellbeing` et `wellbeing_staff_recipients` excluent le
positional coach ; condition « lane » ajoutée aux écritures du tableau § 3.2 (inventaire des règles par la session de
code, joint au compte rendu) ; lien d'équipe : rôles `assistant_coach` et `positional_coach` + lane dans
`group_invite_link_joins`, rang de l'owner provisoire.
**Fichiers** : la migration et son retour arrière, `scripts/test-coach-levels.mjs`, Edge `redeem-invite-link`,
`site/public/invite.html` et `site/inviteHandler.ts` (choix de lane), `RolesPicker.tsx` et puces de rôle de
Management, `src/lib/tryoutsLogic.ts` (droits côté client), i18n, politique de confidentialité (`site/public/confidentialite.html`, partie rôles ; la version EN si elle existe ailleurs).
**Revue Cyber** : oui (RLS, bien-être art. 9).
**Critère de fin** : le positional coach lit l'équipe, écrit seulement pour sa lane, ne voit ni détail ni alerte
bien-être ; l'assistant coach garde ses droits du 04/12 ; tests et vérifications du lot 1 passent.

### Lot 3 — Plusieurs owners

**Migration** `20261212120000_group_co_owners.sql` (T2 décidé : 2 owners au plus, nommé puis accepté) : `group_members_one_owner` remplacé par
« au moins un owner, au plus 2 » ; fonction pour nommer un co-owner et pour le retirer ; `transfer_group_ownership`
gardé compatible ; lectures « l'owner » passées au pluriel (alertes bien-être, notifications, lien d'équipe).
**Fichiers** : la migration et son retour arrière, `scripts/test-group-co-owners.mjs`, écran de gestion du groupe
(nommer un co-owner), `src/lib/tryoutsLogic.ts`, i18n.
**Revue Cyber** : oui (droits d'owner, bien-être).
**Critère de fin** : un groupe garde toujours au moins un owner ; chaque co-owner a les droits d'owner ; tests passent.

### Lot 4 — Structure : base

**Migration** `20261212130000_structures.sql` : tables `structures`, `structure_members` (owner, directeur ; plusieurs
owners, 3 directeurs au plus), `structure_link_requests` ; colonne facultative `groups.structure_id` ; plafonds (1
structure possédée par personne, 3 groupes par structure) ; fonctions créer, nommer ou retirer un directeur, transmettre
ou partager l'owner, demander / confirmer / délier un rattachement, créer un groupe dans la structure ;
`private.structure_power(groupe, personne)` ajoutée à `has_group_role` avec le sens « owner » ; `can_read_wellbeing`
inchangé (fermé par défaut, trou T3) ; notifications aux membres.
**Fichiers** : la migration et son retour arrière, `scripts/test-structures.mjs`, `src/lib/` (nouveau module structures),
`electron/main/cloud/` et `web/src/api.ts` (appels), aucun écran.
**Revue Cyber** : oui (nouvelles RLS, droits inter-groupes).
**Critère de fin** : owner et directeurs ont les droits d'owner sur les groupes rattachés, jamais le bien-être ;
rattachement à double confirmation, sauf même owner des deux côtés ; plafonds respectés ; tests passent.

### Lot 5 — Structure : écrans

Maquette Penpot validée d'abord (Graphic), puis page Structure, entrée de sidebar, sélecteur de groupe rangé par
structure, demandes de rattachement. **Lobby et Planning non touchés.**
**Migration** : aucune. **Revue Cyber** : non (lit les fonctions du lot 4).
**Critère de fin** : écrans conformes à la maquette, aucune page qui défile aux trois tailles, captures du harnais.

### Lot 6 — DevAdmin, lien d'équipe dans une structure, politique

**Migration** `20261212140000_structures_devadmin_link.sql` : vues DevAdmin « owner de structure » et « directeur »
(essai à blanc), structure choisie à la création du lien d'équipe, liste des structures et des groupes en dépassement.
**Fichiers** : la migration et son retour arrière, `src/pages/DevAdmin/`, `site/public/invite.html` si besoin,
politique 0.8 (`site/public/confidentialite.html`, partie structures).
**Revue Cyber** : oui (DevAdmin, lien d'équipe).
**Critère de fin** : DevAdmin sans aucune écriture ; politique publiée avec la nouvelle version ; tests passent.

---

## 7. Les trous T1 à T4 (décidé le 11/12, « oui, les 4 »)

Plus rien d'ouvert ici : l'utilisateur a validé les quatre recommandations (DECISIONS.md, 11/12, « Structures, trous
T1-T4 »).

| Trou | Décision |
|---|---|
| **T1. Plafond d'essais simultanés** (hors des 8 joueurs) | **Décidé** : 5 essais en même temps par groupe ; la limite de 30 invités reste. Appliqué au lot 1. |
| **T2. Comment on devient co-owner d'un groupe ou d'une structure, et combien** | **Décidé** : un owner nomme un membre (groupe) ou un directeur (structure), qui accepte ; 2 owners au plus par groupe et par structure ; être co-owner d'une structure compte dans la limite d'« 1 structure possédée ». Pour les lots 3 et 4. |
| **T3. Bien-être (art. 9) pour l'owner et les directeurs d'une structure, qui ont « tous les droits »** | **Décidé** : ils ne lisent pas les détails par leur seul titre de structure : seulement s'ils tiennent un rôle dans le groupe (staff, non joueur) et que le joueur partage et a consenti ; sinon l'avis neutre « possible indisponibilité ». Pour le lot 4. |
| **T4. Owner qui joue** (titulaire ou sub) | **Décidé** : il compte dans les 8 joueurs (titulaires ou subs) ; le rôle d'owner seul ne compte dans aucun quota, et l'owner reste hors du quota staff. Appliqué au lot 1. |
