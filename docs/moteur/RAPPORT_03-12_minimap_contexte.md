# Rapport du 03/12 : minimap des enregistrements, wards, waves et prio en contexte

_Session Engine, demande du Chief (DECISIONS du 03/12, « Minimap, wards et prio en contexte »). Rapport écrit AVANT le
code. Données réelles : les 3 enregistrements de la session du 01/12 (`D:\Nexusmind\records`, lus par ffmpeg, rien
d'écrit), copie du cache local. Rien de commité. Suite de `RAPPORT_03-12_fiches_session.md`._

**En bref.**
- **Minimap « not-aligned » sur les customs** : la première estimation du décalage vidéo → jeu tombe à −9 s alors que le vrai décalage est de +97, +114 et +211 s
  (chargement de la partie) ; la recherche (±40 s) ne l'atteignait jamais. Avec une recherche de −60 à +600 s, les 3
  vidéos s'alignent (erreur médiane 181 à 398 unités, seuil 1 500). **Corrigé** (lecteur v2) ; lecture ~80 s par vidéo.
- **Repli sur l'enregistrement d'un coéquipier** : faisable sans envoyer de vidéo. Il suffit que le desktop qui a la
  minimap lisible écrive le résumé de la partie (quelques Ko de chiffres dérivés). Aujourd'hui seul le staff, un
  gestionnaire de session ou l'auteur de la partie peut l'écrire : une migration (revue Cyber) est à décider.
- **Wards** : faisable sur la minimap pour les wards alliées (et les ennemies révélées), mais **il manque les icônes de
  ward** dans `src/assets/game-icons` (seulement objectifs et bâtiments). Demande au Chief ci-dessous (§ 3.3).
- **Waves** : les sbires alliés sont toujours visibles sur la minimap (points de 3-4 px) ; la position de la wave par
  lane est lisible, sans vérité Riot pour la calibrer directement. Faisable, la plus incertaine des étapes.
- **Supériorité numérique** : règles chiffrées § 5, uniquement à partir des positions (timeline ou minimap). Courte.

## 1. Alignement de la minimap sur les parties personnalisées

### 1.1 Cause

Mesure (`scripts/minimap-diagnose.ts`, lecture seule des 3 vidéos, ffmpeg déjà dans le projet) :

| Partie (01/12) | Vidéo / partie | Estimation du lecteur | Vrai décalage | Erreur médiane au vrai décalage | Meilleur dans la recherche ±40 s |
|---|---|---|---|---|---|
| EUW1_8062676277 | 1 977 s / 1 792 s | −9,1 s | **+97 s** | 398 | 3 690 (la valeur stockée) |
| EUW1_8062746185 | 1 857 s / 1 731 s | −9,2 s | **+114 s** | 181 | 2 447 (idem) |
| EUW1_8062816778 | 2 340 s / 2 060 s | −9,4 s | **+211 s** | 272 | 2 995 (idem) |

La minimap est bien trouvée (332 px, coin bas droit), les icônes reconnues presque chaque seconde (1 847 à 2 236
secondes avec détections) : seul le décalage était faux. Pour une partie du client (`dataVersion = lcu`),
`gameStartTimestamp` vaut `gameCreation`, l'heure de création de la partie, avant l'écran de chargement (1,5 à 3,5 min
ici). Les décalages voisins du bon restent au-dessus de 750 unités : le minimum est net.

### 1.2 Correction proposée

- Première estimation du décalage vidéo → jeu : pour une partie du client (`dataVersion = lcu`), `gameStartTimestamp`
  vaut `gameCreation` (création de la partie, avant le chargement), pas le début du jeu. L'estimation tombe 1 à 3 minutes
  trop tôt, hors de la recherche (±40 s).
- **Fait** : en plus de ±40 s autour de l'estimation, tous les décalages de **−60 à +600 s**, seconde par seconde. Le
  critère reste l'erreur médiane sur les photos de minute (≤ 1 500). Coût : quelques millisecondes (arithmétique sur les
  détections déjà lues, pas de relecture vidéo). La lecture vidéo commence au début du fichier.
- **Fait** : la version du lecteur (`MINIMAP_SPEC.version`) passe à 2 : les échecs de la v1 sont relus une fois, en tâche
  de fond, au prochain lancement de l'app (jamais pendant une partie). Test ajouté (`minimapCore.test.ts`).

### 1.3 Positions de tous les joueurs, chaque seconde

Le lecteur cherche déjà les **10** icônes à chaque seconde : les alliés sont toujours sur la minimap, les ennemis quand
l'équipe les voit. Les lectures sont des ancres de rayon 500 à 2 300 selon le score (`positionTrack.ts`) : elles
remplacent l'estimation par minute partout où le moteur lit une position (prio, préparation des objectifs, morts,
supériorité numérique), sans code de plus. Ce qui manque :
- **Fait** : le résumé de la partie dit d'où viennent ses positions (`players.positions: 'minimap' | 'timeline'`) ;
- **Fait** : un résumé `timeline` est relu (depuis la timeline brute locale) quand ce PC a une minimap lisible de la
  partie (`wantsMinimapReread`), jamais l'inverse. Il est enregistré par la RPC existante (staff, gestionnaire, auteur).

