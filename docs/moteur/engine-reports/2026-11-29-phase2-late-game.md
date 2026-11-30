# Phase 2 : organisation en late game (après 20:00)

_29/11/2026, session Engine. Go de l'utilisateur le 29/11 (« passe phase 2 »). Base : décision 3 du 27/11 (« après 20:00
les laners sont encore en lane mais l'organisation change : quêtes finies, objectifs plus lourds, botlane au mid, top /
bot selon rôle, TP et timers d'objectif, split pusher du côté opposé, tank qui ramasse les waves et revient »), Q10
(règles valables toute la partie), mid et support non exemptés, prio au climax, objectif du côté le plus avantagé.
Rapport de départ : `2026-11-27-prio-crossmap-duo.md` § 3bis. Code relu en lecture seule : `objectiveRules.ts`
(phase 1, `refSec`, `mid`, `sideLane`), `ledgerCore.ts`, `geometry.ts`. Aucun code applicatif, aucun commit._

**En bref.** Calibrage en lecture seule sur une copie du cache : **488 parties 16.x**, 430 dépassent 20:00, **827
objectifs de late game** vus de chaque équipe (Dragons 460, Barons 360, Ancestral 7 ; garbage time exclu). Trois
résultats : (1) **l'ADC seul en sidelane** avant un objectif est rare (2,9 %) mais lourd : l'objectif n'est pris que
37,5 % du temps (51,5 % sinon) ; (2) **le top seul, ni à l'objectif ni en split avec pression**, est fréquent (27 %) et
coûte ~15 points d'objectifs, que l'équipe soit devant ou derrière ; (3) **la règle du tank** ne sort aucun signal
(8 cas). La prio du mid reste utile après 20:00 (objectif pris 60 % avec la prio prouvée, 43,6 % sans). Proposé :
2 tags actifs après relecture vidéo, 1 tag en chiffres seulement, la règle du tank fusionnée dans celle du top. 6
questions (§ 7).

Sortie complète et script (à porter par le Back dans `scripts/calibrate-late-game.ts`) dans le dossier de notes du
Chief : `calibration-late-game-29-11.txt`, `engine-calib-late-game-29-11.ts`.

## 1. Le socle

**Objectifs lus** : Baron, Dragon, Ancestral dont l'heure de référence est ≥ 20:00, hors garbage time
(`winProbability` < 0,18 ou > 0,85 à cette heure ; la décision du 28/11 fixe le garbage time « pas avant 20:00 », ce qui
ne change rien ici).

**Heure de référence corrigée pour le late game** : la phase 1 met souvent la référence du Baron à **20:00** alors qu'il
est pris à 25:00 ou 30:00 (quelqu'un passe dans la fosse au spawn). Sur 20 à 30 minutes de jeu, cette référence ne dit
rien de l'organisation autour de la prise. Proposé : **T_obj = max(référence de la phase 1, prise − 60 s)**. Mesuré :
avec cette référence, l'ADC « seul en sidelane » sépare mieux (objectif pris 37,5 % contre 51,5 %, partie gagnée 25 %
contre 51 % ; avec la référence de la phase 1 : 45,5 % contre 51,3 %). **À appliquer aussi par le Back** aux
objectifs d'après 20:00 de la phase 1 (prio du mid, crossmap).

**Fenêtre d'une règle** : [T_obj − 90 s, prise + 15 s], positions à 5 s (`posAt`). « Présent à l'objectif » = vivant à
moins de 3 000 de la fosse dans [prise − 30 s, prise + 10 s], ou impliqué dans un kill à moins de 3 000 de la fosse
(même définition que la participation de la phase 1). « Seul » = aucun allié vivant à moins de 2 500.

## 2. Botlane au mid (ADC, support)

**Règle** : avant l'objectif, l'ADC (et le support) joue avec l'équipe, ou ramasse une wave **du côté de l'objectif**
puis rejoint. Erreur : à T_obj − 60 s **et** à T_obj, seul dans une sidelane (vivant, hors base), sans être revenu à
l'objectif ; ou **mort seul** dans une sidelane dans les 90 s avant T_obj.

| Lecture (ADC, T_obj corrigée) | n | Objectif pris par nous | Partie gagnée |
|---|---|---|---|
| A ramassé une wave du côté de l'objectif puis rejoint | 206 | **70,4 %** | 59,2 % |
| Groupé avec l'équipe | 585 | 44,8 % | 48,5 % |
| **Seul en sidelane / mort seul en sidelane** | 24 (2,9 %) | **37,5 %** | **25,0 %** |
| idem, équipe devant à T_obj | 8 | 37,5 % (58,0 % sinon) | — |
| idem, équipe derrière | 16 | 37,5 % (44,3 % sinon) | — |

Support : 20 cas (2,5 %), 40,0 % contre 51,9 % d'objectifs pris.

