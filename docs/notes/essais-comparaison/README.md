# Essais : comparer des joueurs du même poste (maquette, 12/12)

Demande de l'utilisateur (12/12) : « permet la comparaison de joueurs en essais sur le même poste, ainsi que la
comparaison de joueur essai avec un sub. » **Maquette seulement : aucun code front, aucune migration écrite.**

## Images

| Fichier | Ce qu'il montre |
|---|---|
| `ecran-actuel-1440.png` | L'écran Essais réel (harness), point de départ |
| `comparer-1440.png` | Vue « Comparer », 3 joueurs ADC (2 en essai + 1 sub), grille et stats côte à côte |
| `comparer-1920-4-joueurs.png` | Le maximum : 4 joueurs |
| `comparer-1024-grille.png`, `comparer-1024-stats.png` | 1024 : un onglet « Grille du staff » / « Stats de jeu », les chips des joueurs sous la barre |
| `comparer-sub-non-evalue-1440.png` | Un sub sans notes : sa colonne dit « Pas encore évalué · Évaluer › » |
| `comparer-choix-joueurs-1440.png` | Le choix des joueurs (« + Ajouter ») : candidats du poste, puis roster du poste |
| `maquette-source.html` | La source (`?w=1024\|1440\|1920&state=main\|nosub\|picker&tab=grid\|stats`) |

Données de la maquette inventées (Talon, Kestrel, Nyx, Lyss). Cadre (sidebar, en-tête, onglets) = capture réelle.
Mesuré : 0 px de scroll de page, 0 px mort sous les tableaux, aucun texte tronqué, aux trois tailles.

## Ce que fait l'écran

- **Entrée** : bouton « Comparer » à côté de « Ajouter un candidat », et « Comparer › » dans la fiche d'un candidat
  (pré-rempli avec lui et les autres joueurs de son poste). La vue remplace liste + fiche ; « ‹ Fiches » revient.
- **Poste** (Top … Support) puis **2 à 4 joueurs** de ce poste : candidats en essai ou invités, subs du roster.
- **Grille du staff** : moyenne générale, puis par famille (Technical, Tactical, Mental, Communication) et par critère
  (14, libellés de la lane) : la moyenne du staff (même calcul que `summarize`). Barre fine sur 5 = la valeur, rien de
  décoratif. **Meilleur de la ligne en or**. Colonne **Écart** (max − min) ; repère orange à partir de 1 point.
- **Stats de jeu**, même fenêtre pour tous : avec l'équipe (parties, flex · scrim, WR, KDA, KP, CS/min, Dmg/min,
  %Dmg, %Gold, VS/min, morts/partie), puis SoloQ saison (parties, WR, KDA, CS/min). Moins de 5 parties avec l'équipe :
  grisé et hors du « meilleur » (même règle que la fiche). Écart avec un seuil par stat (ex. 10 pts de WR, 0,5 de KDA).

## Ce qui existe aujourd'hui (étape 1)

- **Candidat** : `trial_evaluations` (1 à 5 par critère et par membre du staff) ; stats avec l'équipe via
  `trialsTeamStats` (`trialTeamStatsCore.trialTeamStats`, cache seulement, fenêtre = période d'essai) ; SoloQ via
  `trialsSoloqGames(candidateId)`.
- **Sub** : **aucune note**. `trial_evaluations.candidate_id` pointe obligatoirement une fiche `trial_candidates`.
  Exception : un sub issu d'un essai retenu garde sa fiche (`RosterEntry.trialId`) et donc ses notes.
  Stats : ce sont les mêmes parties (flex en équipe + scrims/tournois `team_custom_games`) ; `trialTeamStats` est pur
  et accepte n'importe quel joueur (`StatsIdentity`) : il calcule déjà le titulaire comme référence. Rien en base.

## Estimation côté base

**Stats de jeu des subs : aucune migration.** Un nouvel appel `trialsCompare(groupId, joueurs, fenêtre)` desktop + web,
qui applique `trialTeamStats` à chaque joueur sur la même fenêtre (cache seulement, 0 requête Riot), et une variante de
`trialsSoloqGames` qui prend un joueur du roster (puuid vérifié). Droits = lecture des essais.

**Évaluer un sub avec la même grille : une petite migration.** Deux options :

| | B (recommandée) : fiche « roster » | C : table à part |
|---|---|---|
| Schéma | `trial_candidates.kind text not null default 'trial' check (kind in ('trial','roster'))` ; index unique `(group_id, user_id) where kind='roster'` | `roster_evaluations` (group_id, user_id \| guest_id, criterion, score, note, created_by) |
| RLS | **inchangée** : les policies actuelles (`can_read_trials` / `can_manage_roster`) couvrent les nouvelles lignes ; `trial_evaluations` intact | 4 policies neuves calquées sur celles des essais |
| Garde en plus (Cyber) | trigger : une fiche `roster` doit viser un membre ou un invité **du groupe** qui a le rôle sub ou starter | idem |
| Front | grille, résumé, `EvaluationGrid` réutilisés tels quels ; `listCandidates` filtre `kind='trial'` | deuxième chemin d'évaluation à écrire |
| Compat | un desktop beta.4 verrait la fiche d'un sub évalué dans sa liste Essais (« Retenu ») jusqu'à sa mise à jour | aucun effet sur les anciens clients |
| Taille | ~40 lignes SQL + rollback + test PGlite (~25 vérifications) | ~70 lignes + rollback + test |

Le joueur évalué ne lit pas ses notes (les joueurs ne lisent pas les essais) : inchangé dans les deux options.
Suite : Cyber relit, puis go de l'utilisateur. Rien n'est écrit.

## Questions ouvertes

1. Évaluer les subs : option B (réutilise tout, petit effet visible sur les desktops pas à jour) ou C (aucun effet,
   plus de code) ? Ou rien pour l'instant : seuls les subs issus d'un essai ont des notes, les autres montrent
   « Pas encore évalué » sans bouton.
2. Ajouter le **titulaire** du poste en option dans le choix (« référence »), ou seulement candidats + subs ?
3. **Période commune** par défaut : du début du plus ancien essai comparé à aujourd'hui (maquette). Autres choix
   proposés dans le menu : 30 derniers jours, saison. Ça convient ?
4. Le sub évalué doit-il pouvoir voir ses notes un jour (aujourd'hui non, comme les candidats) ?
5. Seuils d'« écart net » : 1 point sur la grille ; 10 pts de WR, 0,5 de KDA, 8 pts de KP, 0,6 CS/min, 80 Dmg/min,
   4 pts de %Dmg, 0,1 VS/min, 0,8 mort. À ajuster ?

## Vu en passant (hors sujet)

L'écran Essais actuel déborde déjà à 1024×768 : le bloc fait 878 px pour 688 px de zone (scroll de page).
