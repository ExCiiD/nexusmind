# Refonte v2 : le coût en or des erreurs, la gravité, les moments, la courbe et les références de rang

_29/11/2026, session Engine. Demande du Chief : données moteur pour la refonte v2 (maquettes `docs/design/refonte-ui/v2/`,
vocabulaire de gravité `DIRECTION.md` « Système de design v2 » § V1), et calage des seuils du V1 demandé par Graphic.
Code relu en lecture seule : `mistakeTiers.ts` (coût du « sillage »), `fundamentalsRadarCore.ts` (radar),
`winProbability.ts`. Calibrage en lecture seule sur une copie du cache : **488 parties 16.x avec timeline** (4 880
parties-joueur, **30 810 erreurs détectées**) et **1 787 parties classées solo 16.x** de plus de 15 min (fin de partie
seulement). Aucun code applicatif, aucun commit. Script et sortie : dossier de notes du Chief,
`engine-calib-gold-29-11.ts`, `calibration-gold-refonte-29-11.txt`._

**En bref.**
- **Le coût en or d'une erreur existe déjà** : c'est le coût du sillage des tiers du 28/11 (prime, farm perdue,
  plaques, tours, objectifs plafonnés par la courbe et le crossmap, moins ce qu'on reprend, fights partagés). Médiane
  322 g par erreur, 2 327 g par partie (1 259 g dans les victoires, 3 811 g dans les défaites).
- **Les seuils fixes du V1 (1 000 / 400 / 150 g) ne tiennent pas dans le temps** : 0,2 % de fatales avant 10:00, 27 à 31 %
  après 20:00, parce qu'une mort coûte quatre fois plus cher en fin de partie. **Proposé : des seuils qui suivent l'heure**,
  sur la courbe déjà validée des tiers (700 g à 5:00, 1 600 à 25:00, 3 000 à 35:00) : fatale ≥ F(t), grave ≥ 0,45 F(t),
  moyenne ≥ 0,2 F(t). Résultat : 7,4 % fatales, 24,7 % graves, 22,3 % moyennes, 45,6 % anodines, et des victoires qui
  descendent nettement d'un cran à l'autre (55,8 → 44,1 → 34,5 → 15,6 %).
- Cette gravité **remplace les tiers** et **règle la question « critique » en attente** (V1 à V4 du 28/11) : « grave »
  mesure le coût d'équipe, plus l'écart de lane qui ne séparait pas.
- **Bon moment `!`** : un fight dont le joueur est le tueur, net ≥ F(t) pour son équipe : **1,45 par partie**, 37 % des
  parties sans aucun, 66 % de victoires quand il y en a un. À 400 g fixe, il y en aurait 5 par partie (pas rare du tout).
- **Courbe d'avance en or** : déjà calculée par minute (`teamGap` des tiers) ; à exposer telle quelle.
- **Références de rang à 0 €** : tout de suite, les **lobbies du cache** (Émeraude / Diamant d'après les rangs suivis) ;
  pour un vrai « Émeraude mid », un **script de dev une fois par patch** sur l'API Riot (gratuite), résultat figé en JSON
  dans l'app. Aucune requête à l'exécution, aucun hébergement.

## 1. Le coût en or de chaque erreur

### 1.1 Mesure

`coût = coût d'équipe du sillage` (`wakeCost(...).team`, `mistakeTiers.ts`), déjà calculé pour chaque erreur datée :
- une **mort** : de la mort à la réapparition + 30 s ; une erreur **sans mort** : 60 s depuis l'erreur ;
- prime + shutdown, farm perdue pendant la mort, plaques, tours, objectifs (valeur `winZ`, **plafonnée par la baisse
  réelle de l'écart d'or sur 3 min et diminuée de ce qu'on a pris en crossmap**, décision du 28/11), kills adverses
  dans le même fight, moins ce que notre équipe reprend ;
- un fight se partage entre nos morts (la première porte le 4 contre 5) ; une mort alliée ailleurs n'est jamais imputée.

C'est la même mesure que les tiers : une seule notion de « coût », pas deux.

### 1.2 Ce que donne le cache

| Mesure | Valeur |
|---|---|
| Coût par erreur | p25 16 g · **médiane 322 g** · p75 670 · p90 1 282 · p97 2 266 ; moyenne 503 ; 23 % ≤ 0 |
| Morts | médiane 489 g, p75 908 |
| Erreurs sans mort (vision, trinket, retard) | médiane **0 g**, p75 120, p90 460 |
| Par tranche d'heure (médiane / p90) | 0-10 : 120 / 488 · 10-20 : 331 / 1 040 · 20-30 : 490 / 1 899 · 30+ : 555 / 2 316 |
| Par partie (perdu sur ses propres erreurs) | **médiane 2 327 g** (p25 880, p75 4 619) ; victoires 1 259 g, défaites 3 811 g ; 6 erreurs détectées par partie |

Par tag (médiane / p75) : `death-before-objective` 643 / 1 218 · `unused-gold` 625 / 1 066 · `caught-out` 574 / 1 030 ·
`solo-baron-died` 561 / 1 346 · `overstay` 450 / 742 · `bad-trade` 361 / 467 · `dove-tower` 361 / 575 ·
`bad-positioning` 360 / 864 · `behind-on-levels-death` 320 / 400 · `xp-deficit` 120 / 400 · `no-ward-pre-obj` 0 / 162 ·
`forgot-trinket` 0 / 120 · `bad-lane-opening` 0 / 120 · `cs-deficit` 0 / 120. Les erreurs de vision ne coûtent rien de
mesurable dans la minute la plupart du temps : elles tomberont en « anodine », ce qui est juste (le Labo les compte, la
partie ne les sent pas).

**Pour le Labo** (tableau trié par coût moyen) : coût moyen d'un tag = moyenne de ses occurrences ; coût par partie =
somme des coûts de la partie / parties jouées. Les anodines comptent dans le coût (0 g le plus souvent), les occasions
manquées jamais.

### 1.3 De l'or à la gravité

| Variante | Fatale | Grave | Moyenne | Anodine | Fatales avant 10:00 / après 20:00 |
|---|---|---|---|---|---|
| **V1 fixe** 1 000 / 400 / 150 | 15,1 % (21,6 % victoires) | 28,2 % (41,1 %) | 18,5 % (46,7 %) | 38,3 % (56,2 %) | 0,2 % / 27-31 % |
| fixe 1 500 / 600 / 250 | 7,5 % (14,6 %) | 20,6 % (34,5 %) | 26,7 % (44,4 %) | 45,2 % (55,1 %) | — |
| **Selon l'heure** F / 0,45 F / 0,2 F (proposé) | **7,4 %** (15,6 %) | **24,7 %** (34,5 %) | **22,3 %** (44,1 %) | **45,6 %** (55,8 %) | **0,9 % / 7-13 %** |
| selon l'heure F / 0,4 F / 0,15 F | 7,4 % | 29,5 % | 22,7 % | 40,4 % | — |

F(t) = la courbe de fatale des tiers (700 g jusqu'à 5:00, + 45 g/min jusqu'à 1 600 à 25:00, + 140 g/min jusqu'à 3 000 à
35:00). Exemples de seuils affichables dans l'aide (« Seuils des glyphes ») :

| Heure | `??` fatale | `?` grave | `?!` moyenne | `·` anodine |
|---|---|---|---|---|
| 10:00 | ≥ 925 g | ≥ 415 g | ≥ 185 g | < 185 g |
| 15:00 | ≥ 1 150 g | ≥ 520 g | ≥ 230 g | < 230 g |
| 25:00 | ≥ 1 600 g | ≥ 720 g | ≥ 320 g | < 320 g |
| 35:00 | ≥ 3 000 g | ≥ 1 350 g | ≥ 600 g | < 600 g |

**Règles reprises des tiers (décisions du 28/11)** : garbage time (dès 20:00) → anodine ; après sa propre fatale, les
moyennes deviennent anodines jusqu'à la fin ; chaîne late back / or non dépensé → la cause prend la gravité de l'effet ;
×2 du leader inchangé (poids, pas gravité). Le snowball d'équipe reste un chemin vers « fatale » (3 relevés de baisse).

**Comparaison avec les tiers d'aujourd'hui** (lignes : tier actuel ; colonnes : gravité au V1 fixe) : les **fatales**
actuelles ne sont fatales en coût immédiat que pour 47,5 % (le reste vient du snowball) ; les **critiques** (écart de
lane) sont graves en coût d'équipe pour 45,8 % et anodines pour 34 % (la mesure de lane ne voit pas l'équipe : c'est
pourquoi la règle « critique » ne séparait pas, § 8 du rapport des tiers) ; les **anodines** actuelles contiennent 23 %
de « fatales » en coût, ce qui est voulu (garbage time et « après sa fatale »).

**Proposé** : la gravité v2 **est** le tier, renommé et recalé : `fatal → fatale` (coût ≥ F ou snowball), `critical →
grave` (coût d'équipe ≥ 0,45 F, à la place de l'écart de lane), `medium → moyenne` (≥ 0,2 F), `trivial → anodine`
(< 0,2 F, garbage, après sa fatale). Stockage : `severity` 3 / 2 / 1 comme le prévoit le V1, anodine = détection
seulement. **La règle « critique » V1-V4 en attente devient sans objet.**

### 1.4 Occasion manquée `○`

Pas de coût (ce n'est pas une erreur, V1). Le moteur ne peut prouver que des occasions **d'objectif** :
- objectif ennemi lâché sans crossmap (`no-trade` de la phase 1) ;
- objectif libre non pris : un objectif en place, au moins deux adversaires morts pendant 20 s, aucun de nous dans la
  fosse dans les 40 s.

« Kill possible laissé » n'est pas prouvable (pas de PV entre deux relevés, pas de sorts) : pas proposé. Non calibré
dans ce rapport (à mesurer au code, cible : moins d'une occasion par partie).

## 2. Les moments de la dernière partie

Pour la partie affichée (tableau de bord, Revue), une liste triée par heure :

```ts
GameMoment = {
  tSec: number
  kind: 'mistake' | 'good' | 'missed'
  severity: 'fatale' | 'grave' | 'moyenne' | 'anodine' | null   // null pour good / missed
  gold: number            // signé : − coût d'une erreur, + gain d'un bon moment, 0 pour une occasion
  tagSlug: string | null  // erreur : son tag ; good : 'fight-won' | 'objective' ; missed : 'objective-free' | 'objective-no-trade'
  weight?: 1 | 2          // ×2 du leader
}
```

**Bon moment `!`** : un fight (kills à moins de 20 s les uns des autres) dont **le joueur est le tueur d'au moins un
kill**, et dont le **net en or pour son équipe** (même calcul de sillage, côté adverse) est **≥ F(t)**. Mesuré :

| Définition | Par partie | Parties sans | Victoires si ≥ 1 |
|---|---|---|---|
| participé, net ≥ 400 g | 5,21 | 6,8 % | 52,3 % |
| participé, net ≥ F(t) | 2,55 | 20,9 % | — |
| **tueur, net ≥ F(t) (proposé)** | **1,45** | 37,4 % | 66,0 % |
| tueur, net ≥ 1,5 F(t) | 0,93 | 50,7 % | 73,9 % |

Les « 3 moments » du bandeau : les 3 plus forts en valeur absolue d'or, erreurs et bons moments mêlés, glyphe compris.

## 3. La courbe d'avance en or

Déjà calculée : écart d'or des 5 contre 5 à chaque relevé de minute (`teamGap` de `mistakeTiers.ts`, la même que celle
des snowballs). À exposer :

```ts
goldCurve: Array<{ tSec: number; gap: number }>   // un point par minute + le dernier instant de la partie ; gap = nous − eux
```

Les glyphes se posent à `tSec` du moment, la hauteur lue par interpolation linéaire entre les deux relevés (la courbe
n'existe qu'aux minutes : pas de faux détail entre deux). Pour le « score » du bandeau, rien de nouveau : K/D/A,
CS/min et durée sont dans le match. Si la maquette veut une probabilité de victoire, `winProbabilityCurve` existe (jamais
affichée jusqu'ici : à décider).

## 4. Percentiles du radar contre un rang

Aujourd'hui, le radar met chaque axe sur une échelle fixe choisie à la main (`fundamentalsRadarCore.ts` : « calibration
bounds are a first pass, not derived from any rank dataset »). Proposé : **chaque axe = percentile du joueur dans la
référence de son rôle** (0-100), à partir des déciles de la référence (p10 … p90, interpolation linéaire, bornes 0 et 100).

**D'où vient la référence, à 0 €** :

| Source | Contenu | Coût | Limites |
|---|---|---|---|
| **A. Lobbies du cache** (dès maintenant) | 1 787 parties classées solo 16.x : fin de partie pour les 10 joueurs ; 488 avec timeline pour les axes à 15:00 | **0** (déjà en local) | pas de rang par joueur (Riot ne le met pas dans le match) : ce sont les lobbies des comptes suivis, **Émeraude / Diamant** d'après `RankSnapshot` (33 Émeraude, 14 Diamant, 1 Master) ; serveurs SG2 et EUW ; libellé honnête « joueurs de ton niveau » |
| **B. Échantillon Émeraude II, script de dev** (recommandé) | `league-v4` (Émeraude II) → puuids → `match-v5` ids, matchs et timelines : ~300 parties, ~1 000 requêtes, ~20 min au rythme de la clé de production | **0 €** (API Riot gratuite) ; lancé à la main une fois par patch ou par saison | résultat figé en JSON dans l'app (quelques Ko par rôle) ; aucune requête à l'exécution, aucun hébergement ; « Émeraude mid » exact |
| C. Sites tiers (agrégateurs) | moyennes par rang | — | conditions d'utilisation et scraping : **non** |

Coût d'exécution dans l'app : nul dans les deux cas (une table de déciles lue en local). Saison en cours seulement :
la table porte sa version de jeu et le script la refait au changement de saison.

## 5. Statistiques : une référence par indicateur

Même table, même source (A puis B). Référence des lobbies du cache (p25 / **médiane** / p75), classées solo 16.x ≥ 15 min :

| Rôle | KDA | CS/min | Or/min | Dégâts/min | KP % | Vision/min | Morts |
|---|---|---|---|---|---|---|---|
| Top | 1,0 / **1,8** / 3,2 | 6,4 / **7,2** / 8,1 | 364 / **411** / 463 | 609 / **787** / 1 005 | 26 / **35** / 45 | 0,6 / **0,8** / 1,0 | 4 / **6** / 8 |
| Jungle | 1,6 / **2,8** / 5,2 | 6,1 / **6,9** / 7,6 | 401 / **450** / 499 | 507 / **675** / 880 | 42 / **52** / 61 | 0,7 / **0,9** / 1,1 | 3 / **6** / 8 |
| Mid | 1,3 / **2,4** / 4,0 | 6,5 / **7,3** / 8,0 | 378 / **423** / 473 | 646 / **836** / 1 056 | 35 / **44** / 54 | 0,5 / **0,7** / 0,9 | 4 / **6** / 8 |
| ADC | 1,3 / **2,3** / 4,0 | 6,9 / **7,7** / 8,4 | 427 / **486** / 547 | 626 / **837** / 1 110 | 39 / **49** / 59 | 0,5 / **0,6** / 0,8 | 4 / **6** / 9 |
| Support | 1,6 / **2,7** / 4,5 | 0,8 / **1,1** / 1,4 | 282 / **309** / 341 | 263 / **365** / 529 | 47 / **56** / 65 | 2,2 / **2,7** / 3,1 | 4 / **6** / 8 |

Les indicateurs à 15:00 (CS, or, XP, écarts) viennent des 488 parties avec timeline (source A) ou des timelines du script
(source B). Le tableau d'indicateurs de la maquette Statistiques (« référence Emerald mid ») lit la médiane ; la « plage
habituelle » reste celle du joueur.

## 6. Ce que le moteur fournit, et l'effort

| Donnée | Où | Effort Back |
|---|---|---|
| `severity` + `gold` par occurrence (tiers recalés, renommés) | `mistakeTiers.ts` (`TIER_VERSION` + 1), cache local `MistakeTierCache` (+ colonne `gold`) | 1 j |
| Moments de la partie (erreurs, bons moments, occasions) + `goldCurve` | nouveau `gameMoments.ts` (pur, lit le cache), IPC de la Revue / du tableau de bord | 1 j |
| Déciles de référence par rôle (source A) + `percentileOf` pour le radar et les stats | `rankReference.ts` + `rankReference.<patch>.json` ; script `scripts/build-rank-reference.ts` | 1 j |
| Source B (script Émeraude II, API Riot) | même script, mode `--riot`, clé lue localement, jamais commitée | 0,5 j |

Total ≈ 3,5 j Back ; l'affichage suit les maquettes v2 (Front). Calibrage : relire 20 fatales, 20 graves et 20 bons
moments en vidéo avant de publier les seuils dans l'aide.

## 7. Questions pour l'utilisateur (avec recommandation)

1. **Seuils de gravité** : fixes (1 000 / 400 / 150 g, le V1) ou **selon l'heure** (fatale ≥ F(t), grave ≥ 0,45 F,
   moyenne ≥ 0,2 F) ? Les fixes donnent 0,2 % de fatales avant 10:00 et 30 % après 20:00. **Recommandation : selon
   l'heure**, avec le tableau des seuils par heure dans l'aide.
2. **Une seule gravité** : la gravité v2 remplace les tiers du 28/11 (même coût, mots du V1), et la règle « critique »
   en attente (V1 à V4) est abandonnée au profit de « grave = coût d'équipe ». **Recommandation : oui.**
3. **Bon moment `!`** : tueur d'un fight qui rapporte ≥ F(t) à l'équipe (1,45 par partie), ou plus rare à 1,5 F (0,93) ?
   **Recommandation : F(t)** : un point positif dans six parties sur dix, toujours mérité.
4. **Occasions manquées** : seulement celles d'objectif (lâché sans crossmap, libre non pris), « kill possible » écarté
   faute de preuve. **Recommandation : oui.**
5. **Référence de rang** : les lobbies du cache tout de suite (libellé « joueurs de ton niveau »), puis un échantillon
   Émeraude II par patch via un script de dev sur l'API Riot (0 €, ~20 min par patch, figé en JSON) ? **Recommandation :
   oui aux deux** ; le libellé « Emerald mid » seulement quand la source B existe.
6. **Rang de comparaison** : Émeraude mid pour tous, ou le rang du joueur (lu dans `RankSnapshot`) quand la table de ce
   rang existe ? **Recommandation : Émeraude mid d'abord** ; un rang par joueur plus tard (un script par rang, toujours 0 €).
7. **Probabilité de victoire** sur la courbe (calculée, jamais affichée) : la montrer ? **Recommandation : non** ; la
   courbe d'or suffit et elle se lit sans modèle.
