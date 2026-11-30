# Contrat — composition du groupe et du Lobby (rôles cumulables)

Back-end, 30/11/2026. Règle de l'utilisateur (`docs/DECISIONS.md`, 30/11, « Composition du groupe et du Lobby ») : toute
personne affichée dans le Lobby est officiellement dans le groupe et a au moins un rôle :
- côté roster : titulaire, sub, en essai ;
- côté staff : propriétaire, coach, manager, analyste.

Les rôles se cumulent, par exemple sub + analyste.

Pour Front (Lobby, Management). Aucune interface n'est livrée ici.

## Fichiers

| Rôle | Fichier |
|---|---|
| Migration | `supabase/migrations/20261130120000_group_roster_roles.sql`, rollback `supabase/rollback/20261130120000_rollback.sql` |
| Test PGlite | `node scripts/test-group-roster-roles.mjs <dossier pglite>` (75 vérifications, données créées **avant** la migration, dont les attaques B1 de Cyber) |
| Types | `src/lib/trials.ts` : `RosterRole`, `ROSTER_ROLES`, `RosterEntry.roles` / `plays` / `isCaptain` / `trialId` |
| Logique pure | `src/lib/tryoutsLogic.ts` : `fromGroupRosterRows`, `checkRosterRoles`, `rolesFromLegacy`, `sortRoster` |
| Appels | `src/lib/tryoutsCore.ts` : `listGroupRoster`, `listRoster`, `setRosterRoles` (desktop `cloud/tryouts.ts`, IPC `roster:group-list` et `roster:set-roles`, web `tryoutsWeb.ts`) |
| Tests | `tests/unit/groupRoster.test.ts` |

**Rien n'est appliqué.** La migration attend la revue de Cyber et le go de l'utilisateur. Avant elle, les lectures
retombent sur l'ancien calcul et `rosterSetRoles` rejette `NOT_AVAILABLE`.

## Le modèle

Chaque personne a **une liste de rôles**, `roles`. C'est la seule source de vérité :

| Rôle | Membres | Invités sans compte |
|---|---|---|
| `owner` | un seul par groupe | — |
| `coach`, `manager`, `analyst` | oui, cumulables | — |
| `starter`, `sub` | l'un ou l'autre, pas les deux | idem |
| `tryout` | oui | oui |

- Un membre a toujours au moins un rôle (`NO_ROLE` sinon). Un invité peut n'en avoir aucun : il n'est alors pas
  affiché.
- Le propriétaire a tous les droits : il ne prend pas de rôle staff. Il peut jouer (`owner` + `starter`, `sub` ou
  `tryout`).
- Un seul propriétaire par groupe, vérifié en fin de transaction. Il ne se donne ni ne se retire par ces écrans ; il
  passe la main comme avant (suppression de compte).
