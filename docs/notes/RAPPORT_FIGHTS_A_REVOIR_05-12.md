# Rapport du 05/12 : teamfights et skirmishes perdus dans « À revoir »

Demande de l'utilisateur (relayée par le Chief) : deux nouveaux types de moments dans Coaching › Sessions d'équipe ›
« À revoir ». Ce rapport précède tout code. L'affichage (filtres « Moment », lignes de la liste) revient au Front, après
coup.

Définitions de l'utilisateur :
- **Teamfight** : les 10 joueurs sont impliqués.
- **Skirmish** : au moins 2 lanes **différentes** de notre équipe, sans les 10 joueurs.
  - Les lanes sont top, jungle, mid et bot ; le support et l'ADC forment la même lane, bot.
  - Exemples : bot + jungle, mid + jungle, top + mid + jungle.
- On ne liste que les combats **perdus**.

## 1. D'où viennent les moments « À revoir » aujourd'hui

`src/pages/TeamSessions/sessions/sessionsView.ts` (`momentsOf`) lit le bilan de session (`SessionsReview`). Ce bilan
est construit à partir du résumé de chaque partie (`team_session_games.timeline_summary`). Le résumé est extrait sur le
desktop par `teamTimelineCore`, puis lu tel quel par le web : un seul calcul.

| Moment | Source | Règle actuelle |
|---|---|---|
| Morts isolées | `deathReads` du résumé | aucun allié à ≤ 3 000 dans les 10 s avant la mort |
| Morts avant 14 min | morts des joueurs | heure < 14:00 |
| Fights non convertis | `buildConversion` (`teamCollectiveStatsCore.ts`) | combat **gagné** (≥ 2 kills nets) sans objectif, plaque ni camp ennemi dans les 90 s |
| Objectifs cédés | setups du bilan | objectif pris par l'ennemi |

**Données disponibles pour chaque kill**, dans le résumé : heure, tueur, victime, assistants et position de la mort.
S'y ajoutent les objectifs, les plaques (parties Riot seulement) et les lectures de mort.

**Positions des 10 joueurs**, à l'extraction seulement (elles ne sont pas stockées dans le résumé) :
- Le **ledger** (`buildLedgerTrack`), qui recoupe les positions des frames Riot (une par minute) et celles des kills,
  avec un rayon de confiance.
- La **minimap** des enregistrements : une position par seconde, quand un joueur de l'équipe a enregistré la partie
  (`positions: 'minimap'`).

**Regroupement actuel des kills en combat** : un kill rejoint le combat précédent s'il arrive moins de **20 s** après son
dernier kill. Il n'y a aucun critère de distance : deux kills simultanés aux deux bouts de la carte forment un seul
combat.

## 2. Regrouper les kills en un combat

Règle proposée, mesurée sur 20 parties du cache local (14 Riot, 6 customs) :
- Un kill rejoint un combat en cours si **les deux** conditions sont vraies :
  - il arrive **≤ 15 s** après le dernier kill de ce combat ;
  - il a lieu à **≤ 3 000 unités** d'au moins un de ses kills (chaînage : le combat peut se déplacer).
- Sinon, il ouvre un nouveau combat. Deux combats peuvent donc avoir lieu en même temps sur la carte.

Mesures : 32,8 combats par partie, dont 19,6 à un seul kill. Avec l'ancienne règle (20 s, sans distance), on obtient
24,4 combats par partie, mais certains mélangent deux actions distinctes.

## 3. Qui est « impliqué »

Deux niveaux :
1. **Par les kills (fiable)** : le tueur, la victime et les assistants des kills du combat.
2. **Par la présence (estimée)** : un joueur dont la position est à **≤ 2 000 unités** d'un kill du combat, au moment de
   ce kill.
   - On ne compte que les positions de bonne précision : la minimap, ou une estimation du ledger avec un rayon ≤ 1 500.
   - Cela ajoute ceux qui étaient là sans toucher un kill : le tank qui encaisse, ou le support qui fuit.

Classement du combat :
- **Teamfight** : 10 joueurs impliqués.
- **Skirmish** : au moins 2 lanes de notre équipe impliquées (top, jungle, mid, bot), moins de 10 joueurs, et **au
  moins 2 kills**.
- Sinon : combat non listé.

Effet de la présence (20 parties, combats perdus) :

| | Par kills seulement | Kills + présence ≤ 2 000 |
|---|---|---|
| Teamfights perdus / partie | 0,6 | 0,8 |
| Skirmishes perdus / partie | 3,0 | 4,6, dont 3,0 avec ≥ 2 kills |

- Sans la présence, un vrai 5 contre 5 n'est classé teamfight que si chaque joueur a touché un kill. C'est rare : 27
  teamfights au total, contre 39 avec la présence.
