# Rapport moteur — Tempo calculator, dead tempo et silent tempo (05/12/2026)

Demande de l'utilisateur (point 5) : un calculateur de temps par zone (river, jungle ennemie, hors de sa lane, lane qui
n'est pas la sienne), en moyenne sur plusieurs parties ; puis une définition mathématique du **dead tempo** (ne rien faire
activement) distincte du **silent tempo** (ne pas prendre de ressource mais préparer quelque chose), avec la
**récompense qui suit** ; enfin un calculateur « dead tempo » dans les Statistiques.

Code : `src/lib/microReview/tempoCalculator.ts` (fonctions pures, `TEMPO_SPEC`), tests
`tests/unit/tempoCalculator.test.ts`, lecture des parties `electron/main/tempoFigures.ts` (IPC `engine:tempo`), affichage
Statistiques › Analyse › onglet **Tempo**.

---

## 1. Ce que les données permettent, et ce qu'elles ne permettent pas

| Donnée | Résolution | Source |
|---|---|---|
| Position d'un champion | exacte à chaque frame (1 / minute) ; entre deux frames, **estimée** avec un rayon de confiance (ancres : kills, objectifs, plates, achats, réapparitions) | `positionTrack.ts` (rapport `RAPPORT_02-12_precision_positions.md`) |
| Position, partie enregistrée | une lecture **par seconde** de la minimap, rayon 500 à 2 300 selon le score | `minimapStore.ts` → `setMinimapPoints` |
| XP, CS de lane, CS de jungle | **par minute** seulement (différence entre deux frames) | frames de la timeline |
| Kills, assists, objectifs, bâtiments, plates | **exacts** (horodatés à la milliseconde) | événements |
| Wards posées / détruites | heure et auteur exacts, **pas de position** | `WARD_PLACED` / `WARD_KILL` |

Ce qui **n'existe pas** dans la timeline et que le moteur ne devine donc pas :
- l'état des vagues et des camps (aucun événement de camp : on ne sait pas si un camp est « up ») ;
- les charges de ward en stock (« il avait une ward et ne l'a pas posée » n'est pas lisible) ;
- l'immobilité : sans minimap, la position entre deux ancres est une estimation qui « bouge » toujours ; on ne peut pas
  dire qu'un joueur était immobile. **Avec** la minimap (1 Hz), si.
- le moment exact où l'XP et le CS ont été pris dans une minute.

Tout ce qui suit dit donc pour chaque mesure **sur quoi** elle repose, et donne une **fourchette** quand la position est
incertaine. Aucune donnée n'est inventée : un échantillon qu'on ne peut pas trancher est compté comme incertain, jamais
rangé d'office.

---

## 2. Échantillonnage

Une partie de durée `T` est lue en échantillons `t_k = k·Δ`, **Δ = 5 s** (`TEMPO_SPEC.stepSec`). Pour chaque `t_k` et le
joueur `p` :
- `vivant(t)` : `p` n'est pas mort à `t` (morts exactes : `CHAMPION_KILL` + temps de réapparition 2026, `gameClock.ts`) ;
- `E(t) = (c, r)` : position estimée `c` et rayon de confiance `r` (`posInfoAt`, `r = 0` sur une ancre exacte) ;
- `Z(q)` : zone d'un point `q` (`zoneOf`, `geometry.ts`) parmi `own-base`, `enemy-base`, `top-lane`, `mid-lane`,
  `bot-lane`, `top-river`, `bot-river`, `own-jungle`, `enemy-jungle`.

Chaque échantillon vaut Δ secondes. Une mesure de temps est `Σ Δ · 1[condition(t_k)]`.

### 2.1 Fourchette par sondage du disque

Pour qu'une zone ne soit jamais affirmée au-delà de ce que la position permet, on sonde le disque de confiance :
`P(t) = { c } ∪ { c + r·(cos θ_j, sin θ_j), j = 0..7 }` (centre + 8 points du cercle, θ_j = j·45°). Pour un prédicat de
zone `φ` :
- **valeur** : `φ(Z(c))` (le centre) ;
- **borne basse** : `φ` vrai pour **tous** les points de `P(t)` (la zone est sûre) ;
- **borne haute** : `φ` vrai pour **au moins un** point de `P(t)` (la zone est possible).

Le temps affiché est la valeur ; `[borne basse, borne haute]` est sa fourchette. Sur une partie avec minimap lue, la
fourchette se resserre d'elle-même (rayons de 500 au lieu de 1 500 à 3 700).

---

## 3. Les quatre temps de zone