## 2. Repli : la minimap d'un des 4 autres joueurs (Stats collectives)

Les 5 joueurs d'une équipe voient la même minimap (même vision d'équipe) : l'enregistrement de n'importe lequel suffit.
Les vidéos restent sur leurs PC. Ce qui existe :
- la lecture de la minimap est locale et **jamais synchronisée** (`MinimapTrack`, table dérivée du PC) ;
- le résumé de la partie (`team_session_games.timeline_summary`) est partagé : le web et les autres desktops le lisent ;
  il est écrit par la RPC `set_team_game_timeline_summary`, réservée au staff, aux gestionnaires de la session et à
  l'auteur de la partie.

| Option | Ce qui part sur le réseau | Coût | Limite |
|---|---|---|---|
| **A. Le desktop qui a la minimap écrit le résumé** (recommandée) | Le résumé dérivé (quelques Ko de chiffres), comme aujourd'hui | Migration : la RPC accepte aussi un membre du groupe qui a joué la partie (son PUUID dans le match), et ne remplace un résumé `minimap` que par un autre `minimap`. Revue Cyber. ~½ jour Back + Engine | Il faut qu'un joueur qui a la vidéo ouvre l'app après la partie (la lecture se fait en tâche de fond, sans ouvrir la session) |
| B. Synchroniser les positions lues | ~60-150 Ko compressés par partie et par joueur (positions par seconde) | Nouvelle table + RLS + revue Cyber ; ~1 jour | Plus de données qui sortent du PC ; utile seulement si d'autres calculs veulent les positions brutes |
| C. Envoyer la vidéo | ~1 Go par partie | Hors budget (plafond 2 €) | Écarté |

Aucune vidéo n'est envoyée dans A et B. Décision Chief + utilisateur avant code.

**Option A retenue (go du Chief, 03/12) et corrigée après la revue Cyber (MW1, MW2).** Migration
`20261203150000_team_summary_minimap_writer.sql` et son rollback, **non appliqués**.
- **MW1, ordre d'application** : la migration s'applique après `20261202160000` (comptes liés). Elle s'installe aussi
  avant : `played_team_game` est en plpgsql et ne lit `member_riot_accounts` que si la table existe.
