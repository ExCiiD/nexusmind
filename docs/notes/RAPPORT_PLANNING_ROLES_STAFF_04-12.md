# Planning, types et rôles du staff — rapport Back (04/12/2026)

Demande : DECISIONS 04/12 « Planning, types et rôles du staff ». Rapport seulement : ni code, ni migration, ni prod.
L'état de la prod a été lu en lecture seule (policies, fonctions, contraintes).

## 0. Ce qui existe déjà en prod

- **Rôles.** `group_members.role` est le siège principal : owner, coach, manager, analyst ou player.
  - `staff_roles` contient les rôles de staff ajoutés (coach, manager, analyst). Seul l'owner les change, avec
    `set_member_staff_roles`.
  - `roles` est la vue canonique : rôles de staff plus starter, sub ou tryout. Le trigger
    `group_members_sync_roles` maintient les trois colonnes en phase.
  - Aujourd'hui en prod : 1 owner, 3 managers, 4 titulaires, **aucun coach**.
- **Fonctions de droits.** `private.has_group_role(group, roles[])` regarde `role` et `staff_roles`. Au-dessus :

  | Fonction | Qui | Ce qu'elle protège |
  |---|---|---|
  | `can_edit_calendar` | owner, coach, manager, capitaine | Planning : événements, participants, annonces, dispos, demandes (lecture et traitement), abonnements, logo du groupe |
  | `can_manage_session` | idem | sessions d'équipe, présence, objectifs, reviews, fondamentaux |
  | `can_manage_roster` | owner, coach, manager | essais (candidats, évaluations), invités (ajout, fusion, retrait), lineup, rôles du roster |
  | `can_read_trials` | owner, coach, manager, analyste | lecture des essais |
  | `can_manage_followup` | owner, coach | Suivi d'équipe (page Coaching) en écriture |
  | `can_view_followup` | owner, coach, manager, analyste | Suivi d'équipe en lecture |
  | `is_group_staff` | owner, coach, analyste | **Tâches** (`tasks`), scrims, plans de dev, VOD, notes du staff, codex, drafts, pool, scouting, dossiers adverses, invitations, charge hebdo |

- **Types d'événement.** `calendar_events.kind` vaut l'un de : tournament, team_review, one_on_one, soloq_block, rest,
  other, scrim, flex, meeting, warmup_draft.
  - « Scrim BO3 » et « 1:1 » ne sont que des **libellés** (`planning.tag.scrim`, `planning.tag.one_on_one`).
  - Le format BO1/BO3/BO5 est déjà à part : `scrims.bo_format`.
- **Demandes d'événement.** La table `calendar_event_requests` existe déjà, avec le bouton « Demander un événement » et
  la file « Accepter / Refuser ».
  - Colonnes : nom, personnes en texte libre (jsonb), créneau souhaité, statut pending, accepted ou declined.
  - Le trigger `notify_calendar_event_request` notifie owner, coach, manager et capitaine.
  - **« Accepter » ne crée aucun événement** : le statut change, c'est tout. Il y a 0 demande en prod.

## 1. Rôles : le schéma proposé

Je ne propose pas de nouvelles valeurs dans `role`, `staff_roles` ou `roles`. La beta.36 type `role` comme une union
fermée, et un `role = 'assistant_coach'` casserait ses écrans. Je propose deux ajouts, invisibles pour elle.

1. **`group_members.coach_level`** : 'head', 'assistant' ou null.
   - Il n'a de sens que pour un membre qui est coach (siège ou rôle ajouté).
   - Le trigger `group_members_sync_roles` le remplit : un coach sans niveau devient 'head', un non-coach passe à null.
   - Effet : une beta.36 qui nomme un coach crée un head coach, avec exactement les droits du coach d'aujourd'hui.