Fenêtre : de 0:00 à la fin, échantillons **vivants**, hors base alliée (`Z(c) ≠ own-base`). Le dénominateur de la part est
`A = Σ Δ · 1[vivant ∧ Z(c) ≠ own-base]` (temps vivant hors base).

Zones : `tempoZoneOf` = `zoneOf`, plus le coin des lanes latérales (v2, § 7.2) : un point à moins de 1 200 de la ligne
entre les deux tours extérieures du top ou du bot est sur cette lane.

Lane du joueur, d'après `teamPosition` : TOP → `top-lane`, MIDDLE → `mid-lane`, BOTTOM et UTILITY → `bot-lane`, JUNGLE →
aucune.

| Mesure | Prédicat `φ(z)` |
|---|---|
| **River** | `z ∈ {top-river, bot-river}` (les deux fosses et leurs entrées comprises, `PIT_RIVER_RADIUS`) |
| **Jungle ennemie** | `z = enemy-jungle` |
| **Hors de sa lane** | `z ∉ {own-base, lane du joueur}` ; *sans objet* pour un jungler |
| **Sur une autre lane** | `z ∈ {top-lane, mid-lane, bot-lane} \ {lane du joueur}` ; pour un jungler : toute lane |

Par partie `g` : `S_g` (secondes), `[S_g⁻, S_g⁺]`, et la part `s_g = S_g / A_g`.

**Moyenne sur n parties choisies** : `S̄ = (1/n) Σ S_g` (temps par partie), `s̄ = (1/n) Σ s_g` (part moyenne, chaque
partie pèse autant quelle que soit sa durée), fourchette `[(1/n) Σ S_g⁻, (1/n) Σ S_g⁺]`. Les parties où la mesure est
sans objet (jungler pour « hors de sa lane ») ne comptent pas dans `n` de cette mesure.

---

## 4. Activité d'un instant : combat, ressource, silent tempo, dead tempo

Fenêtre : de **1:30** (`activeStartSec = 90`, premières vagues au contact, camps apparus à 0:55-1:07) à la fin. Chaque
échantillon reçoit **une** classe, dans cet ordre de priorité :

1. **Mort** (`down`) : `¬vivant(t)`. Compté à part : être mort n'est pas du dead tempo.
2. **Base** (`base`) : `c` dans la plateforme (`inBaseBox`) : achats, soins. Compté à part.
3. **Combat** (`combat`) : il existe un `CHAMPION_KILL` `k` avec `t ∈ [k.t − 15 s, k.t + 5 s]` et
   (`p` est tueur, assistant ou victime de `k`, **ou** `‖c − k.pos‖ ≤ 2 000`). 15 s et 2 000 sont les seuils des fights
   validés le 05/12 (`SESSION_SHEET_SPEC.fights` : `gapSec`, `nearRadius`).
4. **Ressource** (`resource`) : prise active d'XP ou de gold, dans l'un de ces cas :
   - un événement de ressource de `p` à ±8 s : objectif épique ou bâtiment (tueur ou assistant), plate (tueur) ;
   - la minute `[f_i, f_{i+1}]` qui contient `t` a `ΔCS_lane > 0`, ou `ΔXP > 0` sans CS de jungle, **et** `c` est sur une
     lane (`top/mid/bot-lane`) ;
   - la minute a `ΔCS_jungle > 0` **et** `c` est à moins de 1 200 du centre d'un camp (`SESSION_SHEET_SPEC.camps.campRadius`).

   Limite : la timeline ne dit pas **quand** dans la minute le CS a été pris ; tout échantillon « sur la ressource » dans
   une minute productive compte. C'est une **borne haute** de la ressource (donc une borne basse du dead tempo).
   Le Carapateur n'a pas de position de camp dans `geometry.ts` : le temps passé dessus n'est pas une ressource ici ; il
   finit en silent tempo (trajet vers la ressource suivante) dans la plupart des cas.
5. Sinon l'instant est **inactif** : ni XP ni gold pris activement, pas en combat. Il reste à décider s'il **prépare**
   quelque chose (silent) ou non (dead).

### 4.1 Silent tempo : un instant inactif qui prépare un événement

Un échantillon inactif est **silent** si l'une des conditions suivantes tient (raison gardée pour l'affichage) :

