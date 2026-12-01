# Rapport du 02/12 : wards d'objectif, crossmap et duo dans la fiche, drivers de l'assistant, référence par joueur

_Session Engine, demande du Chief (DECISIONS du 02/12). Mesures en lecture seule sur une copie du cache : 488 parties
16.x avec timeline, soit 66 913 wards. Scripts : `scripts/calibrate-ward-reads.ts` et `scripts/calibrate-antigravity-crosscheck.ts`.
Rien de commité._

**En bref.**
- **Wards** : Riot ne donne **aucune position de ward**. Le lieu est donc estimé à partir de la position du poseur (une
  ward se pose à ~600 unités au plus). Entre deux relevés de minute, cette estimation se trompe de **3 700 unités en
  médiane** quand on est à 60 s des deux relevés : c'est plus que le rayon d'un périmètre (3 500). Chaque ward porte donc
  un drapeau `precise` (posée à 15 s au plus d'un relevé). Les zones des autres wards sont « probables ».
- **Ce qui sépare sur le cache** : un objectif préparé par au moins une ward de setup est pris **57,5 %** du temps,
  contre 38,5 % sans. Une ward « à l'opposé du play », en revanche, ne prédit rien : le play est perdu 51,3 % du temps.
  On la montre comme repère, jamais comme faute.
- **Crossmap** : la fiche reçoit le détail des « justifiés » par raison et des exemples avec leur timer. Le duo n'est
  plus exposé que pour un joueur bot.
- **Assistant** : « écart d'or à 10 min → moins → plus de victoires » ne vient pas d'une erreur de signe (le signe est
  bien joueur − vis-à-vis). Il vient de la régression : l'écart d'or à 10:00 et le score de lane sont tirés des mêmes
  écarts, si bien que le coefficient partiel peut s'inverser. Direction et chiffre viennent maintenant des parties du
  joueur (« en ta faveur : 64 % de victoires, sinon 41 % »). La liste « plus grandes évolutions » passe à 3 éléments.
- **Référence par joueur** : chaque PC construit sa propre référence à partir des lobbies SoloQ de son cache, sans
  aucune requête Riot. Au-dessous de 100 parties, c'est la table figée de l'app qui sert, avec le libellé « échantillon
  Ascend ».

## 1. Wards avant un objectif

### 1.1 Ce que la donnée permet

`WARD_PLACED` ne contient que le poseur, l'heure et le type de ward. Le lieu est estimé par la position du poseur à cet
instant (le parcours du ledger entre les relevés de minute et les événements datés).

Test sur les relevés connus : on compare la position réelle à une minute à la droite tracée entre la minute d'avant et
celle d'après, soit le pire cas, à 60 s de chaque relevé. L'écart est de **3 714 unités en médiane** (p75 5 796, p90
7 819). Une ward posée près d'un relevé est bien placée ; une ward posée au milieu de la minute ne l'est pas. D'où le
drapeau `precise` (≤ 15 s d'un relevé), et les chiffres « probables » pour les autres. Le test unitaire le montre : à
8:50, la position estimée penche déjà vers celle de 9:00.

**Impossible à lire** :
- la visibilité des ennemis : Riot ne donne pas le brouillard. L'exception « sauf si toute l'équipe adverse est
  visible » ne peut donc pas s'appliquer ;
- les bushes et les emplacements précis de la carte envoyée par l'utilisateur, plus fins que l'erreur de position.

Les zones restent des **périmètres** :
- l'**Atakhan n'existe plus en 2026** (notes 26.1) : il n'y a que deux périmètres, Dragon et Baron (le second couvre
  Herald et Grubs) ;
- chaque périmètre fait 3 500 unités autour de la fosse, rivière, bushes de rivière et entrées de jungle proches compris.

### 1.1 bis Zones tirées de la carte de l'utilisateur (ajout du 02/12)

La carte des emplacements de ward (803 × 799 px), transmise par le Chief, est convertie en coordonnées de jeu dans
`src/lib/microReview/wardSpots.ts` :
- x = px / 803 × 14 870 et y = (799 − py) / 799 × 14 980 ;
- vérification : la fosse du Baron tombe à moins de 400 unités d'un disque de son groupe, celle du Dragon à moins de
  1 200 (test).

Les 28 disques se répartissent ainsi :
- **16 « fosse et bushes »** : les disques bleus à point vert, 8 autour de chaque fosse ;
- **12 « entrées de jungle »** : les disques rouges, rattachés chacun à l'objectif de sa moitié de carte.

Une ward compte sur un emplacement quand son lieu estimé est à 1 470 unités au plus de son centre (vision d'un disque
≈ 910, plus la portée de pose ≈ 600). Les disques couvrent l'essentiel de la rivière et des jungles. Résultat sur le
cache : Dragon 48,4 %, Baron 29,1 %, ailleurs 22,5 %. Les wards de setup font 15,9 % des wards. Un objectif préparé est
pris **55,6 %** du temps, contre 37,7 % sans. Les deux périmètres de 3 500 unités sont remplacés.

### 1.2 Règles codées (`src/lib/microReview/wardReads.ts`, chiffres seulement)

| Lecture | Règle |
|---|---|
| Zone | sur un emplacement de la carte de l'utilisateur côté Dragon ou côté Baron / Herald / Grubs (fosse et bushes, ou entrée de jungle : `spot`), ou ailleurs |
| Offensive / défensive | dans la moitié adverse : offensive ; dans sa moitié : défensive ; dans la rivière, selon l'état de la partie : **l'or d'abord** (devant à ≥ 1 000 g d'équipe ; ou à ≥ 500 g avec ≥ 3 kills d'avance). Un KDA haut avec un or égal ne compte pas comme « devant » |
| Deep ward | dans une jungle (hors lanes) : celle de l'adversaire = offensive, la sienne = défensive, pour les deux équipes et tout type de ward |
| Setup | dans le périmètre d'un objectif, posée dans les 60 s avant sa prise (l'objectif a donc été joué) |
| Mauvaise ward | dans la moitié de carte opposée au play des 60 s suivantes (objectif pris, tour tombée, fight d'au moins 3 kills), sauf si le poseur reste de ce côté pendant le play. Ce n'est pas une preuve que son play était bon |

### 1.3 Ce que donne le cache

| Mesure | Valeur |
|---|---|
| Wards par partie (deux équipes) | 137 |
| Zones | Dragon 34,2 %, Baron 22,2 %, ailleurs 43,6 % |
| Offensive / défensive / neutre | 25,4 % / 67,7 % / 6,8 % ; deep offensive 10,0 %, deep défensive 27,8 % |
| Wards de setup | 12,7 % des wards |
| Objectif avec au moins une ward de setup de l'équipe | pris **57,5 %** (n = 1 622), contre 38,5 % sans (n = 814). Le sens est en partie inversé : l'équipe qui va le prendre est déjà là |
| Wards « à l'opposé du play » | 4,0 %, soit 5,4 par partie ; le play qui suit est perdu **51,3 %** du temps, donc **aucun signal** |

## 2. Fiche de session : prio, crossmap et duo

Le Front sépare les trois sections. Côté données (`RuleCounts`, `objectiveRuleFigures.ts`) :
- `crossmap.justifiedBy` : les « justifiés », par raison :
  - `outnumbered` : nous étions moins nombreux ;
  - `jungle-out` : notre jungler mort ;
  - `jungle-away` : notre jungler de l'autre côté ;
  - `garbage` : partie jouée d'avance.
- `crossmap.examples` : jusqu'à 2 exemples par verdict, avec `gameId`, `atSec` (le timer), l'objectif, la raison et
  l'or pris de l'autre côté face à la valeur de l'objectif ;
- `duoApplies` : vrai seulement pour un ADC ou un support, ou pour un chiffre d'équipe.

Les définitions à afficher en une ligne sont dans le contrat.

## 3. Drivers de l'assistant

Le signe de l'écart est juste (`lanePhaseAnalyzer` : joueur − vis-à-vis). L'inversion vient du modèle à plusieurs
variables : `goldDiff10` et `laneScore` sont construits sur les mêmes écarts de lane, et leurs coefficients partiels se
partagent l'effet, avec parfois un signe négatif pour l'un des deux.

**Corrigé** (`electron/main/assistant/regression.ts`) :
- le classement reste celui du modèle ;
- la direction et le chiffre viennent d'une coupe des parties du joueur :
  - pour un écart d'or, coupe à 0 (« en ta faveur » ou non) ;
  - pour les autres mesures, coupe à la médiane ;
- `confounded` marque un driver dont le signe du modèle contredit la coupe.

Nouveaux libellés :
- « en ta faveur : {fav} % de victoires, sinon {other} % » ;
- « au-dessus de {value} : … » ;
- « jusqu'à {value} : … ».

« Plus grandes évolutions » : 3 éléments au lieu de 5.

## 4. Référence « joueurs de ton niveau » par joueur

`rankReference.json` vient des lobbies du cache du développeur : pour tout autre joueur, « joueurs de ton niveau »
était faux. Désormais :
- `electron/main/localRankReference.ts` construit la référence sur le PC du joueur, à partir des parties classées solo
  de la saison de **son** cache (les 10 joueurs de chaque lobby) ;
- les métriques et les quantiles sont ceux du script (`gameSamples`, `ReferenceBuilder`) ;
- **zéro requête Riot** ;
- **incrémental** : chaque partie est échantillonnée une fois, dans une table locale dérivée `RankRefSample` jamais
  synchronisée. La première construction lit le cache en tâche de fond, partie après partie, sans bloquer l'app.
  Ensuite, seules les nouvelles parties sont lues, puis les quantiles sont recalculés (quelques millisecondes) ;
- **seuil** : 100 parties de la saison. En dessous, c'est la table figée de l'app, avec le libellé « échantillon Ascend
  (Émeraude-Diamant) », plus jamais « joueurs de ton niveau ».

## 5. Questions pour l'utilisateur

1. **Wards « à l'opposé du play »** : sans signal sur le cache (51 %). Faut-il les montrer comme simple repère, ou les
   retirer de la fiche ? **Recommandation : repère seulement**, avec le timer et le play.
2. ~~Carte des emplacements de ward~~ : **appliquée le 02/12** (§ 1.1 bis). Pour mémoire : : l'erreur de position (médiane de 3 700 unités au pire, au milieu d'une minute)
   est plus grande qu'un bush. La carte n'apporterait de la précision que sur les wards `precise`. Faut-il l'utiliser
   pour elles seules ? **Recommandation : non pour l'instant**, les périmètres suffisent.
