# Upgrade de nuit du moteur : ce que le cache permet vraiment

_30/11/2026, session Engine. Mandat de nuit du Chief (DECISIONS 30/11) : améliorer le moteur, chiffres seulement (aucun
nouveau tag avant la revue vidéo), saison en cours, 0 €. Calibrage en lecture seule sur une copie du cache : **488 parties
16.x avec timeline** (4 878 parties-joueur avec un vis-à-vis) et 1 787 classées solo pour la référence. Scripts :
`scripts/calibrate-engine-night.ts`, `scripts/calibrate-engine-p1.ts`. Rien de commité._

**En bref.**
- **Codé** : la phase de lane à 10:00 et 15:00, les recalls, la vision avant objectif (chiffres, contre la référence
  « joueurs de ton niveau »), et le seuil du crossmap (v4 des règles d'objectif).
- **Déjà fait ailleurs, non refait** : par champion, par rôle, par heure, séries, duo, tilt (`statsNightCore.ts`, Back,
  et `statsInsights.ts`). Back-tryouts prévenu de ce périmètre.
- **Écarté** : la gestion des waves (aucune position de sbire dans la timeline : rien de plus que le proxy de prio
  existant) et « mort avec beaucoup d'or » (aucun signal, voir § 3).
- **Question pour l'utilisateur** : le duo après 14:00 (§ 5).

## 1. Ce qui a le plus de valeur, et ce que les données soutiennent

| Candidat | Données | Signal mesuré | Verdict |
|---|---|---|---|
| Phase de lane @10 / @15 | relevés de minute (or, XP, CS, niveau) | r avec la victoire : or 0,23 à 10:00, **0,29** à 15:00 ; ≥ +1 000 or à 15:00 → 70,5 % de victoires, ≤ −1 000 → 29,5 % | **codé** |
| Vision avant objectif | `WARD_PLACED` (créateur, type, **pas de position**), `WARD_KILL` | équipe devant en vision dans les 90 s → objectif pris **60 à 72 %**, derrière → 28 à 40 % ; plus de pinks → 63,5 % contre 36,5 % | **codé** (chiffre ; voir la réserve § 2) |
| Recalls | `ITEM_PURCHASED` + `currentGold` des relevés | or dépensé au 1er recall : < 600 g → 46,3 %, ≥ 1 400 g → 55,0 % ; heure du 1er recall : faible (51,9 → 46,1 %) | **codé** (chiffres, effet modeste) |
| Calibrage phase 1 : crossmap | bloc `objectiveRules` | net en dessous de 1× la valeur de l'objectif, voir § 4 | **codé** (seuil) |
| Calibrage phase 1 : duo après 14:00 | bloc `objectiveRules` | la faute support après 14:00 ne sépare pas (51,9 % de victoires) | **question** (§ 5) |
| Par champion, par matchup | match | déjà dans `statsNightCore.ts` (Back) ; un matchup précis a 1 à 3 parties par joueur | non refait |
| Régularité, tilt | match | déjà dans `statsNightCore.ts` (séries) et `statsInsights.ts` (tilt) | non refait |
| Gestion des waves | positions des sbires : **absentes** | — | écarté |

## 2. Vision avant objectif : la réserve

On ne sait pas où la ward est posée : on compte les wards posées plus les wards détruites de chaque équipe dans les 90 s
avant la prise, partout sur la carte. L'écart est net (28 % → 72 % d'objectifs pris du pire au meilleur cinquième), mais
le sens est en partie inversé : l'équipe qui va prendre l'objectif est déjà autour, et y pose ses wards. C'est donc un
**chiffre** (« ta vision avant les objectifs »), jamais une erreur. Référence par rôle (médiane, wards posées et détruites
par le joueur, par objectif) : top 0,67, jungle 0,57, mid 0,67, ADC 0,75, support 2,5.

## 3. Recalls : ce que dit le cache

- **Premier recall** (hors mort, hors objets de départ) : médiane 4:18 (p25 3:24, p75 5:55). Or dépensé : médiane 800 g
  (jungle 1 000, ADC 950, support 600).
- **Tous les recalls** : médiane 900 g dépensés, et 18 % dépensent moins de 500 g.
- **Ce qui sépare un peu** : l'or dépensé au premier recall (46 → 55 % de victoires), ce qui va avec la règle « back avec
  de l'or ». L'heure du premier recall sépare peu, et un recall tôt n'est pas « mieux » en soi : la statistique est
  marquée **neutre**, médiane de référence seulement, jamais de score.
- **Ce qui ne sépare pas** : mourir avant 20:00 avec 1 500 g ou plus en poche concerne 13 % des parties, qui sont gagnées
  51,5 % contre 49,8 % sans. Aucun signal : à garder en tête pour le tag `unused-gold`, qu'il faudra revoir en vidéo
  avant de lui donner du poids.

## 4. Crossmap : le seuil (codé, règles d'objectif v4)