- **MW2, auteur du résumé** : la base garde qui a écrit le résumé (`timeline_summary_by`), écrit par la RPC seulement
  (un trigger le vide à l'insertion).
  - Un joueur de la partie, membre du groupe, joueurs en essai compris (décision du 03/12), ne remplace qu'un résumé
    vide, lu sur la timeline, ou écrit par lui-même.
  - Le staff remplace toujours, avec `p_force`. Sans `p_force`, il ne remplace pas un résumé minimap par un résumé
    timeline, sauf moteur plus récent.
- **Version du moteur bornée côté serveur** : `objectiveRules.v` doit être entre 1 et
  `private.max_objective_rules_version()`, soit 6, la version courante. Le test `summaryWriterMigration.test.ts` échoue
  si le moteur change de version sans la migration.
- **Taille** : 256 Ko au plus.
- La RPC prend un 3ᵉ paramètre optionnel (`p_force`, faux par défaut) : les appels actuels de l'app ne changent pas.

## 3. Wards sur la minimap

### 3.1 Ce qu'on voit

Sur l'enregistrement d'un joueur, la minimap montre les wards **alliées** (toutes) et les ennemies **révélées**
(balayage, pink). Une ward est une petite icône de couleur (jaune : ward invisible ; rose : pink ; bleue : ward de
vision à distance), plus petite qu'une icône de champion.

### 3.2 Méthode proposée

1. **Apparition** : un candidat qui correspond à une icône de ward et reste fixe ≥ 3 s ; heure = première seconde vue
   (±1 s). **Disparition** : l'icône manque ≥ 3 s de suite alors que la zone n'est pas couverte (champion, ping).
   Durée de vie attendue : 90-120 s pour une jaune (dépend du niveau), infinie pour une pink et une bleue : sert de
   contrôle.
2. **Type** : la corrélation avec chaque gabarit (jaune, pink, bleue), le meilleur au-dessus du seuil.
3. **Poseur** : l'allié le plus proche à l'apparition (positions minimap à ±1 s). **Confiance** = écart entre le plus
   proche et le second : `sûr` si le plus proche est à ≤ 700 (portée de pose 600 + précision) et le second à plus de
   1 500 ; `probable` si le plus proche est à ≤ 1 200 ; `incertain` sinon. Seuils à fixer sur la calibration.
4. **Calibration** sur les parties Riot enregistrées : match-v5 donne `WARD_PLACED` (poseur, heure, type) et `WARD_KILL`.
   Mesures : part des wards de Riot retrouvées à ±3 s, part des poseurs justes par niveau de confiance, erreur sur la
   durée de vie. Les wards ennemies ne sont pas comptées (on ne voit que celles révélées).

### 3.2 bis Calibration (03/12, `scripts/calibrate-minimap-wards.ts`)

14 parties Riot classées enregistrées (SG2 et EUW1, 16.23), **1 080 wards** de l'équipe de l'enregistreur selon
match-v5 (jaunes, pinks, bleues). Chaque vidéo est lue une fois (22 à 69 s) ; 13 parties sur 14 s'alignent. Aucun
téléchargement : les icônes de champions viennent du cache local (30 champions, ceux des customs du 01/12). Le poseur ne
peut donc être lu que pour les champions présents dans ce cache.

Une ward de la vérité est « trouvée » quand un événement apparaît entre −3 et +45 s, à moins de 2 500 unités de la
position estimée du poseur.

| Réglage (icône 10 px) | Trouvées | Événements | Sans vérité | Type juste | Délai p50 / p90 | Poseur « sûr » juste |
|---|---|---|---|---|---|---|
| présence ≥ 10 s, score ≥ 0,55 | 92,5 % | 27 680 | 96,4 % | 45 % | 0,4 / 12,6 s | 73,6 % (n 140) |
| présence ≥ 20 s, score ≥ 0,55 | 80,6 % | 9 399 | 90,7 % | 49 % | 1,8 / 26,2 s | 70,9 % (n 117) |
| présence ≥ 30 s, score ≥ 0,65 | 68,8 % | 4 607 | 83,9 % | 49 % | 3,9 / 32,1 s | 69,5 % (n 105) |

Icône de 11 px : mêmes ordres de grandeur. Poseur « probable » : juste 30 à 50 % ; « incertain » : 11 à 14 %.

**Verdict : pas encore utilisable.**
- Il y a 4 à 25 fois plus d'événements que de vraies wards : sbires arrêtés, icônes de camps, pings, icônes de champions
  alliés à demi couvertes.
- Avec une fenêtre de 48 s et un rayon de 2 500 unités, une part des « trouvées » est due au hasard : le rappel réel est
  plus bas que ces chiffres.
- Le type n'est juste qu'une fois sur deux : la forme seule ne sépare pas assez l'œil du « Y » à 10 px.

Pistes, dans l'ordre :
1. Exiger le **cône de vision** : une ward éclaire un disque de brouillard autour d'elle, un sbire non. C'est un test sur
   la luminosité du fond autour de l'icône avant et après l'apparition.
2. Exclure les positions des sbires : ils sont sur les lanes, et les wards rarement.
3. Classer le type sur des gabarits **tirés des enregistrements eux-mêmes**, aux poses connues de match-v5, plutôt que
   sur les icônes CommunityDragon redimensionnées.
4. Calibrer le poseur avec les icônes de tous les champions : il faut l'accord pour les télécharger.

Les candidats lus sont gardés en cache local pour ajuster sans relire les vidéos. Ce cache est dans le dossier
temporaire de la session : il se refait en ~10 min.

### 3.2 ter Pistes 1 à 3 et remarque de l'utilisateur (03/12, suite)

Seuils du Chief avant de brancher les wards minimap dans la fiche :
- au moins 80 % de wards trouvées, avec un délai p90 ≤ 5 s ;
- au plus 1,5 fois plus d'événements que de vraies wards ;
- au moins 80 % de types justes.

**Ils ne sont pas atteints : la fiche garde « — ».**

Ce qui a été fait :
- **Icônes de champions** : les 69 manquantes ont été téléchargées après l'accord de l'utilisateur (Data Dragon 16.23.1,
  seulement les champions des 14 parties, 99 PNG valides).
  - Correctif dans l'app : l'icône de Fiddlesticks (`FiddleSticks` dans match-v5, `Fiddlesticks` chez Data Dragon)
    n'était jamais trouvée (`minimapIcons.ts`, `DDRAGON_IMAGE_ID`).
- **Gabarits appris** sur 918 découpes réelles aux poses match-v5 (`scripts/minimap-ward-templates.ts`). La planche
  confirme les trois correspondances : Y bleu = ward normale (`minimap_ward_green_full`), œil = pink
  (`minimap_ward_pink_friendly`), Y teal = ward bleue (`minimap_ward_blue_full`).
  - À 10 px, la pink est floue.
  - Ces gabarits ne font pas mieux que ceux de CommunityDragon.
- **Cône de vision** (piste 1) : sans effet mesurable. Le « plancher de brouillard » est faussé par l'écran de
  chargement en début de vidéo ; c'est à refaire sur les seules secondes de jeu.
- **Masques** : structures par leurs coordonnées (tours, inhibiteurs, nexus, fosses) et icônes de champions détectées.
  Fausses places : de 22,9× à 16,5× les vraies wards au réglage le plus large.
- **Remarque de l'utilisateur (objets de sorts)** : confirmée sur les customs du 01/12, où toutes les icônes de champions
  sont connues.
  - La partie avec Teemo, Maokai et Jhin donne **6,6×** plus de places que de wards posées, contre **4,0-4,1×** pour les
    parties sans eux, soit environ 160 fausses places en plus.
  - Les planches montrent les champignons (points bleus cerclés) et les pousses ou pièges (formes bleues).
  - Après le tri par voisins (ci-dessous), la partie Teemo / Maokai / Jhin garde encore 51 places, contre 27-30 pour les
    autres : les objets de sorts sont en partie rejetés.
- **Tri par plus proches voisins** sur l'image du lieu (`scripts/minimap-ward-knn.ts`, validation croisée par partie,
  374 vraies places contre 4 303 autres). C'est le « rejeter ce qui ressemble plus à un objet de sort qu'à une ward ».

