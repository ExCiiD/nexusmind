# Maquettes Drafter Ascend (11/12, v2 après les 17 réponses)

PNG à la racine, `<nom>-1440.png` et `-1920.png`. Sources HTML dans `src/`. Régénérer : `node src/build-room.cjs`, `node src/build-sim.cjs`, `node src/render.mjs <nom> <l> <h>`.

- `1-visiteur`, `1b-visiteur-valide` : survol (tag pointillé, visible de tous) puis validé (pic du battement).
- `2a-aide-bans`, `2b-aide-reponses`, `2c-aide-synergies`, `11-aide-composition` (+ `3`, `3b`, `8`) : aide en bulles (max 2), posées sur les emplacements de picks encore vides de la colonne concernée (jamais sur la grille, le timer, le tour en cours ni une autre bulle). Entrée : 180 ms, fondu + montée de 6 px (ease-out) ; sortie : fondu 120 ms sans mouvement ; stagger 60 ms si 2 bulles ; mouvement réduit : fondu 100 ms seul. Un clic sur un champion de la bulle le survole.
- `3-fearless-g2`, `3b-fearless-g4` : section « Injouables » rangée par lane (5 groupes centrés, grille 2 colonnes, une ligne par game, les 2 équipes) ; en G4 (3 games jouées) elle passe à 2×3 sans déborder ; rebans en un clic.
- `4-fin-lanes` : chaque équipe place ses champions sur ses lanes (~30 s, glisser-déposer / échange sur les panneaux latéraux).
- `5-draftsim-reponses` : Draft Sim › Réponses (vraie sidebar et en-tête du harnais).
- `6-cote-g2`, `6b-cote-g2-attente` : choix du côté par l'équipe perdante, sans limite de temps (vue perdante / vue en attente).
- `7-pret-penalites` : « prêt » des 2 responsables, case « pénalités activées » avec l'accord des 2 équipes.
- `8-penalite` : proposition de punition (1 ban en moins) à l'équipe lésée, bandeau non bloquant.
- `9-survol-valide` : états survolé / validé et spécification du heartbeat.
- Bouton discret « Transmettre la responsabilité » dans la barre du haut (sauf écran 5).

Heartbeat : 600 ms, une fois ; l'illustration de la carte passe de ×1 à ×1,06 (120 ms), ×1 (240 ms), ×1,03 (340 ms), ×1 (600 ms) dans le cadre fixe (rien ne dépasse) ; cadre intérieur 3 px de la couleur de l'équipe, opacité 1 → 0 ; tag « Validé » 1,5 s ; mouvement réduit : éclair du cadre 200 ms sans échelle.
Données Data Dragon 16.24.1 dans `img/`. Chiffres et noms de joueurs adverses fictifs. Penpot non connecté.
- `10-draftsim-compositions` : Draft Sim › Compositions (liste des compos, édition par lane : irremplaçable ◆ ou alternatives, bans à prioriser, menaces possibles).
- `11-aide-composition` : salle, vue compte Ascend, rangée « Composition … possible » (orange `C`) avec champions restants + alternatives, badges C sur la grille.

