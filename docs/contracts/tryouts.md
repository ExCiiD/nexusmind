# Contrat — tryouts, joueurs invités, titulaires / subs, sélection des stats d'équipe

Back-end, 29/11/2026. Demande de l'utilisateur du 29/11 (`docs/DECISIONS.md`, « Tryouts ») : « ajoute un vrai système de
tryouts en peaufinant la page essais, permets l'ajout de personnes dans le groupe et son affichage dans les stats team
via son opgg […] ajouter rôles sub/titulaires. quand plus de 5 joueurs permettre de choisir les joueurs à afficher dans
les stats, afficher les titulaires par défaut. »

Pour Graphic Design (maquette) et Front (écrans). Aucune interface n'est livrée ici.

## Fichiers

| Rôle | Fichier |
|---|---|
| Types (le contrat en TypeScript) | `src/lib/trials.ts` (`TrialsApi` étendu : il fait partie de `window.api`) |
| Logique pure, testée | `src/lib/tryoutsLogic.ts` (`tests/unit/tryoutsLogic.test.ts`) |
| Appels Supabase partagés desktop / web | `src/lib/tryoutsCore.ts`, `src/lib/trialsCore.ts` (`tests/unit/tryoutsCore.test.ts`, `trialsCore.test.ts`) |
| Desktop | `electron/main/cloud/tryouts.ts`, `electron/main/ipc/tryouts.ipc.ts`, preload (`electron/preload/index.ts`) |
| Web | `web/src/tryoutsWeb.ts`, déjà branché dans `web/src/api.ts` |
| Migration | `supabase/migrations/20261129200000_tryouts_guests_lineup.sql`, rollback `supabase/rollback/20261129200000_rollback.sql`, test PGlite `node scripts/test-tryouts-guests.mjs <dossier pglite>` (90 vérifications, dont l'attaque B1 de Cyber) |
| Edge Function | `supabase/functions/resolve-guest-puuid/index.ts` |

**Rien n'est appliqué en production.** Avant la migration : les lectures renvoient des listes vides (`guestsList`,
`rosterList` sans invités, `guestGamesList`, `statsSelectionGet` → `null`), `trialsList` marche comme avant (champs neufs à
`null` / `[]`), les écritures neuves rejettent `NOT_AVAILABLE`. Avant le déploiement de la fonction : un invité est créé
mais reste sans puuid (`resolve: 'pending'`) ; `guestResolve` relance la recherche.

## Qui fait quoi (vérifié côté serveur : RLS et RPC)

| Action | Propriétaire | Coach | Manager | Analyste | Joueur |
|---|---|---|---|---|---|
| Voir le roster (membres + invités), les parties trouvées | oui | oui | oui | oui | oui |
| Ajouter / modifier / retirer un invité, titulaire / sub | oui | oui | oui | non | non |
| Voir les tryouts (fiches, évaluations) | oui | oui | oui | **lecture** | non |
| Créer / modifier les tryouts, évaluer | oui | oui | oui | non | non |
| Enregistrer les parties trouvées (desktop) | oui | oui | oui | non | non |
| Confirmer ou annuler la fusion d'un invité avec un membre | oui | oui | oui | non | non |
| Sa propre sélection de joueurs dans les stats | chacun la sienne | | | | |

« Coach », « manager », « analyste » : rôle principal **ou** rôle staff ajouté (`private.has_group_role`).
**Changement de droits** : avant, les tryouts étaient lus et écrits par propriétaire, coach et analyste
(`is_group_staff`), et le manager ne les voyait pas. Maintenant, le manager écrit et l'analyste lit seulement.
Le Front cache les boutons d'écriture à l'analyste. Le prédicat client équivalent est
`has(['owner','coach','manager'])` sur `myRole` + `myStaffRoles`.

## Joueurs invités (sans compte Ascend)

- Le staff tape un **Riot ID** (`Nom#TAG`) ou colle un **lien op.gg** de profil (`op.gg/summoners/euw/Nom-TAG`,
  `op.gg/lol/summoners/…`, `op.gg/fr/lol/summoners/…`). Le lien donne la région. Pour un Riot ID, le Front propose
  la région (par défaut EUW1).
- Pour un aperçu avant l'envoi, `parseGuestInput(texte)` (`tryoutsLogic.ts`) renvoie
  `{ ok, gameName, tagLine, platform, source }` ou `{ ok: false, error }`. `error` vaut :
  - `empty` : rien n'est saisi ;
  - `no_tag` : il manque le `#TAG`, ou c'est un ancien lien `userName=` ;
  - `invalid` : la longueur ou le format ne va pas, ou le site n'est pas op.gg ;
  - `multi` : c'est un lien multisearch. Un seul joueur à la fois.