| Seuil (part des 7 voisins qui sont des wards) | Trouvées | ≤ 5 s | Places / wards | Type juste | Délai p90 |
|---|---|---|---|---|---|
| ≥ 1/7 | 19,1 % | 14,8 % | 1,55× | 76,7 % | 7,2 s |
| ≥ 2/7 | 7,1 % | 5,5 % | 0,45× | 89,6 % | 6,9 s |

- **Poseur** (icônes complètes), sur les wards trouvées : « sûr » juste à **79-81 %**, « probable » à 58-63 %,
  « incertain » à 12-15 %.
- **Le frein est la détection, pas le tri** : avant tri, au réglage du tableau, seules 34,6 % des wards ont une place
  détectée à moins de 10 s (27,8 % à moins de 5 s). Le plafond monte à 79 % (71 % à moins de 5 s) en gardant les lieux
  tenus 5 s et ceux sous une icône de champion, mais avec 62 à 75 places par vraie ward. Une partie de ces « trouvées »
  est alors due au hasard.

**Conclusion et options**
1. **Arrêter les wards minimap ici** (recommandé pour l'instant) : la fiche garde « — » et les totaux de vision. Les
   outils restent (scripts, caches refaits en ~30 min).
2. **Les reprendre avec un petit réseau de neurones** entraîné sur les poses connues (1 080 wards, 14 parties, plus les
   prochaines parties enregistrées). C'est une **nouvelle dépendance** (ONNX Runtime ou TensorFlow.js), à faire valider
   par Cyber et à décider. Estimation : 3 à 5 jours, résultat incertain avec si peu de parties.

Dans les deux cas, j'enchaîne sur les waves, qui ont une vérité plus simple (tours, plaques, CS).

### 3.2 quater Petit réseau de neurones : choix de la dépendance (03/12, go de l'utilisateur « Tente le réseau »)

Cadre du Chief : rien n'est installé sans l'accord de Cyber. Inférence sur CPU et hors ligne, modèle embarqué, rien de
téléchargé à l'exécution, pas de télémétrie. Entraînement local, dans un script hors de l'app, avec validation croisée
par partie. Seuils inchangés.

**Les deux candidates** (métadonnées du registre npm, lues le 03/12 ; aucun paquet n'a été téléchargé) :

| | onnxruntime-node | @tensorflow/tfjs (tfjs-core + backend-cpu) |
|---|---|---|
| Version | 1.31.1 (26/10/2026) | 4.22.0 (21/10/2024, plus de version depuis 2 ans) |
| Licence | MIT | Apache-2.0 |
| Taille décompressée | 307 Mo (binaires de toutes les plateformes) ; ~15-25 Mo une fois réduite à win-x64 *(à vérifier)* | 147 Mo le méta-paquet ; ~48 Mo pour core + backend-cpu seuls |
| Script à l'installation | **oui** : `postinstall: node ./script/install`, avec `adm-zip` et `global-agent` (proxy HTTP) en dépendances, donc capable de télécharger des binaires à l'installation | non pour core + backend-cpu ; **oui** pour `tfjs-node` (`install: node scripts/install.js`, télécharge libtensorflow) |
| Binaires natifs | oui (`onnxruntime_binding.node` + DLL), à dépaqueter de l'asar | non en CPU pur JS ; oui avec `tfjs-node` |
| Dépendances tirées | 3 directes (adm-zip, global-agent, onnxruntime-common) | core : long, node-fetch, seedrandom (+ types) |
| Entraînement | non (ONNX ne fait que l'inférence) : il faudrait aussi Python/PyTorch pour entraîner | oui, en JS |

**Choix proposé : aucune des deux — zéro dépendance.** Le réseau utile est minuscule (2 convolutions 3×3, un pooling,
une couche dense ; quelques milliers de poids). L'inférence s'écrit en ~150 lignes de TypeScript (boucles sur des
`Float32Array`), l'entraînement (rétropropagation à la main, Adam) en ~300 lignes dans `scripts/`, hors de l'app.
- Supply chain : rien à installer, rien à dépaqueter, aucun binaire natif, aucun script d'installation.
- Modèle : un fichier de poids (~20-60 Ko) livré avec l'app, lu comme des nombres (taille et forme vérifiées, pas
  d'`eval`, pas de désérialisation d'objets). Aucun réseau à l'exécution.
- Vitesse : un réseau aussi petit, balayé sur toute la minimap (≈ 280 × 280 px, 1 image/s), coûte de l'ordre de
  20-40 s de CPU par partie, en tâche de fond après la lecture actuelle (22-69 s).
- Coût : environ +½ jour par rapport à TensorFlow.js (écrire et tester la rétropropagation), compris dans 3-5 jours.
- Si le Chief ou Cyber préfèrent une bibliothèque, mon second choix est `@tensorflow/tfjs-core` + `tfjs-backend-cpu`
  4.22.0 en dépendance de développement pour l'entraînement seulement, l'inférence restant en TypeScript.

**Point dur, dit avant de commencer** : le réseau ne peut pas seulement trier les candidats actuels. Leur plafond est
de 79 % de wards trouvées (71 % à moins de 5 s), sous le seuil de 80 %. Le réseau doit donc aussi **détecter** : il est
balayé sur toute la minimap, chaque seconde, avec en entrée l'image avant et après (une ward est un point qui
apparaît et reste). Les étapes :
1. Jeu de données (1 j) : découpes aux poses match-v5 (918 retrouvées sur 1 080), négatifs au hasard et négatifs durs
   (fausses places actuelles, objets de sorts, sbires, camps, pings).
2. Réseau et entraînement en TypeScript (1-1,5 j), validation croisée par partie (14 plis).
3. Balayage, suivi des apparitions et disparitions, poseur (réutilise `wardEvents`) et mesure des 4 seuils (1 j).
4. Si les seuils sont atteints : branchement dans le lecteur, fichier de poids, tests (½ j). Sinon : « — » et arrêt.

### 3.2 quinquies Réseau : deux tours de mesure (03/12, soir)

Rien n'a été installé : le réseau est écrit en TypeScript (15 236 poids, 61 Ko). Cyber a validé le choix « zéro
dépendance » (règles du chargeur de poids : docs/AUDIT_SECURITE.md, 03/12).

**Arrêt (Chief, 03/12, règle 3)** : la fiche garde « — ». Le réseau et le détecteur couleur sortent de l'app :
`scripts/lib/wardNet.ts` et `scripts/lib/minimapWards.ts` (avant dans `electron/main/minimap/`, jamais branchés).
Les scripts restent pour reprendre avec plus de parties enregistrées.
- Tests : rétropropagation vérifiée par différences finies ; le balayage dense et le balayage par tuiles donnent
  exactement le résultat du réseau case par case ; un fichier de poids tronqué, faux ou contenant un NaN est refusé.
- Scripts : `minimap-ward-dataset.ts` (jeu de données), `train-ward-net.ts` (entraînement, validation par partie en
  7 plis de 2 parties), `eval-ward-net.ts` (balayage des vidéos et mesure contre match-v5), `minimap-ward-missed.ts`
  (planche des wards ratées).

**Ce qu'on a appris en route**
- Les wards ratées par l'ancien détecteur sont **bien visibles** à l'œil : un Y bleu sous le poseur dès t + 2 s. Elles
  sont sur du terrain éclairé, bleu lui aussi, ou collées à l'icône du champion.
- Localisation automatique aux poses match-v5 : **608 wards sur 1 064** (57 %). Les autres restent masquées ou
  ambiguës et sont seulement exclues des négatifs.
- Jeu de données : 9 100 découpes de wards, 150 000 négatifs (au hasard, détecteur couleur, « à côté »), puis
  104 000 négatifs « minés » (les fausses détections du réseau lui-même, au second tour).
- Une partie (SG2_186212028) est enregistrée seulement sur ses 10 premières minutes. Les mesures ne comptent donc que
  les wards posées pendant la vidéo.

**Résultats sur les 14 parties, chaque partie lue par un modèle qui ne l'a jamais vue (1 064 wards)**

| Réglage | Trouvées | ≤ 5 s | Places / ward | Type juste | Délai p90 | Poseur « sûr » juste |
|---|---|---|---|---|---|---|
| Tour 1, P ≥ 0,5 | 80,9 % | 70,8 % | 72,9× | 71 % | 5,7 s | 61 % |
| Tour 1, P ≥ 0,95 | 19,3 % | 12,7 % | 1,05× | 87 % | 8,4 s | 80 % |
| Tour 2, P ≥ 0,5 | 57,7 % | 49,5 % | 20,6× | 67 % | 5,9 s | 66 % |
| Tour 2, P ≥ 0,8, présence ≥ 10 s | 28,3 % | 21,6 % | 1,33× | 89 % | 7,7 s | 77 % |
| Tour 2, P ≥ 0,9 | 22,3 % | 15,1 % | 0,94× | 90 % | 8,2 s | 79 % |
| *Seuils du Chief* | *≥ 80 %* | | *≤ 1,5×* | *≥ 80 %* | *≤ 5 s* | |

**Lecture**
- Le second tour améliore le point utile : à ~1,3-1,5 place par ward, on passe de ~19 % à 28 % de wards trouvées.
  C'est encore à un tiers du seuil de 80 %, avec un délai p90 de 7,7 s au lieu de 5 s.
- Le type est bon dès que la détection est sûre (89-92 %), et le poseur « sûr » est juste à 77-81 %.
- Les fausses places restent le frein. Un même coin de terrain peut donner P = 0,5-0,85 pendant des minutes : c'est
  souvent un coin à wards, où une ward a pu se trouver avant. Une règle « apparition » (P bas avant, haut après) a été
  essayée : sans gain.
- **Coût dans l'app** : 0,35 s de CPU par image de minimap, soit **12 min de CPU par partie** à 1 image/s. Il faudrait
  diviser ce coût par ~15 avant de le livrer (demi-résolution, une image sur deux, moins de canaux), sans savoir ce que
  cela retire en précision.

**Conclusion** : avec 14 parties, le réseau ne s'approche pas des seuils. Je recommande de **s'arrêter là** (règle 3
du Chief) : la fiche garde « — », et le code reste dans les scripts, non branché.
- Une suite possible, si l'on veut insister : donner au réseau l'image d'avant et celle d'après (une ward est ce qui
  apparaît et reste) et ajouter un 3e tour de négatifs minés.
- Elle coûterait ~1 jour, plus ~1 h de calcul par tour. Je l'estime peu probable de passer de 28 % à 80 % : il
  faudrait aussi beaucoup plus de parties enregistrées.

### 3.3 Icônes de ward : à fournir (demande au Chief)

`src/assets/game-icons/minimap/` ne contient pas d'icône de ward. Il faut, depuis le même dossier CommunityDragon que
les autres icônes (`raw.communitydragon.org/latest/game/assets/ux/minimap/icons/`), les icônes de ward de la minimap :
ward invisible (jaune), pink (Control Ward), ward bleue (Farsight), en version alliée et ennemie. **Alternative sans
téléchargement** : extraire les gabarits des enregistrements eux-mêmes, aux secondes où match-v5 donne une pose de ward
(différence avec le fond près du poseur). Plus lent à mettre au point (+1 jour), mais calé sur l'aspect réel de l'icône
à la taille de la minimap enregistrée.

## 4. Waves sur la minimap

- Les sbires sont des points de 3-4 px sur une minimap de 280 px (environ 50 unités par pixel) : alliés toujours
  visibles, ennemis seulement dans la vision. Le fond médian les efface (ils bougent), donc ils sortent comme candidats
  de petite taille, à la couleur de l'équipe.
- **Position de la wave alliée** sur une lane = le sbire allié le plus avancé le long de la lane (projection sur l'axe
  de la lane), lissé sur 3 s. « Wave au-delà de la ligne médiane » = cette position au-delà de la ligne (même ligne que
  la prio du 03/12).
- **Prio d'une lane** (proposée) : la wave alliée au-delà de la ligne médiane **et** le laner libre (vivant, pas en base,
  pas dans un fight) pendant au moins 7 s ; la règle « laner au-delà de la ligne 7 s » reste en appui quand les sbires
  ne sont pas lisibles (minimap couverte, partie sans enregistrement).
