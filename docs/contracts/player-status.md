# Statut des joueurs : titulaire, sub, essai (Back → Front, 02/12)

Décision de l'utilisateur (DECISIONS 02/12) : chaque **joueur** d'un groupe a un statut, titulaire, sub ou en essai.
Ça vaut pour les membres, le propriétaire qui coche « je joue aussi », les invités et les essais. Desktop et web.
**Aucune migration** : les rôles cumulables (`docs/contracts/roster.md`, déjà en prod) portent déjà tout. Ce contrat
n'ajoute qu'un champ lu et corrige le roster publié.

## 1. Le champ

```ts
// src/lib/trials.ts
type RosterStatus = 'starter' | 'sub' | 'trial'

interface RosterEntry {
  // … inchangé (roles, plays, lane, lineup…)
  status: RosterStatus | null   // null = staff qui ne joue pas
}
```

- On le lit dans `window.api.groupRosterList(groupId)` (tout le monde) ou `rosterList(groupId)` (les joueurs seuls),
  sur le desktop comme sur le web.
- Règle, depuis `roles` (`rosterStatusOf`) :
  - `tryout` → `'trial'`. Un essai ouvert gagne, même si la personne a aussi `sub` ;
  - sinon `starter` → `'starter'` ;
  - sinon `sub` → `'sub'` ;
  - sinon `null`.
- **Pas de place à remplir** :
  - plusieurs joueurs peuvent partager une lane ;
  - une lane peut n'avoir aucun titulaire ;
  - rien ne déplace un joueur.
  Le Front ne range personne dans un « slot » qui n'existe pas : il groupe par lane, avec 0 ou plusieurs joueurs par
  lane.
- **La lane** :
  - pour un invité ou un essai, `RosterEntry.lane`, c'est-à-dire le rôle visé de l'essai, la source de vérité ;
  - pour un membre, `lane` vaut `null` : sa lane est celle de l'équipe du groupe (`team.members[].role`), trouvée par
    puuid puis par Riot ID, comme le fait `LineupPanel.laneOf`.

Couleurs et libellés : `starter` = titulaire, `sub` = sub, `trial` = essai. Les couleurs, c'est le Front qui les
choisit.

## 2. Changer un statut

Un seul appel, l'existant :

```ts
window.api.rosterSetRoles(groupId, { userId } | { guestId }, roles: RosterRole[])
```

Pour changer le statut, on remplace `starter` / `sub` / `tryout` dans la liste et on garde les rôles staff. Droits :
propriétaire, coach, manager.

Erreurs : `FORBIDDEN`, `INVALID`, `NOT_FOUND`, `OWNER_FIXED`, `NO_ROLE`.

**Le propriétaire qui joue aussi** (réglages du groupe) :
1. la case « je joue aussi » appelle, comme aujourd'hui, `collabSetMyAlsoPlays(groupId, true)`. Le serveur lui donne
   `sub` ;
2. le choix titulaire / sub appelle `rosterSetRoles(groupId, { userId: moi }, ['owner', 'starter' | 'sub'])`.
   `owner` reste obligatoire (`OWNER_FIXED` sinon). Le propriétaire ne prend pas de rôle staff ;
3. décocher appelle `collabSetMyAlsoPlays(groupId, false)`, ce qui le sort du roster.

## 3. Le roster publié (`team_rosters.status`)

Bug corrigé : la publication n'écrivait aucun statut, donc tout le monde prenait celui par défaut, `starter`.
C'est ce qui donnait Gridouu et Sxynix titulaires alors qu'ils sont en essai.

Désormais `publishTeam` écrit pour chaque joueur son statut du roster :
- `starter` → `starter` ;
- `sub` → `substitute` ;
- `trial` → `trial` ;
- un joueur inconnu du roster → `substitute`, jamais `starter` par défaut.

Le joueur est retrouvé par son compte, puis son puuid vérifié, puis son Riot ID. Les lecteurs de `team_rosters`
(Stats des essais, Draft Sim et Champion Pool sur le web) ont donc le bon statut après la prochaine publication.

## 4. Pour chaque écran

- **Champion Pool** (front-pool-essais) : une ligne par joueur, avec la pastille `status` et sa lane (§ 1). Les joueurs
  sont groupés par lane, et une lane peut en avoir plusieurs.
- **Draft Sim, choix de la composition** (front-dashboard-l14) : **1 seul joueur par lane** (règle de l'utilisateur,
  02/12) :
  - pour chaque lane, le choix se fait parmi les joueurs de cette lane, titulaires, subs et essais
    (`rosterList(groupId)` groupé par lane, § 1) ;
  - présélection : le titulaire de la lane ; sans titulaire, le premier sub ou essai de la lane, dans l'ordre de
    `rosterList` ;
  - une lane sans aucun joueur reste vide. On n'y met jamais le joueur d'une autre lane.