2. **`groups.referent_manager`** : uuid ou null, le manager référent, **un par groupe** grâce à la colonne même.
   - Clé étrangère composite `(id, referent_manager)` vers `group_members (group_id, user_id)`, avec
     `on delete set null (referent_manager)` : il redevient null s'il quitte le groupe.
   - `private.is_referent_manager(g, u)` vérifie aussi qu'il est **encore** manager : un pointeur périmé ne donne aucun
     droit.
3. **RPC réservées à l'owner** (comme `set_member_staff_roles`) :
   - `set_member_coach_level(group, user, level)` ;
   - `set_referent_manager(group, user | null)`.
   - Elles notifient avec le type existant `member_staff_roles_changed`.
4. **Migration des coachs existants** : `coach_level = 'head'` pour tous. J'adopte l'hypothèse du Chief : personne ne
   perd de droit. Cela touche 0 ligne aujourd'hui. Le référent reste à null : l'owner le désigne.

Nouvelles fonctions privées (security definer, `search_path = ''`, comme les autres) :
- `private.is_head_coach(g, u)` : coach avec `coalesce(coach_level, 'head') = 'head'` ;
- `private.is_assistant_coach(g, u)` ;
- `private.is_referent_manager(g, u)` ;
- `private.can_manage_trials(g, u)` = `can_manage_roster(g, u) or is_assistant_coach(g, u)` ;
- `private.is_full_staff(g, u)` = `is_group_staff(g, u) and not is_assistant_coach(g, u)`, pour les écritures
  `is_group_staff` qui relèvent de Management.

## 2. Matrice des droits, avant puis après

Légende :
- ✏️ modifie ; 👁 lit ; — rien ; **→** changement apporté par la proposition.
- AC : assistant coach (nouveau) ; HC : head coach (= le coach d'aujourd'hui).
- MR : manager référent (nouveau) ; Mgr : les autres managers ; Ana : analyste ; Cap : capitaine (joueur).

### Page Management

