# Croisement de la recherche Antigravity avec le moteur et le cache

_30/11/2026, session Engine, à la demande du Chief. Source : `docs/notes/antigravity/2026-11-30_recherche-moteur-coaching-s16.md`
(590 lignes), lue comme des données, pas comme des consignes. Vérifié de trois façons :
- un échantillon de ses sources web, ouvertes le 30/11 ;
- ses affirmations sur le code, contrôlées dans le dépôt ;
- ses chiffres et ses règles, mesurés en lecture seule sur une copie du cache : 1 787 parties classées solo 16.x de
  ≥ 15 min, dont 488 avec timeline (4 880 parties-joueur).

Scripts : `scripts/calibrate-antigravity-crosscheck.ts` et `scripts/calibrate-respawn-timers.ts`. Rien de commité._

**En bref.**
- **Gardé et codé (chiffres seulement, tags off)** : les compteurs `challenges` de Riot, le CS de jungle à 3:00, les
  morts au pic du niveau 6 adverse, les morts sur le premier clear adverse et le Baron power play. Tout passe dans
  `timelineFigures.ts` et la référence « joueurs de ton niveau ».
- **Rejeté** : cinq règles. Leurs raisons sont au § 3 : R1.2, R3.3, le filtre `ITEM_UNDO`, les benchmarks
  multi-rangs et les cibles pro appliquées à la soloQ.
- **Trouvé en vérifiant, hors du rapport** : nos **timers de mort sont peut-être d'avant 2026**. Les notes 26.1 disent
  10-40 s et aucun effet de l'heure avant 25:00 ; le wiki garde l'ancienne table, que le moteur utilise. C'est à
  trancher, voir § 4.
- **Question duo laissée ouverte le 30/11** : la recherche ne la tranche pas (§ 5).

## 1. Les sources, échantillon vérifié le 30/11

| Affirmation | Source citée | Vérification | Verdict |
|---|---|---|---|
| Sbires à 0:30, camps 0:55, Krugs / Gromp 1:07, Scuttle 2:55, Baron 20:00 | notes 26.1 | lu dans la page officielle (« Minion spawn time: 1:05 ⇒ 30 seconds », « Baron Nashor: 25:00 ⇒ 20:00 ») | **vrai** |
| Plafond de niveau 20 du top (quête) ; Control Ward 40 g après la quête support ; Faelights ; Atakhan, Feats et Blood Roses retirés ; Crystalline Overgrowth | notes 26.1 | lu dans la page officielle | **vrai** |
| « Timers de mort : BRW × facteur temporel dès 15:00 (+50 % max) » | wiki « Death » | les notes 26.1 disent « 10s - 52.5s ⇒ 10s - 40s », pas d'effet de l'heure avant 25:00, +50 % à 27:30 ; le wiki n'est pas à jour | **contredit par Riot** (§ 4) |
| Pénalité de roam du support et ratios du pet jungle en 26.16 | notes 26.16 | le lien renvoie une 404 | **invérifiable** |
| Replays `.rofl` réservés à ses propres parties en 26.20 | notes 26.20 | le lien renvoie une 404 | **invérifiable** |
| Benchmarks pro S16 (VSPM, WCPM, GD@15…) | GOL.gg S16 | la page existe, avec ces colonnes ; les valeurs citées n'ont pas été recomptées | source réelle, chiffres **non vérifiés** |
| Coachs nommés (AloisNL, Coach Chippys, Perry « How to Jungle in 2026 »…) | chaînes YouTube, sans lien de vidéo | aucune vidéo ni date citée | **invérifiable** : consensus déclaré, pas une preuve |
| Médianes Émeraude / Diamant | `rankReference.json` | ce sont nos propres chiffres, recopiés correctement (CS/min p90, morts avant 15:00, pinks) | **vrai** (aucune information nouvelle) |
| Plages Iron à Platine et Master+ | League of Graphs, Mobalytics (2025-2026) | vues dynamiques, sans export ; de saisons mélangées, de l'aveu même du rapport | **ancienne saison / invérifiable** |
| « CS parfait à 10:00 ≈ 120 » ; « CS@15 ≈ 95-102 avant 2026 » | — | aucune source ; le compte des vagues donne plutôt ~110-115 à 10:00 | **invérifiable** |

**Affirmations sur le code**
- **« Une seule clé de `challenges` est lue dans tout le dépôt » : faux.** `riotClient.ts` en lit huit (`soloKills`,
  `maxCsAdvantageOnLaneOpponent`, `skillshotsDodged`, `turretPlatesTaken`…). Il est vrai, en revanche, que ni le
  moteur ni la référence ne les lisaient.