- **Objectif** (`objective`) : un monstre épique tombe (n'importe quelle équipe) dans les 90 s qui suivent `t`, et `c`
  est à moins de 2 800 de l'endroit où il tombe (`OBJECTIVE_RADIUS`). Mise en place, vision de fosse, attente du spawn.
- **Atteinte** : le prochain moment productif `m` de `p` (échantillon combat ou ressource, ou événement de récompense §4.2)
  arrive à `t_m` tel que
  `0 < t_m − t ≤ 45 s` **et** `t_m − t ≤ ‖c − c_m‖ / v + 10 s`, avec `v = 340` unités/s (vitesse de marche sans bottes,
  basse pour ne pas pénaliser) et `c_m` la position de `p` à `t_m`. Autrement dit, `p` n'a pas eu le temps de faire
  autre chose : il était **en route**. Raison selon `m` : ressource → `transit` (retour en lane, trajet vers un camp),
  combat → `flank` (prise de flank, approche du fight), ward → `vision`, autre récompense → `setup`.
  Avec la minimap seulement : si `p` est **immobile** (tous ses relevés sur [t − 5 s, t + 5 s] dans un cercle de 300 de
  diamètre, au moins 6 relevés), il n'est pas « en route » : la raison `transit` ne s'applique pas (`flank`, `vision`,
  `objective` restent : attendre à couvert avant un engage est une préparation).
- **Récompense** (`reward`, §4.2) : la requalification d'une attente qui paie.

### 4.2 Récompense dans les N secondes

Événements de récompense de `p` (exacts) : `CHAMPION_KILL` (tueur ou assistant), `ELITE_MONSTER_KILL` (tueur ou
assistant), `BUILDING_KILL` (tueur ou assistant), `TURRET_PLATE_DESTROYED` (tueur), `WARD_PLACED` (poseur, type connu),
`WARD_KILL` (tueur).

Une **série inactive** est une suite maximale `[a, b[` d'échantillons ni combat ni ressource (ni mort ni base) : inactifs
ou déjà silent par §4.1. Elle se termine là où le fight ou la ressource commence ; comme un fight s'ouvre 15 s avant son
kill, la récompense se lit **depuis la fin de la série**, pas depuis l'heure du kill. Si une récompense de `p` tombe
après le dernier échantillon inactif `i` de la série et au plus tard à `b + N` (`]t_i, b + N]`), avec **N = 20 s** (`reward.afterSec`), l'attente a payé : les échantillons encore inactifs de
`[max(a, b − 60 s), b[` deviennent silent (raison `reward`). Le plafond de 60 s (`reward.maxRequalifySec`) empêche qu'un
kill requalifie trois minutes d'attente ; au-delà, le début de la série reste dead.

(Écrite d'abord sur les seuls échantillons inactifs, la règle ne requalifiait jamais une attente suivie d'un kill : la
fenêtre de combat et l'atteinte `flank` couvraient déjà les 25 s avant le kill. Le test « wait paid by a kill » l'a
montré ; la série inclut donc le silent de préparation.)

Une série restée dead garde, pour information, le délai de la **prochaine** récompense s'il est sous 60 s
(`nextRewardSec`) : « une récompense est venue 35 s plus tard, trop tard pour compter ».

### 4.3 Dead tempo

**Dead tempo** = échantillons inactifs restés non requalifiés, regroupés en séries. Une série de moins de **10 s**
(`idle.minSec`, deux échantillons) est un battement entre deux actions, pas un temps mort : elle passe en silent (raison
`gap`).

Par partie : `D_g = Σ Δ · 1[classe = idle]`, et sa part `d_g = D_g / W_g` où `W_g` est le temps vivant hors base de 1:30
à la fin. Moyenne sur n parties : `D̄ = (1/n) Σ D_g`, `d̄ = (1/n) Σ d_g`.

**Incertitude** : un échantillon dead dont le rayon de position dépasse 3 700 (`POSITION_SPEC.zoneRadius`) est compté
dans `D_g^?` (« dont incertain ») : sa classe dépend d'une position qu'on ne connaît qu'à la zone près. Le silent tempo de
raison `transit` sans minimap repose sur l'hypothèse que le joueur marchait (on ne peut pas prouver l'immobilité) : il est
compté dans `Silent_g^?`.

### 4.4 Exemples de la demande, et comment ils sont lus

| Situation | Lecture |
|---|---|
| Attend dans un bush sans rien faire, puis rien | dead (série inactive sans récompense dans les 20 s) |
| Attend dans un bush, puis kill / assist dans les 20 s | silent `reward` (60 s au plus requalifiées) |
| Ne bouge plus alors qu'il a déjà une ward posée | dead : une ward posée **avant** ne requalifie pas ; seule une pose ou un clear **après** compte |
| Marche vers la lane après un back ou un roam | silent `transit` tant que le prochain CS est atteignable à la marche |
| Prend un flank avant un fight | silent `flank` |
| Va poser une ward | silent `vision` |
| Se place autour de la fosse avant le drake / baron | silent `objective` |
| « des camps sont up » | **non lisible** (aucun événement de camp) : non utilisé |
| « il a une ward en stock » | **non lisible** (pas de charges dans la timeline) : non utilisé |

