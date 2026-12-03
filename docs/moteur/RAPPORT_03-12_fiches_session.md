# Rapport du 03/12 : fiches de session d'équipe, précision du moteur

_Session Engine, demande du Chief (DECISIONS du 03/12, « Fiches de session d'équipe, précision du moteur » ; décisions du
02/12 sur les wards et la prio). Rapport écrit AVANT le code. Données réelles : les 2 sessions d'équipe de la base
(30/11 et 01/12, 6 parties personnalisées lues par le client LoL, `dataVersion = lcu`), relues en local depuis une copie
du cache. Calibration sur le cache : `scripts/calibrate-session-sheets.ts`. Rien de commité ni de déployé._

**Noms des champs pour le Front (session front-dashboard-l14) : § 7.** Ils sont figés dès ce rapport.

**En bref.**
- **0 ward** : ce n'est pas un filtre. Les timelines du client LoL (toutes les parties de session d'équipe aujourd'hui)
  ne contiennent **aucun** `WARD_PLACED` ni `WARD_KILL`, ni aucune plaque (`TURRET_PLATE_DESTROYED`). Le moteur
  affichait 0 au lieu de « inconnu ». Correction : « inconnu » quand la source n'a pas d'événements de ward, et les totaux
  de fin de partie (wards posées, détruites, pinks, score de vision) à la place.
- **0 prio** : la lecture actuelle se fait dans une fenêtre de ~25 s placée au milieu de la minute, là où la position
  est la moins sûre. Sur la session du 01/12, 26 lectures sur 48 sont « inconnu », 2 seulement « nous ». Nouvelle règle de l'utilisateur appliquée : ligne médiane de la lane, 7 s au-delà, dans la minute avant
  l'objectif.
- **Morts isolées** : 49 morts sur 137 étaient « isolées ». 18 d'entre elles suivent la mort d'un allié à moins de 15 s
  et 3 000 unités (fin de teamfight), et 25 avaient un allié estimé à moins de 2 500 unités. Nouvelle règle : une mort
  dans un fight n'est jamais isolée, et « isolée » demande qu'aucun allié vivant ne soit à portée pendant les 10 s
  d'avant, de façon sûre.
- **Conversion fight** : chaque fight gagné porte les objectifs, les camps de jungle adverses et les plaques pris dans
  les 90 s qui suivent.
- **Morts** : chaque mort porte l'identifiant de partie, l'identifiant de match et le timestamp exact en jeu (ms).

## 1. Wards : pourquoi 0

### 1.1 Données réelles

| Partie (session) | Source | Événements de la timeline | `wardsPlaced` de fin de partie (nous) |
|---|---|---|---|
| EUW1_8062676277 (01/12) | client LoL | 54 kills, 10 monstres, 20 bâtiments, **0 ward, 0 plaque** | 10, 5, 10, 6, 48 |
| EUW1_8062746185 (01/12) | client LoL | 42 kills, 9 monstres, 14 bâtiments, **0 ward, 0 plaque** | 10, 6, 10, 6, 45 |
| EUW1_8062816778 (01/12) | client LoL | 64 kills, 10 monstres, 13 bâtiments, **0 ward, 0 plaque** | 11, 10, 6, 9, 36 |
| 3 parties du 30/11 | client LoL | même chose | 33 à 55 pour le support |

Les 6 parties de session d'équipe stockées sont des parties personnalisées (Riot ne les sert pas par match-v5). L'API du
client (`/lol-match-history/v1/game-timelines`) ne donne que les kills, les monstres épiques et les bâtiments. Le filtre
du moteur (`extractWardEvents`, `creatorId` de notre équipe) est juste : il n'a rien à lire. `buildSetup` recevait une
liste vide et affichait « 0 ward posée » pour chaque objectif.

Ce qui existe pour ces parties : les **totaux de fin de partie** par joueur (`wardsPlaced`, `wardsKilled`,
`visionWardsBoughtInGame`, `visionScore`). Ils ne disent pas QUAND ni OÙ.