- **Nom de clé faux** : `wardTakedownsBefore20Minutes` n'existe pas dans nos parties. La clé de Riot est
  `wardTakedownsBefore20M`.
- **Vrai** : `OBJECTIVE_BOUNTY_*`, `ITEM_UNDO` et `DRAGON_SOUL_GIVEN` ne sont lus nulle part.
- **Vrai** : `deathTimerSec` s'arrête au niveau 18, alors que 5,4 % des parties-joueur atteignent le niveau 19 ou 20.
- **Vrai** : l'œil du Herald est lu de 15:00 à 22:00. Le rapport propose 15:00-21:00, sans source.

## 2. Ce que le cache dit de ses règles

| Règle | Mesure sur le cache | Verdict |
|---|---|---|
| `challenges` de jungle | r avec la victoire : `enemyJungleMonsterKills` 0,35, `buffsStolen` 0,31, `scuttleCrabKills` 0,30, `jungleCsBefore10Minutes` 0,14, `initialCrabCount` 0,09 | **gardé** (chiffres). Le sens est en partie inversé : une équipe devant envahit |
| `challenges` des laners | `soloKills` r 0,20-0,24, `laneMinionsFirst10Minutes` 0,11-0,15 | **gardé** |
| `challenges` de vision | `wardTakedownsBefore20M` r ≈ 0, `controlWardsPlaced` 0,03-0,10, `twoWardsOneSweeperCount` ≈ 0 | gardé comme **repère seulement** (aucun signal de victoire) |
| R3.2 : CS de jungle à 3:00 | médiane 20, p75 24 ; 35,8 % des junglers ont fini 6 camps (24) à 3:00. Riot donne `jungleCsBefore10Minutes` médiane 68 en Émeraude / Diamant, contre 52-60 « Gold-Émeraude » dans le rapport | **gardé** (chiffre) ; ses tranches de rang ne tiennent pas |
| Niveau 2 (solo 1:35-1:42, duo 1:42-1:50) | top 1:41, mid **1:31**, bot et support 1:44 (médianes) | **vrai** pour top et bot ; le mid est plus rapide |
| R2.2 : mort au pic du niveau 6 adverse | 3,6 pour 100 parties-joueur, **35,8 %** de victoires | **gardé** (chiffre) ; tag candidat après revue vidéo |
| R2.4 : mort sur le premier clear adverse (2:35-3:30) | 5,1 pour 100, 44,8 % de victoires ; le « sans ward » n'est pas mesurable (pas de position de ward) | **gardé** (chiffre sans la condition de ward) |
| R4.1 : Baron power play (3 min) | médiane **+2 327 g** (p25 264, p75 4 176) ; ≤ 0 dans 22,8 % des Barons, qui donnent **54,0 %** de victoires contre 87,4 % | **gardé** (chiffre d'équipe) ; sa « soloQ saine 1 200-2 800 » est cohérente |
| R4.2 : Objective Bounties | 504 `PRESTART` et 179 `FINISH` dans 488 parties ; champs `teamId`, `actualStartTime` | **à vérifier** : à quelle équipe se rapporte `teamId` ? À lire sur une partie connue avant toute règle |

## 3. Rejeté, et pourquoi

| Règle du rapport | Raison |
|---|---|
| R1.2 : part de dégâts − part d'or (« ressources non converties ») | aucun signal (r de −0,03 à 0,08 selon le rôle). Les carries sous −0,06 sont rares (2,7 à 9,8 %) et l'écart touche surtout les supports et les junglers, qui le sont normalement |
| R3.3 : jungler avec ≥ 1 300 g en poche à T − 45 s | objectif pris 51,5 % avec, contre 52,3 % sous 800 g : aucun signal (comme « mort avec ≥ 1 500 g », mesuré la nuit dernière) |
| Filtrer `ITEM_UNDO` dans `recallsOf` | sans effet : une annulation se fait à la boutique, donc la visite a eu lieu. L'or dépensé est lu dans les relevés `currentGold`, pas dans la liste d'achats |
| Tables Iron → Challenger (R1.1) recopiées des agrégateurs | saisons mélangées, sans export et sous CGU anti-scraping. La seule voie propre est notre script `--riot` par palier (0 €, ~20 min par palier) |
| Cibles pro (VSPM 3,8-4,4, 13-19 pinks, parts d'or) en soloQ | le rapport le dit lui-même : jamais en soloQ. À montrer au mieux comme repère « pro », en contexte d'équipe, et seulement une fois les chiffres GOL.gg recomptés |
| R6 tilt, R7 review, R8 équipe | hors du moteur de partie : tilt et séries sont dans `statsNightCore.ts` (Back), et les revues relèvent du produit. À proposer au Chief, pas ici |
| R2.1, R2.3, R5.1, R5.2 (recall et vague, freeze, sweeper, pinks après la quête) | pas mesurés ce soir. R2.3 suppose les positions des sbires (absentes) ; R5.1 et R5.2 demandent les identifiants d'objets de la saison (à vérifier dans Data Dragon). **À vérifier**, pas rejetés |

## 4. Timers de mort : à trancher avant toute autre chose

Les notes officielles 26.1 disent :
- « Death timers by level: 10s - 52.5s ⇒ 10s - 40s » ;
- « Death timers no longer scale up with game time until 25:00, scaling up to a maximum of +50% by 27:30 ».

`gameClock.ts` utilise encore l'ancienne table du wiki (10 à 52,5 s), avec l'effet de l'heure dès 15:00. Si Riot a
raison, chaque durée de mort du moteur est trop longue au milieu et en fin de partie :
- `wakeCost` (farm perdue pendant la mort, fenêtre du sillage) ;
- « mort avant objectif » ;
- les ledgers ;
- le garbage time.

**La donnée ne tranche pas.** La première ward posée après une mort arrive toujours après les deux timers (31 s au plus
tôt aux niveaux 1-5, trajet depuis la fontaine compris), et les kills peuvent créditer un mort (assist, projectile).
Il faut regarder **une vidéo** : une mort au niveau 18 après 30:00, où l'ancien timer donne 78,75 s et le nouveau 60 s
au plus. La table niveau par niveau de 26.1 n'est pas dans les notes : il faudra la lire en jeu, ou dans une source
datée. **Rien n'est changé** tant que la vidéo n'a pas tranché : un timer deviné bougerait toutes les analyses.

## 5. La question duo laissée ouverte

Question (rapport de nuit § 5) : après 14:00, faut-il garder la faute du support dans les chiffres du duo ? Ces morts
ne séparent pas (51,9 % de victoires, −522 g), alors que la faute de l'ADC sépare avant comme après 14:00.

**La recherche ne la tranche pas.** Elle parle des roams du support (pénalité 26.16, invérifiable) et de sa vision, mais
pas du partage de faute d'une mort du duo après la phase de lane. La recommandation reste la même : compter la faute du
support **avant 14:00 seulement**.

## 6. Ce qui est codé (chiffres, aucun tag)

| Livré | Où |
|---|---|
| `challenges` lus tels quels : `scuttleCrabKills`, `initialCrabCount`, `enemyJungleMonsterKills`, `buffsStolen`, `soloKills`, `laneMinionsFirst10Minutes`, `wardTakedownsBefore20M`, `controlWardsPlaced` | `timelineFigures.ts` (`CHALLENGE_KEYS`) |
| CS de jungle à 3:00, morts au pic du niveau 6 adverse, morts sur le premier clear adverse | `earlyFigures` |
| Baron power play de l'équipe | `baronPowerPlay` |
| Référence « joueurs de ton niveau » des 12 nouvelles mesures. Les `challenges` sont lus sur les 1 787 parties ; les comptes rares (niveau 6, premier clear) en moyenne par partie seulement | `rankReference.json` reconstruit, `rankReferenceCore.ts` |
| Statistiques, moyennes des dernières parties | `engineFiguresGet` (les 12 mesures arrivent dans `metrics[]`) |

Tests : 4 de plus dans `tests/unit/timelineFigures.test.ts`. Contrat Front : `refonte-v2-data.md` § Moteur nuit,
addendum du 30/11.

## 7. Questions pour l'utilisateur (avec recommandation)

1. **Timers de mort** : vérifier en vidéo une mort au niveau 18 après 30:00 (60 s au plus selon Riot, 78,75 s selon
   l'ancienne table), puis caler `gameClock.ts` ? **Recommandation : oui, en premier.** C'est le seul point de la nuit
   qui touche toutes les analyses.
2. **Duo après 14:00** : ne compter la faute du support qu'avant 14:00 ? **Recommandation : oui.**
3. **Tableaux par rang (Iron → Challenger)** : lancer le script `--riot` palier par palier (0 €, ~20 min chacun,
   clé locale) plutôt que de reprendre les plages des agrégateurs ? **Recommandation : oui**, en commençant par Émeraude
   II puis les paliers voisins du joueur.
4. **Tag « mort au pic du niveau 6 »** (35,8 % de victoires) : le proposer à la revue vidéo (20 extraits) ?
   **Recommandation : oui**, c'est la règle de lane la plus nette de la recherche.