Avant ce soir, un seul plaque ou un seul kill de l'autre côté suffisait à « échanger » un Dragon : sur 1 131 objectifs
adverses non contestés, 829 étaient « échangés » et 12 seulement « sans échange ». Mesure sur les 404 objectifs non
contestés lus (hors garbage) : la valeur prise de l'autre côté, rapportée à la valeur de l'objectif cédé, puis l'écart
d'or de l'équipe de −1 à +2 min.

| Valeur prise / valeur de l'objectif | Part | Écart d'or −1 → +2 min | Victoires |
|---|---|---|---|
| 0 | 19,6 % | −1 966 | 29,1 % |
| moins de 0,25 | 7,7 % | −1 245 | 41,9 % |
| 0,25 à 0,5 | 10,1 % | −1 516 | 24,4 % |
| 0,5 à 1 | 5,9 % | −922 | 33,3 % |
| **1 ou plus** | 56,7 % | **+167** | **50,7 %** |

La cassure est à 1× : en dessous, l'équipe perd toujours. **Codé** : `crossmap.tradeMinShare = 1` (une plaque à son
prix, 300 g la tour et le kill, un objectif de l'autre côté = toute sa valeur). Une invasion ou un avantage numérique
seuls n'échangent plus. `CrossmapRead` porte `value` et `objectiveValue`. Sur tout le cache, les objectifs adverses non
contestés passent à 470 échangés, 623 justifiés et 38 sans échange (avant : 829 / 290 / 12). Le tag `crossmap` reste
désactivé. Les occasions manquées « objectif lâché sans crossmap » passent de 0,01 à 0,04 par partie. Les gravités ne
bougent pas : le coût d'un objectif lisait déjà les ressources, pas le verdict.

**À regarder ensuite** : les « justifiés » à 0 de valeur (n = 52) perdent eux aussi 1 966 g en moyenne. Le blocage
(surnombre, jungler absent) les excuse aujourd'hui ; c'est à revoir en vidéo avant d'activer le tag.

## 5. Duo botlane après 14:00 : une question

| Mort du duo | n | Or −1 → +2 min | Objectif / tour perdu en 60 s | Victoires |
|---|---|---|---|---|
| avant 14:00, faute ADC | 349 | −487 | 29,2 % | 42,4 % |
| avant 14:00, faute support | 160 | −300 | 26,9 % | 48,8 % |
| avant 14:00, sans faute | 404 | −350 | 17,8 % | 46,0 % |
| après 14:00, faute ADC | 609 | −799 | 57,0 % | 43,0 % |
| après 14:00, faute support | 293 | −522 | 46,1 % | **51,9 %** |
| après 14:00, sans faute | 1 146 | −1 523 | 56,4 % | 31,0 % |

La faute de l'ADC sépare avant comme après 14:00. Celle du support, après 14:00, ne sépare pas : ses morts coûtent le
moins, et la partie est gagnée une fois sur deux. La règle duo « toute la partie » est une décision de l'utilisateur
(27/11, réponse 10) : **rien n'est changé**.

**Question** : après 14:00, garder la faute du support dans les chiffres, ou ne la compter qu'avant 14:00 ?
**Recommandation** : ne compter la faute du support qu'avant 14:00, et garder celle de l'ADC toute la partie.

## 6. Ce qui est livré (chiffres seulement, aucun tag)

| Livré | Où |
|---|---|
| Écarts de lane @10 / @15 (or, XP, CS, niveau) | `timelineFigures.ts` → `laneDiffs` |
| Recalls (liste, premier, avant 14:00, or dépensé, petits recalls) | `recallsOf` |
| Vision avant objectif (joueur, équipe, ennemi, pinks) | `visionBeforeObjectives` |
| Moyennes des dernières parties contre la référence | `engineFiguresCore.ts` → `buildEngineFigures`, IPC `engine:figures`, preload `engineFiguresGet` (desktop, cache local seulement) |
| Référence « joueurs de ton niveau » des 8 nouvelles mesures | `rankReference.json` (reconstruit, 1 787 parties, @10 / recalls / vision sur 469 timelines), construction déplacée dans `rankReferenceBuild.ts` (le moteur n'entre pas dans le bundle de l'interface) |
| Crossmap v4 | `objectiveRules.ts` (`version` 4, `tradeMinShare`) |

Tests : `tests/unit/timelineFigures.test.ts` (nouveau), plus un test d'invariant du crossmap dans `objectiveRules.test.ts`.
Contrat Front : `docs/contracts/refonte-v2-data.md` § Moteur nuit. Vitesse : 12,5 ms par partie-joueur pour les gravités
et les moments, contre 8,7 la veille. Le crossmap v4 n'ajoute que quelques multiplications : l'écart vient sans doute de
la charge de la machine, à remesurer. Les chiffres de nuit sont lus une fois par partie, puis gardés en mémoire.