- Le minimum de 2 kills écarte, pour les skirmishes, les morts uniques avec deux de nos lanes à côté. Ces morts sont déjà
  dans les moments de mort.

**Volume attendu** pour une session de 5 parties : environ 4 teamfights perdus et 15 skirmishes perdus.

## 4. Critère de défaite

**Règle simple proposée : perdu = bilan des kills du combat ≤ −1**, c'est-à-dire plus de morts chez nous que de kills.

Option, à valider : une égalité de kills (environ 2,7 combats par partie) compte aussi comme perdue si l'ennemi prend un
objectif ou une tour dans les **90 s** après le dernier kill. C'est le miroir exact des « Fights non convertis »
(même fenêtre de 90 s). Je la propose en option et non par défaut, parce que l'égalité suivie d'un objectif ennemi est
souvent une conséquence de la carte, pas du combat.

### 4 bis. Règle de l'utilisateur : plaques prises juste après (05/12)

**Règle** : un teamfight ou un skirmish compte aussi comme **perdu** si l'adversaire prend **au moins 2 plaques de
tour**, au mid ou sur le side du combat, dans les **90 s** après le dernier kill. Les 90 s sont la fenêtre suggérée par
le Chief, la même que l'option « objectif » et que les « Fights non convertis ». La règle s'ajoute au bilan ≤ −1 : un
combat est perdu si l'une ou l'autre est vraie.

**Données** :
- `TURRET_PLATE_DESTROYED` de la timeline Riot : heure, `laneType` (TOP / MID / BOT), `teamId` (propriétaire de la
  tour, donc plaque prise par l'ennemi quand c'est notre équipe) et position.
- Le résumé les garde déjà (`plates`, depuis le 03/12).
- **Les customs n'en ont pas** (client LCU) : la règle ne s'y applique pas, et seul le bilan des kills compte. La fiche
  le sait déjà (`sources.plates`).

**Side du combat → lanes des tours** : on prend le centre des kills du combat.
- À moins de 1 700 unités de la diagonale du mid : side **mid**, on ne compte que les plaques du mid.
- Au-dessus de la diagonale : side **top**, on compte les plaques du top et du mid.
- En dessous : side **bot**, on compte les plaques du bot et du mid.

Un combat dans la jungle du haut compte donc pour le top, comme le dit « le side où le combat a eu lieu ».

**Après 14:00 : les données de cette saison contredisent l'hypothèse « plaques jusqu'à 14:00 ».** Sur les 14 parties
Riot du cache (patch 16.23), 843 plaques tombent :
- 632 après 14:00, jusqu'à 38 min ;
- 460 d'entre elles tombent seules, sans tour détruite à ± 3 s.

Comportement proposé :
- La règle s'applique **tant que la timeline donne des plaques**, sans coupure à 14:00. Si Riot les retire à une
  heure donnée, il n'y a plus d'événement et la règle s'éteint d'elle-même.
- Les plaques enregistrées au moment où une tour tombe comptent aussi : une tour perdue juste après le combat est au
  moins aussi grave.
- À vérifier côté jeu par l'utilisateur, si la règle des 14:00 lui paraît sûre : on peut alors couper à 14:00 en une
  ligne.

**Effet sur les volumes** (20 parties, présence ≤ 2 000, 2 kills minimum pour un skirmish) :

| | Bilan ≤ −1 seul | + règle des plaques | Ajout |
|---|---|---|---|
| Teamfights perdus / partie | 0,7 | 0,7 | 0 |
| Skirmishes perdus / partie | 3,0 | 3,5 | +10 combats (0,7 par partie Riot), dont 3 à égalité et 7 gagnés aux kills |

Un combat gagné aux kills mais suivi de 2 plaques ennemies compte comme perdu : c'est voulu par la règle. Un tel combat
peut aussi être gagné de ≥ 2 kills nets ; il serait alors aussi un « Fight non converti ». Je propose qu'il passe dans
« perdus » et sorte de « Fights non convertis », pour qu'un combat n'ait qu'un seul statut.

## 5. Recoupement avec les autres moments

- **Fights non convertis** : ce sont des combats **gagnés** (≥ 2 kills nets). Un combat perdu ne peut pas y figurer :
  les deux listes sont disjointes par définition.
  - Point à décider : les « Fights non convertis » groupent les kills avec l'ancienne règle (20 s, sans distance).
  - Je recommande de passer les deux sur le **même regroupement** (§ 2), pour qu'un même combat ait les mêmes bornes
    dans les deux filtres. Le nombre de « Fights non convertis » changerait alors un peu.
- **Morts isolées** : par construction, une mort isolée n'a aucun allié à côté ; elle ne tombe donc pas dans un
  skirmish (2 lanes à nous). Pas de doublon attendu.