- **Le puuid est trouvé par le serveur** : la fonction `resolve-guest-puuid` passe par le proxy Riot, qui garde la clé.
  Aucune clé côté client, et le client n'écrit jamais le puuid. Le retour :
  - `verified` : le puuid est trouvé ;
  - `member_match` : le puuid est trouvé, et un membre du groupe **déclare** ce même compte Riot. C'est seulement une
    proposition de fusion (`mergeCandidateUserId`), que le staff confirme ou non ;
  - `merged` : l'invité a déjà été fusionné par le staff, rien n'est fait ;
  - `not_found` : ce Riot ID n'existe pas ;
  - `conflict` : un autre invité du groupe a déjà ce compte ;
  - `pending` : la recherche n'a pas pu tourner. On relance avec `guestResolve`.
- Changer le Riot ID ou la région efface le puuid, puis relance la recherche.
- 30 invités non fusionnés au plus par groupe (`LIMIT`). Un même Riot ID deux fois dans le groupe donne `DUPLICATE`.

### Fusion quand l'invité rejoint Ascend : une action du staff (revue Cyber B1)

Il n'existe aujourd'hui aucune preuve qu'un compte Riot appartient à l'utilisateur Ascend qui le déclare. Le statut
`verified` de `group_members.puuid` prouve seulement que le Riot ID **déclaré** existe. La vraie preuve, Riot Sign-On,
demande la clé de production (#38). Donc **rien ne fusionne tout seul**. Sans cette règle, un joueur du groupe pourrait
déclarer le Riot ID d'un invité pour prendre sa place, son historique et sa fiche de tryout.

- **Proposition**. Quand un membre du groupe a un puuid vérifié égal à celui d'un invité, l'invité reçoit
  `mergeCandidateUserId`, et le roster aussi (`RosterEntry.mergeCandidateUserId`). Ce n'est qu'un indice :
  - la proposition disparaît si le membre change de Riot ID ou quitte le groupe ;
  - pendant ce temps, l'invité **reste** dans le roster, garde sa place et ses parties ;
  - dans l'équipe locale, l'invité passe avant le membre (`teamSyncMembers`) ;
  - la détection ne compte pas le compte de l'invité comme celui d'un membre (`detectionMemberPuuids`).
- **Confirmation** : `guestConfirmMerge(guestId, userId)`, réservée au propriétaire, au coach et au manager. Le staff
  atteste que c'est la même personne. Le serveur revérifie que le membre est dans le groupe et détient, vérifié, le puuid
  de l'invité (`NOT_MATCHING` sinon). La fusion :
  - marque l'invité fusionné (`mergedUserId`, et `merged_by` en base) et le sort du roster, sans le supprimer ;
  - donne au membre le titulaire / sub de l'invité, s'il n'en avait pas ;
  - donne le compte du membre à la fiche de tryout ;
  - laisse les parties trouvées attachées.
- **Annulation** : `guestUndoMerge(guestId)`, réservée au même staff. Elle remet l'invité dans le roster, et remet le
  lineup et le compte de la fiche tels qu'ils étaient avant la fusion.
- **Écran (Front)** : sur un invité qui a une proposition, afficher « *Nom du membre* déclare ce compte Riot » avec le
  bouton « C'est la même personne ». Ajouter un avertissement : le Riot ID déclaré ne prouve pas l'identité, il faut
  vérifier en dehors de l'app (Discord, vocal).
- **Données personnelles (Cyber F2, à trancher par l'utilisateur)** : retirer un invité garde aujourd'hui sa fiche de
  tryout (nom, notes du staff), et un invité fusionné garde son puuid sans limite de durée.

## Détection dans les parties (flex et scrim)

- Une partie compte quand un invité y joue :
  - en **flex** (queue 440) ou en **custom** (queue 0 : scrims, tournois) ;
  - du **même côté** qu'au moins **2 joueurs du groupe**, dont au moins **un vrai membre** (les autres invités comptent) ;
  - et que la partie dure 5 min ou plus (pas les remakes).
- Le joueur est reconnu par son **puuid**, jamais par son pseudo, qui peut changer (`findGuestsInMatch`).
- `guestDetectGames(groupId)` (desktop seulement) lit les parties **déjà en cache sur ce PC**. Elle ne fait aucune
  requête Riot. Elle tourne d'elle-même après `guestAdd` et `trialsInvite` (`gamesFound`), ce qui rattrape les parties
  déjà jouées. Le Front peut aussi la lancer à l'ouverture de la page Tryouts. Elle enregistre les parties seulement si
  l'utilisateur est propriétaire, coach ou manager (`recorded`) ; sinon, elle les compte (`found`). Sur le web, elle ne
  trouve rien : le web lit les parties enregistrées par le desktop du staff.
- Les stats d'équipe (`team:compute-*-stats`) n'ont rien à apprendre : un invité ajouté à l'équipe locale (voir
  « Intégration Front ») est un membre comme les autres, avec son puuid et sa région. Sa liste flex est lue une fois
  (en cache), et ses parties avec le groupe entrent dans les stats.

## Tryouts

Statuts : `invited` (invité) → `trialing` (en essai) → `kept` (retenu) / `rejected` (refusé), dans n'importe quel ordre.
`decidedAt` est posé par le serveur au passage à `kept` ou `rejected`, et effacé si la fiche revient en essai ou en
invitation. Chaque fiche a :

- un rôle visé (`role`) ;
- des notes du staff (`notes`, 4 000 caractères au plus) ;
- des dates d'essai (`periodStart`, `periodEnd`), plus `createdAt` et `decidedAt` ;
- des évaluations notées de 1 à 5 par critère (inchangées) ;
- si c'est un invité : `guest` et les **parties jouées avec l'équipe** (`games`, les plus récentes d'abord).

Pour les chiffres d'une période : `gamesInPeriod(games, periodStart, periodEnd)` et `winRateOf(games)`. Une fiche par
invité au plus (`DUPLICATE`). Retenir un candidat ne l'ajoute pas tout seul au roster : le Front propose de le passer
titulaire ou sub (`rosterSetLineup({ guestId }, …)`). Retirer l'invité garde sa fiche, qui perd juste son lien.

## Titulaires et subs

`lineup` : `'starter'` (titulaire), `'sub'` ou `null` (non défini), pour un membre comme pour un invité. Le roster
(`rosterList`) les trie : titulaires, puis subs, puis le reste, par lane puis par nom.

## Sélection des joueurs dans les stats d'équipe

- Avec 5 joueurs ou moins, il n'y a rien à choisir : tout le monde est affiché.
- Au-delà, chaque utilisateur choisit les joueurs qu'il affiche. Son choix est gardé dans le cloud, par groupe, et le
  suit sur tous ses appareils et sur le web.
- Par défaut, ce sont les **titulaires**, ou tout le monde si aucun titulaire n'est défini.
- Les joueurs sont identifiés par une **clé de stats** (`statsPlayerKey`) : le puuid, sinon `rid:` suivi du Riot ID
  normalisé. Elle est la même sur desktop et web.

```ts
const roster = await window.api.rosterList(groupId)
const saved = await window.api.statsSelectionGet(groupId)            // null = défaut
const selection = resolveStatsSelection(roster, saved)               // { keys, source: 'saved' | 'starters' | 'all' }
const shown = filterStatsPlayers(stats.players, team.members, selection)   // stats = TeamSynergyStats, team = équipe locale
// Le joueur coche / décoche :
await window.api.statsSelectionSet(groupId, nextKeys)                // null ou [] = retour au défaut
```

`filterStatsPlayers` ne touche pas aux parties comptées ni aux totaux : il choisit seulement les lignes de joueurs
affichées.

## API (`window.api`, identique desktop et web sauf mention)

| Méthode | Retour | Erreurs |
|---|---|---|
| `trialsList(groupId)` | `TrialCandidate[]` (avec `guest`, `games`, `decidedAt`) | `FORBIDDEN` |
| `trialsCreate(groupId, { displayName, role, status?, guestId?, notes?, periodStart?, periodEnd? })` | id | `FORBIDDEN`, `DUPLICATE` |
| `trialsInvite(groupId, { input, platform?, role, displayName?, status?, notes?, periodStart?, periodEnd? })` | `{ candidateId, guest, resolve, gamesFound }` | voir `guestAdd` |
| `trialsUpdate(id, patch)` | — | `FORBIDDEN`, `DUPLICATE` |
| `trialsSetStatus` / `trialsDelete` / `trialsAddEvaluation` / `trialsDeleteEvaluation` | inchangés (`'invited'` accepté) | `FORBIDDEN` |
| `rosterList(groupId)` | `RosterEntry[]` | — |
| `rosterSetLineup(groupId, { userId } \| { guestId }, 'starter' \| 'sub' \| null)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_AVAILABLE` |
| `guestsList(groupId)` | `GuestPlayer[]` (fusionnés compris) | — |
| `guestAdd(groupId, { input, platform?, displayName?, lane?, lineup? })` | `GuestAddResult` | `INVALID_INPUT:<raison>`, `INVALID_PLATFORM`, `DUPLICATE`, `LIMIT`, `FORBIDDEN`, `NOT_AVAILABLE` |
| `guestUpdate(guestId, { displayName?, input?, platform?, lane?, lineup? })` | statut de recherche si le Riot ID a changé, sinon `null` | idem + `NOT_FOUND` |
| `guestRemove(guestId)` | — | `FORBIDDEN`, `NOT_FOUND` |
| `guestConfirmMerge(guestId, userId)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_MATCHING`, `ALREADY_MERGED`, `NOT_AVAILABLE` |
| `guestUndoMerge(guestId)` | — | `FORBIDDEN`, `NOT_FOUND`, `NOT_MERGED`, `NOT_AVAILABLE` |
| `guestResolve(guestId)` | `GuestResolveStatus` | `FORBIDDEN`, `NOT_FOUND` |
| `guestGamesList(groupId)` | `GuestGame[]` | — |
| `guestDetectGames(groupId)` | `{ scanned, found, recorded }` (web : zéros) | — |
| `statsSelectionGet(groupId)` / `statsSelectionSet(groupId, keys \| null)` | `string[] \| null` / — | — |

Les erreurs arrivent en `Error.message`. Le Front les traduit avec des clés i18n à créer, par exemple
`trials.errors.duplicate`, en gardant le jargon LoL en anglais.

## Intégration Front (fichiers Front, pas modifiés ici)

1. **Invités dans l'équipe locale, donc dans les stats d'équipe** (`src/components/team/GroupTeamGate.tsx`, `doSync`) :
   ```ts
   const guests = await window.api.guestsList(group.id).catch(() => [])
   const g = guestSyncInputs(guests)
   // Cyber B1 : les invités D'ABORD (teamSyncMembers), pour qu'un membre qui déclare le compte d'un invité ne prenne pas sa place.
   const plan = planGroupTeamSync(teamSyncMembers(group.members, guests), current,
     (k) => lanes.get(k) ?? g.lanes.get(k), { adoptPublishedLanes: true })
   for (const m of plan.add) await window.api.addTeamMember(team.id, { ...m, region: g.platforms.get(riotIdKey(m.ign, m.tagLine) ?? '') ?? region })
   ```
   Ajouter les invités à `membersKey`, sinon la synchro ne se relance pas quand un invité est ajouté.
2. **Page Essais devient Tryouts** (`src/pages/Coaching/TrialsSection.tsx`) :
   - ajout par Riot ID ou lien op.gg (`trialsInvite`) ;
   - les quatre statuts ;
   - les parties jouées avec l'équipe et leur winrate, sur la période ;
   - après « Retenu », le choix titulaire ou sub ;
   - lecture seule pour l'analyste.
3. **Roster** (Lobby, Groupes) : badge Titulaire / Sub, badge « Invité » avec l'état de la recherche (`puuidStatus`), et
   la proposition de fusion, à confirmer par le staff (voir « Fusion »).
4. **Stats collectives** : un sélecteur de joueurs quand le groupe en a plus de 5 (voir la section « Sélection des joueurs
   dans les stats d'équipe »).

## Temps réel

Deux **tables partagées** sont à ajouter à la publication `supabase_realtime`, dans la prochaine migration Realtime
(elles n'y sont pas ici) : `group_guest_players` et `group_guest_games`. `trial_candidates` et `group_members`
(colonne `lineup`) sont déjà publiés. `team_stats_selection` est propre à chaque utilisateur et n'a pas besoin du temps
réel. Les clés de cache Front suggérées sont `groupKey(gid, 'roster')`, `groupKey(gid, 'trials')` et
`groupKey(gid, 'guestGames')`.

## Quotas Riot et coût

- **Ajout d'un invité** : 1 requête account-v1, passée par le proxy, au moment de l'ajout.
- **Détection** : 0 requête, elle lit le cache local.
- **Stats d'équipe** : 1 liste flex par invité, mise en cache comme pour les membres.
- **Coût** : aucune nouvelle ressource payante. Les invocations d'Edge Function restent dans l'offre gratuite.

## Mise en production (Chief, après le go de l'utilisateur et la revue Cyber)

1. Appliquer la migration `20261129200000`. Elle demande PostgreSQL 15 ou plus (`on delete set null (guest_id)`) ; la
   production tourne en 17.
2. Déployer `resolve-guest-puuid` avec `verify_jwt = false`. Elle utilise les mêmes secrets que `verify-member-puuid`
   (`RIOT_PROXY_URL`, `WEB_APP_ORIGINS`).
3. Ajouter les deux tables à la publication Realtime.