- **Droits inchangés.** Les anciennes colonnes sont dérivées de `roles` par le serveur, donc tous les contrôles
  restent les mêmes (`has_group_role`, `can_manage_roster`, `can_read_trials`, le bien-être…) :
  - `role` (le siège) : `owner`, sinon `player` dès qu'il joue, sinon coach > manager > analyst ;
  - `staff_roles` : les autres rôles staff ;
  - `lineup` : `starter` ou `sub` ;
  - `also_plays` : le propriétaire joue.

  Conséquence voulue (#39) : un coach qui devient sub garde ses droits de coach, mais comme tout joueur-staff, il ne
  lit plus le bien-être partagé.
- Les anciens appels marchent encore et gardent leur sens (`set_member_lineup`, `set_member_role`,
  `set_member_staff_roles`, `set_my_also_plays`, `update_group_guest`, la fusion d'un invité). Par exemple,
  `set_my_also_plays(false)` sort le propriétaire du roster.
- Une fiche d'essai ouverte (`invited`, `trialing`), créée ou rattachée, donne `tryout` à son invité ou à son
  membre. Elle ne le retire jamais : après la décision, le staff règle les rôles (« Retenu » → titulaire ou sub, en
  enlevant `tryout`). Exception (Cyber B1) : un membre qui a un rôle staff ne reçoit pas `tryout` d'office.
  Le propriétaire le lui donne à la main.

Migration des données existantes, sans perte :
- `lineup` devient `starter` ou `sub` ;
- une fiche d'essai ouverte devient `tryout` ;
- le siège et `staff_roles` deviennent les rôles staff ;
- un membre qui jouait sans place devient `sub` : il reste dans le roster, et c'est le seul changement visible.

Si un groupe avait déjà deux propriétaires, la migration s'arrête et nomme le groupe : personne n'est rétrogradé en
silence.

## API

| Méthode | Renvoie | Erreurs |
|---|---|---|
| `groupRosterList(groupId)` | `RosterEntry[]` : tous les membres et les invités qui ont `starter`, `sub` ou `tryout` | — |
| `rosterList(groupId)` | les joueurs de cette même liste (`plays === true`) | — |
| `rosterSetRoles(groupId, { userId } \| { guestId }, roles)` | la liste enregistrée, dans l'ordre canonique | `FORBIDDEN`, `INVALID`, `NOT_FOUND`, `OWNER_FIXED`, `NO_ROLE`, `NOT_AVAILABLE` |

**Une seule liste.** Le Lobby et Management lisent tous deux `groupRosterList`, donc ils montrent toujours les mêmes
personnes. Les stats d'équipe, la synchro d'équipe et les cartes du Lobby prennent `rosterList`, c'est-à-dire ses
joueurs.

`RosterEntry` garde ses champs, plus :
- `roles` : dans l'ordre `owner, coach, manager, analyst, starter, sub, tryout` ;
- `plays` : il a `starter`, `sub` ou `tryout` ;
- `isCaptain` ;
- `trialId` : la dernière fiche d'essai, donnée seulement à qui lit les essais (propriétaire, coach, manager,
  analyste), `null` pour les autres.

`lineup` reste, dérivé des rôles. L'ordre de la liste : titulaires, subs, en essai, puis le staff qui ne joue pas ;
ensuite par lane et par nom.

**Qui peut changer quoi** (vérifié par le serveur, `set_roster_roles`) :
- propriétaire, coach, manager : `starter`, `sub` et `tryout` de n'importe qui dans le groupe, avec une exception :
  - **Cyber B1** : pour un membre qui a un rôle staff ou qui est propriétaire, le faire passer de « joue » à « ne
    joue pas », ou l'inverse, revient au **propriétaire seul**. C'est ce passage qui décide de l'accès au bien-être
    partagé (#39). Exemples : retirer le dernier `starter`, `sub` ou `tryout` d'un coach, ou ajouter `sub` à un
    analyste. Un coach ou un manager reçoit alors `FORBIDDEN`. La règle vaut pour tous les chemins :
    `rosterSetRoles`, `rosterSetLineup(null)`, la fusion d'un invité ;
  - rester dans le roster en changeant de place (par exemple de sub à titulaire) reste permis au coach et au
    manager ;
- **le propriétaire seul** : `coach`, `manager` et `analyst`. Le membre est prévenu, et le reste du groupe aussi pour
  un rôle ajouté (comme `set_member_staff_roles`) ;
- personne : `owner`.

Avant d'appeler, `checkRosterRoles(roles, cible, appelantEstProprio)` donne la même réponse que le serveur pour les
règles de la liste. La règle B1 ci-dessus est vérifiée par le serveur seul : afficher son `FORBIDDEN`. Le Front
s'en sert pour griser un choix interdit, par exemple « Sub » et « Titulaire » ensemble.

**Lecture** : n'importe quel membre du groupe, un non-membre n'a rien. La fonction lit sous les droits du groupe (même
périmètre que la RLS de `group_members` et `group_guest_players`).

## Intégration Front (fichiers Front, pas modifiés ici)

1. **Lobby** (v2/27) et **Management** : lire `groupRosterList` (clé de cache `groupKey(gid, 'roster')`). Regrouper
   ainsi :
   - Titulaires : `roles` contient `starter` ;
   - Subs : `sub` ;
   - En essai : `tryout` ;
   - Staff : les autres.

   Une personne cumulée apparaît dans son groupe de joueur, avec des badges pour ses rôles staff (« Sub · Analyste »).
   La section « Sans rôle » de la maquette v2/27 disparaît : elle n'existe plus avec la règle du 30/11.
2. **Choix des rôles** (staff, au survol d'une ligne) : des cases cumulables. Titulaire et Sub s'excluent ; les rôles
   staff ne s'affichent que pour le propriétaire ; « Propriétaire » est affiché sans être modifiable. Appeler
   `rosterSetRoles`, puis invalider `roster`.
3. **Ajout d'un invité** : lui donner tout de suite `starter`, `sub` ou `tryout` (`guestAdd` avec `lineup`, ou
   `trialsInvite`, qui donne `tryout`). Sans cela, il n'apparaît pas dans le Lobby.
4. **Essais** : après « Retenu », proposer Titulaire ou Sub et retirer `tryout` en un seul appel :
   `rosterSetRoles(..., ['starter'])`.

## Temps réel

Les colonnes `roles` sont sur `group_members` (déjà publiée) et sur `group_guest_players` (à ajouter à la publication,
voir `docs/contracts/tryouts.md`). Aucune table nouvelle.

## Mise en production (Chief, après la revue Cyber et le go de l'utilisateur)

1. Appliquer `20261130120000_group_roster_roles`. Si elle s'arrête sur `MULTIPLE_OWNERS`, ne pas forcer : décider
   avec l'utilisateur qui reste propriétaire.
2. Les clients plus anciens continuent de marcher : ils écrivent les anciennes colonnes, que le serveur traduit en
   rôles.