- **Limites** : pas de vérité Riot sur la position des sbires. Contrôles possibles : une plaque ou une tour tombée
  (la wave est forcément à la tour), et la cohérence avec la règle des laners (taux d'accord). Le mode daltonien change
  les couleurs : il faut le détecter (couleur des icônes de tour). C'est l'étape la plus incertaine.

### 4.1 Méthode et seuils, fixés avant toute mesure (03/12, go du Chief)

**Ce qu'on voit** (enregistrement SG2, 332 px) : les sbires sont des points ronds de 3-4 px. Les alliés sont bleus
(≈ 88/144/200), toujours visibles ; les ennemis rouges (≈ 224/68/54), seulement dans la vision. Ils se touchent
souvent dans une wave.

**Lecture, image par image (1 par seconde, celles déjà lues pour les champions)** :
1. Masques de couleur bleu allié et rouge ennemi, regroupés en taches. On garde les petites taches (boîte ≤ 8 px).
2. On écarte :
   - les icônes de champions (positions lues, rayon + 3 px) ;
   - les icônes de tours (positions connues, ± 9 px) ;
   - tout ce qui reste fixe ≥ 80 % des 90 dernières secondes : wards, icônes, texte.
3. Chaque tache passe en coordonnées de carte (même calage que les champions), puis va à sa lane (`laneOf`).
4. **Front de la wave** d'une équipe sur une lane : la profondeur maximale de ses sbires par rapport à la ligne
   médiane (`medianLineDepth`, la même ligne que la prio).

**Vérité utilisée** (14 parties Riot enregistrées, match-v5) :
- **M1 — plaques et tours prises par notre équipe** : un sbire allié est lu à ≤ 1 500 unités de la tour, dans les 10 s
  avant. Les sbires alliés sont toujours visibles.
- **M2 — plaques et tours perdues** : un sbire ennemi est lu à ≤ 1 500 unités de notre tour dans les 10 s avant. La
  tour donne la vision.
- **M3 — CS par minute** : quand un de nos laners gagne ≥ 3 CS dans une minute, un sbire ennemi est lu à ≤ 1 500
  unités de lui pendant cette minute. Ses sbires sont dans sa vision.
- **M4 — fausses lectures** : entre 0:20 et 1:00 de jeu, aucun sbire n'est encore sur les lanes. Tout sbire lu hors
  des bases est faux.

**Seuils avant de brancher quoi que ce soit dans la fiche** :

| Mesure | Seuil |
|---|---|
| M1, notre wave à leur tour | ≥ 90 % |
| M2, leur wave à notre tour | ≥ 80 % |
| M3, sbires ennemis près du laner qui farme | ≥ 85 % |
| M4, fausses lectures avant les waves | ≤ 0,05 sbire par lane et par seconde |
| Coût CPU, en plus de la lecture actuelle | ≤ 20 s par partie, en arrière-plan |

En dessous, la prio garde la règle actuelle (laner au-delà de la ligne 7 s). Au-dessus, elle devient « wave au-delà de
la ligne médiane + laner libre », avec la règle des 7 s en repli. Mesure complémentaire, sans seuil : le taux d'accord
entre les deux règles aux apparitions d'objectifs.

*Correction faite pendant la mesure* : la première wave sort de la base à **0:30**, et non à 1:05 (vu sur les
enregistrements). M4 porte donc sur 0:05-0:28.

### 4.2 Mesures (03/12, `scripts/calibrate-minimap-waves.ts`, 14 parties Riot)

Lecteur : `scripts/lib/minimapWaves.ts`, gardé hors de l'app tant que les seuils ne sont pas atteints. Plaques et tours :
531 prises, 473 perdues ; 1 062 minutes de farm des laners.

| Réglage | M1 | M2 | M3 | M4 (faux / lane / s) |
|---|---|---|---|---|
| Premier essai (masque fixe à 80 %, 20 images) | 86 % | 88 % | 97 % | 3,2 |
| + icônes qui scintillent écartées (masque large, 5 images, 50 %, ± 2 px) | 85 % | 83 % | 96 % | 0,85 |
| Idem, champions des secondes voisines écartés | 74 % | 73 % | 92 % | 0,55 |
| Idem, marge de 5 px autour des champions | 69 % | 68 % | 88 % | 0,47 |
| Variante « wave » (≥ 3 sbires à 600 u, définie après coup) | 59-75 % | 59-73 % | 70-84 % | 0,37-0,60 |
| **Seuils** | **≥ 90 %** | **≥ 80 %** | **≥ 85 %** | **≤ 0,05** |

- **Coût CPU** : 1,95 ms par image, soit **~4 s par partie** en plus de la lecture actuelle (seuil ≤ 20 s : atteint).
- **Seuils non atteints.** Les sbires sont bien vus (M3 ≈ 96 %), mais les **fausses lectures** restent 10 à 17 fois
  au-dessus du seuil. On ne branche donc rien : la prio garde la règle actuelle des 7 s.
- **Cause principale, vue sur les images** :
  - Les **anneaux des icônes de champions** (bleus pour nos champions, rouges pour les leurs) se cassent en morceaux
    de 2 × 2 px, de la même forme qu'un sbire. Ils ne sont écartés que si le champion est détecté à cette seconde-là,
    au bon endroit.
  - En plus, sur certains enregistrements, les **icônes de tours** sont plus sombres et scintillent à la limite des
    couleurs. C'est corrigé en grande partie par le masque large.
- **Attention à la lecture de M1-M3** : ils se mesurent près des champions, donc ces morceaux d'anneau les gonflent.
  Sans marge autour des champions, M1 et M2 montent à 99-100 %, mais c'est trompeur.
- **Piste suivante (~½ à 1 jour)** : effacer précisément l'anneau de chaque champion. Il s'agirait de recaler le centre
  à ± 3 px sur l'anneau lui-même, d'effacer la couronne, puis de mesurer à nouveau. Sans garantie d'atteindre
  0,05 faux par lane et par seconde.

### 4.3 Seconde passe : anneaux effacés (03/12, go du Chief, mêmes seuils)

Ce qui a été ajouté au lecteur (`scripts/lib/minimapWaves.ts`) :
- **Anneaux des champions** cherchés dans l'image elle-même :
  - centre à ± 4 px du champion lu, rayon à ± 3 px de celui de l'icône ;
  - plus un vote de cercles sur toute l'image, pour les champions que le lecteur rate ;
  - puis tout le disque est effacé.
  - Si un champion lu à cette seconde n'a pas d'anneau trouvé (icône au bord, icônes superposées), son disque est
    effacé quand même. Un sbire sous une icône est invisible de toute façon.
- **Pixels fixes jugés sur une fenêtre centrée** (45 s avant, 45 s après), possible parce que la lecture se fait après
  la partie. Avant, les icônes de tours, qui n'apparaissent que vers 14 s de jeu, passaient pour des sbires jusqu'à
  ~0:28.
- **Bord de la minimap** (3 px) ignoré : artefacts dans les coins.

| Réglage | M1 | M2 | M3 | M4 0:05-0:28 | M4 0:05-0:22 | CPU / image (charge ×6) |
|---|---|---|---|---|---|---|
| Fin de la 1re passe | 85 % | 83 % | 96 % | 0,85 | — | 1,9 ms |
| Anneaux + fenêtre centrée + bord, avec vote | **90,6 %** | **85,8 %** | **94,4 %** | 0,19 | 0,10 | 14 ms |
| Idem sans le vote de cercles | 94,4 % | 88,2 % | 96,0 % | 0,52 | 0,19 | 5 ms |
| **Seuils** | ≥ 90 % | ≥ 80 % | ≥ 85 % | ≤ 0,05 | | ≤ 20 s / partie |

- On ne mesure M4 sur 0:05-0:22 qu'à titre d'éclairage. Le calage de la vidéo peut se tromper de quelques secondes, et
  la première wave sort à 0:30. Le seuil reste jugé sur 0:05-0:28, comme fixé.
- **Coût CPU** : 14 ms par image en lecture parallèle, soit 27-33 s par partie, au-dessus du seuil de 20 s. Lu seul,
  ce serait environ la moitié, à la limite.

**Verdict : M4 n'est pas atteint** (0,19 faux sbire par lane et par seconde, pour un seuil de 0,05 ; 0,10 même en
écartant les dernières secondes). Le CPU est au-dessus ou à la limite. Selon la règle convenue, **on s'arrête** :
- rien n'est branché, la prio garde la règle des 7 s, et la préparation des objectifs ne change pas ;
- le lecteur et les scripts restent dans `scripts/` (`minimapWaves.ts`, `calibrate-minimap-waves.ts`,
  `minimap-wave-debug.ts`, `minimap-frame-dump.ts`) pour reprendre plus tard.

