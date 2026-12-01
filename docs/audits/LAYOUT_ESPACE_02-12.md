# Audit layout et espace : toute l'app (02/12)

Demande de l'utilisateur : « fais-moi un audit complet d'optimisation d'espace et de layout, et évite les scrolls inutiles sur TOUTE l'app ». Puis : « ARRÊTE DE METTRE DES GAPS INUTILES PARTOUT. TU N'ES PAS OBLIGÉ DE TOUT FAIRE TENIR DANS UNE PAGE, CRÉE DES ONGLETS SI BESOIN. »

## Méthode

**Mesuré, pas estimé.** Les 44 écrans ont été capturés dans le harness (`localhost:5199`) : chaque page de la barre latérale, chaque onglet principal, les pages de détail (fiche joueur de session, fiche de session solo, détail de partie, lecteur, session d'équipe).

**Défilement** : la hauteur de défilement du conteneur de la page a été mesurée à 1440 × 900 et à 1024 × 768, en thème Or. La mise en page est identique dans les deux thèmes : les mesures Craie à 1440 sont égales à celles du thème Or, au pixel près. La passe Craie à 1024 n'est pas exploitable : pendant cette passe, une modification en cours d'une autre session (`AnalyseFromDashboard.tsx`) a cassé le harness, et toutes les valeurs sont tombées à 0.

**Vides** : mesurés sur l'image en pleine longueur (1440 px de large), par un script qui découpe l'écran en cases de 16 px.
- Une case uniforme (sans texte, trait ni image) est vide.
- Le script cherche les plus grands rectangles entièrement vides, un par un.
- **Grand vide** : un rectangle d'au moins 160 × 128 px, coincé entre des contenus (pas la fin de page).
- **Bande creuse** : un rectangle de 64 à 127 px de haut et d'au moins 480 px de large (une ligne trop large pour ce qu'elle contient).

Images annotées (grands vides en rouge, bandes en jaune) : `docs/audits/layout-02-12/avant/<écran>.png`. Les avant/après des 5 pires écrans : `docs/audits/layout-02-12/avant-apres-<écran>.png`.

**Limites de la mesure** :
- Les données du harness ne sont pas les données réelles. Sur la fiche joueur, la capture de l'utilisateur (« Toute la session » d'un vrai scrim de 3 parties) montre une colonne droite qui s'arrête à mi-hauteur. Avec les données du harness, l'écart est plus faible (576 × 304 px en bas). Le défaut est le même : deux colonnes indépendantes dont la hauteur dépend des données. Seule sa taille change.
- La pastille « Session lancée automatiquement », en bas à gauche de chaque page, est vue comme du contenu. Sur les pages courtes, le vide entre la fin réelle et cette pastille est donc compté à tort : Enregistrements, Succès, Sessions d'équipe, Rapport hebdo, Vidéos et YouTube. Ces lignes sont marquées « fin de page » ci-dessous.
- Phase de lane (`/lane-phase/:id`) : le harness n'a pas d'identifiant de partie valide, la page renvoie au tableau de bord. Elle n'est pas couverte.
- Bien-être (Management) : une fenêtre de consentement couvre la page dans le harness ; la mesure porte sur cet état.
- Statistiques › Analyse a changé entre deux passes (une autre session la code, Lot 16) : 8 259 px de défilement à 1024 lors de la première passe, 14 px à 1440 lors de la seconde. Le Lot 16 la couvre.

## Les règles communes (pour chaque écran)

Elles s'appliquent page par page.