**Lecture** : la règle de l'utilisateur est confirmée, et son détail aussi : **la meilleure organisation de l'ADC n'est
pas d'être collé à l'équipe mais de prendre la wave du côté de l'objectif puis de revenir** (70 % contre 45 %). Le tag
est rare (≈ 3 objectifs sur 100) et ne touche que des cas nets ; l'effet tient que l'équipe soit devant ou derrière.

**Proposé** :
- tag `late-botlane-alone-sidelane` (ADC et support), gravité 2 ; texte « Seul en sidelane avant le Baron / le Dragon » ;
- chiffre **positif** dans les stats : « wave du côté de l'objectif puis rejoint : n / objectifs » (c'est le bon
  timing, à montrer comme un repère, pas seulement l'erreur) ;
- seuils : allié à 2 500 (à 3 500, le tag tombe à 2,3 % sans mieux séparer) ; présence à 3 000.

## 3. Le top : split du côté opposé, ou à l'objectif

**Règle** : pendant la fenêtre, le top (non-tank) est **à l'objectif**, **ou** dans la sidelane **opposée** au moins
la moitié du temps avec une **pression** (plaque, tour ou inhibiteur pris par nous près de lui, kill de son côté, ou un
ennemi retenu à moins de 2 500 sur deux points). Erreur : vivant, hors base, **seul** la moitié du temps au moins, et
rien de cela.

| Lecture (top non-tank, 676 objectifs) | n | Objectif pris par nous | Partie gagnée |
|---|---|---|---|
| À l'objectif | 316 | **59,8 %** | 50,3 % |
| Split opposé avec une ressource | 17 | 52,9 % | 64,7 % |
| Split opposé, retient un ennemi | 23 | 47,8 % | 39,1 % |
| Groupé, pas à la fosse | 135 | 44,4 % | 51,1 % |
| **Seul, du côté de l'objectif** | 24 | **33,3 %** | 58,3 % |
| **Seul, au mid** | 41 | **34,1 %** | 48,8 % |
| **Split opposé sans pression** | 3 | 33,3 % | 33,3 % |
| Seul, ailleurs (jungle, sidelane opposée moins de la moitié du temps) | 117 | 42,7 % | 49,6 % |
| Tous les « seul » ensemble (27,4 %) | 185 | 39,5 % (54,8 % sinon) | 50,3 % (50,5 %) |
| idem, équipe devant | 94 | 47,9 % (62,8 % sinon) | — |
| idem, équipe derrière | 91 | 30,8 % (45,9 % sinon) | — |

**Lecture** : le top seul, ni à l'objectif ni en split utile, coûte **≈ 15 points d'objectif**, devant comme derrière
(ce n'est donc pas l'effet d'une partie déjà perdue). L'effet est **à l'objectif, pas à la partie** (victoires
identiques) : c'est une erreur de timing, pas une partie perdue. Mais 27 % des objectifs, c'est trop pour un tag : on
garde au Labo les cas nets.

**Proposé** :
- tag `late-split-no-pressure` (top non-tank) **seulement** pour « seul du côté de l'objectif », « seul au mid » et
  « split opposé sans pression » : **68 cas, 10 % des objectifs**, 33-34 % d'objectifs pris ; gravité 2 si l'objectif
  est perdu, 1 sinon ;
- « seul, ailleurs » (117) : **chiffres seulement** jusqu'à la relecture vidéo (42,7 %, le cas le plus ambigu : wave
  en cours, jungle, TP en route) ;
- chiffre de session : « pendant les objectifs d'après 20:00 : à l'objectif n, split avec pression n, seul sans
  pression n » ;
