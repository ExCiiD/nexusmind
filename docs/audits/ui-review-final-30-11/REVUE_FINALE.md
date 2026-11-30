# Revue finale de la v2 avant release, 30/11

Cinquième revue de la session UI/UX, demandée par l'utilisateur via le Chief : « la revue finale de la v2 avant release ».
Rien n'a été modifié dans le code de l'app et rien n'a été commité.

Seule écriture hors de ce dossier : une ligne en tête de `docs/DECISIONS.md`. Pendant la revue, l'utilisateur a tranché « les cadres ornés reste », et la règle de l'équipe veut qu'une décision soit inscrite au registre.

## Comment la revue a été faite

- **App de bureau dans le harnais** (`_scripts/final-sweep.mjs`) :
  - 45 routes × FR/EN × 1280 et 1920, en thème Or ;
  - les 45 routes aussi en **Craie**, en **perso blanc** (fond `#FFFFFF`, accent jaune `#FFE600`), en **perso rouge** (fond `#7A0010`, accent `#FF2D2D`) et en Givre (EN).
  - **Nouveau détecteur de contraste** : chaque texte est mesuré contre son vrai fond. C'est ce qui trahit une couleur codée en dur dans un thème clair ou perso.
  - Restent : le détecteur de textes de remplacement (`‹…›`, `{{…}}`, `undefined`, `NaN`, clés brutes) et axe-core.