Les fausses lectures restantes sont surtout des morceaux d'anneaux de champions qui se chevauchent en marchant vers les
lanes.

## 5. Supériorité numérique et besoin de prio

### 5.1 Mesure

Pour chaque objectif, au moment de référence (`refSec`, même que la prio) et sur la minute qui précède :
- **à portée** : vivant, hors base, à **5 500 unités** ou moins de la fosse. À 480 u/s (bottes, objets), c'est ~11 s de
  marche : un joueur à portée arrive pendant le combat d'objectif (10-20 s). Repères : centre du mid → fosse du drake
  3 900 ; tour extérieure bot → fosse du drake 3 450 ; base → fosse ≥ 9 000 ;
- **à l'opposé** : plus près de l'autre fosse que de celle-ci **et** à plus de 6 000 de celle-ci (les deux fosses sont à
  7 770 l'une de l'autre) ;
- `numbers` = « nous à portée v eux à portée » (ex. 4v3), lu avec le rayon de confiance des positions (une position
  incertaine compte à part : « 4v3 (+1 ?) »).

### 5.2 Règles de l'utilisateur, chiffrées

Vu depuis l'équipe qui engage l'objectif (celle qui le prend, ou qui le commence la première : dans la fosse ou un kill
autour) :

| Contexte | Condition | Prio | Libellé |
|---|---|---|---|
| (a) Laner manquant | notre laner side ou notre mid mort ou en base au moment de référence, quel que soit le rapport de force | **pas forcément nécessaire** (le contexte n'en fait pas une faute) | « mid mort, 2v4 : prio pas forcément nécessaire » |
| (b) Jungler adverse à l'opposé | le jungler adverse est à l'opposé **et** son laner side et son mid ne sont pas à portée | **pas nécessaire** | « 4v3, jungler adverse topside : prio non nécessaire » |
| (c) Adversaires derrière | au moins 2 adversaires à portée de plus que nous, ou leur jungler à portée avec leur laner side ou leur mid | **nécessaire** ; sans prio, engager est noté risqué | « 3v5, sans prio : contest risqué » |
| Égal | aucun des trois | nécessaire (règle actuelle) | « 4v4 » |

Ordre : (b), puis (a), puis (c). Une prio absente n'est plus comptée comme une faute quand le contexte dit « pas
nécessaire » ou « pas forcément » : elle passe de `jungle.noPrio` à `jungle.noPrioExcused` (Mistake Lab plus tard).

**Vraie session du 30/11 (3 parties, 26 objectifs, positions « timeline »)** : 4 « pas forcément » (laner mort), 8
« adversaires derrière », 0 « jungler adverse à l'opposé ». Mais **12 objectifs sur 26** ont 5 joueurs ou plus dont la
position est incertaine au moment de référence (milieu de minute) : le rapport de force n'y est pas lisible
(« 0v0 (+10 ?) »). C'est ce que la minimap corrige ; d'où l'étape 1 d'abord.

### 5.3 Sortie (données de la fiche)

Dans chaque ligne de « Préparation objectifs » (`SetupItem`) et dans `ObjectiveRuleEntry` :

```ts
context: {
  numbers: { ours: number; theirs: number; uncertain: number }   // à portée au moment de référence
  missing: Array<'side' | 'mid'>                                  // nos laners morts ou en base
  enemyJunglerAway: boolean
  enemyBacked: boolean
  prioNeeded: 'no' | 'not-necessarily' | 'yes'
  reason: 'laner-down' | 'enemy-jungler-away' | 'enemy-backed' | 'even'
}
```

## 6. Temps estimés

| Étape | Contenu | Estimation | Dépend de |
|---|---|---|---|
| 1 | Alignement des customs + positions minimap dans le résumé | **fait** (relecture des vidéos au prochain lancement de l'app, ~80 s chacune) | — |
| 2 | Repli coéquipier, option A | ½ jour (Back + Engine) + revue Cyber | décision |
| 3 | Wards : gabarits, apparition / disparition / type, poseur, calibration | 3 à 4 jours (+1 sans icônes fournies) | icônes (§ 3.3), étape 1 |
| 4 | Waves | 3 à 5 jours, résultat incertain | étape 1 |
| 5 | Prio des deux laners | déjà fait (03/12) | — |
| 6 | Supériorité numérique, contexte de prio | **fait** (champs § 5.3, `SetupItem.context`) | — |

Ordre proposé : 3 (dès les icônes ou l'accord pour l'alternative), puis 4 ; 2 après décision.