- **TP** non mesuré dans ce calibrage (déjà lu comme « présent » s'il arrive à temps). Le Back peut ajouter la lecture
  de vitesse du TP probable de `roamLedger.ts` pour le texte, pas pour le verdict.

## 4. Le tank qui ramasse les waves et revient

Liste provisoire `TANKS` (24 champions : Malphite, Ornn, Sion, Maokai, Cho'Gath, Zac, Sejuani, Rammus, Shen, K'Sante,
Poppy, Nautilus, Leona, Alistar, Braum, Tahm Kench, Dr. Mundo, Amumu, Rell, Skarner, Nunu, Galio, Taric, Gragas).
Tops tanks : 118 objectifs lus. Ils sont **hors sidelane** à T_obj dans 100 cas (groupés) ; 9 ont rejoint ; **8**
« en sidelane, absents » (6,8 %) : objectif pris 50 % contre 60 %, partie gagnée 37,5 % contre 57,3 %, mais **8 cas ne
prouvent rien**.

**Proposé** : pas de tag séparé. Le tank suit **la même règle que le top** (§ 3) : à l'objectif, ou split avec
pression ; sinon le même tag `late-split-no-pressure` quand il est seul du côté de l'objectif ou au mid. La règle
`late-missed-rejoin` du rapport du 27/11 est **retirée** (à reprendre si les parties de l'utilisateur en montrent).
`TANKS` reste utile pour le texte (« ramasse la wave puis rejoins » au lieu de « split »).

## 5. Prio et crossmap après 20:00

- **Prio du mid** (au climax, comme en phase 1) : objectif pris **60,0 %** avec la prio mid prouvée, **43,6 %** quand
  l'adversaire l'a, ≈ 51 % sinon (185 / 188 / 307 cas). La règle `no-prio-before-objective` du mid **continue après
  20:00** (l'utilisateur : « le mid devrait toujours jouer pour la prio »).
- **Sidelanes après 20:00** : leur prio n'est plus jugée par rôle (décision 3) ; elles sont jugées par les § 2 et 3.
- **Crossmap après 20:00** : inchangé (phase 1 : 0,4 % de `no-trade` après 14:00, presque toujours `traded`) ; le top
  en split opposé avec une ressource compte comme le crossmap de l'équipe.
- **Côté à jouer** : `sideEdge` avant la phase 3 ; la win condition (phase 3) le remplacera dès 14:00.

## 6. Dépendances avec les chantiers ouverts

| Chantier ouvert | Effet sur la phase 2 |
|---|---|
| **Phase 1** : calibrage du seuil crossmap, duo après 14:00, revue vidéo | aucune dépendance bloquante ; la correction de T_obj (§ 1) est à porter dans la phase 1 pour les objectifs d'après 20:00 |
| **Phase 3** : win conditions | si le top est **la** win condition, `late-split-no-pressure` ne s'applique pas à lui (l'équipe joue autour de lui) ; si l'ADC est la win condition, « seul en sidelane » prend + 1 de gravité. Sans la phase 3, ces deux règles tournent sans cette exception (risque faible : 68 et 24 cas) |
| **Tiers d'erreurs**, règle « critique » V1 à V4 (attend l'utilisateur) | les tags de late game reçoivent leur tier comme les autres ; la variante « demi-fatale d'équipe après 20:00 » (§ 8 du rapport des tiers) est celle qui leur donnerait un tier critique. Pas bloquant |
| Bug des tiers « inconnus » (timeline non décodée, corrigé localement) | sans effet sur ce calibrage (lu directement dans le cache) |

## 7. Questions pour l'utilisateur (une seule liste)

1. **ADC en late game** : le calibrage montre que « prendre la wave du côté de l'objectif puis revenir » marche mieux
   que rester groupé (70 % contre 45 % d'objectifs pris). On l'affiche comme **repère positif** dans les stats : d'accord ?
2. **Top « seul ailleurs »** (117 cas sur 676 : jungle, sidelane opposée moins de la moitié du temps) : chiffres
   seulement jusqu'à la vidéo, ou aussi un tag ?
3. **Tank** : fusionné dans la règle du top (pas de tag séparé, 8 cas sur 118) : d'accord ?
4. **Support en late game** : même règle que l'ADC (« seul en sidelane », 20 cas) : d'accord, ou le support a-t-il
   d'autres attentes (vision avant l'objectif, déjà lue par `no-ward-pre-obj`) ?
5. **Heure de référence** : pour un objectif d'après 20:00, on juge l'organisation dans la minute avant sa **prise**
   (pas à son apparition s'il reste en place longtemps) : d'accord ?
6. **Jungler et mid en late game** : rien de nouveau proposé (crossmap, prio du mid, côté à jouer suffisent) : manque-t-il
   une attente de ta part (ex. jungler qui garde le Smite pour le Baron, mid qui se place côté objectif) ?

## 8. Validation et effort

**Relecture vidéo** (parties de l'utilisateur, bouton « Revoir ») : 20 `late-botlane-alone-sidelane`, 20
`late-split-no-pressure`, 10 « seul ailleurs » ; cible ≤ 3 faux positifs sur 20 par tag (règle des ledgers). Tags
désactivés jusque-là (`lateGame.enabled` à `false`), chiffres calculés tout de suite.

**Effort** : Back ≈ 1,5 j (T_obj corrigée, deux règles, chiffres, `TANKS`, portage du script, tests), Front ≈ 0,5 j
(lignes de stats late game, repère positif, textes fr / en), pas de maquette nouvelle (lignes dans le bloc de stats déjà
prévu). `ANALYSIS_VERSION` + 1 avec le reste de la phase.

## 9. Implémentation (29/11, après accord de l'utilisateur)

Réponses de l'utilisateur au § 7 (`DECISIONS.md`, 29/11) : repère positif oui ; « top seul ailleurs » en chiffres
seulement ; tank fusionné dans la règle du top, `late-missed-rejoin` retiré ; support = règle de l'ADC (chiffres
ci-dessous) ; référence = minute avant la prise, appliquée aussi aux objectifs de la phase 1 ; rien de plus pour le
jungler et le mid. Tags désactivés jusqu'à la relecture vidéo.

**Code (Engine, rien de commité)** :
- `src/lib/microReview/objectiveRules.ts` : `OBJECTIVE_RULES_SPEC.version` **2** (les résumés en cache se recalculent),
  `tagsEnabled.lateGame: false`, bloc `late` du spec (seuils du § 2-3) ; **référence corrigée** pour tout objectif pris
  après 20:00 (`max(référence, prise − 60 s)`, donc aussi la prio et le crossmap de la phase 1) ; `ObjectiveRuleEntry.late`
  (`botlane[]` ADC + support, `top` avec `tank`) ; `LATE_BOTLANE_FLAGS`, `LATE_TOP_FLAGS`, `lateTopFlagged` (jamais
  pour un tank, voir plus bas).
- `src/lib/microReview/championClasses.ts` : `TANKS`, `isTank`.
- `src/lib/objectiveRuleFigures.ts` : `RuleCounts.late` (par lecture, et objectifs pris), sommé par `sumRuleCounts`
  (un ancien `RuleCounts` sans `late` compte 0) ; types réexportés par `teamSessionHistory.ts`.
- `tests/unit/objectiveRules.test.ts` : 9 tests de late game (référence corrigée, ADC / support seuls, repère, top
  à l'objectif / split avec ressource / qui retient / sans pression / seul côté objectif / seul au mid, tank, chiffres,
  ancien `RuleCounts`).
- `scripts/calibrate-late-game.ts` : calibrage lu **dans le module** (plus de copie de la logique) ; sortie dans le
  dossier de notes du Chief, `calibration-late-game-29-11-module.txt`.
- Contrat Front : addendum du 29/11 dans `docs/contracts/player-session-stats.md`.

**Chiffres avec le code final** (488 parties, 836 objectifs de late game) — une correction en codant : le repère
« wave côté objectif puis retour » exige maintenant d'être **dans une sidelane** du côté de l'objectif au premier relevé
(dans le script du § 2, être déjà près de la fosse comptait aussi, d'où 206 cas). Le repère devient rare mais net :

| Lecture | n | Objectif pris | Partie gagnée |
|---|---|---|---|
| ADC : wave côté objectif puis retour | 10 | **90,0 %** | 80,0 % |
| ADC : groupé | 792 | 51,3 % | 51,0 % |
| ADC : seul / mort seul en sidelane (tag) | 23 (2,8 %) | **34,8 %** (51,7 % sinon) | 34,8 % (51,4 %) |
| Support : wave côté objectif puis retour | 15 | 80,0 % | 46,7 % |
| **Support : seul / mort seul en sidelane (tag)** | 20 (2,4 %) | **45,0 %** (51,8 % sinon) | 50,0 % (51,4 %) |
| Support tagué, équipe devant / derrière | 11 / 9 | 45,5 % (57,4 %) / 44,4 % (45,7 %) | — |
| Top non-tank : cas nets (tag) | 69 (10,1 %) | **33,3 %** (52,6 % sinon) | 53,6 % (50,5 %) |
| idem, équipe devant / derrière | 33 / 36 | 48,5 % (59,0 %) / **19,4 %** (45,5 %) | — |
| Top tank : cas « nets » | 14 (9,1 %) | 57,1 % (54,3 % sinon) | 42,9 % (55,7 %) |
| Prio du mid prouvée, nous / eux | 183 / 181 | 59,0 % / 44,8 % | — |

**Lecture** :
- **Support** (demandé par l'utilisateur) : la règle de l'ADC s'applique, mais l'effet est **plus faible** (− 7 points
  d'objectif au lieu de − 17, et seulement quand l'équipe est devant). Le tag du support reste dans le lot désactivé ; la
  relecture vidéo dira s'il le garde.
- **Tank** : avec la règle du top, ses cas « nets » ne séparent pas (57 % contre 54 %). `lateTopFlagged` ne tague donc
  **jamais un tank** ; ses lectures restent des chiffres (`top.tank`), avec le texte « ramasse la wave puis revient ».
- Le repère positif (10 ADC, 15 supports sur 836 objectifs) est rare en soloQ : il sera affiché comme repère, sans
  pourcentage sous 3 cas (contrat Front).

**Vérifié** : `npx vitest run tests/unit/objectiveRules.test.ts` (36 verts) ; `npm run check` vert (typecheck, lint, i18n,
2 695 tests). **Pas fait** : affichage (Front, contrat), tags au Labo (après vidéo), `ANALYSIS_VERSION` (rien du détecteur de
micro-review ni des règles M\* ne change ; le bloc a sa propre version).