- **App réelle (Electron)** : build `out/` reconstruit à partir du dossier de travail du 30/11, piloté par Playwright `_electron` (`_scripts/electron-run.mjs`, `electron-fr.mjs`, `startup-trace.mjs`).
  - Données : une **copie isolée de tes vraies données**, faite par sauvegarde SQLite en ligne (`node:sqlite`, base réelle ouverte en lecture seule ; `integrity_check` = ok), plus `cloud-state.json`. Le dossier réel n'a été lu qu'une fois, et l'app réelle a continué de tourner.
  - Mode local, sans connexion (le trousseau n'est pas copié).
  - 18 routes en EN et en FR, dont 7 dans les 4 thèmes. Temps de démarrage sur 3 lancements.
  - **Attention, méthode** : un build non empaqueté **ignore `NEXUSMIND_USER_DATA` pour la base** et ouvre `dev.db` à la racine du dépôt (`electron/main/database.ts:37`). Mes deux premiers passages ont donc tourné sur `dev.db` : l'app l'a migré et a écrit 2 sauvegardes de 347 Mo dans `backups/`, qui est ignoré par git. Je les ai laissées, à supprimer si personne n'en a besoin. **Tous les chiffres Electron de ce rapport viennent des passages refaits avec `NEXUSMIND_DB_PATH` pointé sur la copie.**
- **Web app** : `web.html` × 11 routes × FR/EN × 1440 et 375, sur un harnais à moi (port 5209). Le harnais partagé du port 5199 servait un cache de dépendances périmé : 504 « Outdated Optimize Dep » sur chaque page web.
- **break-ui** (`_scripts/break-ui.mjs`) : 12 écrans clés × FR/EN × {pire cas, vide}, données injectées à l'exécution, rien de modifié.
- **Écrans nouveaux** :
  - cartes du Lobby et flamme Mix (`_scripts/lobby-perf.mjs` : temps par image, ralentissement du processeur ×4, clics à travers le canvas, chevauchements) ;
  - stats d'essai Lot 10 (script du Front `_trialstatsshot.mjs`, captures dans `shots/trialstats/`) ;
  - rôles du roster entre le Lobby et Management (`roster-roles.mjs`) ;
  - carte d'import `.rofl` / CSV et badge « partiel (replay) », déclenchés à l'exécution (`rofl-partial.mjs`).
- **Site** : configuration `site`, build du 30/11 01:40 sans `--draft`.
  - 4 pages × 375/1280/1920 ;
  - le formulaire d'accès (`site-form.mjs`) ;
  - la démo `/demo/` (`site-demo.mjs`, `site-demo-riot.mjs`).
- **Skills** : `ux-audit`, `accessibility-inspect` (sans `npx`), `impeccable`, `web-design-guidelines`, `emil-design-eng`, `break-ui`, `loading-states`, `feedback-patterns`, `tufte`, `game-ui-ux` et les `critique-*`.
- **Pas vu** :
  - l'app empaquetée (installateur) : le numéro de version de la barre latérale vaut « v45.4.1 » en non empaqueté, c'est un artefact de ma méthode ;
  - l'app connectée : Lobby, Management et Coaching réels montrent « Connecte-toi » hors ligne, ils sont vus dans le harnais ;
  - le Worker du formulaire d'accès ;
  - un lecteur d'écran réel ;
  - le GPU réel de la flamme (le navigateur sans écran ne mesure que le processeur).

---

## Bloquant pour la release

**B-1 · Statistiques : des phrases de développeur à l'écran, sur tes vraies données.**
- **Où on le voit** : dans l'app réelle (FR et EN), sur la page Statistiques.
  - « Avance à 15:00 et résultat — Pas encore disponible : l'écart d'or à 15:00 de chaque partie n'est pas encore fourni à cet écran. »
  - « Plage habituelle, référence Emerald mid et tendance : pas encore disponibles, l'app n'a pas ces mesures. Aucun chiffre n'est inventé. »
- **Pourquoi c'est bloquant** : c'est un état d'implémentation, pas un état pour le joueur, et il dit à tout utilisateur que l'écran n'est pas fini. Capture : `electron/stats-custom-red.png`, `electron/fr-stats.png`.
- **Correction** : masquer le bloc tant que la donnée n'existe pas, ou le remplacer par un état vide qui parle au joueur (« Disponible après 5 parties analysées »).

**B-2 · Thèmes clairs et perso : couleurs codées en dur, illisibles en Craie et Givre.** Craie et Givre sont des préréglages livrés, et le thème perso accepte un fond blanc.
- **Stats collectives** : les colonnes %Tank, KP%, %Gold et %Dmg sont en couleurs pastel fixes. Contraste de 1,1 à 1,7:1 sur crème (37 textes) ; les étiquettes des donuts sont jaunes sur crème. Capture : `shots/team-stats-fr-1280-craie.png`.
- **Statistiques › Progression** : environ 25 courbes de couleurs différentes, dont les légendes jaunes ou vertes pâles sont à 1,5–2,8:1. Capture : `shots/stats-progress-fr-1280-craie.png`.
  - C'est aussi un problème de lecture des données : on ne lit pas 25 courbes, et la règle R11 en limite le nombre à 3 ou 4 couleurs.
- **Stats › Objectifs** : « Bleu » et « Rouge » à 1,4–1,8:1.
- **Planning** : les libellés « Flex », « Scrim BO3 » et « Complet » à 1,2–1,9:1.
- **Revue** : le bandeau « hors rôle » utilise `yellow-300` / `yellow-400` fixes (`src/pages/Review/ReviewPage.tsx`, juste après `RoflImportCard`). En thème clair, c'est du jaune sur jaune pâle.
- **Mesure globale** : 21 écrans touchés en Craie, 29 en perso blanc ou rouge, 21 en Givre. Les thèmes sombres n'en ont aucun, hors 2 constats isolés. Le détail est dans `_facts-themes.json`, champ `contrast`.
- **Correction** :
  - passer les couleurs de séries par les tokens de données de `themeV3.ts`, qui doivent avoir une variante claire ;
  - remplacer `yellow-*` par les tokens de gravité moyenne ;
  - limiter la courbe de progression à la sélection (3 ou 4 fondamentaux, le reste en gris).
  - Les boutons « Créer » et « Rejoindre » mesurés à 2:1 sont **désactivés** (champ vide) : ce n'est pas une faute.

**B-3 · Management › Vue d'ensemble : des identifiants bruts et un pluriel bricolé.**
- **Observé** : la colonne d'objectif affiche « objective-setup · en progrès », « deaths · sans effet », « laning · en cours ». Le compteur affiche « 14 partie(s) », et les décimales s'écrivent « 4.3 ».
- **Pourquoi c'est bloquant** : c'est la même famille que V-3, sur l'écran principal du staff.
- **Correction** : un libellé pour chaque identifiant d'objectif, des pluriels i18next, et le formateur `Intl`.

---

## Tout le reste, du plus grave au moins grave

### High

**F-1 · High · Course au premier lancement après la mise à jour : « duplicate column name: weight »**
- **Reproduire** : premier lancement de l'app réelle sur une base qui n'a pas encore la colonne. Sur la copie : `Error occurred in handler for 'mistake:list-by-game'`.
- **Où** : `electron/main/mistakeTiers.ts:29-40`. `ensureTable` est appelé en parallèle : les deux appels lisent `PRAGMA table_info` avant l'`ALTER`, et le second échoue. La requête qui perd renvoie une erreur ; la liste des erreurs d'une partie peut alors rester vide jusqu'au rechargement.
- **Correction** : garder la promesse (`let ready: Promise<void> | null`), ou attraper « duplicate column ».
- Ce constat touche la logique de l'app, il est pour le Back.

**F-2 · High · Statistiques : 5 onglets plus 3 sous-onglets, toujours.**
- **Observé** : « Stats détaillées · Progression · Historique des parties · Succès · Stats », puis « Analyse · Moyennes 20 parties · Progression » (FR et EN, harnais et app réelle).
- **Correction de ma revue v2** : j'y avais noté A-6 « ✓ corrigé ». C'était faux, je n'avais pas ouvert l'onglet. Il reste A-6 du 29/11 : l'Historique des parties fait doublon, la Progression est à deux niveaux, et un onglet « Stats » vit dans « Statistiques ».
- **Correction** : 3 onglets (Analyse, Progression, Succès), le reste en filtres.

### Medium

**F-3 · Medium · Historique en anglais : « 1 V · 0 D »** au lieu de « 1 W · 0 L » dans l'en-tête de chaque session (app réelle, EN). En FR, c'est juste.

**F-4 · Medium · Nombres** : « 12847 » sans séparateur de milliers (Tableau de bord, pire cas), « 4.3 » dans Management, « 14 partie(s) ». C'est la fin de V-7.

**F-5 · Medium · Démo du site sur téléphone** : `/demo/` à 375 affiche l'app de bureau écrasée. La barre latérale de 230 px réduit le contenu à 145 px, et le bandeau « Démo · données fictives » est coupé (`shots/site-demo-fr-375.png`). Le site prévient bien « faite pour un écran d'ordinateur », mais le lien « Voir une partie annotée » y mène quand même.
- **Correction** : sous 768 px, ouvrir la section « Une partie revue » de la page au lieu de la démo, ou afficher « Ouvre la démo sur ordinateur ».

**F-6 · Medium · Rôles du roster : le Lobby et Management ne comptent pas pareil.**
- **Observé** : le Lobby annonce « Subs · 4 » (Mira, Sora, **ExCiiD (Propriétaire)**, Theo (Analyste)). Management › Vue d'ensemble marque 3 joueurs « Sub » (Mira, Sora, Theo).
- Le propriétaire listé en Sub dans le Lobby et absent comme Sub dans Management : les deux écrans ne lisent pas la liste de la même façon, ou n'affichent pas les rôles cumulés de la même manière. ◐ À vérifier par Front ou Back sur la liste commune.

**F-7 · Medium · La bulle « Session lancée automatiquement » couvre toujours le contenu** (V-17, A-24, R-6) : Historique, Revue et fiche d'essai en 1280.

### Low

**F-8 · Low · Démo du site, Lobby** : la flamme Mix de la carte Mid déborde au-dessus de la carte et recouvre le texte d'intro (« Choisis la lane de chacun ») (`shots/site-demo-team-space.png`). Elle ne bloque aucun clic (canvas en `pointer-events: none`). Correction : marge haute du rang de cartes égale à la hauteur de la flamme.

**F-9 · Low · Planning sur téléphone** : « Clique un événement de la grille… » alors qu'à 375 la vue est une liste. Correction : « Touche un événement… » sous `md`.

**F-10 · Low · `site/DESIGN.md` contredit une décision** : le brief (point 5) dit « no official art », alors que la démo publique sert 29 icônes Data Dragon hébergées, ce qui est conforme à la décision du 30/11 « Host the images ». Correction : mettre le brief à jour (« icônes de champion autorisées dans la démo, hébergées ; pas de splash art »).

**F-11 · Low · Statistiques collectives** : les donuts « Part de dégâts » restent, malgré R36. axe : `svg-img-alt` ×15.

**F-12 · Low · axe restant** (Or FR 1280) :
- `label` critical ×1 (Management › Tâches) ;
- `label-content-name-mismatch` (Record ×4, lecteur ×2, fiche joueur ×2) ;
- `color-contrast` (Profil, Apparence, Bien-être, 1 ou 2 chacun) ;
- `definition-list` (Tableau de bord) ;
- web : `scrollable-region-focusable` (Stats d'équipe à 375).

**F-13 · Low · Texte de moins de 11 px** : il ne reste que sur les cartes du Lobby (78 textes, tags et cadres : c'est voulu) et dans le dossier d'analyste (44).

---

## Recontrôle des constats V-* (revue v2)

| Constat | État |
|---|---|
| V-1 `{{eventTitle}}` | ✓ aucun texte de remplacement sur 45 routes × 8 combinaisons, ni dans le web ou Electron |
| V-2 texte de remplacement du hero | ✓ la ligne annotée est sortie du hero (décision `site/DESIGN.md` 6) et étiquetée « Exemple » ; les 2 faits `‹…›` ont disparu (règle Riot liée, question FPS retirée) |
| V-3 slug brut dans l'Historique | ✓ « Bad lane opening », « CS deficit at 10 min »… ; mais B-3 dans Management |
| V-4 dates en anglais | ✓ « 28/11 », « 30 nov. » en FR (Electron et harnais) |
| V-5 débordement de l'Historique | ✓ plus de débordement en pire cas |
| V-6 boutons sans nom | ✓ presque : il reste 1 `label` critical (F-12) |
| V-7 décimales | ◐ Tableau de bord et Labo en « 0,7 » ✓ ; F-4 |
| V-8 bouton dans un bouton | ✓ plus d'erreur React |
| V-9 clés React en double | ✓ plus d'avertissement, desktop et web |
| V-10 annonce sur téléphone | ✓ réduite à une ligne, plus de recouvrement |
| V-11 sparkline illisible | non recontrôlée à l'œil |
| V-12 courbe absente sans analyse | ✓ « Pas de timeline pour cette partie : la courbe et les moments apparaissent une fois analysée » (app réelle) |
| V-13 Labo (pastilles, cyan, anglais) | ✓ filtres en menus, libellés traduits (« Pas de ward avant l'objectif »), plus de cyan |
| V-14 XP et niveau | ✓ la barre latérale montre le nom et le rôle (rang réel nul hors ligne) ; plus de jauge XP |
| V-15 texte < 11 px | ✓ sauf F-13 |
| V-16 `MIDDLE` | ✓ plus de rôle brut en pire cas |
| V-17 bulle de session | ✗ F-7 |
| V-18 Profil | ◐ dégradés retirés ; 1 contraste |
| V-19 versions | ◐ démo du site et web en v1.0.0-beta.29 ; le harnais garde 0.2.0-beta.107 (à vérifier sur l'installateur) |
| V-21 à V-25 | ✓ ou sans objet, sauf F-11 et F-12 |

---

## Écrans nouveaux depuis la v2

| Zone | Verdict | Détail |
|---|---|---|
| **Thèmes v3** (14 préréglages et perso) | **Sombres : bons. Clairs et perso : bloquants (B-2)** | Le dérivé ajuste bien un accent impossible : le jaune pur sur blanc devient un olive lisible (`electron/dashboard-custom-white.png`). La barre latérale prend bien la teinte du thème (crème en Craie, bordeaux en perso rouge). Le défaut vient des couleurs de séries et de données codées en dur. |
| **Historique fusionné** (sessions « auto », Fiche de session) | **Bon** | Sessions repliables, « Session du 25/11 · auto », reviews n/N, V/D, barre de progression, « Fiche de session » sur les sessions nommées. F-3 en EN. Les sessions « auto » n'ont ni case ni partage, contrairement aux sessions nommées : c'est cohérent si c'est voulu. |
| **Rôles cumulés du roster** | **À vérifier** | F-6 |
| **Tryouts** (stats d'essai Lot 10, Équipe / SoloQ, grille) | **Très bon** | Fiche dense et sobre : 5 chiffres, courbe par partie, barres d'écart à la référence, nuage gold contre dégâts. Pire cas (Orion, −100 %, +256 %) et cas sans référence propres, Or et Craie. Seul défaut : dans le nuage, « Jgl tit. » chevauche « Top ». |
| **Cartes du Lobby** (cadres, Addicted, noms, flamme Mix) | **Bon** | Temps par image p95 de 4 ms, aucune tâche longue de plus de 50 ms, même avec le processeur ralenti ×4 et toutes les cartes en flamme. Un seul pic de 254 ms au premier affichage (compilation du shader). Le canvas commun ne bloque aucun clic. 0 chevauchement entre les noms. Les cadres ornés restent, sur décision de l'utilisateur (30/11). |
| **Import `.rofl` / CSV et badge « partiel (replay) »** | **Bon** | La carte s'affiche quand Riot ne retrouve pas la partie. Elle explique ce que contient un `.rofl` et propose le CSV ReplayBook en repli (FR/EN, Or/Craie). Le badge s'affiche dans l'Historique et sur le Tableau de bord, avec une info-bulle ; « Moments » et « Pire moment » à « — » restent cohérents. |
| **Nouvelles vues de stats** | **Bon, avec B-1 et F-2** | Bilan « ce qui te fait gagner », tableau victoires / défaites, durée de partie et tilt avec le n affiché (R37). |
| **Mon plan : série hebdomadaire et vrai rang** | ◐ | La barre latérale ne montre plus d'XP. Hors ligne, le vrai rang est nul, et la série hebdomadaire n'apparaît pas sur la copie : à revoir connecté. |
| **Web app** (1440 / 375) | **Bon** | 0 erreur, 0 texte de remplacement, 0 débordement. Planning en liste par jour, annonce réduite, barre du bas. |
| **Site** | **Bon** | H1 « Tout ton post-game, dans un seul outil. », LCP de 64 à 152 ms, CLS de 0, 16 liens internes sur 16 en 200. Formulaire avec validation par champ et focus sur le premier champ en erreur (le Worker n'a pas été appelé). Démo étiquetée « Démo · données fictives · Quitter la démo ». F-5, F-8, F-10. |
| **App réelle** | **Bonne** | Démarrage : fenêtre en 0,6–0,7 s, premier titre en 1,05–1,16 s. 0 erreur de console ni limite d'erreur sur 18 routes × EN/FR et 4 thèmes. Les données réelles s'affichent (26 enregistrements, sessions du 21 au 28/11, comptes Kayakoo et exciid). Seule erreur côté processus principal : F-1. |

## Verdict

**La v2 est prête à sortir une fois les 3 bloquants corrigés.**
- B-1 et B-3 : des textes à l'écran.
- B-2 : les couleurs de données en thème clair. C'est le plus gros chantier, mais il est localisé : Stats collectives, Progression, Objectifs, Planning et un bandeau de la Revue.

F-1 est une course côté Back, à corriger dans le même lot : elle n'apparaît qu'au premier lancement après la mise à jour, mais c'est le lancement que vivra chaque utilisateur.

Le reste peut suivre en 1.0.x.