- **Morts avant 14 min** : une mort précoce peut faire partie d'un skirmish perdu (exemple : un 2v2 bot à 8 min). Les
  deux lignes apparaîtront, une pour le joueur et une pour l'équipe. Au Front de décider s'il les regroupe.
- **Objectifs cédés** : un teamfight perdu juste avant un objectif cédé donnera deux lignes à la même minute. Je
  propose d'ajouter au combat un champ « objectif ennemi dans les 90 s » (`enemyObjective`), que le Front peut afficher
  ou utiliser pour les relier.

## 6. Fiable / pas fiable

**Fiable** :
- les kills : heure, tueur, victime, assistants, position (Riot, à la seconde) ;
- le bilan d'un combat ;
- les lanes de notre équipe (rôle de la partie) ;
- la distance entre kills.

**Estimé** :
- la présence sans kill. Dans la timeline Riot, les positions n'existent qu'une fois par minute (frames) et aux kills ;
  entre deux, le ledger interpole avec un rayon d'incertitude. C'est pour cela que seules les estimations précises
  (rayon ≤ 1 500) comptent.
- Avec un enregistrement minimap (une position par seconde), la présence est bien meilleure.

**Limites** :
- Un teamfight « à 10 » demande la présence des 10 : un joueur sans kill et sans position précise fait passer le combat
  en skirmish. Le nombre de teamfights est donc plutôt sous-estimé.
- Les customs (LCU) ont les kills et les positions des frames, comme les parties Riot. Les plaques manquent : la règle
  des plaques (§ 4 bis) ne s'y applique pas.
- Saison actuelle uniquement : rien ne dépend d'une donnée de saison passée.

## 7. Mise en œuvre proposée (après validation)

- **Calcul** dans l'extraction du résumé (`teamTimelineCore`), parce que la présence a besoin des positions, qui ne sont
  pas stockées dans le résumé.
- **Nouveau bloc du résumé** : `fights: [{ t0, t1, x, y, type: 'teamfight' | 'skirmish', kills, deaths, lanes,
  involvedOurs, involvedTheirs, enemyObjective }]`.
  - Il couvre les combats gagnés et perdus, pour que les « Fights non convertis » puissent s'y aligner plus tard.
  - La montée de version du résumé déclenche la ré-extraction locale, comme le 03/12. Le web lit le bloc tel quel.
- **Moments** : deux nouveaux types, `teamfight` et `skirmish`, perdus seulement.
- **Tests** : sur des combats réels du cache (un teamfight perdu, un skirmish bot + jungle, un 2v2 bot sans jungle non
  compté, deux kills simultanés à l'opposé de la carte séparés).
- **Front** : nouveaux filtres « Teamfights perdus » / « Skirmishes perdus » et lignes de la liste, après la refonte en
  cours, en coordination.

Estimation : ~½ jour moteur (calcul, résumé, tests), plus la passe Front.

**À valider** :
1. le regroupement (15 s, 3 000 unités) ;
2. la présence à ≤ 2 000 unités ;
3. le minimum de 2 kills pour un skirmish ;
4. la défaite à bilan ≤ −1, avec ou sans l'option « égalité + objectif ennemi », plus la règle des plaques (2 plaques
   ennemies, mid ou side, 90 s, sans coupure à 14:00) ;
5. l'alignement des « Fights non convertis » sur le même regroupement, et la sortie de ce filtre des combats perdus
   par les plaques.

## 8. Fait (05/12, après validation)

Choix de l'utilisateur :
- égalité + objectif ou tour ennemie dans les 90 s = perdu ;
- « Fights non convertis » sur le même regroupement ;
- règle des plaques sans coupure à 14:00 ;
- un seul statut par combat : perdu prime sur gagné.

Où est le code :
- **Calcul** : `fightReads` (`src/lib/microReview/sessionSheetRules.ts`, constantes dans `SESSION_SHEET_SPEC.fights`).
- **Résumé** : bloc `players.fights` (tous les combats : gagnés, perdus, égaux), écrit à l'extraction (`teamTimelineCore`).
- **Bilan** : `buildLostFights` et `buildConversion` (`teamCollectiveStatsCore.ts`), puis `team.events.lostFights` dans le
  bilan de session (`sessionsReviewCore.ts`).
- **Tests** : `tests/unit/fightReads.test.ts`.

**Version** : la version des règles reste **6**. La migration 20261203150000 est appliquée en production, et le serveur
refuse les résumés de version supérieure (`private.max_objective_rules_version()` = 6). Le marqueur est donc le bloc
lui-même : un résumé sans `fights` est jugé ancien (`hasObjectiveRules`), et le desktop le relit depuis la timeline
locale. Passer en v7 demanderait une migration d'une ligne côté serveur, non appliquée ici.