### 1.2 Correction

- Le résumé de timeline note si la source a des événements de ward (`sources.wards`) et de plaque (`sources.plates`).
- Sans événements de ward : « Préparation objectifs » garde ses lignes (objectif, issue, **prio**), mais les wards sont
  marquées inconnues (`wardsKnown: false`), jamais 0. La fiche montre à la place les totaux de vision de l'équipe pour la
  partie (`vision`).
- Les règles du 02/12 (périmètre, offensive / défensive, deep, setup, ward à l'opposé du play) ne changent pas : elles
  s'appliquent dès qu'une partie a ses événements de ward (parties Riot : flex, et tout ce que match-v5 sert).
- Les lectures de ward par joueur (`wardFigures`) d'une partie sans événements sont absentes (inconnu), plus jamais des 0.

**Pour aller plus loin (décision de l'utilisateur, pas codé)** : seule la vidéo de l'enregistrement montre les wards
d'une partie personnalisée. La lecture de la minimap (02/12) suit les champions ; elle pourrait aussi repérer les icônes
de ward alliées. C'est un chantier à part (Back), à 0 €. Les replays `.rofl` contiennent aussi les wards, mais leur
lecture complète n'est pas faite (décision du 30/11 : métadonnées seulement).

### 1.3 Sources possibles des wards et des plaques en partie personnalisée (demande du Chief, 03/12)

Évaluation faite en lisant le code existant et les notes du 30/11 (`docs/notes/rofl-timeline-feasibility-30-11.md`,
qui citent la doc publique de Riot), sans rien télécharger. Rien n'est codé : choix de l'utilisateur.

| Piste | Wards | Plaques | Précision | Coût | Verdict |
|---|---|---|---|---|---|
| **(a) Le `.rofl`** | Les poses sont dans les paquets de la partie (bloc compressé que `roflCore` ne lit pas). Le bloc lisible (métadonnées) n'a que les totaux de fin de partie, comme le client. | Idem : seulement des totaux. | — | Paquets obfusqués, format qui change à chaque patch (le lecteur de référence, roflxd, dit ne pas les lire) : des semaines de rétro-ingénierie, à refaire à chaque patch. | **Non faisable** raisonnablement. |
| **(b) API Live Client Data** (port 2999, déjà interrogée toutes les 5 s pendant chaque partie par `gameDetector.ts`) | Pas d'événement de ward (liste documentée : kills, tours, inhibiteurs, monstres, multikills, Ace). Mais `allPlayers[].items` donne les objets de chaque joueur : quand le nombre de **pinks** (Control Ward) d'un joueur vivant baisse sans vente, il en a posé une. Les wards jaunes (trinket à charges) et bleues ne se voient pas : les charges ne sont pas exposées. `scores.wardScore` monte en continu (durée de vie des wards), il ne compte pas les poses. | Pas d'événement de plaque ; l'or par joueur n'est pas exposé (seul l'or courant du joueur local). **Non.** | Pinks seulement : heure à ±5 s (pas de sondage), pas de position (estimée depuis le poseur, comme pour les wards Riot : zone, pas emplacement). | ~1 jour Back (relever les objets à chaque sondage, les stocker par partie, les fusionner au résumé) + ½ jour Engine. Seulement pour les parties jouées après, avec au moins un joueur de l'équipe sous Ascend. | **Faisable, partiel** (pinks). |
| **(c) Lecteur de minimap de la vidéo** (`electron/main/minimap/`, 02/12) | La minimap de l'enregistrement montre toutes les wards **alliées** (vision d'équipe), et les ennemies révélées. Le lecteur fait déjà : fond médian, candidats, corrélation d'icônes, alignement temps / carte. Il faudrait ajouter les icônes de ward (jaune, pink, bleue ; icônes CommunityDragon embarquées, comme la décision du 03/12 sur les icônes de jeu) et suivre leur apparition et disparition. | La minimap ne montre pas les plaques. **Non.** | Pose à ±1 s (une image par seconde), position à ±150-300 unités (1 pixel ≈ 50 unités sur une minimap de 280 px) : **mieux que les wards de Riot**, dont la position n'est qu'estimée. Durée de vie et destruction visibles. Limites : icônes qui se chevauchent dans les buissons d'objectif, pings, mode daltonien à couvrir. | Préalable : que l'alignement marche sur les customs (les 3 enregistrements du 01/12 sont « not-aligned »). Puis 2 à 4 jours Back + Engine, calibration sur les parties Riot enregistrées (les wards de match-v5 donnent la vérité des heures). | **Faisable**, la meilleure précision, seulement pour les parties enregistrées. |

