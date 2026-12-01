# Rapport du 02/12 : précision des positions (wards, prio, crossmap)

_Session Engine, demande du Chief. Verdict de l'utilisateur : « 3 700 unités d'erreur c'est beaucoup trop ». Mesures en
lecture seule sur une copie du cache : 483 parties 16.x avec timeline. Scripts : `scripts/calibrate-position-precision.ts`,
`scripts/calibrate-prio-crossmap.ts` et `scripts/calibrate-ward-reads.ts` (`--old` rejoue l'ancienne lecture). Rien de
commité._

**En bref.**
- L'ancienne lecture interpolait **déjà** entre les deux relevés de minute (et non au plus proche). Les 3 700 unités
  sont l'erreur de cette ligne droite au milieu de la minute. Le point 1 de la demande était donc fait. Le gain vient
  des points 2 et 3.
- **Ancres** : chaque événement de la timeline qui prouve un lieu borne la marche. Quand l'ancre est proche, l'erreur
  baisse nettement :
  - au moment d'un fight (vérité : la position exacte d'un multikill), **1 715 → 774 unités** en médiane ;
  - au pire cas, à 60 s de chaque relevé, **3 629 → 2 393** ;
  - mais au milieu d'une minute calme, sans ancre proche, l'erreur reste de 3 500 à 4 500 unités : la timeline ne
    contient rien de plus.
- **Rayon de confiance** : chaque position porte désormais le sien. Il est tenu 9 fois sur 10 sur le cache, et une
  lecture incertaine ne décide plus rien :

  | Lectures | Avant (relevés seuls) | Après (toutes les ancres) |
  |---|---|---|
  | Wards, rayon ≤ 1 470 / ≤ 3 700 | 14,6 % / 38,2 % | 14,0 % / 41,7 % |
  | Fenêtres de prio, rayon ≤ 1 470 / ≤ 3 700 | 8,1 % / 31,2 % | 11,3 % / 40,2 % |

  Pour les wards, le score « avant » est trop flatteur : la ligne droite ignore les recalls. Son rayon « ≤ 1 470 » ne
  tient que 81 à 87 % du temps, contre 89 à 91 % pour la nouvelle lecture.
- **Conséquence honnête** : environ 58 % des wards et environ 60 % des positions de prio ne peuvent être placées à la
  zone près à partir de la timeline. **La prio devient plus juste**, mais « inconnue » passe de 7,9 % à 33,2 % :
  - prio prouvée et concordante : 70,5 → 72,6 % d'objectifs pris ;
  - signal P2 : 63,2 → 72,6 % ;
  - signal P3 : 61,0 → 66,3 %.
- **Crossmap** : prouver que personne n'était à l'objectif n'est possible que pour 18 objectifs sur 3 463. Le verdict est
  donc conservé et marqué « probable » quand les positions ne tranchent pas (1 149 verdicts), jamais présenté comme sûr.
- **Enregistrements (point 4)** : lire la minimap des vidéos Ascend donnerait la position de nos 5 joueurs à environ
  150 unités près, chaque seconde, pour les parties enregistrées. C'est la seule voie vers la précision demandée
  (§ 5). Estimation : 5 à 7 jours, 0 €, tout en local.

## 1. Ce qui était lu avant

`ledgerCore.posAt` traçait la droite entre le relevé de minute d'avant et celui d'après. La mort (lieu exact) et la
réapparition à la fontaine servaient de bornes. Deux défauts :
- aucun autre événement n'était utilisé ;
- aucune incertitude n'était donnée : une position à 30 s de tout relevé valait autant qu'un relevé.

Le test de référence retire un relevé et le ré-estime depuis ses voisins, donc à 60 s de chacun : **3 629 unités en
médiane** (p90 7 742) sur cette copie, soit les « 3 700 » du rapport des wards.

## 2. Les ancres (`src/lib/microReview/positionTrack.ts`)

Le rayon d'une ancre est la distance p90 entre le lieu de l'événement et la position du joueur au relevé, pour les
événements situés à 1,5 s au plus d'un relevé.

