# Recherche approfondie — Enrichissement du moteur d'analyse d'Ascend (Saison 2026 / Patchs 16.x)

- **Date :** 2026-11-30
- **Auteur :** AG-Veille (Antigravity — Tier B, recherche analytique & veille LoL Saison 2026)
- **Sujet :** Base de connaissances expertes (joueurs pros, Challengers, coachs, analystes, littérature scientifique), règles mesurables sur `Match-V5` + `Timeline-V5`, benchmarks par rang × rôle, cadres de review solo/équipe et licences de datasets publics pour le moteur déterministe d'Ascend.
- **Fichiers du dépôt lus (lecture seule) :**
  - `docs/engine-timings.json:1-24`
  - `docs/moteur/DONNEES_JEU_2026.md:1-134`
  - `docs/moteur/MOTEUR_REGLES.md:1-177`
  - `docs/moteur/RAPPORT_MOTEUR.md:1-160`
  - `docs/moteur/RECHERCHE_CONNAISSANCES.md:1-212`
  - `docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md:1-210`
  - `docs/moteur/engine-reports/2026-11-29-phase2-late-game.md:1-209`
  - `docs/moteur/engine-reports/2026-11-29-phase3-win-conditions.md:1-213`
  - `electron/main/mistakeRules.ts:1-160`
  - `electron/main/lanePhaseAnalyzer.ts:1-130`
  - `src/lib/fundamentalsRadarCore.ts:1-130`
  - `src/lib/rankReferenceCore.ts:1-122`
  - `src/lib/rankReference.json:1-2367`
  - `src/lib/microReview/roleQuest.ts:1-68`
  - `src/lib/microReview/timelineFigures.ts:1-160`
  - `src/lib/playerSessionStatsCore.ts:352`
