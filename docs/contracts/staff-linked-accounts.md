# Contrat : comptes reliés par le staff (12/12)

Décision du 12/12 (`docs/DECISIONS.md`). Maquette validée : `docs/design/comptes-staff-12-12/`. Captures de l'écran
livré : `docs/design/comptes-staff-12-12/livre/` (FR et EN, en 1024, 1440 et 1920).

Réponses de l'utilisateur aux 4 questions de la maquette :
1. le joueur confirmé retire seul un compte relié vers lui, et le staff ne peut plus le lui relier ensuite ;
2. un compte relié compte partout, y compris dans le tableau de bord et les stats perso du joueur ;
3. l'analyste peut relier des comptes ;
4. le raccourci « Créer un joueur en essai avec ce compte » est gardé.

**Rien n'est appliqué en production.** Ordre prévu : revue Cyber, puis go de l'utilisateur relayé par le Chief, puis
migration, puis déploiement de la fonction Edge. Avant la migration, les lectures renvoient des listes vides et les
écritures renvoient `NOT_AVAILABLE`.

## Fichiers

| Rôle | Fichier |
|---|---|
| Migration et rollback | `supabase/migrations/20261222100000_staff_linked_accounts.sql`, `supabase/rollback/20261222100000_rollback.sql` |
| Test PGlite (59 vérifications) | `node scripts/test-staff-linked-accounts.mjs <dossier pglite>` |
| Fonction Edge (puuid d'un Riot ID) | `supabase/functions/resolve-staff-linked-account/index.ts`, à déployer avec `verify_jwt = false` comme `resolve-guest-puuid` |
| Cœur partagé (app et web) | `src/lib/staffLinkedAccountsCore.ts` (tests : `tests/unit/staffLinkedAccountsCore.test.ts`) |
| API (`window.api`) | `src/lib/staffLinks.ts` ; app de bureau : `electron/main/ipc/staffLinks.ipc.ts` ; web : `web/src/staffLinksWeb.ts` |
| Écrans | `src/components/team/StaffLinkedAccounts.tsx`, branché dans Management, dans la fiche de session et dans Paramètres |

## Règles côté serveur

- **Qui relie ou délie** : propriétaire, coach, manager et analyste (`private.can_link_accounts`).
- **Qui lit** : tous les membres du groupe voient les liens, avec qui a relié quoi et quand. Les refus ne sont lus
  que par le joueur concerné et par le staff.
- **Cible** : un membre du groupe, ou un invité du groupe non fusionné, exactement un des deux.
- **Pas d'écriture directe** : un client ne peut que lire, tout passe par les RPC. Le puuid est écrit :
  - par la fonction Edge pour un Riot ID ou un lien op.gg ;
  - pour un compte vu dans une session, par la RPC elle-même, qui le lit dans le match stocké de cette session.
- **Garde-fou appliqué à toute écriture** : un puuid est mis à null avec le statut `conflict` ou `refused` quand il
  est :
  - le main vérifié d'un autre utilisateur, quel que soit le groupe ;
  - un compte lié vérifié d'un autre utilisateur ;
  - le main d'un autre invité du groupe ;
  - un compte que la cible a refusé.

  Un puuid ne peut être relié qu'à un seul joueur du groupe, et un Riot ID qu'une seule fois par groupe.
- **Le main l'emporte, dans les deux sens** : un main ou un compte lié qui devient vérifié libère le lien du staff
  vers un autre joueur.
- **Départ d'un membre** : un membre qui quitte le groupe emporte les liens faits vers lui. Ses refus restent.
- **Limites** : 10 liens par joueur et 100 par groupe.

### RPC et erreurs

- `staff_link_account(group, target_user, target_guest, game_name, tag_line, platform, source)` : renvoie l'id. Erreurs
  possibles : `FORBIDDEN`, `INVALID_TARGET`, `INVALID`, `DUPLICATE`, `REFUSED`, `LIMIT`.
- `staff_link_session_account(group, target_user, target_guest, session_game, puuid)` : renvoie `(id, puuid_status)`.
  Erreurs possibles en plus : `NOT_FOUND`, `NOT_IN_GAME`, `SAME_GAME` (la cible jouait déjà cette partie sur un autre
  compte).
- `staff_unlink_account(link)`.
- `refuse_staff_linked_account(link)` : réservé à la cible.

## Effet dans les apps

- `linkedAccountsCore.listGroupLinkedAccounts` ajoute les liens vérifiés :
  - pour un membre, sous son id ;
  - pour un invité, sous `guest:<id>`, ou sous le membre dans lequel l'invité a été fusionné.

  Les fiches de session, le bilan, les stats collectives (app et web) et l'équipe locale les voient donc.
- **Stats collectives** : les listes de flex lisent aussi chaque compte lié d'un joueur, et un joueur compte une seule
  fois même s'il a plusieurs comptes (`collectiveStatsData.buildInputs`).
- **Joueur confirmé (app de bureau)** : `syncStaffLinkedLocal` ajoute les liens vérifiés faits vers lui à ses comptes
  locaux, ce qui couvre son tableau de bord et sa SoloQ. Ces comptes ne sont jamais republiés dans
  `member_riot_accounts`. Ils sont retirés quand le staff délie ou quand le joueur refuse. Le fichier
  `staff-linked-local.json` garde la trace des comptes ajoutés ainsi.
- **Essais** (SoloQ d'essai, stats d'équipe d'essai, comparaison) : la session Essais branche
  `staffLinkedPuuidsOf(links, { guestId } | { userId })` dans ses propres fichiers.

## Corrections après la revue Cyber du 12/12 (`docs/AUDIT_SECURITE.md`)

- **SL-1** : quand le main d'un invité est vérifié, le lien du staff qui donnait ce puuid à un autre joueur du groupe
  passe en `conflict`. Les parties ne comptent donc jamais deux fois.
- **SL-2** : la migration se termine par `select private.devadmin_guard_all();`. La garde DevAdmin s'applique donc
  aux deux nouvelles tables.
- **SL-3, décision du Chief** :
  1. Un refus tient sur le puuid :
     - un refus fait avant que le compte soit identifié reçoit son puuid dès qu'il est connu, soit par la fonction
       Edge (`{ refusalId }`, appelée par le joueur après son refus puis à chaque ouverture de ses comptes), soit quand
       un lien du même Riot ID est résolu ;
     - un refus qui apprend son puuid refuse aussitôt tout lien de ce puuid vers ce joueur.
  2. Quand un invité est fusionné avec un membre, les liens de l'invité passent au membre en repassant par la garde :
     les refus du membre et la règle « le main l'emporte » s'appliquent.
- **Condition (b) côté app de bureau** : aucun puuid lié au joueur par un lien du staff ou par un refus n'est
  republié comme un compte qu'il a déclaré, même revenu d'une sauvegarde cloud (`myStaffTiedPuuids`). La liste est
  relue à chaque connexion et à chaque ouverture de ses comptes.
- Test PGlite : 71 vérifications.

## Notification au joueur (décision du Chief, 12/12)

- Nouveau type `staff_account_linked`, ajouté à `notifications_type_check` : la liste de production du 12/12, plus ce
  type. Une migration qui réécrit cette liste plus tard doit le garder. Le rollback rétablit la liste et supprime les
  notifications de ce type.
- Envoi : par le trigger `group_staff_linked_accounts_notify`, via `private.notify`, qui respecte les types coupés et
  les heures calmes. La notification part dès qu'un lien vers un membre devient vérifié :
  - un lien depuis une session, tout de suite ;
  - un lien par Riot ID, quand le serveur l'a résolu ;
  - le lien d'un invité, quand l'invité est fusionné avec ce membre.

  Une seule notification par lien. Le membre du staff qui relie son propre compte n'en reçoit pas. Données :
  `groupId`, `groupName`, `linkId`, `gameName`, `tagLine`, `byName`. Lien : `/settings?section=comptes` sur l'app de
  bureau, `/account` sur le web.
- Écran : dans la cloche, « Compte X relié par le staff », avec un bouton « Refuser ce compte » et sa confirmation
  (`staffLinkRefuse`). Le réglage se trouve dans les préférences, famille Coaching, sous « Compte relié par le
  staff ». Sur le web, la vue joueur est ajoutée à Compte. Captures : `livre/4-notification*`.
- Cyber N-1 : pas de nouvelle notification si une notification pour le même joueur et le même Riot ID a moins de 24 h (délier puis relier en boucle).
- Test PGlite : 80 vérifications (envoi une fois le lien vérifié, pas de doublon, coupé par les préférences, rien
  pour le staff qui relie son propre compte, rollback).

## Correctif du 12/12 (après la beta.5) : comptes sans vrai puuid

- **Bug** : « il n'y a aucun bouton qui le permet ». Les parties personnalisées lues dans le client (LCU) stockent des
  puuid factices (`lcu-unknown-1`, 13 caractères), numérotés par partie : le même numéro désigne un autre joueur dans la
  partie suivante. Un compte de notre côté avec un tel puuid n'était jamais « non inscrit », donc jamais proposé.
- **Détection** : `isRealPuuid` (`staffLinkedAccountsCore`). Un compte de notre côté qui ne correspond à personne est
  « non inscrit » s'il a un vrai puuid **ou** un Riot ID. Sans vrai puuid, il est repéré par son Riot ID
  (`seenRiotIdKey`) et garde la plateforme de la partie (`info.platformId`). Un puuid factice ne sert jamais à
  reconnaître quelqu'un.
- **Relier** : vrai puuid → `staff_link_session_account` (inchangé) ; sinon `staff_link_account` avec `Nom#TAG` et la
  plateforme de la partie, puis la fonction Edge trouve le vrai puuid. Si la partie n'a pas de tag, le panneau le
  demande. Aucune migration.
- **Parties comptées** : le lien vérifié ajoute le compte au joueur avec son nom de jeu ; la fiche de session le
  reconnaît par ce nom dans chaque partie, quel que soit le puuid factice.
- **Boutons** : fiche de session › Équipe et joueurs, en-tête de la fiche joueur de session (« Relier à… »), fiche
  d'essai (« Relier un compte » : comptes repérés d'abord, avec nombre de parties et date de la dernière, puis le Riot
  ID ou op.gg). « Repérés » exclut aussi les Riot ID déjà reliés, même en attente.
- Test : `tests/unit/staffLinkCustomGame.test.ts` (formes copiées de la session AscendTest du 07/12). Captures :
  `docs/design/comptes-staff-12-12/livre-custom/` (script `.harness/_staffrelier1212b.mjs`).
- **Avis Cyber (12/12, `docs/AUDIT_SECURITE.md`)** : dans `matchParticipantToMember`, un puuid factice ne reconnaît
  personne (b). Si la partie et le compte ont tous deux un tag, le nom **et** le tag doivent correspondre (a), comparés
  sans casse, en NFC, tag sans espaces. Un homonyme d'un autre tag reste « non inscrit » ; un adversaire n'est jamais
  rattaché. Un joueur qui a changé de tag n'est plus reconnu par son nom dans ses vieilles parties à puuid factice.