| Ancre | Qui | Rayon (p90) | Nombre sur le cache |
|---|---|---|---|
| Relevé de minute | chaque joueur vivant | 0 | 128 500 |
| `CHAMPION_KILL` | victime (lieu exact, fin de la vie) | 300 | 28 058 |
| | tueur | 1 100 | 27 989 |
| | chaque assistant | 2 000 | 39 083 |
| `CHAMPION_SPECIAL_KILL` (first blood, multikill) | tueur : le lieu est **sa** position (médiane 97) | 320 | 4 187 |
| `ELITE_MONSTER_KILL` | tueur / assistants | 600 / 1 700 | 4 279 / 6 507 |
| `BUILDING_KILL` | tueur / assistants | 950 / 1 250 | 5 953 / 5 719 |
| `TURRET_PLATE_DESTROYED` | tueur | 950 | 17 423 |
| Achat, vente ou annulation, vivant | à la boutique, près de la fontaine | 1 500 | 82 955 |
| Réapparition | fontaine | 600 | 28 058 |

**Écartés après mesure** :
- `SKILL_LEVEL_UP`, `LEVEL_UP` et `ITEM_DESTROYED` (potions) arrivent n'importe où sur la carte (médiane de 9 à 10 km de la
  fontaine) : ils ne prouvent aucun lieu ;
- un achat fait mort ne dit rien de la marche, il est ignoré jusqu'à 2 s après la réapparition ;
- au relevé qui précède un achat, 10 % des joueurs semblent loin de la boutique : c'est le recall. Le relevé est pris
  pendant la canalisation et l'achat suit l'arrivée. D'où la règle du recall ci-dessous.

**Lecture à l'instant t** (`estimateFromAnchors`) :
1. De chaque côté de t, on prend l'ancre la plus serrée : son rayon, plus la distance faisable depuis à 480 unités/s.
   Un relevé à 20 s peut ainsi battre un assistant à 2 s. Aucun disque ne traverse une mort.
2. La position est la moyenne des deux centres, pondérée par le rayon de l'autre. Avec deux relevés, c'est la ligne
   droite d'avant.
3. Le pire cas est le point de l'intersection des deux disques le plus éloigné de cette position. Si les disques ne se
   touchent pas, il y a eu un saut (recall, téléport) et le cercle couvre les deux.
4. **Recall** : un achat à plus de 4 000 unités du dernier lieu connu signifie un recall entre les deux. Le joueur est
   soit encore dehors (en marche ou en canalisation), soit déjà rentré. La position est le dernier lieu connu, sauf
   dans les 3 s qui précèdent l'achat ; le rayon couvre les deux.
5. **Rayon de confiance = 0,6 × le pire cas.**
   - Calibration (holdout) : tenu 94,5 % du temps, et 89 à 91 % pour les positions qu'il classe sous 1 470.
   - Avec 0,5, il ne tient plus que 84 à 87 % pour ces positions.
   - `POSITION_SPEC.confidence` porte cette valeur.

`LedgerTrack.posInfoAt(id, ms)` renvoie `{ pos, radius, bound, kind, gapSec }`. `posAt` en est la position, avec la
ligne droite en secours. Tous les ledgers (roams, ganks, gravité, moments de partie, prio, wards) passent donc par les
ancres.

## 3. Mesures avant / après

### 3.1 Erreur de position

| Test | Avant | Après |
|---|---|---|
| Relevé retiré, à 60 s de chaque voisin (n = 120 695) : médiane / p90 | 3 629 / 7 742 | **2 393** / 6 878 |
| Erreur ≤ 1 470 / ≤ 3 700 | 22,8 % / 50,8 % | 34,7 % / 64,6 % |
| Position d'un multikill, milieu de minute (n = 4 096) : médiane / p90 | 1 715 / 4 981 | **774** / 1 978 |
| Erreur ≤ 1 470 / ≤ 3 700 | 44,6 % / 79,9 % | 81,5 % / 98,0 % |

La seconde mesure favorise les fights : les autres kills du fight y servent d'ancres. Elle vaut pour la prio et pour
les objectifs disputés, pas pour une ward posée dans une minute calme. L'erreur dépend surtout de la distance à l'ancre
la plus proche :