**Plaques en partie personnalisée** : aucune des trois pistes ne les donne. Restent « — » ; les tours (dans la timeline
du client) restent comptées.

**Recommandation** : (c) d'abord, car c'est la seule qui donne les wards jaunes et un emplacement, et le pipeline
existe ; elle commence par réparer l'alignement de la minimap sur les customs (utile aussi à la prio). (b) en complément
peu coûteux pour les parties non enregistrées (pinks seulement).

## 2. Prio : pourquoi 0, nouvelle règle

### 2.1 Données réelles (session du 01/12)

Les 24 objectifs donnent 48 lectures de lane (lane du côté de l'objectif + mid). Résultat stocké : **26 « inconnu »,
8 « égal », 12 « eux », 2 « nous »** ; la fiche ne montre la prio qu'avant 20:00 et compte « nous », d'où le 0. La
cause :
- la fenêtre lue fait 25 s, autour du moment où la vague doit arriver au milieu de la lane ; elle tombe en général au
  milieu d'une minute, à 20-40 s de la photo de minute la plus proche ;
- une partie personnalisée n'a ni achats, ni plaques : moins d'ancres de position que match-v5 ;
- et la minimap des 3 enregistrements n'a pas pu être lue (« not-aligned », erreur médiane 2 400 à 3 700 après
  alignement), donc les positions restent à la minute.

À 30 s d'une photo, le rayon de confiance est d'environ 8 600 unités (0,6 × 480 u/s × 30 s), plus que la longueur d'une
lane : les positions ne prouvent rien et la lecture retombe sur « égal » ou « inconnu ».

### 2.2 Règle de l'utilisateur, appliquée

- **Ligne médiane d'une lane** : la médiatrice des **deux premières tours** de la lane (tour extérieure bleue et tour
  extérieure rouge de cette lane, positions Riot). Elle reste fixe toute la partie, même après la chute d'une tour.
  Profondeur d'un point = sa distance signée à cette ligne, positive du côté de la tour adverse.
- **Laners** : top = TOP ; mid = MIDDLE ; bot = ADC **ou** support.
- **Prio d'une équipe sur une lane** : un de ses laners, vivant et dans sa lane, est au-delà de la ligne médiane
  pendant **au moins 7 s d'affilée**. Les positions sont lues **chaque seconde** (estimation par ancres, rayon de
  confiance), avec la photo de minute, les kills, les monstres, les bâtiments, les achats (parties Riot) et la minimap
  quand elle a été lue.
- **Fenêtre** : la minute avant le moment de référence de l'objectif (son apparition s'il est joué dans les 90 s, sinon
  le moment où quelqu'un commence à le jouer, règle du 27/11 inchangée) : `[réf − 60 s, réf]`.
