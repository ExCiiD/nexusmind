# Recherche UI/UX pour la refonte graphique d'Ascend — 29/11/2026, session de recherche (Claude)

Ce document synthétise sept notes de recherche (attention et plaisir, rétention, IA slop et outils pro, UI esport, dashboards, site vitrine, skills tiers). Il ne contient que des affirmations présentes dans ces notes. Les numéros entre crochets [n] renvoient à la liste unique de la section 7. Niveaux de preuve : **Forte** (recherche à comité de lecture, résultat répliqué, norme, politique officielle, source primaire de l'éditeur sur son propre système), **Moyenne** (praticiens reconnus, guides de plateforme, études d'entreprise, presse), **Avis** (essai de designer, déduction, source unique ou biaisée).

À lire avec : `docs/design/refonte-ui/DIRECTION.md` (direction A « partie annotée », retenue le 29/11) et `PRODUCT.md`.

---

## 1. L'essentiel

Ce qui attire l'œil, c'est **la seule chose qui diffère de son entourage sur un seul canal** (couleur, taille, mouvement). Plus on met de choses en avant, moins chacune ressort [1][2]. Ce qui fait aimer une app au premier regard, c'est **une faible complexité visuelle et une forme « typique » du genre**, jugées en 17 à 50 ms [7][8][9]. Ce qui fait rester, c'est **la preuve qu'on progresse**, au bon moment, sans manipulation [28][31][33]. Ce qui fait « IA slop », c'est la moyenne statistique des interfaces : dégradés violets, cartes identiques, eyebrows en capitales, tuiles « gros chiffre », lueurs, fade-up partout [46][47][48]. Les outils pro et Riot disent la même chose : **le chrome s'efface, la donnée mène, la vitesse et la stabilité sont de la qualité visuelle** [49][50][51][62][68]. Pour un public tryhard, le sérieux ne vient pas du néon. Il vient de **la précision** : chiffres tabulaires, deltas exacts, timers à la seconde, verdicts explicables.

Les 10 règles qui comptent le plus :

1. **Un seul signal fort par écran.** Le poids visuel suit le coût réel dans la game, comme dans le HUD de LoL [1][62].
2. **La couleur porte un sens, jamais du décor, et jamais seule.** Chaque état a aussi un glyphe, une lettre ou un mot [1][109][112].
3. **Le tryhard vient de la précision, pas du néon.** Chiffres tabulaires alignés à droite, deltas exacts, une police condensée pour les scores [19][86][111].
4. **Garder la forme du genre et la densité desktop.** On réduit la complexité perçue par l'alignement et le groupement, pas en retirant des données [8][9][90].
5. **Vitesse, stabilité, mouvement rare.** Moins de 0,1 s pour un clic, rien d'animé au clavier, un seul moment signature, les chiffres ne changent pas de place [18][41][51][65].
6. **Verdict, puis décomposition, puis moments annotés.** Le vocabulaire est court et fixe, avec des seuils publiés (modèle chess.com) [78][81][84].
7. **Comparer par position ou longueur.** Le radar reste une empreinte d'identité, encadrée par des percentiles et doublée des valeurs exactes [98][99][105].
8. **Un sombre bien construit.** Pas de blanc pur sur noir pur, élévation par la valeur, contraste vérifié en APCA en plus de WCAG 2 [56][59][60].
9. **Rétention par la compétence.** Boucle accrochée à la fin de la game, objectifs courts « n / N », streaks hebdo indulgentes, zéro dark pattern [26][29][33][37].
10. **Site : dire ce que c'est, rassurer avant le clic.** CTA précis, SmartScreen expliqué, « est-ce un cheat ? » traité, preuves vérifiables (changelog daté) [119][125][96][15].

---

## 2. Constats par thème

### 2.1 Attention : une seule différence se voit, le reste se cherche

Le système visuel repère **en moins de 200 à 250 ms**, sans recherche, un élément qui diffère sur un seul canal : teinte, intensité, taille, orientation, mouvement, scintillement [1]. Un élément défini par **une combinaison** de traits (« rouge ET grand » parmi des rouges petits et des bleus grands) demande une recherche un par un, à environ 20 à 50 ms par objet [1][2]. La mémoire de travail visuelle tient **environ 4 objets** [3]. Aucune étude UI ne donne de plafond chiffré d'éléments mis en avant. Le « 3 à 4 » est une déduction, pas un résultat mesuré.

Le mouvement est le signal le plus fort, **surtout en vision périphérique**, et aussi le plus distrayant et le plus irritant [4]. Un écran de stats où quelque chose bouge en permanence dans un coin vole l'attention à tout le reste.

On ne lit pas, on scanne. Le schéma « en couches » (titres et sous-titres nets, lecture seulement sous celui qui intéresse) est **de loin le plus efficace**. Le schéma en F (début des lignes, haut de page) est le moins efficace [5]. Les yeux s'arrêtent sur les mots visuellement distincts : gras, couleur, liens [5].

La « banner blindness » est répliquée depuis 1997. Les utilisateurs ignorent les zones typiques des pubs (bandeau haut, rail droit) et tout ce qui *ressemble* à une pub : petits rectangles, fonds colorés, texte dans une image, animation. Dans un exemple, **1 fixation sur 132** tombe sur le rail droit [6]. Le contenu légitime posé près d'un élément « pub » est lui aussi sauté [6].

Pour Ascend : un conseil de coaching habillé comme une promo (encadré dégradé, badge qui pulse, colonne de droite) est l'élément le plus susceptible d'être ignoré.

### 2.2 Premières impressions : simple et familier gagne

L'attrait visuel se juge **en 50 ms**, et ce jugement colle à celui fait en 500 ms [7]. À **17 ms**, la complexité visuelle et la « prototypicalité » (avoir l'air de ce qu'est ce genre de site) pèsent déjà. Les sites peu complexes et très typiques sont jugés les plus attirants [8]. La complexité compte plus que la richesse des couleurs [9].

Une interface belle paraît plus utilisable et plus crédible. Ce halo ne couvre que **les petits défauts**, pas les graves [10][11]. Des études plus récentes montrent l'effet inverse après usage : une interface moins utilisable est ensuite jugée moins belle [12][13]. La lecture raisonnable : l'esthétique domine la première impression, l'utilisabilité nourrit la beauté avec l'usage. Il faut les deux.

Dans l'étude Stanford/Consumer WebWatch (2 684 personnes, 2002), l'apparence est **la catégorie la plus citée** dans les commentaires sur la crédibilité : 46,1 % *des commentaires*, pas des personnes [14]. L'étude est ancienne.

Pour Ascend : la « forme typique » d'une app de stats LoL, c'est ce que les joueurs connaissent déjà (op.gg, u.gg, Mobalytics, le client). S'en écarter radicalement coûte de l'attrait au premier regard, même si c'est propre. On se distingue par la finition et la clarté, pas par une mise en page inconnue.

### 2.3 Rétention : la compétence ressentie fait revenir

**Les habitudes se forment par la répétition dans un contexte stable.** Il faut des semaines (médiane de 66 jours, de 18 à 254 jours, ce dernier chiffre extrapolé), et rater une fois ne casse rien [26]. Le contexte stable d'Ascend, c'est **la fin d'une game ou d'une session**, pas l'heure de la journée.

Dans les jeux, ce qui tient sur la durée, c'est la satisfaction de trois besoins : **compétence, autonomie, lien social** [28]. Ça colle mieux à une app de progression que les récompenses variables du modèle « Hooked », dont on n'a trouvé aucun test publié [27].

On accélère quand on approche du but. Une carte de 12 cases avec 2 cases déjà tamponnées se termine plus vite qu'une carte vierge de 10 (médiane 10 jours contre 15) [29]. L'avance offerte fait passer la complétion de 19 % à 34 % dans un test terrain [30]. Dans les journaux quotidiens de 238 professionnels, **le progrès sur un travail qui compte** est l'événement positif le plus fort, et le revers l'événement négatif le plus fort [31].

Les streaks marchent, mais **une série cassée démotive**, surtout si l'on se blâme. Pouvoir la réparer atténue l'effet. Près de la moitié des participants feraient quelque chose de désagréable (regarder une pub) pour la garder [33]. Les chercheurs conseillent de ne pas mettre en avant les séries cassées [33]. Chez Duolingo (données internes, sans intervalle de confiance), deux « Streak Freeze » ont donné +0,38 % d'apprenants actifs par jour sans plus de jours d'absence [32]. La gamification a un effet positif petit à moyen, très dépendant du contexte [34][35]. Les récompenses tangibles liées à l'effort peuvent saper la motivation intrinsèque. Ce résultat est contesté [36].

Les taxonomies de dark patterns sont établies : nagging, obstruction, sneaking, interférence d'interface, action forcée [37]. Une analyse d'environ 11 000 sites a relevé 1 818 cas [38]. La FTC [39] et l'article 25 du DSA [40] traitent l'interface manipulatrice comme un problème juridique. On ne sait pas si Ascend est une « plateforme en ligne » au sens du DSA, mais suivre la règle coûte peu.

Côté vitesse : **0,1 s paraît instantané, 1 s garde le fil, 10 s perd l'attention** [41]. Les études IBM rapportent un gain de productivité sous 400 ms [42]. Pas d'indicateur sous 1 s. Un squelette entre 1 et 10 s. Une barre de progression déterminée pour un processus long [43]. Un état vide doit dire où en est le système et proposer une action. Afficher « aucun élément » pendant qu'un traitement tourne est un faux statut [44]. Le taux d'activation médian est d'environ 25 % sur 500 produits [45]. Ces benchmarks varient beaucoup selon le produit.

### 2.4 Plaisir : craft, typo, mouvement, son

Le plaisir est étagé : **fonctionnel, fiable, utilisable, puis agréable**. Le plaisir de surface (animations, microcopy, son) posé sur une base faible fait gadget. Le plaisir profond vient du flux sans accroc [16].

La plupart des règles de finition viennent du **consensus de praticiens**, pas d'expériences contrôlées [17][18][19] :
- mouvement interruptible et cohérent dans l'espace (un panneau vient du côté où il vit) ;
- moins d'animation pour les actions fréquentes : Raycast, utilisé des centaines de fois par jour, n'a pas d'animation d'ouverture ;
- jamais d'animation sur une action déclenchée au clavier ;
- animations d'interface sous 300 ms ;
- chiffres tabulaires pour les nombres comparés ;
- espace insécable entre valeur et unité ;
- ajustements optiques de 1 px ;
- focus visible partout ;
- états hover, actif et focus plus contrastés que le repos.

Les durées recommandées : **~100 ms** pour un retour simple, **200 à 300 ms** pour une modale, **~400 ms** seulement pour un grand trajet, et l'entrée un peu plus longue que la sortie. Les animations sont bien plus souvent trop longues que trop courtes [20]. Réduire le mouvement est une exigence WCAG (2.3.3, niveau AAA) [21].

Le son est risqué. Material réserve un son « héros » aux moments rares et dit que le silence compte autant que le son [22]. Microsoft : « dans le doute, pas de son » [23]. La recherche sur le « juice » est mitigée : des embellissements améliorent le plaisir [24], mais un retour sur-amplifié nuit probablement à la compétence perçue [25].

Typographie : la référence citée (Butterick) n'a pas été revérifiée. Aucune étude ne compare la vitesse de lecture avec chiffres tabulaires et proportionnels. La règle tabulaire reste une règle de métier.

### 2.5 Ce qui fait « IA slop » ou « template »