---

## 5. Seuils (`TEMPO_SPEC`, version 3 : voir aussi § 8)

| Seuil | Valeur | Origine |
|---|---|---|
| Pas d'échantillon | 5 s | pas des excursions et des camps du moteur |
| Début de l'activité | 1:30 | premières vagues (`SESSION_SHEET_SPEC.prio.firstWaveSec`) |
| Combat : avant / après un kill, rayon | 15 s / 5 s / 2 000 | fights validés 05/12 |
| Ressource : événement à ± | 8 s | à calibrer |
| Ressource : rayon d'un camp | 1 200 | `SESSION_SHEET_SPEC.camps.campRadius` |
| Atteinte : horizon, vitesse, marge | 45 s, 340 u/s, 10 s | à calibrer |
| Objectif : horizon, rayon | 90 s, 2 800 | `OBJECTIVE_RADIUS` |
| Récompense : N, plafond | 20 s, 60 s | à calibrer |
| Série dead minimale | 10 s | à calibrer |
| Immobilité (minimap) | 300 de diamètre sur ±5 s, ≥ 6 relevés | rayon minimap au score 85 (500) |

Les seuils « à calibrer » le seront sur les parties enregistrées (minimap 1 Hz = vérité terrain de l'immobilité et des
trajets) avant toute communication de chiffres comme référence.

---

## 6. Ce qui est affiché (Statistiques › Analyse › Tempo)

- Un sélecteur : **River**, **Jungle ennemie**, **Hors de sa lane**, **Autre lane**, **Dead tempo**.
- La moyenne sur les parties cochées : temps par partie (mm:ss), part du temps, fourchette, nombre de parties, source des
  positions (minimap ou timeline).
- Pour le dead tempo : la répartition combat / ressources / silent / dead / base / mort, les raisons du silent tempo, et
  « dont incertain ».
- La liste des dernières parties (cache local, saison en cours), cochables.

Aucune courbe : des nombres et une barre de répartition. Desktop seulement (cache local des timelines).

---

## 7. Critères : revue (05/12 ; sélection validée par l'utilisateur le jour même, codée au § 8)