- **Qui a la prio** : l'équipe qui la tient, la seule qui la tient. Si les deux la tiennent dans la minute : celle dont
  le passage de 7 s finit le plus tard (la prio au moment de l'objectif). Personne ne la tient : « égal ». Aucun laner
  lisible : « inconnu ».
- **Lanes lues** : la lane du côté de l'objectif (bot pour Drake et Elder ; top pour Larves, Héraut et Baron) et le mid,
  pour **chaque objectif**, avant comme après 20:00.

### 2.3 Niveau de preuve (règle du 02/12 : jamais de classement silencieux)

| Niveau | Condition | Libellé |
|---|---|---|
| `proven` | 7 s d'affilée où le disque de confiance est **entièrement** au-delà de la ligne | précis |
| `probable` | 7 s d'affilée où la position estimée est au-delà, rayon ≤ 3 700 | estimé |
| `suggested` | 7 s d'affilée où la position estimée est au-delà, rayon plus grand | incertain (« ≈ ») |

### 2.4 Marge d'erreur liée à la fréquence des positions

Le rayon de confiance grandit de 288 unités par seconde loin d'une ancre exacte (0,6 × 480 u/s, `positionTrack.ts`).
La ligne médiane est à 1 880 unités des tours extérieures au mid et à 2 400 en top et en bot. Donc :
- avec **une position par minute** (parties personnalisées sans minimap) : une prio n'est **prouvée** que si un laner est
  au-delà de la ligne près d'une ancre exacte. Pour couvrir 7 s autour d'une photo de minute, il doit y être à au moins
  1 010 unités (3,5 s × 288). Entre deux photos, au-delà de ±8 s, le disque déborde de la ligne : la lecture devient
  `probable` ou `suggested` ;
- avec la **minimap** (une position par seconde, rayon 500 à 1 000) : presque tout passage de 7 s est prouvé ;
- mesure sur le cache (photos de minute cachées une à une, côté de la ligne lu sur l'estimation) : § 6.

## 3. Morts isolées

### 3.1 Données réelles (6 parties, 137 morts de notre équipe)

La règle actuelle : « aucun allié vivant à moins de 2 500 unités au moment de la mort », positions des alliés tracées en
ligne droite entre deux photos de minute (erreur médiane 3 700 unités au milieu de la minute). Elle donne **49 morts
isolées sur 137**. Parmi elles :
- **18** suivent la mort d'un allié à moins de 15 s et 3 000 unités : la fin d'un teamfight perdu. Exemple
  (EUW1_8062746185, 23:36-23:41) : Milio, Taliyah, Aphelios et Pantheon tombent en 4 s au même endroit, puis Gwen à
  23:41, comptée « isolée » ;
- **25** avaient, d'après les ancres de position, un allié à moins de 2 500 unités dans les 10 s d'avant ;
- les morts « isolées » restantes sont en général de vraies morts seules (Gwen à 14:08, allié le plus proche à 9 600
  unités ; Taliyah à 8:48, 5 600 unités).

### 3.2 Règle proposée

Pour chaque mort de notre équipe, dans l'ordre :
1. **Mort dans un fight** (`fight`) : un allié de la victime a pris part à un kill de champion (tué, tueur ou assist)
   entre **15 s avant et 5 s après** la mort, à moins de **3 000 unités** du lieu de la mort. Jamais isolée : c'est le
   cas du dernier survivant d'une équipe qui vient de tomber, et du premier mort d'un fight perdu.
2. **Allié proche** (`ally-near`) : un allié vivant, à au moins une seconde des **10 s avant la mort**, a sa position
   estimée à moins de **3 000 unités** du lieu de la mort.
3. **Isolée** (`alone`) : à chaque seconde des 10 s d'avant, chaque allié vivant est **sûrement** à plus de 3 000 unités
   (distance moins son rayon de confiance), ou mort, ou en base.
4. **Indéterminée** (`uncertain`) : ni l'un ni l'autre (un allié peut-être proche). Montrée à part, jamais comptée isolée.

### 3.3 Seuils et justification

| Seuil | Valeur | Pourquoi |
|---|---|---|
| Portée d'un allié | 3 000 unités | Un allié à 3 000 arrive en ~6 s à 480 u/s (bottes et objets), temps d'un pick avec contrôles ; c'est aussi le rayon déjà utilisé pour « combattre autour d'un objectif » (`PIT_FIGHT_RADIUS`, `OBJECTIVE_FIGHT_DISTANCE`). L'ancien 2 500 laissait passer les alliés qui arrivaient. |
| Durée sans allié avant la mort | 10 s | Un allié parti il y a moins de 10 s laissait la victime couverte quand elle s'est engagée. Même fenêtre que le duo botlane (`duo.lookbackSec`). |
| Fight : avant / après | 15 s / 5 s | Les kills d'un même fight sont à moins de 20 s les uns des autres (`FIGHT_GAP_MS`) ; 15 s avant attrape le dernier survivant, 5 s après le premier mort d'un fight perdu. |
| Fight : distance | 3 000 unités | La portée d'un allié (même seuil). |
| Lecture | position chaque seconde, rayon de confiance | Règle du 02/12 : pas de verdict quand l'erreur dépasse ce que la décision demande. |

Les morts avant 14:00 gardent leur compteur `deathsBefore14` ; « isolée » est jugée à toute minute comme aujourd'hui.

### 3.4 Où c'est calculé

À l'extraction du résumé de timeline (là où la timeline brute et toutes les ancres sont disponibles), une fois, sur le
desktop ; le résumé est enregistré dans la base et le web le lit tel quel. Un résumé plus ancien sans ces lectures garde
un repli lisible partout : la règle « fight » (qui ne demande que les kills) puis l'ancienne distance.

## 4. Conversion fight (ex « Fights → objectifs »)

- **Fight gagné** : inchangé (kills à moins de 20 s les uns des autres, au moins 2 kills nets).
- **Fenêtre** : de la fin du fight à **90 s** après (inchangée).
- **Ce qui est compté** dans la fenêtre :
  - `objectives` : les objectifs pris (drakes, Elder, Larves, Héraut, Baron, tours) ;
  - `platesTaken` : les plaques prises par notre équipe (null quand la source n'a pas d'événements de plaque : parties
    personnalisées) ;
  - `enemyCampsTaken` : les camps de jungle adverses. Riot ne donne pas d'événement par camp : le moteur prend le CS de
    jungle gagné par nos joueurs pendant qu'ils sont dans la jungle adverse (positions chaque 5 s, minute par minute),
    divisé par le CS d'un camp (mesuré : § 6). Marge : le CS est connu à la minute ; un camp fait au bord de la fenêtre
    peut tomber dedans ou dehors (±60 s).
- **Fight converti** : au moins un objectif, une plaque ou un camp adverse dans la fenêtre.
- Renommages : `GameCollective.conversion` → `fightConversion`, `SessionCollective.conversion` → `fightConversion`.
  Libellés FR « Conversion fight », EN « Fight conversion ».

## 5. Morts : « Revoir »

Chaque mort (collective `DeathEvent` et individuelle `PlayerEvent`) porte `gameId` (ligne de la session),
`matchId` (identifiant Riot, celui des enregistrements) et `tMs` (timestamp exact de l'événement dans la timeline, en
ms de jeu). L'écran ouvre l'enregistrement lié au match et se place à `tMs`, moins l'avance habituelle
(`VOD_LEAD_SEC` = 10 s, déjà dans `vodSeekSec`).

## 6. Mesures sur le cache

`npx tsx scripts/calibrate-session-sheets.ts <copie du cache>` : 493 parties 16.x avec timeline Riot (les parties du
client en sont exclues), lecture seule.

**A. CS d'un camp.** CS de jungle des junglers à 2:00 : 12 (528 fois), à 3:00 : 24 (340) ou 20 (255), à 4:00 : 28
(403). Tout est multiple de 4 : **4 CS par camp** (Carapateur compris), `JUNGLE_CS_PER_CAMP = 4`.

**B. Camps adverses.** Estimation (CS gagné dans la jungle adverse) contre le compte de Riot
(`challenges.enemyJungleMonsterKills`), partie entière, par joueur, n = 4 938 : erreur médiane **0**, p10 −1,6,
p90 +5,2 ; erreur absolue p90 **7,2 CS (2 camps)**. 88 % des joueurs sans camp adverse selon Riot en ont 0 aussi chez
nous. Dans la fenêtre de 90 s d'un fight, s'ajoute la marge de la minute (§ 4).

**C. Côté de la ligne médiane, photo de minute cachée** (laners dans leur lane, minutes 3 à 20), selon l'écart à l'ancre
exacte la plus proche :

| Écart à l'ancre | Lectures | Mauvais côté (estimation) | Lues « sûres » | Mauvais côté parmi les sûres |
|---|---|---|---|---|
| 0-2 s | 1 724 | 5,3 % | 62,4 % | 0,5 % |
| 2-5 s | 2 789 | 9,3 % | 52,2 % | 0,5 % |
| 5-10 s | 5 002 | 14,3 % | 45,5 % | 0,9 % |
| 10-20 s | 7 852 | 19,9 % | 29,4 % | 2,3 % |
| 20-40 s | 9 268 | 25,4 % | 3,2 % | 21,3 % |
| 40-60 s | 8 071 | 27,5 % | 0 % | — |

Lecture : à moins de 20 s d'une ancre, une prio « précise » se trompe de côté 0,5 à 2,3 % du temps ; au-delà de 20 s,
seule l'estimation reste (25-28 % d'erreur), d'où les niveaux « estimé » et « incertain ». C'est la marge d'erreur liée
à une position par minute ; la minimap (une position par seconde) la supprime presque.

**Prio, toutes les lectures du cache** (lane du côté de l'objectif + mid, 7 044) : précise **13,1 %**, estimée ou
incertaine **32,2 %**, personne au-delà de la ligne 7 s (« égal ») **54,8 %**, inconnue **0 %** (règle du 27/11 :
35,4 % d'inconnues).

**D. Morts** (les deux équipes, 28 754 morts) : ancienne règle **44,2 % isolées** ; nouvelle règle **3,4 % isolées**,
53,4 % dans un fight, 23,5 % allié proche, 19,7 % indéterminées. **38,3 %** des anciennes « isolées » étaient des fins de
fight. Les indéterminées sont surtout des morts loin de tout le monde mais au milieu d'une minute (rayon de l'allié qui
déborde 3 000) : elles sont montrées à part, jamais comptées isolées. Si l'utilisateur trouve « isolée » trop rare, le
levier est une classe « probablement isolée » (aucun allié à moins de 3 000 sur la meilleure estimation), à décider.

### 6.1 La vraie session après correction (01/12, 3 parties)

- **Préparation objectifs** : 24 lignes ; prio de la lane du côté de l'objectif : nous 2, eux 6, égal 16 ; mid : nous 8
  (7 précises ou estimées), eux 2, égal 14 ; **plus aucune « inconnue »** (26 avant). Wards : « — » sur chaque ligne,
  vision de fin de partie à la place (wards posées 79 / 77 / 72 par partie, pinks 23 / 24 / 25).
- **Conversion fight** : 12 fights gagnés, 7 convertis (5 par un objectif, 2 par un camp adverse) ; plaques « — ».
- **Morts** : 84 ; isolées **4** (ancienne règle : 31), dans un fight 54, allié proche 17, indéterminées 9. Session
  du 30/11 : 53 morts, isolées 1 (ancienne règle : 20).

### 6.2 Constats hors périmètre (à attribuer)

1. **Rôles des parties du client** : dans EUW1_8062676277, l'équipe rouge a Jax en support et Nautilus en top (le
   Nautilus a posé 48 wards) ; dans EUW1_8061943314, K'Sante et Pyke n'ont aucun rôle (deux joueurs sans rôle, la
   normalisation de `lcuCore.normalizeTeamPositions` n'en place qu'un). La prio d'une lane lit les laners par rôle :
   ces parties la lisent sur le mauvais joueur. Correction possible côté Back : le support = le joueur qui pose le plus
   de wards de son équipe, et les rôles de lane lus sur les positions des minutes 2 à 8.
2. **Minimap des enregistrements** : les 3 enregistrements du 01/12 sont « not-aligned » (erreur médiane 2 400 à 3 700
   après alignement). Lue, la minimap rendrait presque toute prio « précise » (§ 6 C).
3. **Wards des parties personnalisées** : seule la vidéo les montre (§ 1.2), décision de l'utilisateur.

## 7. Noms des champs (contrat pour le Front)

**Mise à jour des parties déjà stockées** : `OBJECTIVE_RULES_SPEC.version` passe à 6 et un résumé sans `sources` est
relu. Le desktop relit la partie depuis la timeline brute locale à l'ouverture de la session (jamais Riot) et enregistre
le résumé (RPC existante, staff ou auteur) ; le web lit ensuite ce résumé. Tant qu'aucun desktop autorisé n'a ouvert la
session, le web garde l'ancien résumé (prio et morts selon le repli).

`src/lib/teamCollectiveStatsCore.ts` :

```ts
// Préparation objectifs : une ligne par objectif (Larves ajoutées), la prio DANS la ligne
interface SetupItem {
  kind: 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'
  atSec: number
  wardsPlaced: number; wardsCleared: number
  wardsKnown: boolean            // false : la source n'a pas d'événements de ward (partie perso) → afficher « — »
  outcome: 'taken' | 'lost' | 'contested'
  prio: SetupPrio | null         // null : partie sans lecture des règles d'objectif
}
interface SetupPrio { side: LanePrio; mid: LanePrio }
interface LanePrio {
  lane: 'TOP' | 'MID' | 'BOT'
  state: 'ours' | 'theirs' | 'even' | 'unknown'
  proof: 'proven' | 'probable' | 'suggested' | null   // précis / estimé / incertain (« ≈ »)
  holder: number | null          // participantId du laner qui tient la prio
  holdSec: number | null         // durée du plus long passage au-delà de la ligne médiane
  window: [number, number]       // secondes de jeu lues
}
interface Setup { items: SetupItem[]; wardsKnown: boolean; vision: TeamVision | null }
interface TeamVision { placed: number; cleared: number; controlBought: number; score: number }  // fin de partie, notre équipe
// Session : setup.byKind[i] gagne prioSide: PrioTally, prioMid: PrioTally, wardsKnownItems: number ; setup.vision: TeamVision | null (somme)

// Conversion fight
interface FightItem {
  atSec: number; kills: number; deaths: number
  objective: ObjectiveKind | null; delaySec: number | null   // inchangés (le premier objectif)
  objectives: ObjectiveKind[]     // tous les objectifs de la fenêtre
  enemyCampsTaken: number | null
  platesTaken: number | null      // null : source sans plaques
  converted: boolean
}
interface Conversion { fightsWon: number; converted: number; byObjective: number; enemyCampsTaken: number | null; platesTaken: number | null; items: FightItem[] }
GameCollective.fightConversion: Conversion | null      // ex conversion
SessionCollective.fightConversion: { fightsWon; converted; ratePct; byObjective; enemyCampsTaken; platesTaken }

// Morts
interface DeathEvent { gameIndex; gameId: string; matchId: string; tSec; tMs: number; pid: number; player; champion; phase; zone; reason: DeathReason }
type DeathReason = 'alone' | 'fight' | 'ally-near' | 'uncertain'
interface DeathPhase { isolated; grouped; unknown; fight: number }   // fight ⊂ grouped
```

`src/lib/playerSessionStatsCore.ts` : `PlayerEvent` gagne `matchId: string`, `tMs: number` et, pour une mort,
`reason: DeathReason | null` ; `isolated` suit la nouvelle règle. `ObjectiveEvent.prio` / `prioMid` suivent la nouvelle
règle de prio (mêmes types).
