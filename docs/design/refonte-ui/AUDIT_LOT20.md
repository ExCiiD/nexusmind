# Audit Lot 20 · Stats collectives × Sessions d'équipe (03/12)

Décision du 03/12 : les deux pages se mélangent, l'utilisateur s'y perd. Elles doivent devenir uniques et se compléter.
Source de l'audit : l'app dans le harness à 1440×900 (code du 03/12), `CollectiveStatsTab`, `CollectiveSheets`,
`TeamObjectivesTab`, `TeamSessionsPage`, `SessionsReviewPage`.

## 1. Inventaire

### Stats collectives

| Onglet | Bloc | Contenu |
|---|---|---|
| Stats | Barre de filtres | source (toutes, flex, scrim, tournoi), période (7 j, 30 j, split), « Joueurs affichés 5 sur 12 », min. ensemble, Exclure les flex, Actualiser, Parties importées, Importer |
| Stats | 5 KPI équipe | winrate (+ courbe 8 sem.), parties par source, KDA, gold/min (+ dmg/min), vision/partie |
| Stats | Tableau joueurs | 23 colonnes, courbe WR 8 sem., meilleur / moins bon surligné, titulaire / sub / essai |
| Stats › panneau bas | Stats détaillées | « Qui porte l'équipe » (%gold → %dmg, Eff., %tank, KP), puis **Moyenne des fiches de session** : objectifs nous–eux, premiers objectifs, avance en or @10/15/20, conversion fight + setup, morts par phase, côté et durée, règles de prio |
| Stats › panneau bas | Détail joueur | détail Riot du joueur + **moyenne de ses fiches** : timeline (morts avant 14 min, isolées, plates), vs opposant @10/15/fin, objectifs, extras, règles de prio |
| Objectifs | Filtres | période (7 j, 30 j, saison, perso), source, côté |
| Objectifs | 6 tuiles | drakes, grubs, héraut, baron, premier sang, première tour |
| Objectifs | Écart d'or moyen | courbe nous − eux, 10/15/20 min, par côté |
| Objectifs | Frise des parties | une ligne par partie, chaque objectif au timer, pris par nous / eux |

### Sessions d'équipe

| Onglet | Bloc | Contenu |
|---|---|---|
| (page) | Filtres | type (toutes, flex, scrim, tournoi, réunion), période (30 j, saison, tout), parties min., Actualiser |
| (page) | Bande de chiffres | sessions, **winrate**, objectifs tenus, reviews faites |
| (page) | Liste à droite | sessions comptées : type, adversaire, score, V/D par partie, durée, Notes, Review, Résumé, sélection multiple |
| Collectif | Stats collectives (moyenne des fiches) | tuiles contrôle des objectifs, or à 15 min, conversion fight ; volets objectifs, avance en or, conversion fight, préparation des objectifs (prio), morts, KP, winrate par côté et durée, crossmap et duo |
| Collectif | Crossmap | raisons et exemples |
| Collectif | Wards | par joueur : précises, offensives, défensives, profondes, setup, mauvaises |
| Individuel | Fiche moyenne d'un joueur | tuiles KDA, CS/min, or/min, dmg/min, vision, part des dégâts, KP ; points forts / à travailler ; radar vs opposant ; écarts or/XP/CS par minute ; participation aux objectifs ; prio ; crossmap ; morts et kills avec **Revoir** |
| Fiche d'une session | | Vue d'équipe / Stats indiv, Toute la session / G1… ; Stats collectives, Équipe et joueurs, Objectifs et notes |

## 2. Doublons

| # | Question à laquelle le bloc répond | Où on la trouve aujourd'hui | Gravité |
|---|---|---|---|
| D1 | Moyenne des fiches de session de l'équipe | Stats › Stats détaillées (« Moyenne des fiches ») **et** Sessions › Collectif (même composant, mise en page différente) | forte : la même chose, deux rendus |
| D2 | Moyenne des fiches d'un joueur | Stats › Détail joueur (fiches) **et** Sessions › Individuel | forte |
| D3 | Avance en or @10/15/20 | Stats › Stats détaillées, Objectifs › Écart d'or, Sessions › Collectif (tuile + volet) | 3 endroits |
| D4 | Objectifs pris nous / eux et premiers objectifs | Stats › Stats détaillées, Objectifs › 6 tuiles, Sessions › Collectif (tuile + volet) | 3 endroits |
| D5 | Winrate | Stats › KPI winrate, Sessions › bande (winrate), Sessions › Collectif (par côté et durée), Stats détaillées (côté et durée) | 4 endroits |
| D6 | KDA, CS/min, or/min, dmg/min, vision, KP d'un joueur | tableau Stats **et** Sessions › Individuel (7 tuiles) | forte |
| D7 | KP | tableau, Qui porte l'équipe, Sessions › Collectif (volet KP), Individuel (tuile) | 4 endroits |
| D8 | Vision / wards | KPI vision + colonnes VS/WP/WK/Pink, Sessions › wards par joueur | moyenne : compte vs qualité, mais deux pages |
| D9 | Filtres | source « Toutes/Flex/Scrim/Tournoi » vs type « Toutes/…/Réunion » ; 3 jeux de périodes différents (7 j/30 j/split, 7 j/30 j/saison/perso, 30 j/saison/tout) | gênant : on ne sait pas si on compare la même chose |
| D10 | Joueurs pris en compte | « Joueurs affichés » (Stats) masque des lignes sans changer les moyennes ; Sessions › Individuel choisit un joueur | confus : l'utilisateur veut un vrai filtre qui recalcule |

