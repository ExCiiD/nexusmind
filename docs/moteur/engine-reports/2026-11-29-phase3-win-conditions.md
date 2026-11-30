# Phase 3 : jouer autour de la win condition (calibrage)

_29/11/2026, session Engine. Go de l'utilisateur le 29/11 (phase 3 après la phase 2). Base : concept du 27/11 et
réponses W1 à W5 (`DECISIONS.md` ; rapport `2026-11-27-prio-crossmap-duo.md` § 3ter et § 3ter.6, qui prime). Calibrage
en lecture seule sur une copie du cache : **488 parties 16.x**, les deux équipes (**976 vues d'équipe**, 4 880
parties-joueur). Aucun code applicatif, aucun commit. Script et sortie complète dans le dossier de notes du Chief :
`engine-calib-wincon-29-11.ts`, `calibration-wincon-29-11.txt` (à porter par le Back dans `scripts/` au moment du code)._

**En bref.**
- La formule validée (`fedScore` ≥ 2 000, sortie sous 1 000, 3 relevés) trouve une win condition dans **86 %** des
  équipes et fait d'un joueur sur trois (34,6 %) un « leader » : trop large pour un ×2. **À 3 000 / 1 500** : 75 % des
  équipes, 26 % des parties-joueur, et la règle « mort seul loin de la win condition » sépare nettement mieux. C'est la
  recommandation principale (Q1).
- **Mort seul loin de la win condition** : objectif ou tour perdu dans la minute **+ 12 à 16 points** par rapport à une
  mort seule près d'elle, équipe devant comme derrière. Tag justifié.
- **Mort seul face à la win condition adverse** : le cas le plus lourd de tout le calibrage (objectif perdu 64 %,
  − 1 470 or en 3 min, partie gagnée 26 %). Tag justifié.
- **Absent du fight de la win condition** : une absence seule ne change rien (fight perdu 33 % contre 32 %) ; deux
  absents ou plus, oui (39-44 %). Chiffre d'équipe, **pas de tag individuel**.
- **Exemption de la phase 2** confirmée : 38 des 69 cas nets du top « seul sans pression » sont des tops qui **sont** la
  win condition ; sans eux, les 31 restants prennent l'objectif 25,8 % du temps (52,6 % pour les autres objectifs).