Le look slop est **la médiane des données d'entraînement**. Une mesure sur dev.to trouve 95,4 % des couleurs d'UI générées autour de la teinte 240° (bleu-violet). La taille de l'échantillon n'est pas donnée et l'explication par boucle de rétroaction n'est pas testée [46].

Le document d'Anthropic sur son propre modèle (frontend-design) liste les défauts [47] :
- **Typo** : un seul mot accentué dans un titre, capitales partout, eyebrow en capitales espacées au-dessus de chaque titre, mono pour les petits libellés de données.
- **Couleur** : crème et terracotta ; quasi-noir avec un seul accent acide vert ou vermillon ; quasi-noir teinté (#0B0B0B, #111) ; dégradés décoratifs.
- **Mise en page** : cartes arrondies identiques avec la même ombre douce ; kit « journal » à filets fins et zéro rayon ; marqueurs 01/02/03 sur ce qui n'est pas une suite ; chaînes « A · B · C » ; hero « gros chiffre, petit libellé, stats annexes, accent en dégradé ».
- **Mouvement** : fade-up sur chaque section, hover animé sur chaque carte.
- **Remède** : puiser dans le monde du sujet, choisir 4 à 6 couleurs nommées, « dépenser l'audace à un seul endroit », retirer un accessoire avant de finir.

Impeccable ajoute « tout au même niveau », cartes dans des cartes, bordure d'accent sur un côté, soupe de pastilles de statut, piles de tuiles d'icônes, filet fin plus grande ombre, points qui pulsent façon « l'IA réfléchit » [48]. La copy générique (« Submit », titres vagues) fait aussi partie du gabarit [47][48].

Deux déductions pour Ascend. Les *nouveaux* défauts comptent autant que le violet : quasi-noir plus un accent unique, et mono sur chaque libellé, sont désormais signalés. Et le « néon gamer » est lui-même un gabarit. Aucune source ne traite directement du slop des apps gaming : c'est une déduction.

### 2.6 Esthétique des outils pro : le chrome recule, la donnée mène

**Linear 2024** est passé de HSL à LCH (perceptuel) et a remplacé 98 variables par 3 entrées par thème : base, accent, contraste. Le bleu de marque a été retiré des calculs pour un rendu plus neutre. L'élévation est gérée par la couleur. La refonte a été livrée derrière un feature flag [49]. **Linear 2026** : « ne pas réclamer une attention qu'on n'a pas méritée ». La barre latérale est atténuée, les icônes moins nombreuses et plus petites, sans fond coloré. « La structure se sent, elle ne se voit pas. » La densité est gardée. Les neutres passent d'un gris bleuté froid à un gris plus chaud et moins saturé, car trop chaud devient boueux [50].

**Figma UI3** met le canevas au centre et range les contrôles par fréquence d'usage. L'équipe a **annulé** l'UI qui disparaissait au survol (« trop instable ») et les réorganisations qui cassaient la mémoire musculaire [51]. **Vercel Geist** s'appuie sur une grille, un système de couleurs à fort contraste et des icônes pensées pour les outils dev [52]. **Bloomberg** dit cacher la complexité et faire « une révolution déguisée en évolution ». Ces points viennent de résumés de recherche, la page était en 403 [53][54]. La densité selon Ström-Awn : **la valeur obtenue divisée par le temps et l'espace occupés**. Être dense, c'est aussi être rapide [55].

Raycast, Arc, TradingView et Grafana n'ont pas été étudiés (voir Limites).

### 2.7 UI gaming et esport qui reste sérieuse

La doctrine publiée par Riot parle de **hiérarchie, pas de décor**. « L'attention qu'attire une compétence doit correspondre à son importance. » « Le bruit doit rester minimal. » La couleur vive et saturée est réservée aux sorts importants [62]. Sur Valorant, Riot a renoncé aux ombres dynamiques parce que les joueurs en réglages bas perdaient de l'info : **la lisibilité passe avant la fidélité** [63]. La refonte Valorant 5.08 a retiré le fouillis, simplifié les formes, monté le contraste et mis un seul appel à l'action par écran [64]. Les joueurs ont puni les changements qui cassaient la mémoire musculaire : boîtes redimensionnées, couleur changée sans annonce [65].

Le client LoL (« LCU », HTML5 sur des microservices, style Hextech) est **un contre-exemple**. Il est riche visuellement, mais critiqué pendant des années pour ses bugs, sa lenteur et ses fuites mémoire [69]. Riot a mené un « Client Cleanup » pluriannuel [68]. En 2025, un tableau des scores redessiné a été moqué : « on dirait un jeu mobile » (source faible, page miroir) [70]. Au First Stand 2025, le HUD de diffusion a été jugé trop gros et sans gold ni XP (« une mauvaise version du mode mobile sur desktop »). Riot l'a corrigé dès le jour 2 [90][91].

Les identités premium de LoL Esports utilisent les **codes du sport et de l'édition**, pas de la fantasy. Une palette réduite autour d'une couleur, Compacta en police principale, une grille modulaire qui accueille les couleurs d'équipe [86]. Le LEC oppose deux polices en tension [87]. MSI 24 repose sur un seul élément de motion signature [88]. Worlds 2022 utilise une boîte à outils modulaire [89]. Pour le HUD de diffusion 2025, Riot vise la lisibilité « à toutes les étapes d'une game » et la simplicité [92]. La Game UI Database (plus de 55 000 captures) sert de bibliothèque de référence, sans licence sur les images [67].

Les outils de coaching qui gagnent (Leetify, tracker.gg, Mobalytics GPI, chess.com) partagent une structure en trois temps : **un verdict, une décomposition nommée, des moments étiquetés** sur une timeline [77][78][80][81][84]. Chess.com classe les coups par points attendus perdus, avec des seuils fixes, une étiquette « Miss » distincte de l'erreur, des labels rares en haut de l'échelle (« Brilliant »). On peut masquer les icônes. L'écart entre résumé rapide et analyse complète est expliqué ouvertement [84][85].

| Produit | À emprunter | À éviter | Preuve |
|---|---|---|---|
| HUD LoL (Riot) | Attention proportionnelle à l'importance ; bruit minimal ; infos groupées là où l'œil regarde déjà | Copier son look (interdit par la politique Riot) | Forte [62][93] |
| Client LoL (Hextech) | Leçon seulement : la stabilité est une qualité | Cadres dorés ornés ; coquille lourde et lente ; fonctions qui s'étalent | Forte [68][69] |
| Valorant | Moins de fouillis, plus de contraste, formes simples, un appel à l'action par écran | Changer taille ou couleur sans prévenir | Forte [64], Moyenne [65] |
| Broadcast LoL Esports | Police condensée, une couleur de marque, grille modulaire, un seul motif de motion | Panneaux « mobile » surdimensionnés ; cacher gold et XP ; motion de scène dans une app quotidienne | Forte [86][88], Moyenne [90] |
| op.gg | Densité ; recherche rapide vers un profil | Charge pub (le Premium vend « sans pub ») ; chasse aux menus | Forte [71], Moyenne [72] |
| U.GG | Pages de builds fraîches, centrées sur la donnée | Coût en FPS de l'overlay | Moyenne [75] |
| Blitz | Couverture complète en jeu | Version gratuite qui « ressemble à une plateforme pub » (source concurrente) ; CPU et RAM | Moyenne [73], Avis [74] |
| Porofessor | Info d'un coup d'œil sans alt-tab | Fonctions temps réel désormais encadrées par Riot (2025) | Moyenne [76][94] |
| Mobalytics GPI | Profil en forme sur axes fixes nommés ; minimum de games avant affichage | Axes qui varient selon les pages ; scores ML non expliqués | Moyenne [77] |
| Leetify | Le rapport de match au centre ; note décomposée avec verdict simple (« On par ») ; flux d'amis ; moments partageables | Rien de documenté | Forte [78][79][80] |
| tracker.gg | Courbe de progression de la note ; percentiles ; tiroir « Show more » | Rien de documenté | Forte [81] |
| FACEIT | Reconstruction pour la réactivité ; bêta des stats avec les joueurs du cœur ; récap annuel | Changements de navigation qui ont exigé une FAQ | Moyenne [82][83] |
| chess.com Game Review | Paliers fixes à seuils ; « Miss » distinct ; labels masquables ; honnêteté sur analyse rapide et complète | Résumé et analyse complète qui se contredisent sans explication | Forte [84][85] |
| League of Graphs, Aim Lab | Non étudiés | Non étudiés | Lacune |

### 2.8 Dashboards et graphiques

La règle la mieux établie de la dataviz : **la position sur une échelle commune et la longueur se lisent le mieux**. Angle et aire se lisent bien moins bien, et la couleur est mauvaise pour une quantité [98][99]. NN/g en déduit : barres (triées), lignes, nuages de points, bullet graphs. À limiter : camemberts, donuts, **radars** (« graphiques circulaires à base d'aire qui rendent mal les relations quantitatives »), jauges, 3D [100]. Les sparklines (Tufte) sont des graphiques « de la taille d'un mot », placés dans le texte ou une ligne de tableau [101]. Le bullet graph (Few) remplace la jauge : une barre de valeur, un repère de cible, des bandes qualitatives dans une seule teinte [102].

**Radar** : aucune étude contrôlée trouvée, ni pour ni contre. Les critiques sont cohérentes. La forme dépend de l'ordre des axes [104]. Les échelles par axe ne se comparent pas et l'aire exagère les écarts [103]. Le football (StatsBomb) garde les radars avec des garde-fous : bornes en percentiles 5e et 95e, gabarits par poste, distribution affichée à côté [105].

Un dashboard est une vue d'un écran, lue vite, pas une exploration [100]. Le mantra de Shneiderman : **vue d'ensemble d'abord, zoom et filtre, détails à la demande** [106]. Aucune source fiable ne donne un nombre idéal de KPI (le « 5 à 9 » n'a pas été vérifié). Sur l'incertitude, la preuve est forte : les intervalles de confiance font **sous-estimer la variabilité** des résultats individuels. Les intervalles de prédiction ou les « hypothetical outcome plots » réduisent cette erreur [107][108].

Tableaux [110][111][163] :
- chiffres alignés à droite, en tabulaire, avec des décimales fixes ;
- en-têtes alignés comme leur colonne, pas de centrage ;
- en-tête collant et colonne identifiant figée ;
- surlignage de ligne au survol ;
- tri facile et filtre actif visible ;
- choix de la densité.

Couleur [109][112][113][114][115] :
- **environ 1 homme sur 12** a un déficit de vision des couleurs ;
- le chiffre de 8 % concerne les hommes d'origine européenne ;
- éviter le vert face au rouge à luminosité égale ;
- le bleu est la teinte la plus sûre ;
- 3 à 4 couleurs, le reste en gris, étiquettes directes ;
- tester en niveaux de gris ;
- en thème sombre, une échelle séquentielle va du sombre (peu) au clair (beaucoup) ;
- chaque couleur de série se réajuste pour garder son contraste.

Chess.com Game Review est l'analogue le plus proche. On y trouve une précision par joueur, des comptes par classe de coup, et **un « arc » qui montre l'évaluation coup par coup**. La précision n'est explicitement **pas un classement** [116][117].

Coach contre joueur : aucune recherche directe. Par déduction, le joueur a besoin d'une vue « opérationnelle » courte, et le coach d'une vue « analytique » (agrégats, comparaison, tendances) [100][106].

### 2.9 Thèmes sombres

NN/g : **pour une vision normale, le thème clair donne de meilleures performances la plupart du temps**. L'écart grandit quand le texte rétrécit. La nuit, le petit texte est bien plus dur à lire en sombre [56]. Un public gaming attend le sombre, donc il faut compenser, pas renoncer.

Halation : pour les astigmates, le texte clair « bave » sur fond sombre. **Blanc pur sur noir pur (21:1) est le pire cas.** Les remèdes courants : texte cassé, fond gris foncé plutôt que #000. Une source propose #ccc à #e4e4e4 sur #000. Superhuman met le texte blanc à 90 %. Le mécanisme est de preuve moyenne, les valeurs exactes sont des avis. Le chiffre de 47 à 50 % d'astigmates n'est pas vérifié cliniquement [57][58].

Material : fond de base #121212 et non noir. L'élévation se fait par un voile blanc, plus fort quand la surface est plus haute, car les ombres ne se lisent pas sur fond sombre. Les couleurs saturées « vibrent », donc on prend des tons plus clairs et moins saturés. Le texte est à 87 %, 60 % et 38 % d'opacité. L'accent reste rare [59].

APCA : WCAG 2 **surestime le contraste des couleurs sombres**. Une paire à 4,5:1 peut être illisible si l'une est proche du noir. APCA est perceptuel. Ses seuils : Lc 90 pour le texte courant visé, 75 minimum, 60 pour l'autre texte, 45 pour les gros titres, 30 pour le texte désactivé, 15 pour les séparateurs. C'est un brouillon WCAG 3 : WCAG 2.2 reste la base légale [60]. Radix organise les couleurs en 12 pas sémantiques et garantit Lc 60 et Lc 90 pour ses deux pas de texte [61].

### 2.10 Site vitrine et conversion

NN/g 2018 (120 participants) : **57 % du temps de lecture se passe au-dessus de la ligne de flottaison**, 74 % dans les deux premiers écrans. On fait défiler, mais le haut reste roi : les CTA majeurs vont en haut [118]. Le slogan doit dire ce que fait le produit, sans supposer la marque connue [119]. Les images décoratives sont ignorées, celles qui portent du contenu sont regardées [120]. Les carrousels auto sont agaçants et pris pour des pubs [121]. **Un petit compteur fait l'effet inverse** : un participant a jugé un article impopulaire parce que « seulement » 1 000 personnes l'avaient partagé [122]. Les avis de tiers inspirent plus confiance que les témoignages du site [123].

Confiance :
- les dix règles Stanford : vérifiable, organisation réelle, contact facile, mis à jour, retenue promotionnelle, zéro faute [15] ;
- les quatre facteurs NN/g : qualité visuelle, transparence d'emblée, contenu à jour, lien avec le reste du web [123] ;
- en 1999, **19 %** des utilisateurs ont quitté définitivement un site après un problème [124].

**SmartScreen** (Microsoft Learn, 2026) [125] :
- un exécutable non signé affiche « Windows a protégé votre PC » et repart de zéro en réputation à chaque version ;
- un fichier signé avertit aussi, mais montre un éditeur vérifié ;
- il n'y a pas de seuil exact : « plusieurs semaines et des centaines d'installations propres » ;
- Microsoft conseille de **prévenir les bêta-testeurs qu'ils verront l'avertissement** ;
- Artifact Signing coûte à partir de 9,99 $ par mois.

Vitesse : le test A/B de Vodafone (seuls les Web Vitals changent) donne +8 % de ventes pour un LCP amélioré de 31 % [126]. Les autres cas web.dev sont des avant/après [127]. L'étude Deloitte est sponsorisée et corrélationnelle [128]. Copy : texte concis +58 %, scannable +47 %, objectif +27 %, les trois ensemble +124 % d'utilisabilité mesurée (étude de 1997) [132]. Accessibilité : **95,9 %** des pages d'accueil ont des erreurs WCAG détectées, et le contraste faible touche 83,9 % des pages [133]. Les cibles doivent faire au moins 24 px [134].

Exemples observés (avis, pas preuve de conversion) [129][130][131] :
- **Raycast** : CTA « Download for Mac » avec la configuration requise juste dessous, et « Reliable » appuyé par « 99,8 % crash-free » ;
- **Linear** : vraie UI partout et changelog daté sur l'accueil ;
- **Porofessor** : compteur de parties en direct, crédibilité empruntée à son créateur, disclaimer Riot.

### 2.11 Contraintes Riot

Les politiques développeur Riot (11/03/2025) [93] :
- un produit ne peut pas **« ressembler de près aux jeux ou produits de Riot, en style ou en fonction »** ;
- le disclaimer « isn't endorsed by Riot Games » doit être bien visible ;
- un niveau gratuit est obligatoire ;
- la monétisation ne doit pas « saigner » les joueurs ;
- pas de pub dans les surfaces Riot ;
- pas d'alternative au classement officiel (calculateurs MMR ou ELO interdits) ;
- pas de dé-anonymisation.

La mise à jour de mai 2025 sur les overlays (résumé secondaire) interdit les pubs en jeu, le suivi en direct des ultimes et cooldowns, les overlays qui imitent l'UI Riot et l'affichage MMR. Les timers de jungle étaient alors en revue [94]. Autorisé : l'historique et les stats agrégées du joueur lui-même. Interdit : l'info de partie « que le joueur ne connaissait pas » [96]. Riot ne publie pas de liste d'apps « sûres » [97]. Le régime fan (Legal Jibber Jabber) exclut l'usage commercial : une app API relève des politiques développeur [95].

---

## 3. Règles pour Ascend

Format : règle · preuve · sources · audience. « Colle » = colle au public tryhard. « Risque » = risque d'un écart (trop corporate, trop mou, trop gamifié), avec la raison.

### A. Attention et hiérarchie

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 1 | Un seul signal fort par écran (une teinte d'accent ou un saut de taille). Au plus 3 à 4 éléments mis en avant à la fois. | Forte (pop-out) / Avis (plafond déduit) | [1][2][3] | Colle : moins de bruit, lecture plus rapide entre deux games. |
| 2 | Le poids visuel suit le coût réel : les 1 ou 2 erreurs qui ont coûté la game pèsent plus que les 30 stats secondaires. | Forte | [62][100] | Colle : c'est la question du tryhard, quoi corriger d'abord. |
| 3 | Pages denses lisibles en couches : titres de section nets, chiffre clé en ancre en haut à gauche de chaque bloc. Les réponses liées sont groupées là où l'œil regarde déjà, pas dispersées dans les coins. | Moyenne | [5][66][165] | Colle : on scanne, on ne lit pas. |
| 4 | Ne jamais habiller un conseil comme une pub (encadré dégradé, badge qui pulse, rail droit). L'offre Premium reste loin du contenu de coaching. | Forte | [6] | Colle : joueurs habitués à fuir les pubs d'op.gg et de Blitz. |
| 5 | Garder la forme du genre (liste de games, fiche champion, navigation standard). Réduire la complexité perçue par le groupement et l'alignement, jamais en retirant des données. | Forte | [8][9] | Colle : reconnaissable par un joueur d'op.gg ou u.gg. |
| 6 | Rang, LP, KDA, CS/min restent au même endroit sur chaque écran et à chaque version. Tout déplacement est annoncé. | Moyenne | [65][51] | Colle : mémoire musculaire (cf. Valorant). |
| 7 | Soigner d'abord le premier écran (tableau de bord, post-game) : il se juge en 17 à 50 ms et colore la crédibilité de tout le reste. | Forte | [7][8][11][14] | Colle. |

### B. Couleur et sens

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 8 | La couleur saturée porte un sens (victoire, défaite, gravité, état actif), jamais du décor. Un accent de marque, plus des couleurs sémantiques, avec de la place pour les couleurs de champion, de rôle ou d'équipe. | Forte | [62][86][64] | Colle : même code que Riot et que les broadcasts. |
| 9 | Jamais la couleur seule : glyphe, lettre ou mot pour chaque état. Jamais un état critique codé par une combinaison (or + gras + icône). | Forte | [1][109][112] | Colle : environ 1 homme sur 12 a un déficit de vision des couleurs. |
| 10 | Courbe d'écart de gold : remplissage divergent autour de 0, bleu (devant) contre orange (derrière) plutôt que vert et rouge. Ligne zéro nette. | Moyenne | [109][114] | Colle : lisible pour tous, code d'analyste. |
| 11 | Gravité = échelle ordonnée : une rampe de teinte plus un glyphe redondant, pas un feu tricolore seul. | Moyenne | [114][102] | Colle. |
| 12 | Au plus 3 à 4 couleurs par graphique, le reste en gris. Étiquettes directes plutôt que légende. Chaque palette testée en niveaux de gris. | Moyenne | [109] | Colle. |

### C. Typographie et chiffres

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 13 | Tous les nombres comparés en chiffres tabulaires, alignés à droite, décimales fixes par colonne, en-têtes alignés comme la colonne. Espace insécable entre valeur et unité (« 12 % », « 8,4 CS/min »). | Moyenne / Avis | [19][111] | Colle : la précision est le langage du tryhard. |
| 14 | L'énergie esport vient d'une police condensée pour les scores et les titres, plus une police de texte sobre. Pas du néon. | Moyenne (transfert déduit) | [86][87][88] | Colle : code broadcast LoL Esports. |
| 15 | Titres en casse normale. Pas d'eyebrow en capitales espacées, pas de mono sur chaque petit libellé. | Moyenne | [47][48] | Risque, trop mou : si tout devient sage, l'app perd son mordant. Garder la condensée grasse sur les chiffres clés. |
| 16 | En sombre, pas de petit texte : 14 px minimum pour l'interface. Le 13 px des tableaux denses seulement si le contraste APCA est vérifié. | Forte (pénalité) / Avis (seuil) | [56][60] | Colle : écran de jeu, pièce sombre, le soir. |
| 17 | Copy précise, voix active, verbes d'action (« Enregistrer les changements », pas « Valider »). Jargon LoL en anglais. | Avis | [47][132] | Colle : parler comme les joueurs. |

### D. Vitesse, mouvement et son

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 18 | Budgets : moins de 0,1 s pour un toggle (UI optimiste), moins de 1 s pour la navigation sans indicateur, squelette entre 1 et 10 s, barre déterminée à étapes au-delà, avec « partir et revenir ». | Forte / Moyenne | [41][43][55] | Colle : la lenteur du client LoL est l'exemple que les joueurs détestent. |
| 19 | La vitesse et la stabilité sont de la qualité visuelle : une UI riche qui rame paraît pire qu'une UI simple et rapide. | Forte | [68][69][83][75] | Colle. |
| 20 | Aucune animation sur les actions clavier et très fréquentes (onglets, filtres, ouverture de ligne). | Avis | [18][17] | Colle : les tryhards vont vite. |
| 21 | Durées : ~100 ms pour un retour, 150 à 250 ms pour un menu, 200 à 300 ms pour un panneau, 400 ms au plus pour un grand trajet. Sortie plus courte que l'entrée. Animer seulement transform et opacity, mouvement interruptible. | Moyenne / Avis | [20][18][19] | Colle. |
| 22 | Un seul moment signature orchestré (verdict de fin de game, promotion). Pas de fade-up par section, pas de hover animé sur chaque carte, pas de points qui pulsent. | Moyenne | [47][48][88] | Colle : un broadcast premium a un seul motif de motion. |
| 23 | Le mouvement signale un vrai changement (game importée, sync terminée). Jamais de boucle décorative dans un panneau latéral. | Forte | [4] | Colle. |
| 24 | `prefers-reduced-motion` respecté, plus un réglage dans l'app (sous Electron, l'OS n'est pas toujours réglé). | Forte (norme) | [21][19] | Colle. |
| 25 | Chargement : squelette après ~150 à 300 ms, visible au moins ~300 à 500 ms, même mise en page que le résultat. Un bouton en chargement garde son libellé. | Avis | [19][43] | Colle : rien ne saute. |
| 26 | Son coupé par défaut. Si un son existe, un seul son court pour les célébrations rares, jamais sur la navigation. | Moyenne | [22][23] | Colle : l'app tourne à côté du son du jeu. |
| 27 | La célébration va aux moments rares et mérités (promotion, objectif atteint, première review), jamais aux clics de routine. | Moyenne | [16][25] | Risque, trop gamifié : tout fêter fait jeu mobile et sape la compétence perçue. |

### E. Anti-slop

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 28 | Aucun dégradé violet ou indigo, aucun texte en dégradé, aucun lavis décoratif, aucune lueur. | Moyenne | [46][47] | Colle : le néon gamer est lui aussi un gabarit. |
| 29 | 4 à 6 couleurs nommées par thème, générées en LCH ou OKLCH à partir de base, accent et contraste. Pas de valeurs Tailwind par défaut. | Forte | [49][47] | Colle. |
| 30 | Pas de kit de cartes : pas de cartes identiques à ombre douce, pas de cartes dans des cartes, pas de bordure sur un côté, pas de filet fin plus grande ombre. | Moyenne | [48][47] | Colle. |
| 31 | Pas de rangée de tuiles « gros chiffre, petit libellé ». Pas de 01/02/03 hors séquence, pas de chaînes « A · B · C », pas de soupe de pastilles. | Moyenne / Avis | [47][48] | Colle. |
| 32 | Icônes rares et petites, seulement là où elles aident à reconnaître (rôle, champion, statut). Pas de fonds de tuile colorés. | Forte | [50][48] | Colle. |

### F. Outils pro et thème sombre

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 33 | Le chrome s'efface : barre latérale atténuée, onglets compacts, la donnée mène. | Forte | [50][51] | Risque, trop corporate : un gris façon Linear peut paraître froid. L'énergie doit rester dans les données et la typo. |
| 34 | La structure se sent, elle ne se dessine pas : retirer les séparateurs sans rôle, grouper par l'espace et l'alignement sur une grille stricte. | Forte | [50][49] | Colle. |
| 35 | Stabilité avant nouveauté : livrer la refonte derrière un flag avec comparaison ancien et nouveau, et la tester d'abord sur une cohorte volontaire (façon PBE). | Forte / Moyenne | [49][50][51][54][164][82][91] | Colle : les joueurs connaissent le PBE. |
| 36 | Jamais de texte blanc pur sur noir pur. Texte en niveaux (repère Material ≈ 87, 60 et 38 %). | Forte (éviter l'extrême) / Avis (valeurs) | [59][57][58] | Colle. |
| 37 | Élévation par une surface plus claire, pas par l'ombre. Accents plus clairs et moins saturés sur fond sombre. | Forte | [59][49] | Colle. |
| 38 | Contraste jugé en APCA en plus de WCAG 2.2 : texte courant Lc 75 minimum (90 visé), secondaire 60, désactivé 30, séparateurs 15. | Moyenne | [60] | Colle. |
| 39 | Échelle sémantique en pas (fond, états de composant, bordures, plein, texte), pour des états hover, pressé et focus systématiques. Hover et focus plus contrastés que le repos. `color-scheme: dark`, `theme-color`, couleurs explicites sur `<select>` (bug Windows). | Forte / Avis | [61][19] | Colle. |

### G. Graphiques, tableaux, dashboards

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 40 | Toute quantité comparée en position ou en longueur sur une base commune (barres triées, points, lignes). Pas de camembert, donut, jauge ni 3D. | Forte / Moyenne | [98][99][100] | Colle. |
| 41 | Chaque KPI a une comparaison : bullet graph ou paire de points (toi contre ton rang et ton rôle, toi contre tes 20 dernières games). | Moyenne | [102][100] | Colle : le tryhard veut se situer. |
| 42 | Tableau de bord = vue d'ensemble : quelques KPI avec sparkline et les 3 erreurs principales. Le reste à un clic (Mistake Lab, fiche de game). | Moyenne | [106][100][101] | Colle. |
| 43 | Structure verdict, puis décomposition nommée, puis moments annotés, puis tiroir « voir plus » pour le brut. | Forte (convergence) | [78][80][81][84][77] | Colle. |
| 44 | Vocabulaire de moments court et fixe, seuils publiés. Gravité selon l'impact (gold, objectifs, chance de victoire perdue), pas selon l'écart brut d'une stat. Les labels flatteurs restent rares. | Forte (modèle) / Avis (transposition) | [84][85] | Colle : colle au positionnement « explicable ». Risque, trop gamifié, si les « ! » sont distribués largement. |
| 45 | Afficher n partout. Atténuer les valeurs à petit échantillon. Montrer la plage habituelle (« ton CS@10 varie de 55 à 72 ») plutôt qu'une moyenne nue ou des barres d'intervalle de confiance. | Forte (lecture des intervalles) / Avis (seuil de 10 games) | [107][108] | Colle : un winrate sur 5 games ne veut rien dire, les joueurs le savent. |
| 46 | Tableaux : en-tête collant, colonne identifiant figée (champion, date), surlignage de ligne, tri sur chaque colonne numérique, filtre actif visible, choix de densité (compacte pour le staff). | Moyenne | [110][163] | Colle. |
| 47 | Vue coach : small multiples (le même graphique par joueur, axes partagés) et table de roster triable avec sparklines. | Avis / Moyenne | [106][100] | Colle : staff semi-pro. |
| 48 | Radar « empreinte » : axes en percentiles contre le même rang et le même rôle, ordre fixe, 5 à 8 axes, 2 polygones au plus, valeurs exactes à côté. Rien d'affiché avant 5 à 10 games. | Avis / Moyenne | [105][104][103][100][77] | Colle : les joueurs connaissent la forme GPI de Mobalytics. |
| 49 | Une carte de résumé par game, prête à capturer et partager (Discord, X, Reddit). | Moyenne | [79] | Colle. |

### H. Rétention

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 50 | La boucle s'accroche à la fin de la game (« game terminée, review prête »), pas à l'horloge. Les rappels push sont en opt-in, coupés par défaut. | Forte / Avis | [26][27] | Colle. |
| 51 | Objectif de session court (3 à 5 games ou reviews) affiché « n / N ». L'avance réelle est comptée et expliquée (« 2/5 : tes 2 dernières games suivaient cet objectif »). Jamais d'avance factice. | Forte | [29][30][31] | Colle. |
| 52 | Le résumé de session ouvre sur un progrès concret contre la base du joueur. Le revers vient ensuite, présenté comme le prochain objectif. | Moyenne-Forte | [31][28] | Risque, trop mou : si on enrobe les défaites, le tryhard ne fait plus confiance. Garder le chiffre exact. |
| 53 | Streaks hebdo qui comptent des actions de progrès (reviews, objectifs), pas des connexions. Un gel gratuit par semaine. Jamais de mise en avant d'une série cassée, remise à zéro discrète. | Forte | [33][26][32] | Risque, trop gamifié : la streak reste discrète, jamais au centre. |
| 54 | Un retour qui informe (deltas, maîtrise par compétence) plutôt que des badges de volume (« 100 games enregistrées »). | Forte (contestée) | [36] | Colle. |
| 55 | L'autonomie : Ascend suggère l'objectif, le joueur le choisit ou le modifie, et peut ignorer une suggestion sans pénalité. Le lien social passe par les outils d'équipe. | Forte | [28][35] | Colle. |
| 56 | Zéro dark pattern : pas de nag, pas de confirmshaming (« Non merci, j'aime rester hardstuck »), pas de fausse urgence, pas de réparation de streak payante ou contre une pub, pas d'inscription forcée. Se désabonner, exporter ou supprimer est aussi simple que s'inscrire. | Forte | [37][38][39][40][33] | Colle : base de joueurs sensible à la manipulation (avis). |
| 57 | États vides : l'état du système plus une action (« Enregistreur prêt. Joue une ranked, ta review arrivera ici. »). Jamais « aucune game » pendant un import. | Moyenne | [44] | Colle. |

### I. Riot

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 58 | Ne pas imiter Hextech ni le client Riot : pas de filigrane doré, pas d'icônes sosies, rien qui passe pour une surface officielle. | Forte (politique) | [93][94] | Colle : Ascend doit avoir sa propre identité. |
| 59 | Tout score est un score de performance de la game, jamais un rang, un MMR ou une prédiction de LP. Le dire à l'écran, comme chess.com pour la précision. | Forte (politique) | [93][117] | Colle. |
| 60 | Disclaimer Riot visible (pied de page, À propos, réglages desktop). Splash art en garniture (petit, recadré, derrière la donnée), assets Data Dragon seulement. Pas de pub dans le flux d'analyse. | Forte / Moyenne | [93][62][71] | Colle. |

### J. Site vitrine

| # | Règle | Preuve | Sources | Audience |
|---|---|---|---|---|
| 61 | Le premier écran dit ce qu'est Ascend et pour qui, en mots simples, sans compter sur le nom. | Forte | [119][118] | Colle. |
| 62 | CTA principal en haut et répété en bas : « Télécharger pour Windows — gratuit, v1.x, NN Mo » (vraies valeurs), configuration requise dessous, « Ouvrir la web app » en second. Sur téléphone : web app ou « envoyer le lien sur mon PC ». | Forte / Avis | [118][129][123][134] | Colle. |
| 63 | SmartScreen expliqué avant le clic : capture annotée (« Informations complémentaires » puis « Exécuter quand même »), pourquoi il apparaît, empreinte SHA-256, une ligne sur « pourquoi pas encore signé ». | Forte | [125] | Colle : public méfiant des exécutables. |
| 64 | Un bloc « Est-ce autorisé ? Est-ce un cheat ? », lié depuis le haut de page, plus une page dédiée : ce qui est lu (ton historique via l'API Riot, après la game), ce qui n'est jamais fait (pas d'info ennemie en direct, pas de lecture mémoire, pas d'automatisation), politique Riot citée et liée. | Forte | [96][97][93] | Colle : c'est la première peur d'un joueur ranked. |
| 65 | Preuves vérifiables : changelog daté (3 dernières versions, « mis à jour il y a N jours »), liens vers Discord, Reddit et YouTube, un vrai mainteneur avec contact. Pas de faux témoignages, pas de petit compteur. | Moyenne-Forte | [15][122][123][130] | Colle. |
| 66 | La vraie UI, pas d'illustration ni d'image de stock. Pas de carrousel automatique. Copy chiffrée et vérifiable dans une capture, sans « AI-powered » ni « grimpe garanti ». | Moyenne | [120][121][132] | Risque, trop corporate, si la page imite Linear. Garder le vocabulaire LoL et des captures de vraies games. |
| 67 | Budget de performance : LCP de 2,5 s au plus sur mobile, image hero pré-dimensionnée en AVIF ou WebP, pas de vidéo auto au-dessus de la ligne de flottaison, peu de JS, CLS proche de 0. Contraste vérifié, textes alternatifs, cibles de 24 px. | Forte / Moyenne | [126][127][133][134] | Colle. |

---

## 4. Ce que ça change pour la direction A

### 4.1 Ce que la recherche confirme

- **L'audit du § 1 de DIRECTION.md recoupe presque point par point les listes de défauts** [47][48] :

  | Motif de l'audit | Défaut correspondant dans les listes |
  |---|---|
  | A1, A8 | kit de cartes, cartes dans des cartes |
  | A2, A3 | capitales partout, eyebrows et 01/02/03 |
  | A4 | soupe de pastilles |
  | A5 | hero metric |
  | A7 | bordure sur un côté |
  | A10 | lueurs et dégradés |

  Les suppressions du § 5 vont dans le bon sens (preuve Moyenne, convergente).
- **Le geste signature unique (la ligne annotée)** applique « dépenser l'audace à un seul endroit » et « puiser dans le monde du sujet » [47]. Le modèle chess.com est l'analogue le plus solide trouvé pour une review « coup par coup » [84][116].
- **Le glyphe qui double toujours la couleur** (§ 2) applique la règle « jamais la couleur seule » [109][112].
- **Le § 3** retire JetBrains Mono de l'interface (le mono sur petits libellés est un défaut signalé [47]), garde une seule famille avec `tnum` et met les titres en casse normale. Tout cela est conforme [19][47].
- **Les §§ 4 et 5 sur l'élévation** (trois plans séparés par la valeur, une seule ombre pour menus et toasts, aucune lueur) correspondent à Material et Linear [59][49]. L'accent réservé à l'état actif correspond à la doctrine Riot sur la couleur saturée [62].
- **La densité** (listes et tableaux alignés, lignes de 36 px et 32 px en dense) va contre le défaut « mobile sur desktop » reproché au First Stand et au tableau des scores 2025 [90][70].
- **Le champion détouré comme seule image saturée** (discipline « mur de vignettes ») correspond à « splash art en garniture » [93][62].

### 4.2 Ce que la recherche ajoute (absent de DIRECTION.md)

1. **Un budget de mouvement.** DIRECTION.md n'en a pas. Proposition (§ 5, nouvelle rubrique « Mouvement ») :
   - instantané pour les onglets, filtres, raccourcis clavier et lignes du Mistake Lab ;
   - ~100 ms pour un retour, 150 à 250 ms pour un menu, 200 à 300 ms pour le panneau de détail ;
   - **un seul moment orchestré** : par exemple la courbe de partie qui se trace une fois au verdict post-game (avis) ;
   - `prefers-reduced-motion` plus un réglage dans l'app [18][20][21][22].
2. **Des budgets de réponse et d'états** (§ 6 des écrans) :
   - squelettes qui reprennent la mise en page de la courbe et du tableau ;
   - barre à étapes pour l'analyse (« timeline, puis détection 3/7 ») ;
   - chargement progressif du post-game : résumé, puis courbe, puis moments [41][43] ;
   - états vides qui disent l'état de l'enregistreur [44].
3. **APCA en plus de WCAG 2** dans `themes.txt`. Les contrastes du § 4 sont vérifiés en WCAG 2.2, et WCAG 2 surestime les paires sombres [60]. À vérifier en priorité : `text-low` de chaque thème (Lc 60 minimum s'il porte du contenu) et le texte des tableaux denses en 13 px (Lc 75 minimum).
4. **Des seuils publiés pour les glyphes.** Ce qui fait `??` plutôt que `?` doit être écrit et consultable, sur le modèle chess.com [84][85]. Il faut aussi trancher une catégorie « occasion manquée », distincte de l'erreur (chess.com a « Miss »). Exemples LoL : setup de dragon raté, mauvais timing de back. Il faut une option pour masquer les glyphes sur la courbe, et dire si le verdict rapide peut différer de l'analyse complète.
5. **Le n et les petits échantillons.** Afficher n à côté des taux, atténuer les cellules à faible n, montrer la plage habituelle sur les tendances [107][108].
6. **La rétention à l'écran.** Le § 6 met déjà la session en cours en tête du tableau de bord. Ajouter :
   - « n / N » avec l'avance réelle expliquée ;
   - le progrès d'abord, le revers en « prochain objectif » ;
   - une streak hebdo discrète avec gel gratuit, jamais de « série perdue » [29][30][33].
7. **Le son** : coupé par défaut, à écrire dans le § 5 [22][23].
8. **Le déploiement.** Livrer la refonte derrière un flag avec bascule ancien et nouveau, sur une cohorte volontaire d'abord. Annoncer dans le changelog tout chiffre qui change de place [49][51][65].
9. **La carte partageable** par game, construite à partir de la ligne annotée et de la courbe [79].
10. **La vue coach** en small multiples pour les stats d'équipe et le Lobby [106].
11. **Le site.** DIRECTION.md garde la direction du site. La recherche y ajoute :
    - le bloc SmartScreen avec capture, SHA-256 et « pourquoi pas signé » ;
    - le bloc « est-ce un cheat ? » ;
    - le CTA précis et le changelog daté [125][96][130].

    La signature payante (Artifact Signing, 9,99 $ par mois [125]) dépasse le plafond de 2 € de surcoût du projet, et la signature est reportée vers 300 utilisateurs (mémoire projet). Le site doit donc porter l'explication pour l'instant.

### 4.3 Ce que la recherche contredit ou nuance

- **Radar « Empreinte de performance » gardé (mise à jour du 29/11).** Aucune étude ne le valide. Les critiques (forme dépendante de l'ordre, aire trompeuse) sont cohérentes [103][104], et NN/g le déconseille [100]. Le garder seulement comme **empreinte d'identité**, avec les garde-fous de StatsBomb et de Mobalytics [105][77] :
  - axes en percentiles contre le même rang et le même rôle ;
  - ordre des axes fixé une fois pour toutes ;
  - 5 à 8 axes ;
  - 2 polygones au plus (toi contre la moyenne du rang, ou toi maintenant contre toi il y a 30 jours) ;
  - **valeurs exactes à côté** en barres de percentiles triées ;
  - rien avant 5 à 10 games.

  Les traits fins sans remplissage de la direction A réduisent probablement l'effet d'aire. C'est un avis : aucune source ne l'a testé. Le radar n'est jamais l'endroit où l'on lit une valeur.
- **Thème Noir (#000, text-hi #F2F2F2, accent #FFFFFF).** Le texte quasi blanc sur noir pur est proche du pire cas pour l'halation [57][59]. Le couple « fond noir + un seul accent vif » est aussi signalé comme un défaut « de bon goût » des modèles [47]. Nuances proposées :
  - garder le Noir en option, pas par défaut ;
  - descendre text-hi vers la plage #E0 à #E4 (une source propose #ccc à #e4e4e4 sur #000 : avis) ;
  - réserver l'accent blanc aux aplats (bouton principal, marque d'état actif), pas au petit texte ;
  - éviter les graisses fines sous 14 px.

  Monter le fond à #0B0B0B ou #111 ne règle rien : c'est aussi un défaut signalé [47]. Le fond seul ne fait pas slop, c'est l'ensemble « fond + néon + lueur ».
- **Couleurs de données (§ 4).** Victoire #74C27A contre défaite #F0705F, c'est la paire vert-rouge déconseillée si la luminosité est proche [109]. C'est acceptable parce que doublé d'un V ou d'un D, mais à tester en niveaux de gris. Pour le remplissage de la courbe de gold, préférer le bleu (#6C9BD2, déjà validé) contre l'orange (#EE9A55) au vert et rouge [109][114].
- **Lisibilité sombre aux petites tailles (§ 3).** Le 13/18 pour les tableaux denses tombe là où la pénalité du sombre grandit [56]. Le réserver aux chiffres tabulaires, en graisse 500, avec vérification APCA, et garder 14 px ailleurs.
- **Petites capitales (`smcp`) pour les en-têtes de colonnes.** Elles évitent les capitales espacées, mais restent un libellé au-dessus du contenu. Les limiter aux en-têtes de colonnes, jamais au-dessus d'un titre (avis, d'après [47][48]).
- **Le glyphe `·` (anodine).** Ne jamais utiliser le point médian comme séparateur ailleurs dans l'UI. D'une part pour garder son sens unique (unicité du pop-out [1]), d'autre part parce que les chaînes « A · B · C » sont un défaut signalé [47].
- **Thème Or (#D4A24C sur brun chaud).** Le neutre chaud colle à Linear 2026 [50]. Mais l'or sur sombre rappelle le Hextech : ce qui est interdit, c'est le style (cadres, filigranes), pas une couleur [93]. Garder l'or en aplat et en filet simple, sans bordure dorée ornée (avis).
- **Risque d'audience de la direction A.** Le monde « carnet d'échecs » peut paraître trop intellectuel ou trop mou pour un tryhard s'il ressemble à un livre. La recherche dit que l'énergie esport passe par la typo et un seul motif de motion [86][88]. Garder donc la condensée grasse sur les scores et les deltas, et les timers à la seconde. On peut emprunter à la direction B son seul bandeau de score de la dernière game, comme moment fort unique (avis). Le vocabulaire visible reste LoL (« game », pas « coup ») : la métaphore échecs vit dans la grammaire (glyphes, ligne), pas dans les mots.
- **Forme du genre.** Le § 2 garde la navigation et les contrôles standard. C'est la bonne décision [8]. La liste des games et les fiches champion doivent rester reconnaissables par un joueur d'op.gg.
- **Thème clair.** La recherche dit que le clair se lit mieux en vision normale [56]. Le public attend du sombre, donc pas de thème clair par défaut. En revanche, une variante « contraste élevé » obtenue par un réglage de contraste (approche Linear [49]) couvrirait les lecteurs gênés. C'est une option à proposer, pas une décision.

---

## 5. Skills tiers trouvés

**Rien n'a été téléchargé ni installé.** Les chiffres (étoiles, dernier push) viennent de l'API GitHub au 29/11/2026 et mesurent la portée, pas la qualité. Les dépôts à plus de 100 000 étoiles en quelques mois reflètent probablement le battage. **Vendoriser un skill demande l'accord du Chief et de l'utilisateur.** Aucun candidat n'a été relu en entier pour la qualité ou la sécurité : tessl.io publie des revues par skill à consulter avant [152].

Déjà présents dans Ascend : impeccable [139], frontend-design [135], ui-ux-pro-max [140], emil-design-eng et 4 skills d'animation [138], web-design-guidelines [136], dataviz, cro, copywriting et copy-editing [137].

| Skill | Lien | Ce qu'il ajoute | Recouvrement |
|---|---|---|---|
| Owl-Listener/designer-skills : `visual-critique`, `interaction-design` | [141] | Critique en 7 dimensions à partir d'une capture, avec liste de corrections priorisée ; onboarding, états, temps jusqu'à la première valeur. MIT, 3,5 k étoiles, actif. | Partiel avec impeccable (critique), mais découpé par dimension. |
| Nutlope/hallmark | [146] | `sloplint` : vérifie une page dans un vrai navigateur à 8 largeurs contre des défauts nommés ; mode audit seul ; vérifie qu'une refonte ne perd aucun lien ni champ. MIT. Demande puppeteer-core et Chrome. | Fort sur les règles (il cite impeccable, frontend-design, Emil), faible sur l'outil de lint. |
| wondelai/skills : `improve-retention`, `hooked-ux`, `microinteractions` | [143][144] | Diagnostic de rétention noté sur 10, chutes J1/J7/J30, limites éthiques explicites sur streaks et peur. MIT, actif. | Faible : le skill onboarding actuel est côté marketing. |
| gamedev-skills `game-ui-ux` ; omer-metin `game-ui-design` | [156][157] | UI de jeu (navigation au focus, flux d'écrans) ; seul cadrage « lisibilité compétitive esport » trouvé. | Aucun : c'est le vrai trou. Mais visé HUD en moteur, transfert partiel. |
| emilkowalski/skills : `choreograph`, `find-animation-opportunities`, `break-ui`, `animation-vocabulary`, `remove-animations` | [138] | Chorégraphie et retrait d'animations, même auteur que les 5 déjà vendorisés. MIT, actif. | Même famille, contenu nouveau. |
| RoleModel `laws-of-ux` | [151][152] | Revue et guidance sur les 21 lois de l'UX. Dépôt GitHub non confirmé par l'API. | Faible. |
| aref-vc/tufte-claude-skill | [153] | Couche de critique Tufte (data-ink, small multiples). MIT, 351 étoiles, dernier push 06/2026. | Partiel avec dataviz (qui a déjà les mécaniques). |
| Owl-Listener `dark-mode-design`, `/ui-design:color-palette` | [142][141] | Tokens sombres, couleurs de graphiques. Seul skill dark-mode issu d'un dépôt maintenu. | Partiel avec impeccable. |
| Leonxlnx/taste-skill | [145] | Direction artistique et vérification navigateur. MIT. SKILL.md non lu. | Recouvrement avec impeccable supposé, non vérifié. |
| simota `glance` ; openai/plugins `game-ui-frontend` ; Donchitos Claude-Code-Game-Studios | [159][158][160] | Lisibilité HUD « au pire moment d'action » ; HUD de jeux navigateur ; specs de HUD. | Faible, mais orientés jeu en moteur. |
| mckinsey/vizro `dashboard-design` ; d7mtg/dashboard-design | [154][155] | Méthode en 3 étapes (liée à Vizro/Plotly) ; principes de Few (0 étoile, un seul push). | Fort avec dataviz. Faible valeur. |
| MengTo/Skills ; bergside/awesome-design-skills | [148][150] | Styles visuels prêts à l'emploi, dont des dashboards sombres « à lueur retenue ». | Risque : ce sont justement des gabarits. |
| À écarter | [137][147][161][162][149] | Doublons CRO (coreyhaines, wondelai), interface-design (au point mort depuis 06/2026), impeccable-dark (abandonné), petits skills dark-mode, modern-web-guidance (plateforme web, pas visuel). | — |

**Liste courte classée** (valeur attendue pour la refonte) :
1. Owl-Listener `visual-critique` + `interaction-design` [141].
2. Nutlope/hallmark, surtout pour `sloplint` et `audit` [146].
3. wondelai `improve-retention` + `hooked-ux` + `microinteractions` [143][144].
4. gamedev-skills `game-ui-ux`, avec omer-metin `game-ui-design` en référence esport [156][157].
5. emilkowalski `choreograph`, `find-animation-opportunities`, `break-ui` [138].
6. RoleModel `laws-of-ux` [151].
7. aref-vc `tufte-claude-skill`, en couche de critique sur dataviz [153].
8. Owl-Listener `dark-mode-design` + `/ui-design:color-palette` [142].

Vendoriser des dossiers de skill un par un, plutôt que des marketplaces entières, garde le contexte léger et suit la règle du projet (vendoriser de vrais skills tiers). Aucun skill trouvé ne vise spécifiquement les apps compagnon esport (overlays de stats, review post-game).

---

## 6. Limites de la recherche

**Non vérifié dans cette session :**
- Raycast, Arc, TradingView et Grafana (aucun écrit de design lu) ; Apple HIG (sombre, mouvement, son) ;
- les pages officielles Material 3 (courbes et durées vues via des miroirs, qui se contredisent sur la courbe « emphasized ») ;
- le livre de Ware, Butterick, Munzner, Tufte (data-ink) ; les essais de Paco Coursey et Linear cités par Rauno ; le Kano model de NN/g ;
- le texte complet de l'annonce Riot de mai 2025 sur les overlays (vu via LoLNow et Overwolf) : la liste actuelle, surtout les timers de jungle, est à revérifier sur developer.riotgames.com ;
- aucun audit visuel en direct (captures, comptage de couleurs) d'op.gg, U.GG, League of Graphs, Blitz ou Aim Lab ; Blitz et Mobalytics ont bloqué les accès ; pas de sentiment Reddit fiable ;
- les PDF de Cleveland et McGill, Heer et Bostock et Few n'ont pas pu être lus : leurs chiffres exacts ne sont pas rapportés ;
- les pages Bloomberg (403) : les points cités viennent de résumés.

**Transferts déduits :** aucune étude ne porte sur une UI sombre, dense, esport ou de bureau. Les études de première impression datent de 2006 à 2013 et portent sur des sites web surtout clairs. Chaque transfert vers Ascend est une déduction. Rien n'a été testé sur les utilisateurs d'Ascend : l'aha moment, la cadence des streaks et le seuil de petit échantillon sont des hypothèses à mesurer.

**Chiffres faibles à ne pas citer :**
- « 53 % des visiteurs mobiles partent après 3 s » (Think with Google) : URL redirigée, invérifiable ;
- « 21 % de churn en moins » (étude de cas de portfolio) : sans source primaire ;
- Duolingo Streak Wager « J7 +14 % » et « J14 +3,3 % » : page non ouverte ;
- « 40 000 notes » attribuées à Reinecke 2013 : non soutenu par le résumé ;
- « 15,8:1 » de Material : non confirmé ;
- « 47 à 50 % d'astigmates » : sources militantes, non cliniques ;
- le tweet d'Adam Wathan sur `bg-indigo-500` : non lié ;
- « le squelette paraît plus rapide que le spinner » : seulement des blogs secondaires ;
- « 5 à 9 KPI par dashboard » : folklore non vérifié ;
- les chiffres de LibreUIUX ;
- l'attribution du case study Behance Worlds 2022 ;
- les chiffres Duolingo en général : A/B autodéclarés sans intervalles.

**À citer avec précaution :**
- le 46,1 % de Fogg (part des commentaires, étude de 2002) ;
- le 124 % de NN/g (étude de 1997) ;
- les 19 % de 1999 ;
- le « 1 homme sur 12 » (dépend de la population) ;
- le « ~4 éléments » (déduit de la mémoire de travail, pas d'une étude UI) ;
- les nombres d'étoiles GitHub (portée, pas qualité).

---

## 7. Sources

Type de preuve entre parenthèses. « via résumé » = connu par extrait de recherche, page non lue en entier.

**Perception, attention, première impression**
1. Perception in Visualization — Christopher G. Healey, NCSU (version revue : Healey & Enns 2012, IEEE TVCG). https://www.csc2.ncsu.edu/faculty/healey/PP/ (synthèse de recherche en perception)
2. Feature Integration Theory — Treisman & Gelade, Cognitive Psychology, 1980. https://doi.org/10.1016/0010-0285(80)90005-5 (article à comité, référence bibliographique)
3. Capacité de la mémoire de travail visuelle (~4 objets) — Luck & Vogel, Nature, 1997. https://doi.org/10.1038/36846 (article à comité, référence bibliographique)
4. Moticons: detection, distraction and task — Bartram, Ware & Calvert, IJHCS, 2003. https://ccom.unh.edu/publications/moticons-detection-distraction-and-task (article à comité)
5. Text Scanning Patterns: Eyetracking Evidence — Kara Pernice, NN/g, 2019. https://www.nngroup.com/articles/text-scanning-patterns-eyetracking/ (oculométrie, praticien)
6. Banner Blindness Revisited — Kara Pernice, NN/g, 2018. https://www.nngroup.com/articles/banner-blindness-old-and-new-findings/ (oculométrie, phénomène répliqué)
7. Attention web designers: You have 50 milliseconds to make a good first impression! — Lindgaard, Fernandes, Dudek & Brown, Behaviour & IT, 2006. https://doi.org/10.1080/01449290500330448 (article à comité)
8. The role of visual complexity and prototypicality regarding first impression of websites — Tuch, Presslaber, Stöcklin, Opwis & Bargas-Avila, IJHCS (Google Research), 2012. https://research.google/pubs/the-role-of-visual-complexity-and-prototypicality-regarding-first-impression-of-websites-working-towards-understanding-aesthetic-judgments/ (article à comité)
9. Prédire la première impression esthétique de 450 sites — Reinecke, Yeh, Miratrix, Mardiko, Zhao, Liu & Gajos, CHI, 2013. https://www.eecs.harvard.edu/~kgajos/papers/2013/reinecke13predicting.shtml (article à comité)
10. The Aesthetic-Usability Effect — Kate Moran, NN/g, 2024 (sur Kurosu & Kashimura 1995). https://www.nngroup.com/articles/aesthetic-usability-effect/ (synthèse praticien d'une étude classique)
11. What is beautiful is usable — Tractinsky, Katz & Ikar, Interacting with Computers, 2000. https://doi.org/10.1016/S0953-5438(00)00031-X (article à comité)
12. Is beautiful really usable? — Tuch, Roth, Hornbæk, Opwis & Bargas-Avila, Computers in Human Behavior, 2012. https://doi.org/10.1016/j.chb.2012.03.024 (article à comité, référence bibliographique)
13. Étude « usable is beautiful » — Monk & Lelos, Université de York, année non relevée. https://www-users.york.ac.uk/~am1/HOIT07MonkLelos.pdf (article de recherche)
14. How Do People Evaluate a Web Site's Credibility? — Fogg et al., Stanford / Consumer WebWatch, 2002. https://advocacy.consumerreports.org/research/how-do-people-evaluate-a-web-sites-credibility (étude large, 2 684 participants)
15. Stanford Web Credibility Guidelines — B. J. Fogg et al., Stanford, début des années 2000. https://credibility.stanford.edu/guidelines/index.html (guide issu de recherche)

**Plaisir, craft, mouvement, son**

16. A Theory of User Delight — Therese Fessenden, NN/g, 2017. https://www.nngroup.com/articles/theory-user-delight/ (synthèse praticien)
17. Invisible Details of Interaction Design — Rauno Freiberg, 2023. https://rauno.me/craft/interaction-design (avis de designer)
18. You don't need animations — Emil Kowalski, non daté. https://emilkowal.ski/ui/you-dont-need-animations (avis de designer)
19. Web Interface Guidelines — Vercel. https://vercel.com/design/guidelines (standard maison publié)
20. Executing UX Animations: Duration and Motion Characteristics — Page Laubheimer, NN/g, 2020. https://www.nngroup.com/articles/animation-duration/ (synthèse praticien)
21. Understanding SC 2.3.3 Animation from Interactions — W3C, WCAG 2.1. https://www.w3.org/WAI/WCAG21/Understanding/animation-from-interactions.html (norme)
22. Applying sound to UI — Google, Material Design 2. https://m2.material.io/design/sound/applying-sound-to-ui.html (guide de plateforme)
23. Sound — Microsoft, Windows UX guidelines. https://learn.microsoft.com/en-ie/Windows/Win32/uxguide/vis-sound (guide de plateforme)
24. Juicy haptic design: vibrotactile embellishments can improve… — Hicks et al., Waterloo Haptic Experience Lab, CHI 2021. https://uwaterloo.ca/haptic-experience-lab/projects/juicy-haptic-design-vibrotactile-embellishments-can-improve (recherche, via résumé)
25. How does juicy game feedback motivate? — Kao et al., 2024. https://core.ac.uk/download/492524999.pdf (article, via résumé)

**Rétention, habitudes, dark patterns, performance perçue**

26. Étude de formation des habitudes sur 84 jours — Lally, van Jaarsveld, Potts & Wardle, European Journal of Social Psychology, 2010 (blog UCL). https://blogs.ucl.ac.uk/bsh/2012/06/29 (article à comité, étude unique)
27. Fogg Behavior Model (B = MAP) — The Behavioral Scientist. https://www.thebehavioralscientist.com/?p=3058 (cadre, non testé)
28. The Motivational Pull of Video Games: A Self-Determination Theory Approach — Ryan, Rigby & Przybylski, Motivation and Emotion, 2006. https://link.springer.com/content/pdf/10.1007%2Fs11031-006-9051-8.pdf (article à comité, 4 études)
29. The Goal-Gradient Hypothesis Resurrected — Kivetz, Urminsky & Zheng, Journal of Marketing Research, 2006. https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf (article à comité)
30. The Endowed Progress Effect — Nunes & Drèze, Journal of Consumer Research, 2006. https://ideas.repec.org/a/oup/jconrs/v32y2006i4p504-512.html (expérience terrain)
31. The Power of Small Wins — Amabile & Kramer, HBR, 2011. https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity (étude par journaux, 238 personnes)
32. How the Duolingo streak builds habit — Duolingo, 2022. https://blog.duolingo.com/how-duolingo-streak-builds-habit (données d'entreprise, A/B autodéclarés)
33. On or Off Track: How (Broken) Streaks Affect Consumer Decisions — Silverman & Barasch, Journal of Consumer Research, 2023 (CU Boulder). https://www.colorado.edu/business/news/2023/04/20/research-streaks-marketing-tech-barasch (article à comité, 7 études)
34. Does Gamification Work? A Literature Review of Empirical Studies — Hamari, Koivisto & Sarsa, HICSS, 2014. https://research.aalto.fi/fi/publications/does-gamification-work-a-literature-review-of-empirical-studies-o/ (revue de littérature)
35. The Gamification of Learning: a Meta-analysis — Sailer & Homner, Educational Psychology Review, 2020. https://link.springer.com/article/10.1007/s10648-019-09498-w (méta-analyse, réserves sur la puissance)
36. Méta-analyse de 128 expériences sur les récompenses et la motivation intrinsèque — Deci, Koestner & Ryan, Psychological Bulletin, 1999. https://pubmed.ncbi.nlm.nih.gov/10589297/ (méta-analyse, contestée)
37. The Dark (Patterns) Side of UX Design — Gray, Kou, Battles, Hoggatt & Toombs, CHI, 2018. https://par.nsf.gov/servlets/purl/10057203 (article à comité, qualitatif)
38. Dark Patterns at Scale — Mathur et al., CSCW, 2019. https://arxiv.org/abs/1907.07032v2 (article à comité, analyse de ~11 000 sites)
39. Bringing Dark Patterns to Light — FTC, 2022. https://www.ftc.gov/system/files/ftc_gov/pdf/P214800%20Dark%20Patterns%20Report%209.14.2022%20-%20FINAL.pdf (rapport de régulateur)
40. Digital Services Act, article 25 — Union européenne, Règlement 2022/2065 (Springlex). https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-25/ (loi)
41. 3 Response-Time Limits — Jakob Nielsen, NN/g. https://www.nngroup.com/videos/3-response-time-limits-interaction-design/ (principe établi)
42. Doherty Threshold — Laws of UX (sur Doherty & Thadani, IBM, 1982). https://lawsofux.com/doherty-threshold/ (étude industrielle ancienne, via secondaire)
43. Skeleton screens — NN/g. https://nngroup.com/articles/skeleton-screens/ (praticien)
44. Empty state interface design — NN/g. https://nngroup.com/articles/empty-state-interface-design (praticien)
45. What is a good activation rate — Lenny's Newsletter. https://www.lennysnewsletter.com/p/what-is-a-good-activation-rate (enquête praticien, 500+ produits)

**IA slop, outils pro, thèmes sombres**

46. Why AI-generated UIs are all the same color (and the data to prove it) — kenimo49, dev.to. https://dev.to/kenimo49/why-ai-generated-uis-are-all-the-same-color-and-the-data-to-prove-it-12oe (avis avec données, échantillon non précisé)
47. frontend-design SKILL.md — Anthropic, anthropics/skills. https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md (document de l'éditeur sur les défauts de son modèle ; règles = avis)
48. Impeccable — pbakaus. https://impeccable.style (détecteur curaté, pas de la recherche)
49. How we redesigned the Linear UI — Linear, 2024. https://linear.app/now/how-we-redesigned-the-linear-ui (source primaire)
50. Behind the latest design refresh — Linear, 2026 (changelog du 12/03/2026). https://linear.app/now/behind-the-latest-design-refresh (source primaire)
51. Behind our redesign: UI3 — Figma. https://www.figma.com/blog/behind-our-redesign-ui3/ (source primaire)
52. Geist introduction — Vercel. https://vercel.com/geist/introduction (source primaire, peu argumentée)
53. How Bloomberg Terminal UX designers conceal complexity — Bloomberg. https://www.bloomberg.com/company/stories/how-bloomberg-terminal-ux-designers-conceal-complexity (source primaire, via résumé, page en 403)
54. Relaunching Launchpad: disguising a UX revolution within an evolution — Bloomberg UX, 2017. https://www.bloomberg.com/ux/2017/11/10/relaunching-launchpad-disguising-ux-revolution-within-evolution/ (source primaire, via résumé)
55. UI density — Matt Ström-Awn. https://mattstromawn.com/writing/ui-density/ (essai argumenté)
56. Dark mode vs. light mode — NN/g. https://www.nngroup.com/articles/dark-mode/ (synthèse d'études à comité)
57. Accessibility for people with astigmatism — Level Access. https://www.levelaccess.com/blog/accessibility-for-people-with-astigmatism/ (source militante ou industrielle)
58. How to design delightful dark themes — Superhuman. https://blog.superhuman.com/how-to-design-delightful-dark-themes-7b3da644ff1f (praticien)
59. Design a dark theme with Material — Google (codelab ; voir aussi m2.material.io/design/color/dark-theme). https://codelabs.developers.google.com/codelabs/design-material-darktheme/ (guide de plateforme)
60. APCA in a Nutshell — Myndex. https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html (documentation d'auteur, brouillon WCAG 3)
61. Understanding the scale — Radix Colors. https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale (source primaire, garanties explicites)

**UI de jeu, esport, outils de stats**

62. Clarity in League — Riot Games, 2021. https://www.leagueoflegends.com/en-gb/news/dev/clarity-in-league/ (source primaire)
63. VALORANT Shaders and Gameplay Clarity — Riot Tech. https://technology.riotgames.com/node/110 (source primaire)
64. Preview the future of VALORANT's interface — Riot Games, 2022. https://playvalorant.com/en-us/news/game-updates/preview-the-future-of-valorant-s-interface/ (source primaire)
65. Valorant community disappointed with recent UI changes — Sportskeeda. https://www.sportskeeda.com/valorant/valorant-community-disappointed-recent-ui-changes-affect-agent-utility-lineups-sova-viper (presse, sentiment des joueurs)
66. Design for working memory (travaux de Celia Hodent) — IxDF. https://ixdf.org/literature/article/design-for-working-memory-players-will-remember-what-matters (résumé secondaire)
67. Game UI Database relaunches — Game Developer, 2024. https://gamedeveloper.com/design/game-ui-database-relaunches-with-new-features-video-support-and-over-55-000-screenshots (presse, fait sur une ressource)
68. Client Cleanup: Progress, Setbacks & Discoveries — Riot Games. https://leagueoflegends.com/en-gb/news/dev/client-cleanup-progress-setbacks-discoveries (source primaire)
69. League of Legends' maligned client is getting a revamp — PC Gamer. https://pcgamer.com/league-of-legends-maligned-client-is-getting-a-revamp (presse)
70. League players split over redesigned scoreboard — page miroir, 2025. https://emyyifi.pages.dev/posts/league-players-split-over-redesigned-scoreboard-it-looks-like-a-mobile-game (faible : miroir, sentiment)
71. OP.GG Ad-free LoL usage guide — OP.GG. https://help.op.gg/hc/en-us/articles/31090494423961-OP-GG-Ad-free-LoL-usage-guide-Web (source primaire)
72. op-gg-client-ad-patch — ecosyste.ms. https://awesome.ecosyste.ms/projects/github.com%2Flv-max%2Fop-gg-client-ad-patch (sentiment des utilisateurs)
73. Blitz.gg overlay review — WomboCombo, 2025. https://www.wombocombo.gg/blog/game-analytics/blitz-gg-overlay-review (critique)
74. Hexgate vs Blitz vs Mobalytics — Hexgate. https://hexgate.pages.dev/blog/hexgate-vs-blitz-vs-mobalytics/ (concurrent, biaisé)
75. Best overlay apps for League of Legends — 1v9.gg. https://1v9.gg/blog/league-of-legends-lol-best-overlay-apps (critique)
76. All you need to know about Porofessor.gg — WeCoach. https://wecoach.gg/blog/article/all-you-need-to-know-about-porofessorgg-a-complete-guide (guide tiers)
77. GPI — Mobalytics. https://mobalytics.gg/gpi/ (source primaire, description)
78. Leetify's 2024 roadmap — Leetify, 2024 (voir aussi le lancement LoL de janvier 2025). https://leetify.com/blog/leetifys-2024-roadmap (source primaire)
79. Our new home page: a place to celebrate accomplishments — Leetify. https://leetify.com/blog/our-new-home-page-a-place-to-celebrate-accomplishments (source primaire)
80. Exemple de décomposition de note — Leetify. https://leetify.com/app/match-details/7d1276ec-6404-48be-99f6-760e0d531565/rating-breakdown (produit observé)
81. CS2 site update — tracker.gg, 2023. https://tracker.gg/cs2/articles/cs2-site-update-24-11-2023 (source primaire)
82. FACEIT CS2 Advanced Stats — FACEIT. https://support.faceit.com/hc/en-us/articles/19309126922140-FACEIT-CS2-Advanced-Stats (source primaire)
83. FACEIT 2.0 unveils massive overhaul — Hotspawn. https://www.hotspawn.com/counter-strike/news/faceit-2-0-unveils-massive-overhaul (presse)
84. How are moves classified? — chess.com. https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc (source primaire)
85. New classification system in Game Review — chess.com. https://www.chess.com/announcements/view/new-classification-system-in-game-review (source primaire)
86. The New Company's identity system for LoL Esports — The Brand Identity, 2021. https://the-brandidentity.com/project/the-new-companys-energetic-identity-system-for-lol-esports-avoids-typical-fantasy-gaming-tropes (presse design, étude de cas)
87. DesignStudio and Riot Games rebrand of the LEC — Creative Boom, 2019. https://www.creativeboom.com/work/designstudio-and-riot-games-rebrand-of-the-league-of-legends-european-championship/ (presse design)
88. MSI 24 — Studio Dumbar / DEPT, 2024. https://studiodumbar.com/work/msi-24 (étude de cas de l'agence)
89. Tendril ramps up Riot Worlds 2022 with branding toolkit — Stash Media, 2022. https://www.stashmedia.tv/tendril-ramps-up-riot-worlds-2022-with-branding-toolkit/ (presse design)
90. First Stand's controversial new overlay — esports.net, 2025. https://www.esports.net/news/lol/first-stands-controversial-new-overlay/ (presse)
91. Day 2 of First Stand brings HUD improvements — Sheep Esports, 2025. https://www.sheepesports.com/articles/lol-day-2-of-first-stand-brings-hud-improvements/en (presse)
92. Summer Broadcast Updates: The HUD — LoL Esports, 2025. https://lolesports.com/news/summer-broadcast-updates-the-hud (source primaire, via résumé)

**Politiques Riot**

93. Developer Policies — General — Riot Games, mise à jour du 11/03/2025. https://developer.riotgames.com/policies/general (politique officielle)
94. Riot cracks down on overlays in League of Legends — LoLNow, 2025. https://lolnow.gg/riot-cracks-down-on-overlays-in-league-of-legends-a-long-overdue-clean-up/ (résumé secondaire d'une annonce Riot)
95. Legal Jibber Jabber — Riot Games. https://riotgames.com/legal-jibber-jabber (politique officielle)
96. League of Legends developer docs (game integrity) — Riot Games. https://developer.riotgames.com/docs/lol (politique officielle)
97. Third Party Applications — Riot Games, support joueurs. https://support-leagueoflegends.riotgames.com/hc/en-us/articles/225266848 (source officielle)

**Dataviz, dashboards, tableaux, couleur**

98. Expériences de perception graphique — Cleveland & McGill, JASA, 1984. https://doi.org/10.1080/01621459.1984.10478080 (expérience à comité, non lue)
99. Réplication de Cleveland & McGill sur Mechanical Turk — Heer & Bostock, CHI, 2010. https://doi.org/10.1145/1753326.1753357 (réplication à comité)
100. Dashboards: Preattentive Processing — NN/g. https://www.nngroup.com/articles/dashboards-preattentive/ (praticien appuyé sur de la recherche)
101. Sparkline — Wikipedia (sur Tufte, 2006). https://en.wikipedia.org/wiki/Sparkline (encyclopédie)
102. Bullet graph — Wikipedia (sur Stephen Few). https://en.wikipedia.org/wiki/Bullet_graph (encyclopédie)
103. A critique of radar charts — Scott Logic, 2011. https://blog.scottlogic.com/2011/09/23/a-critique-of-radar-charts (avis d'expert, via résumé)
104. Create online radar / spider charts — Flourish. https://flourish.studio/blog/create-online-radar-spider-charts/ (avis d'éditeur, via résumé)
105. Revisiting Radars — StatsBomb (Ted Knutson). https://blogarchive.statsbomb.com/articles/soccer/revisiting-radars/ (pratique de l'industrie, via résumé)
106. Visual Information-Seeking Mantra — Ben Shneiderman, IEEE Symposium on Visual Languages, 1996. https://webspace.science.uu.nl/~telea001/uploads/VACourse/Shneiderman96.pdf (heuristique influente)
107. Visualizing inferential uncertainty — Hofman, Goldstein & Hullman, CHI, 2020. https://www.hullmanlab.northwestern.edu/paper/2020/02/01/visualizing-inferential-uncertainty.html (expérience à comité)
108. Hypothetical Outcome Plots — Hullman, Resnick & Adar, PLOS ONE, 2015. https://pmc.ncbi.nlm.nih.gov/articles/PMC4646698 (expérience à comité, via résumé)
109. Colorblindness, part 2 — Lisa Charlotte Muth, Datawrapper. https://www.datawrapper.de/blog/colorblindness-part2 (praticien)
110. Data tables — NN/g. https://www.nngroup.com/articles/data-tables/ (praticien)
111. Design better data tables — Matt Ström. https://mattstromawn.com/writing/tables/ (praticien, via résumé)
112. Color blindness — National Eye Institute. https://www.nei.nih.gov/eye-health-information/eye-conditions-and-diseases/color-blindness (source de santé publique)
113. Méta-analyse de prévalence des déficiences rouge-vert — JOSA A, 2012 (PubMed 22472762). https://pubmed.ncbi.nlm.nih.gov/22472762/ (méta-analyse, via résumé)
114. Color palettes (data visualization) — IBM Carbon. https://carbondesignsystem.com/data-visualization/color-palettes/ (design system)
115. Dark mode for embedded visualizations — Datawrapper. https://www.datawrapper.de/blog/dark-mode-for-embedded-visualizations (praticien, via résumé)
116. Game Review — chess.com, support. https://support.chess.com/en/articles/8584089 (source primaire, via résumé)
117. How are accuracies determined? — chess.com, support. https://support.chess.com/en/articles/8572705-how-are-accuracies-determined (source primaire, via résumé)

**Site vitrine, confiance, conversion**

118. Scrolling and Attention — NN/g, 2018. https://www.nngroup.com/articles/scrolling-and-attention/ (oculométrie, 120 participants)
119. Homepage design principles — NN/g. https://nngroup.com/articles/homepage-design-principles/ (guide de longue date)
120. Photos as Web Content — NN/g, 2010. https://www.nngroup.com/articles/photos-as-web-content/ (oculométrie, ancienne)
121. Carousels on websites and mobile apps — NN/g (vidéo ; voir aussi Baymard). https://www.nngroup.com/videos/carousels-websites-mobile-apps/ (praticien)
122. Social proof in UX — NN/g. https://www.nngroup.com/articles/social-proof-ux/ (praticien)
123. Trustworthy Design — NN/g, 2016. https://www.nngroup.com/articles/trustworthy-design/ (résultat NN/g répété de 1999 à 2016)
124. Communicating Trustworthiness — NN/g (étude de 1999). https://www.nngroup.com/articles/communicating-trustworthiness/ (étude ancienne)
125. SmartScreen reputation — Microsoft Learn, 2026. https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation (documentation officielle)
126. Vodafone case study (Core Web Vitals) — web.dev. https://web.dev/case-studies/vodafone (A/B contrôlé)
127. The business impact of Core Web Vitals — web.dev. https://web.dev/case-studies/vitals-business-impact (études de cas d'éditeur, avant/après)
128. Milliseconds Make Millions — Deloitte (commandé par Google). https://www.deloitte.com/ie/en/services/consulting/research/milliseconds-make-millions.html (sponsorisé, corrélationnel)
129. raycast.com — Raycast, observé en novembre 2026. https://www.raycast.com/ (exemple observé)
130. linear.app — Linear, observé en novembre 2026. https://linear.app/ (exemple observé)
131. porofessor.gg — Porofessor, observé. https://www.porofessor.gg/ (exemple observé)
132. Concise, SCANNABLE, and Objective: How to Write for the Web — NN/g, 1997. https://www.nngroup.com/articles/concise-scannable-and-objective-how-to-write-for-the-web/ (étude ancienne, fondatrice)
133. The WebAIM Million — WebAIM, 2026. https://webaim.org/projects/million/ (analyse automatisée d'un million de pages)
134. Understanding SC 2.5.8 Target Size (Minimum) — W3C, WCAG 2.2. https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html (norme)

**Skills tiers (dépôts et registres, 29/11/2026)**

135. anthropics/skills — Anthropic. https://github.com/anthropics/skills (dépôt officiel)
136. vercel-labs/agent-skills — Vercel. https://github.com/vercel-labs/agent-skills (dépôt d'éditeur)
137. coreyhaines31/marketingskills — Corey Haines. https://github.com/coreyhaines31/marketingskills (dépôt, MIT)
138. emilkowalski/skills — Emil Kowalski. https://github.com/emilkowalski/skills (dépôt, MIT)
139. pbakaus/impeccable — pbakaus. https://github.com/pbakaus/impeccable (dépôt)
140. nextlevelbuilder/ui-ux-pro-max-skill — nextlevelbuilder. https://github.com/nextlevelbuilder/ui-ux-pro-max-skill (dépôt)
141. Owl-Listener/designer-skills — MC Dean. https://github.com/Owl-Listener/designer-skills (dépôt, MIT)
142. dark-mode-design — Owl-Listener, skills.sh. https://www.skills.sh/owl-listener/designer-skills/dark-mode-design (registre)
143. wondelai/skills — wondelai. https://github.com/wondelai/skills (dépôt, MIT)
144. improve-retention SKILL.md — wondelai. https://github.com/wondelai/skills/blob/main/improve-retention/SKILL.md (fichier de skill)
145. Leonxlnx/taste-skill — Leonxlnx. https://github.com/Leonxlnx/taste-skill (dépôt, MIT, non lu)
146. Nutlope/hallmark — Together AI. https://github.com/Nutlope/hallmark (dépôt, MIT)
147. Dammyjay93/interface-design — Dammyjay93. https://github.com/Dammyjay93/interface-design (dépôt, MIT, au point mort)
148. MengTo/Skills — Meng To. https://github.com/MengTo/Skills (dépôt, MIT)
149. GoogleChrome/modern-web-guidance — Google Chrome. https://github.com/GoogleChrome/modern-web-guidance (dépôt, Apache-2.0)
150. bergside/awesome-design-skills — bergside. https://github.com/bergside/awesome-design-skills (liste, MIT)
151. laws-of-ux — RoleModel, skills.sh. https://skills.sh/rolemodel/rolemodel-skills/laws-of-ux (registre ; dépôt GitHub non confirmé)
152. laws-of-ux review — tessl.io. https://tessl.io/registry/skills/github/RoleModel/rolemodel-skills/laws-of-ux/review (revue de registre)
153. aref-vc/tufte-claude-skill — aref-vc. https://github.com/aref-vc/tufte-claude-skill (dépôt, MIT)
154. mckinsey/vizro (dashboard-design) — McKinsey. https://github.com/mckinsey/vizro (dépôt, Apache-2.0)
155. d7mtg/dashboard-design — d7mtg. https://github.com/d7mtg/dashboard-design (dépôt, 0 étoile)
156. gamedev-skills/awesome-gamedev-agent-skills (game-ui-ux) — gamedev-skills. https://github.com/gamedev-skills/awesome-gamedev-agent-skills (dépôt, Apache-2.0)
157. game-ui-design — omer-metin, skills-for-antigravity (claudeskills.info). https://claudeskills.info/skills/omer-metin/skills-for-antigravity/game-ui-design/ (registre, Apache-2.0)
158. game-ui-frontend — openai/plugins (tessl). https://tessl.io/registry/skills/github/openai/plugins/game-ui-frontend (registre)
159. glance SKILL.md — simota/agent-skills. https://raw.githubusercontent.com/simota/agent-skills/main/glance/SKILL.md (fichier de skill, MIT)
160. ux-design — Donchitos/Claude-Code-Game-Studios (skills.sh). https://skills.sh/donchitos/claude-code-game-studios/ux-design (registre, MIT)
161. mendelgold220/impeccable-dark — mendelgold220. https://github.com/mendelgold220/impeccable-dark (dépôt abandonné)
162. ArnavPuri/designskills — Arnav Puri. https://github.com/ArnavPuri/designskills (dépôt, 21 étoiles)

**Compléments**

163. The ultimate guide to designing data tables — Design with Figma, Medium. https://medium.com/design-with-figma/the-ultimate-guide-to-designing-data-tables-7db29713a85a (praticien, via résumé)
164. Red post collection: HUD update to PBE — Surrender@20, 2015. https://surrenderat20.net/2015/06/red-post-collection-hud-update-to-pbe.html?m=0 (compilation de messages officiels)
165. How Riot's Summoner's Rift update is improving clarity in League of Legends — PCGamesN, 2015. https://www.pcgamesn.com/how-riots-summoners-rift-update-is-improving-clarity-in-league-of-legends (presse)
