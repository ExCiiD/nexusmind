# Un seul roster partout (12/12)

Retour de l'utilisateur (DECISIONS 12/12) : « trop incohérents, il y a des joueurs différents dans chaque page ».
Groupe AscendTest, owner ExCiiD (profil : jungle).

## 1. Comment chaque écran construisait son roster (avant)

| Écran | Personnes | Poste | Statut | Remplissage d'un poste vide |
|---|---|---|---|---|
| Coaching › Champion Pool (`laneSlotsCore.laneSlots`) | équipe locale du groupe + essais actifs | rôle du membre dans l'équipe locale | `RosterEntry.status` (essai gagne) | choix mémorisé (localStorage) même hors rôle, sinon titulaire → sub → **essai** |
| Coaching › Joueurs (`PlayersSection`) | membres `playsInGroup` (role `player` ou owner qui joue) : ni invités, ni membres staff qui ont le rôle `sub` | **lane la plus jouée des sessions partagées** (`mainRole`) | aucun | — |
| Draft Sim (`draftLineupCore.buildLaneCandidates`) | équipe locale + `rosterList` + essais | rôle équipe locale, lane de l'invité | statut du contrat | titulaire → sub → **essai** ; un membre inconnu du roster = sub |
| Draft Sim › Compositions (`DraftCompositionsSection`) | équipe locale | rôle équipe locale | aucun | `Map(lane → nom)` : **le dernier membre de la lane gagne** (TFT Gragas sur ExCiiD au top, Sxynix au support) |
| Draft Sim › Réponses (`teamPools`) | équipe locale | rôle équipe locale | aucun | — (liste des pools, pas un roster) |
| Stats collectives, Sessions d'équipe (`statusOfStatsRow`) | lignes de stats | — | marque d'essai, sinon `RosterEntry.status` | — |
| Synchro équipe locale ↔ groupe (`groupTeamSyncCore`) | joueurs du groupe | lane publiée, lane de l'invité, **sinon la première lane libre** | — | — |