Demande : « review le calculateur de tempo et trouver les meilleurs critères, peut-être que ceux que j'ai donnés ne sont
pas bons, voire pas assez ». Tout ce qui suit est une **proposition** : rien n'est ajouté ni retiré de l'onglet sans
décision. Seule la correction de géométrie du § 7.2 est appliquée (c'était un défaut, pas un choix de critère).

### 7.1 Méthode

Sonde `scripts/calibrate-tempo.ts`, sur la copie en lecture seule du cache : **474 parties Riot 16.x de 15 min ou plus,
948 joueurs par rôle**. Pour chaque critère et chaque rôle :
- sa **valeur moyenne** ;
- sa **fiabilité** : largeur de la fourchette, ou part des instants que la position permet de trancher ;
- son **pouvoir de séparation** : écart gagnants − perdants en écarts-types (d de Cohen : 0,2 faible, 0,5 moyen, 0,8
  fort).

**Ce que d ne dit pas.** Un critère qui sépare bien gagnants et perdants peut n'être qu'une **conséquence** de la
victoire : l'équipe qui gagne vit dans la moitié adverse. Un bon critère de tempo doit être (a) mesurable de façon
fiable, (b) lié au résultat, (c) **actionnable** par le joueur. Les trois sont jugés séparément ci-dessous.

### 7.2 Défaut trouvé et corrigé : le coin des lanes latérales était lu « river »

`geometry.laneOf` décrit une lane comme un couloir le long des bords de la carte. Or le top et le bot **coupent le
coin** : la vague se rencontre sur la ligne droite entre les deux tours extérieures, hors de ce couloir.

Mesuré sur les positions **exactes** (frames) des tops et des ADC de 3:00 à 10:00 :

| | n | dans le couloir | sur la lane mais hors du couloir (lu « river ») |
|---|---|---|---|
| Top | 6 671 | 75,9 % | **18,3 %** |
| Bot (ADC) | 6 658 | 75,4 % | **19,9 %** |
| Mid | 6 736 | 88,0 % | 0,4 % |

Conséquence sur les critères de l'utilisateur, avant correction : un top « en river » 21 % de sa phase de lane et « hors
de sa lane » 24 %, sur des positions exactes. C'était faux.

**Correction (appliquée, `TEMPO_SPEC.version` 2, `tempoZoneOf`)** : un point à moins de **1 200** de la ligne entre les
deux tours extérieures d'une lane latérale est sur cette lane. Après correction, toujours sur positions exactes avant
14:00 : top hors de sa lane **6,2 %**, en river 3,1 % ; ADC 6,9 % et 3,6 %.

Le même défaut touche la **prio** du moteur (`lineLevel` exige `laneOf === lane`) : voir
`RAPPORT_REVUE_MOTEUR_05-12.md` § 3.4. Là, la correction change des lectures stockées et reste une proposition.

### 7.3 Les critères de l'utilisateur

Valeurs après correction. « Tranché » = part des instants (avant 14:00) où le disque de confiance est tout entier dans
la zone ou tout entier dehors.

| Critère | Valeur moyenne (partie entière) | Fourchette (largeur, en part du temps) | Tranché avant 14:00 | d gagnants − perdants |
|---|---|---|---|---|
| **River** | top 7,9 % · jungle 24,4 % · mid 11,6 % · ADC 8,7 % · support 15,9 % | 47 à 55 % | 45 à 54 % | 0,42 à 0,89 (jungle 0,89) |
| **Jungle ennemie** | 2,6 à 6,4 % | 39 à 43 % | 58 à 64 % | **1,11 à 1,38** |
| **Hors de sa lane** | top 34 % · mid 42 % · ADC 43 % · support 57 % | **72 à 79 %** | **13 à 18 %** | 0,31 à 0,53 |
| **Autre lane** | top 14 % · mid 16 % · ADC 24 % · support 23 % · jungle 34 % | 55 à 87 % | 12 à 57 % | ≈ 0 (jungle −0,51) |
| **Dead tempo** | top 2,3 % · jungle 7,9 % · mid 3,1 % · ADC 2,0 % · support 2,6 % | 9 à 19 % | — | −0,08 à **−0,46** |

Lecture critère par critère :

**River.**
- *Pertinent* pour le jungler et le support (contrôle de la river, vision, objectifs), peu pour un laner.
- *Mesurable* : sur la timeline seule, un instant sur deux n'est pas tranché ; la fourchette couvre la moitié du temps.
- *Limite* : mélange deux choses opposées, traverser la river pour un objectif et y traîner. Le chiffre seul ne dit pas
  laquelle. Gagner fait aussi monter ce temps (d 0,89 au jungle sur la partie entière, 0,37 avant 14:00).
- *Verdict* : à garder pour jungle et support, **avant 14:00**, en disant l'incertitude.

**Jungle ennemie.**
- *Pertinent* pour le jungler (invade, contre-jungle) et le support (vision profonde).
- *Le piège* : c'est le critère qui sépare le mieux gagnants et perdants (d > 1,1 pour **tous** les rôles), mais c'est
  surtout une **conséquence** : avant 14:00 l'écart tombe à 0,21-0,29. Sur la partie entière, ce temps mesure « qui
  gagne », pas « qui joue bien le tempo ».
- *Verdict* : à garder **avant 14:00 seulement**, pour jungle et support. Sur la partie entière : à retirer de l'affichage
  ou à présenter comme un indicateur d'état de partie, pas de tempo.

**Hors de sa lane.**
- *Pertinent* en phase de lane seulement : après 14:00 tout le monde quitte sa lane (34 à 57 % du temps sur la partie
  entière), le chiffre ne dit plus rien.
- *Mesurable* : c'est le **moins fiable** des quatre. Sur la timeline seule, 13 à 18 % des instants sont tranchés et
  la fourchette couvre les trois quarts du temps. L'interpolation entre deux frames **gonfle** le résultat : top 9,1 %
  estimé contre 6,2 % sur positions exactes (+47 %), mid 18,7 % contre 13,6 % (+38 %).
- *Verdict* : à garder **avant 14:00**, mesuré autrement (§ 7.5, proposition P2). Sans objet pour le jungler.

**Sur une autre lane.**
- *Pertinent* comme mesure de roam : mid et support, avant 14:00 (mid 3,8 %, support 7,1 % sur positions exactes ; top
  0,9 %, ADC 1,9 %).
- *Lien au résultat* : aucun (d entre −0,03 et 0,09 pour les laners). Roamer plus ne fait pas gagner en soi : ce qui
  compte est ce que le roam rapporte. Le moteur a déjà un registre des roams avec leur bilan (`roamLedger.ts`).
- *Verdict* : comme chiffre brut, **à retirer** ou à remplacer par « roams et ce qu'ils ont rapporté » (déjà calculé).
  Pour le jungler, « temps sur les lanes » est un critère de gank ; les perdants y passent plus de temps (d −0,51),
  ce qui ressemble à des ganks sans retour.

**Dead tempo.**
- *Pertinent* pour tous les rôles ; c'est le seul des cinq qui est actionnable tel quel.
- *Mesurable* : oui, avec une réserve. La ressource est une **borne haute** (on ne sait pas quand, dans la minute, le
  CS a été pris), donc le dead tempo affiché est une **borne basse**. Preuve que la ressource est trop large : un top
  retrouverait une ressource 9,5 s après avoir quitté la base, ce qui est impossible à pied.
- *Lien au résultat* : faible à moyen, dans le bon sens (−0,24 à −0,46 ; ADC −0,46, mid −0,35, jungle −0,30), nul au
  top (−0,08).
- *Verdict* : **à garder**. Sa valeur est moins dans le pourcentage que dans la **liste des séries**, à revoir en vidéo
  au bon timer.

**Silent tempo.** Aucun lien au résultat (d 0,01 à 0,26) et c'est attendu : c'est du temps neutre, ni perdu ni gagné.
À garder comme **contrepoids** du dead tempo (ce qui empêche de compter un trajet comme du temps mort), pas comme une
note.

### 7.4 Ce qui manque pour juger le tempo : candidats mesurés

| Candidat | Donnée | Fiabilité | d gagnants − perdants | Actionnable | Verdict |
|---|---|---|---|---|---|
| **Temps mort** (part de la partie passée mort) | kills + temps de réapparition : exact | **exacte** | **−0,89 à −1,35** | oui | **à ajouter** |
| **Resets subis** (part des passages en base qui suivent une mort plutôt qu'un back choisi) | morts + achats : exact | bonne | **−0,60 à −0,92** | oui | **à ajouter** |
| **Présence à l'objectif quand il tombe** | position à trois états | jungle : 67 % tranché ; laners : 42 à 57 % | jungle **1,03**, ADC 0,89, support 0,61, mid 0,45, top 0,46 | oui | **à ajouter**, avec « non tranché » |
| **Jungle : CS de jungle face au jungler adverse** à 10 et 15 min | frames : exact | **exacte** | 0,40 et **0,66** | oui | **à ajouter** (jungler) |
| **Part productive par phase** (ressource + combat) | classes du calculateur | moyenne (ressource = borne haute) | avant 14:00 : ≈ 0 ; 14-25 : ≈ 0 ; après 25:00 : 0,23 à 0,47 | oui | à ajouter **après 25:00 seulement** |
| Présence à la fosse **30 s avant** l'objectif | position à trois états | **faible** : prouvée 5 à 17 % du temps, non tranchée ~50 % | 0,28 à 0,43 | oui | **minimap seulement** |
| Temps entre deux ressources | classes, pas de 5 s | faible | −0,25 à 0,27, sans cohérence | oui | **à écarter** sur la timeline |
| Tempo perdu après une mort / un back (retour à la ressource) | classes | **faible** (9 à 20 s, valeurs impossibles pour un trajet) | ≈ 0 | oui | **à écarter** sur la timeline ; minimap seulement |
| Fenêtres de back mal placées | achats (exacts) + heures d'apparition | bonne | non mesuré ici | oui | **déjà dans le moteur** (`tradeRecall` : back 0 à 35 s avant une apparition) : à brancher dans l'onglet |
| Pathing du jungler comparé à l'adverse | aucun événement de camp | **faible** : on a le CS par minute et la position chaque minute, pas l'ordre des camps | — | oui | partiel : CS de jungle, camps adverses pris (`enemyCampsTaken`), moitié de carte à chaque frame ; l'ordre des camps n'est pas lisible |

Deux remarques sur ces chiffres :
- **Temps mort** et **resets subis** séparent le mieux, et ce n'est pas qu'un effet de la victoire : chaque mort coûte sa
  réapparition, le trajet, et rend le prochain passage en base subi au lieu de choisi. C'est du tempo au sens strict, et
  c'est exact.
- Les **backs par 10 min** sont plus nombreux chez les gagnants (d 0,32 à 0,42) : ils choisissent leurs resets, les
  perdants les subissent. Le nombre de backs seul n'est donc pas un défaut.

### 7.5 Sélection proposée, classée par valeur pour le joueur puis par fiabilité

| Rang | Mesure | Rôles | Fiabilité | Seuil / définition | Limite |
|---|---|---|---|---|---|
| 1 | **Temps mort** : part de la partie passée mort, depuis 1:30 | tous | exacte | morts et réapparitions 2026 | niveaux 19-20 lus comme 18 (`gameClock`) |
| 2 | **Dead tempo** : part du temps actif + liste des séries à revoir | tous | estimée (borne basse) | § 4 ; séries ≥ 10 s | ressource trop large ; à calibrer sur la minimap |
| 3 | **Resets subis** : part des passages en base qui suivent une mort | tous | bonne | base après mort / base après back | un back forcé par des PV bas compte comme choisi |
| 4 | **Présence à l'objectif** : part des monstres épiques où le joueur est à ≤ 2 800 quand il tombe | jungle, support, ADC d'abord | jungle bonne ; laners moyenne | trois états, « non tranché » affiché | ne dit pas si y être était le bon choix (crossmap) |
| 5 | **Jungle face à l'adverse** : écart de CS de jungle à 10 et 15 min, camps adverses pris | jungle | exacte | frames | l'ordre des camps n'est pas lisible |
| 6 | **Zones en phase de lane** (1:30-14:00) : river et jungle ennemie (jungle, support) ; hors de sa lane (laners) | selon rôle | timeline : faible ; minimap : bonne | § 3, coin de lane corrigé | voir P2 |
| 7 | **Part productive après 25:00** | tous | moyenne | ressource + combat / temps vivant hors base | moins d'une partie sur deux dure assez |
| 8 | **Backs mal placés** (`tradeRecall`) | tous | bonne | back 0 à 35 s avant une apparition | déjà calculé, à afficher |

**Propositions de méthode, liées à cette sélection :**

- **P1. Couper les zones à 14:00.** Les quatre temps de zone sont calculés avant 14:00 ; après, ils mesurent l'état de la
  partie.
- **P2. Sans minimap, mesurer les zones sur les frames exactes** (une position par minute, de 2:00 à 13:00) au lieu
  d'interpoler : 12 instants exacts par partie, donc ~240 sur 20 parties. C'est **sans biais** (l'interpolation gonfle
  « hors de sa lane » de 38 à 47 %) et l'incertitude devient celle d'un échantillon, qu'on sait chiffrer. Avec la
  minimap : le calcul actuel, à la seconde.
- **P3. Retirer « autre lane » comme chiffre brut** (aucun lien au résultat) ; garder le registre des roams.
- **P4. Garder « jungle ennemie » avant 14:00 seulement.**
- **P5. Ne pas afficher sur la timeline seule** : présence 30 s avant l'objectif, temps entre deux ressources, retour
  après une mort ou un back. Ils attendent la minimap.

### 7.6 Ce que la revue ne permet pas de dire

- d compare gagnants et perdants **des mêmes parties** ; il ne dit pas si un joueur qui améliore un critère gagne plus.
  Il faudrait suivre un même joueur dans le temps.
- Aucune des mesures « à la seconde » (immobilité, trajets, arrivée avant un objectif) n'a pu être vérifiée contre la
  minimap : 5 parties lues, lecture partielle. Les seuils du § 5 marqués « à calibrer » le restent.
- Les rangs du § 7.5 sont un jugement (valeur pour le joueur × fiabilité), pas un calcul.

---

## 8. Sélection codée (05/12, `TEMPO_SPEC` version 3)

L'utilisateur a validé toute la sélection du § 7.5 (« Yes, all of them ») : rangs 1 à 8 et P1 à P5. Ce qui suit est ce
qui est codé ; les §§ 3 et 6 décrivent l'état d'avant pour les zones et l'affichage.

### 8.1 Les dix mesures

| Mesure (`TempoMeasure`) | Définition par partie | Moyenne sur n parties | Fourchette affichée |
|---|---|---|---|
| `downTime` Temps mort | secondes mort depuis 1:30 / durée depuis 1:30 | moyenne des parts | aucune (exact) |
| `deadTempo` Dead tempo | § 4 : inactif non requalifié / temps actif | moyenne des parts | − « position incertaine », + « trajets supposés » |
| `forcedResets` Resets subis | passages en base après une mort / tous les passages en base | **cumul** : Σ après mort / Σ passages | marge d'échantillon à 95 % |
| `objectivePresence` Présence à l'objectif | monstres épiques tombés, joueur vivant : prouvé à ≤ 2 800 / tous | **cumul** | de « prouvé » à « prouvé + non tranché », plus la marge d'échantillon |
| `jungleDiff` Jungle face à l'adverse | CS de jungle − celui du jungler adverse à 15:00 (jungler seulement) ; à 10:00 et camps adverses pris en détail | moyenne | ± 1,96 × écart-type / √n |
| `river` | part du temps vivant hors base en river, 1:30-14:00 ; **jungle et support** | moyenne des parts | § 8.2 |
| `enemyJungle` | idem, jungle adverse ; **jungle et support** | moyenne des parts | § 8.2 |
| `offLane` | idem, hors de sa lane ; **top, mid, ADC, support** | moyenne des parts | § 8.2 |
| `productiveLate` Productif après 25:00 | (ressource + combat) / temps vivant hors base après 25:00 ; partie ignorée sous 2 min de ce temps | moyenne des parts | aucune |
| `badRecalls` Backs avant un spawn | backs choisis lancés ≤ 35 s avant l'apparition d'un monstre épique / backs choisis | **cumul** | marge d'échantillon |

- **Passage en base** : une suite d'échantillons « base » ; il suit une mort quand l'échantillon d'avant est « mort ».
- **Back choisi** : premier achat d'une visite au shop (achats à moins de 30 s = même visite), après 1:00, joueur vivant
  pendant la minute d'avant. Le recall est lancé 8 s avant l'achat. Seuils repris de `DETECTOR_SPEC.tradeRecall`.
- **Apparitions** (`epicSpawns`, horloge 2026 de `DETECTOR_SPEC.spawns`) : dragon 5:00 puis 5 min après chaque kill ;
  après la 4ᵉ prise d'une équipe (âme), l'Ancestral 6 min plus tard puis 6 min après chaque kill ; larves 8:00 ; Herald
  15:00 ; Baron 20:00 puis 6 min après chaque kill.
- **Cumul plutôt que moyenne des parts** pour les trois mesures de comptage : une partie à 3 objectifs ne dit presque rien
  seule ; on additionne les événements des parties cochées.

### 8.2 Zones : avant 14:00, et sans minimap sur les frames exactes (P1, P2)

- Fenêtre : de 1:30 à 14:00 (`zones.fromSec`, `zones.untilSec`).
- **Avec minimap** : un échantillon toutes les 5 s dans la fenêtre, fourchette par sondage du disque (§ 2.1).
- **Sans minimap** (`zones.method = 'frames'`) : les positions **exactes** des frames, minutes 2 à 13, joueur vivant et
  hors de sa base ; chaque frame vaut 60 s. Aucune estimation : dans une partie la valeur est exacte sur l'échantillon.
  La fourchette de la moyenne est la marge à 95 % d'une part `p` lue sur `N` frames cumulées :
  `1,96 × √(p(1 − p) / N)`. Sur 20 parties, N ≈ 240.
- Le coin des lanes latérales est lu comme la lane (§ 7.2).

### 8.3 Ce qui a été retiré

- « Sur une autre lane » comme chiffre (P3). Le registre des roams (`roamLedger.ts`) n'est pas touché.
- Les zones après 14:00 (P1, P4).
- Rien « à la seconde » n'est affiché sans minimap (P5) : ni immobilité, ni temps entre deux ressources, ni retour après
  une mort ou un back. Le « trajet supposé » du silent tempo reste un calcul interne, donné comme borne haute du dead
  tempo.

### 8.4 Affichage (Statistiques › Analyse › Tempo)

- Un tableau des dix mesures : moyenne, fourchette, fiabilité, nombre de parties où la mesure s'applique. La ligne
  cliquée est la mesure choisie.
- Le détail de la mesure : sa définition, sur quoi repose la moyenne, et selon la mesure :
  - dead tempo : la répartition ressources / combat / silent / dead et **les séries à revoir**, les plus longues
    d'abord, avec « Revoir » qui ouvre l'enregistrement 5 s avant la série (désactivé sans enregistrement) ;
  - backs avant un spawn : la liste des backs, avec « Revoir » ;
  - jungle : l'écart à 10:00 et les camps adverses pris.
- La liste des 20 dernières parties de la saison, cochables, avec la valeur de la mesure pour chacune.
- Vérifié dans le harness à 1024 × 768, 1440 × 900 et 1920 × 1080 : la page ne défile pas.

### 8.5 Limites qui restent

- Dead tempo et part productive reposent sur une ressource lue trop large (§ 7.3) : à calibrer sur la minimap.
- Un back avant un spawn n'est pas toujours une faute ; le moteur ne lit pas ici les PV ni qui conteste (la règle
  complète `tradeRecall` du détecteur le fait, avant 14:00 seulement).
- La présence à l'objectif ne dit pas si y être était le bon choix (crossmap).
- Les niveaux 19-20 sont lus comme 18 pour le temps de réapparition (`gameClock`).