| Règle | Valeur |
|---|---|
| Largeur de contenu | fluide, **max 1 280 px**, marges latérales 24 px, alignée à gauche contre la barre latérale (pas de colonne centrée qui laisse 160 px vides de chaque côté) |
| Grille | 12 colonnes, **gouttière 12 px** (cartes) |
| En-tête de page | **une seule ligne, 40 px** : titre, contexte en texte secondaire, actions à droite. Plus de sous-titre sur une deuxième ligne |
| Onglets | 36 px, collés en haut au défilement ; au plus 2 niveaux (page › section) |
| Espacement vertical | **12 px entre deux blocs**, 0 entre une barre d'onglets et son contenu |
| Carte | padding **12 × 14 px**, en-tête de carte 24 px (titre en capitales condensées 13,5 px, détail en texte secondaire sur la même ligne) ; **jamais de carte dans une carte** avec deux paddings |
| Hauteur de carte | **celle de son contenu**. Interdit : `h-full` ou `flex-1` sur une carte pour l'aligner sur sa voisine, ce qui crée le vide à l'intérieur |
| Vide maximum | **48 px** d'espace vide continu à l'intérieur de la zone de contenu. Au-delà, on réorganise |
| Deux colonnes | **seulement si leurs hauteurs de contenu sont à moins de 15 % l'une de l'autre**, avec les vraies données. Sinon : une seule colonne, déplacer une carte d'une colonne à l'autre, ou passer une carte en onglet |
| Ligne de tableau | 30 px (dense 28) ; ligne clé-valeur 28 px ; ligne de liste avec action 36 à 40 px |
| Bande de chiffres (KPI) | **64 px de haut**, une seule rangée, au plus 8 cases ; une case ne grandit pas pour remplir la largeur, la rangée est une grille qui s'adapte |
| Cases de valeur | taille fixée par le contenu (libellé et valeur). Une valeur « — » ou 0 sans intérêt **n'a pas de case** : elle va dans une ligne « Sans donnée : … » ou « À zéro : … » |
| Graphique | hauteur selon ce qu'il montre, **240 px au plus** dans un onglet, 160 px dans un aperçu ; une courbe doit démontrer quelque chose (règle du 02/12) |
| Champ texte | 2 lignes au départ, qui grandissent avec le texte (plus de zone vide de 112 px) |
| Listes latérales (roster, sous-menu Paramètres, liste de drafts) | ≤ 6 éléments : une rangée de puces au-dessus du contenu. Sinon : colonne collée (`sticky`) de la hauteur de son contenu, jamais étirée sur toute la page |
| Défilement légitime | listes longues uniquement : Historique, Journal des sessions, grille de champions, Aide. En-tête et filtres collés, virtualisation au-delà de 50 lignes |
| Contrôle avant livraison | chaque maquette et chaque écran codé passe le script de vides (`docs/design/refonte-ui/v2/43-layout.mjs` et le script de mesure de cet audit). Zéro grand vide, zéro onglet qui déborde de 1440 × 900 |

## Classement par impact

