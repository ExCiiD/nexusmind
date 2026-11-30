# Conclusion croisée de la recherche UI/UX : ce qu'on retient pour la refonte d'Ascend

29/11/2026, session de croisement (Claude). Rien n'a été codé ni commité.

**Entrées.** Deux rapports écrits à partir du même brief :
- `docs/design/RECHERCHE_UIUX.md`, le rapport de Claude : 67 règles, sources [1] à [165]. Il est noté **C** ici, et ses sources **C[n]**.
- `docs/design/RECHERCHE_UIUX_GEMINI.md`, le rapport de Gemini (Antigravity) : 10 axes, environ 40 règles. Il est noté **G** ici, et ses règles **G 1.1**, **G 2.3**, etc.

**Contexte lu** : `docs/design/refonte-ui/DIRECTION.md`, les lignes du 29/11 de `docs/DECISIONS.md`, et les trois revues UI/UX du 29/11 (app, site et web app, lecteur et tryouts).

**Le but** : rendre Ascend plus beau, plus sérieux, plus pro, avec « une autre dimension », sans faire fuir les joueurs qui veulent tryhard et progresser, et donner envie de revenir dans l'app pour son allure.

**Niveaux de preuve** (les mêmes que C) :
- **Forte** : recherche à comité de lecture, résultat répliqué, norme, politique officielle, source primaire de l'éditeur ;
- **Moyenne** : praticiens reconnus, guides de plateforme, études d'entreprise ;
- **Avis** : essai de designer, déduction, source unique.

Les niveaux de G ont été **recalés** sur cette échelle quand sa source ne tenait pas (voir § 3).

---

## 1. En bref

Les deux rapports disent la même chose sur l'essentiel, et c'est le signal le plus fort de ce travail :
- on retire le décor (cartes en série, lueurs, violet, capitales, pastilles) ;
- on garde **un seul signal fort par écran**, et la couleur porte un sens ;
- la ligne annotée et ses glyphes deviennent **l'objet qui n'appartient qu'à Ascend** ;
- on gagne en densité, avec des listes et des tableaux plutôt que des boîtes ;
- **la vitesse fait partie de la beauté** ;
- les joueurs restent parce qu'ils se voient progresser, pas parce qu'on les piège.

Ils divergent sur six points, tous tranchés au § 4 :
1. les filets fins ;
2. une police mono en binôme ;
3. les capitales sur les étiquettes ;
4. le son ;
5. le thème par défaut ;
6. le reflet de bord supérieur.

**Ce que le tryhard doit sentir** : un **instrument de précision**, pas un SaaS et pas un overlay RGB. L'énergie vient :
- de la condensée grasse sur les scores ;
- des chiffres exacts, alignés, à la seconde ;
- des verdicts francs et expliqués ;
- d'un seul moment fort par écran.

### Les 10 règles finales qui comptent le plus

1. **Un seul signal fort par écran ; le poids visuel suit le coût réel dans la game.** Les 1 ou 2 erreurs qui ont coûté la partie pèsent plus que les 30 stats secondaires. *Forte, les deux rapports.*
2. **La couleur porte un sens et n'est jamais seule.** Chaque gravité a son glyphe `??` `?` `?!` `·` `!` ; sur la timeline, la hauteur du repère double aussi la gravité. *Forte, les deux rapports.*
3. **La ligne annotée est l'objet signature et se retrouve partout** : Revue, Labo d'erreurs, tableau de bord, et en mini-frise dans chaque ligne de l'historique. *Moyenne, les deux rapports.*
4. **Un écran d'analyse suit toujours le même ordre** : un verdict, puis le détail nommé, puis les moments annotés, puis les données brutes à la demande. **Chaque chiffre mène à la preuve vidéo.** *Forte pour la structure, Avis pour le lien vidéo.*
5. **La précision donne l'énergie, pas le néon.**
   - Sofia Sans Condensed grasse sur les scores et les titres, en casse normale.
   - Chiffres tabulaires partout.
   - Chaque KPI a une valeur exacte, une fenêtre et une référence.
   - Pas de mono, pas d'étiquettes en capitales.
   *Moyenne, les deux rapports (G sur-dose un point, voir § 4).*
6. **Une densité de poste de travail, dans la forme connue du genre.** Des listes et des tableaux alignés, pas de kit de cartes. On réduit la complexité par le groupement, jamais en retirant des données. *Forte, les deux rapports.*
7. **La vitesse est une qualité visuelle.**
   - Moins de 100 ms pour une action locale.
   - Des étapes visibles pour l'analyse.
   - Aucune animation sur une action au clavier.
   - Un seul moment orchestré.
   *Forte pour les seuils, Moyenne pour le reste ; les deux rapports.*
8. **Quatre sombres construits ensemble.**
   - Mêmes luminosités perçues en OKLCH.
   - Jamais de blanc pur sur noir pur.
   - Élévation par la valeur de la surface.
   - Accent séparé des couleurs de gravité.
   - Contraste vérifié en APCA en plus de WCAG 2.2.
   *Forte ou Moyenne ; les deux rapports.*
9. **La rétention vient de la compétence.**
   - Une boucle courte après la game, avec les 3 moments.
   - Des objectifs « n / N ».
   - Des séries hebdomadaires discrètes.
   - Aucun faux XP, aucun dark pattern.
   *Forte ; les deux rapports.*
10. **Le site montre la vraie ligne annotée en haut et répond aux peurs du joueur par des faits vérifiables** : est-ce un cheat, la règle Riot, SmartScreen, le coût en FPS. *Forte ou Moyenne ; les deux rapports, la forme de C.*

---

## 2. Comparaison règle par règle

### 2.1 Là où les deux rapports sont d'accord (le signal le plus fort)