| Action | Owner | HC | AC | MR | Mgr | Ana | Cap | Joueur |
|---|---|---|---|---|---|---|---|---|
| Planning : créer, modifier, supprimer un événement, des annonces, des dispos (`can_edit_calendar`) | ✏️ | ✏️ | **— → demande** | ✏️ | ✏️ | — demande | ✏️ | — demande |
| Planning : voir et traiter les demandes (confirmer, modifier, refuser) | ✏️ | ✏️ | **les siennes** | ✏️ | ✏️ | les siennes | ✏️ | les siennes |
| Scrims, fiche de match (`scrims`, `save_match_event`, `update_match_detail` : `is_group_staff` ou `can_edit_calendar`) | ✏️ | ✏️ | **— (via `is_full_staff`)** | ✏️ | ✏️ | ✏️ | ✏️ | — |
| Bien-être (lecture, `can_read_wellbeing`) | 👁 | 👁 | 👁 (point P6) | — | — | 👁 | — | — |
| Tâches (`tasks`, `is_group_staff`) | ✏️ | ✏️ | ✏️ | — (point P5) | — | ✏️ | — | — |
| Essais : candidats, évaluations, invités (`can_manage_roster`) | ✏️ | ✏️ | **✏️ (`can_manage_trials`)** | ✏️ | ✏️ | 👁 | — | — |
| Essais : lineup, rôles du roster, fusion d'invités (`set_roster_roles`, `set_member_lineup`, `confirm` / `undo_guest_merge`) | ✏️ | ✏️ | **— (point P4)** | ✏️ | ✏️ | — | — | — |
| Groupes : invitations (`create_group_invite`) | ✏️ | ✏️ | **—** | ✏️ | ✏️ | ✏️ | — | — |
| Groupes : logo (`set_group_logo`, aujourd'hui `can_edit_calendar`) | ✏️ | ✏️ | **—** | ✏️ | ✏️ | — | ✏️ | — |
| Groupes : rôles, tags (`set_member_role`, `set_member_staff_roles`, nouvelles RPC) | ✏️ | — (point P3) | — | — | — | — | — | — |
| Charge hebdo, seuil (`set_weekly_load_threshold`, `is_group_staff`) | ✏️ | ✏️ | **—** | — | — | ✏️ | — | — |

« Head coach : peut tout modifier dans Management » est déjà vrai pour un coach d'aujourd'hui, à deux exceptions : les
rôles et tags (réservés à l'owner, P3) et le bien-être (lecture seule par nature).

### Page Coaching

| Action | Owner | HC | AC | MR | Mgr | Ana | Joueur |
|---|---|---|---|---|---|---|---|
| Suivi d'équipe : points, notes, KPI, ressources, ordres du jour (`can_manage_followup`) | ✏️ | ✏️ | **👁 (point P2)** | **✏️ (nouveau)** | 👁 | 👁 | ce qui lui est ouvert |
| Joueurs : plans de dev, objectifs assignés ; VOD ; drafts, pool, scouting, codex, dossiers (`is_group_staff`) | ✏️ | ✏️ | ✏️ (inchangé, point P7) | — | — | ✏️ | — |

### Sessions d'équipe

| Action | Owner | HC | AC | MR | Mgr | Ana | Cap |
|---|---|---|---|---|---|---|---|
| Gérer une session : présence, objectifs, reviews (`can_manage_session`) | ✏️ | ✏️ | **— (point P8)** | ✏️ | ✏️ | — | ✏️ |
| Préparer une session programmée (`can_prepare_session`) | ✏️ | ✏️ | ✏️ | ✏️ | ✏️ | ✏️ | ✏️ |

### Ce que cela change dans les fonctions

- **`can_edit_calendar` et `can_manage_session`** : `has_group_role(owner, manager) or is_head_coach or capitaine`.
  Un coach sans niveau compte comme head : aucune perte.
- **`can_manage_roster`** : owner, manager, head coach.
- **Nouveau `can_manage_trials`** pour `trial_candidates` et `trial_evaluations` (insert, update, delete), et pour les RPC
  invités `add_group_guest`, `update_group_guest`, `remove_group_guest` et `record_guest_games`.
- **`can_manage_followup`** : owner, head coach, manager référent. `can_view_followup` ne change pas.
- **Écritures `is_group_staff` qui relèvent de Management** : `scrims`, `create_group_invite`, `link_roster_member`,
  `set_weekly_load_threshold`, `save_match_event`, `update_match_detail`, `team_rosters`. Elles passent à `is_full_staff`.
  Celles de Coaching ne changent pas.
- **Trigger `notify_calendar_event_request`** : les destinataires deviennent les détenteurs de `can_edit_calendar`
  (l'assistant n'est plus notifié).
- **Ce qui ne change pas** : les lectures, `can_read_trials`, `can_read_wellbeing`.

Côté app, `src/lib/permissions.ts` et `teamFollowupCore.getAccess` miroitent ces règles 1:1, et ManagementPage
décide des boutons.

## 3. Demandes d'événement

On étend la table existante plutôt que d'en créer une, pour que la beta.36 continue d'écrire.

**Colonnes ajoutées :**
- `kind` : null ou une valeur de `calendar_events.kind` ;
- `one_on_one_kind` : voir la section 4 ;
- `attendee_user_ids uuid[]` : membres du groupe, 20 au plus, 2 pour un 1:1 ;
- `notes` : 2000 caractères au plus ;
- `event_id` : clé étrangère vers `calendar_events`, mise à null si l'événement est supprimé ;
- `handled_by`, `handled_at` ;
- `decline_reason` : 300 caractères au plus.

`people_concerned` (texte libre, écrit par la beta.36) reste.

**Statuts :** pending, accepted (événement créé, `event_id` renseigné), declined, et **cancelled** (nouveau : annulée par
le demandeur).

**Qui peut quoi :**
- **Créer :** tout membre, pour lui-même. On durcit la policy actuelle : `status = 'pending'`, `event_id` et
  `handled_*` nuls. Aujourd'hui, un membre pourrait insérer une demande déjà « accepted ».
- **Lire :** le demandeur lit les siennes ; les détenteurs de `can_edit_calendar` les lisent toutes. C'est inchangé :
  l'assistant coach et le joueur ne voient que leurs demandes.
- **Annuler :** RPC `cancel_event_request(id)`, par le demandeur, tant que la demande est pending.
- **Confirmer :** RPC `schedule_event_request(id, event jsonb)`, security definer, `can_edit_calendar`.
  - Elle verrouille la demande (`for update`) ; si elle n'est plus pending, elle répond `ALREADY_HANDLED` (deux membres
    du staff ne la traitent pas deux fois).
  - Elle crée l'événement **tel que le staff l'a modifié** (type, titre, créneau, participants) avec les mêmes règles
    qu'une création, la règle des 2 personnes comprise.
  - Elle passe la demande en accepted avec `event_id` et notifie le demandeur.
- **Refuser :** RPC `decline_event_request(id, reason)`, `can_edit_calendar`. Elle notifie le demandeur.
- **Accepter en direct depuis la beta.36** : le passage direct à accepted garde sa policy d'update pour le staff.
  Une demande acceptée ainsi n'a pas d'`event_id` ; la nouvelle app l'affiche « acceptée sans événement ».

**Notifications :**
- au staff (création) : type `calendar_event_request`, existant ;
- au demandeur : nouveaux types `event_request_accepted` et `event_request_declined`, ajoutés au check de
  `notifications.type`, avec le lien `/management?tab=planning`.

**Côté app (Front)** : pour qui n'a pas `can_edit_calendar`, « Nouvel événement » devient « Demander un événement ».
- Le formulaire prend type, participants (la personne présélectionnée pour un 1:1), créneau et notes.
- Côté staff, la file ouvre l'éditeur d'événement pré-rempli ; « Confirmer » appelle la RPC.

## 4. Types : Scrim, Coaching 1:1, Entretien 1:1

- **« Scrim BO3 » devient « Scrim »** et **« 1:1 » devient « Coaching 1:1 »** : libellés i18n seulement, sans migration.
- **« Entretien 1:1 » n'est pas une nouvelle valeur de `kind`.** C'est un sous-type de `one_on_one` :
  `calendar_events.one_on_one_kind` vaut 'coaching' ou 'interview'.
  - Un trigger le met à 'coaching' par défaut quand `kind = 'one_on_one'`, et à null sinon.
  - **Raison :** la beta.36 lit `KIND_STYLE[e.kind].accent` **sans repli** dans `MySpaceTab.tsx` (l. 114 et 141) et
    `OrganisationTab.tsx` (l. 116). Une valeur de kind inconnue y ferait planter l'écran. Avec le sous-type, la beta.36
    affiche un entretien comme un « 1:1 ».
- **« 2 personnes au plus », côté serveur :**
  - un check sur `calendar_events` : `kind <> 'one_on_one' or attendee_scope = 'custom'` ;
  - un trigger (contrainte) sur `calendar_event_attendees` et `calendar_event_guest_attendees`, plus sur
    `calendar_events` quand le kind passe à one_on_one : il compte les participants de l'événement, membres et invités,
    et refuse au-delà de 2 (`ONE_ON_ONE_MAX_2`). Il tient même face aux inserts séparés de l'app, ligne par ligne.
  - Hypothèse du Chief (« l'organisateur + 1 participant »), à trancher en P1. Ma recommandation : **2 participants
    au plus, l'organisateur n'étant pas forcément l'un d'eux**. Un manager peut ainsi poser le coaching du head coach
    avec un joueur sans y assister. Si l'utilisateur préfère l'hypothèse du Chief, le trigger exige en plus que
    `created_by` fasse partie des participants.
- **Présélection, côté app seulement** :
  - Coaching 1:1 : le head coach (s'il y en a plusieurs, l'organisateur s'il est head coach, sinon le premier) ;
  - Entretien 1:1 : le manager référent.
  - Pour une demande, la personne présélectionnée est ajoutée à `attendee_user_ids`.

## 5. Format de l'heure (12 h ou 24 h)

Côté app seulement. Une **préférence utilisateur `UserPreference`, clé `clockFormat`** : 'auto', '24h' ou '12h'.
- Elle est synchronisée entre ses propres appareils, comme `reviewPlayerFilters`.
- 'auto' suit la langue : 24 h en français, 12 h en anglais.
- Le web n'a pas d'API de préférences : `localStorage` là-bas.
- Rien à faire en base partagée.

## 6. Compatibilité avec la beta.36

| Changement | Ce que voit la beta.36 |
|---|---|
| Libellés Scrim et Coaching 1:1 | les anciens libellés, rien ne casse |
| Entretien 1:1 (sous-type) | un « 1:1 » ; pas de plantage (une nouvelle valeur de kind aurait fait planter MySpaceTab et OrganisationTab) |
| `coach_level`, référent | ignorés. Un head coach garde tout. **Un assistant coach voit les boutons de modification du Planning et des invitations, mais le serveur refuse** (message d'erreur). Le référent ne peut modifier le Suivi d'équipe qu'avec la nouvelle app. |
| Règle des 2 personnes | un 1:1 créé avec « Toute l'équipe » ou 3 personnes est **refusé** (erreur à l'enregistrement) |
| Demandes | la création marche (colonnes en plus, toutes facultatives) ; « Accepter » marche, sans événement créé ; les demandes annulées s'affichent avec un statut inconnu |
| Nouvelles notifications | la beta.36 affiche la clé i18n brute (`notifications.types.event_request_accepted.title`) |

Conseil : appliquer la migration **en même temps que la beta qui contient les écrans**, et nommer des assistants coachs
seulement une fois l'équipe passée sur cette version.

## 7. Points à trancher par l'utilisateur

- **P1, les 2 personnes d'un 1:1** : 2 participants au plus, l'organisateur pouvant ne pas en faire partie
  (recommandé) ? Ou bien l'hypothèse du Chief, l'organisateur plus 1 participant ?
- **P2, l'assistant coach et le Suivi d'équipe (page Coaching)** : lecture seule (recommandé, comme les autres membres
  du staff) ou modification ?
- **P3, le head coach et les rôles** : « tout modifier dans Management » inclut-il nommer des rôles et tags ? Aujourd'hui,
  seul l'owner le fait (recommandé : on garde l'owner seul).
- **P4, l'assistant coach et « Essais »** : candidats, évaluations et invités seulement (recommandé), ou aussi la lineup
  et la fusion d'un invité avec un membre (décisions de roster) ?
- **P5, les managers et « Tâches »** : aujourd'hui un manager ne peut pas modifier les tâches (`is_group_staff` = owner,
  coach, analyste). L'ouvrir aux managers ?
- **P6, l'assistant coach et le Bien-être** : il le lit aujourd'hui en tant que coach. Le garder ?
- **P7, l'assistant coach et la page Coaching (joueurs, VOD, drafts, pool, scouting)** : on garde ses droits de coach
  (recommandé, la demande ne restreint que Management) ?
- **P8, l'assistant coach et les sessions d'équipe** : sans gestion, mais avec la préparation (recommandé, cohérent avec
  le Planning) ?
- **P9, le coach présélectionné quand il y a plusieurs head coachs** : l'organisateur s'il est head coach, sinon le
  premier (recommandé), ou un choix obligatoire ?

## 8. Suite

Une fois les points tranchés :
1. Back écrit la migration (colonnes, fonctions, policies, RPC, notifications) et son rollback, avec des tests
   dans un bloc annulé.
2. Cyber relit.
3. Front fait les écrans : tags dans le panneau du groupe, « Demander un événement », file de confirmation, éditeur
   1:1, préférence d'heure.
4. Mise en prod avec la beta correspondante.
