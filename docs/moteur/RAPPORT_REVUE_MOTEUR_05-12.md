# Revue des calculs du moteur : fights, prio, wards (05/12/2026)

Demande de l'utilisateur : « review et améliorer tous les calculs du moteur, par exemple les teamfight, skirmish, prio et
wards detection ».

Méthode : mesurer sur les vraies parties avant de toucher une règle. Base = copie en lecture seule du cache local
(`MatchCache`) : **500 parties 16.x** avec timeline (492 Riot, 8 customs), dont **5 avec une lecture minimap**.
Sondes : `scripts/calibrate-fights.ts` (nouvelle), `calibrate-prio-crossmap.ts`, `calibrate-session-sheets.ts`,
`calibrate-ward-reads.ts` (existantes, relancées). Rien n'est envoyé à Riot.

**Vérité terrain utilisée**, et ses limites :
- **Snapshot retiré** : un événement à moins de 3 s d'une frame a la position exacte des 10 joueurs. On retire cette
  frame, on relit, on compare. C'est le **pire cas** (ancres voisines à 60 s), pas le cas moyen.
- **Minimap** : 5 parties seulement, toutes des customs (pas d'événement de ward ni de plate), et la lecture y est
  **partielle** (plusieurs joueurs ont 0 relevé, les autres 185 à 1 768 relevés sur ~1 800 s). Un écart avec la minimap
  est un indice fort, pas une preuve sur 500 parties.

---

## 1. Résumé

| Calcul | Verdict | Ce qui change |
|---|---|---|
| Regroupement des kills en fights | juste | rien |
| Type « other » | **juste à 89 %** (kills isolés) ; 1,3 fight / partie mérite une décision | proposition § 2.3 |
| Teamfight (10 impliqués) | **sous-détecté** : la présence n'est prouvable que pour 1 joueur sur 5 | présence à trois états + borne haute du type (fait) ; puis **redéfini par l'utilisateur : une équipe au complet** (fait, § 7.3) |
| Prio des lanes latérales | **le coin de la lane n'est pas lu** : 24 à 33 % des instants tenus sont invisibles | proposition § 7.2 |
| Prio, niveau « proven » | fiable (14 / 14 confirmés par la minimap ; 0,5 à 2,3 % d'erreur sur snapshot) | rien |
| Prio, niveaux « probable » et « suggested » | **peu fiables** (24 / 46 et 0 / 6 confirmés) | ne comptent plus comme « sûr » à l'affichage (fait) ; moteur : proposition § 3.3 |
| Wards : types `UNDEFINED` écartés | juste (99,2 % d'accord exact avec `wardsPlaced` de Riot) | rien |
| Wards, précision « spot » | fiable (92 % à portée d'un spot) | rien |
| Wards, précision « zone » | **territoire juste à 72 %** seulement, alors qu'un stance en est tiré | proposition § 4.3 |

Aucune version de règles n'a été augmentée (`OBJECTIVE_RULES_SPEC` reste 6, `WARD_READS_VERSION` reste 3).

---

## 2. Teamfights et skirmishes (`sessionSheetRules.fightReads`)

### 2.1 Mesures

- **32,5 fights par partie** (16 271 sur 500 parties), comme le rapport du 05/12 (32,8 sur 20 parties).
- Types : other 11 231 (69 %), skirmish 4 633 (28,5 %), teamfight 407 (2,5 %, soit 0,8 par partie).
- **Ce que sont les « other »** :

| « other » | n | par partie |
|---|---|---|
| 1 seul kill | 9 952 (88,6 %) | 19,9 |
| 2 kills, une seule de nos lanes | 1 068 | 2,1 |
| 3 kills ou plus, une seule de nos lanes | 211 | 0,4 |

  Les kills isolés sont bien « other » : un pick ou un solo kill n'est ni un teamfight ni un skirmish selon les
  définitions de l'utilisateur. **Le classement est donc juste pour 89 % des « other ».**

- **Présence réelle contre événements** (2 968 kills à moins de 3 s d'une frame) : les événements (tueur, victime,
  assists) nomment **3,47 joueurs par kill** ; il y en a réellement **4,89** à moins de 2 000. Un kill sur dix a 8 joueurs
  ou plus autour de lui ; aucun kill n'a ses 10 joueurs nommés par les événements.
- **La règle de présence** (« estimation de rayon ≤ 1 500 et à ≤ 2 000 du kill ») :
  - snapshot retiré : quand elle dit « présent », elle a raison à **97,3 %**, mais elle ne retrouve que **18,4 %** des
    présents ;
  - sur tous les kills, seuls **22,3 %** des joueurs non nommés ont une estimation assez précise pour qu'elle puisse
    parler.
- Conséquence : sur les 3 153 fights de 3 kills ou plus, 47,9 % ont 8 impliqués ou plus, mais seulement 12,6 % atteignent
  les 10. Un 5v5 où deux joueurs ne touchent aucun kill reste un skirmish.

### 2.2 Changement fait : présence à trois états, et borne haute du type

`positionTrack.nearOf` répond déjà **oui / non / on ne sait pas** selon le rayon de confiance. Mesuré sur snapshot
retiré (15 522 joueurs non nommés) :

| Réponse | n | juste |
|---|---|---|
| présent | 1 419 | 95,8 % |
| absent | 4 019 | 98,4 % |
| on ne sait pas | 10 084 | (27,9 % d'entre eux étaient présents) |

`fightReads` l'utilise maintenant :
- **impliqué** : nommé par un kill, ou prouvé présent à un des kills du fight (« présent » retrouve 32 % des présents au
  lieu de 18 %, pour 1,5 point de justesse en moins) ;
- **non tranché** : vivant, ni prouvé présent ni prouvé absent de tous les kills. Compté à part : `maybeOurs`,
  `maybeTheirs` ;
- **`typeMax`** : le type qu'aurait le fight si tous les non tranchés étaient là. `type === typeMax` = type sûr ;
- **`lanesTheirs`** : les lanes adverses impliquées (pour § 2.3).

Les définitions de l'utilisateur ne changent pas (10 impliqués ; 2 de nos lanes et 2 kills) : seule la preuve de présence
est plus juste, et l'incertitude est dite au lieu d'être tue.

Effet mesuré (500 parties) :
- teamfights 396 → **407** ; skirmishes 4 640 → 4 633 ; other 11 235 → 11 231 ;
- **type non sûr pour 1 981 fights (12 %)** : 734 skirmishes et 416 « other » pourraient être des teamfights, 831
  « other » pourraient être des skirmishes ;
- le nombre réel de teamfights est donc **entre 407 et 1 557**, soit **0,8 à 3,1 par partie**. La timeline seule ne
  permet pas de resserrer ;
- contrôle sur les 5 parties avec minimap : 123 fights sur 125 gardent leur type ; les 2 qui changent (skirmish →
  teamfight) étaient bien annoncés par `typeMax`. La borne a tenu 2 fois sur 2.

Les nouveaux champs sont optionnels : un résumé déjà stocké ne les a pas, et rien ne casse. Ils apparaissent à la
prochaine extraction (`rereadLocalSummaries`). **Pour rafraîchir les résumés déjà stockés il faut augmenter
`PLAYERS_BLOCK_VERSION` : non fait, décision du Chief** (effet sur le cloud à vérifier).

### 2.3 Propositions (non appliquées : elles touchent une définition validée par l'utilisateur)

1. **Fights à plusieurs kills sur une seule de nos lanes** : 1 279 « other » (2,6 par partie) ont 2 kills ou plus. Parmi
   eux, **652 (1,3 par partie) impliquent 2 lanes adverses ou plus** — typiquement notre bot plongé par leur bot et leur
   jungler. Aujourd'hui ils ne sont jamais listés dans « À revoir », même perdus 0-2. Proposition : les compter comme
   skirmish quand **2 lanes ou plus de l'une ou l'autre équipe** sont impliquées. À trancher par l'utilisateur.
2. **« Teamfight possible »** : afficher la mention quand `typeMax` dépasse `type` (Front), plutôt que de classer en
   silence.
3. **Écart de 15 s** : 728 fights (4,5 %) démarrent 15 à 20 s après la fin d'un fight à moins de 3 000, 493 de plus entre
   20 et 25 s. Certains sont la suite du même combat (poursuite, reset court). La timeline ne permet pas de le dire :
   à vérifier sur quelques vidéos avant de toucher au seuil validé.

---

## 3. Prio (`objectiveRules.linePrioAt`, règle de la ligne médiane tenue 7 s)

### 3.1 Mesures

- 7 172 objectifs lus (7,2 par vue d'équipe). Lane du side : « even » 61 % au dragon, 38 % aux larves.
- **Par niveau de preuve** (7 044 lectures lane × objectif) : proven 13,1 %, probable ou suggested 32,2 %, personne
  54,8 %.
- **Snapshot retiré** (34 706 lectures de côté de ligne médiane) :

| Distance à l'ancre la plus proche | mauvais côté | lu « sûr » | faux parmi les « sûr » |
|---|---|---|---|
| 0-2 s | 5,3 % | 62,4 % | 0,5 % |
| 5-10 s | 14,3 % | 45,5 % | 0,9 % |
| 10-20 s | 19,9 % | 29,4 % | 2,3 % |
| 20-40 s | 25,4 % | 3,2 % | 21,3 % |
| 40-60 s | 27,5 % | 0 % | — |

  Lu « sûr » (tout le disque de confiance au-delà de la ligne), le côté est faux moins de 2,3 % du temps jusqu'à 20 s
  d'une ancre. Lu sans cette garantie, il est faux **une fois sur quatre** dès 20 s.
- **Contre la minimap** (5 parties, 152 lectures) :

| Lecture timeline seule | confirmée | la minimap dit « even » | la minimap dit l'autre camp |
|---|---|---|---|
| un camp, **proven** | **14 / 14** | 0 | 0 |
| un camp, **probable** | **24 / 46 (52 %)** | 10 | **12** |
| un camp, **suggested** | **0 / 6** | 6 | 0 |
| even | 68 / 86 (79 %) | — | 18 (la minimap voit un camp) |

- **Cohérence sur 500 parties** (le camp qui a la prio prend-il l'objectif ?) : proven 62,9 %, probable 55,6 %,
  suggested 59,2 %. Le hasard est à 50 %.

Les trois mesures disent la même chose : **« proven » est fiable ; « probable » et « suggested » portent très peu
d'information** (52 % d'accord avec la minimap, intervalle à 95 % d'environ 38 à 66 % sur 46 lectures).

### 3.2 Changement fait : « probable » ne compte plus comme « sûr »

Deux endroits comptaient `oursProven` = proven **ou probable** (`objectiveRuleFigures.ts`, `teamCollectiveStatsCore.ts`),
et l'affichage (`ruleView.ts`) en fait « sûr » contre « estimé ». Désormais **`oursProven` = proven seulement** ; les
lectures « probable » passent dans « estimé ». Aucune donnée stockée ne change (la preuve est déjà dans le bloc) : c'est
une lecture, sans nouvelle version.

### 3.3 Propositions (non appliquées : elles demandent `OBJECTIVE_RULES_SPEC` 7, plafonné à 6 côté serveur)

1. **Le bonus de prio du « side à jouer »** (`sidePrioBonus`, `objectiveRules.ts`) compte les lectures « probable ».
   Proposition : ne compter que « proven ».
2. **Sans minimap, « probable » et « suggested » deviennent « incertain »** au lieu d'un camp (décision du 02/12 :
   « jamais de classement silencieux quand l'erreur dépasse ce que la décision demande »).
3. Les deux demandent la version 7 et la migration qui relève le plafond serveur : **décision du Chief / Back**.
4. **Élargir la vérité terrain** : 5 parties avec minimap, lecture partielle. Relancer le backfill minimap
   (`minimap:backfill`) sur les enregistrements existants avant de fixer définitivement ces seuils.

---

## 4. Wards (`wardReads`)

### 4.1 Mesures

- 67 374 wards lues, 134,5 par partie.
- **Types** : `WARD_PLACED` de type `UNDEFINED` = 34 683 événements, écartés. Vérification contre le compteur de Riot
  (`wardsPlaced`, 4 938 joueurs) :

| Compte | moyenne par joueur | écart moyen à `wardsPlaced` | accord exact |
|---|---|---|---|
| `wardsPlaced` (match) | 13,5 | — | — |
| événements de type connu | 13,6 | 0,17 | **99,2 %** |
| tous les événements | 20,0 | 6,55 | 90,7 % |

  Les `UNDEFINED` sont des objets de champion (Jhin, Bard, Milio, Zoe, Zyra, Yorick… en tête). **Les écarter est juste.**
- **Précision du lieu** : spot 14,0 %, zone 27,7 %, incertain 58,3 %. Riot ne donne aucune position de ward ; le lieu est
  celui du poseur.
- **Snapshot retiré** (6 391 wards posées à moins de 3 s d'une frame) :

| Précision annoncée | n | vrai lieu à portée d'un spot (1 470) | même territoire (propre / river / ennemi) | même périmètre de fosse |
|---|---|---|---|---|
| spot | 134 | **91,8 %** | 83,6 % | 90,3 % |
| zone | 804 | 64,4 % | **72,3 %** | 77,7 % |
| incertain | 5 453 | 15,1 % | 53,7 % | 43,3 % |

- Objectifs avec une ward de setup : pris à 58,6 % ; sans : 43,1 %. Le signal existe.

### 4.2 Verdict

- « incertain » ne prétend rien (ni zone, ni stance) : correct.
- « spot » tient ce qu'il annonce.
- **« zone » prétend trop** : à ce niveau `wardReads` donne quand même le territoire, le stance (offensif / défensif),
  « deep » et la mauvaise ward. Or le territoire n'est juste que 72 % du temps : **plus d'un stance sur quatre est faux**
  à cette précision. Le champ `precise` existe mais les figures ne filtrent pas toutes dessus.

### 4.3 Proposition (non appliquée : change les lectures stockées, `WARD_READS_VERSION` 4)

À la précision « zone », ne donner le territoire et le stance **que si tout le disque de confiance est dans le même
territoire** (sondage du disque, comme le tempo calculator : `tempoCalculator.probeZone`) ; sinon `stance: 'uncertain'`.
Même garde pour « mauvaise ward ». Effet attendu : moins de wards classées, mais classées juste.

---

## 5. Ce qui n'a pas été revu en détail

Mesuré mais non audité règle par règle : crossmap (verdicts `justified` / `traded` / `no-trade`), duo botlane, win
conditions, late game, gank / roam ledgers, win probability. Les positions (`positionTrack`) ont été calibrées le 02/12 ;
les contrôles « snapshot retiré » de cette revue retombent sur ses chiffres (spot ≈ 92 %). À faire dans un second
passage si l'utilisateur le veut.

## 6. Fichiers touchés

- `src/lib/microReview/sessionSheetRules.ts` : présence à trois états, `maybeOurs`, `maybeTheirs`, `lanesTheirs`,
  `typeMax`, `fightTypeOf`.
- `src/lib/objectiveRuleFigures.ts`, `src/lib/teamCollectiveStatsCore.ts` : `oursProven` = proven seulement.
- `src/lib/microReview/sessionSheetRules.ts` (§ 7.1) : `teamfightProof`, `teamfightMinProvenPerSide`, `teamfightBy`.
- `tests/unit/fightReads.test.ts` : 4 tests ajoutés, 2 mis à jour (§ 7.1) ; `tests/unit/prioProvenOnly.test.ts` : 2 tests (nouveau).
- Suite complète après changements : 366 fichiers, 3 768 tests, tous verts.
- `scripts/calibrate-fights.ts` : la sonde de cette revue (`npx tsx scripts/calibrate-fights.ts <copie de la base>`).

---

## 7. Compléments du 05/12 (après le premier passage)

### 7.1 (§ 2.4) Teamfight : le cas de l'utilisateur et le seuil retenu

**Le cas** : match `EUW1_8064663264`, notre équipe côté 200, de 25:46 à 25:59, « ils font du 4 pour 0 ». Sans la minimap
(ce que lisent les PC qui n'ont pas l'enregistrement), le moteur prouvait 9 joueurs (4 des nôtres, 5 adverses) ; le 10ᵉ,
notre top arrivé en retard, n'était ni prouvé présent ni prouvé absent. Le fight sortait en **skirmish**. Avec la
minimap, les 10 sont prouvés : teamfight.

**Règles comparées** sur les 500 parties, timeline seule, et sur les 5 parties avec minimap (vérité = « 10 prouvés avec
la minimap », 12 teamfights ; vérité basse, la lecture minimap étant partielle) :

| Règle | Teamfights / partie (500 parties) | Retrouvés sur 12 | En trop (non prouvés par la minimap) |
|---|---|---|---|
| R0 : 10 prouvés (règle d'origine) | 0,81 | 10 | 0 |
| R1 : 4 prouvés ou plus de chaque côté | 2,81 | 12 | **9** |
| **R2 : prouvés + non tranchés ≥ 10, et 4 prouvés ou plus de chaque côté** | **1,46** | **12** | 3 |
| R3 : prouvés + non tranchés ≥ 10, 4 prouvés d'un côté, morts des deux côtés ou 3 kills d'écart | 1,83 | 12 | 7 |
| R4 : 9 prouvés ou plus, et prouvés + non tranchés ≥ 10 | 1,26 | 12 | 3 |

- **R1** (« 4 de chaque côté » seul) est trop large : il transforme 979 skirmishes en teamfights, dont des 4v4 où les
  deux absents sont **prouvés ailleurs**.
- **R2** retrouve tout ce que la minimap prouve, et ne compte jamais un joueur prouvé absent. C'est la proposition du
  Chief ; elle est **retenue et codée**.
- R4 est un peu plus strict (9 prouvés) pour le même résultat sur ces 5 parties ; R2 est gardé parce qu'il lit aussi un
  4 + 4 avec deux joueurs non tranchés.

**Codé** (`sessionSheetRules.ts`) : `teamfightProof(ours, theirs, maybe)` et `fights.teamfightMinProvenPerSide = 4`.
Un teamfight porte `teamfightBy: 'proven' | 'unsettled'`, pour que l'affichage puisse dire sur quoi il repose. La même
règle sert avec ou sans minimap : avec elle, les « non tranchés » disparaissent d'eux-mêmes.

**Effet mesuré** (500 parties) : teamfights 407 → **732** (0,81 → 1,46 par partie), skirmishes 4 633 → 4 312 ;
teamfights perdus 181 → 346. Sur les 5 parties avec minimap : 15 teamfights lus sur la timeline seule, 15 avec la
minimap, **14 sont les mêmes fights** (un de plus de chaque côté).

Le cas de l'utilisateur sort maintenant en `type: teamfight, teamfightBy: unsettled, kills 0, deaths 4, status lost`
sans minimap. Il est en test unitaire (`fightReads.test.ts`, « the case the user gave »).

La définition de l'utilisateur (« les 10 joueurs sont impliqués ») est **assouplie** : 10 joueurs prouvés **ou non
tranchés**. C'est une décision à lui confirmer.

### 7.2 (§ 3.4) Prio : la règle ne voit pas le coin des lanes latérales

Trouvé en revoyant le tempo calculator (`RAPPORT_TEMPO_05-12.md` § 7.2). `geometry.laneOf` décrit le top et le bot comme
un couloir le long des bords ; la vague se rencontre en réalité sur la ligne droite entre les deux tours extérieures, qui
coupe le coin. Or `lineLevel` (prio) rend 0 dès que `laneOf(position) !== lane`.

Mesuré sur les positions **exactes** (frames, 3:00 à 19:00) des laners qui sont sur leur lane **et au-delà de la ligne
médiane** :

| Lane | au-delà de la ligne, sur la lane | dont hors du couloir (la règle ne lit rien) |
|---|---|---|
| Top | 4 129 | 974 (**23,6 %**) |
| Bot (ADC + support) | 5 303 | 1 736 (**32,7 %**) |
| Mid | 2 748 | 17 (0,6 %) |

Un quart à un tiers des instants où un laner latéral tient réellement la ligne médiane sont donc **invisibles** pour la
prio. Cela pèse dans le « even » majoritaire (61 % au dragon) et dans les 18 lectures « even » que la minimap contredit
(§ 3.1).

**Proposition (non appliquée)** : dans `lineLevel` et `zoneOf`, compter comme « sur la lane » un point à moins de 1 200
de la ligne entre les deux tours extérieures (déjà fait pour le tempo : `tempoCalculator.tempoZoneOf`). Elle change les
lectures de prio stockées : `OBJECTIVE_RULES_SPEC` 7 et plafond serveur, donc décision du Chief / Back. À mesurer avant
de fixer : la cohérence « le camp qui a la prio prend l'objectif » avec la correction (aujourd'hui 62,9 % en proven).

Le même couloir sert aux noms de lieux des cartes (`zoneOf` : « Rivière haute ») : un fight au milieu de la top lane peut
y être nommé « river ». À corriger en même temps.

### 7.3 Teamfight redéfini par l'utilisateur (05/12, remplace § 7.1)

Décision : « ne compte pas les 10 joueurs, compte si une des 2 équipes est au complet pendant le fight (5 joueurs d'une
équipe présents), donc même en 4v5 compte comme teamfight ».

**Règle codée** (`sessionSheetRules.ts` : `fullTeamOf`, `fights.teamfightFullTeam = 5`) : un fight est un teamfight
dès que **5 joueurs d'une des deux équipes** sont impliqués. Impliqué = nommé par un kill du fight (tueur, victime,
assist) ou prouvé à ≤ 2 000 d'un de ses kills. Chaque teamfight dit quelle équipe était au complet
(`fullTeam: 'ours' | 'theirs' | 'both'`). La règle du § 7.1 (10 prouvés ou non tranchés, `teamfightProof`,
`teamfightBy`) est retirée.

**Les joueurs non tranchés ne comptent pas.** Variante mesurée et écartée : « 4 prouvés + le 5ᵉ non tranché » donne 4,68
teamfights par partie et 20 fights en trop sur 35 contre la minimap. Ils ne servent qu'à `typeMax`.

**Effet mesuré** (500 parties, timeline seule) :

| | 10 prouvés (origine) | § 7.1 | **une équipe au complet** |
|---|---|---|---|
| Teamfights | 407 (0,81 / partie) | 732 (1,46) | **1 397 (2,79)** |
| Skirmishes | 4 633 | 4 312 | 3 770 |
| Other | 11 231 | 11 227 | 11 104 |
| Teamfights perdus | 181 | 346 | **681 (1,36 / partie)** |

Sur les 5 parties avec minimap : 24 teamfights sur la timeline seule, 25 avec la minimap ; **124 fights sur 125 ont le
même type** dans les deux lectures. La définition dépend donc beaucoup moins de la précision des positions que
l'ancienne : une équipe au complet est presque toujours nommée par les kills eux-mêmes.

Le cas de l'utilisateur (`EUW1_8064663264`, 25:46-25:59) : `teamfight`, `fullTeam: theirs`, 4 des nôtres et 5
adverses, 0 pour 4, perdu. En test unitaire.

**Ce que la règle classe aussi teamfight** (les 1 397, par nombre de joueurs prouvés dans l'autre équipe) :

| Autre équipe | fights | dont à 1 seul kill |
|---|---|---|
| 5 | 407 | 2 |
| 4 | 520 | 8 |
| 3 | 241 | 11 |
| 2 | 137 | 13 |
| 1 | 92 | **84** |

229 teamfights (16 %) opposent une équipe au complet à 1 ou 2 joueurs ; 84 sont un seul kill à cinq sur un joueur isolé
(un pick). La décision ne fixe pas de minimum en face (« même en 4v5 »). **Question ouverte pour l'utilisateur** : un
5v1 ou un 5v2 est-il un teamfight, ou faut-il un minimum en face (par exemple 3 joueurs, ou 2 kills) ?

### 7.4 Les cinq points tranchés par l'utilisateur (05/12) : ce qui est codé

**1. Catch.** « 5 contre 1 et 5 contre 2 : ce n'est pas un teamfight, c'est un catch. Ça compte comme une mort isolée
pour le 1 ou 2. Ça doit aboutir à une action en cross map si ça arrive pour l'équipe du 1 ou 2 personnes. »

- **Type** `catch` (`FightType`), distinct de teamfight, skirmish et other. Seuil dans la spec :
  `fights.teamfightFullTeam = 5` contre `fights.catchMaxCaught = 2`. Une équipe au complet contre 3 reste un teamfight ;
  4 contre 1 n'est pas un catch (pas d'équipe au complet).
- Le fight dit **qui est attrapé** (`caught: 'ours' | 'theirs'`) et quelle équipe était au complet (`fullTeam`).
- **Morts isolées** : dans `deathReads`, une mort de l'équipe attrapée est lue `alone`, avec `caught: true`. Avant,
  deux joueurs attrapés ensemble étaient lus « fight » (l'un était l'allié de l'autre).
- **Réponse crossmap** (`catchResponseOf`, champ `response`) : ce que l'équipe attrapée prend **de l'autre côté de la
  carte**, du premier kill du catch à 90 s après le dernier (`fights.lossWindowSec`, la fenêtre des autres conséquences
  de fight). Mêmes ressources que la lecture crossmap de `objectiveRules` : monstre épique, tours, plates (celles du mid
  comptent), kills, et camps adverses pris par les joueurs non attrapés. « De l'autre côté » = l'autre moitié de la
  carte (diagonale du mid) ; pour un catch sur la bande du mid, tout ce qui est à plus de 3 000 du catch.
  `response.answered = false` est l'**occasion ratée**.
- La fonction `crossmapRead` de `objectiveRules` n'est pas appelée telle quelle : elle est liée à un objectif (fosse,
  fenêtre de 60 s avant et après, valeur comparée à celle de l'objectif) et `objectiveRules` importe déjà
  `sessionSheetRules`. Les définitions de ressources sont les mêmes ; le seuil de valeur (« vaut au moins l'objectif »)
  n'a pas d'équivalent pour 1 ou 2 morts : ici, **une** ressource prise suffit.
- Un catch n'entre pas dans les teamfights / skirmishes perdus (`buildLostFights` ne lit que ces deux types) : il
  apparaît par ses morts isolées.

Mesuré sur 500 parties : **229 catches (0,46 par partie)**, dont 92 sur un seul joueur et 137 sur deux ; 339 morts
relues « isolées ». **127 ont une réponse crossmap (55 %), 102 n'en ont pas (45 %)**. Réponses : plates 84, kills 62,
tours 55, camps 20, objectif 12.

**2. Skirmish à 2 lanes adverses : oui.** `fightTypeOf` compte les lanes de l'une **ou l'autre** équipe (2 lanes,
2 kills). Notre bot plongé par leur bot et leur jungler devient un skirmish. Sur 500 parties : skirmishes 3 770 →
4 411 (8,8 par partie) ; skirmishes perdus 2 330 (4,7 par partie, règle des plates comprise).

Types après les décisions 1 et 2 (500 parties) : other 10 463, skirmish 4 411, teamfight 1 168 (2,34 par partie),
catch 229. Perdus : teamfights 558 (1,1 par partie), skirmishes 2 330, catches subis 123. Sur les 5 parties avec
minimap : 124 fights sur 125 gardent leur type avec et sans la minimap.

**3. Prio des lanes latérales** (`OBJECTIVE_RULES_SPEC.version` 7). `lineLevel` lit « sur la lane » avec
`geometry.onLane` : le couloir, ou à moins de 1 200 de la ligne entre les deux tours extérieures.
- Effet (500 parties, lane du side) : un camp est lu au dragon 1 894 fois au lieu de 1 522 (+24 %), aux larves 962 au
  lieu de 754, au Herald 590 au lieu de 484.
- Les lectures **proven** bougent à peine (1 214 → 1 230) et leur cohérence reste **62,9 %** : dans le coin, la position
  est presque toujours une estimation, donc les lectures gagnées sont « probable » (1 252 → 1 928, cohérence 56,5 %).
  **La correction élargit ce qui est lu ; elle ne rend pas la prio plus sûre.** Le défaut de fiabilité de « probable »
  (§ 3) reste entier, et l'affichage le range dans « estimé » (§ 3.2).
- Non fait, parce que non demandé : passer « probable » et « suggested » en « incertain » dans le moteur (§ 3.3) ; les
  noms de lieux (`zoneOf`), qui nomment encore « river » le milieu d'une lane latérale.

**4. Wards** (`WARD_READS_VERSION` 4). Le territoire, le stance, « deep » et la « mauvaise ward » ne sont donnés que
si le centre et 8 points du cercle de confiance du poseur sont d'accord.
- Snapshot retiré : en précision « zone », le territoire est donné pour 172 wards sur 804 (21 %) et il est juste
  **158 fois sur 172 (92 %)**, contre 72 % quand il était toujours donné. En « spot » : 62 sur 134, justes 62 fois.
- Sur toutes les wards : un stance est donné pour 11,8 % d'entre elles (offensif 3,9 %, défensif 7,7 %, neutre 0,2 %)
  au lieu de 39,8 %. Mauvaises wards : 0,8 par partie au lieu de 2,2.
- Le prix : beaucoup moins de wards classées. Ce qui reste est fiable.

**5. Résumés déjà enregistrés.** Le passage des règles en version 7 suffit : `needsLocalReread` passe par
`hasObjectiveRules`, qui exige la version courante ; un résumé en version 6 est donc relu depuis la timeline locale, par
le Bilan des sessions (`rereadLocalSummaries`) comme par les stats de session. `PLAYERS_BLOCK_VERSION` **n'est pas
augmenté** : le web n'a pas de timeline brute pour relire, et tant que le serveur refuse la version 7 aucun PC ne
pourrait lui réécrire ces résumés — il perdrait le bloc joueurs.

**Serveur.**
- `private.max_objective_rules_version()` vaut 6 : une écriture en version 7 est refusée (la RPC rend `false`, l'app
  garde sa lecture, rien n'est perdu).
- Migration écrite, **non appliquée** : `supabase/migrations/20261205190000_objective_rules_v7.sql` (la constante passe
  à 7, rien d'autre), rollback `supabase/rollback/20261205190000_rollback.sql`. Le test `summaryWriterMigration` suit
  la dernière migration.
- **Choix pour l'intervalle** : l'app écrit en version 7, et les lecteurs **affichent** aussi la version 6
  (`OBJECTIVE_RULES_SPEC.readableFrom`, `isReadableObjectiveRules`). Avant la migration : les anciens résumés restent
  affichés partout, le desktop relit en local, le serveur refuse l'écriture. Après : les résumés relus sont enregistrés.
  **Ordre à tenir : appliquer la migration avant de publier la version.**
- **Minimap.** La RPC refuse qu'un résumé timeline remplace un résumé minimap sans `p_force`, **sauf si le nouveau vient
  d'un moteur plus récent**. Avec la version 7, un PC sans l'enregistrement aurait donc écrasé les résumés minimap en
  version 6. Garde ajoutée côté client (`analystCore.keepsStoredSummary`) : un résumé timeline n'est jamais écrit sur un
  résumé minimap, quelle que soit la version, sauf « Relire » du staff. La RPC n'est pas modifiée ; resserrer la règle
  côté serveur demanderait une revue Cyber.

**Tests** : `tests/unit/engineRulings0512.test.ts` (15 tests : catch des deux côtés, morts isolées, réponse crossmap,
skirmish, coin de lane, wards), `fightReads.test.ts` et `summaryWriterMigration.test.ts` mis à jour. Suite complète :
367 fichiers, 3 802 tests verts ; types propres sur web, node, tests et `web/`.

**Reste à faire, hors de cette session** :
- afficher les catches et leur occasion ratée (Front) : les données sont dans le bloc `fights` du résumé ;
- le commentaire de `hasObjectiveRules` dans `teamTimelineCore.ts` dit encore « la version reste 6 » ;
- appliquer la migration, au feu vert de l'utilisateur.

