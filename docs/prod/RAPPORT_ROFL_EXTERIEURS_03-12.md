# Fiche de session à partir de .rofl extérieurs (rapport Back, 03/12/2026)

Demande (Chief, DECISIONS 03/12) : importer des .rofl de parties qui ne sont pas les nôtres (pros, tournois amateurs), plusieurs à la fois, dans l'ordre G1, G2… (ordre de création, réordonnable). On en tire une « fiche de session », exportable en CSV et en PDF. La fonctionnalité est **indépendante des groupes**. Rapport d'abord : rien n'a été codé ni téléchargé.

## Verdict

**Faisable sans nouvelle dépendance et sans cloud.**
- On peut produire : les fiches de **fin de partie**, par joueur et par équipe, sur l'ensemble de la série.
- On ne peut pas produire : tout ce qui dépend de la **timeline** (moments, positions, écarts à 10 ou 15 min). Le .rofl ne la livre pas sans relire la partie dans le client LoL.
- Travail : ~3,5 jours côté Back et ~2 jours côté Front.

## Ce qu'un .rofl donne (lu par `electron/main/roflCore.ts`)

Format vérifié sur 7 vrais replays de la saison (en-tête de `roflCore.ts`). Il donne :
- **le patch** (`gameVersion`, dans l'en-tête) et **la durée** (`gameLength`, en ms) ;
- **les 10 joueurs** (`statsJson`, environ 240 compteurs de fin de partie, dont `roflCore` garde une liste blanche) :
  - **identité** : Riot ID (nom et tag), puuid **brut**, champion, équipe (100 ou 200), victoire, poste (`TEAM_POSITION`, juste en partie classée, deviné en custom : voir `customPositionsCore.ts`) ;
  - **combat** : kills, morts, assists, multi-kills, séries, plus longue vie, temps passé mort ;
  - **économie** : CS (sbires et camps), or gagné et dépensé, niveau, XP, objets 0 à 6, sorts d'invocateur ;
  - **dégâts** : aux champions (physiques, magiques, bruts), subis, atténués, aux bâtiments, aux tours, aux objectifs, aux monstres épiques ; soins et boucliers sur alliés ; temps de contrôle ;
  - **vision** : score de vision, wards posées et détruites, balises de contrôle posées et achetées ;
  - **objectifs, par joueur** : tours (kills et participations), inhibiteurs, **dragons**, **barons**, objectifs volés.

Il ne donne pas :
- **l'identifiant de partie** : il est dans le nom du fichier (`EUW1-1234567890.rofl`) ; un fichier renommé n'en a plus ;
- la file, ni la date (on prend la date du fichier) ;
- la timeline : frames minute par minute, positions, moments des kills et des objectifs, sbires à 10 min…

**À vérifier sur quelques vrais fichiers** : si `statsJson` contient aussi le premier sang, la première tour, les larves (horde) ou le Héraut. Ces compteurs ne sont pas dans la liste blanche de `roflCore`. S'ils existent, il suffit de les y ajouter.

## Les blocs de la fiche de session : possibles ou non

La fiche d'Ascend vient de deux constructeurs du moteur : `buildSessionCollective` pour l'équipe et `buildPlayerSessionStats` pour le joueur. Ils prennent une partie au format match-v5 (`matchJson`) et une timeline facultative (`timelineSummary`). Un .rofl, converti par `buildMatchFromRofl`, leur arrive **sans timeline** : les blocs qui en ont besoin restent simplement vides, ce que ces constructeurs gèrent déjà. **Aucune modification des fichiers du moteur n'est nécessaire.**

| Bloc | Possible ? | Pourquoi |
|---|---|---|
| Tuiles joueur : KDA, CS/min, or/min, dégâts/min, vision, part des dégâts, KP, morts/partie | **Oui** | Fin de partie et durée |
| Écart d'or au reste de l'équipe (fin de partie) | **Oui** | Fin de partie |
| Objets, sorts, niveaux, multi-kills | **Oui** | Fin de partie |
| Wards posées, détruites, balises de contrôle | **Oui, en nombres** | Les compteurs existent ; leurs emplacements, non |
| Objectifs par équipe : dragons, barons, tours, inhibiteurs (nous contre eux) | **Oui, avec un petit ajout** | La somme des compteurs des joueurs de chaque équipe. Aujourd'hui `buildMatchFromRofl` ne remplit pas `info.teams[].objectives` : il faut l'ajouter dans `roflCore`, qui n'est pas un fichier du moteur |
| Type de dragon, Elder, Héraut, larves | **Non** (à vérifier pour le Héraut et les larves) | Pas dans les compteurs gardés |
| Premières (premier sang, première tour, premier dragon) | **Non** (à vérifier) | Il faudrait un compteur « first » dans `statsJson` |
| Résultats par côté (bleu, rouge) et par durée (courte, moyenne, longue) | **Oui** | Équipe et durée connues |
| Écarts d'or ou de CS à 10, 15 et 20 min, avance au 15 | **Non** | Timeline |
| Prio de lane, phase de lanes | **Non** | Timeline et positions |
| Morts isolées ou groupées, morts par phase | **Non** | Positions et moments des morts |
| Conversion des fights | **Non** | Moments des kills et des objectifs |
| Setup des objectifs (wards avant dragon ou Baron) | **Non** | Positions et moments |
| Règles d'objectifs, erreurs, tiers, micro-reviews | **Non** | Détecteurs du moteur sur timeline |

**Seule voie pour les blocs « Non »** : lire la partie dans le client LoL, qui rejoue le replay. Ce serait un autre chantier, lourd et fragile ; il est hors de ce rapport.

## Rangement des imports

**Local seulement, sans cloud ni groupe.**
- **Pourquoi** : le .rofl contient le **puuid brut** des 10 joueurs. La règle Cyber M1 interdit qu'il quitte le PC, et rien ne justifie de l'envoyer. Les parties de pros n'ont pas non plus de raison d'entrer dans les statistiques personnelles ou d'équipe.
- **Comment** : deux tables Prisma (migration écrite à la main, sans point-virgule dans les commentaires) :
  - `ExternalSeries` : id, nom (« LEC Semaine 3 »…), équipe suivie, créée le ;
  - `ExternalGame` : id, série, position (G1, G2…), identifiant de partie tiré du nom de fichier, patch, durée, date du fichier, joueurs (la liste blanche de `roflCore`, en JSON), chemin du fichier d'origine.
- **Ce qu'on ne garde pas** : le fichier lui-même. Seule sa métadonnée est gardée (environ 120 Ko par partie), et le .rofl reste où il est.
- **Hors de toute synchronisation** : ces tables ne rejoignent pas le moteur de sync, et ces parties n'entrent ni dans `Game` ni dans le cache des matchs. Ainsi, elles ne se mélangent jamais aux parties du joueur (historique, stats, Empreinte).
- **L'ordre** : par défaut, la date de création du fichier, puis l'identifiant de partie (les identifiants d'une même plateforme suivent l'ordre des parties). Il est réordonnable à la main (colonne position).
- **L'équipe suivie** : une partie extérieure n'a pas de « nous ». À l'import, on choisit l'équipe dans G1 (ses 5 joueurs). Pour les parties suivantes, c'est le côté où se trouvent au moins 3 de ces joueurs ; sinon, on demande à l'utilisateur. Ce côté devient `ourTeamId`, ce que les constructeurs attendent.
- **Contrôles** (le fichier vient de l'extérieur) :
  - les mêmes que l'import actuel : taille maximale, en-tête « RIOT » au format 2, métadonnées bornées, liste blanche de champs, noms sans caractères de contrôle ;
  - **le patch de la saison en cours seulement** : la règle du projet interdit les données d'une ancienne saison ;
  - un nombre maximal de fichiers par série (par exemple 7, un BO7).

## Export

- **CSV** (aucune dépendance) : une ligne par joueur et par partie, plus des lignes de total par joueur et par équipe. Séparateur « ; » et virgule décimale pour Excel en français, encodage UTF-8 avec BOM. Les cellules qui commencent par `=`, `+`, `-` ou `@` sont neutralisées, pour éviter l'injection de formules à partir d'un nom de joueur piégé (à faire relire par Cyber).
- **PDF** (aucune dépendance) : **`webContents.printToPDF` d'Electron**.
  - L'app rend la fiche sur une route d'impression, avec une feuille de style d'impression, dans une fenêtre cachée : sans preload, sans `window.api`, avec les seules données de la série.
  - `printToPDF({ pageSize: 'A4', printBackground: true })` produit le fichier, que l'app écrit à l'endroit choisi dans la boîte « Enregistrer sous ».
  - Les tableaux et les tuiles s'impriment bien. Les courbes en SVG aussi.
- **Sur le web** : la fonction n'existe pas, puisqu'un .rofl se lit avec l'app de bureau. Si on la voulait un jour, il faudrait passer par l'impression du navigateur (`window.print()`).

## Sécurité (à faire relire par Cyber)

- Le fichier n'est jamais exécuté : seules la tête et la fin sont lues, comme l'import actuel.
- Les puuid bruts restent dans la base locale du PC et ne sont jamais synchronisés. La sauvegarde cloud (bucket `backups`) ne copie qu'une liste fixe de tables (`TABLES`, `electron/main/backup/backupCore.ts`). Les deux nouvelles tables n'y entrent pas, et il ne faudra pas les y ajouter (ou alors sans les puuid).
- Les exports protègent contre l'injection de formules dans le CSV. Le PDF est produit dans une fenêtre sans accès à l'app.

## Travail

| Partie | Qui | Temps |
|---|---|---|
| Tables locales, import de plusieurs fichiers, ordre, équipe suivie | Back | 1 j |
| Objectifs par équipe dans `buildMatchFromRofl`, fiche via les constructeurs existants | Back | 1 j |
| Export CSV et export PDF (`printToPDF`, fenêtre d'impression) | Back | 1 j |
| Tests (vrais .rofl anonymisés, ordre, équipe suivie, CSV, PDF) | Back | 0,5 j |
| Écrans : import, liste G1…Gn réordonnable, fiche (composants actuels, blocs sans timeline masqués), boutons d'export, mise en page d'impression | Front | 2 j |
| Maquette (Graphic) et revue Cyber | — | à part |

**Total** : ~3,5 jours Back et ~2 jours Front, plus la maquette et la revue.

## Décisions à prendre (utilisateur)

1. La fiche n'aura que des blocs de fin de partie (pas de prio, de morts isolées, de conversion ni d'écarts à 15 min). Est-ce que cela convient ?
2. Garder seulement les métadonnées (~120 Ko par partie), ou aussi une copie du .rofl pour le relancer depuis Ascend (piste 3 du rapport replays) ?
3. L'équipe suivie : choisie dans G1 et reconnue ensuite (proposition), ou choisie partie par partie ?