Le classement combine le défilement à 1440 et la surface de grands vides. Les maquettes des 5 premiers sont dans `docs/design/refonte-ui/v2/43-<écran>-<n>-<onglet>.png` (un cadre de 1440 × 900 par onglet, ligne rouge pointillée au bas de l'écran).

| # | Écran | Défilement 1440 / 1024 | Grands vides (surface) | Le défaut principal | La correction |
|---|---|---|---|---|---|
| 1 | **Fiche joueur de session d'équipe** (Sessions d'équipe › session › joueur) | 2 600 / — px | 5 (280k px²) ; chez l'utilisateur, la colonne droite s'arrête à mi-page | Deux colonnes indépendantes de hauteurs très différentes. Courbe d'écarts coupée en haut. « Autres chiffres » en 14 cases trop grandes. « Par rapport à l'équipe » avec deux cases « — ». Radar qui redit le tableau du duel. 17 cases « Stats habituelles » | **Maquette faite.** En-tête fixe : chiffres sur une bande, forces et axes sur une ligne. **4 onglets** : Laning · Combat et morts · Objectifs et vision · Chiffres. Cases remplacées par des listes clé-valeur sur 3 colonnes. « Par rapport à l'équipe » sur une ligne, et pour un support une seule phrase « non calculé ». Radar retiré (ses axes sont les lignes du duel). Les 4 onglets tiennent sans défiler (549 à 773 px) |
| 2 | **Coaching › Draft Sim** | 3 762 / 784 px | 11 (1 098k px²) | Colonnes Bleu et Rouge étirées sur toute la page : 5 cases de ban de 280 px chacune. Liste de drafts qui laisse une colonne vide de 4 256 px. Grille de champions qui fait défiler toute la page | **Maquette faite.** Un seul écran. Cases de ban et de pick de 40 px (10 par côté). Liste de drafts dans un menu en haut. La grille de champions défile seule, dans sa carte. Pools : une ligne d'icônes par joueur, le tier en couleur de bord. 871 px, sans défilement de page |
| 3 | **Coaching › Joueurs** | 2 064 / 2 573 px | 6 (999k px²) | Colonne du roster (5 noms) étirée sur 2 464 px. Journal des sessions déplié avec des zones de commentaire fixes. Formulaire en colonne avec de grands champs | **Maquette faite.** Roster en puces au-dessus. **3 onglets** : Plan et objectifs · Journal des sessions · Notes et diagnostics. Formulaire « Assigner » sur une ligne sous les objectifs. Journal replié par défaut, le dernier jour ouvert, parties côte à côte. Hauteurs des colonnes vérifiées (écart < 15 %) |
| 4 | **Revue post-partie** | 1 687 / 1 618 px | 3 (920k px²) | Colonne gauche « Enregistrement : aucun fichier » de 3 lignes à côté de la micro-review de 640 px : **800 × 896 px vides**. En-tête sur 4 lignes. Bloc-notes vide de 112 px | **Maquette faite.** En-tête sur une ligne. **3 onglets** : Moments · Scores et notes · Vidéo. La courbe et la liste des moments à gauche, la micro-review à droite (hauteurs égales). L'état « aucune vidéo » devient l'onglet Vidéo. Bloc-notes en 2 lignes extensibles |
| 5 | **Statistiques › Progression** | 2 440 / 2 757 px | 4 (266k px²), 5 bandes | Tableau de 29 lignes dont 14 à « — ». Courbe « progression au fil du temps » qui ne fait que monter. Courbe de 34 compétences illisible. Diagramme en barres de 34 paires | **Maquette faite.** **3 onglets** : Comparer deux bilans (15 lignes avec valeur sur 2 colonnes, les 14 sans donnée sur une ligne) · Où j'en suis · Compétences (une ligne par compétence : barre du dernier bilan, trait du précédent, valeur colorée). La courbe sans repère est retirée et l'historique des parties renvoie à Historique |
| 6 | Lobby d'équipe | 1 268 / 1 128 px | 5 (641k px²) | Colonne droite de 160 px vide sur 1 472 px. Vide de 288 × 768 à gauche des deux cartes de la 2e rangée | Grille de cartes qui remplit la largeur (5 par rangée à 1440, gouttière fixe). La colonne droite ne garde que ce qu'elle montre (prochain événement), collée. Le reste du Lobby (liste, planning) passe sous la grille, en pleine largeur |
| 7 | Paramètres (5 sections) | 394 à 1 305 / 570 à 1 627 px | 2 à 4 par section ; la colonne du sous-menu est vide sur 544 à 1 840 px | Sous-menu de 5 entrées étiré sur toute la hauteur. Réglages en lignes très larges avec l'interrupteur à 900 px du libellé | Sous-menu en onglets horizontaux. Réglages sur 2 colonnes (libellé et contrôle côte à côte, largeur de ligne 560 px max). Enregistrement : les 3 groupes (démarrage, qualité, fichiers) en 3 cartes côte à côte |
| 8 | Stats collectives › Scrim / Tournoi | 1 567 / 3 188 px | 10 (≈ 480k px²) | 5 cartes joueur de hauteurs différentes en grille, trous sous les cartes courtes | **En cours chez front-pool-essais (Lot 13)**, non refait ici. À vérifier avec la règle des 15 % : une ligne par joueur, ou des cartes de hauteur fixe |
| 9 | Session d'équipe (une session) | 1 411 / — px | 4 (402k px²), 9 bandes | Lignes de joueurs très larges, notes et revues en colonnes de hauteurs inégales | Onglets Parties · Joueurs · Notes. Tableau des joueurs plein, notes et revues en une colonne |
| 10 | Management › Planning | 727 / 1 295 px | 2 (427k px²) | Colonnes de jours vides sur 848 px (calendrier de la semaine à hauteur fixe alors que 2 jours ont des événements) | Hauteur du calendrier selon les heures utilisées (de 8 h à minuit par défaut, une heure = 32 px), panneaux de droite collés |
| 11 | Coaching › Review VOD | 807 / 1 045 px | 3 (307k px²) | Formulaire en lignes très larges, zones de texte fixes | Formulaire sur 2 colonnes, champs de 2 lignes extensibles, actions en bas de la carte |
| 12 | Fiche de session solo (Historique › session) | 2 485 / — px | 3 (195k px²) | Même mise en page que la fiche joueur d'équipe | **Même correction que le n° 1** (composant partagé) |
| 13 | Session (session active) | 536 / 1 113 px | 3 (271k px²) | En-tête et objectif sur 3 lignes, colonne droite courte | En-tête sur une ligne, liste des parties et objectif côte à côte, colonne droite collée |
| 14 | Management › Groupes | 1 092 / 1 336 px | 3, 8 bandes | Lignes de membres sur toute la largeur avec 3 contrôles | Tableau des membres compact (32 px par ligne), réglages du groupe dans une carte à droite |
| 15 | Mon plan | 1 814 / 2 084 px | 1, 6 bandes | Page longue de nature (étapes du plan), mais les cartes d'objectifs prennent toute la largeur | Onglets Plan · Objectifs · Historique des expériences ; cartes d'objectifs sur 2 colonnes |
| 16 | Aide | 1 322 / 1 737 px | 2, 6 bandes | Articles en cartes pleine largeur | Défilement légitime ; sommaire collé à gauche, articles sur 2 colonnes |
| 17 | Historique | 1 081 / 1 213 px | 1 (en-tête) | Liste longue : défilement légitime | En-tête et filtres collés, virtualisation au-delà de 50 lignes ; en-tête sur une ligne |
| 18 | Management › Vue d'ensemble, Organisation | 743 / 1 199 px | 1, 8 bandes | Lignes larges et peu remplies | Cartes sur 2 colonnes, tableau compact |
| 19 | Labo d'erreurs | 406 / 1 275 px | 2 (142k px²) | Colonne droite courte à côté du tableau, courbe d'évolution sans repère | Tableau et détail côte à côte à hauteurs égales ; courbe à justifier (ligne « ta base ») ou à retirer |
| 20 | Statistiques › Analyse | 14 / 8 259 px | 1 | Lot 16 (7 onglets, livré) | Lot 16 |
| 21 | Coaching › Champion Pool | 449 / 852 px | 1, 4 bandes | Lignes de tier pleine largeur peu remplies | Tiers sur 2 colonnes à 1440 |
| 22 | Coaching › Scouting | 477 / 743 px | 0 | Donuts de parts (règle du 02/12) | Ranger les parts en barres comme Stats collectives (Lot 13) |
| 23 | Stats collectives (Stats, Objectifs) | 14 à 760 / 215 à 1 116 px | 0 à 2 | Chez front-pool-essais | — |
| 24 | Profil | 14 / 398 px | 2 (200k px²) | Colonne gauche de l'avatar, vide sous la carte | Avatar et chiffres dans un en-tête, badges et historique en 2 colonnes |
| 25 | Management › Essais | 14 / 317 px | 4 (210k px²) | Fiche à droite plus courte que la liste, vides de 192 px | Liste et fiche à hauteurs égales (fiche collée, liste qui défile seule) |
| 26 | Lecteur d'enregistrement | 57 / — px | 1 (la vidéo absente du harness) | La zone vidéo est vide dans le harness, pas un défaut | — |
| 27 | Tableau de bord | 14 / 203 px | 1 (l'illustration du champion, voulue) | Conforme au Lot 14 | À 1024, la bande du bas passe à 2 colonnes |
| 28 | Détail de partie, Réévaluation, Stats d'équipe, Bien-être | 14 à 313 / 146 à 397 px | 0 | Bandes seulement | Appliquer les règles (en-tête sur une ligne, lignes compactes) |
| — | Enregistrements, Succès, Sessions d'équipe, Rapport hebdo, Vidéos et YouTube | 14 / 146 px | fin de page (pastille) | Pages courtes, pas de défaut de vide réel | En-tête sur une ligne seulement |
| — | Phase de lane | non couverte | — | Identifiant de partie absent du harness | À mesurer avec de vraies données |

## Ce qui revient partout

1. **Colonnes latérales étirées** (roster, sous-menu Paramètres, liste de drafts, colonne droite du Lobby) : 6 écrans, les plus grands vides de l'app. Correction : puces au-dessus, ou colonne collée de la hauteur de son contenu.
2. **Deux colonnes indépendantes dont la hauteur dépend des données** (fiches joueur, Revue, Coaching, Essais) : la colonne courte laisse un trou. Correction : la règle des 15 %, vérifiée avec les vraies données, sinon des onglets.
3. **En-têtes sur 3 ou 4 lignes** (titre, sous-titre, contexte, puces) : 120 à 200 px perdus en haut de chaque page. Correction : une ligne de 40 px.
4. **Cases surdimensionnées et cases vides** : des cases de 160 × 64 px pour un chiffre, des cases « — ». Correction : listes clé-valeur, une ligne « Sans donnée ».
5. **Lignes de 1 100 px pour un libellé et un contrôle** (Paramètres, Management, Coaching) : bandes creuses. Correction : 560 px max par ligne de réglage, ou 2 colonnes.
6. **Courbes sans repère** (Progression, Labo) : règle du 02/12.

## Fichiers

- Images annotées de chaque écran : `docs/audits/layout-02-12/avant/<écran>.png`.
- Avant/après : `docs/audits/layout-02-12/avant-apres-{player-sheet-adc,review,coach-players,coach-draft,stats-progress}.png`.
- Maquettes : `docs/design/refonte-ui/v2/43-*.png` et `.html` (13 onglets, tous ≤ 900 px), source `43-layout.mjs`.
- Autocontrôle des maquettes avec le même script de mesure : aucun grand vide sur 11 des 13 onglets. Sur les deux autres, le script signale 224 × 144 px (Laning, tableau « À 10 min / À 15 min ») et 240 × 192 px (Combat, liste des morts). Vérifié à l'œil : ce sont les intérieurs de lignes, entre le libellé à gauche et la valeur ou le bouton « Revoir » à droite. Les traits de séparation des lignes sont trop pâles pour que le script les voie. Ce ne sont pas des zones vides, mais la même limite peut grossir quelques « grands vides » dans les tableaux des écrans actuels (par exemple dans le journal de Coaching › Joueurs) : chaque chiffre du classement a été recoupé avec l'image annotée.