| Ancre la plus proche | Erreur médiane (après) |
|---|---|
| 0 à 2 s | 496 |
| 2 à 5 s | 1 001 |
| 5 à 10 s | 1 745 |
| 10 à 20 s | 2 863 |
| 20 à 40 s | 4 463 |

Rester au même endroit d'un relevé à l'autre ne prouve rien : un écart de moins de 1 000 entre les deux relevés laisse
encore 10 900 d'erreur au p90, à cause d'un recall entre les deux.

### 3.2 Wards (`wardReads`, v2)

| | Avant | Après |
|---|---|---|
| Lisibles à l'emplacement (rayon ≤ 1 470) / à la zone (≤ 3 700) / incertaines | « précises » : posées à 15 s d'un relevé | **14,0 % / 27,7 % / 58,3 %** |
| Zones | Dragon 48,3, Baron 29,1, ailleurs 22,6 % | Dragon 21,5, Baron 13,7, ailleurs 6,6, **incertaines 58,3 %** |
| Wards de setup | 15,9 % | 8,3 % (sur les wards lisibles seulement) |
| Objectif avec ward de setup, pris | 55,6 % (n = 1 813), contre 37,5 % sans | **58,5 %** (n = 1 268), contre 42,8 % sans |
| Wards « à l'opposé du play » | 4,0 %, play perdu 51,4 % | 1,7 %, play perdu **40,1 %** |

Avec des positions sûres, une ward « à l'opposé du play » va même plutôt avec un play **gagné**. La recommandation
du rapport précédent est confirmée : c'est un repère, jamais une faute.

### 3.3 Prio, contestation et crossmap (`objectiveRules` v5)

Règle (`nearAt`, `zoneAt`, `activeZone`) :
- une position ne compte « dedans » que si elle tombe dans la zone **et** que son rayon est au plus la taille de cette
  zone (1 470 au minimum) ;
- elle ne compte « dehors » que si son rayon de confiance la laisse dehors ;
- sinon elle ne prouve rien.

Une lane, une moitié de carte ou la base se lisent à la zone (rayon ≤ 3 700).

| Prio avant 20:00 | Avant | Après |
|---|---|---|
| Lane du côté de l'objectif « inconnue » | 7,9 % | **33,2 %** (cible 25 %) |
| Prio prouvée et concordante : la side prend l'objectif | 70,5 % (n = 772) | **72,6 %** (n = 614) |
| Prouvée + probable + suggérée, concordantes | 67,6 % | 71,4 % |
| Signal P2 (vis-à-vis absent) | 63,2 % (n = 652) | **72,6 %** (n = 270) |
| Signal P3 (à la tour adverse) | 61,0 % (n = 200) | 66,3 % (n = 166) |
| « Jungler de l'autre côté » | 922 | 360 |

| Objectifs pris par eux (3 463) | Avant | Après |
|---|---|---|
| Contestés (sûr) | 2 345 | 1 923 |
| Non contestés (sûr) | 1 118 | **18** |
| Positions qui ne tranchent pas | 0 | 1 522, dont 373 probablement contestés et 1 149 probablement non contestés |
| Verdicts crossmap | 1 118, tous présentés comme sûrs | 1 167 : 18 sûrs, **1 149 « probables »** |

**Choix fait, à valider** :
- sans verdict « probable », la crossmap disparaîtrait de la fiche ;
- chaque verdict porte donc `sure` et la fiche compte les probables ;
- `contested` vaut `null` quand les positions ne tranchent pas, et `contestedProbable` dit ce que donnent les
  meilleures estimations.

Lectures de position derrière les objectifs : 14,9 % précises à l'emplacement, 44,1 % à la zone. Chaque objectif
porte `positions { reads, spot, zone }`.

**Non touchés, à planifier** :
- la lecture late game (`botlaneLate`, `topLate`), les win conditions et le duo utilisent la meilleure estimation, mais
  pas encore le rayon. Le duo voit déjà ses positions bouger : 889 → 1 640 avancées de l'ADC sans support, mortes
  dans 31,5 → 18,9 % des cas ;