Bilan : la moitié de Sessions d'équipe (Collectif, Individuel) recopie des moyennes que Stats collectives montre déjà,
et Stats collectives recopie dans son panneau bas ce que Sessions montre en plus grand. Aucune page n'a de rôle net.

## 3. Répartition proposée

Le point de départ du Chief tient, avec une règle simple : **une moyenne vit dans Stats collectives, un événement vit
dans Sessions d'équipe.** Un chiffre moyen n'apparaît qu'une fois ; un moment précis (une mort, un fight, une partie)
se revoit seulement depuis Sessions.

### Stats collectives = « où on en est dans le temps » (3 sous-onglets)

Une seule barre de filtres pour toute la page : source, période (**7 j, 30 j, split, saison** partout), et le
**filtre Joueurs** : une puce par membre du roster et par invité, cochée ou non. Décocher un joueur le retire des
moyennes de l'équipe, qui se recalculent. Il remplace « Joueurs affichés » (D10). Par défaut : les titulaires.

1. **Stats** (ce qui existe, réordonné) : 5 KPI équipe, tableau joueurs **repliable**. Replié, il devient une
   ligne par joueur (nom, rôle, WR, KDA, courbe) et le panneau du bas prend la hauteur libérée. Le panneau du bas
   a 2 onglets : **Qui porte l'équipe**, **Détail : <joueur>** (stats Riot + sa ligne de récap des fiches).
2. **Fiches de session** (nouveau nom de la « moyenne des fiches », en récap, pas tout) : 5 cartes, chacune avec sa
   valeur, l'écart à la période d'avant et une courbe sur les 8 dernières sessions :
   prio et préparation des objectifs (la prio est DANS la préparation, décision 03/12), conversion fight (fights
   gagnés → objectif, camps adverses ou plates en 90 s), morts isolées, vision (wards précises et setup),
   **Empreinte d'équipe** (10 axes verrouillés, moyenne des joueurs cochés, contre la période d'avant).
   Sous les cartes : un tableau court par joueur, dans l'ordre des rôles, sur les mêmes 5 colonnes.
   Ce récap remplace D1 et D2 côté moyennes.
3. **Objectifs** (le détail de ce que l'onglet Fiches résume, D3 et D4) : contrôle par objectif avec icônes Riot,
   premiers objectifs, écart d'or moyen (seule courbe d'or de l'app d'équipe), préparation par objectif (prio,
   wards, supériorité numérique), crossmap, frise des parties.

Retirés de Stats collectives : la moyenne complète des fiches dans « Stats détaillées » (elle devient l'onglet
Fiches en récap) et la moyenne des fiches dans le détail joueur (une ligne de récap à la place).

### Sessions d'équipe = « ce qui s'est passé » (3 sous-onglets)

Filtres : type (dont Réunion) et la même liste de périodes que Stats collectives.

1. **Historique** : la liste des sessions au centre, grande (date, type, adversaire, score, parties V/D, durée,
   objectifs de session tenus, review faite ou à faire, notes, résumé), sélection multiple pour le staff.
   À droite, l'**aperçu de la session choisie** : ses parties, ses objectifs de session tenus ou non, la review,
   les notes, ses 3 moments à revoir, et « Ouvrir la fiche ».
   Bande du haut : sessions, bilan V–D **sans pourcentage** (le winrate vit dans Stats, D5), objectifs tenus,
   reviews faites.
2. **À revoir** : les moments de toutes les sessions filtrées (morts isolées, morts avant 14 min, fights perdus,
   objectifs cédés), chacun avec **Revoir** au timer exact, filtrables par joueur. C'est ce qui reste de l'ancien
   Individuel qui n'est pas une moyenne.
3. **Reviews et notes** : reviews à faire / faites, notes de session, résumés de réunion.

Retirés de Sessions d'équipe : Collectif et Individuel en moyennes (D1, D2, D6, D7), le winrate en %.
La fiche d'une session (une session, ses parties, fiches individuelles) ne change pas.

### Ce que ça règle

| Doublon | Où il vit après |
|---|---|
| D1, D2 | Stats collectives › Fiches de session (récap) ; le détail reste par session dans sa fiche |
| D3, D4 | Stats collectives › Objectifs seulement ; l'onglet Fiches n'en garde que « préparation des objectifs » |
| D5 | KPI winrate de Stats ; Sessions garde le bilan V–D de sa liste |
| D6, D7 | tableau Stats seulement |
| D8 | compte de wards dans le tableau Stats, qualité des wards dans Fiches de session › Vision |
| D9 | mêmes noms et mêmes périodes sur les deux pages |
| D10 | un seul filtre Joueurs, qui recalcule |

### Liens entre les pages

- Chaque carte de Fiches de session : « Voir les sessions › » ouvre Sessions d'équipe › Historique avec les mêmes
  filtres.
- Chaque moment de Sessions › À revoir mène à la fiche de sa session.
- Une session dans l'historique n'affiche aucune moyenne.

## 4. Point à faire trancher par l'utilisateur

La décision du 02/12 voulait la moyenne de **toutes** les fiches, « même mise en page que la fiche ». Celle du 03/12
demande un récap (« pas tout »). La proposition suit le 03/12 : récap de 5 stats dans Stats collectives, le détail
complet reste dans la fiche de chaque session. Si l'utilisateur veut garder la moyenne complète quelque part, elle
irait dans Fiches de session derrière un bouton « Toutes les stats des fiches », sans revenir dans Sessions d'équipe.

Maquettes : `v2/46-*` (DIRECTION.md « Lot 20 »).