- **Côté à jouer** : un objectif du côté de la win condition est pris 55 % du temps, de l'autre côté 42 %. La règle du
  § 3ter.5 (dès 14:00, l'objectif à jouer est du côté de la win condition) est confirmée.
- **Support à dégâts** (W1) : 8,3 % des supports sont éligibles, mais la formule (écart à l'équipe) ne les fait presque
  jamais monter : 4 win conditions supports sur 976 équipes à 2 000, **0** à 3 000.

## 1. Ce qui est calculé (rappel de la spec, inchangée sauf seuils)

- `fedScore(p, minute)` = ½ (or + XP du joueur − or + XP de son vis-à-vis) + ½ (or + XP du joueur − moyenne or + XP des
  4 autres). Lu à chaque relevé de minute dès **10:00**.
- **Entrée** : `fedScore` ≥ seuil d'entrée sur **3 relevés de suite** ; **sortie** : sous le seuil de sortie sur 3 relevés
  (hystérésis). Au plus **3** à la fois ; au-delà, aucune (toute l'équipe est devant, le concept ne départage rien).
- **Support** (W1) : éligible si son champion est un support à dégâts (`DAMAGE_SUPPORTS`, liste tenue par patch :
  Zyra, Lux, Zoe, Vel'Koz, Brand, Xerath, Swain, Hwei, Senna, Seraphine, Karma, Neeko, Morgana, Mel…) **et** ≥ 18 % des
  dégâts aux champions de l'équipe, ou ≥ 25 % quel que soit le champion (`damageStats` des relevés).
- **Mort seul** : aucun allié vivant à moins de 2 500. **Loin** : à plus de 5 000 de **toutes** les win conditions
  vivantes (W4). **Trade exclu** : le joueur a fait un kill ou une plaque dans les 30 s avant.
- **Fight** : kills à moins de 3 000 et à moins de 20 s les uns des autres. Allié **éligible** : vivant, hors base, à
  moins de 8 000 du fight à son début. **Absent** : ni tueur, ni victime, ni assist, ni à moins de 3 000 d'un kill.
- Fenêtre « jouer autour » : **dès 14:00**, garbage time exclu **seulement après 20:00** (décision du 28/11).
- **Win condition adverse** (W5) : même calcul pour l'équipe d'en face.

## 2. Combien de win conditions

| Seuils (entrée / sortie) | Équipes avec une win condition | Minutes dès 14:00 avec 0 / 1 / 2 / 3 | Bascules par partie | Parties-joueur « leader » | Victoires avec / sans |
|---|---|---|---|---|---|
| 2 000 / 1 000 (validé le 27/11) | 86,5 % | 20 / 41 / 30 / 8 % | 1,01 | **34,6 %** | 56,0 % / 11,4 % |
| 2 500 / 1 250 | 81,4 % | 30 / 42 / 24 / 5 % | 0,78 | 30,3 % | 58,6 % / 12,6 % |
| **3 000 / 1 500 (proposé)** | **75,2 %** | **39 / 39 / 19 / 3 %** | **0,59** | **26,3 %** | 61,9 % / 14,0 % |

Rôles des win conditions (2 000) : top 492, jungler 414, mid 404, ADC 376, support 4. Une équipe sans aucune win
condition gagne 11-14 % du temps : le concept décrit bien qui porte la partie.

**Lecture** : à 2 000, une équipe a presque toujours une ou deux win conditions ; le ×2 du leader toucherait un tiers des
parties de chaque joueur et 14,4 % de toutes ses morts. À 3 000, c'est un quart des parties et 9,2 % des morts, avec
moins de bascules (0,59 par partie) : plus lisible et plus juste pour « ses erreurs comptent double ».

## 3. Mort seul loin de la win condition (`died-far-from-wincon`)

Morts dès 14:00 d'un joueur qui n'est pas la win condition, une win condition vivante, trades exclus. Conséquence
mesurée : objectif ou tour perdu dans les 60 s, écart d'or d'équipe de −1 min à +2 min.

| Seuils 3 000 / 1 500 | n (pour 100 parties-joueur) | Objectif / tour perdu | Écart d'or | Partie gagnée |
|---|---|---|---|---|
| **Seul, loin (> 5 000)** | 355 (7,3) | **50,4 %** | − 521 | 59,2 % |
| Seul, près | 185 (3,8) | 36,8 % | − 393 | 54,6 % |
| Pas seul | 1 386 (28,4) | 50,6 % | − 604 | 51,7 % |
| Seul loin, équipe devant / derrière | 243 / 112 | **46,9 % / 58,0 %** | − 544 / − 474 | — |
| Seul près, équipe devant / derrière | 113 / 72 | 31,0 % / 45,8 % | − 214 / − 673 | — |

À 2 000 / 1 000 : 515 morts (10,6 pour 100), 50,1 % contre 43,9 % près (+ 6 points seulement). **Le seuil de 3 000 double
l'écart** (+ 13,6 points ; + 16 devant, + 12 derrière).
Distance : 4 000 donne les mêmes taux avec plus de cas (598) ; 6 500 efface la différence (48,8 % contre 47,3 %). **5 000
est gardé.**

**Proposé** : tag `died-far-from-wincon`, gravité 2, dès 14:00, seuils 3 000 / 1 500 et 5 000. Ordre de lecture d'une mort
(inchangé) : duo → late game (phase 2) → mort face à la win condition adverse → mort loin de la win condition → lectures
existantes.

## 4. Mort seul face à la win condition adverse (`died-alone-to-enemy-wincon`)

| Seuils 3 000 / 1 500 | n (pour 100) | Objectif / tour perdu | Écart d'or | Partie gagnée |
|---|---|---|---|---|
| **Seul, tué par la win condition adverse** | 515 (10,6) | **63,5 %** | **− 1 472** | **25,8 %** |
| idem, équipe devant / derrière | 188 / 327 | 54,8 % / 68,5 % | − 1 492 / − 1 461 | 36,7 % / 19,6 % |

Le coût tient équipe devant comme derrière : ce n'est pas seulement « l'équipe perdait déjà ». La win condition adverse
tue 41 % de nos joueurs quand elle existe (11 711 morts lues). **Proposé** : tag, gravité 2 (3 si objectif perdu dans les
60 s), comme au § 3ter.6. À 10,6 pour 100 parties-joueur, c'est le plus fréquent des nouveaux tags : à surveiller dans la
relecture vidéo (une partie de ces morts sont des picks inévitables).

**Chiffres adverses** (stats de session, sans tag) : fights de la win condition adverse (6 115) : morte dans 39,0 %,
**en 1re ou 2e de son équipe dans 35,0 %** (le « focus ») ; kills sur elle 2 576 ; nos morts qu'elle cause 41,0 %. Les
ganks sur sa lane et le jeu à l'opposé restent comme prévu au § 3ter.6 (non recalibrés ici).

## 5. Fights de la win condition (`missed-wincon-fight`)

| Seuils 2 000 / 1 000 | Fights | Fight perdu | Win condition morte |
|---|---|---|---|
| Aucun allié éligible absent | 2 265 | 32,1 % | 37,7 % |
| 1 absent | 1 353 | 33,9 % | 30,7 % |
| 2 absents ou plus | 979 | **43,6 %** | 40,7 % |

À 3 000 : 31,2 % / 33,0 % / 39,1 %. Participation des alliés éligibles : support 74-77 %, jungler 70-71 %, mid 62-64 %,
ADC 61-64 %, top 58-61 %.

**Lecture** : une absence isolée ne coûte rien de mesurable (le joueur farmait, tenait une wave, avait un TP) ; c'est
l'équipe qui arrive à moitié qui perd le fight. Un tag individuel ferait ~1 000 erreurs pour un effet nul. **Proposé** :
pas de tag ; chiffre de session « fights de ta win condition rejoints : x / y » et chiffre d'équipe « fights joués à 3 ou
moins autour de la win condition : n (perdus x %) ».

## 6. Exemption « le top est la win condition » (tag de la phase 2)

`late-split-no-pressure` (cas nets : seul côté objectif, seul au mid, split sans pression ; jamais pour un tank) :

| Seuils | Cas nets | dont top = win condition | Objectif pris, top win condition | Objectif pris, sinon |
|---|---|---|---|---|
| 2 000 / 1 000 | 69 | 38 (55 %) | 39,5 % | **25,8 %** |
| 3 000 / 1 500 | 69 | 29 (42 %) | 41,4 % | **27,5 %** |

**Proposé** : le tag ne s'applique pas quand le top est une win condition à l'heure de référence de l'objectif (l'équipe
doit jouer autour de lui, pas l'inverse). Les cas restants sont nets (26-28 % d'objectifs pris contre 52,6 % pour les
autres lectures du top). Même exemption pour l'ADC « seul en sidelane » s'il est la win condition ? Non : le § 3ter.5
prévoit l'inverse (+ 1 de gravité), et un ADC fed seul en sidelane avant un Baron reste une erreur.

## 7. Côté à jouer dès 14:00

Objectifs dès 14:00 avec une ou des win conditions toutes du même côté de la carte (hors mid) :

| Seuils | Objectif du côté de la win condition | Objectif à l'opposé |
|---|---|---|
| 2 000 / 1 000 | 584 : pris **55,5 %** | 270 : pris **41,5 %** |
| 3 000 / 1 500 | 416 : 54,6 % | 196 : 43,9 % |

Confirmé : dès 14:00, l'objectif « à jouer » est celui du côté de la win condition (remplace `sideEdge`), et
`objective-wrong-side` lit ce côté. Win conditions de deux côtés : `sideEdge` départage (W4).

## 8. Ce que le moteur produit (mise à jour du § 3ter.6)

| Élément | Avant (27/11) | Proposé après calibrage |
|---|---|---|
| Seuils `fedScore` | 2 000 / 1 000 | **3 000 / 1 500** (Q1) |
| Support win condition | liste + 18 % ou 25 % | inchangé, mais en soloQ il ne devient presque jamais win condition (Q2) |
| `died-far-from-wincon` | tag | tag, gravité 2 |
| `missed-wincon-fight` | tag après vidéo | **chiffres seulement** (individuel et équipe) |
| `died-alone-to-enemy-wincon` | tag | tag, gravité 2 / 3 |
| ×2 du leader | erreurs auto pendant le statut | inchangé, sur 26 % des parties-joueur à 3 000 |
| Phase 2, top | `late-split-no-pressure` | + exemption top = win condition |
| Côté à jouer dès 14:00 | côté de la win condition | confirmé |

Livraison comme les phases 1 et 2 : frise de la win condition, chiffres et poids calculés et stockés, tags désactivés
jusqu'à la relecture vidéo. **Relecture vidéo** : 20 `died-far-from-wincon`, 20 `died-alone-to-enemy-wincon`, 10 parties
où l'utilisateur dit qui était la win condition (accord ≥ 80 % avec la frise). **Effort** : Back ≈ 2,5 j (frise et
hystérésis, poids `weight` / `weightReason` sur les erreurs, 2 tags, chiffres adverses, exemption de la phase 2, côté à
jouer, script de calibrage, tests) ; Front ≈ 1,5 j (badge et explication ×2, frise, chiffres) ; le choix du coach en
équipe (W3) demande en plus une migration + revue Cyber (≈ 1 j Back, 0,5 j Front, 0,5 j Cyber).

## 9. Questions pour l'utilisateur (avec recommandation)

1. **Seuils de la win condition** : passer de 2 000 / 1 000 à **3 000 / 1 500** ? À 2 000, 86 % des équipes ont une win
   condition et un joueur sur trois est « leader » (×2 sur ses erreurs) ; à 3 000, 75 % et un sur quatre, et la mort loin
   d'elle coûte nettement plus (+ 14 points d'objectif perdu au lieu de + 6). **Recommandation : 3 000 / 1 500.**
2. **Support win condition** : la formule (écart à la moyenne de l'équipe) ne fait presque jamais monter un support, même à
   dégâts (0 à 4 cas sur 976 équipes). Faut-il une voie à part (ex. support à dégâts avec ≥ 25 % des dégâts de l'équipe =
   win condition dès que l'équipe a un écart positif) ? **Recommandation : non pour l'instant** ; en soloQ le support à
   dégâts qui porte la partie est rare, et une voie à part ajouterait une règle sans données pour la valider.
3. **Absent du fight de la win condition** : chiffres seulement (pas de tag individuel), puisqu'une absence isolée ne
   change pas l'issue du fight et que seule l'équipe à moitié présente perd ? **Recommandation : oui, chiffres seulement.**
4. **Mort seul face à la win condition adverse** : tag dès la livraison (après vidéo) malgré sa fréquence (10,6 pour 100
   parties-joueur) ? **Recommandation : oui**, c'est le signal le plus fort du calibrage ; la relecture vidéo dira s'il
   faut exclure les picks inévitables (ex. tué par la win condition adverse en moins de 2 s).
5. **Exemption de la phase 2** : le top win condition n'est jamais tagué « seul sans pression » ; l'ADC win condition
   « seul en sidelane » le reste (gravité + 1). **Recommandation : oui aux deux.**
6. **Ordre des lectures d'une mort** : duo → late game → face à la win condition adverse → loin de notre win condition →
   lectures existantes. **Recommandation : oui** (le plus précis d'abord, une mort = une lecture).

## 10. Implémentation (29/11, après accord de l'utilisateur)

L'utilisateur a suivi les six recommandations du § 9 (`DECISIONS.md`, 29/11) : seuils 3 000 / 1 500, pas de voie à part
pour le support, absences de fight en chiffres seulement, tag face à la win condition adverse, exemption du top et
gravité + 1 de l'ADC, ordre des lectures d'une mort.

**Code (Engine, rien de commité)** :
- `src/lib/microReview/winCondition.ts` (nouveau, pur) : `WINCON_SPEC` (3 000 / 1 500, 3 relevés, 3 au plus, support à
  dégâts 18 % / 25 %, dès 14:00, garbage après 20:00, seul = 2 500, loin = 5 000, trade 30 s, fight 3 000 / 20 s, portée
  8 000) ; `fedScoreAt`, `winconStints` (frise avec hystérésis), `winconsAt`, `leaderWeight` (×2 et `WeightReason`),
  `winconBlock` (morts classées et tag proposé, fights de nos win conditions, chiffres de la win condition adverse : fights,
  morte, morte en 1re / 2e, takedowns par joueur, nos morts causées = tueur ou ≥ 40 % des dégâts reçus).
- `src/lib/microReview/championClasses.ts` : `DAMAGE_SUPPORTS`, `isDamageSupport`.
- `src/lib/microReview/objectiveRules.ts` **v3** : bloc `wincon` ; ordre « une mort, une lecture » (une mort lue par le
  duo avec une faute, ou par le late game « mort seul en sidelane », perd son tag de win condition) ;
  `late.top.winCondition` / `late.botlane[].winCondition` ; `lateTopFlagged` faux pour un top win condition ;
  `edge.winconSide`, et `edge.favoured` = ce côté dès 14:00 (sinon `sideEdge`) ; `tagsEnabled.wincon: false`.
- `src/lib/objectiveRuleFigures.ts` : `RuleCounts.wincon` (joueur / équipe, sommé ; un ancien `RuleCounts` compte 0).
- Poids ×2 : `computeTiers` (`mistakeTiers.ts`, `TIER_VERSION` **2**) ajoute `weight` / `weightReason` aux erreurs
  détectées faites pendant le statut, jamais aux anodines ; `electron/main/mistakeTiers.ts` les garde dans la table locale
  `MistakeTierCache` (colonne `weight` ajoutée sur place, table dérivée jamais synchronisée : pas de migration) et
  `tierFields` les renvoie au Labo ; type dans `mistakeInsights.ts`. `mistakeAutoDetect.ts` n'est pas touché.
- Tests : `tests/unit/winCondition.test.ts` (18) ; `scripts/calibrate-win-conditions.ts` (lit le module ; sortie dans le
  dossier de notes du Chief, `calibration-wincon-29-11-module.txt`).
- Contrat Front : addendum « win conditions » du 29/11 dans `docs/contracts/player-session-stats.md`.

**Chiffres avec le code final** (488 parties, 976 vues d'équipe, 1,6 ms par bloc) : win condition dans 75,2 % des
équipes, leader 26,3 % des parties-joueur ; mort seul loin 355 (7,3 pour 100), objectif perdu 50,4 % contre 36,8 % près ;
mort seul face à la win condition adverse 459 (9,4 pour 100), 63,2 %, − 1 445 or, 25,5 % de victoires ; après l'ordre des
lectures, 324 et 424 restent tagués. Fights : 31,2 / 33,0 / 39,1 % perdus avec 0 / 1 / 2+ absents. Win condition
adverse : morte dans 39,0 % de ses fights, en 1re / 2e dans 35,0 % ; elle cause 52,2 % de nos morts (tueur ou ≥ 40 % des
dégâts). Exemption : 29 tops win condition retirés du tag, 40 restent tagués (27,5 % d'objectifs pris). Côté à jouer :
59,1 % pris du côté de la win condition, 47,4 % à l'opposé.

**En attente** : W3 (choix du coach après une partie d'équipe : migration, IPC, revue Cyber) ; affichage Front ;
relecture vidéo puis activation des tags ; ganks sur la lane de la win condition adverse et « jeu à l'opposé » (§ 3ter.6,
non codés : les chiffres adverses actuels se limitent aux fights, takedowns et morts causées).