- **Constats clés sur le code actuel (`fichier:ligne`) :**
  1. **Sous-exploitation massive de `participants[].challenges` (`Match-V5`) :** une seule clé sur plus de cent est lue dans tout le dépôt (`challenges.turretPlatesTaken` dans `src/lib/playerSessionStatsCore.ts:352`). Or `RAPPORT_MOTEUR.md:38` affirme que les Carapateurs (`Scuttle Crab`), le détail des camps volés ou les skillshots n'existent pas dans les données Riot — c'est vrai dans `Timeline-V5`, mais **faux dans `Match-V5`**, où `challenges` expose déjà gratuitement (0 appel API supplémentaire) `scuttleCrabKills`, `initialCrabCount`, `enemyJungleMonsterKills`, `buffsStolen`, `laneMinionsFirst10Minutes`, `jungleCsBefore10Minutes`, `wardTakedownsBefore20Minutes`, `twoWardsOneSweeperCount`, `skillshotsDodged`, `skillshotsHit`, `effectiveHealAndShielding`, `soloKills`, `saveAllyFromDeath`, `outnumberedKills`, `epicMonsterSteals`, `bountyGold`, etc.
  2. **Événements `Timeline-V5` ignorés :** aucune occurrence de `OBJECTIVE_BOUNTY_PRESTART`, `OBJECTIVE_BOUNTY_FINISH`, `DRAGON_SOUL_GIVEN`, `CHAMPION_SPECIAL_KILL` ni `ITEM_UNDO` dans `electron/` ou `src/`. Les Objective Bounties permettent pourtant de détecter les « throws » et la mauvaise macro sous prime d'objectif, et `ITEM_UNDO` évite de compter un achat annulé dans les clusters de `recallsOf` (`src/lib/microReview/timelineFigures.ts:88`).
  3. **Écarts résiduels d'horloge 2026 déjà repérés mais à garder sous contrôle :** `M8 solo-baron-died` (`electron/main/mistakeRules.ts:129` fixe `baronFrom = 20 * MIN`, à revérifier sur la ligne exacte de M8 signalée dans `DONNEES_JEU_2026.md:103`), `heraldEye` (`14:00–19:30` au lieu de `15:00–19:45+` signalé dans `DONNEES_JEU_2026.md:104`), et plafond de `deathTimerSec` au niveau 18 alors que la Role Quest Top débloque le **niveau 20** en 2026 (`DONNEES_JEU_2026.md:106`).
  4. **Nouveaux systèmes Saison 2026 non instrumentés :** **Faelights** (anneaux de super-vision +25 % portée + zone bonus pendant 45 s, patch 26.1), **Crystalline Overgrowth** (dégâts bonus accumulés sur les tours en split/siège, patch 26.1), **7e slot de bottes ADC** et **bottes Tier 3 + Empowered Recall 4 s Mid** après complétion des Role Quests (`src/lib/microReview/roleQuest.ts:13-19` lit déjà la fin de quête via `ITEM_DESTROYED` des IDs `1200/1222`, `1201`, `1202`, `1203`, `1204`, mais aucun détecteur n'exploite encore les récompenses post-quête).
  5. **Référentiel de rang (`src/lib/rankReferenceCore.ts:23`) :** ne contient aujourd'hui que `lobbies` (1 787 parties `16.1–16.23` Émeraude/Diamant dans `src/lib/rankReference.json:35`) et un slot `emerald2`, sans stratification complète `IRON` → `CHALLENGER`.
- **Ce qui n'a pas pu être vérifié :**
  - Les percentiles publics exacts `CS@10`, `GD@10`, `XPD@10` stratifiés simultanément par **chacun des 10 paliers de rang × 5 rôles uniquement sur les patchs 16.x** ne sont publiés en accès ouvert téléchargeable par aucun agrégateur (League of Graphs, U.GG et Mobalytics affichent des vues dynamiques soumises à leurs CGU anti-scraping, sans export CSV libre). Ces cases sont marquées explicitement **`non sourcé (en public 16.x)`** et la méthode légale pour les générer à 0 € via `league-v4` + `match-v5` est détaillée en Question 9.
  - La présence d'un sous-type explicite `FAELIGHT` sur `WARD_PLACED` dans `Timeline-V5` (sans coordonnée `(x, y)` sur `WARD_PLACED`, impossible à certifier sans inspecter un payload brut `16.23` où une Faelight est activée).

---

## Rappel du cadre Saison 2026 (version de jeu `16.x` / patchs `26.1` à `26.23`)

Toutes les règles ci-dessous reposent strictement sur l'horloge et les systèmes **Saison 2026** :
- **Horloge précoce avancée de 35 s (Patch 26.1) :** 1re wave à **0:30** ; vagues toutes les 30 s (< 14:00), 25 s (14:00–30:00), 20 s (≥ 30:00) ; canons aux vagues 3 (1:30), 6 (3:00), 9 (4:30)… puis 1/2 dès 14:00 et chaque vague dès 25:00 ; camps standards à **0:55**, **Krugs et Gromp à 1:07** (petits camps respawn 135 s) ; premier **Scuttle Crab à 2:55** ([Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [LoL Wiki — Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends)), [LoL Wiki — Jungling](https://wiki.leagueoflegends.com/en-us/Jungling)).
- **Objectifs épiques 2026 :** **Atakhan, Feats of Strength et Blood Roses supprimés** en 26.1 ; **Dragon** à 5:00 (+5:00 respawn, Soul au 4e, Elder 6:00 respawn) ; **Voidgrubs** à **8:00** (1 seul spawn de 3 larves, despawn 14:45 / 14:55 en combat, 30 g locaux + 65 XP/larve) ; **Rift Herald** à **15:00** (despawn 19:45 / 19:55) ; **Baron Nashor** ramené à **20:00** (respawn 6:00, buff 180 s) ([Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [LoL Wiki — Baron Nashor](https://wiki.leagueoflegends.com/en-us/Baron_Nashor)).
- **Tours & Plaques 2026 :** plaques **permanentes** (ne tombent plus à 14:00), présentes aussi sur les T2 et T3 (5 plaques, **120 g** avant 11:00 puis −10 g/min jusqu'au plancher de **80 g**) + mécanique de siège **Crystalline Overgrowth** ([Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [LoL Wiki — Turret](https://wiki.leagueoflegends.com/en-us/Turret)).
- **Role Quests 2026 (Patch 26.1, ajustées en 26.16) :**
  - **Top (1 200 pts, ~14:25) :** plafond de niveau monté à **20**, +600 XP + 12,5 % XP bonus, **Unleashed Teleport** gratuit (CD 390 s) ou bouclier de 30 % PV max pendant 30 s à l'arrivée si Teleport était déjà pris en sort d'invocateur.
  - **Mid (1 350 pts, ~16:05) :** bottes **Tier 3** gratuites + **Empowered Recall** (canalisation 4 s, CD réduit d'1 min par kill/assist).
  - **Bot / ADC (~16:05) :** or immédiat + bonus d'or permanent + **7e slot dédié aux bottes** (permettant 6 objets complets + bottes en late game).
  - **Jungle (35 stacks pet) :** Primal Smite (**600 / 1 000 / 1 400**) + vitesse de déplacement jungle/rivière. En **patch 26.16**, buff majeur des ratios du pet jungle pour les tanks/AP (AP 12 % → 16 %, bonus Armor/MR 20 % → 25 %, bonus HP 3 % → 4 %).
  - **Support (500 g World Atlas) :** évolution complète de l'item de vision + **Control Wards à 40 g** + emplacement dédié. En **patch 26.16**, pénalité renforcée sur les roams répétés hors bot avant le niveau 5 ([Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [Patch 26.16 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-16-notes/), [LoL Wiki — Role Quests](https://wiki.leagueoflegends.com/en-us/Role_Quests)).
- **Faelights (Patch 26.1) :** 8 anneaux lumineux dès 0:00 (4 portes de base, 2 buissons isolés de sidelane, 2 banana brushes rivière mid) + 4 anneaux supplémentaires à la transformation de la Faille Élémentaire (couloirs jungle latéraux). Poser une ward dessus augmente son rayon de **+25 %** et dévoile une zone de vision bonus pendant **45 s** ([Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/)).
- **Confidentialité des replays (Patch 26.20) :** téléchargement des fichiers `.rofl` restreint aux seules parties jouées personnellement par le compte connecté — ce qui renforce l'avantage stratégique d'Ascend (capture vidéo locale WGC + API officielle `Match-V5` / `Timeline-V5`) ([Patch 26.20 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-20-notes/)).

---

## Question 1 — Benchmarks par rang et par rôle (et écart avec les pros)

### 1.1 Constats analytiques

1. **Pourquoi les moyennes brutes trompent sans normalisation par durée et par rôle :**
   - En soloQ basse (Iron–Silver), les parties durent plus longtemps et comptent beaucoup plus d'escarmouches désordonnées : les totaux bruts de kills, dégâts et morts y sont gonflés, tandis que le `CS/min`, le `Gold/min` hors kills, le `Vision Score/min` (`VSPM`) et le `Ward Clear/min` (`WCPM`) grimpent de façon monotone de Iron à Challenger ([League of Graphs — Stats](https://www.leagueofgraphs.com/stats), [Mobalytics GPI](https://mobalytics.gg/infographics/gpi-gamer-performance-index/)).
   - **Le mythe des « 10 CS/min » en soloQ :** même en Master/Challenger 2026, la médiane réelle des laners soloQ plafonne entre **7,5 et 8,3 CS/min** (car la soloQ comporte plus de fights que la scène pro). Sur les **1 787 parties classées 16.1–16.23** du cache d'Ascend (lobbies Émeraude/Diamant), le 90e percentile (`p90`) de `CS/min` est à **8,84 (Top)**, **8,49 (Jungle)**, **8,75 (Mid)** et **9,19 (ADC)** (`src/lib/rankReference.json:58-72, 523-537, 988-1002, 1453-1467`). Seuls les pros en match officiel atteignent **8,5 à 9,8 CS/min** sur Mid/ADC grâce aux rotations propres et à l'allocation disciplinée des waves ([Oracle's Elixir — Player Stats 2026](https://oracleselixir.com/stats/players/byTournament), [GOL.gg — Season 16 Stats](https://gol.gg/players/list/season-S16/split-ALL/tournament-ALL/)).
2. **Différence structurelle SoloQ Élite vs Pro Play (Saison 16) :**
   - **Vision :** un Support Émeraude/Diamant pose en médiane `2,65 VSPM` et achète `6` Control Wards par partie (`src/lib/rankReference.json:2007-2038`), alors qu'un Support LCK/LEC S16 tourne à **3,8–4,4 VSPM**, **~0,45–0,55 Control Ward/min** (13 à 18 pinks sur 30 min, facilitées par les pinks à 40 g post-quête en 2026) et **0,40–0,55 WCPM** ([GOL.gg S16](https://gol.gg/players/list/season-S16/split-ALL/tournament-ALL/)). Surtout, chez les pros, **Jungle** (`1,4–1,8 VSPM`, `0,35–0,45 WCPM`) et **Mid/Top** achètent 4 à 7 Control Wards par match contre **0 en médiane** en soloQ Émeraude/Diamant pour Top/Mid/ADC (`src/lib/rankReference.json:165, 1095, 1560`) !
   - **Morts avant 15:00 :** en soloQ Émeraude/Diamant 16.x, la médiane est de **2 morts avant 15:00** (Top 2,43 moyenne, Jungle 2,09, Mid 2,41, ADC 2,64, Support 2,52 — `src/lib/rankReference.json:352, 817, 1282, 1747, 2212`). En pro play, la moyenne par joueur avant 15:00 est de **0,6 à 1,1 mort** ([Oracle's Elixir](https://oracleselixir.com/)).
   - **Répartition des ressources (Gold Share & Damage Share) :** en pro play ([Oracle's Elixir Definitions](https://timsevenhuysen.com/)), l'or est fortement canalisé vers **ADC (25–28 % Gold Share, 28–33 % Damage Share)** et **Mid (22–25 % Gold Share, 25–30 % Damage Share)**, au détriment du **Jungle (17–19 % Gold Share)** et du **Support (12–14 % Gold Share)**. En soloQ, le Jungler capte beaucoup plus d'or (**450 g/min médiane** en Émeraude/Diamant 16.x, soit devant Top `411 g/min` et Mid `423 g/min` ! — `src/lib/rankReference.json:76, 541, 1006`). Le moteur ne doit donc **jamais** appliquer les cibles de Gold Share pro à un jungler de soloQ, mais **doit** les utiliser en contexte `teamContext = true` (scrims/tournois).
3. **Avance d'horloge 2026 sur `CS@10` et `CS@15` :**
   - Attention critique pour tout benchmark antérieur à 2026 : comme les sbires sortent à **0:30** au lieu de 1:05 (+35 s, soit +1 wave complète à 10:00 et +1 à 2 waves à 15:00 avec le passage aux vagues de 25 s dès 14:00), le CS théorique parfait en lane à 10:00 est passé de 107/114 ( pré-2026) à **~120 sbires**, et les médianes `CS@15` en Émeraude/Diamant 16.x atteignent déjà **113 (Top)**, **106 (Jungle)**, **117 (Mid)** et **118 (ADC)** (`src/lib/rankReference.json:291, 756, 1221, 1686`), contre ~95–102 en 2024–2025 ! Tout benchmark pré-2026 de `CS@10` ou `CS@15` est **obsolète d'environ −12 à −16 CS**.

### 1.2 Règles concrètes pour le moteur

#### Règle R1.1 — Étalonnage multi-paliers par rang réel du joueur (`IRON` → `CHALLENGER`)
- **Métrique :** Percentiles (`p10, p25, p50, p75, p90`) de chaque indicateur par couple `(tier, role)` sur la saison `16.x`, avec comparaison au palier actuel (`RankSnapshot.tier`) et au **palier cible (`tier + 1`)** (« Pour jouer comme un Diamant en Mid, il te manque +0,6 CS/min et −0,8 mort avant 15:00 »).
- **Méthode de détection (Riot API) :** Étendre `scripts/build-rank-reference.ts` et `ReferenceSource` (`src/lib/rankReferenceCore.ts:23`) pour échantillonner via `league-v4` (`/lol/league/v4/entries/RANKED_SOLO_5x5/{tier}/{division}` sur division `II` de chaque palier `IRON` à `DIAMOND` + `/masterleagues`, `/grandmasterleagues`, `/challengerleagues`) → `match-v5` (`queue=420`, `gameDuration >= 900`, `gameVersion` commençant par `16.`) → calcul hors-ligne de la table JSON embarquée.
- **Seuils / plages de référence :** Voir **Tables de référence complètes** en fin de rapport. Déclencher un constat positif si le joueur dépasse le `p60` du rang supérieur sur ≥ 10 games ; déclencher un axe prioritaire si un fondamental est `< p25` de son propre rang sur ≥ 10 games.
- **Sources :** [Riot Developer Portal — League-V4 & Match-V5](https://developer.riotgames.com/apis), [League of Graphs](https://www.leagueofgraphs.com/), données internes `src/lib/rankReference.json` (1 787 matchs `16.1–16.23`).
- **Force de la preuve :** **Données (Data)** — distributions empiriques directes Riot Match-V5.

#### Règle R1.2 — Part des dégâts rapportée à la part d'or (`Damage-to-Gold Conversion Efficiency`)
- **Métrique :** `dmgPerGold = totalDamageDealtToChampions / totalGold` et écart `conversionDelta = teamDamagePercentage - teamGoldPercentage` (avec `teamGoldPercentage = participant.totalGold / sum(team.totalGold)` et `challenges.teamDamagePercentage`).
- **Méthode de détection (Riot API) :** Lecture directe dans `Match-V5` (`participants[].totalDamageDealtToChampions`, `goldEarned`, `challenges.teamDamagePercentage`). Aucun appel supplémentaire.
- **Seuils / plages de référence :**
  - **ADC & Mid (carries) :** `teamGoldPercentage` typique `22–27 %`. Alerte « Ressources non converties » si le joueur a `teamGoldPercentage >= 0.24` (ou ≥ 1 500 g d'avance à 15:00) mais `conversionDelta <= -0.06` (ex. 25 % de l'or de l'équipe pour seulement 17 % des dégâts) sur ≥ 5 parties d'un champion carry.
  - **Top / Jungle bruiser-carry :** seuil `conversionDelta <= -0.05` hors tanks (`TANKS` dans `src/lib/microReview/championClasses.ts`).
  - **Exemption :** champions `TANKS` et enchanteurs (`UTILITY` hors `DAMAGE_SUPPORTS`).
- **Sources :** [Oracle's Elixir — Gold Share & Damage Share](https://oracleselixir.com/), [Tim Sevenhuysen — Rating Metrics](https://timsevenhuysen.com/). Validité 2026 : **totale** (ratio structurel indépendant des timers).
- **Force de la preuve :** **Données + Consensus d'experts (Data / Expert consensus)**.

---

## Question 2 — Fondamentaux de phase de lane enseignés par les coachs

### 2.1 Constats analytiques

Les coachs de haut niveau (AloisNL et Coach Chippys en Top, Coach Curtis / Mysterias / Shok en Mid, xFSN Saber / Neon / Charlie en Bot, VeigarV2 / LS en multi-rôles) convergent sur **6 piliers de laning** :
1. **Wave management (slow push → crash → bounce → freeze) :**
   - **Slow push :** accumuler 2 à 3 vagues en ne tuant que les casters adverses ou au dernier coup, pour créer un « bouclier » de sbires qui interdit au vis-à-vis de trade et ouvre une fenêtre de `cheater recall`, de `dive`, de vision profonde ou de roam ([Coach Chippys S16 Wave Guide](https://www.youtube.com/@CoachChippys), AloisNL).
   - **Crash :** faire entrer toute la vague sous la tour adverse (en 2026 : canons à **1:30, 3:00, 4:30, 6:00**).
   - **Bounce & Freeze :** après un crash, la vague adverse repousse inévitablement (`bounce`). Pour **freeze** devant sa propre T1 sans qu'elle n'entre sous tour, il faut garder un excédent d'environ **3 à 4 casters ennemis** en vie hors de portée des tirs de la T1.
2. **Recall timings (« Good Reset vs Tempo Death ») :**
   - Un bon recall se lance immédiatement après un **crash complet** (idéalement sur la vague précédant une vague canon, car le canon met longtemps à mourir sous tour ennemie) avec un palier d'objet significatif (≥ 800–1 300 g : Bottes T2, Lost Chapter, B.F. Sword à 1 300 g, Pickaxe, Dirk).
   - Un mauvais recall (« tempo loss ») survient soit **à court de < 150 g d'un composant majeur**, soit pendant que la vague pousse vers l'ennemi, soit sans TP avec perte de ≥ 1 vague entière sous sa propre T1.
3. **Pics de niveaux (Level-2 / Level-3 / Level-6 spikes) :**
   - En **solo lane (Top/Mid)** : **Niveau 2** sur le **1er sbire de mêlée de la 2e vague** (7 sbires au total, vers **1:35–1:42** en 2026) ; **Niveau 3** après 2 vagues complètes + 3 sbires de mêlée de la 3e vague (canon wave) ; **Niveau 6** vers **5:15–5:45** sans mort ni XP perdue.
   - En **duo lane (Bot/Support)** : XP partagée à 65 % chacun (portée 1 500) → **Niveau 2** sur le **9e sbire** (les 6 de la 1re vague + **3 sbires de mêlée** de la 2e vague, vers **1:42–1:50** en 2026) ; **Niveau 3** sur la **4e vague** ([LoL Wiki — Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion)), vérifié sur cache 16.x dans `RECHERCHE_CONNAISSANCES.md:67`).
4. **Trading windows :** trade uniquement quand (a) un sbire allié va mourir (punition de last-hit / « trading stance »), (b) le sort clé adverse vient d'être utilisé dans la wave (`cooldown window`), (c) l'avantage de vague / niveau est acquis, et (d) la position du jungler ennemi l'autorise.
5. **Jungle tracking en lane :** sachant que les camps spawn à **0:55** (Krugs/Gromp **1:07**) et le Scuttle à **2:55**, un jungler 3-camps peut gank dès **1:55–2:15**, et un jungler full clear (6 camps) termine entre **2:45 et 3:05** (`RECHERCHE_CONNAISSANCES.md:68`). Avancer au-delà du milieu de sa lane (`D > 0,52`) entre **2:35 et 3:20** du côté où le jungler adverse finit son clear sans ward en rivière est l'erreur n° 1 de mort précoce en soloQ.

**Ce qui est détectable vs non détectable dans `Timeline-V5` :**
- `Timeline-V5` **ne contient pas** la position ni le nombre des sbires vivants. On **ne peut donc pas** prouver directement un « slow push à 3 casters » s'il ne produit aucun écart de CS/XP/position.
- En revanche, **les conséquences exactes** d'un freeze réussi, d'un mauvais recall (perte de vague sous tour) et d'un non-respect de timer de gank ou de pic de niveau 6 **sont mathématiquement prouvables** en croisant les positions par minute, les deltas `xp` / `minionsKilled`, les événements `LEVEL_UP`, `ITEM_PURCHASED` et `TURRET_PLATE_DESTROYED` !

### 2.2 Règles concrètes pour le moteur

> *Note d'intégration : Ascend détecte déjà le pic Niv 2/3 (`V5`), le `cheater recall` raté (`V5`), le `dive 1 pour 1` (`V5`) et l'ouverture à 5:00 (`M12`). Les 4 règles ci-dessous comblent les angles morts restants.*

#### Règle R2.1 — Perte de vague sur mauvais recall (`bad-recall-wave-loss`)
- **Métrique :** XP et CS perdus pendant le trajet base → lane suite à un recall volontaire avant 14:00 (hors mort, hors usage de Teleport).
- **Méthode de détection (Riot API) :**
  1. Identifier un recall volontaire à $t_{\text{shop}} \in [120\text{ s}, 840\text{ s}]$ via `recallsOf` (`ITEM_PURCHASED` filtré des `ITEM_UNDO` dans les 10 s et à $> 20\text{ s}$ d'un respawn).
  2. Exclure les retours en Teleport : si à la minute $\lfloor t_{\text{shop}}/60 \rfloor + 1$ la distance parcourue depuis la fontaine dépasse la vitesse de marche maximale (déjà estimée dans `roamLedger.ts`).
  3. Comparer sur la fenêtre $[m_0, m_0 + 1]$ la prise d'XP du joueur ($\Delta \text{XP}_{\text{me}}$) à celle du vis-à-vis direct ($\Delta \text{XP}_{\text{opp}}$, resté vivant hors base) : en Saison 2026, une vague standard vaut ~280–340 XP solo.
- **Seuils / plages de référence :**
  - Si $\Delta \text{XP}_{\text{opp}} - \Delta \text{XP}_{\text{me}} \ge 260\text{ XP}$ (solo lane Top/Mid) ou $\ge 170\text{ XP}$ (ADC) **et** que l'adversaire prend une plaque (`TURRET_PLATE_DESTROYED` sur la lane dans les 45 s autour de $t_{\text{shop}}$) → **Gravité 2** (`bad-recall-wave-loss`).
  - Sans plaque perdue mais déficit $\ge 350\text{ XP}$ sur la minute du recall → **Gravité 1**.
- **Sources :** LS & VeigarV2 (théorie du reset/tempo), Coach Chippys ([Season 16 Wave Control](https://www.youtube.com/@CoachChippys)), valeurs d'XP sbires 2026 ([LoL Wiki — Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- **Force de la preuve :** **Consensus d'experts + Données mécaniques Riot**.

#### Règle R2.2 — Punition de pic Niveau 6 non respectée (`level-6-spike-death`)
- **Métrique :** Mort face à son vis-à-vis direct alors que celui-ci vient d'atteindre le niveau 6 (déblocage de l'ultime) et que le joueur est encore niveau 4 ou 5.
- **Méthode de détection (Riot API) :**
  1. Lire l'horodatage exact $t_{6,\text{opp}}$ de `LEVEL_UP` (`level === 6`) du vis-à-vis direct (ou d'un des deux adversaires bot en 2v2) et $t_{6,\text{me}}$ du joueur dans `Timeline-V5`.
  2. Chercher un `CHAMPION_KILL` où `victimId === pid`, le vis-à-vis est `killerId` ou dans `assistingParticipantIds` (sans intervention du jungler ennemi pour isoler l'erreur de lane), avec $t_{6,\text{opp}} \le t_{\text{death}} \le \min(t_{6,\text{opp}} + 25\text{ s}, t_{6,\text{me}})$.
- **Seuils / plages de référence :** Applicable à tous les rangs en Top, Mid, Bot et Support entre `4:30` et `8:00`. Sévérité indexée sur `wakeCost` v2 (`mistakeTiers.ts`).
- **Sources :** Coach Curtis (Mid fundamentals — Level 6 all-in windows), AloisNL (Top lane level-up timers), `Timeline-V5` `LEVEL_UP` events ([Riot API Docs](https://developer.riotgames.com/apis#match-v5)).
- **Force de la preuve :** **Consensus d'experts + Preuve déterministe exacte (ms)**.

#### Règle R2.3 — Détection d'un Freeze subi (ou infligé) en lane (`lane-frozen-out`)
- **Métrique :** Maintien prolongé de la rencontre en zone proche de la T1 ennemie avec décrochage simultané de CS sans mort ni roam.
- **Méthode de détection (Riot API) :**
  1. Sur 2 relevés consécutifs $m, m+1 \in [4, 13]$ (Top ou Bot en priorité, lanes longues) : les deux vis-à-vis sont vivants et présents dans la même lane, à une distance de la T1 ennemie comprise entre `1 200` et `3 200` unités (zone de freeze devant la T1 adverse), aucun kill/roam du joueur.
  2. Sur l'intervalle $[m-1, m+1]$ (2 minutes = 4 vagues = 24–25 sbires) : $\Delta \text{CS}_{\text{opp}} \ge 14$ tandis que $\Delta \text{CS}_{\text{me}} \le 6$ (ratio $\le 45 \%$).
- **Seuils / plages de référence :**
  - Si le joueur subit cet état : constat `lane-frozen-out` (prescription : appeler le jungler/support pour crash, ou feinter un roam/recall plutôt que perdre CS + mourir sur gank).
  - Si le joueur **inflige** cet état à son vis-à-vis ($\Delta \text{CS}_{\text{me}} \ge 14$, $\Delta \text{CS}_{\text{opp}} \le 6$ devant sa propre T1) : **indicateur positif** de maîtrise du wave management pour les rangs Platinum+.
- **Sources :** AloisNL & Coach Chippys (S16 Top Lane Wave Control), xFSN Saber & evandabank (Bot lane freeze).
- **Force de la preuve :** **Consensus d'experts** (heuristique géométrique + CS sur 2 frames, à valider sur 20 extraits vidéo avant activation en tag).

#### Règle R2.4 — Mort sur fenêtre de premier clear jungle sans vision (`gank-timer-unwarded-death`)
- **Métrique :** Mort d'un laner sur un gank du jungler adverse pendant la fenêtre standard du 1er clear 2026 (`2:35–3:30`) alors que le joueur est avancé dans sa lane avec sa trinket disponible.
- **Méthode de détection (Riot API) :**
  1. `CHAMPION_KILL` avec `victimId === pid` entre `155 s` (`2:35`) et `210 s` (`3:30`), où le jungler adverse est `killerId` ou dans `assistingParticipantIds`.
  2. Position du `CHAMPION_KILL` (exacte dans l'événement !) située au-delà du milieu de sa lane (`tempoLine D >= 0.50` dans `geometry.ts`).
  3. Aucune `WARD_PLACED` du joueur (ou du duo en Bot) dans les `90 s` précédant la mort (la Stealth Ward dure 90–120 s aux premiers niveaux).
- **Seuils / plages de référence :** S'applique dès Silver+ (en Iron/Bronze, regrouper sous l'apprentissage de base du premier ward à `1:15–2:15`).
- **Sources :** Team Liquid Perry (« How to Jungle in 2026 », clear 2:45–3:05 + Scuttle 2:55), Coach Mysterias (« Season 16 Mid Lane Guide »), [Patch 26.1 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/).
- **Force de la preuve :** **Données + Consensus d'experts**.

---

## Question 3 — Jungle : pathing, timings de gank, setups d'objectifs, tempo et invade

### 3.1 Constats analytiques

En Saison 2026 (`16.x`), la jungle repose sur une horloge très resserrée (camps à `0:55`, Krugs/Gromp à `1:07`, Scuttle à `2:55`, Voidgrubs `8:00`, Dragon `5:00`, Herald `15:00`, Baron `20:00`) et sur la quête à **35 stacks** (Smite `600 → 1 000 → 1 400`, ratios tanks/AP renforcés en `26.16`). Les analystes jungle (Agurin, Perry, Coach Leo, Kirei, Eagz) évaluent un jungler sur **5 marqueurs objectifs** :
1. **Archétypes de 1er clear :**
   - *Full clear 6 camps (standard 2026)* : `24` `jungleMinionsKilled` (4 CS par camp) atteints avant `3:05`, arrivée au Scuttle à `2:55` au niveau 4.
   - *3-camp gank / invade (Raptors-Red-Krugs ou Buff-Buff-Gromp)* : `12` `jungleMinionsKilled` vers `2:00–2:10` (niveau 3) suivi d'une présence en lane ou dans le quadrant adverse.
   - *Raptor start tempo loop* : départ Raptors (`0:55`) → clear complet → les Raptors respawn dès `3:10–3:20`, exigeant un premier reset vers `3:25–3:45` pour dépenser `900–1 200 g` (médiane mesurée sur le cache 16.x d'Ascend : `firstRecallSec = 250 s` soit `4:10` tous junglers confondus, `p20 = 207 s` soit `3:27`, `firstRecallSpent = 1 000 g` — `src/lib/rankReference.json:889-909`).
2. **Contrôle des premiers Scuttle Crabs (`2:55`) et contre-jungle :** jusqu'ici invisible dans `Timeline-V5`, mais **directement fourni dans `Match-V5`** via `challenges.initialCrabCount` (0, 1 ou 2 des deux premiers Carapateurs sécurisés !), `challenges.scuttleCrabKills` et `challenges.enemyJungleMonsterKills` !
3. **Séquence de setup d'objectif (Dragon `5:00`, Grubs `8:00`, Herald `15:00`) :**
   - `T − 75 s à T − 50 s` : reset pour dépenser son or et recharger les charges du pet / Control Ward.
   - `T − 45 s à T − 20 s` : obtenir la `prio` de la lane adjacente (gank ou aide au push) et sweeper la fosse (`Oracle Lens`).
   - **Règle du « Contest or Crossmap » :** si les lanes adjacentes n'ont ni PV ni `prio` (ou si l'équipe est en infériorité numérique), le jungler **ne doit pas** entrer dans la fosse pour tenter un 50/50 fatal : il doit prendre les camps du quadrant opposé, les plaques ou l'objectif miroir (ex. Dragon 1 à `5:00–8:00` échangé contre camps top / dive top, ou Grubs `8:00` échangé contre Dragon).
4. **Discipline de complétion du Smite (35 stacks) :** retarder sa quête de jungle au-delà de `15:30–16:30` par excès de ganks ratés laisse le jungler avec un Smite à `1 000` face à un Smite ennemi à `1 400` sur le Herald (`15:00`) et le 3e Dragon !

### 3.2 Règles concrètes pour le moteur

> *Note d'intégration : Ascend possède déjà `overchase`, `full clear passif`, `contre-tempo`, `fenêtre de tempo non punie`, `gank qui coûte les camps`, `dragon tanké`, `smite volé` (`RAPPORT_MOTEUR.md:145-159`) et `gankLedger.ts`. Voici les ajouts à plus forte valeur ajoutée.*

#### Règle R3.1 — Désavantage de palier de Smite sur objectif contesté (`smite-tier-disadvantage-contest`)
- **Métrique :** Entrée en combat de fosse sur Herald (`≥ 15:00`), 3e+ Dragon ou Baron (`≥ 20:00`) alors que la quête de jungle du joueur (`ITEM_DESTROYED` de l'item `1204`, `src/lib/microReview/roleQuest.ts:18`) n'est **pas** terminée (Smite à 600 ou 1 000) tandis que celle du jungler adverse **est déjà terminée** (Smite à 1 400).
- **Méthode de détection (Riot API) :**
  1. Calculer $t_{\text{quest,me}}$ et $t_{\text{quest,opp}}$ via `questCompletion(match, timeline, pid)` (`roleQuest.ts:32`, ID `1204`).
  2. Pour tout `ELITE_MONSTER_KILL` pris par l'ennemi à $t_{\text{obj}}$ où $t_{\text{quest,opp}} < t_{\text{obj}} - 5\text{ s}$ et ($t_{\text{quest,me}} === \text{null}$ ou $t_{\text{quest,me}} > t_{\text{obj}}$) : si le jungler allié est présent à moins de `1 500` unités de la fosse (ou meurt dans le fight de fosse) → déclencher `smite-tier-disadvantage-contest` (« Le jungler adverse avait Primal Smite 1 400 contre ton Smite 1 000 : le 50/50 était mathématiquement perdant »).
- **Seuils / plages de référence :** Tous rangs, gravité 2 (3 sur Baron/Soul). Complétion normale de `1204` en Émeraude+ : `13:30–15:30`.
- **Sources :** [Patch 26.1 Notes — Jungle Quest 35 stacks & Smite 600/1000/1400](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), Agurin & Perry (S16 Jungle guides), `src/lib/microReview/roleQuest.ts:18`.
- **Force de la preuve :** **Données mécaniques exactes + Consensus d'experts**.

#### Règle R3.2 — Efficacité du 1er clear & contrôle des premiers Carapateurs (`early-jungle-tempo-kpi`)
- **Métrique :** Trio d'indicateurs de début de jungle : `jungleCsAt3` (`participantFrames` à `3:00`), `challenges.initialCrabCount` (`0`, `1` ou `2` dans `Match-V5`) et `challenges.jungleCsBefore10Minutes`.
- **Méthode de détection (Riot API) :**
  - `frames[3].participantFrames[pid].jungleMinionsKilled` (24 CS = 6 camps terminés avant `3:00` !) ;
  - `match.info.participants[i].challenges.initialCrabCount` et `challenges.jungleCsBefore10Minutes` + `challenges.enemyJungleMonsterKills`.
- **Seuils / plages de référence (Saison 2026) :**
  - **Iron–Silver :** `jungleCsAt3` médiane `16–20` (4–5 camps), `jungleCsBefore10Minutes` `42–50`.
  - **Gold–Emerald :** `jungleCsAt3` `20–24`, `jungleCsBefore10Minutes` `52–60`.
  - **Diamond–Challenger & Pros :** `jungleCsAt3 = 24` sur archétype full clear (sans gank Niv 3), `initialCrabCount >= 1` dans > 75 % des parties où au moins une lane adjacente a la `prio`, `jungleCsBefore10Minutes` `60–72`.
  - Règle Assistant : si sur ≥ 5 parties sans gank avant `3:00` (`kills + assists === 0` à `3:00` et pas d'invade subie), le joueur a en moyenne `jungleCsAt3 <= 19` → prescrire l'entraînement de vitesse de 1er clear en Practice Tool (gain gratuit de 15 à 25 s de tempo à chaque partie).
- **Sources :** [Riot Match-V5 ChallengesDto](https://developer.riotgames.com/apis#match-v5), Team Liquid Perry (« How to Jungle in 2026 »), `RECHERCHE_CONNAISSANCES.md:68`.
- **Force de la preuve :** **Données + Consensus d'experts**.

#### Règle R3.3 — Jungler à plus de 1 200 g en poche à `T − 45 s` d'un objectif épique (`jungle-unspent-gold-pre-obj`)
- **Métrique :** `currentGold` du jungler à la frame précédant un objectif contesté (`Dragon`, `Voidgrubs`, `Herald`, `Baron`).
- **Méthode de détection (Riot API) :** À la frame minute dans $[T_{\text{obj}} - 60\text{ s}, T_{\text{obj}} - 15\text{ s}]$ d'un objectif où les deux équipes se présentent à moins de `3 000` de la fosse : lire `participantFrames[pid].currentGold`. Si `currentGold >= 1 300` (un composant complet de retard en stats de combat) et que l'équipe perd le fight ou l'objectif → déclencher `unspent-gold-pre-obj` (applicable aussi aux carries dès `1 500 g`).
- **Seuils / plages de référence :** `≥ 1 300 g` avant 20:00 ; `≥ 1 600 g` après 20:00.
- **Sources :** Coach Curtis & Nathan Mott (règle du reset à `T − 75 s`), `RECHERCHE_CONNAISSANCES.md:195` (identifié comme candidat détecteur non encore codé).
- **Force de la preuve :** **Consensus d'experts + Données Timeline-V5**.

---

## Question 4 — Macro et mid/late game (setups 60–90 s, sidelanes, throws, timers de mort)

### 4.1 Constats analytiques

1. **La séquence universelle d'objectif (`T − 90 s` → `T = 0`) :**
   - `T − 90 s à T − 60 s` : **Reset synchronisé** (dépenser l'or, recharger les wards du Support). Sur le cache 16.x d'Ascend (`src/lib/microReview/timelineFigures.ts:9`), **l'équipe qui pose + détruit le plus de wards dans les 90 s précédant un objectif le sécurise dans 60 à 72 % des cas, contre 28 à 40 % lorsqu'elle est derrière en vision** !
   - `T − 60 s à T − 30 s` : **Push Mid en premier** (Botlane passée au Mid dès ~14:00–16:00), plus la wave de la sidelane côté objectif (le calibrage d'Ascend du 29/11 prouve qu'un ADC qui prend la wave côté objectif puis rejoint sécurise l'objectif dans **70 à 90 %** des cas contre **45–51 %** en restant passivement groupé au mid ! — `2026-11-29-phase2-late-game.md:48, 187`), tandis que le **Top** (avec TP ou Unleashed TP de quête) tient la sidelane opposée avec pression ou rejoint.
2. **Les « Throw Patterns » classiques en soloQ et en équipe amateur :**
   - **Overstay post-objectif / post-inhibiteur :** après avoir pris un Baron, un Dragon ou un inhibiteur, rester dans la base ou la jungle ennemie à `< 40 % PV`, avec `> 1 500 g` non dépensés, au moment exact où les adversaires réapparaissent avec **Homeguards** → don d'un shutdown (`bountyGold`) + perte du tempo Baron.
   - **Baron Power Play négatif :** en pro play ([Oracle's Elixir](https://oracleselixir.com/), [GOL.gg](https://gol.gg/)), un Baron rapporte en moyenne **+2 500 à +4 200 g** d'écart net pendant ses `180 s` de durée (via push synchronisé `4-1` ou `1-3-1` et Crystalline Overgrowth sur les T2/T3). En soloQ basse et moyenne, les joueurs partent jungler ou forcent un dive 3v5 et finissent les `180 s` avec un **Baron Power Play ≤ 0 g** !
   - **Cadeau de Shutdown sous Objective Bounties actives :** quand l'équipe est devant et que `OBJECTIVE_BOUNTY_PRESTART` s'active pour l'ennemi, forcer un dive risqué ou mourir isolé avec une prime personnelle donne simultanément le shutdown individuel **et** l'espace pour encaisser 1 à 2 tours sous Objective Bounty (+1 500 à +3 000 g de swing en 90 s).
3. **Timers de mort vs Objectifs (Saison 2026) :**
   - Formule vérifiée (`gameClock.ts` / [LoL Wiki — Death](https://wiki.leagueoflegends.com/en-us/Death)) : `BRW` par niveau × facteur temporel dès `15:00` (+50 % max). En 2026, un **Top niveau 19 ou 20** (Role Quest Top complétée) atteint les timers de réapparition les plus longs du jeu (~55 à 78 s après 30:00). Une seule mort isolée à `28:00+` sans TP disponible équivaut automatiquement à un Baron ou une fin de partie.

### 4.2 Règles concrètes pour le moteur

> *Note d'intégration : Ascend couvre déjà `M5 death-before-objective`, `M15 dead-during-objective`, `Phase 2 late-botlane-alone-sidelane` & `late-split-no-pressure` (`2026-11-29-phase2-late-game.md`) et `Phase 3 died-far-from-wincon` & `died-alone-to-enemy-wincon` (`2026-11-29-phase3-win-conditions.md`). Les 3 règles ci-dessous complètent la macro mid/late.*

#### Règle R4.1 — Baron Power Play gâché ou négatif (`baron-powerplay-wasted`)
- **Métrique :** Évolution de l'écart d'or d'équipe (`teamGap`) et des structures prises pendant les `180 s` suivant un `ELITE_MONSTER_KILL` (`monsterType === 'BARON_NASHOR'`) sécurisé par l'équipe du joueur.
- **Méthode de détection (Riot API) :**
  1. Soit $t_B$ le timestamp du Baron allié (si la partie dure au moins $t_B + 150\text{ s}$).
  2. Calculer $\text{BPP} = \text{teamGap}(\lfloor t_B/60 \rfloor + 3) - \text{teamGap}(\lfloor t_B/60 \rfloor)$ à partir des `totalGold` des 10 joueurs dans `Timeline-V5`, ainsi que le nombre de morts du joueur pendant $[t_B, t_B + 180\text{ s}]$.
- **Seuils / plages de référence :**
  - **Référence Pro (S16, Oracle's Elixir / GOL.gg) :** `+2 500 à +4 000 g` moyens par Baron.
  - **Référence SoloQ saine :** `+1 200 à +2 800 g`.
  - **Erreur `baron-powerplay-wasted` :** si $\text{BPP} < 0\text{ g}$ **et** que le joueur est mort pendant le buff Baron loin d'au moins 3 alliés (ou en dive base sans vague/tour tombée) → **Gravité 2** (3 si $\text{BPP} \le -1\,500\text{ g}$). Afficher systématiquement le chiffre `Baron Power Play` dans le récapitulatif d'équipe et solo.
- **Sources :** [GOL.gg — Baron Power Play metric](https://gol.gg/), [Oracle's Elixir](https://oracleselixir.com/), [LoL Wiki — Baron Nashor (180s buff)](https://wiki.leagueoflegends.com/en-us/Baron_Nashor).
- **Force de la preuve :** **Données + Consensus d'experts**.

#### Règle R4.2 — Throw de Shutdown pendant une fenêtre d'Objective Bounties (`throw-under-objective-bounty`)
- **Métrique :** Mort évitable d'un joueur porteur d'une prime (`bounty >= 300 g` sur l'événement `CHAMPION_KILL`, champ `bounty` + `shutdownBounty` de `Timeline-V5`) alors que l'ennemi bénéficie d'Objective Bounties actives (`OBJECTIVE_BOUNTY_PRESTART` → `OBJECTIVE_BOUNTY_FINISH`).
- **Méthode de détection (Riot API) :**
  1. Construire les intervalles $[t_{\text{start}}, t_{\text{finish}}]$ où `OBJECTIVE_BOUNTY_PRESTART` cible l'équipe adverse (`teamId !== player.teamId` selon la convention du payload Riot — à vérifier sur 1 match en cache).
  2. Détecter un `CHAMPION_KILL` dans cet intervalle où `victimId === pid`, `shutdownBounty >= 300` (ou `bounty + shutdownBounty >= 600`), en infériorité numérique (`alliesWithin(2500) < enemiesInvolved - 1`), suivi d'un `OBJECTIVE_BOUNTY_FINISH` encaissé par l'ennemi ou d'une tour/objectif perdu dans les `90 s`.
- **Seuils / plages de référence :** Tous rangs dès Gold+ ; coût réel capté par `wakeCost` v2, mais le **diagnostic** doit nommer explicitement le throw (« Tu portais un shutdown alors que les Objective Bounties étaient actives : mourir en infériorité a financé le comeback adverse »).
- **Sources :** `Timeline-V5` (`OBJECTIVE_BOUNTY_PRESTART`, `OBJECTIVE_BOUNTY_FINISH`, `shutdownBounty` — [Riot API Docs](https://developer.riotgames.com/apis#match-v5)), Coach Curtis / Broken by Concept (« How leads are thrown in Mid Game »).
- **Force de la preuve :** **Données mécaniques exactes + Consensus d'experts**.

#### Règle R4.3 — Sous-utilisation du 7e slot ADC et de l'Empowered Recall / Tier 3 Boots Mid post-quête (`role-quest-reward-underused`)
- **Métrique :** Exploitation des nouvelles récompenses de Role Quests 2026 après `questCompletion` (`roleQuest.ts`).
- **Méthode de détection (Riot API) :**
  - **Top :** étendre `deathTimerSec` (`src/lib/microReview/gameClock.ts`) aux niveaux **19 et 20** pour que `M15 dead-during-objective` et `wakeCost` ne sous-estiment plus la durée de mort d'un Top en late game (`DONNEES_JEU_2026.md:106`).
  - **ADC (7e slot bottes) :** si la partie dépasse `32:00`, que la quête `1202` est terminée, que l'ADC accumule `currentGold >= 1 300 g` pendant 2 frames consécutives tout en n'ayant que 5 objets hors bottes (ou a vendu ses bottes par réflexe d'anciennes saisons au lieu d'utiliser le 7e slot) → constat éducatif Saison 2026.
- **Seuils / plages de référence :** Saison 2026 uniquement (`16.x`).
- **Sources :** [Patch 26.1 Notes — Role Quests](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), `src/lib/microReview/roleQuest.ts:13-19`.
- **Force de la preuve :** **Données officielles Riot 26.1**.

---

## Question 5 — Support et vision : timing, zones, vision denial, Faelights et roaming

### 5.1 Constats analytiques

1. **Cycle de vision en 3 temps (ShoDesu, CoreJJ, Coach Cupcake, stats LCK/LEC S16) :**
   - Un bon Support ne pose **jamais** ses 3–4 wards au hasard en lane : il synchronise son **reset à `T − 75 s`** d'un objectif pour recharger son item de support + acheter **2 Control Wards** (**40 g l'unité** une fois la quête `World Atlas` à 500 g complétée en 2026 !), établit une **ligne de vision avancée** (`river` + entrées de jungle adverse + **Faelights** pour le bonus de +25 % portée et la zone révélée de 45 s) avec l'escorte du Jungler/Mid à `T − 50 s`, puis **retourne éventuellement recharger** ou décale la ligne si l'ennemi conteste.
2. **Transition Trinket obligatoire (`Stealth Ward` → `Oracle Lens`) :**
   - Dès que la quête Support atteint le premier palier donnant les wards actives (autour de `8:00–10:30` selon le rythme de stack), garder le totem jaune (`3340`) est une erreur pure : il fait doublon avec la limite de 3 Stealth Wards posées et prive toute l'équipe de `vision denial` (`Oracle Lens`, item `3364`). `Match-V5` expose même directement `challenges.twoWardsOneSweeperCount` et `challenges.wardTakedownsBefore20Minutes` !
3. **Roams du Support en Saison 2026 (après le nerf Patch 26.16) :**
   - Un roam valide part sur **un timer précis** : (a) après avoir **crash** la vague bot sous tour adverse (`bounce` lent qui protège l'ADC), (b) directement **depuis la base après un reset** en passant par le couloir mid (`pathing to mid` par défaut enseigné à partir d'Émeraude+), ou (c) pendant que l'ADC est lui-même en base.
   - En **Patch 26.16**, Riot a durci la pénalité sur la progression de la quête Support lors des roams précoces prolongés avant le niveau 5 : un roam raté niveau 2–4 coûte désormais à la fois le farm/PV de l'ADC **et** 1 à 2 minutes de retard sur l'obtention des wards et des Control Wards à 40 g (`RECHERCHE_CONNAISSANCES.md:65`).

### 5.2 Règles concrètes pour le moteur

> *Note d'intégration : Ascend possède déjà `support_control_wards_low` (`< 2` pinks), `support_vision_benchmark` (`< 1,8 VSPM`), `M6 no-ward-pre-obj`, `M7 forgot-trinket`, `roamLedger.ts` (coût sur l'ADC) et `roleQuest.ts` (écart de fin de quête `1203`). Voici les 3 règles haute précision manquantes.*

#### Règle R5.1 — Retard de passage au Sweeper après l'évolution de l'item Support (`late-sweeper-switch`)
- **Métrique :** Délai entre le déblocage des wards sur l'item de Support (`Runic Compass`, item `3866` via `ITEM_PURCHASED` / transformation de `3865` `World Atlas`) et l'acquisition d'`Oracle Lens` (`ITEM_PURCHASED` `itemId === 3364`).
- **Méthode de détection (Riot API) :**
  1. Pour `teamPosition === 'UTILITY'`, repérer le premier événement où l'item Support passe au palier 2 (ou, par repli universel sans dépendre d'un ID d'évolution, le moment $t_{\text{ward4}}$ où le Support pose sa **4e ward non-Control** ou atteint `9:30` avec $\ge 2$ retours en base).
  2. Chercher `ITEM_PURCHASED` avec `itemId === 3364` (`Oracle Lens`). Si $t_{\text{sweeper}} - t_{\text{ward4}} > 180\text{ s}$ (et qu'au moins un passage en base a eu lieu entre-temps !) ou si `3364` n'est jamais pris avant `15:00` → déclencher `late-sweeper-switch`.
- **Seuils / plages de référence :**
  - **Diamond+ & Pros :** switch au **1er passage en base** suivant l'évolution (`délai médian < 60 s`).
  - **Seuil d'erreur tous rangs :** `> 180 s` avec passage en base intermédiaire (**Gravité 1**, constat `vision_control`).
- **Sources :** [LoL Wiki — World Atlas / Runic Compass / Oracle Lens](https://wiki.leagueoflegends.com/en-us/World_Atlas), ShoDesu & Coach Cupcake (Support vision fundamentals).
- **Force de la preuve :** **Données mécaniques exactes + Consensus d'experts**.

#### Règle R5.2 — Sous-exploitation des Control Wards à 40 g post-quête (`post-quest-pink-drought`)
- **Métrique :** Nombre de Control Wards achetées/posées par le Support **après** la fin de sa Role Quest (`ITEM_DESTROYED` de `1203` dans `roleQuest.ts:17, 44`), rapporté aux minutes restantes de la partie.
- **Méthode de détection (Riot API) :**
  1. Lire $t_{\text{end}}$ via `questCompletion(match, timeline, pid)` (`roleQuest.ts`). Si la partie dure au moins $t_{\text{end}} + 600\text{ s}$ (10 min de mid/late game avec les pinks à **40 g**).
  2. Compter les `WARD_PLACED` (`wardType === 'CONTROL_WARD'`, `creatorId === pid`) avec `timestamp > t_end * 1000`.
- **Seuils / plages de référence (Saison 2026) :**
  - **Pros S16 :** `~0,45–0,55 pink/min` (`4,5 à 5,5` par 10 min).
  - **Émeraude/Diamant 16.x (`rankReference.json:2025-2037`) :** médiane `6` sur toute la partie (`p75 = 9`, `p90 = 14`).
  - **Seuil d'alerte :** `< 0,15 pink/min` après $t_{\text{end}}$ (soit 0 ou 1 seule pink à 40 g posée en plus de 10 minutes de mid/late game !) → constat spécifique Saison 2026.
- **Sources :** [Patch 26.1 Notes — 40g Control Wards on Support Quest](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/), [GOL.gg S16 Support stats](https://gol.gg/), `src/lib/rankReference.json:2024-2038`.
- **Force de la preuve :** **Données + Règle officielle Saison 2026**.

#### Règle R5.3 — Score de Vision Denial précoce (`wardTakedownsBefore20Minutes`)
- **Métrique :** Nombre de wards ennemies détruites avant `20:00` par le Support et le Jungler.
- **Méthode de détection (Riot API) :** Lecture directe de `match.info.participants[i].challenges.wardTakedownsBefore20Minutes` (ou comptage des `WARD_KILL` avant `1 200 000 ms` dans `Timeline-V5`).
- **Seuils / plages de référence :**
  - **Support :** Iron–Gold `1–3` ; Platinum–Emerald `3–5` ; Diamond–Challenger `5–8+` ; Pros `7–12`.
  - **Jungle :** Iron–Gold `0–2` ; Platinum–Emerald `2–4` ; Diamond–Challenger `4–6+` ; Pros `6–10`.
  - Intégrer `wardTakedownsBefore20Minutes` dans les sous-indicateurs de l'axe `wardkill` du radar Support/Jungle (`src/lib/fundamentalsRadarCore.ts:123`) pour ne pas confondre un nettoyage proactif pré-Baron avec des wards nettoyées pendant un siège de base à 38 min.
- **Sources :** [Riot Match-V5 ChallengesDto](https://developer.riotgames.com/apis#match-v5), [GOL.gg WCPM](https://gol.gg/).
- **Force de la preuve :** **Données (Data)**.

---

## Question 6 — Mental et régularité : marqueurs de tilt, structure des sessions et objectifs pros

### 6.1 Constats analytiques

La littérature scientifique évaluée par les pairs et les analyses à grande échelle sur l'API Riot convergent remarquablement avec la méthodologie des coachs Challengers :

1. **Dégradation cognitive intra-session (la loi du « 3-Block ») :**
   - **Sapienza et al. (2018, *Royal Society Open Science*, 242 000 parties classées LoL)** démontrent qu'au sein des sessions de 3 parties ou plus, la performance individuelle (KDA, or, winrate) décline significativement au fil de la session, avec une chute de winrate dépassant **10 points** entre le début et la fin des longues sessions ([RSOS 5:180329](https://royalsocietypublishing.org/doi/10.1098/rsos.180329) — étude sur saisons antérieures, **toujours pleinement valide en 2026** car fondée sur la fatigue exécutive humaine).
   - **Vardal et al. (2022, *PLOS ONE*, « Mind the gap »)** prouvent que l'apprentissage moteur et décisionnel sur LoL progresse plus vite avec **des sessions courtes espacées sur plus de jours** qu'avec du « massed practice » (sessions marathons) ([PLOS ONE 17(10):e0275843](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0275843) — **valide en 2026**).
   - **Coach Curtis & Nathan Mott (*Broken by Concept*, méthode des « 3-Blocks »)** traduisent exactement cette donnée en discipline quotidienne : jouer par **blocs stricts de 3 parties classées en haute intensité (« War Mode »)**, suivis d'une **pause obligatoire d'au moins 45 à 60 minutes** loin de l'écran avant un éventuel second bloc.
2. **Dynamique temporelle du Tilt et du « Rage-Queue » :**
   - **Bonilla et al. (2024, *Frontiers in Psychology*)** mesurent que l'activation émotionnelle aiguë du tilt dure en moyenne **~30 minutes** ([Frontiers in Psychology 2024](https://www.frontiersin.org/journals/psychology) — **valide en 2026**).
   - **Deng et al. (2024, *CHI PLAY Companion*, 597 680 parties high-elo)** et les analyses **iTero (~100 000 parties Riot API)** montrent que le prédicteur comportemental le plus fort d'une chute de performance n'est pas une défaite isolée, mais la combinaison : **(a) relancer en `< 3 minutes` après 2 défaites consécutives (« rage-queue » sans review ni décompression)** + **(b) changer soudainement de champion ou de rôle (« rage-swap »)** ([ACM CHI PLAY 2024](https://dl.acm.org/) — **valide en 2026**).
3. **Comment les pros et Challengers fixent leurs objectifs :**
   - **Kleinman, Gayle & Seif El-Nasr (2021, *Frontiers in Psychology* 12:780234)** montrent que ce qui distingue statistiquement les joueurs de haut rang dans l'autorégulation de l'apprentissage (*Self-Regulated Learning*), c'est la **planification explicite avant la partie** (1 intention précise) couplée à l'évaluation causale après ([Frontiers 2021](https://www.frontiersin.org/articles/10.3389/fpsyg.2021.780234/full)).
   - **Contrat de processus de 3 semaines (Broken by Concept / Weldon Green) :** jamais d'objectif de LP (« passer Diamant cette semaine »). Toujours **1 contrat comportemental sur 21 jours** (pool limité à 2–3 champions, 3-blocks, review de la 1re mort) + **1 seul focus technique par bloc de 3–5 parties** (ce qui correspond exactement à `CoachingExperiment` dans Ascend !).

### 6.2 Règles concrètes pour le moteur

> *Note d'intégration : Ascend implémente déjà `two_loss_stop` (pause 30 min), `long_session` (dès la 4e partie), `movement_break` (6 min après 1 h), `bad_hour_performance` et `new_champion_learning` (`RECHERCHE_CONNAISSANCES.md:151-158`). Voici les **2 détecteurs comportementaux fins** issus de Deng et al. (2024) et du 3-Block qui manquent encore.*

#### Règle R6.1 — Détection du « Rage-Queue & Rage-Swap » post-défaite (`tilt-rage-queue-swap`)
- **Métrique :** Temps inter-parties $\Delta t_{\text{queue}} = \text{gameCreation}_{k} - (\text{gameCreation}_{k-1} + \text{gameDuration}_{k-1} \times 1000)$ après une défaite lourde ou 2 défaites, combiné à un changement impulsif de champion hors pool principal ou de rôle.
- **Méthode de détection (Riot API) :**
  1. Lire `info.gameCreation` et `info.gameEndTimestamp` (ou `gameCreation + gameDuration * 1000`) de deux matchs classés consécutifs $k-1$ et $k$ dans `Match-V5`.
  2. Déclencher `tilt-rage-queue` si le match $k-1$ est une défaite (surtout si `deaths >= p75` du rôle ou 2e défaite de suite) **et** que $\Delta t_{\text{queue}} < 210\text{ s}$ (`3 min 30 s` lobby inclus = le joueur a cliqué sur « Rejouer » dans les 15 secondes sans ouvrir la moindre review !).
  3. Aggraver en `tilt-rage-swap` si, lors de ce relancement éclair, le joueur sélectionne un champion avec `< 5` parties jouées dans la saison ou change de `teamPosition` volontairement.
- **Seuils / plages de référence :** Mesurer pour chaque joueur son winrate personnel dans les parties `rage-queue` vs parties avec $\Delta t_{\text{queue}} \ge 5\text{ min}$ (écart typique attendu : **−6 à −12 points de winrate** dès 15 occurrences).
- **Sources :** Deng et al. (CHI PLAY 2024, 597 680 parties), iTero « Analyzing Tilt », Bonilla et al. (2024).
- **Force de la preuve :** **Données scientifiques (Data — 600k+ parties)**.

#### Règle R6.2 — Décrochage mécanique et agressif de fin de session (`autopilot-shift-index`)
- **Métrique :** Dérive simultanée dans une même session (parties $4+$ contre parties $1–3$) de : `deathsBefore15` ($\uparrow$), `visionObjWards` ($\downarrow$) et `firstRecallSpent` / `M1 unused-gold` ($\uparrow$).
- **Méthode de détection (Riot API) :** Sur l'historique des sessions de ≥ 4 parties du joueur, comparer la médiane de `deathsBefore15` et `vspm` entre les parties de rang `1..3` dans la session (le « 3-Block ») et les parties `4+`.
- **Seuils / plages de référence :** Si sur ≥ 5 sessions longues, `winrate(games 1..3) - winrate(games 4+) >= 8 pts` ou `deathsBefore15(games 4+) - deathsBefore15(games 1..3) >= +0.7` → proposer dans « Mon plan » le **mode Contrat 3-Block** (objectif de processus : clôturer volontairement le bloc à 3 parties classées pendant 14 jours).
- **Sources :** Sapienza et al. ([RSOS 2018](https://royalsocietypublishing.org/doi/10.1098/rsos.180329)), Coach Curtis & Nathan Mott (*Broken by Concept* — 3-Block Process).
- **Force de la preuve :** **Données scientifiques + Consensus d'experts**.

---

## Question 7 — Comment les coachs et analystes mènent une review (frameworks, checklists et templates)

### 7.1 Constats analytiques

Les coachs professionnels et soloQ élites (Coach Curtis, Nathan Mott, VeigarV2, Coach Chippys, Coach Cupcake, We Teach League) rejettent unanimement la « review linéaire de 35 minutes » (regarder toute la VOD à ×1 en commentant chaque action), car elle dilue la mémoire de travail et produit 12 remarques dont 0 est retenue à la partie suivante. Le standard professionnel repose sur **4 règles d'ingénierie pédagogique** :

1. **La règle du « First Domino » (Domino n° 1) :**
   - Dans 80 % des parties de soloQ, les morts de `18:00` et `24:00` découlent d'un retard ou d'une mauvaise habitude apparue **dans les 8 à 10 premières minutes** (mauvais trade niveau 1–3, crash raté, mort sur le clear `2:55`, premier reset raté). Corriger le Domino n° 1 supprime en cascade 3 erreurs plus tardives ([Broken by Concept #284 — Learning from Deaths](https://www.youtube.com/@BrokenByConcept)).
2. **Plafond cognitif strict : 1 à 3 points par partie, 1 seul objectif d'entraînement :**
   - **Review flash inter-games (3 à 5 min max entre les parties d'un 3-Block) :** regarder **uniquement** (a) le Domino n° 1 (première mort ou premier gros décrochage de lane entre `1:30` et `10:00`, de `t − 45 s` à `t + 15 s`), et (b) le moment où la partie a basculé (`largest gold swing` hors garbage time). Noter **1 phrase cause racine** + **1 intention** pour la partie suivante.
   - **Deep review hebdomadaire ou avec coach (20 à 30 min sur 1 défaite serrée) :** audit complet des 10 premières minutes + 2 setups d'objectifs mid-game → extraction de **2 à 3 constats max**, convertis en **1 seul objectif de processus mesurable** pour les 5 à 15 prochaines parties.
3. **La grille « Information → Décision → Exécution » (I-D-E) :**
   - Pour chaque moment revu, le coach classe la cause dans l'une des **3 familles exclusives** :
     - **Information (Caméra / Minimap / Tab) :** « Je n'avais pas vu que le jungler avait montré ses Krugs / que le mid avait disparu / que l'ennemi avait son niveau 6 ou un Stopwatch ».
     - **Décision (Connaissance / Concept / Greed) :** « J'avais l'info, mais j'ai cru pouvoir tuer / finir la plaque avant qu'il n'arrive ».
     - **Exécution (Mécanique / Micro) :** « Le play était juste en théorie, mais j'ai raté mon Flash / mon combo / mon spacing ».
   - *Pourquoi c'est crucial pour Ascend :* une erreur d'**Information** se corrige par un **déclencheur visuel/auditif d'habitude** (ex. regarder la minimap à chaque canon à `1:30 / 3:00` ou appuyer sur `Tab` en sortant de base) ; une erreur de **Décision** se corrige par une **fiche Codex / règle métier** ; une erreur d'**Exécution** se corrige par du **Practice Tool / répétition sur le champion**.

### 7.2 Templates concrets et règles pour le moteur

#### Template T7.1 — Protocole « Review 4 minutes » (SoloQ inter-parties, intégré à un 3-Block)
1. **Écran pré-match (`0:30–1:30`, 30 s) :** Quel était mon plan des 3 premières waves (slow push / laisser push / prio niveau 2) et de quel côté démarrait le jungler ennemi ?
2. **Domino n° 1 (90 s) :** Ouvrir le 1er moment clé avant `12:00` à `t − 45 s`. Classer en **[Information | Décision | Exécution]**. Quelle était l'alternative à `t − 15 s` ?
3. **Point de bascule Mid-Game (90 s) :** Ouvrir le moment au plus gros coût `wakeCost` après `14:00` (hors garbage time). Étais-je synchronisé avec ma `win condition` et le timer d'objectif (`T − 60 s`) ?
4. **Verdict d'objectif (30 s) :** Ai-je respecté mon focus de session (`Oui / Partiel / Non`) ? Même focus pour la game suivante.

#### Template T7.2 — Protocole « Conversion Review → Objectif d'entraînement » (Formule `SI [Déclencheur] ALORS [Action]`)
Un coach ne formule jamais un objectif par un résultat négatif (« Moins mourir »), mais par une **règle `SI … ALORS …` attachée à un repère visible en jeu** :
- *Mauvais objectif :* « Arrêter de mourir aux ganks ».
- *Bon objectif (mesurable par Ascend) :* « **SI** l'horloge passe `2:25` et que ma wave dépasse le milieu de la lane, **ALORS** je pose ma ward dans le buisson rivière / Faelight et je me tiens du côté de ma ward ». Critère Ascend : `0 mort sur gank entre 2:30 et 3:30 sur ≥ 4 des 5 prochaines games`.

#### Règle R7.1 — Sélection automatique du « Domino n° 1 » en tête de Review (`first-domino-selector`)
- **Métrique :** Identification déterministe de la **toute première rupture d'équilibre** du joueur avant `12:00`, même si son coût immédiat en or est plus faible qu'une mort à `28:00` (car une mort à `4:00` ne coûte que ~300–450 g immédiats contre 1 600 g à `28:00`, ce qui la ferait passer derrière des erreurs de late game si l'on trie uniquement par `abs(gold)` !).
- **Méthode de détection (Riot API) :** Dans `gameMoments.ts`, garantir que parmi les **3 moments phares** proposés à l'ouverture de la Review d'une défaite (ou d'une phase de lane notée `C/D/F`), **le slot #1 est réservé au premier événement significatif avant `12:00`** (première mort, ou premier décrochage `goldDiff <= -500` / `xpDiff <= -350` sur 2 minutes) si un tel événement existe, et les slots #2–#3 prennent les plus gros swings d'or `wakeCost` du reste de la partie.
- **Seuils / plages de référence :** Fenêtre Domino n° 1 : `[0:55, 12:00]`, coût d'équipe ou perte de lane $\ge 0,25 \times F(t)$.
- **Sources :** Coach Curtis & Nathan Mott (*Broken by Concept* — First Domino rule), `2026-11-29-refonte-v2-gold.md:132` (qui trie aujourd'hui les 3 moments uniquement par valeur absolue d'or).
- **Force de la preuve :** **Consensus fort des coachs (Expert consensus)**.

#### Règle R7.2 — Qualification structurée `Information / Décision / Exécution` sur les moments corrigés (`ide-root-cause-tag`)
- **Métrique :** Répartition en % des causes racines auto-diagnostiquées par le joueur en micro-review (`infoPct`, `decisionPct`, `executionPct`).
- **Méthode de détection (App + Riot API) :** Ajouter un sélecteur facultatif en 1 clic (`👁️ Info manquée` · `🧠 Mauvaise décision` · `⚡ Exécution ratée`) à côté du champ « Raisons de l'erreur d'après moi » (`DECISIONS.md:51`). Si `infoPct >= 50 %` sur 10 erreurs → orienter `Mon plan` vers `map_awareness / jungle_tracking` ; si `executionPct >= 50 %` sur un champion récent → orienter vers la maîtrise du pool (`pool_coherence`).
- **Sources :** Kleinman et al. ([Frontiers in Psychology 2021](https://www.frontiersin.org/articles/10.3389/fpsyg.2021.780234/full)), We Teach League coaching rubric.
- **Force de la preuve :** **Consensus d'experts + Littérature SRL**.

---

## Question 8 — Jeu d'équipe pour les équipes amateurs (draft, scrims, rôles et métriques staff)

### 8.1 Constats analytiques

Les coachs d'équipes compétitives et académiques (Peter Dun, VeigarV2, Kubz, Tim Sevenhuysen) soulignent que les équipes amateurs (Clash, Open Tour / ligues régionales, équipes universitaires) échouent rarement par manque de mécanique individuelle, mais sur **3 failles collectives** :

1. **Préparation de Draft réaliste (Confort > Tier List pro) :**
   - En amateur, drafter un champion « méta LCK » sur lequel le joueur a `< 10` parties en saison fait chuter l'espérance de victoire d'environ **6 à 8 points** ([Do et al., FDG 2021](https://dl.acm.org/doi/10.1145/3472538.3472579) ; iTero Mastery study).
   - **Audit des 4 piliers d'une composition (Tim Sevenhuysen / Peter Dun) :** toute draft valide doit cocher (1) **au moins 1 waveclear sûr** pour tenir un siège Baron, (2) **un profil de dégâts mixte** (éviter `< 20 %` ou `> 80 %` de dégâts physiques/magiques hors vrai perce-tanks), (3) **au moins 1 outil d'engage ou de pick fiable**, et (4) **1 à 2 lanes gagnantes (`prio`) identifiées dès le chargement** pour donner un quadrant jouable au jungler à `2:55` et `5:00` / `8:00`.
2. **Processus de Scrim efficace (blocs de 3 parties) :**
   - `10 min avant le bloc` : brief d'intention (1 thème collectif du soir, ex. « Setup vision + mid wave à `T − 60 s` sur chaque Dragon et Baron », pas « gagner le scrim »).
   - `Entre Game 1→2 et Game 2→3 (max 7–10 min)` : débrief à chaud centré sur (a) la draft a-t-elle donné les lanes attendues à `8:00` ?, et (b) 2 timestamps précis liés au thème du soir. Jamais de débat d'ego de 25 min entre deux parties alors que l'adversaire attend dans le lobby !
   - `Après le bloc (20–30 min)` : bilan froid, mise à jour du Journal des drafts et assignation d'un point individuel par joueur si récurrent.
3. **Répartition claire du Shotcalling par tranche horaire (anti-brouhaha vocal) :**
   - `0:00 → 14:00 (Early)` : **Jungler** pilote le tempo des objectifs (`2:55`, `5:00`, `8:00`) ; les **Laners** donnent uniquement leur état de wave/prio dans `30 s` (« J'ai crash dans 15 s, dispo Grubs ») et les summoners adverses.
   - `14:00 → 20:00 (Mid transition)` : **Support + Jungler** dirigent le déplacement du bloc vision (`Faelights`, rivière, Herald `15:00`) et l'affectation des sidelanes.
   - `20:00+ (Late / Baron)` : **1 seul Primary Caller** tranche (`Baron turn`, `Reset`, `Crossmap`) pendant qu'un **Info Tracker** (souvent Support ou Top) annonce les timers (`Baron 60 s`, `Flash ADC adverse down`, `TP Top prêt`).

### 8.2 Métriques staff et règles concrètes pour le moteur d'équipe

#### Règle R8.1 — Indice EGR-15 et MLR (Early-Game Rating vs Mid/Late Rating d'équipe)
- **Métrique :** Séparation chiffrée pour un roster entre sa capacité à **créer une avance avant 15:00 (`EGR-15`)** et sa capacité à **convertir (ou remonter) après 15:00 (`MLR`)**, inspirée directement de la méthodologie d'Oracle's Elixir.
- **Méthode de détection (Riot API) :**
  1. Sur chaque partie d'équipe (`TeamSession` / scrim / flex 5v5 / custom avec timeline), calculer à `15:00` la probabilité de victoire attendue $P_{15} = \text{winProbabilityAt}(15:00)$ (`src/lib/microReview/winProbability.ts`, basée sur `teamGoldDiff@15`, `towersDiff@15`, `dragons@15`, `grubs@15`).
  2. `EGR_15 = round(100 * mean(P_15))` (50 = neutre, > 55 = équipe dominante en early, < 45 = early passif/perdant).
  3. `MLR = round(100 * mean(win_0_or_1 - P_15))` (`> +5` = excellente macro mid/late qui gagne plus que prévu par son état à 15:00 ; `< -5` = équipe qui « throw » ses avances en mid/late game !).
- **Seuils / plages de référence :**
  - Sur ≥ 8 parties d'équipe : `EGR_15 >= 55` et `MLR <= -8` → diagnostic automatique staff : **« Roster dominant en lane mais déficitaire en conversion post-15:00 (travailler les setups `T − 60 s` et le Baron Power Play) »**. Inversement, `EGR_15 <= 44` et `MLR >= +6` → **« Roster solide en macro mais mis en danger par ses drafts / ouvertures `0:00–14:00` »**.
- **Sources :** Tim Sevenhuysen — [Oracle's Elixir EGR & MLR Methodology](https://timsevenhuysen.com/), `src/lib/microReview/winProbability.ts`.
- **Force de la preuve :** **Données + Standard analytique esport (Data / Industry standard)**.

#### Règle R8.2 — Alerte d'équipe déséquilibrée en profil de dégâts (`team-damage-profile-skew`)
- **Métrique :** Part réelle des dégâts physiques vs magiques aux champions de l'équipe (`physicalShare = sum(physicalDamageDealtToChampions) / sum(totalDamageDealtToChampions)`).
- **Méthode de détection (Riot API) :** Lecture directe sur les 5 alliés dans `Match-V5` (`physicalDamageDealtToChampions`, `magicDamageDealtToChampions`, `trueDamageDealtToChampions` + achats d'armure/RM ennemis dans `participants[].item0..item6`).
- **Seuils / plages de référence :** Si `physicalShare >= 0.78` ou `physicalShare <= 0.18` (hors `trueDamageShare >= 0.15`) dans une défaite de session d'équipe de `>= 25 min` → rattacher automatiquement un badge d'alerte dans le **Journal des drafts** (`DraftJournalSection.tsx`) : « Profil de dégâts mono-type (`82 % AD`) puni par l'itemisation adverse ».
- **Sources :** Audit des 4 piliers de draft (Tim Sevenhuysen / Peter Dun), `RECHERCHE_CONNAISSANCES.md:198`.
- **Force de la preuve :** **Données + Consensus d'experts**.

#### Règle R8.3 — Indice de coordination de Vision d'équipe & Isolation Rate (`team-sync-metrics`)
- **Métrique :** Trois KPIs collectifs suivis par les analystes sur un roster :
  1. `Team Vision Share Distribution` : part du `visionScore` et des `controlWardsPlaced` assumée par les **4 non-supports** (cible amateur compétitif : **≥ 52 % du score de vision total de l'équipe** et **≥ 5 Control Wards cumulées hors Support** ; si `< 42 %`, le Support est laissé seul à éclairer la carte).
  2. `Team Isolated Death Rate` : % des morts de l'équipe après `14:00` survenant à `> 2 500` unités de tout allié sans échange crossmap (cible pro/semi-pro : `< 18 %` ; alerte amateur : `> 30 %`).
  3. `Objective Setup Presence @ T-30s` : nombre moyen de joueurs vivants hors base et du côté de l'objectif à `T_obj - 30 s` sur les objectifs contestés (cible : `>= 4,0 / 5` hors split-pusher désigné avec TP).
- **Méthode de détection (Riot API) :** Calcul pur sur `Match-V5` (`visionScore`, `challenges.controlWardsPlaced`) + `Timeline-V5` (`objectiveRules.ts` et `ledgerCore.ts`).
- **Sources :** [GOL.gg Team Stats](https://gol.gg/), [Oracle's Elixir](https://oracleselixir.com/).
- **Force de la preuve :** **Données + Consensus d'analystes pro**.

---

## Question 9 — Datasets publics et APIs (gratuits, légalement utilisables, saison courante) et licences

### 9.1 Comparatif juridique et technique pour Ascend (modèle Freemium prévu en `REFERENCE.md:22`)

| Source / API | Contenu Saison 2026 (`16.x`) | Coût | Licence & Conditions exactes | Verdict pour Ascend (Freemium commercial futur) |
|---|---|---|---|---|
| **1. Riot Games Official API (`league-v4` + `match-v5` + `timeline-v5`)**<br><https://developer.riotgames.com/> | Distributions exactes par **rang × rôle** (Iron → Challenger), matchs + timelines minute par minute + `ChallengesDto` de la saison `16.x` en direct. | **0 €** | **Riot Developer API Terms & Legal Jibber Jabber** (<https://www.riotgames.com/en/legal>) : usage commercial **autorisé** sous 5 conditions : (1) clé **Production** approuvée ; (2) conserver un **Free Tier** réel si offre Pro/Team payante ; (3) valeur ajoutée **transformative** (pas de revente brute de données) ; (4) aucune aide interdite pendant la partie (*Competitive Integrity* — Ascend est 100 % post-game ✅) ; (5) disclaimer légal Riot affiché. | **✅ SOURCE N° 1 RECOMMANDÉE** pour construire `rankReference.<patch>.json` sur les 10 paliers de rang (script hors-ligne 1 fois par patch, 0 requête runtime utilisateur). |
| **2. Riot Data Dragon (officiel)**<br><https://developer.riotgames.com/docs/lol#data-dragon> | Catalogue statique par patch (`16.23.1`) : champions, **items (coûts, stats, tags Legendary/Boots)**, sorts d'invocateur, runes, icônes. | **0 €** | Même cadre officiel **Riot Developer Terms / Legal Jibber Jabber**. Redistribuable dans une app approuvée respectant le Free Tier et le disclaimer. | **✅ INDISPENSABLE & LÉGAL** : comble le manque noté dans `RAPPORT_MOTEUR.md:123` (« Riot ne donne pas de catalogue d'objets ») ! `item.json` de Data Dragon donne gratuitement `gold.total`, `into`, `from`, `tags` pour chaque `itemId`. |
| **3. CommunityDragon**<br><https://www.communitydragon.org/> | Fichiers binaires/LCU extraits du client (icônes de quêtes `1200–1204`, descriptions détaillées, assets non présents dans Data Dragon). | **0 €** | Code outillage sous **MIT**, mais tous les assets appartiennent à **Riot Games** et relèvent intégralement du **Legal Jibber Jabber** Riot (<https://www.communitydragon.org/documentation>). Ne contourne aucune règle Riot. | **✅ AUTORISÉ** en complément de Data Dragon, sous réserve du même respect strict de la clé Production Riot. |
| **4. Oracle's Elixir (CSV téléchargeables 2026)**<br><https://oracleselixir.com/> | Toutes les parties **professionnelles Tier 1 & Tier 2 de 2026** (LCK, LPL, LEC, LCS, ERLs, MSI, Worlds) : `CSPM`, `VSPM`, `WPM`, `WCPM`, `DPM`, `Gold/Dmg Share`, `@10/@15` diffs, `First Blood`, `Dragons`, `Herald`, `Grubs`, `Baron`. | **0 €** | Téléchargement public gratuit pour recherche et analyse communautaire avec **attribution obligatoire à Tim Sevenhuysen / Oracle's Elixir** ; **interdiction de revendre les données brutes**. Pour embarquer des agrégats dérivés dans une offre commerciale payante, **demander un accord écrit par e-mail à Tim Sevenhuysen** (ou ne les afficher que dans le Free Tier avec attribution claire après accord). | **⚠️ EXCELLENT POUR CALIBRAGE INTERNE** (et benchmarks « Pro S16 » si accord écrit de l'auteur + attribution visible). |
| **5. GRID Open Access (Riot Esports Official Data)**<br><https://grid.gg/> | Flux officiels LoL Esports (Central Data Feed, Series State API). | **0 €** (Open Access) | **Strictement NON-COMMERCIAL** (étudiants, chercheurs, projets communautaires sans monétisation). Toute utilisation dans un produit commercial / freemium exige une licence entreprise payante auprès de GRID. | **❌ INTERDIT EN PRODUCTION COMMERCIALE** sous le tier gratuit (utiliser uniquement si recherche interne non distribuée, ou rester sur l'API Riot Match-V5). |
| **6. Leaguepedia Cargo API (Fandom)**<br><https://lol.fandom.com/wiki/Help:Leaguepedia_API> | Métadonnées tournois, drafts, tableaux de scores historiques LoL Esports. | **0 €** | **CC BY-SA 3.0** (texte/tables wiki) + **Fandom Terms of Use** (usage non-commercial par défaut sur le scraping API, rate-limits sévères, clause *ShareAlike* contaminante si redistribution directe de tables). | **❌ DÉCONSEILLÉ EN BACKEND PRODUIT** (risque juridique Fandom ToS + instabilité des rate limits). |
| **7. Scraping d'agrégateurs tiers (OP.GG, U.GG, Mobalytics, League of Graphs, GOL.gg)** | Moyennes par rang et winrates affichés sur leurs pages web. | — | **Conditions d'utilisation interdisant explicitement le scraping automatisé et la réexploitation commerciale** de leurs bases agrégées. | **❌ À PROSCRIRE** dans le code et les scripts d'Ascend (comme déjà tranché à raison dans `2026-11-29-refonte-v2-gold.md:160`). |
| **8. Datasets Kaggle / Zenodo / OSF académiques** | Échantillons figés de matchs Riot API (souvent 2020–2024, parfois CC0 / CC BY 4.0 déposés par des chercheurs). | **0 €** | Deux écueils : (1) presque toujours sur d'**anciennes saisons** (hors règle stricte `16.x` d'Ascend) ; (2) un chercheur ne peut pas accorder une licence CC0 sur la propriété intellectuelle sous-jacente de Riot au-delà du *Legal Jibber Jabber*. | **❌ INUTILE POUR LES BENCHMARKS 16.x** (utile uniquement via les articles scientifiques cités en Q6 pour les lois psychologiques du tilt). |

### 9.2 Architecture légale à 0 € recommandée pour Ascend

Pour disposer de **vraies distributions Saison 2026 (`16.x`) sur les 10 rangs × 5 rôles** sans frais d'hébergement ni risque juridique :
1. **Étendre `scripts/build-rank-reference.ts`** (exécuté par le développeur 1 fois par patch majeur avec la clé Riot) :
   - Pour chacun des 10 paliers (`IRON II`, `BRONZE II`, `SILVER II`, `GOLD II`, `PLATINUM II`, `EMERALD II`, `DIAMOND II`, `MASTER`, `GRANDMASTER`, `CHALLENGER`) : tirer 60 joueurs actifs via `league-v4` → tirer 3 à 4 `matchId` récents `queue=420` sur le patch `16.x` courant (en dédupliquant les `matchId` communs en Master/GM/Challenger) → ~200 matchs uniques + timelines par palier (~4 000 requêtes au total pour les 10 paliers, soit **~35 minutes une fois par mois** sur une clé Production Riot, ou **~55 minutes** sur une clé personnelle en phase de dev).
   - Compiler uniquement les **quantiles agrégés anonymes** (`n`, `mean`, `p2..p98`) dans `src/lib/rankReference.json` (~90 Ko compressé pour les 10 rangs × 5 rôles × 28 métriques !). C'est **100 % transformatif, anonyme, conforme aux Riot Developer Terms, gratuit (0 € serveur) et exact au patch près**.
2. **Embarquer `item.json` de Data Dragon (`16.23.1`)** sous forme d'une table légère `{ [itemId]: { goldTotal, depth, isBoots, tags } }` (~12 Ko) générée au build pour connaître le coût exact et le rang (composant vs objet complet vs bottes T1/T2/T3) de chaque achat sans deviner « 10 000 g = 3 objets ».

---

## Top 20 des ajouts les plus impactants pour le moteur d'Ascend (classés par ROI)

Ce classement tient compte de **tout ce qui est déjà codé dans Ascend au 30/11/2026** (`M1–M15`, `V2–V10`, `roamLedger`, `gankLedger`, `roleQuest`, `objectiveRules` v3, `winCondition`, `mistakeTiers` v2, `timelineFigures`, `rankReferenceCore`) afin de ne proposer que des **ajouts nets à fort levier** :

| Rang | Ajout proposé | Bloc cible | Coût API Riot | Pourquoi cet impact est maximal |
|---|---|---|---|---|
| **#1** | **Ingestion du bloc `participants[].challenges` (`Match-V5`) dans le feature store** (`scuttleCrabKills`, `initialCrabCount`, `enemyJungleMonsterKills`, `laneMinionsFirst10Minutes`, `jungleCsBefore10Minutes`, `wardTakedownsBefore20Minutes`, `soloKills`, `effectiveHealAndShielding`, `skillshotsDodged`, `teamDamagePercentage`, `bountyGold`) | Feature Store / Stats / Assistant | **0 requête** (déjà dans le JSON `Match-V5` en cache !) | Débloque d'un coup une douzaine de signaux officiels Riot (dont les Carapateurs jugés jusqu'ici introuvables dans `RAPPORT_MOTEUR.md:38`). |
| **#2** | **Table de référence multi-rangs complète (`IRON` → `CHALLENGER`) + comparaison `Rang actuel` vs `Rang cible (+1)`** (R1.1) | `rankReferenceBuild.ts` + Radar / Stats | **0 requête runtime** (script hors-ligne 1×/patch) | Répond à l'attente n° 1 de tout joueur du Fer au Challenger : savoir exactement quel chiffre le sépare du palier supérieur sur la Saison 16. |
| **#3** | **Sélecteur « Domino n° 1 » dans les 3 moments de Review** (R7.1) | `gameMoments.ts` | **0 requête** | Corrige le biais majeur du tri pur par coût en or (qui masque l'erreur racine de `3:30` à 350 g derrière trois morts de `28:00` à 1 500 g). |
| **#4** | **Catalogue léger d'objets Data Dragon (`itemId → coût, palier Legendary/Boots/Consumable, recettes`)** | `gameClock.ts` / `itemCatalog.json` | **0 requête runtime** (Data Dragon statique) | Remplace l'approximation « 10 000 g = 3 objets » (`RAPPORT_MOTEUR.md:123`), détecte les power spikes réels d'objets complets et fiabilise tous les détecteurs d'économie. |
| **#5** | **Détecteur `bad-recall-wave-loss` (perte de vague + plaque sur recall sans crash ni TP)** (R2.1) | `anomalyDetector.ts` / `mistakeRules.ts` | **0 requête** | L'erreur fondamentale n° 1 enseignée par tous les coachs de lane (LS, VeigarV2, AloisNL, Chippys), aujourd'hui absente si le joueur ne meurt pas. |
| **#6** | **Détecteur `tilt-rage-queue-swap` (relance `< 3 min 30` après défaites + swap champion/rôle)** (R6.1) | Assistant (`rules.ts` / `features.ts`) | **0 requête** (`gameCreation`) | Marqueur comportemental de tilt le mieux prouvé scientifiquement sur 600 000 parties (Deng et al. 2024, iTero) — impact direct en LP économisés. |
| **#7** | **Correctifs résiduels d'horloge Saison 2026 : niveaux 19–20 dans `deathTimerSec` (quête Top), `M8 solo-baron-died` strictement `≥ 20:00`, `heraldEye` `15:00–21:00`, et filtrage de `ITEM_UNDO` dans `recallsOf`** | `gameClock.ts`, `mistakeRules.ts`, `timelineFigures.ts` | **0 requête** | Élimine des faux positifs certains sur les parties 2026 (`DONNEES_JEU_2026.md:101-108` + achats annulés en boutique). |
| **#8** | **Métrique & détecteur `Baron Power Play` (`baron-powerplay-wasted`) sur 180 s** (R4.1) | `objectiveRules.ts` / Stats solo & équipe | **0 requête** | Standard universel pro (GOL.gg / Oracle's Elixir) qui mesure immédiatement si l'équipe sait utiliser le Baron à 20:00+ ou le gâche. |
| **#9** | **Exploitation de `OBJECTIVE_BOUNTY_PRESTART` / `OBJECTIVE_BOUNTY_FINISH` (`throw-under-objective-bounty`)** (R4.2) | `mistakeRules.ts` / `gameMoments.ts` | **0 requête** (`Timeline-V5`) | Capture le scénario #1 de retournement de partie en soloQ moderne : donner un shutdown alors que les primes d'objectifs sont actives. |
| **#10** | **Indices d'équipe `EGR-15` (Early-Game Rating) et `MLR` (Mid/Late Rating)** (R8.1) | `analystCore.ts` / Sessions d'équipe | **0 requête** (réutilise `winProbability.ts`) | Donne instantanément au coach/analyste amateur le diagnostic structurel d'Oracle's Elixir : « problème de draft/lane » vs « problème de closing post-15:00 ». |
| **#11** | **Détecteur `level-6-spike-death` (tué dans les 25 s du passage Niv 6 adverse en étant Niv 4–5)** (R2.2) | `anomalyDetector.ts` | **0 requête** (`LEVEL_UP` ms) | Étend la détection existante Niv 2/3 au pic le plus meurtrier des lanes Mid, Top et Bot entre `5:00` et `7:30`. |
| **#12** | **Détecteur `smite-tier-disadvantage-contest` (contest d'objectif avec Smite 1 000 contre Primal Smite 1 400)** (R3.1) | `objectiveRules.ts` / `roleQuest.ts` | **0 requête** (réutilise `1204`) | Transforme la mesure déjà codée dans `roleQuest.ts` en règle décisionnelle cruciale pour les junglers et shotcallers en Saison 2026. |
| **#13** | **Détecteur `gank-timer-unwarded-death` (mort avancée entre `2:35` et `3:30` sans ward posée)** (R2.4) | `mistakeRules.ts` | **0 requête** | Relie directement le `jungle tracking` du 1er clear 2026 (`2:45–3:05`) à l'utilisation de la première trinket de lane. |
| **#14** | **Détecteur Support `late-sweeper-switch` (oubli de passer à `Oracle Lens` après déblocage des wards d'item)** (R5.1) | `mistakeRules.ts` | **0 requête** | Corrige l'erreur d'itemisation vision la plus répandue de Iron à Émeraude chez les Supports. |
| **#15** | **Détecteur Support `post-quest-pink-drought` (sous-achat des Control Wards à 40 g après fin de quête `1203`)** (R5.2) | Assistant (`rules.ts`) + `roleQuest.ts` | **0 requête** | Exploite une nouveauté majeure de la Saison 2026 (pinks à 40 g post-quête Support) avec preuve temporelle exacte. |
| **#16** | **Détecteur `unspent-gold-pre-obj` (`≥ 1 300–1 500 g` en poche à `T − 45 s` d'un objectif contesté perdu)** (R3.3) | `objectiveRules.ts` / `mistakeRules.ts` | **0 requête** | Enseigne la règle pro du reset synchronisé à `T − 75 s` avant même qu'une mort ne survienne. |
| **#17** | **Efficacité de conversion `Damage Share − Gold Share` par classe de champion** (R1.2) | Assistant / Fiche Joueur (`playerSessionStatsCore.ts`) | **0 requête** | Distingue le joueur qui accumule des ressources sans peser en teamfight du carry qui maximise chaque pièce d'or. |
| **#18** | **Qualification `Information / Décision / Exécution` en 1 clic dans la Micro-Review + routage dans `Mon plan`** (R7.2) | `MicroReviewPanel.tsx` + Assistant | **0 requête** | Aligne l'apprentissage d'Ascend sur la grille pédagogique des coachs humains sans alourdir l'UX (1 clic facultatif). |
| **#19** | **Mode « Contrat 3-Block » (Dérive `games 1..3` vs `games 4+` + recommandation de blocs de 3 parties)** (R6.2) | Page `Mon plan` / `CoachingExperiment` | **0 requête** | Traduit Sapienza et al. (2018) et Broken by Concept en protocole d'entraînement concret dans Ascend. |
| **#20** | **Audit automatique du profil de dégâts (`> 78 % AD` ou `> 82 % AP`) et de la répartition de vision hors-Support dans l'espace Analyste** (R8.2, R8.3) | `DraftJournalSection` / `analystCore.ts` | **0 requête** | Automatise deux vérifications systématiques des coachs d'équipes amateurs après chaque bloc de scrim. |

---

## Tables de référence complètes (Benchmarks par rang × rôle et Pros — Saison 2026)

### Avertissement méthodologique strict (règle d'intégrité des sources)
1. **Colonne Émeraude / Diamant (`16.1–16.23`, données exactes) :** extraite directement de `src/lib/rankReference.json` d'Ascend (**1 787 matchs classés solo 2026**, `n = 3 574` performances/rôle sur le match complet, `n = 938` performances/rôle avec timeline, médiane `p50` et intervalle `[p25 – p75]` interpolé depuis `p20/p30` et `p70/p80`).
2. **Colonnes Iron/Bronze, Silver/Gold, Plat/Emerald, Master/GM/Challenger :** plages issues des agrégations publiques multi-rangs ([League of Graphs](https://www.leagueofgraphs.com/stats), [Mobalytics GPI](https://mobalytics.gg/), synthèse multi-paliers Gamercraft/LoG). Les agrégations multi-rangs publiques de `CS/min`, `Deaths`, `KP` et `VSPM` publiées en 2025–2026 restent **valides en ordre de grandeur** pour les ratios par minute, **à l'exception de `CS@10` et `CS@15`** (décalés de +12 à +16 CS en 2026 à cause du spawn à `0:30` et des vagues à `25 s` dès `14:00`). C'est pourquoi les distributions `CS@10`, `GD@10`, `XPD@10` pour les rangs hors Émeraude/Diamant ne sont **pas inventées** et sont marquées **`non sourcé en public 16.x (à générer par R1.1)`**.
3. **Colonne Pro Play S16 (LCK / LEC / LPL / LCS 2026) :** plages issues de [GOL.gg S16](https://gol.gg/players/list/season-S16/split-ALL/tournament-ALL/) et [Oracle's Elixir 2026](https://oracleselixir.com/) (notamment vision Support `3,8–4,4 VSPM` et `~0,5 pink/min` déjà vérifiés dans `RECHERCHE_CONNAISSANCES.md:83-84`).

### Table 1 — Métriques globales par partie (Médianes / Plages de référence par Rang × Rôle)

| Rôle | Métrique | Iron – Bronze | Silver – Gold | Platinum | **Émeraude – Diamant (exact `16.1–16.23`, p50 [p20–p80])** | Master – Challenger | **Pro Play S16 (LCK/LEC/LCS)** |
|---|---|---|---|---|---|---|---|
| **TOP** | **CS/min** | 4,9 – 5,6 | 6,0 – 6,2 | 6,5 – 6,8 | **7,24** `[6,23 – 8,25]` | 7,5 – 8,1 | **8,3 – 9,2** |
| | **Gold/min** | 340 – 370 | 375 – 395 | 395 – 410 | **411** `[352 – 478]` | 425 – 455 | **395 – 435** *(20–22 % share)* |
| | **DMG/min (DPM)** | 580 – 680 | 670 – 740 | 730 – 780 | **787** `[568 – 1 055]` | 760 – 860 | **520 – 680** *(moins de brawls)* |
| | **Damage Share** | 20 – 24 % | 21 – 24 % | 21 – 24 % | ~22 – 24 % *(carry)* / 15 – 18 % *(tank)* | 20 – 24 % | **20 – 25 %** *(carry)* / **14 – 18 %** *(tank)* |
| | **KP %** | 32 – 38 % | 34 – 40 % | 35 – 42 % | **35,3 %** `[23,8 – 47,4 %]` | 42 – 50 % | **55 – 66 %** *(TP coordonnés)* |
| | **Vision/min (VSPM)** | 0,45 – 0,60 | 0,60 – 0,72 | 0,70 – 0,78 | **0,78** `[0,58 – 0,99]` | 0,85 – 1,05 | **1,05 – 1,35** |
| | **Control Wards / game** | 0 (moy. < 0,3) | 0 – 1 | 0 – 1 | **0** *(moy. 0,53 ; p80 = 1)* | 1 – 3 | **4 – 7** *(~0,15–0,22/min)* |
| | **Wards Cleared / game** | 0 – 1 | 1 | 1 – 2 | **1** *(moy. 1,57 ; p80 = 3)* | 2 – 4 | **5 – 9** *(~0,20–0,30/min)* |
| | **Morts totales** | 6,8 – 7,8 | 6,2 – 6,8 | 5,8 – 6,4 | **6,0** `[3 – 9]` *(moy. 6,23)* | 4,5 – 5,5 | **2,2 – 3,4** |
| **JUNGLE** | **CS/min** | 5,4 – 5,9 | 5,9 – 6,3 | 6,3 – 6,6 | **6,86** `[5,92 – 7,87]` | 7,1 – 7,7 | **6,4 – 7,4** *(camps cédés aux carries)* |
| | **Gold/min** | 370 – 405 | 405 – 430 | 430 – 445 | **450** `[389 – 513]` | 455 – 485 | **345 – 385** *(17–19 % share)* |
| | **DMG/min (DPM)** | 520 – 620 | 580 – 650 | 620 – 670 | **675** `[471 – 941]` | 640 – 740 | **350 – 520** |
| | **Damage Share** | 16 – 21 % | 16 – 20 % | 16 – 20 % | ~17 – 21 % | 16 – 20 % | **12 – 18 %** |
| | **KP %** | 45 – 50 % | 48 – 53 % | 50 – 55 % | **51,7 %** `[40,0 – 63,2 %]` | 55 – 63 % | **68 – 78 %** |
| | **Vision/min (VSPM)** | 0,55 – 0,72 | 0,72 – 0,85 | 0,82 – 0,90 | **0,88** `[0,65 – 1,16]` | 1,05 – 1,35 | **1,45 – 1,90** |
| | **Control Wards / game** | 0 | 0 – 1 | 1 – 2 | **1** *(moy. 1,83 ; p80 = 3)* | 3 – 5 | **7 – 12** *(~0,25–0,38/min)* |
| | **Wards Cleared / game** | 1 – 2 | 2 – 3 | 3 – 4 | **4** *(moy. 4,29 ; p80 = 7)* | 5 – 8 | **10 – 16** *(0,35–0,50 WCPM)* |
| | **Morts totales** | 6,5 – 7,5 | 5,8 – 6,5 | 5,5 – 6,0 | **6,0** `[3 – 8]` *(moy. 5,74)* | 4,0 – 5,0 | **2,0 – 3,2** |
| **MID** | **CS/min** | 5,2 – 5,7 | 5,7 – 6,1 | 6,2 – 6,8 | **7,27** `[6,27 – 8,24]` | 7,5 – 8,2 | **8,6 – 9,6** |
| | **Gold/min** | 355 – 385 | 385 – 405 | 405 – 420 | **423** `[368 – 486]` | 435 – 465 | **415 – 460** *(22–25 % share)* |
| | **DMG/min (DPM)** | 620 – 720 | 700 – 780 | 760 – 820 | **835** `[601 – 1 115]` | 800 – 900 | **580 – 760** |
| | **Damage Share** | 23 – 27 % | 24 – 28 % | 24 – 28 % | ~24 – 28 % | 24 – 28 % | **25 – 30 %** |
| | **KP %** | 40 – 45 % | 42 – 47 % | 43 – 48 % | **44,4 %** `[32,7 – 56,3 %]` | 48 – 55 % | **62 – 72 %** |
| | **Vision/min (VSPM)** | 0,42 – 0,55 | 0,55 – 0,65 | 0,62 – 0,70 | **0,69** `[0,50 – 0,91]` | 0,80 – 1,00 | **1,00 – 1,30** |
| | **Control Wards / game** | 0 | 0 – 1 | 0 – 1 | **0** *(moy. 0,80 ; p80 = 1)* | 2 – 4 | **4 – 8** |
| | **Wards Cleared / game** | 0 – 1 | 1 | 1 – 2 | **1** *(moy. 1,99 ; p80 = 3)* | 2 – 4 | **5 – 9** |
| | **Morts totales** | 6,5 – 7,6 | 5,8 – 6,6 | 5,5 – 6,2 | **6,0** `[3 – 9]` *(moy. 6,04)* | 4,2 – 5,2 | **1,8 – 2,9** |
| **ADC (BOT)** | **CS/min** | 5,3 – 5,5 | 6,0 – 6,3 | 6,7 – 7,1 | **7,66** `[6,75 – 8,63]` | 7,9 – 8,6 | **9,0 – 10,1** |
| | **Gold/min** | 380 – 415 | 415 – 445 | 445 – 475 | **486** `[412 – 562]` | 495 – 535 | **450 – 510** *(25–28 % share)* |
| | **DMG/min (DPM)** | 600 – 700 | 680 – 770 | 760 – 830 | **837** `[577 – 1 183]` | 820 – 940 | **620 – 850** |
| | **Damage Share** | 23 – 27 % | 24 – 29 % | 25 – 30 % | ~25 – 30 % | 26 – 31 % | **28 – 35 %** |
| | **KP %** | 42 – 47 % | 45 – 50 % | 46 – 51 % | **48,7 %** `[36,2 – 61,0 %]` | 50 – 57 % | **64 – 75 %** |
| | **Vision/min (VSPM)** | 0,38 – 0,50 | 0,48 – 0,58 | 0,55 – 0,62 | **0,62** `[0,45 – 0,85]` | 0,70 – 0,90 | **0,95 – 1,25** *(Blue trinket)* |
| | **Control Wards / game** | 0 | 0 | 0 – 1 | **0** *(moy. 0,63 ; p80 = 1)* | 1 – 2 | **2 – 5** |
| | **Wards Cleared / game** | 0 – 1 | 1 – 2 | 2 | **2** *(moy. 2,63 ; p80 = 4)* | 3 – 5 | **6 – 11** |
| | **Morts totales** | 6,8 – 8,0 | 6,2 – 7,0 | 6,0 – 6,6 | **6,0** `[4 – 9]` *(moy. 6,56)* | 4,3 – 5,4 | **1,6 – 2,7** |
| **SUPPORT** | **CS/min** | 1,3 – 1,5 | 1,4 – 1,6 | 1,2 – 1,3 | **1,08** `[0,80 – 1,54]` | 0,9 – 1,2 | **0,9 – 1,3** |
| | **Gold/min** | 275 – 295 | 285 – 305 | 295 – 310 | **309** `[275 – 350]` | 305 – 330 | **245 – 280** *(12–14 % share)* |
| | **DMG/min (DPM)** | 350 – 480 *(mages)* | 340 – 450 | 330 – 420 | **364** `[244 – 583]` | 300 – 420 | **160 – 280** *(engage/peel)* |
| | **Damage Share** | 12 – 18 % | 10 – 16 % | 9 – 15 % | ~9 – 15 % | 8 – 13 % | **6 – 11 %** |
| | **KP %** | 46 – 52 % | 50 – 55 % | 53 – 57 % | **56,3 %** `[44,4 – 66,7 %]` | 58 – 67 % | **70 – 82 %** |
| | **Vision/min (VSPM)** | 1,10 – 1,55 | 1,60 – 2,10 | 2,15 – 2,50 | **2,65** `[2,07 – 3,17]` | 2,95 – 3,55 | **3,80 – 4,40** |
| | **Control Wards / game** | 0 – 1 | 1 – 3 | 3 – 5 | **6** `[3 – 11]` *(moy. 7,10 ; p90 = 14)* | 8 – 14 | **13 – 19** *(~0,50/min, 40 g)* |
| | **Wards Cleared / game** | 1 – 3 | 3 – 5 | 5 – 6 | **7** `[4 – 11]` *(moy. 7,36 ; p90 = 13)* | 9 – 14 | **13 – 20** *(0,42–0,60 WCPM)* |
| | **Morts totales** | 7,0 – 8,2 | 6,4 – 7,2 | 6,0 – 6,6 | **6,0** `[4 – 9]` *(moy. 6,46)* | 4,5 – 5,6 | **2,3 – 3,6** |

### Table 2 — Repères Timeline Saison 2026 (`@10:00`, `@15:00`, Recalls & Vision d'objectif)

> Source exacte Saison 2026 (`16.1–16.23`, `n = 938` performances/rôle avec timeline, `src/lib/rankReference.json`) pour les lobbies **Émeraude – Diamant**. Pour les autres rangs sur l'horloge `16.x` (sbires à `0:30`), les valeurs exactes par rang sont **`non sourcées en public 16.x`** et doivent être générées via le script `R1.1` (`scripts/build-rank-reference.ts`).

| Indicateur Timeline (`16.1–16.23`) | **TOP** (p20 / **p50** / p80) | **JUNGLE** (p20 / **p50** / p80) | **MID** (p20 / **p50** / p80) | **ADC** (p20 / **p50** / p80) | **SUPPORT** (p20 / **p50** / p80) |
|---|---|---|---|---|---|
| **CS @ 15:00** *(horloge 2026)* | 95 / **113** / 129 | 94 / **106** / 118 | 102 / **117** / 131 | 103 / **118** / 133 | 15 / **20** / 26 |
| **Gold @ 15:00** *(incl. 500 g départ)* | 4 675 / **5 380** / 6 264 | 5 465 / **6 153** / 6 907 | 5 045 / **5 732** / 6 466 | 5 473 / **6 273** / 7 218 | 3 911 / **4 363** / 4 881 |
| **XP @ 15:00** | 7 548 / **8 365** / 9 125 | 5 899 / **6 527** / 7 190 | 6 857 / **7 471** / 8 148 | 5 273 / **5 789** / 6 356 | 3 838 / **4 272** / 4 855 |
| **CS Diff @ 10:00** *(vs vis-à-vis)* | −17 / **0** / +17 | −11 / **0** / +11 | −13 / **0** / +13 | −13 / **0** / +13 | −5 / **0** / +5 |
| **Gold Diff @ 10:00** *(vs vis-à-vis)* | −735 / **0** / +735 | −673 / **0** / +673 | −690 / **0** / +690 | −737 / **0** / +737 | −445 / **0** / +445 |
| **XP Diff @ 10:00** *(vs vis-à-vis)* | −643 / **0** / +643 | −493 / **0** / +493 | −575 / **0** / +575 | −441 / **0** / +441 | −430 / **0** / +430 |
| **CS Diff @ 15:00** *(vs vis-à-vis)* | −28 / **0** / +28 | −17 / **0** / +17 | −19 / **0** / +19 | −21 / **0** / +21 | −7 / **0** / +7 |
| **Gold Diff @ 15:00** *(vs vis-à-vis)* | −1 382 / **0** / +1 382 | −1 031 / **0** / +1 031 | −1 151 / **0** / +1 151 | −1 516 / **0** / +1 516 | −697 / **0** / +697 |
| **XP Diff @ 15:00** *(vs vis-à-vis)* | −1 441 / **0** / +1 441 | −1 068 / **0** / +1 068 | −1 039 / **0** / +1 039 | −823 / **0** / +823 | −747 / **0** / +747 |
| **Morts avant 15:00** *(moyenne : ~2,4)* | 1 / **2** / 4 | 1 / **2** / 3 | 1 / **2** / 4 | 1 / **3** / 4 | 1 / **2** / 4 |
| **1er Recall volontaire (`tSec`)** | 2:58 / **4:22** / 6:55 | 3:27 / **4:10** / 6:13 | 3:10 / **4:16** / 5:57 | 3:22 / **4:28** / 7:03 | 3:13 / **4:17** / 6:22 |
| **Or dépensé au 1er Recall** | 455 / **800** / 1 150 g | 700 / **1 000** / 1 407 g | 550 / **800** / 1 109 g | 650 / **950** / 1 300 g | 400 / **600** / 825 g |
| **Or médian dépensé / Recall** | 725 / **903** / 1 188 g | 900 / **1 153** / 1 450 g | 750 / **925** / 1 175 g | 875 / **1 105** / 1 371 g | 480 / **640** / 800 g |
| **Wards posées+clear / Objectif (`T−90s`)** | 0,20 / **0,67** / 1,00 | 0,00 / **0,57** / 1,00 | 0,20 / **0,67** / 1,00 | 0,25 / **0,75** / 1,00 | 1,27 / **2,50** / 3,50 |

---

## Ce qui NE PEUT PAS être mesuré depuis les données Riot (et doit rester manuel en Review vidéo)

Respecter cette frontière est la clé de la crédibilité d'Ascend auprès des joueurs Diamond–Challenger et des coachs (`DECISIONS.md:52`, principe « le moteur ne prouve que ce qu'il peut prouver ») :

| Élément de jeu | Pourquoi l'API Riot (`Match-V5` + `Timeline-V5`) ne suffit pas | Ce qu'Ascend doit faire à la place |
|---|---|---|
| **1. Gestion fine des vagues entre deux frames (`slow push` à 3 casters, `pull` de wave, `trim`, `last-hit` raté sans pression)** | `Timeline-V5` ne contient ni le nombre ni les coordonnées des sbires vivants, seulement le compteur cumulé `minionsKilled` une fois par minute. | Ouvrir l'enregistrement vidéo local à `t − 45 s` et laisser le joueur/coach juger l'état de la wave dans le lecteur. |
| **2. Cooldowns et lancers de sorts (Flash gardé en mourant, Ultime raté, trading sur cooldown ennemi)** | Aucun événement `SPELL_CAST` ou `SUMMONER_SPELL_USED` dans `Timeline-V5` (seuls les totaux de fin de match `summoner1Casts` et `challenges.skillshotsDodged/Hit` existent, sans horodatage). | Ne **jamais** affirmer « Tu avais ton Flash » depuis l'API ; proposer l'option dans le QCM de micro-review pendant que la vidéo montre le HUD en bas de l'écran. |
| **3. Coordonnées exactes `(x, y)` d'une ward posée et activation exacte d'une Faelight** | L'événement `WARD_PLACED` donne `timestamp`, `creatorId` et `wardType` (`YELLOW_TRINKET`, `SIGHT_WARD`, `CONTROL_WARD`, `BLUE_TRINKET`), mais **aucun champ `position`**. La position du poseur n'est connue qu'à la minute entière la plus proche. | Mesurer le **timing** (`T − 90 s` avant objectif) et le **volume** (`VSPM`, `Control Wards`, `wardTakedownsBefore20Minutes`), mais laisser la qualité du buisson / Faelight à la review visuelle. |
| **4. Contrôle caméra, clics (DI / Direct Input), regard minimap et `F-keys`** | Invisible côté API Riot (n'existe que sur l'écran du joueur enregistré par WGC). | Utiliser la capture locale d'Ascend (qui contrairement à un replay `.rofl` enregistre la **vraie caméra et le vrai curseur du joueur** !) + le tag manuel `👁️ Information manquée`. |
| **5. Micro-spacing, kiting, cancel d'auto-attaque et sélection de cible dans un teamfight de 5 s** | Les positions ne sont échantillonnées que toutes les `60 s` (hors l'instant exact d'un `CHAMPION_KILL`). On ne voit ni l'espacement à 550 unités ni une hésitation d'1,5 s. | Se limiter côté moteur à la présence au fight, au focus de la `win condition` adverse (`morte en 1re/2e`) et au `dmgPerGold`, puis renvoyer vers le clip vidéo du fight. |
| **6. Qualité des appels vocaux (`shotcalling`, clarté, hésitation, communication des summoners)** | Hors périmètre de l'API Riot. | S'appuyer sur la **transcription audio locale Whisper** déjà intégrée aux sessions de réunion/équipe d'Ascend, corrélée aux timestamps de la timeline (ex. pic de parole confuse vs silence avant un Baron perdu). |
| **7. Bait intentionnel, proxy farming volontaire (Singed/Sion/Bausffs style) et sacrifice « good death » complexe** | Même si `wakeCost` v2 retranche déjà les gains crossmap et les reprises de l'équipe (`2026-11-29-refonte-v2-gold.md:36`), une mort qui absorbe 3 ultimes adverses 40 s avant l'Elder sans gain d'or immédiat ressemble à un `caught-out`. | Conserver en évidence le bouton **« Not a mistake »** (`DECISIONS.md:28`) et l'apprentissage personnel `MistakeTagTuning` (`MX3`). |