- le Labo des erreurs (`anomalyDetector.posAt`) garde l'ancienne droite. L'essai a cassé 2 tests de seuil exact, et
  changer les erreurs détectées touche les analyses stockées. C'est un chantier à part, avec la session qui suit le
  Labo.

## 4. Fiche de session : combien de lectures sont « précises »

- **Wards** (`WardFigures`) :
  - `byPrecision { spot, zone, uncertain }` ;
  - `precise` = lisibles à l'emplacement ;
  - `byZone.uncertain` et `stance.uncertain` ;
  - `WardRead.radius` et `WardRead.precision`.
  - Une ward incertaine n'a ni zone, ni côté, ni setup, ni « mauvaise ward ».
- **Objectifs** (`RuleCounts`) :
  - `positions { reads, spot, zone }` ;
  - `crossmap.uncertain` : objectifs que les positions ne tranchent pas ;
  - `crossmap.probable` : verdicts lus sur des positions probables.

Texte proposé : « 14 % des wards placées à l'emplacement près, 42 % à la zone près ; les autres sont trop loin de tout
repère de la timeline. »

## 5. Option : lire la minimap des enregistrements

Ascend enregistre les parties de l'utilisateur. La vidéo est en H.264, à 30 i/s, en 720p, 1080p ou 1440p
(`recorder.ts`).