Sources de données (production) :
- `group_members.roles` (cumulatifs, owner…tryout) et `lineup` (ancien, doublé par `roles`) ;
- `group_guest_players.lane` / `roles` (invités) ;
- `trial_candidates` (fichiers d'essai, statut invited / trialing / kept / rejected) ;
- `team_rosters` (copie publiée de l'équipe locale : lane de chaque membre, statut) ;
- poste du profil : `SavedAccount.mainRole`, connu seulement sur l'appareil du joueur (pas publié).

## 2. Causes des écarts

1. **Quatre algorithmes** pour la même question (Champion Pool, Joueurs, Draft Sim, Compositions), chacun avec sa source du poste.
2. **Poste deviné** : à la synchro, un joueur sans poste publié prend la **première lane libre**. ExCiiD (aucun poste publié,
   Top libre) est devenu Top alors que son profil dit jungle ; ce Top a ensuite été publié dans `team_rosters`.
3. **Essais placés par défaut** : Champion Pool et Draft Sim mettaient un essai dans une lane sans titulaire (TFT Gragas au top).
4. **Hors rôle mémorisé** : un choix hors rôle fait une fois restait affiché (ExCiiD sub au support).
5. **Joueurs** lisait la lane des parties jouées, pas le poste, et filtrait sur le rôle principal (un membre staff qui a le
   rôle `sub` était exclu).
6. **Essai refusé** : Gridouu garde le rôle `tryout` alors que son essai est refusé ; selon l'écran il apparaît ou non.

## 3. Règle retenue (`src/lib/rosterCore.ts`)

Entrées : roster du groupe (`groupRosterList`), lanes de l'équipe du groupe, fichiers d'essai (tous), poste du profil.

1. **Un titulaire par poste** au plus ; deux titulaires sur un poste → le premier (non-essai) reste, l'autre est lu comme sub, conflit signalé.
2. **Le poste vient du lineup** (lane de l'invité, rôle visé de l'essai, lane de l'équipe du groupe), **sinon du profil** ; sinon aucun poste (`unplaced`).
3. **Un essai n'est pas titulaire**, sauf si le staff lui donne le rôle `starter`.
4. **Un poste vide reste vide** par défaut (ni hors rôle, ni essai, ni sub d'une autre lane).
5. Un essai clos (refusé / gardé) sans rôle starter ou sub n'est plus un joueur, même avec un vieux rôle `tryout`.

Retour du 12/12 (en cours de travail) : « il faut un roster fixe, et dans draft sim et champion pool, pouvoir afficher des
joueurs différents » → le roster fixe est le **défaut** ; dans Champion Pool et Draft Sim, chaque lane propose en plus
**tous les autres joueurs du roster** (marqués hors rôle, ceux qui jouent déjà la lane en premier), et le choix du staff est
mémorisé. « un sub ne devrait pas être exclu » → Joueurs liste les titulaires **et** les subs.

## 4. Écrans branchés

- Champion Pool : `laneSlots` réécrit sur `buildRoster` (défaut titulaire → sub, sinon vide ; tout joueur choisissable).
- Draft Sim (Préparation, simulation, Stats via la lineup) : `buildLaneCandidates` / `resolveLineup` réécrits sur `buildRoster`.
- Draft Sim › Compositions : joueur de chaque lane = défaut du roster, « Poste vide » sinon, badge Sub.
- Coaching › Joueurs : liste = titulaires et subs du roster (avec compte), poste du roster.
- Synchro équipe ↔ groupe : poste du profil avant la « première lane libre » (dernier recours, la colonne `team_rosters.role` exige une lane).

Branchés ensuite : Draft Sim › Réponses (lane et ordre des pools du roster : le joueur d'une lane est son titulaire), statut des lignes de Stats collectives et Sessions d'équipe (`statusOfStatsRow` passe par `buildRoster`).
Pas encore branchés : salle de draft lot 8, Lobby, Essais (session essais-comparaison).

## 5. Données de production : réparation (exécutée le 12/12 avec l'accord de l'utilisateur)

Vérification faite le 12/12 sur toute la base : aucun poste avec deux titulaires publiés ; aucun statut publié contraire
aux rôles ; aucune lane d'invité contraire à celle publiée. Deux écarts, tous deux dans AscendTest :

```sql
-- 1. ExCiiD : poste deviné (première lane libre = TOP) ; son profil dit jungle. Les appareils reprennent la lane publiée
--    à la prochaine synchro (adoptPublishedLanes).
update public.team_rosters r
set role = 'JUNGLE', updated_at = now()
from public.groups g
where g.id = r.group_id and g.name = 'AscendTest' and r.scouting_id is null
  and r.user_id = '653e8c32-3c54-4cfc-8f4e-160e360dae0a' and r.role = 'TOP';

-- 2. Gridouu : essai refusé, rôle tryout resté → n'est plus un joueur du roster (la fiche d'essai est gardée).
update public.group_guest_players
set roles = array_remove(roles, 'tryout'), updated_at = now()
where id = '0222a978-1777-4e4c-be9b-572f8c8e4423' and 'tryout' = any(roles);
```

À corriger côté serveur ensuite : refuser ou garder un essai devrait retirer `tryout` des rôles (sinon le cas 2 revient).

## 6. Correction serveur proposée (NON appliquée)

`supabase/migrations/20261221100000_trial_close_drops_tryout.sql` (rollback `supabase/rollback/20261221100000_rollback.sql`) : quand un essai passe à refusé ou gardé et qu'aucun autre essai de la personne n'est ouvert, `tryout` est retiré ; « gardé » donne `sub` si la personne n'a ni starter ni sub (décision de l'utilisateur 12/12, « Oui, gardé = sub », assistant coach compris). Un membre dont `tryout` est le seul rôle le garde (une ligne de `group_members` exige un rôle) ; le client l'ignore (règle 5). À relire par Cyber, puis go de l'utilisateur relayé par le Chief.

TC-1 (Cyber) : `node scripts/test-trial-close-drops-tryout.mjs <dossier PGlite>` (PGlite, jamais la prod), 20/20 au 12/12 : refusé → tryout retiré ; gardé → sub ; un autre essai ouvert garde le rôle ; membre dont tryout est le seul rôle ; invité fusionné intact ; même statut réécrit sans effet ; **subs pleins (GROUP_FULL) : gardé garde tryout, le statut est enregistré** (ajouté après le premier passage : sans ça, garder un essai dans un groupe aux 3 subs échouait) ; nettoyage des données ; rollback.