| Sujet | C | G | Ce qu'on retient |
|---|---|---|---|
| Un seul point focal, poids selon l'importance | 1, 2 | 1.1, 1.2 | Accord. G ajoute un ordre explicite #1, #2, #3 par écran, utile pour les maquettes. |
| Jamais la couleur seule, glyphe redondant | 9, 11 | 1.3 | Accord. G ajoute la **hauteur du repère** sur la timeline (`??` haut, `·` bas), à prendre. |
| Pas d'animation de fond en boucle | 22, 23 | 1.4 | Accord. Le seul mouvement permanent toléré est l'indicateur d'enregistrement. |
| Premier écran jugé en 50 ms | 7 | 1.5 | Accord. On abandonne le « r ≈ 0,90 » de G, invérifiable (§ 3). |
| Seuils 0,1 s / 1 s / 10 s, étapes pour l'analyse | 18 | 2.2 | Accord. |
| Objectifs courts, progression visible, pas de streak punitive | 51, 53 | 2.3 | Accord. Les deux préfèrent l'hebdomadaire au quotidien. |
| États vides utiles | 57 | 2.4 | Accord sur le principe. G va plus loin (partie de démo), voir § 2.2. |
| Plaisir profond avant plaisir de surface | 27 | § 3, constat 1 | Accord, même source NN/g (vérifiée). |
| Animations courtes et interruptibles, rien au clavier | 20, 21 | 3.1 | Accord sur les durées : 150 à 250 ms pour un menu, 200 à 300 ms pour un panneau. G donne en plus `scale(0.97)` au clic, un popover qui part de son bouton (`scale(0.95)`, pas `0`) et l'info-bulle sans délai au survol suivant. Ces détails sont vérifiés chez Emil Kowalski. |
| Chiffres tabulaires partout | 13 | 3.2 | Accord. |
| Interdire la panoplie slop (violet, lueurs, texte en dégradé, pilules d'icônes) | 28, 30, 31, 32 | 4.1 | Accord. G ajoute les rayons nets de 4 à 8 px, compatibles avec les 6 et 4 px de DIRECTION. |
| Pas de « propulsé par l'IA », un vocabulaire de joueur | 17, 66 | 4.4 | Accord. |
| Le chrome s'efface, la donnée et les visuels LoL mènent | 33 | 5.3 | Accord. |
| Densité de poste de travail | 34, 46 | 5.1 | Accord sur la densité ; désaccord sur les filets (§ 4). |
| Codes du broadcast esport (condensée, comparaisons, chiffres alignés) sans ses effets TV | 14 | 6.1 | Accord. |
| Ne pas réinventer les codes LoL (rôles, côtés, icônes) | 5, 6 | 6.3 | Accord. |
| Pas de faux XP ni de faux rang | 54, 59 | 6.4 | Accord. C ajoute la contrainte Riot : aucun score présenté comme un rang. |
| Position et longueur ; pas de camembert ni de jauge | 40 | 7.1 | Accord, Cleveland et McGill vérifié. |
| Chaque KPI a une référence | 41, 45 | 7.2 | Accord. C ajoute « afficher n » et la plage habituelle. |
| Joueur court, coach dense | 42, 47 | 7.4 | Accord. |
| Radar à garde-fous, jamais là où l'on lit une valeur | 48 | § 7, constat 3 | Accord. |
| Pas de noir ni de blanc purs, élévation par la surface | 36, 37 | 8.1 | Accord. |
| APCA en plus de WCAG | 38 | 8.2 | Accord sur le principe. On prend les seuils de C (§ 4). |
| La vraie UI sur le site, pas d'illustration | 66 | 9.1 | Accord. |
| Pas de faux témoignages, changelog daté | 65 | 9.5 | Accord. |
| Ton franc, jamais mou | 52 (risque « trop mou ») | 10.1 | Accord. |
| Ni corporate, ni mou, ni gamifié, ni RGB | grille d'audience de C | tableau du § 10 de G | Accord total. Les deux arrivent à « instrument de précision ». |
| Direction A : garder l'annotation comme grammaire de toute l'app | § 4.1 | critique de G | Accord. |

### 2.2 Ce qu'un seul rapport dit, et si ça tient

**Seulement chez G :**

| Règle | Tient ? | Verdict |
|---|---|---|
| G 2.1 : boucle post-game « 90 secondes », résultat + objectif + 3 pires moments cliquables au bon timestamp | Oui. C'est le modèle chess.com (C[84], vérifié) et le titre du site décidé le 29/11. | **Gardée**, Moyenne. |
| G 2.4 : une **partie de démo annotée** jouable avant la première game | Oui. Elle montre la valeur sans tutoriel. Son lien NN/g est en 404, mais le principe repose aussi sur C[44]. Condition : la démo est **étiquetée comme telle**, et on ne compte que les étapes **réellement faites** (C 51 : jamais d'avance factice). | **Gardée**, Avis. |
| G 2.5 : onboarding par l'action, pas de chaîne de bulles | En partie. NN/g dit qu'un tutoriel n'améliore pas la tâche et préfère l'apprentissage en faisant. Rien sur « les tryhards ferment par réflexe », qui reste un avis. | **Gardée**, Moyenne. |
| G 3.4 et 5.2 : clavier de première classe (`Ctrl+K`, `[` `]` pour l'erreur précédente ou suivante, touches de gravité, `kbd` affiché) | Oui. C'est la pratique Raycast et Linear. Le lecteur a déjà des raccourcis (P, Maj+P, décision du 29/11). | **Gardée**, Moyenne. À aligner sur les raccourcis existants du lecteur. |
| G 4.3 : mini-frise d'annotations dans chaque ligne de l'historique | Oui. Elle applique « le poids suit le coût » à la liste des games, et c'est la forme la plus forte de la signature. | **Gardée**, Avis. |
| G 5.4 : « espaces » Solo et Équipe façon Arc | Pas prouvé. Aucune source précise, et le risque est réel de casser la mémoire musculaire (C 6, Figma C[51]). | **À tester, pas une règle.** Le besoin réel (ne pas noyer le joueur solo sous les onglets staff) se règle d'abord par les groupes de la barre latérale. |
| G 6.2 : se démarquer d'Overwolf et de Blitz par la légèreté | Oui (C 19, et la presse sur Blitz, C[73]). | **Gardée**, Moyenne. On ne dit « léger » que **chiffres mesurés à l'appui**. |
| G 7.3 : chaque chiffre ouvre ses clips | Oui pour le public, aucune preuve. C'est pourtant la meilleure réponse à « IA slop » : une stat qui se prouve. | **Gardée**, Avis, priorité haute. |
| G 8.3 : collision entre l'accent Or et les couleurs de gravité, entre le vert du thème Forêt et le vert de victoire | **Oui, et c'est le meilleur apport de G.** L'accent Or `#D4A24C` (teinte ≈ 38°) et la critique `#EE9A55` (≈ 28°) sont deux oranges dorés, sur le thème **par défaut**. C ne l'avait pas relevé. | **Gardée**, Moyenne. Voir § 5. |
| G 9.3 : la web app comme « sas de confiance » (une partie partagée lisible sans compte) | Idée de croissance plausible, citée sans étude (Baymard n'est qu'une page d'accueil). Elle touche à la vie privée et au Back : liens publics, données d'une partie. | **Hors du périmètre visuel.** À poser comme décision au Chief. |
| G 9.4 : parcours Joueur et Équipe séparés sur le site | Oui. Le site a déjà les pages « Entraînement solo » et « Environnement d'équipe ». | **Gardée**, ce qui existe va dans ce sens. |
| G 10.3 : rapports partageables en un clic | Oui, même idée que C 49 (Leetify, C[79]). | **Gardée**, Moyenne. |
| G 10.4 : pas de note opaque, détail en un clic | Oui (C 43, C 44). | **Gardée.** |
| Critique de G : glyphe positif `!` rare | DIRECTION l'a déjà (`!` bon moment). C dit aussi « labels flatteurs rares ». | **Confirmé**, rien à ajouter. |
| Critique de G : carnet de coach, annotations humaines et automatiques sur la même grammaire, avec une distinction visible | Oui. C'est le cœur de l'usage staff, et le lecteur a déjà les notes. | **Gardée**, Avis. |
| Critique de G : graduations de temps sur la timeline, phases nommées | Oui pour les graduations, qui sont fonctionnelles. **Non** pour les étiquettes `EARLY 0–14m` en capitales, que C 15 et DIRECTION rejettent. | **Gardée en casse normale** (« Early », « Mid », « Late » : jargon LoL gardé en anglais). |

**Seulement chez C :** tout ce qui suit **tient**, sources primaires vérifiées pour la plupart. C'est l'ossature de la conclusion.
- Bannière et pub : un conseil ne doit jamais ressembler à une pub (C 4, banner blindness répliquée).
- Les chiffres ne changent pas de place, et tout déplacement est annoncé (C 6).
- Le son coupé par défaut (C 26).
- Le n et la plage habituelle (C 45).
- Le vocabulaire de gravité fixe, avec des seuils publiés et une catégorie « occasion manquée » (C 44, chess.com vérifié : « Miss » distinct, paliers fixes).
- Les contraintes Riot (C 58 à 60, politique vérifiée).
- SmartScreen et « est-ce un cheat ? » (C 63, C 64).
- Le budget de performance du site (C 67).
- La sortie de la refonte derrière un flag, sur une cohorte volontaire (C 35).
- La vue coach en small multiples (C 47).
- La rétention « progrès d'abord » (C 52).
- La liste anti-slop nouvelle génération : quasi-noir + un accent unique, mono sur les libellés, chaînes « A · B · C » (C 15, C 31).

---

## 3. Vérification des sources

**Méthode** : un échantillon de 30 liens ouverts, dont 23 de G et 7 de C, par l'agent `web-fetch` et WebSearch, le 29/11/2026.

### 3.1 Sources de G

| Source citée par G | Résultat | Effet |
|---|---|---|
| NN/g, *Designing Empty States* (`/articles/empty-states/`) | **404, n'existe pas.** | G 2.4 tient par C[44], qui est une autre URL NN/g. |
| NN/g, *Dark Mode: How Users Think About It* | **404, n'existe pas.** | Aucune règle ne reposait que sur elle. |
| Quantic Foundry (page d'accueil) | **403, illisible.** Leurs PDF publics lient LoL surtout à **Compétition** et **Pouvoir**. On n'a trouvé nulle part « Maîtrise » pour LoL. | G 6.4 et G 10.3 passent en **Avis**. Ils tiennent par la théorie de l'autodétermination (C[28]). Ne plus citer « Mastery & Competition » pour LoL. |
| Baymard Institute (page d'accueil seule) | **Aucune étude précise citée.** | Le « Recherche » de G 9.1 et G 9.3 est retiré. G 9.1 tient par C[120] (NN/g : les images décoratives sont ignorées). |
| Lindgaard 2006, « r ≈ 0,90 » | La référence existe (Crossref). **Le chiffre n'a pas pu être vérifié** : résumé bloqué, et absent des comptes rendus. | Le chiffre est retiré. On garde « jugement en 50 ms, stable avec le jugement à 500 ms ». |
| Fogg 2002, « près de la moitié des jugements » | La référence existe. **Mauvaise lecture** : c'est 46,1 % des **commentaires**, pas des personnes (C[14]). | Corrigé partout. |
| Linear, *How we redesigned the Linear UI* | Existe. Confirme HSL → LCH et la refonte des panneaux. **Ne parle ni de filets de 1 px, ni de lignes denses, ni de reflet de bord.** | G 4.2, G 5.1 et G 8.4 perdent cet appui (§ 4). |
| Sofia Sans (Google Fonts et GitHub) | La page Google Fonts est en JavaScript seulement. GitHub confirme 4 chasses, 4 polices variables et l'OFL, conçue « pour la capitale bulgare ». **Ni les noms des dessinateurs ni la « signalétique municipale » ne sont confirmés.** Les chiffres tabulaires sont confirmés par la vérification du fichier dans DIRECTION § 3. | Les choix tiennent. On ne recopie pas l'historique de G. |
| Celia Hodent, *The Gamer's Brain* (2017) | Livre réel, non ouvert. C'est un ouvrage de praticienne, pas une étude. | Repassé de « Recherche » à **Moyenne**. |
| Material et Apple HIG pour le son, « synthèse terrain » | **Aucun lien.** | G 3.3 abandonnée (§ 4). |
| Lichess et Chess.com (pages d'accueil) | Pages génériques. | Remplacées par l'article de classement de chess.com, vérifié (C[84]). |
| Riot, *Hextech UI* | Existe : redirection vers riotgames.com, article de 2017. | OK. L'URL de G est périmée. |
| NN/g : *Visual Hierarchy*, *Aesthetic-Usability*, *Theory of User Delight*, *Dark Mode vs Light Mode*, *Mobile-App Onboarding*, *Preattentive dashboards* | Toutes existent. *Onboarding* ne soutient G 2.5 qu'en partie. *Preattentive* ne parle pas du mouvement. | OK, avec les nuances notées. |
| Laws of UX, *Doherty Threshold* ; Stanford *Guidelines* ; Emil Kowalski ×2 ; Rauno | Toutes existent et soutiennent ce que G en dit. Chez Rauno, le nom de l'auteur n'apparaît pas sur la page lue. | OK. |
| DOI : Nunes et Drèze, Kurosu et Kashimura, Tuch, Cleveland et McGill, Lindgaard | Toutes correspondent. Kurosu et Kashimura est un résumé de 2 pages (*CHI '95 companion*), pas un article complet. | OK. |
| DOI : Piepenbrock 2013, Kivetz 2006, Ryan et Deci 2000 | Éditeurs bloqués (403 ou 429). Piepenbrock est confirmé par recherche (*Ergonomics* 56(7), avantage de la polarité claire). Kivetz est lu par C via le PDF de Columbia. Ryan et Deci 2000 est une référence très connue, non ouverte. | Considérées comme réelles. |

### 3.2 Sources de C (contrôle croisé)

- **Confirmées** :
  - Linear 2026 : « ne pas réclamer une attention qu'on n'a pas méritée », gris plus chaud ;
  - dev.to sur les 95,4 % autour de 240°, avec un échantillon non donné, comme C le dit ;
  - Figma UI3 : l'interface qui disparaissait au survol était une **exploration non livrée**, pas une fonction retirée ; la mémoire musculaire est confirmée ;
  - chess.com, classement des coups ;
  - politique développeur Riot.
- **À corriger dans C** :
  - la page Riot dit « dernière mise à jour le **29/05/2025** », pas le 11/03/2025 ;
  - la page Material sur le son est revenue vide. La règle « son coupé » tient par Microsoft (C[23]), et par Material seulement via un résumé.

**Bilan** : G n'invente pas de références académiques. Ses DOI sont justes. Ses faiblesses sont **deux liens NN/g en 404**, **des pages d'accueil citées comme preuves** (Baymard, Quantic Foundry, Raycast, Lichess), **un chiffre invérifiable** et **des niveaux de preuve gonflés** : il marque « Recherche » ce qui est un avis ou un livre de praticien.

**Règles de G abandonnées parce qu'elles ne reposent que sur une source invérifiable ou muette** :
- **G 8.4**, le reflet de bord supérieur (Linear et Raycast ne le disent pas) ;
- **G 3.3**, les micro-sons (aucune source, et contredite par C[23]) ;
- la partie « zéro impact FPS » de **G 9.2**, une affirmation sans mesure.

---

## 4. Les désaccords, et comment ils sont tranchés

| # | Désaccord | C dit | G dit | Tranché | Pourquoi |
|---|---|---|---|---|---|
| D1 | **Filets fins** | La structure se sent, elle ne se dessine pas. Le kit « journal à filets fins » est un défaut connu (C 34, C[47]). | Des panneaux séparés par des filets de 1 px (G 4.2). | **C, nuancé.** On groupe d'abord par l'espace et l'alignement. Un filet est permis **quand il sépare des zones de travail** (lecteur, timeline, panneau), ou pour les lignes d'un tableau dense. Jamais en décor autour de chaque bloc. | Linear 2026 (vérifié) va dans le sens de C. La source Linear de G ne parle pas de filets. DIRECTION a déjà `rule` et `rule-strong` : c'est leur usage qui est réglé ici. |
| D2 | **Police mono en binôme** | Pas de mono sur les libellés : c'est un défaut signalé (C 15). DIRECTION retire JetBrains Mono. | Ajouter une mono fine pour les timestamps, `kbd`, patchs et glyphes (critique de G, point 2, avec « à tester »). | **C.** Pas de mono dans l'interface. Les timestamps passent en Sofia Sans `tnum`, les touches `kbd` en Sofia Sans dans un petit cadre. | Le mono est **mesuré** comme le premier tic de l'app actuelle (462 `font-mono` dans la revue app). G lui-même se replie sur « si `tnum` suffit, garder la mono seulement pour… ». Une décision du 29/11 la retire. |
| D3 | **Capitales sur les étiquettes** | Titres en casse normale, pas d'eyebrow en capitales (C 15) ; petites capitales (`smcp`) sur les en-têtes de colonnes seulement. | « Majuscules serrées en Sofia Sans Condensed pour les métadonnées et tags techniques » (G 10.2). | **C.** Casse normale. `smcp` seulement pour les en-têtes de colonnes. Les capitales sont réservées au logo. | 309 `uppercase` relevés par la revue. Les capitales partout sont le motif A2 de DIRECTION. G ne cite qu'un avis. |
| D4 | **Son** | Coupé par défaut ; au plus un son court pour une célébration rare (C 26). | 3 ou 4 micro-sons, y compris au passage d'une erreur `??` (G 3.3). | **C.** Coupé par défaut. Option possible plus tard : un seul son, « review prête », jamais pendant que LoL est au premier plan. | G n'a pas de source. Microsoft dit « dans le doute, pas de son ». L'app tourne à côté du son du jeu et de Discord. G lui-même la classe en « Nuance ». |
| D5 | **Thème par défaut** | Or par défaut (décision) ; Noir en option seulement, à cause de l'halation (C § 4.3). | Mettre Noir ou Marine par défaut, et l'Or en thème « de caractère » (critique de G, modification 1). | **Or reste par défaut**, c'est une décision de l'utilisateur. On prend la **raison** de G : l'Or doit être recalibré pour séparer l'accent des gravités (§ 5). | Aucune preuve ne dit qu'un défaut neutre fidélise mieux. Le neutre chaud est conforme à Linear 2026. La vraie faiblesse est la collision accent / `?`, et elle se corrige. |
| D6 | **Reflet de bord supérieur** | Une seule ombre, pour les menus et les toasts ; pas de lueur. | Un filet clair en haut des boutons et des modales, façon Linear et Raycast (G 8.4). | **C.** Abandonnée. | Les sources de G ne le disent pas. Le reflet est un effet de matière proche des « lueurs » que l'on retire. |
| D7 | **Seuils APCA** | Texte courant Lc 75 minimum (90 visé), secondaire 60, désactivé 30, séparateurs 15. | Texte principal ≥ 80, secondaire ≥ 60, métadonnées ≥ 45. | **C, et Lc 80 visé pour le texte principal.** Le Lc 45 de G est le seuil des **gros titres** dans APCA, pas celui du petit texte secondaire. | Documentation APCA (C[60]). |
| D8 | **Plancher de taille** | 14 px pour l'interface ; 13 px pour les tableaux denses, avec contrôle APCA (C 16). | 12 à 13 px façon Linear (G § 5, constat 1). | **C, avec le plancher de la revue.** 14 px pour l'interface. 13 px pour les chiffres tabulaires des tableaux denses, en graisse 500. **12 px est le plancher absolu**, pour les métadonnées non essentielles, avec APCA vérifié (revue app, A-22). | NN/g : la pénalité du sombre grandit quand le texte rétrécit (vérifié). |
| D9 | **Avance offerte** | Jamais d'avance factice (C 51). | « Afficher dès la connexion que 2 étapes sont cochées » (G 2.4). | **C.** On ne compte que des étapes réelles (compte lié, enregistreur armé). Elles sont vraies, donc l'effet joue sans tricher. | Nunes et Drèze mesurent une avance *artificielle*, mais elle passe pour de la manipulation auprès d'un public méfiant (C 56). |
| D10 | **Micro-ligne du hero du site** | Un bloc « Est-ce un cheat ? », SmartScreen expliqué, des faits chiffrés (C 63, C 64). | « Sans Overwolf · Zéro impact FPS · Conforme aux règles Riot · Gratuit » sous le CTA (G 9.2). | **Fond de G, forme de C.** Les 4 peurs sont traitées près du CTA, mais **en phrase**, pas en chaîne « A · B · C » : le point médian est réservé au glyphe anodin. « Zéro impact FPS » est remplacé par une valeur mesurée. « Conforme » est remplacé par « Respecte la politique développeur de Riot (lien) ». | Riot ne publie pas de liste d'apps sûres (C[97]). Un « conforme » sans lien peut passer pour un aval de Riot, que la politique interdit d'afficher. |

---

## 5. Le jeu de règles final pour Ascend

Format : règle · preuve · sources (C et G) · lien avec le public tryhard.
- **Colle** : la règle colle au public tryhard.
- **Risque** : écart à surveiller, avec sa raison.

### A. Attention et hiérarchie

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R1 | Un seul signal fort par écran ; au plus 3 ou 4 éléments mis en avant. Chaque maquette écrit son ordre #1, #2, #3. | Forte (pop-out) / Avis (plafond) | C[1][2][3] · G 1.1 | Colle : on scanne entre deux games. |
| R2 | Le poids visuel suit le coût réel dans la game (gold, objectifs, chance de victoire), pas l'écart brut d'une stat. | Forte | C[62][100] · G 1.2 | Colle : « qu'est-ce que je corrige d'abord ». |
| R3 | La forme du genre (liste de games, fiche champion, navigation standard) est gardée. On réduit la complexité par le groupement, jamais en retirant des données. | Forte | C[8][9] · G 6.3 | Colle : reconnaissable par un joueur d'op.gg. |
| R4 | Rang, LP, KDA et CS/min restent au même endroit sur chaque écran et à chaque version ; tout déplacement est annoncé. | Moyenne | C[65][51] | Colle : mémoire musculaire. |
| R5 | Un conseil n'est jamais habillé comme une pub (encadré en dégradé, badge qui pulse, rail droit). | Forte | C[6] | Colle : public qui fuit les pubs d'op.gg et de Blitz. |
| R6 | Le premier écran est soigné en premier (tableau de bord, post-game, connexion) : il colore la crédibilité de tout le reste. | Forte | C[7][8][11][14] · G 1.5 | Colle. |

### B. Couleur et sens

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R7 | La couleur saturée porte un sens (victoire, défaite, gravité, état actif), jamais du décor ; 85 à 90 % de l'interface reste neutre. | Forte | C[62][86] · G 1.2 | Colle : code du HUD. |
| R8 | Jamais la couleur seule : glyphe, lettre ou mot pour chaque état. Sur la timeline, la hauteur du repère double la gravité. | Forte | C[1][109][112] · G 1.3 | Colle : environ 1 joueur sur 12 a un déficit de vision des couleurs. |
| R9 | **L'accent ne ressemble à aucune couleur de gravité ni de victoire, dans aucun thème.** Il est vérifié par l'écart OKLCH et en niveaux de gris. Sur Or, l'accent ne colore jamais une ligne qui porte un `?`. | Moyenne | G 8.3 · C[109] | Colle : pas de doute en plein débrief. |
| R10 | Courbe de gold divergente autour de 0, bleu devant contre orange derrière ; ligne zéro nette. | Moyenne | C[109][114] · G 7.1 | Colle. |
| R11 | Au plus 3 ou 4 couleurs par graphique, le reste en gris, des étiquettes directes ; chaque palette est testée en niveaux de gris. | Moyenne | C[109] · G § 7 (Tufte) | Colle. |

### C. Typographie et chiffres

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R12 | Tous les chiffres sont tabulaires, alignés à droite, avec des décimales fixes par colonne. Une espace insécable sépare la valeur de l'unité. | Moyenne | C[19][111] · G 3.2 | Colle : la précision est la langue du tryhard. |
| R13 | Sofia Sans Condensed grasse pour les scores, les deltas clés et les titres ; Sofia Sans pour le texte. Deux chasses au moins. | Moyenne | C[86][87] · G 3.2, critique de G | Colle : code du broadcast. |
| R14 | Casse normale partout. Pas d'eyebrow, pas de capitales espacées, pas de mono. `smcp` seulement pour les en-têtes de colonnes. | Moyenne | C[47][48] · (G 10.2 rejetée) | Risque « trop mou » : la condensée grasse sur les chiffres garde le mordant. |
| R15 | Tailles : 14 px pour l'interface, 13 px pour les tableaux denses (chiffres, graisse 500), plancher absolu de 12 px avec APCA. | Forte (pénalité) / Avis (seuils) | C[56][60] · revue A-22 | Colle : écran de jeu, le soir. |
| R16 | Copy précise et factuelle, voix active, au tu, jargon LoL en anglais. Une annotation dit le fait et sa conséquence (« `??` 14:22 Mort sans vision, jungler vu top il y a 18 s, −1 120 g »). | Avis | C[47][132] · G 4.4, 10.1 · DECISIONS 29/11 | Colle : la voix d'un coach exigeant. |

### D. Vitesse, mouvement, son

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R17 | Moins de 0,1 s pour une action locale (UI optimiste). Moins de 1 s pour naviguer, sans indicateur. Un squelette de même forme que le résultat entre 1 et 10 s. Des étapes nommées au-delà (« Timeline → Détection 3/7 → Prêt »). | Forte / Moyenne | C[41][43] · G 2.2 | Colle : le client LoL lent est le contre-exemple. |
| R18 | La vitesse et la stabilité sont de la qualité visuelle ; « léger » n'est affirmé qu'avec un chiffre mesuré. | Forte | C[68][69] · G 6.2 | Colle : rejet d'Overwolf. |
| R19 | Rien d'animé sur le clavier ni sur les actions très fréquentes (onglets, filtres, ouverture de ligne, `[` `]`). | Avis | C[17][18] · G 3.1 | Colle. |
| R20 | Durées : environ 100 ms pour un retour, 150 à 250 ms pour un menu, 200 à 300 ms pour un panneau, 400 ms au plus pour un grand trajet. Courbe `ease-out` franche, transform et opacity seulement, mouvement interruptible. `scale(0.97)` au clic, popover qui part de son bouton depuis `scale(0.95)`. | Moyenne / Avis | C[18][20] · G 3.1 (Emil, vérifié) | Colle : nerveux comme un bon périphérique. |
| R21 | Un seul moment orchestré : la courbe de la partie qui se trace une fois au verdict post-game. Pas de fade-up, pas de hover animé sur chaque carte, pas de points qui pulsent. | Moyenne | C[47][88] · G 1.4 | Colle : un motif signature, comme les broadcasts. |
| R22 | `prefers-reduced-motion`, plus un réglage dans l'app. | Forte | C[21] · G 3.1 | Colle. |
| R23 | Son coupé par défaut ; jamais sur la navigation ; jamais quand LoL est au premier plan. | Moyenne | C[23] · (G 3.3 rejetée) | Colle : à côté du son du jeu et de Discord. |
| R24 | La célébration est réservée aux moments rares et mérités (objectif atteint, bloc réussi, promotion), en 250 à 400 ms et sobre. | Moyenne | C[16][25] · G 3.1 | Risque « trop gamifié » si on fête tout. |

### E. Anti-slop

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R25 | Aucun dégradé violet ou indigo, aucun texte en dégradé, aucun lavis, aucune lueur, aucun reflet de bord, aucun emoji ✨🚀🧠. **Aucun accent dans la zone 230 à 290°** (voir le thème Marine au § 6). | Moyenne | C[46][47] · G 4.1 | Colle : le néon gamer est lui aussi un gabarit. |
| R26 | 4 à 6 couleurs nommées par thème, en OKLCH ; pas de valeurs Tailwind par défaut. | Forte | C[49] · G 8.1 | Colle. |
| R27 | Pas de kit de cartes (cartes identiques, cartes dans des cartes, bordure sur un côté). Une carte élevée est réservée à un vrai objet autonome (carte joueur du Lobby, modale). | Moyenne | C[47][48] · G 4.2 | Colle. |
| R28 | Pas de rangée de tuiles « gros chiffre » ; pas de 01/02/03 hors séquence ; pas de chaînes « A · B · C » (le `·` veut dire « anodine », rien d'autre) ; pas de soupe de pastilles. | Moyenne | C[47][48] · G 4.1 (marqueurs 6, 8) | Colle. |
| R29 | Des icônes rares et petites, seulement pour reconnaître (rôle, champion, statut), sans tuile colorée. | Forte | C[50] · G 4.1 | Colle. |
| R30 | La structure se sent : on groupe par l'espace et l'alignement sur une grille de 4 px. Un filet sépare seulement des zones de travail ou les lignes d'un tableau. | Forte | C[50] · G 4.2 (nuancée, D1) | Colle. |

### F. Thèmes sombres

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R31 | Les 4 thèmes partagent tous les tokens (typo, espacement, rayons, gravité). Seules changent la teinte, faiblement saturée, des fonds et l'accent. Les luminosités OKLCH de ground, surface et raised sont alignées d'un thème à l'autre. | Moyenne | C[49] · G 8.1, critique de G (modification 3) | Colle : 4 ambiances sans perdre la lecture. |
| R32 | Jamais de blanc pur sur noir pur ; le texte se lit en trois niveaux. | Forte (éviter l'extrême) / Avis (valeurs) | C[57][59] · G 8.1 | Colle : sessions tardives. |
| R33 | L'élévation se fait par une surface plus claire. Une seule ombre, pour les menus, les pop-overs et les toasts. Les accents sont plus clairs et moins saturés sur fond sombre. | Forte | C[59][49] · G § 8, constat 3 | Colle. |
| R34 | Contraste en APCA et en WCAG 2.2 : texte courant Lc 75 minimum (80 à 90 visé), secondaire 60, désactivé 30, séparateurs 15. Les glyphes sont vérifiés sur chaque thème et chaque surface. | Moyenne | C[60] · G 8.2 | Colle. |
| R35 | Les états hover, pressé et focus sont systématiques et plus contrastés que le repos. On pose `color-scheme: dark` et des couleurs explicites sur `<select>`. | Forte / Avis | C[61][19] | Colle. |

### G. Analyse, graphiques, tableaux

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R36 | Toute quantité comparée se lit en position ou en longueur. Pas de camembert, de donut, de jauge ni de 3D. La minimap porte les données spatiales. | Forte | C[98][99][100] · G 7.1 | Colle : un vrai outil d'analyse. |
| R37 | Chaque KPI donne une valeur exacte, sa fenêtre (« 20 dernières games ») et sa référence (ton rang et ton rôle, ta base). On affiche n, on atténue les petits échantillons et on montre la plage habituelle. | Forte / Moyenne | C[102][107][108] · G 7.2 | Colle : un winrate sur 5 games ne veut rien dire. |
| R38 | Un écran d'analyse suit l'ordre verdict → détail nommé → moments annotés → « voir plus » pour le brut. | Forte (convergence) | C[78][80][81][84] · G 10.4 | Colle. |
| R39 | Le vocabulaire de gravité est court, **un seul et le même partout**, avec des seuils publiés et consultables. Une catégorie « occasion manquée » est séparée de l'erreur. Les glyphes sont masquables sur la courbe. Le `!` reste rare. | Forte (modèle) / Avis (transfert) | C[84][85] · critique de G (ajout 1) | Colle : « explicable ». Risque « trop gamifié » si les `!` se distribuent. |
| R40 | **Chaque chiffre mène à la preuve** : un clic sur une catégorie ou sur un pic de courbe ouvre les clips au bon timestamp. | Avis | G 7.3 | Colle : c'est ce qui rend l'outil indispensable. |
| R41 | Les tableaux ont un en-tête collant, une colonne d'identifiant figée, une ligne surlignée au survol, le tri sur chaque colonne numérique, le filtre actif visible et un choix de densité. | Moyenne | C[110] · G 7.4 | Colle. |
| R42 | La vue coach se fait en small multiples (axes partagés), avec une table de roster triable et des sparklines. | Avis / Moyenne | C[106] · G 7.4 | Colle : staff semi-pro. |
| R43 | Le radar est gardé comme empreinte d'identité : percentiles, ordre fixe, 5 à 8 axes, 2 polygones au plus, valeurs exactes à côté, rien avant 5 à 10 games. | Avis / Moyenne | C[103][104][105] · G § 7, constat 3 | Colle : les joueurs connaissent la forme de Mobalytics. |
| R44 | Une carte de résumé par game, prête à partager, construite sur la ligne annotée. | Moyenne | C[79] · G 10.3 | Colle : la fierté de la progression. |

### H. Rétention

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R45 | La boucle s'accroche à la fin de la game : « review prête », avec le résultat, l'état de l'objectif et les 3 moments cliquables en moins de 90 s. La review profonde est à un clic, jamais imposée. Les rappels push sont en opt-in. | Forte / Moyenne | C[26][84] · G 2.1 | Colle : levier n° 1, zéro friction. |
| R46 | Un objectif de session court affiché « n / N ». Seule l'avance réelle est comptée et expliquée. | Forte | C[29][30] · G 2.3 | Colle. |
| R47 | Le résumé ouvre sur un progrès chiffré contre la base du joueur ; le revers suit, en prochain objectif. Le chiffre reste exact. | Moyenne-Forte | C[31] · G 10.1 | Risque « trop mou » si on enrobe. |
| R48 | Des séries hebdomadaires qui comptent des actions de progrès, pas des connexions. Un gel gratuit. Jamais de « série perdue ». La série reste discrète. | Forte | C[33] · G 2.3 | Risque « trop gamifié » si elle passe au centre. |
| R49 | Pas de faux XP, de coffres, de titres ou de badges de volume ; le seul rang est le vrai, et tout score se dit « score de la game ». | Forte (Riot) / Avis | C[36][93] · G 6.4 | Colle. |
| R50 | L'autonomie : Ascend suggère, le joueur choisit l'objectif ou l'ignore sans pénalité. | Forte | C[28][35] · G 2.3 | Colle. |
| R51 | Zéro dark pattern (relance, confirmshaming, fausse urgence, réparation payante, inscription forcée) ; partir est aussi simple qu'entrer. | Forte | C[37][38][39][40] | Colle : public sensible à la manipulation. |
| R52 | État vide = état du système + une action. Une partie de démo annotée, **étiquetée démo**, est explorable avant la première game. Pas de visite guidée en bulles. | Moyenne / Avis | C[44] · G 2.4, 2.5 | Colle : la valeur en 30 s. |

### I. Riot

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R53 | Ne pas imiter Hextech ni le client : l'or en aplat et en filet simple, jamais en cadre orné. | Forte (politique) | C[93] | Colle. |
| R54 | Disclaimer Riot visible ; le splash art reste une garniture ; pas de pub dans le flux d'analyse. | Forte | C[93][62] | Colle. |

### J. Site vitrine et web app

| # | Règle | Preuve | Sources | Tryhard |
|---|---|---|---|---|
| R55 | Le premier écran dit le mécanisme (titre décidé : « Les trois moments qui t'ont coûté la game. ») et montre **la vraie ligne annotée**, recadrée et lisible à 335 px, idéalement cliquable. | Forte / Avis | C[118][119][120] · G 9.1 | Colle : ils croient ce qu'ils voient marcher. |
| R56 | CTA précis en haut et en bas (« Télécharger pour Windows, gratuit, vX, NN Mo »), web app en second, une seule numérotation de version. | Forte / Avis | C[118][129] · G 9.2 | Colle. |
| R57 | Les 4 peurs (cheat et Riot, FPS et poids, SmartScreen, prix) sont traitées près du CTA en phrases, avec des faits vérifiables et des liens, puis détaillées dans un bloc « Est-ce un cheat ? ». | Forte | C[96][125] · G 9.2 (forme D10) | Colle : la première peur d'un joueur ranked. |
| R58 | Des preuves vérifiables : changelog daté, un vrai mainteneur, de vraies citations avec accord. Pas de faux témoignage, pas de petit compteur. | Moyenne-Forte | C[15][122] · G 9.5 | Colle. |
| R59 | Budget de performance : LCP de 2,5 s au plus sur mobile, CLS proche de 0, cibles de 24 px au moins (40 px pour la web app sur téléphone). | Forte / Moyenne | C[126][134] · revue S-4 | Colle. |

---

## 6. À éviter

1. **Le « slop doré »** : remplacer le violet par l'or en gardant les cartes, les tuiles et les pilules. Le changement doit être structurel (G, erreur 1, et C § 4.1).
2. **Les cartes partout**, les cartes dans des cartes, la bordure colorée d'un côté, les rangées de 4 à 7 tuiles « gros chiffre ».
3. **Les capitales** sur les titres et les étiquettes, les eyebrows, les « 01 // », et les capitales condensées sur les tags (G 10.2 rejetée).
4. **Le mono** sur les chiffres et les petits libellés, y compris en « binôme » (D2).
5. **Les dégradés, lueurs et reflets**, le texte en dégradé, le fond texturé par défaut, le reflet de bord supérieur (D6), le glassmorphism.
6. **Un accent violet ou bleu-violet**, ou un quasi-noir avec un seul accent néon.
7. **Un accent qui ressemble à une gravité** (or contre `?` orange) ou à la victoire (vert Forêt contre victoire).
8. **Des thèmes saturés** : Marine bleu roi, Forêt vert sapin.
9. **Le blanc pur sur le noir pur** en petit texte, et les graisses fines sous 14 px en sombre.
10. **Animer pour prouver le polish** : 400 à 600 ms sur les vues, du fade-up par section, des hovers animés, des points qui pulsent, des confettis.
11. **Le son** par défaut, et le son sur la navigation ou sur les erreurs.
12. **La gamification enfantine** : séries quotidiennes punitives, « série perdue », faux XP, coffres, mascottes, badges de volume, avance factice.
13. **La complaisance** (« bravo, tu as essayé ») comme la condescendance : on dit le fait et le chiffre.
14. **Une note opaque** (« B+ ») sans détail, et une stat sans fenêtre ni référence.
15. **Le camembert, la jauge, la 3D**, et le radar comme seul endroit où lire une valeur.
16. **Un vocabulaire de gravité qui varie d'un écran à l'autre** (voir § 7, point 5 : c'est déjà le cas).
17. **Un conseil habillé en pub**, et une offre Premium collée au contenu de coaching.
18. **Hextech** : cadres dorés ornés, icônes sosies, tout ce qui passe pour une surface Riot.
19. **Les chaînes « A · B · C »**, surtout dans le hero du site.
20. **Les promesses invérifiables** : « IA révolutionnaire », « zéro impact FPS » sans mesure, « conforme Riot » sans lien.
21. **Une visite guidée** en bulles modales et des carrousels automatiques.
22. **Changer la place d'un chiffre sans l'annoncer** ; livrer la refonte d'un coup, sans flag ni cohorte volontaire.

---

## 7. Verdict sur la direction A « partie annotée »

**Verdict : on la garde, avec force.** Les deux rapports, écrits sans se lire, arrivent tous deux à la même idée : la grammaire de l'annotation, appliquée à toute l'app, est ce qui sort Ascend du gabarit. Ses suppressions (§ 5 de DIRECTION) recoupent point par point les listes de défauts publiées.

### Ce qu'on garde

- **La ligne annotée et les glyphes `??` `?` `?!` `·` `!`**, doublés par la couleur et jamais remplacés par elle.
- **La courbe de partie** avec les glyphes posés aux heures des moments.
- **La densité** : listes et tableaux, une colonne principale et une colonne de contexte.
- **Sofia Sans** en superfamille, en casse normale, avec `tnum` ; **pas de mono**.
- **Trois plans** séparés par la valeur, une seule ombre, aucune lueur.
- **L'accent réservé à l'état actif.**
- **Le champion détouré** comme seule image saturée.
- **La navigation standard** (forme du genre).

### Ce qu'on ajoute

1. **Un budget de mouvement** (R19 à R22) et **un seul moment orchestré** : la courbe qui se trace au verdict post-game.
2. **Des budgets de réponse et des squelettes** de même forme que le résultat (R17).
3. **La mini-frise d'annotations** dans chaque ligne d'historique (G 4.3).
4. **Le lien « chiffre → clips »** sur les dashboards joueur et coach (R40).
5. **Le clavier** : `[` `]` pour l'erreur précédente ou suivante, des touches de gravité, `Ctrl+K`, des `kbd` en Sofia Sans, en cohérence avec les raccourcis du lecteur.
6. **Des seuils publiés** pour chaque glyphe, une catégorie « occasion manquée », des glyphes masquables (R39).
7. **Le n et la plage habituelle** (R37).
8. **Le carnet de coach** : les notes humaines et automatiques dans la même grammaire, avec une marque discrète pour l'auteur.
9. **Des graduations de temps fines** sur la timeline, avec les phases Early, Mid et Late en casse normale.
10. **La partie de démo annotée** pour le premier lancement (R52).
11. **La carte de game partageable** (R44).
12. **Le son coupé**, à écrire dans les règles.
13. **La sortie derrière un flag**, sur une cohorte volontaire, avec les changements de place annoncés dans le changelog.
14. **Contre le risque « trop intellectuel »** : la condensée grasse sur les scores, les timers à la seconde, et le **bandeau de score de la dernière game emprunté à la direction B**, comme unique moment fort du tableau de bord. Le vocabulaire visible reste LoL (« game », pas « coup »).

### Ce qu'on change

1. **Le vocabulaire de gravité n'est pas unifié.**
   - DIRECTION dit : `??` fatale · `?` critique · `?!` moyenne · `·` anodine.
   - Les maquettes du lecteur (note de Graphic du 29/11) disent : Mineure `?!` · Standard `?` · Critique `??`.
   - Le mot « critique » désigne donc `?` d'un côté et `??` de l'autre.
   - **À trancher avant de coder** : un seul jeu de mots dans toute l'app (R39). Proposition : fatale `??` · grave `?` · moyenne `?!` · anodine `·` · bon moment `!`, avec les seuils écrits.
2. **Thème Or, séparer l'accent des gravités.** L'accent `#D4A24C` et la critique `#EE9A55` sont deux oranges dorés.
   - L'accent ne colore jamais une ligne qui porte un glyphe.
   - La sélection d'une ligne du Labo se fait par la surface `raised` et un marqueur neutre, pas par l'or.
   - Graphic vérifie l'écart OKLCH entre l'accent et `?`. Si l'écart est trop faible, la rampe de gravité glisse vers le rouge-orangé, et l'accent vers un or plus jaune et moins saturé.
3. **Thème Marine, l'accent lavande `#A99BFF` (teinte ≈ 250°) tombe dans la zone bleu-violet** que la mesure dev.to (vérifiée) associe aux interfaces générées.
   - Le remplacer par un accent hors de 230 à 290°, distinct du bleu de données `#6C9BD2`.
   - Piste : un ivoire froid ou un acier très clair, à faire choisir par Graphic avec ses contrastes.
4. **Thème Forêt** : vérifier que la victoire `#74C27A` se détache nettement des fonds verts. L'accent sable n'est pas en cause.
5. **Thème Noir** (inchangé depuis C) :
   - en option, pas par défaut ;
   - text-hi vers `#E0` à `#E4` ;
   - accent blanc seulement en aplat ;
   - pas de graisse fine sous 14 px.
6. **Toutes les paires `themes.txt` reprises en APCA**, en priorité `text-low` et le 13 px des tableaux.
7. **Luminosités OKLCH de ground, surface et raised alignées** entre les 4 thèmes. Les valeurs hex de DIRECTION § 4 sont proches mais pas calées.
8. **Victoire et défaite vertes et rouges** seulement avec V et D, testées en niveaux de gris. Courbe de gold en bleu et orange.

---

## 8. Ce que les règles impliquent pour les 8 écrans « à refaire entièrement »

Les 8 écrans viennent de la revue app (`REVUE_UIUX_APP.md`, « À refaire entièrement »). Les 3 chantiers de la revue site et web sont traités à la fin.

### 1. La coque : police, titres, tokens, barre latérale (prérequis de tout)

- **Tokens** :
  - 4 thèmes qui ne diffèrent que par la teinte des fonds et l'accent (R31) ;
  - luminosités OKLCH alignées ;
  - paires vérifiées en APCA (R34) ;
  - accents corrigés pour Or et Marine (§ 7) ;
  - rampe de gravité commune, avec le vocabulaire unifié (R39).
- **Typo** : Sofia Sans et Sofia Sans Condensed, casse normale, `tnum` par défaut sur tout chiffre, plancher de 12 px, 14 px pour l'interface (R12 à R15). Retirer les 462 `font-mono` et les 309 `uppercase`.
- **Barre latérale** :
  - atténuée, la page active est le seul accent ;
  - groupes séparés par l'espace et un petit libellé (pas de « 01 // ») ;
  - badges en texte ;
  - icônes petites et rares (R29, R30) ;
  - pas d'« espaces » Solo et Équipe à ce stade (§ 2.2).
- **Mouvement** :
  - tokens de durée et de courbe posés une fois (R20) ;
  - `prefers-reduced-motion` et un réglage (R22) ;
  - son absent (R23).
- **Composants de base** :
  - 3 boutons sur 2 hauteurs ;
  - `:active` à `scale(0.97)` ;
  - pop-overs depuis leur bouton ;
  - une seule ombre ;
  - focus visible plus contrasté que le repos (R35).
- **Sortie** : derrière un flag, avec bascule entre l'ancienne et la nouvelle interface.

### 2. Tableau de bord

- **#1** : la session en cours, avec son objectif « n / N » et la prochaine action (R46). Juste dessous, **la dernière game** : le bandeau de score emprunté à B, puis la courbe annotée qui se trace une fois (R21). Ses 3 moments mènent aux clips (R40, R45).
- **#2** : les erreurs récurrentes en lignes annotées, chacune avec son n, sa tendance en sparkline et sa référence (R37). Ce sont des lignes, pas des tuiles (R28).
- **#3**, en colonne de droite : l'équipe (prochain scrim) et les conseils, jamais habillés en pub (R5).
- **Radar** : en traits fins, avec les valeurs exactes à côté, absent avant 5 à 10 games (R43).
- **Progrès d'abord** dans le résumé (R47), série hebdo discrète (R48).
- **État vide** : « Enregistreur prêt » et la partie de démo (R52).
- **Squelettes** de même forme que le contenu (R17).

### 3. Labo d'erreurs (le cœur du produit)

- **Une seule barre de filtres** (période, rôle, champion, tier), avec le filtre actif visible (R41).
- **Un tableau dense** des erreurs :
  - glyphe et nom ;
  - n ;
  - coût moyen chiffré (gold, objectifs), car la gravité suit l'impact (R2) ;
  - sparkline ;
  - tri sur chaque colonne ;
  - en-tête collant.

  Les 5 tuiles disparaissent : un seul chiffre principal, qui est le verdict (R38).
- **Panneau de détail** : la courbe de la partie avec ses glyphes, les occurrences en lignes annotées, puis **les clips au bon timestamp** (R40).
- **Le carnet de coach** dans le même panneau.
- **Les seuils de chaque glyphe** sont consultables depuis l'en-tête, et l'« occasion manquée » est séparée (R39).
- **Le clavier** : `[` `]` passe d'une occurrence à l'autre, sans animation (R19).
- **Les noms d'erreurs** sont en français, avec le jargon LoL en anglais (R16).

### 4. Statistiques (structure)

- **Trois onglets** (Analyse, Progression, Succès) et une seule barre de filtres collée en haut. Rien n'est retiré, tout est regroupé (R3).
- **Chaque KPI** donne sa valeur, sa fenêtre, sa référence (rang et rôle, base perso) et son n, avec la plage habituelle sur les tendances (R37).
- **Les graphiques** sont des barres triées, des points et des lignes, sans camembert ni jauge (R36). On colore seulement ce qui porte un sens, avec 3 ou 4 couleurs au plus (R11).
- **Succès** : des jalons de maîtrise (baisse des `??` par game, objectifs tenus), pas des badges de volume (R49). Célébration sobre et rare (R24).
- **Les positions** des chiffres sont stables d'un onglet à l'autre (R4).

### 5. Paramètres

- **Navigation latérale par section**, des réglages ligne par ligne (libellé à gauche, contrôle à droite), **aucune carte** (R27, R30).
- **Apparence** :
  - Or, Noir, Marine, Forêt et Personnalisé, chacun montré par un **aperçu réel** : une ligne annotée et une courbe, pas une pastille de couleur ;
  - le réglage « mouvement réduit » ;
  - le son (coupé) ;
  - la densité ;
  - le masquage des glyphes sur la courbe.
- **Le fond texturé** devient une option, plus le défaut.
- **Confidentialité et données** : exporter et supprimer sont aussi visibles que s'inscrire (R51). Le disclaimer Riot est dans « À propos » (R54).
- **Copy** : verbes d'action précis (« Enregistrer les changements »), au tu (R16).

### 6. Onboarding et connexion (première impression)

- **À gauche**, la promesse et **la vraie ligne annotée** recadrée (R55, R6). **À droite**, le formulaire e-mail → code, le logo « A d'éclats », FR et EN, un bouton principal net. Le téléchargement Windows reste en lien secondaire. On retire le bouclier Lucide, le titre en dégradé et les capitales (R25).
- **Onboarding desktop** :
  - 3 étapes visibles et non bloquantes : lier le Riot ID, vérifier l'enregistreur, choisir 1 axe ;
  - seules les étapes réelles sont cochées (R46, D9) ;
  - pas de bulles en chaîne (R52) ;
  - la partie de démo est disponible tout de suite.
- **Pas d'animation d'entrée** au-delà d'un fondu bref ; le premier écran doit sembler instantané (R17).

### 7. Coaching › Joueurs (dossier joueur)

- **Deux colonnes** :
  - le **dossier** : plan, objectifs, notes 1:1 ;
  - l'**action** : assigner un objectif, prochaine échéance.

  Le bouton principal est le seul accent, et il doit avoir l'air actif (R7).
- **Les stats du joueur** suivent la même grammaire que Mon plan (même composant) : verdict, détail, moments, clips (R38, R40).
- **Comparer plusieurs joueurs** : small multiples à axes partagés et table de roster triable (R42).
- **Notes du coach** : la même grammaire que l'analyse automatique, avec une marque d'auteur (carnet de coach).
- **Les 19 cartes et les 4 tuiles** deviennent des lignes et des sections (R27, R28).

### 8. Pages d'équipe sur téléphone (web app)

- **Règle responsive commune** : Planning en liste par jour sous `md`, tableaux qui défilent avec la première colonne figée (R41), actions dans « ⋯ », onglets qui défilent, **cibles de 40 px** (R59).
- **Même hiérarchie qu'au bureau, en une colonne** : #1 la prochaine échéance, #2 la liste, #3 le reste (R1). Rien n'est retiré, tout est replié (R3).
- **Pas de nouveaux motifs sur mobile** : mêmes tokens, mêmes glyphes, pas de « mode mobile » surdimensionné (C[90]).

### Chantiers « à refaire » de la revue site et web

- **Captures et vidéos du site** :
  - après la refonte seulement ;
  - thème Or, FR pour les pages FR ;
  - recadrées sur un geste (ligne annotée, courbe, planning) ;
  - courte vidéo de la micro-revue en hero, sans lecture automatique au-dessus de la ligne de flottaison sur mobile (R55, R59).
- **Parcours « Demander l'accès »** : le formulaire décidé le 29/11, avec un message de confirmation clair et une copy au tu. Les 4 peurs sont traitées en phrases près du CTA (R57).
- **Connexion de la web app** : la même maquette que l'écran 6, et la même version affichée que l'app (R56).

---

## 9. Modifications proposées pour les fichiers de référence des skills (le Chief les applique)

Fichiers concernés :
- `.claude/skills/impeccable/reference/ascend-research.md`
- `.claude/skills/frontend-design/ascend-research.md`
- `.claude/skills/ui-ux-pro-max/reference/ascend-research.md`

**Appliqué le 29/11 à la demande du Chief**, sauf le point 4 : le vocabulaire de gravité est un emplacement vide, à remplir quand Graphic l'aura décidé dans DIRECTION.md. Les « hors skills » ne sont pas appliqués : ils reviennent à Graphic.

**Dans les trois fichiers :**
1. **En tête**, ajouter : « Conclusion croisée Claude × Gemini : `docs/design/CONCLUSION_RECHERCHE_UIUX.md`. Elle prime sur le présent fichier en cas d'écart. »
2. **Ajouter les règles de G retenues** :
   - R9 : l'accent ne ressemble à aucune gravité, avec la vérification OKLCH et la règle de l'accent sur Or ;
   - R31 : thèmes à luminosités OKLCH alignées, tokens partagés ;
   - R40 : chaque chiffre mène aux clips ;
   - la mini-frise dans l'historique ;
   - le clavier (`[` `]`, touches de gravité, `Ctrl+K`, `kbd` en Sofia Sans) ;
   - la partie de démo étiquetée ;
   - l'onboarding par l'action ;
   - les détails d'Emil : `scale(0.97)` au clic, popover depuis son bouton à partir de `scale(0.95)`, info-bulle sans délai au survol suivant ;
   - la hauteur du repère sur la timeline ;
   - la boucle post-game en moins de 90 s.
3. **Ajouter une liste « Rejeté après croisement »**, pour que les sessions suivantes ne les réintroduisent pas :
   - le mono en binôme ;
   - les capitales condensées sur les tags ;
   - les micro-sons ;
   - le reflet de bord supérieur ;
   - le changement de thème par défaut ;
   - les filets décoratifs autour des blocs ;
   - « zéro impact FPS » et « conforme Riot » sans mesure ni lien ;
   - les chaînes « A · B · C » dans le hero.
4. **Le vocabulaire de gravité unique** (§ 7, point 1), une fois tranché, écrit dans les trois fichiers.
5. **Les seuils APCA** : préciser que Lc 45 est le seuil des gros titres, pas celui du petit texte secondaire.
6. **Corrections de sources** :
   - politique Riot « dernière mise à jour 29/05/2025 » au lieu de 11/03/2025 ;
   - le son « coupé par défaut » s'appuie sur Microsoft [23], Material [22] n'étant connu que par résumé (page vide à la vérification) ;
   - Figma UI3 : l'interface masquée au survol était une exploration non livrée.

**Spécifique à `impeccable/reference/ascend-research.md`** :
- dans « Anti-slop », ajouter « aucun accent dans la zone de teinte 230 à 290° » ;
- remplacer la règle 28 par la version R30 : un filet seulement entre des zones de travail ou des lignes de tableau.

**Spécifique à `frontend-design/ascend-research.md`** :
- ajouter les nuances de direction du § 7 (accents Or et Marine, bandeau de score emprunté à B, carnet de coach, graduations de timeline en casse normale).

**Spécifique à `ui-ux-pro-max/reference/ascend-research.md`** :
- ajouter les valeurs : tailles R15 (14, 13, plancher 12), cibles de 40 px sur la web app au téléphone, durées R20.

**Hors skills, à transmettre à Graphic** (DIRECTION.md) :
- unifier le vocabulaire de gravité entre DIRECTION et `RECORD_PLAYER.md` ;
- remplacer l'accent Marine ;
- recaler l'accent Or face à `?` ;
- refaire `themes.txt` en APCA ;
- ajouter une rubrique « Mouvement et son » au § 5.

---

## 10. Limites

- Aucune des deux recherches n'a été testée sur les joueurs d'Ascend. Les transferts vers une app sombre, dense et esport sont des déductions. Les études de première impression portent sur des sites web, surtout clairs, de 2006 à 2013.
- L'échantillon de vérification couvre environ 30 liens sur plus de 200. Trois DOI n'ont pas pu être ouverts : éditeur bloqué, mais références confirmées autrement.
- Les écarts OKLCH entre l'accent Or et `?`, et la teinte exacte de l'accent Marine, sont calculés à l'œil sur les valeurs hex. Graphic doit les mesurer.
- La partie de démo, le lien « chiffre → clips » et le partage public (G 9.3) ont des suites côté Back et vie privée que ce document ne traite pas.