## Mise à jour 11/12 (soir)
- **Injouables (3, 3b, 8)** : une seule bande ; par lane, une colonne par game (notre champion en haut, l'adversaire en bas). Les games s'ajoutent à l'horizontale (3 colonnes par lane en G4 de Bo5, vérifié à 1024).
- **10 Compositions** : chaque champion est « passe-partout » ou « situationnel » (badge sur la carte). Les liens se règlent dans le panneau « Liens de … » à droite, sans pop-up : bascule Passe-partout/Situationnel, puces ✓/✕ par champion des autres lanes (lien valable dans les deux sens), résumé en une phrase, test du lien à ≥1700 px.
- **11 Aide composition** : la bulle ne montre que les picks valables selon ce qui est déjà pické (Braum posé → Kai'Sa écarté, le support posé reste affiché grisé) ; les badges « C » de la grille suivent le même filtre.

## Salle épurée (11/12, soir) : écrans 1, 1b, 2a-2c, 3, 3b, 8, 11
- Supprimés : barre d'action du bas, bandeau central (phase / « X choisit » / gros timer / étape n/20), barre de phases colorée. Le tour et le chrono vivent dans la case active du panneau latéral : barre qui se consomme en bas de la case (chiffres en bas à droite pour un pick ; pour un ban, chiffres à la place du libellé « Bans » et barre au pied de la case).
- Un seul bouton « ✓ Valider » (ban ou pick), à droite de la barre de recherche et des filtres de rôle : toujours au même endroit, au-dessus de la grille, ne recouvre rien. Gris quand ce n'est pas le tour de ton équipe ou sans survol. À 0:00 la validation est automatique.
- Rebannir : réduit en une ligne pendant les picks (écran 8), s'ouvre tout seul aux bans (3, 3b). Injouables : bouton Réduire / Déplier ; réduit = lanes + champions seulement (écran 8).
- Case active : cadre cyan lumineux (#3FD8E8) + une lumière blanche-cyan qui tourne autour, 1 tour = 2,4 s en boucle linéaire (conic-gradient animé sur un masque de 2 px). Mouvement réduit : plus de rotation, cadre cyan fixe et la barre de chrono reste la seule chose qui bouge.

## 12 · Draft Sim › Journal (visionneuse) : `12-draftsim-journal-visionneuse-<W>`, `12b-draftsim-journal-export-<W>` (menu ouvert)
Vraie sidebar et vrai en-tête (captures harness 1440/1920/1024). Liste des séries à gauche (masquée à 1024, remplacée par un sélecteur « Karmine · 12 déc. »), série ouverte avec onglets G1/G2/G3 (vainqueur sous chaque onglet), frise des 20 actions par phase (action courante en or, actions à venir atténuées), draft complète des 2 équipes avec lanes finales, carte « Action courante » (précédent / suivant / lecture / vitesse). Export : PDF, CSV, Fichier Ascend (.ascdraft), portée « Cette game / Toute la série ». « Ouvrir un fichier .ascdraft » en haut à droite. Génération : `node src/build-journal.cjs` ; rendu : `node src/render.mjs 12-draftsim-journal-visionneuse 1440 900`.

## 13 · Draft Sim › Préparation refaite (`node src/build-prepa.cjs`, 3 tailles chacun)
- `13-prepa-simulation` : mode Simulation (ordre précis, case active cyan, bouton ✓ Valider comme dans la salle, étape n/20). `13b-prepa-libre` : Draft libre (pas d'ordre, slot choisi, glisser-déposer). Bandeau unique : scénario, mode, côté, et lien salle (adversaire, événement, « Actif en salle »). Pools de champions et Sauvegarder passent dans la barre du haut.
- `13c-prepa-lien-salle` : liste des scénarios par adversaire (Actif / Inactif), réglage du lien (adversaire, événement, côté, interrupteur), scénarios actifs classés, et aperçu de ce que la salle utilisera (menaces, réponses, synergies, compositions).
- Fusion Préparation / Réponses, 2 options : A (`13d`, `13e`) Réponses = base, Préparation = scénarios qui la reprennent en un clic ; B (`13f`, `13g`) tout s'écrit dans la Préparation, Réponses = vue calculée en lecture seule. Comparatif et recommandation (A) : `13h-options-fusion`.

## Mises à jour (11/12, nuit)
- **12 Journal** simplifié : liste de séries compacte, en-tête de série sur une ligne (onglets G1/G2/G3 avec victoire ou défaite, Exporter), ouvrir un .ascdraft ; la draft se lit comme le résultat de la salle : bans dans l'ordre, 5 picks par équipe dans l'ordre des picks, sans lanes, sans rejeu ni frise. `12b` = menu d'export ouvert. Splashs ajoutés dans `img/splash` (Hecarim, Viktor, Kalista, Nocturne, Cassiopeia, Ezreal, Fiora, Thresh).
- **13i-prepa-scenarios** : une préparation = plusieurs plans en onglets (Plan A / B / C) avec leur condition, et une ligne « Passer d'un plan à l'autre » (à son pick 2, selon ce que Karmine choisit → Plan A, B ou C ; la salle bascule seule, bascule manuelle possible).
- **13j-prepa-suggestion-joueur** : un pick proposé par un joueur apparaît grisé, étiquette « Suggestion joueur », boutons Garder / Refuser pour le staff ; un plan proposé reste grisé dans les onglets (Plan D · suggestion Oskr).

## Réponses et synergies globales à l'équipe (11/12)
Une réponse ou une synergie vaut contre TOUS les adversaires ; seules les menaces changent d'un adversaire à l'autre. `5-draftsim-reponses` et `13e` montrent donc la bibliothèque de l'équipe (champion → réponses → synergies, tags « contre N adversaires » / « dans N plans »), sans sélecteur d'adversaire. Options revues : A (recommandée) = menaces choisies dans la Préparation de l'adversaire (`13d`), Réponses = bibliothèque pure (`13e`) ; B = menaces par adversaire déplacées dans Réponses (`13g`), Préparation = scénarios seuls (`13f`). Comparatif : `13h`.