| Critère | Estimation |
|---|---|
| Précision | Minimap d'environ 280 px à l'échelle par défaut en 1080p, pour 14 870 unités : 53 unités par pixel. Centre d'icône à ±2 px, soit **100 à 150 unités**, chaque seconde. Nos 5 joueurs sont toujours visibles ; les ennemis seulement quand ils sont vus, et c'est une vraie information. Icônes empilées dans un fight : la timeline couvre déjà ces moments par ses ancres |
| Méthode | Après la partie, en tâche de fond. ffmpeg décode à 1 i/s, rogné sur la minimap. La minimap est repérée une fois par vidéo (bord, côté gauche ou droit, échelle du HUD). Filtre couleur des anneaux (bleu / rouge), puis comparaison des seules taches candidates aux 10 icônes de la partie (Data Dragon, déjà en cache). Recalage temporel par le chrono de partie et les kills |
| Coût CPU | Le décodage domine : 1 à 3 min de CPU pour 30 min de jeu (moins avec le décodage matériel). La comparaison prend environ 20 ms par image, moins d'une minute par partie. 0 € |
| Effort | 5 à 7 jours : repérage de la minimap selon le HUD, comparaison aux icônes, recalage, tests sur environ 20 vidéos. Plus 1 jour de branchement dans `posInfoAt` comme ancre de rayon 150 |
| Vie privée | Tout reste local : la vidéo ne quitte pas le PC. Seules des positions dérivées sont stockées, comme les parties du cache. Rien de nouveau n'est envoyé |
| Limites | Parties enregistrées seulement : pas les parties anciennes, ni celles des coéquipiers. Mode daltonien (couleurs d'anneau), minimap masquée par un overlay, skins à icône de minimap propre (à vérifier), échelle de minimap très petite |

**Recommandation : la faire.** Pour les parties enregistrées, c'est la seule source qui atteint la précision demandée.
Les ancres de la timeline restent pour tout le reste : parties non enregistrées, ennemis hors vision, lobbies de
référence.

## 6. Questions pour l'utilisateur

1. **Crossmap « probable »** :
   - garder le verdict sur les positions probables en l'étiquetant (1 149 objectifs) ;
   - ou ne montrer que les verdicts sûrs (18) jusqu'à la lecture des vidéos.

   **Recommandation : l'étiqueter**, avec le nombre de probables affiché.
2. **Prio « inconnue » à 33 %** (cible 25 %) : la prio est plus juste mais lit moins d'objectifs. Faut-il garder cette
   rigueur ? **Recommandation : oui** ; la minimap la fera baisser pour les parties enregistrées.
3. **Lecture de la minimap** (§ 5) : la lancer comme chantier, 5 à 7 jours ? **Recommandation : oui**, avant les tags
   de prio.

## 7. Audit de toutes les estimations du moteur (ajout du 02/12)

Demande de l'utilisateur : « réduis au maximum possible les marges d'erreurs de ce type dans l'engine ». Script :
`scripts/calibrate-engine-estimates.ts` (`--old` rejoue les anciennes positions). Même copie du cache, 483 parties 16.x.

### 7.1 Tableau

| Mesure | Source d'erreur avant | Taille mesurée | Correction faite (données déjà là) | Erreur restante | Pour aller plus loin |
|---|---|---|---|---|---|
| **Positions** (wards, prio, contestation, crossmap, ganks, roams, morts isolées) | Droite entre deux relevés de minute | 3 629 au pire cas, 1 715 en fight (médianes) | Ancres de la timeline + rayon de confiance (§ 2), lectures à trois états | 2 393 au pire cas, 774 en fight ; une minute calme reste à 3 500-4 500, donc « incertain » | Minimap des vidéos (§ 5), ~150 unités |
| **Niveau à un instant** (timer de réapparition, donc « mort / vivant » partout ; écart de niveaux du jungler) | Relevé d'avant, jusqu'à 60 s de retard | Faux pour **23,4 %** des morts, timer décalé de 3 s (p50) à 5 s (p90) | Événements `LEVEL_UP` : niveau exact (`timelineState.levelAt`), branché dans le ledger et dans le Labo (`anomalyDetector`, réapparition seulement) | 0 | — |
| **Table des timers de réapparition** (question ouverte du 30/11) | Table du wiki contre les notes 26.1 | 1,4 % des relevés pris pendant une mort calculée montrent le joueur déjà ailleurs (p90 9 s d'avance) | Mesure seulement : la table actuelle tient sur 16.x | 1,4 % | Vidéo, pour les cas restants |
| **Or et XP à un instant** (écart de side lane, avance du jungler, coût d'un objectif cédé, état d'équipe des wards) | Relevé d'avant | Par joueur, à 60 s d'un relevé : or p50 341 (p90 739), XP p50 478 | Droite entre les deux relevés + prime exacte de chaque kill (`bounty` + `shutdownBounty`) au moment du kill (`timelineState.goldAt`, `xpAt`) | Or p50 **56** (p90 170), XP p50 127 | Or des assists et des plaques (non donné par événement) |
| **Qui est devant** (±1 000 g d'équipe, posture des wards de rivière) | Relevé d'avant, sans marge | Faux dans **15,2 %** des cas à 60 s d'un relevé | Écart à l'instant + marge p90 (780 × √(τ/30)) ; dans la marge : « incertain » (`teamCall`) | Ligne seule : 11,7 % faux ; avec la marge, le doute est **dit** (19,2 % des wards) au lieu d'être tranché | — |
| **Gravité** (chute de l'écart d'équipe après un objectif cédé) | Depuis la minute d'avant l'objectif | Incluait jusqu'à 60 s d'avant | Depuis la prise elle-même (`teamGapAt`) ; `TIER_VERSION` 4 | Celle de l'or | — |
| **Morts « isolées »** (win conditions : seul, loin de la win con) | Alliés à 2 500 sur la droite entre relevés | Toutes tranchées | Trois états : « pas seul » si un allié est sûrement là, « seul » s'ils sont tous sûrement loin, sinon `uncertain` | 50,6 % incertaines. Le tag « mort loin de la win con » passe de 14,7 % à 2,7 % des morts lues | Minimap |
| **Roams et ganks** | Échantillons de position à 5 s | — | `confidence` par entrée : un kill hors lane le prouve ; sinon la part d'échantillons précis | Roams : 20 % précis, 37 % estimés, 43 % incertains. Ganks : 57 % / 14 % / 29 % | Minimap |
| **Prio, contestation, crossmap** | Positions (§ 3.3) | — | § 3.3 | § 3.3 | Minimap |
| **Moments datés** (wards de setup, crossmap, vision avant objectif, CS@10/@15, écarts @10/@15) | Aucune : temps des événements exacts, relevés pris à la minute pile | ~0,3 s | — | Précis | — |
| **P(victoire) « avant l'action »** (garbage time) | Relevé d'avant, **voulu** : l'état avant l'action ne doit pas contenir l'or de l'action | Jusqu'à 60 s | Gardé tel quel | Estimé | — |
| **Fenêtre de prio** (heure des vagues) | Grille du wiki, ±5 s (déjà dit au 27/11) | ±5 s | — | Estimé | Vidéo |
| **Rôles** | `teamPosition` de Riot | Jamais vide ; Smite = jungle dans 100 % des cas ; **1** échange de lanes en 966 équipes. Les 8,6 % de « laners hors de leur lane » sont des supports qui wardent | Aucune nécessaire | Précis | — |
| **Référence par joueur** (percentiles) | Taille de l'échantillon | Erreur d'un percentile ≈ 50/√n points : table figée n ≥ 407 par rôle (±2,5) ; référence locale à 100 parties ≈ 200 par rôle (±3,5) | Drapeau par métrique (`referenceConfidence`) : précis ≤ 2,5 pts (n ≥ 400), estimé ≤ 5 (n ≥ 100), incertain en dessous ; et `sampleConfidence(parties)` pour la moyenne du joueur (5 / 15 parties) | — | Plus de parties en cache |

### 7.2 Drapeau « précis / estimé / incertain »

Un seul type, `ConfidenceFlag = 'precise' | 'estimated' | 'uncertain'` (`positionTrack.ts`) :
- position : `confidenceOfPrecision(spot | zone | uncertain)` ;
- roam et gank : `RoamEntry.confidence`, `GankEntry.confidence` ;
- référence : `referenceConfidence(ref)` / `referenceConfidenceOf(table, role, metric)` → `{ flag, n, errorPts }` ;
  moyenne du joueur : `sampleConfidence(games)` ;
- état d'équipe : `TeamCall` avec `uncertain` ;
- morts autour des win conditions : `kind: 'uncertain'`, jamais de tag.

Règle commune : quand l'erreur dépasse ce que la décision demande, la lecture est **incertaine** et ne produit ni
classement ni tag.

### 7.3 Ce qui reste

- Le Labo des erreurs (`anomalyDetector`) lit le niveau exact pour la réapparition, mais ses positions restent sur la
  droite (essai du 02/12 : 2 tests de seuil cassés, et les erreurs stockées changeraient). Chantier avec la session
  du Labo.
- La lecture late game (`botlaneLate`, `topLate`) et le duo utilisent la meilleure estimation de position, sans le
  rayon.
- La minimap des enregistrements (§ 5) est la seule voie pour les positions au milieu d'une minute calme, donc pour
  les 43 à 58 % de lectures incertaines.

## 8. Lecture de la minimap des enregistrements (lancée le 02/12, « Oui, lance-la »)

Code : `electron/main/minimap/` (`minimapCore.ts` pur et testé, `minimapRead.ts`, `ffmpegFrames.ts`, `minimapWorker.ts`,
`minimapReader.ts`, `minimapStore.ts`, `minimapIcons.ts`). Validation : `scripts/minimap-validate.ts` (lit les vidéos,
lecture seule) et `scripts/minimap-evaluate.ts` (hors ligne, sur les lectures brutes). **17 enregistrements de
l'utilisateur** (`D:\Nexusmind\records`, 16 MP4 + 1 WebM), base en copie.

### 8.1 Méthode

1. **Repérage de la minimap** :
   - une image toutes les 6 s sur 6 minutes, normalisée à 1 080 lignes ;
   - le grand carré statique d'un coin bas (la vue de jeu bouge, la minimap non ; une boutique ouverte ou un écran de
     mort ne couvre qu'une partie des images) ;
   - les deux coins sont essayés.
2. **Fond et candidats** :
   - médiane par pixel des images, rafraîchie chaque minute sur les 2 dernières ;
   - ce qui s'en écarte (icônes, sbires, pings, brouillard) donne les candidats.
3. **Identité** :
   - corrélation normalisée des 10 icônes de la partie (Data Dragon, téléchargées une fois dans
     `<userData>/minimap-icons/<version>/`) sur le disque intérieur ;
   - l'anneau de couleur est ignoré, donc le mode daltonien est sans effet ;
   - taille d'icône choisie sur une minute de jeu ;
   - une place par champion, deux champions jamais au même endroit.
4. **Nettoyage** : les lectures d'un champion forment des chaînes (≤ 3 s d'écart, distance marchable). Une chaîne sans
   aucune lecture ≥ 0,80 est un sosie (une structure, des icônes empilées) et elle est retirée.
5. **Alignement** :
   - le décalage vidéo → horloge de jeu et la transformation pixel → carte sont ajustés ensemble sur les relevés de
     minute de la timeline (exacts) ;
   - premier essai : l'heure du fichier comparée au début de la partie, puis une recherche à ±40 s.
6. **Moteur** :
   - chaque lecture devient une ancre `minimap` de `positionTrack` ;
   - rayon selon le score : ≥ 0,85 → 500, ≥ 0,70 → 1 000, sinon 2 300 (p90 mesurés) ;
   - wards, prio, contestation, crossmap, roams, ganks et morts isolées les prennent automatiquement, avec leurs
     drapeaux.

### 8.2 Résultats (17 parties)

| Mesure | Valeur |
|---|---|
| Parties lues | **17 / 17** (le WebM sans durée dans son en-tête est géré) |
| Minimap trouvée | 17 / 17, coin bas droit, 332 px en 1080p (48-49 unités par pixel) |
| Décalage retrouvé | toujours à 1-3 s du premier essai, sauf 3 parties à −10 s (corrigées) ; médiane aux relevés après alignement 56 à 324 unités (médiane des parties ≈ 110) |
| **Précision** contre les positions exactes jamais utilisées pour l'alignement (victimes, auteurs de multikill, tueurs de monstres épiques ; 373 points) | **p50 199, p75 346, p90 624, p95 1 136 unités** |
| Par score : 85-100 / 70-84 / < 70 | p90 ≈ 500 / 600-1 750 / 2 330 |
| Couverture (secondes avec une lecture) | alliés 53 %, ennemis 22 % (vus seulement quand ils sont visibles) |
| Durée d'une lecture (≈ 35 min de jeu, cette machine, décodage matériel) | 96 à 157 s, en arrière-plan |

| Lectures de ces parties | Timeline seule : ≤ 1 470 / ≤ 3 700 | Avec la minimap |
|---|---|---|
| Wards (poseur au moment de la pose) | 14,5 % / 42,5 % | **60,6 % / 81,4 %** |
| Positions des fenêtres de prio | 11,7 % / 45,0 % | **60,2 % / 83,8 %** |

### 8.3 Fonctionnement dans l'app

- **Après la partie** : toutes les 5 min, s'il n'y a pas de partie en cours, une seule lecture à la fois tourne dans un
  worker thread, avec ffmpeg en priorité basse et le décodage matériel s'il existe.
  - Une partie qui démarre arrête la lecture à la seconde (contrôle toutes les 2 s et entre deux images) ; elle reprend
    plus tard depuis le début.
  - Seuls les enregistrements faits depuis la première mise en route sont lus d'eux-mêmes.
- **Rattrapage** : `window.api.minimapBackfill()` (bouton à faire côté Front) lit les enregistrements plus anciens.
  `minimapStatus()` donne `{ read, failed, failures, pending, backfillable, backfillRequested, running }`.
- **Données** : tables locales dérivées `MinimapTrack` (positions par seconde compressées, statut, raison d'échec) et
  `MinimapMeta`, jamais synchronisées. La vidéo n'est qu'une entrée d'ffmpeg ; aucune image n'est gardée. Les
  gravités stockées de la partie sont recalculées quand sa lecture arrive.
- **Échecs** : une lecture ratée (`no-minimap`, `no-match`, `not-aligned`, `no-video`, `no-icons`, `ffmpeg-error`) est
  notée avec sa raison, puis la timeline sert comme avant. Elle n'est pas retentée pour la même version du lecteur.

### 8.4 Limites

- Couverture des alliés à 53 % : icônes empilées en fight (la timeline y a déjà ses ancres), mort, vision du joueur
  sous la caméra. Les ennemis ne sont lus que quand ils sont visibles.
- La minimap est cherchée dans les coins bas seulement : une minimap déplacée ailleurs ou masquée donne `no-minimap`.
- Le registre en mémoire garde les 200 dernières parties lues (environ 160 Ko chacune) ; les plus anciennes restent
  sur disque et reviennent à la timeline.
- Les résumés de séance d'équipe calculés sur ce PC profitent des lectures (des chiffres seulement, jamais de position
  brute) : à valider par Cyber.
- **Non testé** : l'app empaquetée (entrée `minimapWorker` ajoutée à `electron.vite.config.ts`). Les essais ont été
  faits avec les scripts, hors Electron.

### 8.5 À valider par Cyber avant commit

- **Nouveaux processus** : ffmpeg, en arguments et sans shell, la vidéo en entrée (`-i`) seulement, sortie vers un
  pipe ; un worker thread.
- **Écritures** : icônes dans `userData/minimap-icons/` seulement. Le nom de champion est validé (`^[A-Za-z0-9]{1,40}$`)
  et le fichier écrit doit être un PNG de moins de 512 Ko.
- **Réseau** : CDN public Data Dragon (déjà utilisé par l'app).
- **Base** : 2 tables locales créées à la volée.
- **IPC** : `minimap:status` et `minimap:backfill`, sans argument.

### 8.6 Suite proposée

Le décalage mesuré pourrait remplir `Recording.startOffsetSec`, aujourd'hui vide pour les 17 enregistrements. Les
repères de la timeline tomberaient alors à la seconde dans le lecteur vidéo.

### 8.7 Correctifs de la revue Cyber (`docs/audits/CYBER_MINIMAP_02-12.md`, 02/12)

- **S1, processus** :
  - chaque ffmpeg passe par `runProcess` (`ffmpegFrames.ts`), avec un délai total, un délai sans sortie, un registre et
    `killAllProcesses()` ;
  - délais : sonde 15 s ; icône 10 s ; images : 60 s sans données, ou la durée lue ÷ 4 + 120 s ;
  - un `stop` tue ffmpeg aussitôt, puis bloque tout nouveau lancement ;
  - le main garde les PID que le worker lui annonce (`PidTracker`, `minimapProcess.ts`) et tue l'arbre lui-même
    (`taskkill /T /F`) : à un `stop`, au début d'une partie (`minimapGameStarted`, appelé par `onGameStart`, plus une
    vérification toutes les 2 s), à la limite de 30 min par partie (notée en échec, pas retentée), à `before-quit` et
    à `window-all-closed`.
- **F1, chemins** : une vidéo n'est lue que si son chemin réel (liens et jonctions résolus) est dans le dossier
  d'enregistrement configuré ou dans celui par défaut. Un chemin UNC est refusé, sauf si ce dossier est lui-même sur
  le partage. Le détail d'un échec ne garde que le nom du fichier, jamais le dossier.
- **F2, entrée** : `-protocol_whitelist file`, entrée `file:<chemin>`, format imposé (`mp4`, `webm` ou `png_pipe`).
- **I1, icônes** : `-frames:v 1`.

**Vérifié** :
- 8 tests unitaires (blocage, délai total, arrêt immédiat, `killAll`, blocage après un arrêt, PID tués par le main,
  chemins avec jonction et UNC) ;
- en réel, sur un enregistrement avec le worker empaqueté par esbuild : 1 ffmpeg pendant la lecture, **0** une seconde
  après l'arrêt, **0** après `terminate`, **0** après la sortie brutale du processus ;
- deux lectures complètes (MP4 et WebM) donnent les mêmes résultats qu'avant les correctifs.

**Non vérifié** : la fermeture de l'app Electron elle-même. Le même code est appelé dans `before-quit`.
