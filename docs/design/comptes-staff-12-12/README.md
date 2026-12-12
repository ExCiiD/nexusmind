# Comptes secondaires reliés par le staff — maquette (12/12)

Demande du 12/12 (`docs/DECISIONS.md`). Captures **réelles** du harness (1440 × 900), les nouveaux éléments sont
injectés en clonant les vrais composants : `node .harness/_staffaccounts1212.mjs <dossier> 5209`.
Rien n'est codé côté front ni appliqué en base.

## Les 3 écrans

1. **`1-session-relier-a.png` — Fiche de session › Équipe et joueurs.** Un compte de notre côté qui n'est relié à
   personne (freedom1021) apparaît « non inscrit » avec **Relier à…**. Le panneau liste les joueurs du groupe :
   titulaires et subs, puis les joueurs en essai. Ceux qui jouent déjà dans ces parties sont grisés : on ne peut
   pas les choisir. Raccourci en bas : « Créer un joueur en essai avec ce compte ».
2. **`2-management-comptes.png` — Management › Vue d'ensemble.** Un bouton **Comptes** sur la ligne du joueur.
   Pour un joueur en essai, il remplace la note « Pas encore de compte lié ». Le panneau montre :
   - les comptes du joueur, avec qui a relié quoi et quand ;
   - **Délier** sur chaque compte relié par le staff ;
   - l'ajout d'un compte par Riot ID ou lien op.gg (même saisie que les invités, `parseGuestInput`) ;
   - « Repérés dans vos sessions, non inscrits » : les comptes inconnus qui ont joué avec le roster, reliables en un clic.

   Pour un membre confirmé, le bouton est au même endroit. Ses propres comptes y sont en lecture seule.
3. **`3-joueur-comptes-lies.png` — Paramètres › Comptes liés, vue du joueur confirmé.** Le compte relié par le
   staff est marqué « Relié par le staff », avec qui et quand. Le bouton **Ce n'est pas mon compte** ouvre une
   confirmation : ses parties ne comptent plus pour le joueur, le staff est prévenu et ne peut plus relier ce compte
   à ce joueur.

## Règles proposées

- **Qui relie** : propriétaire, coach et manager, comme pour les invités. L'analyste ne fait que lire. Tous les
  membres du groupe voient les liens.
- **Pour qui** : un membre confirmé ou un joueur créé à la main (invité ou essai). Le lien vaut **dans ce groupe**
  seulement.
- **Unicité** : un puuid ne peut être relié qu'à un seul joueur du groupe. Il est aussi refusé quand il est déjà :
  - le compte principal d'un membre ou d'un invité du groupe ;
  - un compte lié vérifié d'un membre (`member_riot_accounts`).

  Message : « ce compte est déjà à X ».
- **Le puuid est trouvé par le serveur**, comme pour les invités : le client n'écrit jamais de puuid.
- **Effet** : partout où l'app combine déjà les comptes liés d'un joueur (`attachLinkedAccounts`, `memberMatch`),
  le compte relié s'ajoute à ses comptes. Cela couvre les sessions, les stats collectives (les listes de flex
  passent aussi par ce puuid), la fiche d'essai, la comparaison et la SoloQ d'essai. Les parties passées sont
  recomptées.
- **Délier** : le compte redevient « non inscrit ». Les parties restent, elles ne comptent plus pour le joueur.
- **Contestation** : le joueur retire le compte lui-même, sans attendre le staff. Le staff voit le refus dans le
  panneau Comptes du joueur et ne peut plus relier ce compte à ce joueur.

## Modèle de données proposé (migration additive, pas encore écrite)

- `group_staff_linked_accounts` contient :
  - `group_id` et le joueur visé : `target_user_id` **ou** `target_guest_id` (exactement un des deux) ;
  - `game_name`, `tag_line`, `platform` ;
  - `puuid` et `puuid_status`, écrits par le serveur seulement ;
  - `source` (`riot_id`, `opgg` ou `session`) et `source_session_id` ;
  - `linked_by` et `linked_at`.

  Il porte un index unique `(group_id, puuid)`. RLS : les membres du groupe lisent. Toutes les écritures passent par
  des RPC `security definer` réservées au staff (`staff_link_account`, `staff_unlink_account`), qui vérifient
  l'unicité ci-dessus.
- `staff_linked_account_refusals (group_id, user_id, puuid, refused_at)` : écrite par la RPC
  `refuse_staff_linked_account` du joueur lui-même. Elle supprime le lien et bloque toute nouvelle tentative.
- Les apps lisent ces liens avec le roster. Ils s'ajoutent à `accounts` (membres) ou à une liste `accounts` des
  invités : c'est le seul changement côté moteur.

## Questions ouvertes

1. **Contestation** : le joueur retire seul, et le staff ne peut plus le relier à lui. Ça te va, ou faut-il que le
   staff confirme le retrait ?
2. **SoloQ d'un joueur confirmé** : un compte relié par le staff compte dans les stats d'équipe et dans les vues du
   staff (essai, comparaison). Doit-il aussi entrer dans **le tableau de bord perso du joueur** (sa SoloQ dans son
   app), ou seulement s'il l'ajoute lui-même dans ses comptes liés ?
3. **Analyste** : il lit seulement (comme pour les invités), ou il peut aussi relier ?
4. **Session** : relier depuis la fiche de session peut aussi proposer « Créer un joueur en essai avec ce compte »
   (bas du panneau 1). On le garde ?
