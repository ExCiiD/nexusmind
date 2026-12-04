# Refonte de l'interface — direction visuelle (étape 1, à valider)

## Mise à jour du 29/11 (réponses de l'utilisateur via le Chief)

- **Police : Sofia Sans retenue.**
- **Trois directions maquettées** pour comparer, avec les mêmes données, la même police et le même thème (Or). Pour chacune : tableau de bord et Mistake Lab, en PNG à côté de ce fichier.
  - A, la partie annotée : `A-partie-annotee-tableau-de-bord.png`, `A-partie-annotee-mistake-lab.png`
  - B, l'habillage esport : `B-esport-tableau-de-bord.png`, `B-esport-mistake-lab.png` (bandeau de score de la dernière partie, barres « instantané contre maintenant » face à face, classement numéroté, étiquettes de gravité pleines)
  - C, le tableau de bord sobre : `C-sobre-tableau-de-bord.png`, `C-sobre-mistake-lab.png` (cartes, rangée de 4 chiffres clés, graphiques et tableau classiques, pastilles de gravité)
  - Avant : `avant-tableau-de-bord.jpg`, `avant-mistake-lab.jpg`
- **Radar « Empreinte de performance » gardé** et restylé dans chaque direction : en A, des traits fins sans remplissage ; en B, une surface d'accent pleine avec les valeurs aux sommets et un gros score ; en C, une surface d'accent légère dans une carte. Le § 5 « on supprime le radar » est **annulé**.
- **Thèmes : les 7 thèmes « régions » sont retirés.** Nouveau thème **Noir** (`theme-noir.png`) : un vrai noir, des gris sans teinte, un accent blanc. ground #000000 · surface #0E0E0E · raised #181818 · rule #262626 · rule-strong #3D3D3D · field #6E6E6E · text-hi #F2F2F2 · text #BEBEBE · text-low #8C8C8C · accent #FFFFFF. Contraste AA : la paire texte ou donnée la plus faible est à 6.25:1 sur ground, 5.74:1 sur surface et 5.28:1 sur raised. Le contour de champ est à 3.48:1 au moins, le texte sur accent à 21:1. **Proposition : le Noir remplace Graphite**, trop proche. Les thèmes seraient alors Or (défaut), Noir, Marine et Forêt.
- Les tryouts (étape 2) attendent le choix de la direction.

## Système de design v2 (refonte complète, 29/11) — à valider

Demande : DECISIONS 29/11 « Refonte graphique complète » et « ton, titre, police du site, accès bêta ». Règles suivies : `docs/design/CONCLUSION_RECHERCHE_UIUX.md` (R1 à R59). **Cette partie prime sur les §§ 3 à 5 plus bas**, gardés pour l'historique. Maquettes : Penpot, page « Refonte — direction », ligne y = 8000 ; PNG dans `v2/`. Contrastes : `themes.txt` (refait, APCA et WCAG).

### V1. Vocabulaire de gravité (un seul, partout)

Le même mot, le même glyphe et la même couleur dans le lecteur, la Revue, le Labo d'erreurs, le tableau de bord, la fiche joueur et le site. Le mot « critique » disparaît : il voulait dire `?` ici et `??` dans le lecteur.

| Glyphe | Mot | Valeur stockée | Couleur | Seuil proposé (coût de la game) |
|---|---|---|---|---|
| `??` | fatale | `severity = 3` | `fatale` (rouge corail) | 1 000 g équivalents ou plus, ou un objectif majeur perdu (Baron, Soul, inhibiteur) |
| `?` | grave | `severity = 2` | `grave` (orange) | 400 à 999 g, ou un dragon, un Herald ou une tour |
| `?!` | moyenne | `severity = 1` | `text` (neutre) | 150 à 399 g |
| `·` | anodine | détection seulement | `text-low` | moins de 150 g ; visible en vue détaillée seulement |
| `○` | occasion manquée | catégorie à part, pas une gravité | `text`, anneau creux | ce qui n'a pas été fait (objectif libre non pris, kill possible laissé) ; ne compte pas dans les erreurs |
| `!` | bon moment | positif | `win` | rare : un moment qui a gagné 400 g ou plus, ou un objectif |

- Les seuils sont une **proposition à caler avec Engine** ; une fois fixés, ils sont publiés dans l'app (info-bulle de l'en-tête du Labo et page d'aide) (R39).
- Pour un tag manuel, le joueur choisit la gravité ; les seuils s'affichent en aide sous le choix.
- Le glyphe double toujours la couleur ; le mot reste en info-bulle et pour les lecteurs d'écran. Sur une timeline, **la hauteur du repère double aussi la gravité** (`??` 12 px, `?` 9 px, `?!` 6 px, `·` 3 px) (R8).
- Dans le code, `SEVERITY_GLYPH` (`src/components/Recording/annotation.ts`) ne change pas ; seuls les mots (« Mineure / Standard / Critique » → « moyenne / grave / fatale ») et les couleurs changent.

### V2. Couleur : quatre thèmes construits ensemble

**Méthode** : une seule échelle de luminosité OKLCH pour Or, Marine et Forêt ; seuls changent la teinte des fonds (chroma 0,014 à 0,04) et l'accent (R31). Noir garde un vrai noir (décision du 29/11) : son échelle part de 0 puis rejoint les mêmes paliers de texte. Contrôle de chaque paire en APCA et WCAG 2.2 (R34) : `themes.txt`.

| Token | Rôle | L OKLCH | Or (défaut) | Noir | Marine | Forêt |
|---|---|---|---|---|---|---|
| ground | fond de l'app | 0,160 (Noir 0) | #110C07 | #000000 | #070E15 | #090F0C |
| surface | panneaux, barre latérale | 0,200 (Noir 0,180) | #1C150C | #121212 | #0E1721 | #0F1814 |
| raised | survol, sélection, menus | 0,245 (Noir 0,230) | #281F14 | #1D1D1D | #15222E | #17241E |
| rule | lignes de tableau | 0,310 | #392E21 | #2E2E2E | #233241 | #25342D |
| rule-strong | séparation de zones de travail | 0,465 | #655746 | #585858 | #495B6F | #4C5E56 |
| field | contour de champ, texte désactivé | 0,585 | #877969 | #7A7A7A | #6C7E91 | #6F8178 |
| text-low | secondaire : métadonnées, axes, en-têtes de colonnes | 0,775 | #C0B4A6 | #B4B4B4 | #A8B8C9 | #ABBAB3 |
| text | texte courant, libellés | 0,865 | #DBD1C5 | #D1D1D1 | #C7D4E2 | #CAD6D0 |
| text-hi | titres, valeurs, ce qui compte | 0,945 (Noir 0,920) | #F3ECE3 | #E4E4E4 | #E5EEF8 | #E6EFEB |
| accent | état actif seulement | — | #F3DE8C or pâle | #E8E8E8 (aplat seulement) | #A9E4E7 glacier | #EDD8AE sable |
| on-accent | texte sur accent | — | #110C07 | #000000 | #070E15 | #090F0C |

**Couleurs de données, identiques dans les 4 thèmes** : `fatale` #FF9587 (et défaite, toujours avec D) · `grave` #FFB774 · `win` #75D78D (victoire avec V, et `!`) · `blue` #81BCEF (côté bleu, gold devant) · `behind` #D19D86 (gold derrière, courbe seulement, jamais du texte).

**Ce qui change par rapport au § 4** :
1. **Les trois niveaux de texte sont nettement plus clairs.** Mesurés en APCA, les anciens `text` et `text-low` étaient sous Lc 60 (texte courant illisible le soir sur écran de jeu). Ils passent à Lc 77 à 79 et Lc 60 à 62. La hiérarchie vient alors surtout de la taille et de la graisse (V3), pas d'un gris éteint.
2. **Or : l'accent devient un or pâle plus jaune** (#D4A24C, teinte 79° → #F3DE8C, teinte 95°). `grave` glisse vers l'orange (teinte 63°). Écart accent / `grave` : ΔE OK 0,092 et ΔL 0,067, donc distincts aussi en niveaux de gris (R9). Avant : 21° d'écart de teinte et la même luminosité. **Règle d'usage** : sur Or, l'accent ne colore jamais une ligne qui porte un glyphe ; une ligne sélectionnée prend `raised` et son texte passe en `text-hi`.
3. **Marine : l'accent lavande (#A99BFF, 289°) est remplacé par un glacier** (#A9E4E7, teinte 200°), hors de la zone 230 à 290° (R25). Fonds en bleu marine peu saturé (teinte 250°, chroma 0,03 au plus), pas en bleu roi.
4. **Noir** : texte principal à #E4E4E4 (jamais de blanc pur sur le noir, R32), accent blanc cassé en aplat seulement (bouton principal, barre d'onglet actif), jamais en texte de lien.
5. **Forêt** : la victoire (#75D78D, chroma 0,14) se détache des fonds verts, dont la chroma ne dépasse pas 0,03.

**APCA, résultats** (détail dans `themes.txt`) : `text-hi` Lc 93 à 96 ; `text` Lc 77 à 79 ; `text-low` Lc 60 à 62 ; accent Lc 84 à 87 (Noir 91) ; `grave` 70 à 72 ; `win` 68 à 70 ; `blue` 61 à 63 ; contour de champ 30 à 32 ; `rule-strong` 15,6 à 17,5 ; texte sur accent Lc 86 et plus. **Une exception assumée** : `fatale` sur `raised` est à Lc 58,7 (60 sur ground et surface). Le rouge est la teinte la plus sombre en luminance : plus clair, il devient rose. Le glyphe `??` est toujours en 700, 15 px au moins, et une ligne sélectionnée garde aussi le mot en info-bulle.

**Séparations entre couleurs de données** (ΔE OK) : `fatale` / `grave` 0,093 ; `grave` / `win` 0,182 ; `win` / `blue` 0,179. La forme du glyphe reste le premier signal (R8).

**Site vitrine** (décision du 29/11, « aligne ») : le site et la web app prennent le même accent et les mêmes tokens que le thème Or de l'app. Front met à jour le contrôle du build du site, qui comparait sa palette à l'ancien Or (#D4A24C).

### V3. Typographie (R12 à R16)

Sofia Sans et Sofia Sans Condensed seulement. **Pas de mono, pas de capitales** (logo excepté), `tnum` sur tout chiffre, valeur et unité séparées par une espace insécable.

| Rôle | Police | Taille / interligne | Graisse | Couleur |
|---|---|---|---|---|
| Score du bandeau | Condensed | 44 / 44 | 800 | text-hi |
| Titre de page | Condensed | 32 / 36 | 700 | text-hi |
| Chiffre clé (un par zone) | Condensed | 24 / 28 | 700 | text-hi |
| Titre de section | Condensed | 20 / 26 | 700 | text-hi |
| Titre de panneau, de groupe | Sofia Sans | 16 / 22 | 600 | text-hi |
| Interface et texte | Sofia Sans | 14 / 20 | 400, 500 | text |
| Tableau dense, chiffres | Sofia Sans | 13 / 18 | 500 | text, text-hi pour la valeur clé |
| En-tête de colonne | Sofia Sans `smcp` | 12 / 16 | 600 | text-low |
| Métadonnée (plancher absolu) | Sofia Sans | 12 / 16 | 500 | text-low |
| Touche `kbd` | Sofia Sans dans un cadre `rule-strong`, rayon 4 | 12 / 16 | 600 | text |

- Aucune graisse sous 400, et pas de 400 sous 14 px : les tailles 12 et 13 sont en 500 au moins.
- Plus d'espace au-dessus d'un titre qu'en dessous (24 au-dessus, 8 en dessous pour une section).
- Heures, durées et timestamps en Sofia Sans `tnum` (« 14:22 », « 31:05 »), jamais en mono.

### V4. Espacement, rayons, élévation

- **Grille de 4 px** ; échelle 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64. 8 à 12 dans un groupe, 24 entre zones, 32 à 48 entre sections de page.
- **Lignes** : 36 px (32 en densité compacte, 40 sur téléphone pour la web app, R59).
- **Rayons** : 6 px pour les surfaces et contrôles, 4 px pour les puces et `kbd`, plein pour les avatars seulement.
- **Élévation** : ground → surface → raised, par la valeur. Une seule ombre `0 8px 24px rgb(0 0 0 / .45)` pour les menus, pop-overs et toasts. Aucune lueur, aucun reflet de bord, aucun dégradé (R25, R33).
- **Filets** : `rule` pour les lignes d'un tableau, `rule-strong` pour séparer des zones de travail (lecteur, timeline, panneau). Jamais un cadre décoratif autour d'un bloc (R30).
- **Largeurs** : barre latérale 232 px (64 repliée) ; colonne de contexte 320 px ; contenu de lecture 720 px au plus.

### V5. Mouvement et son (R17 à R24)

| Token | Durée | Usage |
|---|---|---|
| `--dur-0` | 0 ms | tout ce qui vient du clavier, onglets, filtres, tri, ouverture d'une ligne, `[` `]` |
| `--dur-1` | 100 ms | retour d'un geste : couleur au survol, pression (`scale(0.97)`) |
| `--dur-2` | 180 ms | menus, pop-overs (depuis `scale(0.95)` et l'origine du bouton), info-bulles |
| `--dur-3` | 240 ms | panneaux et tiroirs |
| `--dur-4` | 400 ms | plafond pour un grand trajet (changement de page animé : aucun par défaut) |

- **Courbes** : `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` pour entrer ; `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` pour ce qui bouge à l'écran. La sortie dure les trois quarts de l'entrée. Transform et opacity seulement ; tout mouvement est interruptible.
- **Info-bulle** : 400 ms d'attente la première fois, puis aucune attente ni animation au survol suivant (pendant 300 ms).
- **Le seul moment orchestré** : au premier affichage du verdict d'une game (tableau de bord et Revue), la courbe de gold se trace de gauche à droite en 700 ms (`--ease-in-out`), et chaque glyphe apparaît quand la ligne passe à son heure (120 ms, opacité et `scale(0.9 → 1)`). Une fois par game, jamais au retour sur l'écran. C'est la seule exception au plafond de 400 ms.
- **Interdits** : fade-up par section, survol animé des lignes, points qui pulsent, compteurs qui défilent, confettis. **Seul mouvement permanent** : l'indicateur d'enregistrement (une pulsation d'opacité toutes les 2 s).
- **Chargement** : squelette statique de la même forme que le résultat entre 1 et 10 s ; au-delà, des étapes nommées (« Timeline ✓ · Détection 3/7 · Prêt »).
- **Mouvement réduit** : `prefers-reduced-motion` et un réglage dans Apparence. Les deux coupent tout sauf les changements d'opacité de 100 ms ; la courbe s'affiche directement tracée.
- **Son : aucun.** Ni sur la navigation, ni sur les erreurs. Option possible plus tard, en opt-in : un seul son « review prête », jamais quand LoL est au premier plan (R23).
- **Célébration** : seulement pour un objectif atteint ou un bloc réussi, 250 à 400 ms, sobre : le chiffre passe en `win` et un `!` apparaît (R24).

### V6. Composants

- **Boutons** : 3 variantes et 2 hauteurs (36 et 32 en barre d'outils), rayon 6, texte 14/600.
  - *principal* : aplat accent, texte on-accent ; **un seul par zone** ;
  - *secondaire* : contour `rule-strong`, texte text-hi ;
  - *texte* : sans cadre, texte `text`, souligné au survol ;
  - *destructif* : un secondaire au texte `fatale`, jamais un aplat rouge ;
  - états : survol (principal L + 0,03, secondaire fond `raised`), pression `scale(0.97)`, focus en anneau 2 px accent décalé de 2 px, désactivé en `field` sans fond.
- **Onglets** : texte 14/500 `text`, l'actif en `text-hi` 600 avec un trait accent de 2 px dessous ; pas de fond en pilule ; le compte en texte (« Erreurs 12 »). **Contrôle segmenté** pour 2 à 4 états exclusifs : cadre `rule-strong`, segment choisi en `raised` et `text-hi`.
- **Tableaux** : en-tête collant (12/16 `smcp`, `text-low`), lignes de 36 ou 32 px séparées par `rule`, chiffres à droite en `tnum` avec des décimales fixes par colonne, colonne d'identifiant figée, survol en `raised`, tri sur chaque colonne numérique (flèche à côté de l'en-tête trié), sélection en `raised` + texte `text-hi` (jamais de bordure colorée sur un côté) (R41).
- **Puces** : seulement pour les filtres cliquables. 28 px, rayon 4, contour `rule` ; active : fond `raised`, contour `rule-strong`, `text-hi`, avec « × » pour retirer. Un statut n'est jamais une puce : c'est un mot coloré sur la ligne.
- **La ligne annotée** (l'objet signature) : heure 13 `tnum` `text-low` sur 44 px · glyphe 16/700 sur 24 px · fait en 14 `text` · conséquence à droite en 13/500 `tnum` `text-hi` (« −1 120 g »). Elle s'ouvre sur le clip au bon timestamp (R40).
- **La mini-frise** (historique, Labo, fiche joueur) : 160 × 16 px, la durée de la game en filet `rule-strong`, un repère par moment dont la hauteur et la couleur suivent la gravité, `!` au-dessus de la ligne. Info-bulle au survol avec la ligne annotée.
- **Le bandeau de score** (emprunté à B, le moment fort du tableau de bord) : V ou D, champion détouré, K/D/A en Condensed 44/800, CS/min, durée, puis les 3 moments en lignes annotées. Le score se dit « score de la game », jamais un rang (R49).
- **États** :
  - *vide* : l'état du système en 16/600, une phrase, une action. Pas d'illustration. (« Aucune game enregistrée. L'enregistreur est prêt : ta review arrive 90 s après la fin de ta prochaine game. » + « Ouvrir la partie de démo ».)
  - *chargement* : squelette de la même forme en `raised`, puis étapes nommées.
  - *erreur* : ce qui s'est passé, pourquoi, ce qui est gardé, une action (« Impossible de charger la timeline : Riot ne répond pas. Tes notes sont gardées. » + « Réessayer »). La couleur `fatale` seulement sur le mot, jamais sur le bloc.

### V7. Ce que Front doit retenir pour le code

- Les tokens ci-dessus remplacent `--hextech-*` ; les 4 thèmes ne diffèrent que par les valeurs du tableau V2.
- `SEVERITY_COLOR` et `DATA_COLOR` (`annotation.ts`) prennent les nouvelles couleurs de données ; `LAYER_STYLE` (`PlayerBarV2.tsx`) passe sur les tokens.
- Les libellés i18n « Mineure / Standard / Critique » deviennent « moyenne / grave / fatale » (FR) et « inaccuracy / mistake / blunder » (EN, le vocabulaire d'échecs que les joueurs connaissent).

Graphic Design, 29/11/2026. Demande de l'utilisateur : « Modernise entièrement
l'app (encore des retours que l'app fait IA slop). Revoit la police générale.
Ajoute des thèmes sombres. » **Rien n'est codé avant la validation.**
Maquettes : Penpot, page « Refonte — direction » (planches Audit, Typographie,
Thèmes ×4, Règles, Avant / après ×3). Contrastes : `themes.txt` à côté de ce
fichier.

## 1. Audit : ce qui fait « IA slop » (harnais, 1440×900, thème Or)

| # | Motif | Où | Pourquoi ça fait généré |
|---|---|---|---|
| A1 | **Tout est une boîte** : même cadre brun, même titre en capitales condensées précédé d'une icône, empilés en colonnes | Tableau de bord (Calibration flash, Session, Session objective progress, Last game, Biggest stat changes, Recurring mistakes, My team, Performance footprint) ; Mistake Lab (Coach's verdicts, Ranked by frequency, Trend, Vision & map, Latest moments) | La hiérarchie est plate : rien ne dit ce qui compte d'abord. C'est le gabarit « grille de cartes » de toutes les interfaces générées. |
| A2 | **Capitales condensées partout** (Big Shoulders 800 sur chaque h1-h3) : « WELCOME BACK, EXCIID », « SESSION OBJECTIVE PROGRESS », « BIGGEST STAT CHANGES » | Toutes les pages | L'app crie en permanence ; les titres de section pèsent autant que le titre de page. |
| A3 | **Kickers numérotés et texte espacé en capitales** : « 01 // PRACTICE », « 02 // ANALYSIS & DATA » en mono | Barre latérale | Tic typique (étiquette au-dessus d'un titre, numérotation décorative). |
| A4 | **Pastilles partout** : DELIBERATE PRACTICE, ACTIVE SESSION, FOCUS, PREP, READY, AUTO, compteurs, deltas « ▲ +45.6 » | Tableau de bord, barre latérale, Mistake Lab | Le statut devient du décor ; plus rien ne ressort. |
| A5 | **Tuiles « gros chiffre + petit libellé »** alignées par 5 | Mistake Lab (Tagged mistakes, Per game, Fatal, #1 mistake, Most affected phase) ; tableau de bord (Avg KDA, Obj. success…) | Le gabarit « hero metric » ; les 5 chiffres ont le même poids alors qu'un seul compte. |
| A6 | **Codes couleur multiples sans rôle unique** : pastilles rouge / jaune / orange / bleu des familles, plus or, plus vert, plus tiers | Calibration flash, Ranked by frequency, Recurring mistakes | L'or sert à la fois d'accent, de « moyenne » et de bouton ; la couleur ne veut plus rien dire. |
| A7 | **Bordure colorée sur un côté / contour accentué** | Carte « FOCUS » (contour orange), cartes « Recurring mistakes », moment actif | Motif de mise en avant automatique. |
| A8 | **Cartes dans des cartes** | Mistake Lab : Team rule › Training goal ; Latest moments ; My team › Next scrim | Profondeur sans raison. |
| A9 | **Graphiques décoratifs** : radar « Performance footprint », barres de progression « Prev. snapshot / Now » avec valeur barrée | Tableau de bord | Le radar ne se lit pas ; les barres répètent le chiffre à côté. |
| A10 | **Lueurs et dégradés dans le code** : `.gold-glow`, `.hextech-glow`, `.text-gradient-gold`, fond d'image texturé assombri | `src/index.css`, fond de l'app | Interdit par le site (`site/DESIGN.md`), encore présent dans l'app. |
| A11 | **Lobby vide autour des cartes** : 5 cartes flottent au centre d'un grand vide, sans contexte (prochain scrim, forme, rôle, titulaire/sub) | Team Lobby | Les cartes sont réussies ; la page autour ne travaille pas. |
| A12 | **8 thèmes qui ne changent que la teinte** (Piltover, Noxus, Ionia…) et dont 7 ratent le contraste AA (`DESIGN_STATE.md` § 4) ; noms de lieux du jeu | Réglages › Apparence | Recoloriage automatique, pas des thèmes construits. |
| A13 | **Densité incohérente** : lignes de 28 px dans « Ranked by frequency », blocs de 400 px pour 3 lignes dans « Calibration flash » | Tableau de bord, Mistake Lab | Pas d'échelle d'espacement suivie. |

## 2. Direction : « la partie annotée »

Monde : la **notation d'une partie d'échecs commentée** (le carnet de partie,
les livres d'analyse, la revue « coup par coup » que les joueurs connaissent
par chess.com). C'est exactement le mécanisme d'Ascend : revoir une partie,
noter chaque moment, en juger la gravité. Le monde ne prête que quatre choses
(type, palette, densité, un geste signature) ; la navigation et les contrôles
restent ceux d'une app de bureau standard.

- **Geste signature : la ligne annotée.** Chaque moment s'écrit comme un coup
  annoté : `14:32  Mort isolée, bot  ??  −1 120 g`. Heure en chiffres
  tabulaires, fait en texte, **glyphe de gravité**, conséquence chiffrée.
  Glyphes : `??` fatale · `?` critique · `?!` moyenne · `·` anodine · `!` bon
  moment. Le glyphe double toujours la couleur (jamais la couleur seule) et
  le libellé reste en info-bulle et pour les lecteurs d'écran.
- **La courbe de partie** : l'écart de gold sur la durée de la game, fine,
  avec les glyphes posés aux heures des moments. Elle apparaît sur la dernière
  partie (tableau de bord), sur chaque occurrence (Mistake Lab) et dans la
  Review.
- **Densité** : des listes et des tableaux alignés plutôt que des cartes ; une
  colonne principale qui se lit de haut en bas, une colonne de contexte.

Relevé par les challengers écartés (une discipline chacun) :
- *Mur de vignettes (streaming)* : l'art des champions (détourés) est la
  seule image saturée ; le chrome ne lui fait jamais concurrence.
- *Spécimen typographique* : une seule famille, une échelle stricte ; la
  hiérarchie vient de la taille et de la graisse, pas des capitales.
- *Carte d'orientation* : une couleur réservée à « ce qui est actif »
  (l'accent du thème), jamais décorative.
- *Plan de zoo* : aplats seulement, aucun dégradé, aucun grain, aucune lueur.
- *Pochette de billets* : un statut s'imprime sur la ligne (« Revue »,
  « Retenu », « Refusé ») ; ce qu'on retire est barré avec « Annuler », pas
  escamoté.
- *Champ de données* : tous les chiffres en tabulaire, alignés à droite ;
  oser la densité des tableaux.

Alternative (choix de Graphic Design, plus familière) : **habillage de
diffusion esport** (bandeaux de stats des retransmissions). Risque : c'est ce
que font la plupart des outils gaming, donc moins distinct. Porte de sortie
standard : un tableau de bord sombre « SaaS » classique, bien exécuté.

## 3. Police

**Proposition A (recommandée) : Sofia Sans, en superfamille** (Lettersoup,
SIL Open Font License, Google Fonts, auto-hébergeable en woff2 variable).
- Titres : **Sofia Sans Condensed** 700, en casse normale (fini les capitales
  partout) ; titre de page 32/36, section 20/26.
- Texte : **Sofia Sans** 400 / 500 / 600, 14/20 pour l'interface, 13/18 pour
  les tableaux denses.
- Chiffres : `font-feature-settings: "tnum"` (vérifié dans le fichier :
  tnum, pnum, frac, smcp, case) ; petites capitales (`smcp`) pour les
  en-têtes de colonnes au lieu du texte espacé en capitales.
- **JetBrains Mono retirée** de l'interface (chiffres tabulaires de Sofia
  Sans à la place) ; gardée seulement pour un identifiant technique.
- Une seule famille (2 fichiers variables) remplace Big Shoulders + Inter +
  JetBrains Mono.

**Proposition B : Archivo** (Omnibus-Type, OFL, axe de largeur 62-125) :
titres en Archivo 700 à largeur 75, texte en Archivo 100 ; tnum et zéro
barré disponibles. Plus neutre, un peu plus « technique ».

Big Shoulders reste la police du logo et du site (le site garde sa direction).

## 4. Thèmes

Le thème **Or** (actuel, palette du site) reste par défaut, valeurs
inchangées (le build du site vérifie qu'ils ne dérivent pas). Trois thèmes
sombres en plus, construits (surface, filets, 3 niveaux de texte, accent),
pas recoloriés :

| Token | Or (actuel) | Graphite | Marine | Forêt |
|---|---|---|---|---|
| ground | #0D0A06 | #0F1011 | #0A0F1A | #0A110E |
| surface | #1C140C | #161719 | #101726 | #0F1915 |
| raised | #2A1D11 | #1E2023 | #172033 | #16221D |
| rule | #3A2C18 | #2A2D31 | #222D44 | #21302A |
| rule-strong | #6B5330 | #464A50 | #3A4866 | #3A4D44 |
| field (contour des champs) | #7E6847 | #6B7078 | #5B6A8C | #5A7066 |
| text-hi | #F5E3BE | #EDEAE3 | #E6EBF5 | #E8EEE6 |
| text | #B5A68C | #BDBCB7 | #B4BDCF | #B6C2B8 |
| text-low | #978769 | #8E8E8A | #8590A8 | #869488 |
| accent | #D4A24C | #EDEAE3 (ivoire) | #A99BFF (lavande) | #E3CF9B (sable) |
| on-accent | #0D0A06 | #0F1011 | #0A0F1A | #0A110E |

**Couleurs de données, identiques dans tous les thèmes** : victoire #74C27A ·
défaite #F0705F · fatale #F0705F + `??` · critique #EE9A55 + `?` · moyenne =
text + `?!` · anodine = text-low + `·` · côté bleu #6C9BD2 (déjà validé).

**Contrastes (WCAG 2.2) vérifiés** sur ground, surface et raised de chaque
thème : tous les textes, l'accent et les couleurs de données ≥ 4.5:1
(minimum : 4.67 Or, 4.97 Graphite, 5.08 Marine, 5.16 Forêt) ; contours de
champs ≥ 3:1 ; texte sur bouton d'accent 8.05 à 15.85. Détail ligne par ligne
dans `themes.txt`.

**Question à l'utilisateur** : retirer les 7 thèmes « régions » actuels
(Piltover, Noxus, Ionia, Shurima, Freljord, Zaun, Void), qui ratent l'AA et
portent des noms de lieux du jeu, et ne garder que les 4 ci-dessus ? (Un
joueur qui en utilise un bascule sur Or.)

## 5. Règles de la refonte

**Espacement** : grille de 4 px ; échelle 4 · 8 · 12 · 16 · 24 · 32 · 48 ;
plus d'espace au-dessus d'un titre qu'en dessous ; 24 px entre zones, 8-12
dans un groupe. Lignes de tableau 36 px (32 en dense).

**Rayons** : 6 px pour les surfaces et contrôles, 4 px pour les puces, plein
pour les avatars seulement (plus de pilules partout).

**Élévation** : trois plans seulement (ground, surface, raised) séparés par la
valeur, pas par l'ombre. Une seule ombre, réservée aux menus, pop-ups et
toasts : `0 8px 24px rgb(0 0 0 / .45)`. Pas de lueur.

**Couleur** : l'accent marque uniquement l'état actif (page courante, onglet,
sélection, bouton principal, session en cours). Les données portent leurs
propres couleurs, toujours doublées d'un glyphe ou d'un mot.

**Ce qu'on supprime** :
1. Capitales condensées sur tous les titres (casse normale ; capitales
   réservées au logo).
2. Kickers « 01 // … » de la barre latérale (groupes séparés par un filet et
   un libellé en petites capitales).
3. `.gold-glow`, `.hextech-glow`, `.text-gradient-gold`, `.hextech-border`,
   et le fond texturé par défaut (l'image de fond reste une option du joueur).
4. Les pastilles décoratives : un statut devient du texte coloré sur la
   ligne ; les pastilles restent pour les filtres cliquables.
5. Les cartes dans des cartes ; la bordure d'un seul côté.
6. Les rangées de tuiles « gros chiffre » : un chiffre principal par zone,
   les autres en ligne de tableau.
7. Le radar « Performance footprint » du tableau de bord (remplacé par la
   liste des écarts les plus forts).
8. Les icônes devant chaque titre de section.

**Ce qu'on garde** : logo « A d'éclats », cartes joueurs du Lobby et leurs
fonds, lecteur et barre du lecteur (déjà validés), toutes les fonctions et
textes existants.

## 6. Écrans maquettés (Penpot, avant / après)

1. **Tableau de bord** : en tête la session en cours (objectif, parties,
   prochaine action) ; puis la dernière partie en courbe annotée ; colonne de
   droite : équipe (prochain scrim) et conseils ; erreurs récurrentes en
   lignes annotées.
2. **Mistake Lab** : une barre de filtres (période, rôle, champion, tier) ;
   classement en tableau dense avec glyphes de gravité ; panneau de détail à
   droite avec la courbe de la partie et les occurrences.
3. **Lobby d'équipe** : les cartes gardées, la page autour donne le contexte
   (prochain événement, titulaires / subs, forme récente de chacun).

## Étape 2 — Tryouts (29/11, direction A, thème Or)

Contrat suivi : `docs/contracts/tryouts.md`. Penpot, page « Refonte — direction », ligne y = 4840.

| PNG | Contenu |
|---|---|
| `tryouts-1-essais-fiche.png` | Page Essais : liste groupée par statut (En essai, Invité, Retenu, Refusé replié) et fiche d'un invité. La fiche montre le statut en contrôle segmenté, le rôle visé, la période, les parties flex et scrim avec l'équipe (V/D, champion, KDA, coéquipiers), les évaluations et les notes. |
| `tryouts-2-ajout-candidat.png` | Ajout par Riot ID ou lien op.gg dans la colonne de droite. La lecture du lien s'affiche en direct (`parseGuestInput`), la région vient du lien, puis on choisit le rôle, le statut de départ, la période et les notes. |
| `tryouts-3-etats.png` | Les états : compte trouvé, introuvable chez Riot, erreurs de saisie (no_tag, multi, invalid), recherche en attente avec Relancer, doublon/conflit/limite, aucune partie commune, chargement, page vide, analyste en lecture seule, choix titulaire/sub après Retenu, proposition de fusion à confirmer par le staff. |
| `tryouts-4-lobby-titulaires-subs.png` | Lobby : cartes des titulaires, liste Subs, liste Sans rôle avec le badge Invité, rôle modifiable au survol par le staff (Titulaire / Sub / Sans rôle), fusion proposée et compte à vérifier. |
| `tryouts-5-stats-selecteur.png` | Stats d'équipe à plus de 5 joueurs : « Joueurs affichés : 5 sur 9 », menu groupé Titulaires (cochés par défaut) / Subs / Invités, « Revenir aux titulaires ». Les totaux de l'équipe ne changent pas. |

Choix à valider : pas de bouton « Ignorer » sur la fusion, parce que le contrat n'en prévoit pas. La proposition reste tant que le staff ne confirme pas.

### Retouche du 29/11 : grille par lane et onglet SoloQ

| PNG | Contenu |
|---|---|
| `tryouts-1-essais-fiche.png` (mis à jour) | La section des parties passe en onglets Équipe / SoloQ. Les évaluations montrent la moyenne Technical, Tactical et Mental, la moyenne générale (en accent) et le critère le plus faible de la grille du rôle visé. |
| `tryouts-1b-fiche-soloq.png` | Onglet SoloQ : bilan des 20 dernières classées solo, puis un tableau (résultat, date, champion, rôle, K/D/A, CS/min, durée). 12 lignes sont visibles, avec « 8 parties de plus ». |
| `tryouts-6-evaluation-jungle.png` | Saisie d'une évaluation avec la grille Jungle : 10 critères sous Technical, Tactical et Mental, une note de 1 à 5 par critère, une note facultative par critère, la moyenne par famille, et un critère libre. Un critère non noté n'entre pas dans la moyenne. |
| `tryouts-3-etats.png` (mis à jour) | Nouvelle section « Onglet SoloQ » : chargement, aucune partie, compte pas encore vérifié avec Relancer. |

Correction (décision de l'utilisateur) : l'onglet SoloQ affiche les **12** dernières classées solo, pas 20. Sous la liste, un bouton « Chercher plus de parties » en charge 12 de plus à chaque clic. États du bouton (`tryouts-3-etats.png`) : chargement (« Recherche… », bouton désactivé) et plus rien (« Plus d'autres parties classées solo sur ce compte. », le bouton disparaît).

## Étape 2 — maquettes v2 (lot 1 : coque et tableau de bord)

Penpot, page « Refonte — direction », ligne y = 9400. PNG : `v2/1-coque-tableau-de-bord.png` (thème Or, 1440 × 900).

- **Coque** :
  - barre latérale en `surface`, groupes Entraînement, Analyse et Équipe avec un petit libellé, sans numérotation ;
  - la page active est le seul accent (texte or sur `raised`) ;
  - les badges sont en texte (« 2 en attente »).
  - En-tête : titre de page en Condensed 32, recherche avec `Ctrl K`, état de l'enregistreur.
- **Tableau de bord**, dans l'ordre de lecture :
  - #1 la session (objectif, « 2 / 3 », bouton principal « Revoir la dernière game »), puis le bandeau de score de la dernière game : K/D/A, trois chiffres avec ta base, la courbe de gold annotée et ses 3 moments, chacun avec son clip ;
  - #2 les erreurs récurrentes en tableau : games, par game, ta base, tendance en mots ;
  - puis les dernières games avec leur mini-frise.
  - Colonne de droite : l'équipe (prochain scrim, dispos), le progrès chiffré et la série hebdo discrète, l'empreinte en traits fins avec les valeurs exactes, le conseil en texte simple.

### Lot 2 : Labo d'erreurs, Statistiques, Paramètres

Penpot, même ligne y = 9400.

- **`v2/2-labo-erreurs.png`** :
  - une seule barre de filtres, avec un contrôle Erreurs / Occasions manquées et le lien « Seuils des glyphes » ;
  - le verdict en un chiffre ;
  - le tableau trié par coût moyen (la gravité suit le coût) ;
  - la répartition par phase en barres ;
  - les raccourcis `[` `]` et `Entrée`.

  Panneau de détail :
  - la définition et le seuil de l'erreur ;
  - la courbe de la game de l'occurrence, puis l'occurrence et son clip ;
  - les autres occurrences en lignes ;
  - le carnet du coach, où la note humaine et la détection automatique sont dans la même grammaire avec leur auteur.

  Le lien Clip d'une ligne qui porte un glyphe n'est jamais en accent (R9).
- **`v2/3-statistiques.png`** :
  - 3 onglets (Analyse, Progression, Succès) et une barre de filtres collée en haut ;
  - le verdict ;
  - un tableau d'indicateurs à la place des tuiles : valeur, plage habituelle (barre et trait), référence Emerald mid, tendance en mots ;
  - le pool, avec les petits échantillons atténués ;
  - à droite : l'avance à 15:00 contre le résultat (un point par game), le winrate par durée avec son n, et le tilt (une pause proposée, jamais de blocage).
- **`v2/4-parametres-apparence.png`** :
  - navigation latérale par section ;
  - réglages ligne par ligne, sans carte ;
  - thèmes montrés par un vrai aperçu (ligne annotée, courbe, bouton) ;
  - densité, mouvement réduit, glyphes sur la courbe, son coupé, image de fond désactivée par défaut, langue.

### Lot 3 : connexion, onboarding, Coaching › Joueurs

Penpot, même ligne y = 9400 (x = 7600, 9120, 10640).

- **`v2/5-connexion.png`** (connexion web et desktop) :
  - à gauche, la promesse en grand (« Ce qui t'a coûté la partie, coup par coup. ») et un extrait réel de partie annotée : la courbe, ses 3 glyphes, et les 3 lignes triées par coût ;
  - à droite, le formulaire e-mail → code à 6 chiffres. Le bouton principal est net dès le départ, et le champ du code reste inactif tant que le code n'est pas envoyé ;
  - un sélecteur FR / EN avant connexion ;
  - « Télécharger pour Windows » en lien secondaire, sans numéro de version (A-26) ;
  - la mention de non-affiliation à Riot est traduite.
- **`v2/6-onboarding-compte.png`** (étape 2 sur 3) :
  - les 3 étapes en texte simple, avec une coche pour l'étape faite ;
  - un champ Riot ID (le tag est atténué) et un sélecteur de serveur ;
  - le compte trouvé (rang, rôles, nombre de parties) avec « Pas toi ? Changer » ;
  - Continuer en bouton principal, Retour en bouton secondaire ;
  - pas de dégradé ni de capitales (A-20).
- **`v2/7-coaching-joueurs.png`** (A-16), sur trois colonnes :
  - **roster** : un point de couleur signale une alerte ;
  - **dossier** :
    - l'alerte en une phrase chiffrée ;
    - le plan, avec la date au seul format JJ/MM et l'avancement en parties ;
    - les objectifs assignés en tableau (actuel, cible, échéance, état) ;
    - les notes 1:1 avec leur auteur ;
  - **action** : assigner un objectif, avec la valeur actuelle et la référence Emerald mid pour fixer la cible, la prochaine échéance, et les 2 moments à revoir avant le 1:1.

  Plus de tuiles ni de cartes imbriquées. Le rôle s'affiche « Mid », jamais `MIDDLE`.

Note Penpot : la police « Big Shoulders » de Penpot s'affiche en variante Inline (rayée), quel que soit le poids choisi. Dans les maquettes, le logo et le titre d'accroche utilisent donc Sofia Sans Extra Condensed 800, et les PNG des lots 1 et 2 ont été réexportés avec ce correctif. Dans le code, la police mixte prévue ne change pas (Big Shoulders pour le logo et le H1 du site).

Décision de l'utilisateur (DECISIONS 29/11) : l'interface FR dit « partie », jamais « game ». Le jargon LoL reste en anglais. Les lots 1 et 2 sont corrigés en conséquence.

### Lot 4 : pages d'équipe sur téléphone (375 × 812)

Penpot, ligne y = 10 500. Ces écrans posent la règle responsive commune (`TeamSectionHeader`, `SectionTabs`) ; ce ne sont pas des écrans à part.

- **Coque téléphone** :
  - une barre haute de 56 px : menu, logo, titre de la page, et « ⋯ », qui regroupe les actions secondaires ;
  - les onglets défilent horizontalement si besoin ;
  - toutes les cibles font au moins 40 px.
- **`v2/8-tel-lobby.png`** :
  - l'équipe et son prochain scrim ;
  - les titulaires puis le sub, un joueur par ligne avec sa dispo (« Pas répondu » en `grave`) ;
  - une seule action en bas (« Relancer Nyx »).
- **`v2/9-tel-planning.png`** :
  - une liste par jour, semaine par semaine ;
  - aujourd'hui en accent ;
  - « Rien de prévu » au lieu d'une case vide ;
  - le scrim marqué d'un filet accent ;
  - « Ajouter un événement » en bouton principal en bas.
- **`v2/10-tel-session-equipe.png`** :
  - des onglets G1 / G2 / G3 avec le résultat ;
  - des sections repliables (Moments clés, Joueurs, Draft, Notes du coach) ;
  - le tableau Joueurs défile horizontalement, la première colonne reste fixe.
- **`v2/11-tel-scouting.png`** :
  - l'adversaire et le nombre de parties lues ;
  - « À bannir en premier » en une phrase ;
  - une ligne par joueur : rôle, rang, et ses deux champions les plus joués avec leur nombre de parties ;
  - la source de ces données.

### Lot 5 : les autres écrans de l'app (en cours)

Penpot, ligne y = 11 500. Le lecteur et les essais sont dupliqués 8 000 px plus bas que leurs maquettes A et recolorés en tokens v2.

- **`v2/12-historique.png`** :
  - une barre de filtres et le total (« 41 parties · 23 V, 18 D ») ;
  - un tableau avec une puce V / D, sans fond rouge ou vert sur les lignes ;
  - la mini-frise des moments et le pire moment avec son glyphe ;
  - « Charger 20 de plus ».
- **`v2/13-mon-plan.png`** :
  - le focus de la semaine avec 5 cases tenu / pas tenu ;
  - le plan complet et les objectifs du coach (le même composant que Coaching › Joueurs, en lecture) ;
  - à droite : la prochaine étape (« Lancer une session »), la dernière note du coach, le prochain 1:1.
- **`v2/14-session.png`** :
  - l'objectif de la session ;
  - le compteur « 2 / 3 » en Condensed 44 ;
  - les parties de la session, avec l'objectif tenu ou non ;
  - « Partie 3 : en attente » ;
  - à droite : le clip à revoir entre deux parties (pas de rappel pendant l’écran de chargement : décision de l’utilisateur, DECISIONS 29/11), puis « Terminer la session » en bouton texte.
- **`v2/15-revue.png`** :
  - la file des parties à revoir ;
  - la courbe annotée ;
  - les moments à qualifier : « C'était quoi ? », 4 choix, touches 1 à 4 ;
  - « Valider la revue », avec le nombre de moments restants.
- **`v2/16-scrims.png`** (Sessions d'équipe › Scrims) : un tableau avec la date, l'adversaire, le format, le score, une puce par partie, le moment qui a coûté le plus et les notes. Le prochain scrim apparaît en accent avec l'action « Préparer ».
- **`v2/17-notifications.png`** :
  - un panneau à droite par-dessus la page assombrie ;
  - les notifications groupées par jour, les non lues marquées d'un point accent ;
  - « Tout marquer lu » ;
  - le lien vers les réglages.
- **Lecteur et essais en v2** (`v2/19` à `v2/28`) : ce sont des copies des maquettes A, avec ces changements :
  - couleurs en tokens v2 ;
  - barre latérale v2 ;
  - vocabulaire de gravité V1 (Fatale, Grave, Moyenne au lieu de Critique, Standard, Mineure) ;
  - « Labo d'erreurs », « Retour aux enregistrements ».

  Aucune fonction n'est retirée. Les fichiers :
  - 19 : lecture ;
  - 20 : chargement progressif ;
  - 21 : modes, pop-overs et états ;
  - 22 : fiche d'essai ;
  - 23 : onglet SoloQ ;
  - 24 : ajout d'un candidat ;
  - 25 : évaluation Jungle ;
  - 26 : états ;
  - 27 : Lobby desktop ;
  - 28 : Stats d'équipe avec sélecteur.
- **« partie » partout** : les maquettes des lots 1 et 2 sont corrigées et réexportées (22 textes).
- **`v2/18-draft.png`** (Coaching › Draft, corrige A-1 et A-21) :
  - une barre de phase en une phrase (« Rouge choisit (R2 et R3) », étape 9 sur 20, Ctrl Z) ;
  - les colonnes Bleu et Rouge en français (« Bleu · nous », « Rouge · Kryptos ») ;
  - le slot à remplir est entouré d'accent ;
  - une grille de champions où les pris et bannis sont éteints, une case par bouton (pas de bouton dans un bouton) ;
  - sous la grille, ce que l'adversaire peut prendre, d'après le scouting.

Lot 5 terminé.

### Lot 6 : connexion web et coque web

Penpot, ligne y = 15 800. La connexion desktop et web est `v2/5-connexion.png` (même écran).

- **`v2/29-web-coque-accueil.png`** (WebLayout desktop) :
  - la barre latérale reprend les entrées de `web/src/WebLayout.tsx` en v2 (Accueil, Revues, Équipe, Sessions d'équipe, Stats d'équipe, Coaching, Management), avec la cloche à côté du logo ;
  - en bas, une phrase dit que l'enregistrement se fait dans l'app Windows, avec le lien de téléchargement et le compte ;
  - l'accueil web contient « À faire » (relances, revues, draft), la semaine et la forme de l'équipe (10 puces V / D), et l'erreur d'équipe la plus coûteuse ;
  - le fond texturé est retiré.
- **`v2/30-web-connexion-tel.png`** :
  - l'accroche en 2 lignes, puis le formulaire e-mail et code, avec des cibles de 48 px ;
  - une ligne dit ce que fait la web app sur téléphone ;
  - pas de bouton de téléchargement sur téléphone, seulement « Ouvre ce site sur ton PC ».
- **Navigation téléphone corrigée sur les PNG 8 à 11** : la barre d'onglets en bas de l'écran, comme dans la web app actuelle (Accueil, Revues, Équipe, Coaching, Plus). « Plus » ouvre les autres entrées. Le menu hamburger du lot 4 est retiré.

### Lot 7 : site vitrine

Penpot, y = 16 900. PNG : `v2/31-site-vitrine.png` (1440 × 2640, thème Or, accent #F3DE8C, décision « aligne »).

- **En-tête** : logo, trois liens, FR / EN, « Demander l'accès » en bouton principal.
- **Accroche** : remplacée au lot 8 par « Tout ton post-game, dans un seul outil. » (DECISIONS 30/11). Le reste du texte dit « partie ».
  - Police mixte : Big Shoulders pour le logo et le H1 seulement. Dans Penpot, Sofia Sans Extra Condensed la remplace, à cause de la variante Inline (voir le lot 3).
  - Sous l'accroche, une phrase, puis le CTA et « Voir une partie annotée ».
  - Une ligne de faits près du CTA (R57).
- **La ligne annotée en grand** :
  - la courbe, ses 3 glyphes avec leurs temps, et les 3 lignes avec l'or et le clip ;
  - Front y met une vraie capture de l'app (R10), jamais une illustration.
- **Comment ça marche** : 3 étapes numérotées, sans cartes.
- **Pour les équipes** : 3 lignes (Scrims, Scouting, Essais).
- **Demander l'accès** : un vrai formulaire (Riot ID, région, rôle principal, contact Discord ou e-mail) qui remplace le mailto.
  - Back : stockage Supabase et notification Discord.
  - Cyber : relecture.
- **FAQ** : est-ce un cheat ou un risque de ban, le coût en FPS, SmartScreen.
  - Les éléments entre ‹ › sont à fournir avant publication : le lien vers la règle Riot et la mesure des FPS (R57, pas de promesse sans mesure).
  - « Ascend ne modifie pas le jeu et n'injecte rien dans le client » est à faire confirmer par Back avant publication.

## Lot 8 : positionnement du 30/11 (tout le post-game au même endroit)

Décision de l'utilisateur (DECISIONS 30/11) : Ascend simplifie le travail post-game des tryharders (enregistrer, noter sa review, suivre sa progression au même endroit) et donne un cadre aux novices. « Les trois moments » est une feature, pas la promesse principale. PRODUCT.md est à jour.

- **`v2/5-connexion.png`** (refaite) :
  - titre « Ton travail post-game, au même endroit. » ;
  - la courbe annotée est remplacée par les trois étapes : Enregistrer, Revoir et noter, Suivre ta progression ;
  - une ligne pour les novices : Ascend te guide pas à pas après ta première partie.
- **`v2/6-onboarding-compte.png`** : la phrase d'intro ne dit plus « pour trouver tes erreurs » ; elle dit qu'Ascend relie tes vidéos, tes notes et ton suivi à tes parties.
- **`v2/31-site-vitrine.png`** (restructuré, 1440 × 3680) :
  - H1 décidé (variante B de `docs/audits/ui-batch-29-11/site-v2/TITRES.md`) : « Tout ton post-game, dans un seul outil. » ;
  - le sous-titre est celui de B ; sous le hero, un emplacement pour une vraie capture de l'app (vidéo, notes et objectif sur un écran, fournie par Front) ;
  - « Comment ça marche » : tu joues, Ascend enregistre ; tu revois et tu notes ; tu suis ta progression ;
  - « Une partie revue » : la courbe annotée descend ici, présentée comme une feature ;
  - « Si tu débutes » : le cadre, avec les trois étapes Revoir, Noter, Cocher ;
  - « Pour les équipes » parle des mêmes vidéos et notes ; la FAQ remplace la question FPS (pas de FPS sur le site) par « Je n'ai jamais fait de review. Par où commencer ? ».
- **`v2/32-tableau-de-bord-premier-lancement.png`** (nouvelle) : le tableau de bord avant la première partie, sans aucune donnée inventée.
  - Trois étapes : 1 joue une partie classée (étape en cours, « Enregistreur prêt · en attente de ta partie ») ; 2 revois et note (bouton grisé jusqu'à la partie) ; 3 suis ta progression (« Choisir mon objectif », possible tout de suite).
  - Trois objectifs pour débuter, à choisir ; on peut aussi écrire le sien.
  - « Ce qui viendra ici » : la dernière partie, les erreurs récurrentes et la progression, en cadres pointillés vides avec le moment où ils apparaissent.
  - À vérifier côté Front : que l'objectif de session est bien cochable après chaque partie dans l'app actuelle (la FAQ du site et l'étape 3 le disent).

## Lot 9 : fonds et cadres des cartes du Lobby (30/11)

Planche : `v2/33-cartes-fonds-cadres.png`. Contrôle APCA : `v2/33-cartes-apca.txt`. Penpot était déconnecté : les fichiers ont été faits directement dans le dépôt, aux formats que le Lobby utilise déjà.

### Fonds (12) : `src/assets/cards/<id>.svg`

Même contrat que les 7 fonds actuels (`topo`, `hextech`…) : 400 × 700, traits blancs sur fond transparent, `preserveAspectRatio="xMidYMid slice"`, posés sur la carte avec l'opacité propre à chaque fond (`CARD_PATTERN_OPACITY`) et teintés par le filtre de couleur existant.

| id | Nom FR | Opacité |
|---|---|---|
| `river` | Rivière | 0.15 |
| `jungle-paths` | Chemins de jungle | 0.18 |
| `pit` | Fosse | 0.14 |
| `lane-top` | Voie du haut | 0.16 |
| `lane-mid` | Voie du milieu | 0.16 |
| `lane-bot` | Voie du bas | 0.16 |
| `contours` | Courbes de niveau | 0.13 |
| `strata` | Strates | 0.14 |
| `grid` | Grille tactique | 0.15 |
| `fault` | Faille | 0.15 |
| `waves` | Vagues | 0.15 |
| `towers` | Tourelles | 0.18 |

- **Qui choisit** : le joueur choisit le fond de sa carte, comme aujourd'hui (Apparence des cartes).
- **Teintes de rang** : pas d'art de rang officiel. Le rang ne donne qu'une teinte proposée dans le filtre de couleur existant (`tintColor`, force 30 à 45 %). Le joueur peut la garder ou en choisir une autre. Valeurs proposées : Fer #8A8580, Bronze #A8754F, Argent #A9B4BE, Or #D4A24C, Platine #4FA3A0, Émeraude #3FA672, Diamant #6E8FD6, Master #9B6CC9, Grandmaster #C2564C, Challenger #E2C277.

### Cadres (8) : `src/assets/cards/frames/<id>.svg`

Masques 400 × 700 (blanc = visible), `preserveAspectRatio="none"` pour suivre la carte. Front les pose en `mask-image` sur un calque rempli par le token du thème indiqué : le cadre suit les 4 thèmes sans fichier par thème. Ils remplacent le double cadre doré fixe et le cadre MVP / Grinder actuel (`AwardFrame`).

| id | Nom | Token | Gagné ou choisi | Source de vérité |
|---|---|---|---|---|
| `starter` | Titulaire | `text` | statut | lineup du roster = starter |
| `sub` | Sub | `textLow` | statut | lineup du roster = sub |
| `trial` | En essai | `textLow` | statut | joueur présent dans Essais (invité ou en essai) |
| `new` | Nouveau | `textLow` | statut, 14 jours | `joinedAt` du membre il y a moins de 14 jours |
| `captain` | Capitaine | `textHi` | désigné | `isCaptain` du membre (le staff le règle) |
| `mvp` | MVP de la semaine | `accent` | gagné | weekly awards, kind `mvp`, semaine en cours |
| `grinder` | Grinder de la semaine | `win` | gagné | weekly awards, kind `grinder`, semaine en cours |
| `review-streak` | Série de reviews | `blue` | gagné | `weeklyReviewStreak` : 3 semaines de suite ou plus avec au moins `STREAK_MIN_REVIEWS` reviews |

- **Aucun XP fictif** : chaque cadre se lit dans une donnée qui existe déjà ; sans donnée, pas de cadre.
- **Lequel s'affiche** : par défaut, le plus haut dans cet ordre : MVP › Grinder › Série de reviews › Capitaine › En essai › Nouveau › Titulaire › Sub.
- **Choisir** : le joueur peut afficher un autre cadre qu'il détient (pas un cadre qu'il n'a pas). Un cadre gagné disparaît quand la donnée ne le donne plus (fin de semaine, série cassée).
- **Contraste** : trait de 3 px ou plus à 400 px (environ 2 px sur une carte de 250 px). APCA Lc 51,6 au minimum sur `surface` et sur `raised` voilé par un motif à 16 %, dans les 4 thèmes. Seuil 45 pour un graphisme non textuel.
- **Mouvement** : aucun dans le fichier. Le reflet du MVP existant peut rester, coupé par `prefers-reduced-motion`.

## Thèmes v3 (30/11) : au moins 8 thèmes, et un thème personnalisé libre

Décision de l'utilisateur (DECISIONS 30/11, « Thèmes : au moins 8 ») : plus de thèmes, des sombres profonds et des sombres doux, plusieurs bleus, marrons et rouges, des noms moins génériques ; la barre latérale prend les couleurs du thème ; le thème personnalisé accepte n'importe quel fond, y compris clair, blanc ou rouge.

Livrables, dans `docs/design/refonte-ui/themes-v3/` :
- `derive.mjs` : l'algorithme de référence, une seule fonction `derive({ bg, primary, secondary })` ;
- `color.mjs` : les conversions (OKLCH ↔ sRGB, APCA 0.0.98G-4g, ΔE OK) ;
- `themes.mjs` : les entrées des 14 thèmes et de 3 essais personnalisés ;
- `themes-v3.json` : tous les tokens produits ;
- `themes-v3.txt` : le contrôle APCA de chaque paire. Aucun échec sur les 14 thèmes prédéfinis.

Planche : `v2/34-themes-v3.png`. Chaque thème y est appliqué à la coque (barre latérale : actif, survol, badge) et au haut du tableau de bord.

### Les 14 thèmes prédéfinis

Tous passent par la même fonction que le thème personnalisé : Front code un seul algorithme, et chaque thème prédéfini n'est qu'un triplet d'entrée.

| id | Nom | Famille | Fond | Primaire | Secondaire |
|---|---|---|---|---|---|
| `or` | Or (défaut) | sombre profond | #110C07 | #F3DE8C | sable |
| `noir` | Noir | sombre profond, neutre | #000000 | #F2F2F2 | gris |
| `graphite` | Graphite | sombre doux, neutre | gris L 0,27 | lilas | gris bleuté |
| `abysse` | Abysse | sombre profond, bleu marine | marine L 0,14 | cyan glace | pervenche |
| `marine` | Marine | sombre doux, bleu marine | marine L 0,25 | laiton pâle | bleu clair |
| `acier` | Acier | sombre doux, bleu acier | acier L 0,30 | blanc cyan | acier clair |
| `givre` | Givre | **clair**, bleu glace | glace L 0,965 | bleu marine | sarcelle |
| `cuir` | Cuir | sombre doux, marron | cuir L 0,26 | crème | bleu denim |
| `cafe` | Café | sombre profond, marron | café L 0,15 | crème de lait | vert-de-gris |
| `bronze` | Bronze | sombre doux, marron | bronze L 0,24 | or pâle | patine |
| `cramoisi` | Cramoisi | sombre profond, rouge | cramoisi L 0,16 | or pâle | rose |
| `bordeaux` | Bordeaux | sombre doux, rouge vin | vin L 0,25 | champagne | mauve |
| `foret` | Forêt | sombre profond, vert | vert L 0,16 | or pâle | vert d'eau |
| `craie` | Craie | **clair**, crème | crème L 0,955 | bleu encre | olive |

Les valeurs exactes (hex des entrées et de tous les tokens) sont dans `themes-v3.json`. Or garde son fond et son accent. Noir garde son vrai noir et reste sans teinte.

### Tokens produits (21)

`ground`, `surface`, `raised`, `sidebar`, `sidebarHover`, `sidebarActive`, `sidebarActiveText`, `rule`, `ruleStrong`, `field`, `textLow`, `text`, `textHi`, `accent`, `onAccent`, `secondary`, `fatale`, `grave`, `win`, `blue`, `behind`.

- **Barre latérale** : fond `sidebar`, survol `sidebarHover`. Pour l'élément actif : fond `sidebarActive`, texte `sidebarActiveText` et un filet de 2 px en `accent` à gauche.
- **Secondaire** : réservé aux indicateurs, jamais comme fond de bouton avec du texte : badges de compte (« 2 en attente »), liens, anneau de focus, deuxième série d'un graphique.
- **Primaire** (`accent`) : bouton principal (texte `onAccent`), élément actif et sélection.

### L'algorithme `derive({ bg, primary, secondary })`

Tout se calcule en OKLCH (L, C, H). Le contraste se mesure en APCA |Lc|. Seuils :

| Élément | Lc minimum |
|---|---|
| `textHi` | 90 (80 sur `raised` et `sidebarHover`) |
| `text` | 75 |
| `textLow` | 60 |
| `accent`, `secondary`, données | 60 |
| `onAccent` sur `accent` | 75 |
| `field` | 30 |
| `ruleStrong` | 15 |
| `rule` | 7 |

1. **Polarité.** Texte clair si le blanc contraste plus que le noir avec le fond (`|Lc(blanc, bg)| ≥ |Lc(noir, bg)|`), sinon texte sombre. On note d = +1 (sombre, le texte monte vers le blanc) ou d = −1 (clair).
2. **Garde des tons moyens.** Si le pôle du texte n'atteint pas Lc 96 sur le fond (un gris moyen, un rouge vif), le fond s'éloigne du milieu par pas de 0,01 en L jusqu'à l'atteindre. Le joueur est prévenu : « fond assombri de X à Y pour garder le texte lisible ». Les tokens dérivés gardent toujours le fond ajusté ; seul l'aperçu montre l'avant et l'après.
3. **Fonds.**
   - Chroma des surfaces : Cs = min(C du fond, 0,09).
   - Sombre : `surface` = L + 0,04 (au moins 0,18), C × 1,25 ; `raised` = L + 0,085 (au moins 0,23), C × 1,4. Les planchers évitent un noir uniforme : près de 0, un pas OKLCH ne se voit pas.
   - Clair, fond teinté (L ≤ 0,955) : `surface` = L + 0,035, C × 0,6 ; `raised` = L + 0,06, C × 0,4 (des cartes plus claires que la page).
   - Clair, fond presque blanc : `surface` = L − 0,025 ; `raised` = L − 0,05.
4. **Barre latérale.**
   - `sidebar` : même teinte que le fond, chroma min(0,07, Cs × 1,3 + 0,006) (0 si le fond est neutre).
   - L de `sidebar` : en sombre, L + 0,028 (au moins 0,12) ; en clair, L + 0,02.
   - `sidebarHover` : un cran de plus vers le pôle (0,045 en sombre, 0,03 en clair).
5. **Textes et filets.** Pour chaque niveau, on part du L du fond et on avance vers le pôle par pas de 0,0025 jusqu'au premier L qui atteint le seuil sur **toutes** les surfaces où ce niveau s'affiche. On garde la teinte du fond avec une chroma faible (≤ 0,02, et 0 sur un fond neutre).
   - `textHi` : ce L, plus 0,03 vers le pôle, pour des titres nets.
   - Ordre : `textHi`, `text`, `textLow`, puis `field` (30), `ruleStrong` (15) et `rule` (7).
6. **Primaire et secondaire.**
   - On garde la teinte et la chroma choisies par le joueur. Si la couleur n'atteint pas Lc 60 sur `ground`, `surface`, `raised` et `sidebar`, on avance son L vers le pôle jusqu'à Lc 60.
   - `onAccent` : l'encre qui contraste le mieux parmi trois, l'encre sombre du thème (L 0,16), le blanc et le noir.
   - Si aucune n'atteint Lc 75, on avance encore le L de l'accent jusqu'à l'atteindre.
   - Chaque ajustement est noté : « primaire X → Y ».
7. **Élément actif de la barre latérale.**
   - `sidebarActive` = mélange OKLab de `sidebar` et `accent`, 16 % en sombre, 12 % en clair.
   - `sidebarActiveText` = `accent` s'il atteint Lc 60 sur ce fond, sinon `textHi`.
8. **Couleurs de données.** Leurs teintes sont fixes dans tous les thèmes : fatale 28°, grave 62°, win 150°, blue 245°, behind 45°.
   - En sombre : départ aux L de la v2 (0,79 / 0,835 / 0,80 / 0,775 / 0,74).
   - En clair : départ à L 0,62, en descendant jusqu'à Lc 60 sur les surfaces.
   - Chroma : la cible (0,14 / 0,12 / 0,14 / 0,095 / 0,07), réduite si elle sort du gamut sRGB.
9. **Alertes (jamais bloquantes).**
   - Primaire trop proche d'une couleur de gravité ou de victoire (fatale, grave, win) : écart de teinte < 22° avec C > 0,05, ou ΔE OK < 0,09.
   - Secondaire : mêmes règles, avec un seuil ΔE de 0,06.
   - Fond saturé (C > 0,06) dans la teinte d'une gravité ou de la victoire (écart < 25°).
   - Le texte affiché dit ce qui se perd : « la couleur perd son sens, les glyphes restent ».

### Le thème personnalisé dans l'interface

- Trois sélecteurs de couleur : **Fond**, **Couleur principale** et **Couleur secondaire**. Rien n'impose un fond sombre.
- Aperçu en direct sur une mini-coque, comme sur la planche.
- Sous l'aperçu : les ajustements faits (« fond assombri… », « primaire ajustée… ») et les alertes, en texte `grave` précédé de « ! ».
- Le joueur peut garder sa couleur malgré une alerte, car les glyphes ??, ?, ?! portent le sens.
- Aucun bouton n'est désactivé.

La planche montre trois essais :
- un **blanc pur**, qui passe sans ajustement ;
- un **rouge vif**, assombri d'un cran, avec deux alertes (fond dans la teinte de fatale, primaire proche de grave) ;
- un **gris moyen**, assombri, avec la primaire orange éclaircie et deux alertes.

## Lot 9 bis · Flamme manga (30/11, en attente du choix)

L'utilisateur refuse la flamme actuelle (`CardFlame.tsx`, langues rondes à 3 bandes, « flammes Pokémon »). Trois options de flamme manga, toutes produites par le même générateur (`docs/design/refonte-ui/flamme-manga/flame.mjs`) :

| Option | Rendu |
|---|---|
| A · Encre et trame | contour d'encre épais qui s'affine vers les pointes, trame de points sur le côté ombré, traits d'encre dans la flamme |
| B · Hachures | langues qui se divisent deux fois, hachures croisées et aplat noir au pied, plus de fragments |
| C · Cel anime | encre la plus épaisse, ombre en aplat de la couleur foncée du palier, plus de traits de vitesse |

- Communs : longues langues en S à pointe effilée qui se recourbent et se divisent, bandes cœur blanc › jaune `#FFD23F` › couleur du palier (`awardFlame.ts`), fragments détachés et braises qui montent, traits de vitesse. Encre `#120a0e`.
- Animation : 10 images par stade, 12 images/s (83 ms), boucle sans raccord (les fragments et braises montent selon la phase de la boucle).
- Les 6 stades gardent la progression actuelle (gemme, côtés, tout le tour, carte entière + lueur).
- Repère : viewBox `-16 -58 132 248`, dont la boîte du cadre `0 0 100 175` (même boîte que `CardFlame`, inset −6 %).
- Planches : `v2/flamme-manga-comparatif.png`, `v2/flamme-manga-a-encre-trame.png`, `-b-hachures.png`, `-c-cel-anime.png` ; aperçu animé `v2/flamme-manga-apercu.webp` (et `.gif`).
- Après le choix : export des 6 × 10 SVG de l'option retenue (ou planche WebP si le stade 6 est trop lourd) pour remplacer le dessin de `CardFlame`.

## Lot 10 · Fiche essai, onglet Équipe : les stats du joueur (30/11)

Remplace le tableau d'équipe à une seule ligne. Maquette : `v2/35-fiche-essai-stats.png` (source `v2/35-fiche-essai-stats.mjs`).

**Base de comparaison : le joueur titulaire du même rôle, sur la même période** (ses parties avec l'équipe, flex + scrim + tournoi). Mention dans l'en-tête : « réf. : l'ADC titulaire, 18 parties ». Si le rôle n'a pas de titulaire ou si celui-ci a moins de 5 parties sur la période : moyenne du roster pour ce rôle sur 30 jours ; s'il n'y en a toujours pas, pas de comparaison (valeurs seules). Jamais la moyenne de toute l'équipe tous rôles confondus (un support et un ADC ne se comparent pas).

**Ordre, de haut en bas :**
1. **Bandeau, 5 chiffres** : WR (avec V · D), KDA (avec K/D/A), KP, Dmg/min, VS/min. Bahnschrift condensé gras 32 px, `tabular-nums`, `textHi` ; en dessous la référence et l'écart (`win` mieux, `grave` moins bien).
2. **Courbe par partie** (sparkline, 270 × 64) : un point par partie, vert V / rouge D, ligne pointillée de la référence. Puces de choix : Dmg/min (défaut), KDA, CS/min, VS/min. À côté : **sources** en barre segmentée (flex, scrim, tournoi) avec le nombre et le WR de chacune, et une phrase quand une source manque (« Aucun tournoi encore : le niveau sous pression reste à voir. »).
3. **Cinq familles**, deux colonnes : Bilan (Parties, WR, KDA, Morts/partie), Combat (Dmg/min, Dmg, Tank/min, % Tank), Économie (CS/min, Gold/min, XP/min, CS), Impact (KP, % Dmg, % Gold, Eff.), Vision (VS/min, wards posées, wards détruites, pinks). Ligne : libellé · valeur · référence · barre d'écart · écart.
   - Barre d'écart (Tufte) : trait vertical = la référence, barre de la référence à la valeur, échelle bornée à ± 30 % (± 10 points pour les stats en %). Couleur : `win` mieux, `grave` moins bien, `textLow` si à ± 3 % (± 1 point).
   - Écart en % relatif pour les volumes, **en points** pour les stats déjà en % (WR, KP, % Dmg, % Gold, % Tank).
   - Morts/partie : moins = mieux (couleur inversée).
4. **Gold rendu en dégâts** (nuage 200 × 200) : x = % Gold, y = % Dmg, diagonale « gold = dégâts ». Le joueur en `accent`, les titulaires en `textLow` avec leur rôle. Au-dessus de la diagonale : il rend plus de dégâts que le gold qu'il prend. Une phrase le dit en clair.
5. Légende des barres, puis liens « Voir les parties › » et « Évaluations du staff › ».

**Moins de 5 parties** : le bandeau reste mais en `textLow` ; plus d'écarts, de barres ni de courbe ; encadré pointillé « 3 parties : à confirmer. … Les écarts avec l'équipe et les courbes s'affichent à partir de 5 parties : encore 2. » ; la barre des sources reste. Zéro partie : l'état actuel « Pas encore joué ».

**À fournir par Back** : pour chaque fiche, la référence du rôle visé = moyennes par partie du titulaire de ce rôle sur la période d'essai (mêmes champs que la ligne du tableau d'équipe : WR, K/D/A, KDA, CS, CS/M, Gold, G/M, Dmg, Dmg/M, Tank, %Tank, KP, %Gold, %Dmg, Eff., XP/M, VS, VS/M, WP, WK, Pink) avec son nombre de parties ; le repli roster/rôle sur 30 jours ; les valeurs par partie du joueur à l'essai (pour la courbe) ; % Gold et % Dmg de chaque titulaire (pour le nuage).

## Lot 9 ter · Flamme aura (30/11, remplace le Lot 9 bis)

L'utilisateur ne veut ni flammes collées autour du cadre ni feu coupé : **un seul feu continu** qui naît en haut au milieu (série 1) et s'étend des deux côtés le long du cadre, contourne les coins, puis ferme la boucle en aura à 12 semaines. Les planches `flamme-manga-*` (Lot 9 bis) servent seulement de référence de style.

Prototype : `v2/flamme-aura/index.html` (curseur de série 1 → 12, paliers, trame, image fixe), aperçu `v2/flamme-aura/croissance.webp` (et `.gif`).

- **Technique** : un canvas WebGL2 par carte, plus grand que la carte et son cadre ; un seul shader de fragments.
  - Distance signée au contour arrondi du cadre, et abscisse le long du contour à partir du haut au milieu.
  - Couverture `u = min(s, L − s) / (L/2)` : 0 en haut au milieu, 1 en bas au milieu.
  - Masque `m = 1 − smoothstep(cov − tw, cov, u)`, d'où des extrémités qui s'amincissent, sans raccord.
- **Forme des flammes** :
  - langues triangulaires pointues (deux couches, pas de 52 et 29 px), hauteur propre à chaque langue qui respire ;
  - déformation par un bruit qui monte (fbm), plus forte vers les pointes ;
  - inclinaison vers le haut : la distance est mesurée depuis un point plus bas, donc les côtés montent et le bas reste court ;
  - le bruit détache des fragments.
- **Rendu toon** : 4 bandes nettes (foncé du palier + trame, couleur du palier, jaune `#FFD23F`, cœur blanc). Le blanc et le jaune vivent dans les grandes langues, pas en liseré.
  - Encre `#120a0e` sur le bord extérieur, plus épaisse au pied (1,2 → 3,2 px).
  - Braises en losange jaune cerclé d'encre.
  - Halo doux de la couleur du palier, hors de la carte seulement.
- **Paramètres de série `s`** :
  - `cov = 0,05 + ((s−1)/11)^0,9 × 1,1` ;
  - intensité `(s−1)/11`, qui règle la hauteur 34 → 96 px, la densité des braises et un cœur plus grand.
  - La teinte suit `awardFlame.ts`.
- **Coût** :
  - 240 images/s (la cadence de l'écran) sur une fenêtre de 440 × 720 ;
  - boucle `requestAnimationFrame` en pause hors écran (IntersectionObserver) ;
  - sous `prefers-reduced-motion`, une seule image fixe ;
  - sans WebGL2, une image fixe pré-rendue (une par palier et par couverture arrondie).
- **Pour Front** : porter le shader tel quel dans `CardFlame`. Donner au canvas les marges du prototype (≈ 100 px à gauche et à droite, 200 en haut, 170 en bas pour une carte de 240 × 400, à mettre à l'échelle). Lui passer `cov` et l'intensité depuis la série. À vérifier : le coût avec plusieurs cartes en feu à l'écran (un contexte WebGL par carte, plafonné par le navigateur à environ 16).

### Lot 9 ter, révision 2 (30/11) : rendu réaliste

L'utilisateur refuse le rendu toon (bandes plates, couleurs « d'enfant »). La mécanique ne change pas : croissance le long du contour, extrémités qui s'amincissent, curseur de série. **Le rendu remplace les puces « Rendu toon » ci-dessus.**

- **Couleur** : un dégradé continu en 5 teintes, du froid au chaud. Plus de bandes, plus d'encre épaisse, plus de trame.
  - Rouge : feu de bois (`#1a0200 → #8f1400 → #e84a00 → #ffb020 → #fff4d6`).
  - Bleu : flamme chimique (cuivre).
  - Violet : flamme de potassium.
  - Blanc : blanc incandescent, magnésium.
  - Gris : feu de braise cendreux.
  - Valeurs exactes : `RAMP` dans `flamme-aura/index.html`.
- **Effets** :
  - la chaleur se concentre dans les langues, le pied contre la carte est refroidi (pas de liseré blanc) ;
  - halo additif court (bloom) et scintillement de la luminosité ;
  - fumée fine qui se dissout au-dessus des pointes ;
  - braises avec traînée ;
  - distorsion de chaleur au-dessus des flammes, appliquée au feu lui-même (déformer la carte HTML demanderait de la rendre dans la texture : hors prototype).
- **Deux variantes**, avec un sélecteur dans le prototype :
  - **Anime VFX** : silhouette nette (anticrénelée), montée plus rapide, langues qui se déchirent (bruit en crêtes près des pointes), un très léger bord sombre au pied ;
  - **Réaliste** : bords doux, turbulence plus lente, plus de fumée.
- **Clips** (24 images/s) dans `v2/flamme-aura/` :
  - `anime-serie-3`, `anime-serie-12`, `realiste-serie-3`, `realiste-serie-12` (`.webp` et `.gif`) ;
  - croissance 1 → 12 : `anime-croissance.webp`, `realiste-croissance.webp`.

### Lot 9 ter, révision 3 (30/11) : variante Réaliste retenue

L'utilisateur garde **Réaliste**, avec deux corrections : les langues des côtés doivent monter à la verticale, et les langues doivent avoir du caractère. La forme est refaite dans `heatReal()` (`flamme-aura/index.html`) ; couleurs, halo, fumée, distorsion de chaleur, braises et croissance ne changent pas.

- **Ancrage** : chaque langue part d'un point du contour, retrouvé par `outlinePt(s)`, l'inverse de `perim`.
  - Les points sont espacés d'environ 15 px, avec un écart aléatoire de ± 40 %.
  - Chaque pixel évalue les 14 langues les plus proches.
- **Montée verticale** :
  - côtés : la langue démarre juste à l'extérieur du cadre, s'en écarte d'à peine un tiers de sa largeur, puis monte tout droit ;
  - bas : la langue part sous le bord et lèche le cadre vers le haut, jamais vers le bas ni de côté.
  - Toutes les langues ondulent un peu, de plus en plus vers la pointe.
- **Caractère** :
  - environ 14 % de langues dominantes (1,15 à 1,6 fois la taille normale), qui se fendent en deux à la pointe et lâchent un morceau de flamme qui monte et s'éteint ;
  - les autres font entre 0,3 et 0,8 fois la taille normale, modulées par un bruit lent qui crée des grappes ;
  - la hauteur diminue du haut (×1) vers le bas des côtés (×0,42) ; le bas fait ×0,16 ;
  - les langues se fondent dans un rideau de feu fin contre le cadre ;
  - une turbulence fine anime l'intérieur de chaque langue.
- **Clips** remplacés : `realiste-serie-3`, `realiste-serie-12` (`.webp` et `.gif`), `realiste-croissance.webp`. Mesuré à 240 images/s, la cadence de l'écran.

### Lot 9 ter, révision 4 (30/11) : variante « Mix », discrète

L'utilisateur refuse la révision 3 et demande un mélange de la révision 2 (dégradé doux) et du premier prototype (silhouette manga, cœur blanc), **beaucoup plus discret**. La flamme sert seulement à dire qu'un joueur a une série ; le cadre est déjà là. C'est la variante « Mix » de `flamme-aura/index.html` (`mixFire()`), sélectionnée par défaut.

- **Place** : le feu est dessiné **derrière le cadre de récompense** et lèche son bord extérieur ; il ne cache jamais le dessin du cadre.
  - Contour du feu : la boîte du cadre (carte + 6 % de chaque côté) pour MVP ; 1,30 × 1,24 fois la carte, remonté de 5 %, pour le triple.
- **Taille** :
  - côtés : 12 → 21 px pour une carte de 240 px, soit 5 à 9 % de la largeur ;
  - haut : 17 → 40 px à la série maximale, avec quelques langues plus hautes ;
  - bas : plus court.
- **Forme** :
  - langues pointues et irrégulières, sur trois couches de pas différents (19, 11 et 47 px) ;
  - elles montent à la verticale ;
  - silhouette nette, anticrénelée.
- **Couleur** : un dégradé doux qui reste dans la teinte du palier (`RAMP_MIX`, du ton foncé au cœur blanc), sans bande jaune.
  - Liseré fin un peu plus sombre au bord.
  - Opacité 0,9, halo court et faible.
  - Très peu de braises, petites.
- **Croissance** : toujours le long du contour, avec des extrémités qui s'amincissent.
- **Clips** sur le vrai cadre MVP, dans `v2/flamme-aura/` :
  - `mix-violet-serie-3`, `mix-violet-serie-12`, `mix-rouge-serie-3`, `mix-rouge-serie-12` (`.webp` et `.gif`) ;
  - `mix-violet-serie-12-triple.webp` ;
  - `mix-croissance.webp`.
- **Pour Front** : poser le canvas entre la carte et `AwardFrame`. Passer le contour du feu selon le cadre (table `FRAME_BOX`) ; sans cadre, utiliser le bord de la carte.

## Lot 11 · Coaching › Champion Pool : joueurs en essai (30/11, maquette à valider)

Maquette : `v2/36-coaching-pool-essais.png`, page HTML `v2/36-coaching-pool-essais.html` (source `.mjs`).

- **Une rangée « Joueurs en essai »** sous la rangée Roster de l'onglet Champion Pool. Elle a 5 emplacements fixes : Top, Jungle, Mid, ADC, Support.
  - Un emplacement rempli montre le joueur, son statut (en essai, avec le nombre de parties, ou invité) et ses chiffres « n main · n comfort ».
  - Un clic sur l'emplacement met son pool dans le board habituel : même répartition des parties, mêmes lanes et mêmes tuiles par tier.
  - Le bandeau précise « En essai · ADC » et la période du pool (SoloQ 60 j + parties avec l'équipe). La puce « équipe n » sur une tuile compte les parties jouées avec l'équipe.
- **Plusieurs candidats sur un rôle** : l'emplacement annonce « 2 en essai » et « Changer ▾ ».
  - Il ouvre la liste des joueurs à l'essai sur ce rôle ; un invité qui n'a pas encore joué n'a que son pool SoloQ.
  - Par défaut, on montre le plus récent en essai.
  - Le choix reste mémorisé par rôle.
- **Aucun candidat** : l'emplacement est en pointillés, avec « Aucun joueur en essai » et « Ajouter un candidat › », qui mène à Essais.
- **Comparer avec le titulaire** (proposition) : le bloc reste séparé du pool de l'équipe. Un interrupteur, désactivé par défaut, ajoute :
  - le résumé : en commun, ce qu'il apporte, ce que le titulaire joue seul ;
  - un tableau champion par champion, essai face au titulaire ;
  - une phrase pour le draft.
- **Données** : rôle visé de chaque essai (déjà dans la fiche), pool SoloQ du candidat (même calcul `tierOf` que le roster), parties avec l'équipe par champion, pool du titulaire du rôle pour la comparaison.

## Lot 12 · Les joueurs sans compte, partout (30/11)

Maquette : `v2/37-invites-partout.png` (et `.html`, source `.mjs`). Contrat Back : `docs/contracts/tryouts-guests-everywhere.md`.

**Repère commun**, le même dans tous les écrans :
- une étiquette « Essai » (fiche d'essai en cours, `invited` ou `trialing`), bord `accent` ;
- une étiquette « Invité » (invité du roster sans essai), bord `ruleStrong`, texte `textLow` ;
- un avatar à bord en pointillés ;
- la mention « sans compte » en `textLow`.

Ces joueurs n'ont **ni disponibilité ni réponse** : le staff décide pour eux.

1. **Essais, fiche sans Riot ID** : un champ « Riot ID » en tête de fiche (Pseudo#TAG ou lien op.gg, plus la région, plus « Relier »). Il a 4 états :
   - **vide** : bouton grisé, aide « ni parties ni stats », onglets vides ;
   - **vérification** : « Vérification… », qui continue si on ferme la fiche ;
   - **vérifié** : bord `win`, « ✓ Compte trouvé », rang SoloQ, rattrapage des parties en cours, bouton « Modifier » ;
   - **introuvable** : bord `fatale`, message qui donne la cause probable (tag, région), bouton « Réessayer ».
2. **Planning, création d'événement** :
   - « Personnes concernées » : un groupe « Essais et invités » sous Titulaires et Subs, coché d'office avec « Tous les joueurs ». À la place de la disponibilité : « ni dispo ni réponse ». Une aide rappelle de les prévenir soi-même.
   - « Notre roster » (Scrim et Officiel) : le menu d'un poste propose les essais et invités du rôle sous les titulaires. Une case occupée par un essai a le bord `accent` et l'indication « sans compte ». Elle ne compte ni dans « dispo » ni dans « indispo », et l'en-tête le précise.
3. **Stats d'équipe** : les lignes des essais et invités cochés viennent après les membres, séparées par un filet, avec leur étiquette. Le total « Équipe » ne change pas.
4. **Fiche de session collective** :
   - dans la carte de partie, la ligne d'un essai reconnu par son puuid porte l'étiquette, et le nom mène à sa fiche ;
   - dans « Personnes et présence », un joueur sans compte a un sélecteur « Présent / Absent » que le staff remplit (« marqué par ExCiiD à 21:40 ») ;
   - il est présent d'office s'il a joué une partie de la session.

## Lot 13 · Stats collectives : affichage amélioré (01/12, maquette à valider)

Maquette : `v2/38-stats-collectives.png` (thème Or, avec états et mobile) et `v2/38-stats-collectives-craie.png` (Craie) ; pages `.html`, source `.mjs`. Les chiffres viennent de la capture du harness (63 parties). **Aucune donnée retirée.**

### Constat (captures Or et Craie, FR, 1440 px ; compétences dataviz, critique-information-density, critique-visual-hierarchy, tufte)

- **Point d'entrée** (problème majeur) :
  - la page s'ouvre sur un encadré de filtres sur deux lignes, puis un tableau de 25 colonnes ;
  - aucun chiffre d'équipe en tête : rien ne dit si l'équipe va bien ;
  - les trois donuts pèsent plus lourd que le tableau.
- **Chiffres sans contexte** (problème majeur) :
  - ni repère par rôle, ni comparaison avec la période d'avant, ni évolution ;
  - « 744 Dmg/M » ne dit pas si c'est bien pour un top.
- **Couleur** (problème majeur) : %Tank bleu, KP vert, %Gold jaune, %Dmg rose et WR jaune ou rouge colorent du **texte** sans signification (anti-motif dataviz « text wears series color »). En Craie, le jaune sur crème est à peine lisible.
- **Forme** (problème majeur) :
  - trois donuts pour comparer des parts proches (anti-motif « donut for close values ») ;
  - leurs 15 chiffres sont déjà dans le tableau (%Dmg, %Tank, %Gold) : encre redondante ;
  - les légendes se trient différemment de donut en donut.
- **Densité et lecture** (problème mineur) : 25 colonnes sans tri, sans colonne collée, sans regroupement visuel fort. Sur téléphone, il ne reste qu'un défilement horizontal.
- **Cohérence** (problème mineur) : Stats Flex montre une autre mise en page (cartes de 9 tuiles par joueur, barres colorées par stat) que le Dashboard ; Scrim et Tournoi encore une autre.

### Proposition

1. **Une barre de filtres** sur une ligne :
   - source (Toutes · Flex · Scrim · Tournoi), qui remplace les onglets : la même page pour toutes les sources ;
   - période (7 j · 30 j · Split) ;
   - joueurs affichés, min. ensemble, date de mise à jour, Actualiser.
2. **5 KPI d'équipe** : WR ensemble en grand (39 V · 24 D), parties par source (barre fine), KDA, gold/min, vision par partie. Chacun a son écart avec les 30 jours d'avant et une courbe sur 8 semaines.
3. **Tableau Joueurs** : les 23 colonnes et leurs groupes sont gardés.
   - Texte neutre, chiffres tabulaires.
   - Tri par n'importe quel en-tête (WR par défaut, en-tête actif en `accent`).
   - Une colonne « 8 sem. » : courbe WR avec ▲▼ et l'écart.
   - Les 6 colonnes clés (KDA, CS/M, G/M, Dmg/M, KP, VS) ont un en-tête plus clair. Leur cellule est teintée `win` ou `grave` selon l'écart au repère Emerald du rôle (rien sous ± 5 %, opacité plafonnée), avec l'écart exact au survol.
   - Les essais et invités sont sous un filet (Lot 12), puis la ligne Équipe.
   - Nom collé à gauche quand on fait défiler.
4. **« Qui porte l'équipe »** remplace les 3 donuts et les barres de KP. C'est une liste triée par % Dmg, sur des échelles communes :
   - haltère % Gold → % Dmg (trait vert si le joueur rend plus qu'il ne prend) ;
   - Eff. ;
   - barre % Tank ;
   - barre KP ;
   - une phrase de lecture.
5. **Détail d'un joueur** (clic sur sa ligne) : la carte Stats Flex d'aujourd'hui (9 moyennes) avec l'écart au repère, ses champions (V · D, barre WR) et son WR par semaine.
6. **États** :
   - moins de 5 parties : ligne en retrait, sans teinte ni courbe, avec « peu de parties » ;
   - source vide : encadré pointillé et « Importer des parties › » ;
   - calcul en cours : les chiffres connus restent, « Calcul… 46 parties sur 63 ».
7. **Mobile** : les 5 KPI en 2 × 2, une carte par joueur (WR, KDA, Dmg/M, courbe), puis « Tableau complet › » avec le nom collé.

### Avant → après

| Avant | Après |
|---|---|
| Aucun résumé d'équipe | 5 KPI avec écart aux 30 j précédents et courbe sur 8 semaines |
| Chiffres sans repère | 6 colonnes clés teintées selon le repère du rôle, écart au survol |
| Texte coloré par colonne | Texte neutre ; couleur = mieux / moins bien seulement |
| Pas de tri | Tri sur chaque en-tête |
| Pas d'évolution | Courbe WR sur 8 semaines par joueur, avec ▲▼ |
| 3 donuts et barres KP | « Qui porte l'équipe » : haltère gold → dégâts, Eff., % Tank, KP |
| Onglets Flex / Scrim / Tournoi aux mises en page différentes | Sélecteur de source, une seule page ; carte Stats Flex = détail d'une ligne |
| Filtres sur 2 lignes dans un encadré | Une barre de filtres |
| Mobile = défilement horizontal | KPI et cartes joueur, tableau à part avec le nom collé |

**À fournir par Back** :
- repères Emerald par rôle (déjà utilisés par les objectifs) ;
- stats de la période d'avant, pour les écarts des KPI ;
- WR et KDA par semaine, par joueur et pour l'équipe (8 semaines).

**État au 01/12 (pause demandée par l'utilisateur, reprise le 02/12)** :
- **Fait** : maquette complète (v2/38 Or avec états et mobile, v2/38-craie pour le haut de page), constat, avant → après, liste des besoins Back. Envoyé au Chief.
- **Pas fait** :
  - validation par l'utilisateur ;
  - version Craie des états et du mobile ;
  - passage au validateur de palette dataviz : la maquette n'emploie que les tokens du thème, sans palette catégorielle ;
  - vue Scrim et vue Tournoi montrées séparément : seule « Toutes les sources » est maquettée.

## Lot 14 · Recentrage : tableau de bord essentiel et identité gamer (02/12, maquettes à choisir)

Décision « Recentrage produit » (DECISIONS 02/12). Maquettes à taille réelle (1440 × 900, tout tient sans défiler) :
- `v2/39-dashboard-a-cendre-or.png`
- `v2/39-dashboard-b-broadcast.png`
- `v2/39-dashboard-c-encre.png`

Les pages `.html` animent l'entrée ; la source est `39-dashboard.mjs`. Avant : capture du harness (≈ 12 blocs, radar à 9 stats, courbe d'or, tableau d'erreurs, graphique d'objectifs, 4 KPI, assistant).

### Le nouveau tableau de bord : 5 blocs, partout les mêmes

1. **Dernière partie** (le bloc principal, 2/3 de largeur) :
   - illustration du champion en fond, estompée ;
   - résultat, champion, rôle, durée ;
   - K/D/A en grand, les morts dans la couleur `fatale` ;
   - **une seule phrase à retenir** ;
   - **3 moments clés** avec glyphe, coût en or et bouton « ▶ Clip » ;
   - « Revoir la partie » et « Toutes tes parties › ».

   La courbe d'or disparaît.
2. **Rang SoloQ** : emblème, palier, LP et écart du jour, barre jusqu'au palier suivant, meilleur rang du split, 5 derniers résultats. Lien « Analyse › ».
3. **Ton objectif** : l'objectif en cours, une case par partie (réussie, ratée, à jouer), compteur 3 / 5, étape du plan. Bouton « Continuer la session ».
4. **Prochain scrim** (ou prochaine session) : jour et heure, adversaire, disponibilités, réponse en un clic.
5. **Conseil du coach** : une phrase (coach humain d'abord, sinon l'assistant), « En faire mon objectif ».

Une ligne de liens ferme la page : Analyse, Stats collectives, Labo d'erreurs.

**Ce qui quitte le tableau de bord** :

| Bloc | Destination |
|---|---|
| Courbe d'or | supprimée (le détail de la partie la garde) |
| Erreurs récurrentes (tableau) | Labo d'erreurs ; le moment le plus coûteux reste dans le bloc 1 |
| Dernières parties | Historique |
| Calibration flash | Revue, après une partie |
| Progression des objectifs (graphique) et 4 KPI | Mon plan |
| Mon équipe (5 lignes) | Bloc 4 ; le reste au Lobby |
| Progrès | Bloc 3 |
| Empreinte de performance (radar et 9 percentiles) | Analyse |
| Assistant, bilan de la semaine | Bloc 5 ; le bilan complet dans Analyse |

**Mouvement**, un seul moment orchestré à l'arrivée :
- l'illustration se rapproche doucement (14 s, une fois) ;
- les 3 moments clés entrent l'un après l'autre (70 ms d'écart, 400 ms) ;
- la barre de LP se remplit (900 ms) ;
- tout le reste est instantané, et figé sous `prefers-reduced-motion`.

### Trois directions d'identité

Points communs :
- aucune imitation du client Hextech (filigrane, cadres ornés, icônes ressemblantes) : c'est interdit par les règles développeurs de Riot [93] ;
- le vocabulaire de gravité (`??` `?` `?!` `!`) ne bouge pas ;
- une seule audace par écran.

**A · Cendre et or** (premium sobre, dans le ton des cadres du Lobby et de la flamme « Mix »)
- **Références** :
  - l'identité LoL Esports de The New Company (palette réduite menée par une couleur, typo condensée) [86] ;
  - la doctrine de clarté de Riot : la saturation pour ce qui compte [62] ;
  - les cadres de récompense et la flamme Mix déjà validés.
- **Typo** : Sofia Sans, et Sofia Sans Condensed en gras sur les chiffres et les titres (la direction A décidée).
- **Couleur** :
  - fond cendre chaud `#0E0B08` ;
  - or plat `#D9B45C` en filets et sur un seul bouton ;
  - le texte reste ivoire ;
  - la gravité garde ses couleurs.
- **Matière et lumière** :
  - grain de film très léger (5 %) ;
  - illustration du champion désaturée, teintée chaude, fondue à gauche ;
  - deux coins en équerre or sur le bloc principal (rappel des cadres, sans ornement) ;
  - lueur chaude derrière l'emblème ;
  - la flamme Mix sur le bloc principal pendant une série MVP.
- **Mouvement** : rapproché lent de l'illustration, entrée en cascade des moments clés.
- **Risque** : la plus proche de l'actuel. Il faut qu'elle soit assez « gamer » ; l'illustration et la flamme portent cette part.

**B · Broadcast** (habillage de diffusion esport)
- **Références** :
  - l'habillage LoL Esports et LEC (deux typos qui se répondent comme une affiche de boxe) [86][87] ;
  - MSI 24 de Studio Dumbar (un élément signature autour duquel tourne le mouvement) [88] ;
  - la refonte de Valorant au patch 5.08 (moins d'encombrement, du mouvement au service du jeu) [V1].
- **Typo** : Big Shoulders Display (condensée, très grasse) pour les scores, les titres et le résultat ; Sofia Sans pour le texte.
- **Couleur** :
  - graphite neutre `#0B0C0E` ;
  - blanc comme accent ;
  - la couleur du résultat (rouge défaite, vert victoire) en bande verticale sur le bloc et dans le « score bug ».
- **Matière et lumière** :
  - coins coupés en biais (tous les blocs ont un angle tranché) ;
  - un « score bug » D / 26:44 comme en diffusion ;
  - moments clés en bandeaux ;
  - illustration contrastée ;
  - pas de grain.
- **Mouvement** :
  - le mot « Défaite » entre en volet (450 ms) ;
  - les bandeaux glissent de gauche ;
  - un bandeau « Partie classée · il y a 12 min » en haut à droite.
- **Risque** : peut sembler froid ou « télé ». À garder sobre : un seul biais par bloc, pas de néon.

**C · Encre** (bord manga et jeu de combat)
- **Références** :
  - les menus de Persona 5 (noir, blanc, une couleur de frappe, des lignes qui guident l'œil vers le centre ; Atlus les a retravaillés jusqu'à ce qu'ils soient lisibles) [P1][P2] ;
  - l'identité graffiti et street de Street Fighter 6 [S1] ;
  - la trame et les lignes de vitesse du manga ;
  - la flamme Mix.
- **Typo** : Dela Gothic One (très épaisse, esprit affiche japonaise) pour le résultat, les chiffres et les titres ; Sofia Sans pour le texte.
- **Couleur** :
  - encre `#0A0A0A` et papier `#ECE5D8` ;
  - la seule couleur de frappe est le rouge `fatale` (défaite, `??`), en ombre portée décalée ;
  - le bloc conseil passe en papier.
- **Matière et lumière** :
  - illustration en noir et blanc contrasté avec trame de points ;
  - lignes de vitesse derrière le résultat ;
  - bloc principal en case de manga (bord 2 px, angle coupé) ;
  - la phrase à retenir sur un bandeau papier légèrement incliné.
- **Mouvement** : le mot « Défaite » s'écrase (320 ms, léger rebond, comme un K.O.) ; le reste entre sans fioriture.
- **Risque** :
  - la plus marquée, à doser pour rester lisible : Atlus le dit de ses propres menus [P2] ;
  - Dela Gothic One ne sert qu'aux titres et aux chiffres, jamais au texte courant ;
  - « noir et une couleur vive » est un réflexe connu des interfaces générées : ici le rouge reste réservé au sens (défaite, `??`).

**Recherche** : les produits Blitz, Mobalytics et op.gg n'ont rien donné d'exploitable sur leur direction visuelle. Ils servent de contre-exemples : des tableaux denses, plus proches de ce que l'utilisateur rejette.

### Audit « trop de stats » : garder, déplacer, retirer

| Écran | Garder | Déplacer vers Analyse ou Stats collectives | Retirer |
|---|---|---|---|
| Tableau de bord | les 5 blocs ci-dessus | radar et percentiles, KPI de volume, graphique d'objectifs, erreurs récurrentes, dernières parties | courbe d'or, calibration flash (elle va dans Revue) |
| Session | objectif de session, parties de la session avec leurs 3 moments, verdict | moyennes de la session par stat | répétition du rang et du KDA global |
| Revue (une partie) | verdict, timeline annotée, moments, clips | tableau des 10 joueurs complet (repliable) | — |
| Historique | une ligne par partie : résultat, champion, K/D/A, bande de glyphes | filtres avancés par stat | colonnes de stats en ligne |
| Analyse / Statistiques | tout le détail : c'est sa place | — | — |
| Labo d'erreurs | erreurs classées par coût, exemples en clips | tendances chiffrées détaillées | — |
| Lobby d'équipe | cartes joueurs (rang, rôle, cadres, flamme), prochain événement | stats par joueur | chiffres sur les cartes au-delà du rang et du rôle |
| Stats collectives | Lot 13 (validé) | — | — |
| Coaching | plan, objectifs assignés, notes, prochaine échéance | — | — |
| Fiche d'essai | Lot 10 (5 chiffres et familles) | — | — |

### Sources

- [62] [86] [87] [88] [93] : voir `docs/design/RECHERCHE_UIUX.md` § 7.
- [V1] Riot, aperçu de la future interface de Valorant : https://playvalorant.com/en-us/news/game-updates/preview-the-future-of-valorant-s-interface/
- [P1] Siliconera, ce qui rend les menus Persona si bons : https://www.siliconera.com/what-makes-the-ui-and-menus-in-persona-games-so-good/
- [P2] GamesRadar, Hashino sur des menus « illisibles au départ » : https://www.gamesradar.com/games/jrpg/persona-director-and-jrpg-veteran-says-the-amazing-menus-in-metaphor-refantazio-were-really-annoying-to-make-just-as-persona-5s-were-impossible-to-read-at-first
- [S1] Rolling Stone, 9 choses apprises sur Street Fighter 6 : https://www.rollingstone.com/culture/rs-gaming/street-fighter-6-what-we-learned-1234746230/ ; Creative Bloq sur le logo : https://creativebloq.com/news/new-street-fighter-6-logo

### Lot 14, révision 2 (02/12) : les identités sont des mélanges v1 × v2

L'utilisateur : « l'ancienne version de ascend avait un peu plus d'âme. il faudrait faire un mélange des deux, pas l'opposé complet de l'un ou de l'autre. » **La direction C · Encre est abandonnée** (trop loin des deux versions) et ses fichiers retirés. A et B sont refaites en mélanges.

Fichiers :
- `v2/39-dashboard-a-cendre-or.png` et `v2/39-dashboard-b-broadcast.png` (avec leur `.html`, source `39-dashboard-melange.mjs`) ;
- `v2/39-dashboard-v1-v2-melange.png` : v1 du 26/11, v2 d'aujourd'hui et le mélange A côte à côte, sur le même écran.

Source v1 : la capture du 26/11 (`docs/prod/riot-application/riot-1-dashboard.png`, d'avant `06300d5`) et le CSS v1 (`git show 06300d5~1:src/index.css`).

**Ce que v1 avait comme âme** :
- capitales condensées Big Shoulders sur les titres, le pseudo en or (« BON RETOUR, NOVA ») ;
- fond texturé en volutes (`src/assets/ascend-bg-swirl-*.jpg`, toujours dans le dépôt) ;
- panneaux brun chaud (`#1C140C` / `#2A1D11`) à bord bronze `#6B5330` ;
- or `#D4A24C` → `#F5E3BE` en dégradé sur les boutons, avec icône ;
- navigation avec icônes ;
- niveau, XP et série en bas de la barre latérale ;
- empreinte radar remplie d'or avec une lueur ;
- barre de forme V/D.

**Ce que v1 avait en trop**, et qui ne revient pas :
- 12 blocs ;
- étiquettes mono en capitales (« 01 // PRATIQUE », « ENTRAÎNEMENT DÉLIBÉRÉ ») ;
- chiffres en JetBrains Mono partout ;
- graphique d'objectifs ;
- 4 KPI de volume.

**Ce que v2 garde** :
- Sofia Sans pour tout le texte, en casse de phrase ;
- hiérarchie et espace ;
- glyphes de gravité ;
- thèmes (les tokens v1 étaient déjà par thème : Or, Abysse, Écarlate…) ;
- contraste APCA ;
- les blocs essentiels du Lot 14.

**Le tableau de bord passe à 6 blocs** : l'empreinte revient, simplifiée à la demande de l'utilisateur.
- Plus de liste de 9 chiffres ni de légende « Récent / Snapshot » : une seule forme.
- L'axe le plus faible est nommé (« Ton point le plus faible : Gold@15 », en couleur `grave`).
- La valeur d'un axe s'affiche au survol ou au tap (« Gold@15 : 20 / 100 »).

Disposition :
- dernière partie à gauche ;
- rang et empreinte à droite ;
- une rangée objectif, prochain scrim et conseil du coach ;
- les liens vers Analyse, Stats collectives et Labo d'erreurs.

**A × v1 · Cendre et or** (la plus proche de v1)

| Vient de v1 | Vient de v2 |
|---|---|
| Fond en volutes (luminosité 42 %, voile cendre) | Sofia Sans, casse de phrase dans le texte |
| H1 en capitales Big Shoulders, pseudo en or | 6 blocs au lieu de 12 |
| Titres de bloc en capitales condensées avec icône or | Glyphes `??` `?` `!` et coût en or des moments |
| Panneaux bruns translucides, bord bronze, reflet clair en haut | Espace et alignements, tout tient à l'écran |
| Bouton principal en dégradé or avec icône | Liens « › » vers le détail, un seul niveau |
| Navigation avec icônes, niveau, XP et série | Couleurs de thème et contraste APCA |
| Radar doré avec lueur | Point faible nommé, valeur au survol |
| Barre de forme sur 10 parties | Mouvement d'entrée unique, figé en mouvement réduit |

S'y ajoutent l'illustration du champion et la pastille de série MVP (flamme), qui n'existaient dans aucune des deux versions.

**B × v1 · Broadcast doré** : la même base que A × v1, avec l'habillage de diffusion de B.
- « Score bug » D / 26:44.
- Bande rouge de défaite.
- Coins coupés en biais.
- Moments clés en bandeaux.
- « DERNIÈRE PARTIE · DÉFAITE » en capitales condensées, qui entre en volet.

Les capitales condensées de v1 et de B sont la même famille (Big Shoulders), ce qui fait le lien naturel entre les deux. Les biais restent peu nombreux pour ne pas basculer dans le « télé ».

**Ma recommandation : A × v1.** Elle rend l'âme de v1 sans perdre la lisibilité de v2. B × v1 si l'utilisateur veut plus d'énergie esport.

### Lot 14, révision 3 (02/12) : A « Cendre et or » retenue

Choix de l'utilisateur : **A × v1 · Cendre et or** (DECISIONS 02/12).

Fichiers :
- `v2/39-dashboard-a-cendre-or.png` et `.html` (révision 3) ;
- avant / après : `v2/39-dashboard-rev3-avant-apres.png` ;
- Lobby : `v2/40-lobby-cadres.png` et `.html` ;
- nouveaux cadres : `docs/design/refonte-ui/cadres-v3/mvp.webp`, `grinder.webp`, avec leurs scripts `recolor.mjs` et `lobby.mjs`.

La direction B × v1 reste en archive.

1. **Barre latérale complète**, aucune page retirée :
   - Entraînement : Tableau de bord, Mon plan, Session, Enregistrements ;
   - Analyse : Revue, Historique, Statistiques, Labo d'erreurs ;
   - Équipe : Lobby d'équipe, Management, Coaching, Stats collectives, Sessions d'équipe, Essais ;
   - puis Paramètres et Aide.
   La liste est **centrée verticalement** entre le logo et le bloc niveau/XP/série, avec des lignes de 36 px (au lieu de 32), une icône par page et 12 px entre l'icône et le texte. À 900 px de haut, tout tient. Plus bas, la liste défile, et le logo et le bloc niveau restent en place.
2. **Bilan de la semaine** (l'assistant) gardé, à la place du conseil du coach :
   - le résumé (12 parties, 7 V, 58 %, 5 revues, semaine d'avant 44 %) ;
   - **les 3 plus grandes évolutions**, en « avant barré → après » avec l'écart ▲, sans courbe ;
   - une ligne Focus qui reprend le conseil (« Mort avant un objectif », 6 parties sur 15, « En faire mon objectif › »).
3. **Empreinte simplifiée** gardée : une seule forme, le point faible nommé, la valeur au survol.
4. **Aucune courbe décorative** sur le tableau de bord. Les seuls graphiques restants sont le radar (qui montre un point faible nommé) et la barre de forme sur 10 parties (des résultats, pas une courbe).

**Lobby, cadres de récompense** :
- **Même taille pour tous** : chaque cadre est dessiné dans la même boîte, la carte plus 10 % de chaque côté. Le dessin est étiré pour remplir la boîte, avec moins de 7 % de déformation entre formats. Fin des débordements par cadre : le triple dépassait de 14 à 20 %.
- La carte garde une **marge de sécurité de 16 px** (contenu en retrait) : les couronnes et les ailes ne cachent ni le nom ni les chiffres.
- **Nouveaux MVP et Grinder**, au style peint des combos :
  - le MVP est tiré de MVP + Addicted : même métal doré et mêmes feuillages, les gemmes rouges deviennent des topazes ambrées ;
  - le Grinder est tiré de Grinder + Addicted : même métal argenté et mêmes cristaux bleus, les gemmes rouges deviennent des saphirs.
  Les gemmes rouges deviennent ainsi la marque d'Addicted dans chaque combo.
- **Pour Front** :
  - remplacer `src/assets/frames/mvp.webp` et `grinder.webp` par les fichiers `cadres-v3` ;
  - dessiner tous les cadres dans la même boîte (`inset -10%`), en ignorant `AWARD_FRAME_GEOMETRY` ;
  - passer la marge du contenu de la carte à 16 px ;
  - mettre `frameReach` à jour : 10 % partout.
  Le reflet MVP qui balaie le cadre reste.

**Courbes de la v2** : une courbe reste seulement si elle **démontre** quelque chose, avec moments marqués, ligne de repère et phrase d'explication. Le bon exemple est l'analyse de la phase de laning.

| Écran (fichier) | Courbe | Verdict |
|---|---|---|
| Tableau de bord, Dernières parties (`DashboardPage`, `MiniTimeline`) | courbe d'or par ligne | **retirée** avec le bloc |
| Tableau de bord, Erreurs récurrentes (`DashboardPage`, `Sparkline`) | tendance sans repère | **retirée** avec le bloc |
| Historique (`HistoryPage`, `MiniTimeline`) | courbe d'or par partie, sans axe | **retirer la courbe**, garder la bande de glyphes des moments |
| Statistiques, aperçus (`StatsInsightsTab`, `Sparkline`) | monte ou descend, sans repère | **remplacer** par « avant → après ▲ écart », comme dans le bilan de la semaine |
| Statistiques, accueil (`StatsLandingPage`, `ProgressionLineChart`) | moyennes au fil des snapshots | **justifier ou retirer** : ligne de repère du rang, changements de palier marqués, une phrase. Sinon, retirer |
| Analytics / progression des objectifs (`ProgressChart`) | 2 séries d'objectifs | **justifier** : ligne de cible nommée, sessions validées en points pleins, une phrase « 3 sessions sur 5 au-dessus de la cible ». Sinon, compteur « X / Y sessions validées » |
| Labo d'erreurs (`MistakeStatsPage`, `LineChart`) | nombre d'erreurs par semaine | **justifier** : ligne « ta base », marque du jour où l'objectif a commencé, une phrase. Sinon, retirer |
| Stats collectives (`CollectiveStatsParts`, Lot 13) | courbes des 5 KPI et WR sur 8 semaines par joueur | **à trancher** (Lot 13 déjà validé) : retirer les courbes des KPI (l'écart est déjà écrit) et la colonne « 8 sem. » (garder ▲▼ et l'écart). Garder la courbe WR du détail joueur, avec une ligne 50 % et la meilleure et la pire semaine marquées |
| Fiche d'essai (`TrialStatsView`, Lot 10) | Dmg/min par partie | **garder** : ligne de référence, V/D marquées, sélecteur |
| Revue, une partie | courbe d'or avec glyphes aux minutes des moments | **garder** : moments marqués, ligne zéro |
| Session d'équipe (`PlayerTimelineBlocks`) | courbe par joueur, moments marqués | **garder**, c'est le modèle de la phase de laning |

## Lot 15 · Lobby : révélation de carte à chaque nouveau cadre (02/12, prototype)

Demande de l'utilisateur : quand un joueur obtient un nouveau cadre, la carte apparaît d'abord pleine (dos de carte), la caméra zoome, la carte se fissure puis explose en éclats et révèle le champion (ou le skin), le fond de carte, le cadre et le pseudo. D'un cadre à un autre, la carte se reconstruit d'abord en dos plein, puis la même explosion révèle le nouveau cadre.

Prototype : `v2/41-lobby-reveal.html`. Il se lance de lui-même ; on peut choisir la séquence 1 ou 2, les cadres A et B, le mouvement réduit et un ralenti ×4. Un clic sur la carte passe l'animation. Une liste à gauche montre les repères de son émis.

**Séquence 1 · nouveau cadre** (3,3 s). Rôles : l'acteur principal est la carte, puis les éclats ; le soutien est le pseudo ; le décor est le halo et les étincelles.

| Temps | Ce qui se passe |
|---|---|
| 0 → 0,38 s | Le dos de carte apparaît (opacité et échelle 0,94 → 1, sortie amortie) |
| 0,38 → 1,9 s | La caméra s'approche (×1,16, accélération puis décélération). La gemme centrale bat deux fois, puis reste allumée |
| 1,15 → 1,9 s | Les fissures partent de la gemme. 17 rayons qui ondulent et des segments d'anneaux, en lumière blanche chaude avec un liseré dans la couleur du cadre. Le front accélère et la caméra tremble de plus en plus (2 px au plus) |
| 1,9 s | **Éclatement** : un flash de 160 ms et environ 150 éclats (le dos découpé selon les fissures). Ils partent de la gemme et viennent vers la caméra en profondeur (×1,9 au plus) en tournant. Ils passent dans la lumière, avec un reflet et une arête claire, retombent sous la gravité et s'éteignent en 1,3 s. 150 étincelles avec traînée, un coup de caméra de 5 px qui s'amortit |
| 1,9 → 2,6 s | Derrière : la carte révélée (illustration du champion, fond, nom du champion, cadre) passe de 1,07 à 1, sa lumière blanche s'éteint, le halo de la couleur du cadre monte. La caméra revient à ×1 |
| 2,15 s | Le pseudo apparaît au-dessus (opacité et 10 px de translation, 450 ms), avec « Nouveau cadre · … » |
| 2,55 → 3,3 s | La bande de lumière passe une fois sur le cadre (le reflet MVP actuel) |

**Séquence 2 · cadre A → cadre B** (≈ 4,7 s) :
- 0 → 0,35 s : la carte A est montrée avec « Cadre actuel · … » ;
- 0,35 → 1,4 s : les éclats du dos B arrivent de leur position d'explosion, l'explosion jouée à l'envers. Ceux de l'extérieur arrivent d'abord, la gemme se referme en dernier. Pendant ce temps, la carte A recule (×0,97) et s'efface ;
- 1,4 → 1,85 s : verrouillage. Les fissures brillent une dernière fois puis se referment, avec une pulsation du halo ;
- ensuite, la séquence 1 reprend au zoom, avec le cadre B.

**Mouvement réduit** (`prefers-reduced-motion`, ou le bouton du prototype) : un fondu de 300 ms du dos (ou de la carte A) vers la carte révélée, et le pseudo en fondu de 200 ms. Pas de zoom, de tremblement, d'éclats ni de flash.

**Interruption** : un clic amène à l'état final (carte révélée et pseudo). Relancer pendant une séquence repart proprement de zéro.

**Technique** :
- Un seul `<canvas>` 2D pour la carte, les fissures, les éclats et les étincelles.
- Le pseudo est un élément HTML animé seulement en `opacity` et `transform`.
- Les éclats sont découpés une fois dans un **atlas** : une texture pour le dessin, une pour la version éclairée, au lieu d'environ 300 canvas.
- **Pré-tournage** : sous Windows, la première utilisation de chaque effet (fondu additif, dégradés, découpe) arrête une image de 50 à 160 ms, le temps que le navigateur prépare la carte graphique. La préparation joue donc 13 instants clés sur le canvas quasi invisible, à raison d'une image par instant : un `clearRect` complet efface les dessins en attente, donc les instants ne peuvent pas partager une image. Cela prend 85 à 100 ms, avant que le dos n'apparaisse.
- Mesuré dans une vraie fenêtre (Edge, écran 240 Hz), en densité 1× et 2× : **aucune image au-dessus de 4,3 ms** pendant les deux séquences, contre des arrêts de 150 ms sans le pré-tournage. À re-mesurer sur une machine modeste avant de livrer.
- Pour Front : le geste est rare (une fois par nouveau cadre), c'est le seul endroit du Lobby avec un budget « plaisir ». Rien d'autre ne bouge pendant la séquence. Le canvas est détruit à la fin et la carte normale reprend sa place.

**Quand ça se déclenche** : une fois par nouveau cadre et par joueur, **à la prochaine ouverture du Lobby** par le joueur concerné, sur sa propre carte, qui est mise en avant au centre avant de reprendre sa place.
- La séquence 1 se joue quand on passe d'aucun cadre à un cadre. La séquence 2 quand on passe d'un cadre à un autre (par exemple MVP → MVP + Grinder).
- Le dernier cadre vu se mémorise par joueur et par cadre (côté compte, pour ne pas rejouer sur un autre appareil).
- Les coéquipiers voient seulement la carte à jour, sans la séquence, sauf s'ils ouvrent la carte : une version courte, l'éclatement seul, 1,4 s.
- Plusieurs cadres débloqués d'un coup : un seul passage, vers le cadre final.

**Où vivent les dos de carte** :
- `src/assets/card-backs/<cadre>.webp`, un par cadre (`mvp`, `grinder`, `addicted`, les combos, `triple`), au format du cadre (boîte carte + 10 %) ;
- l'origine des fissures est la gemme centrale du dos, déclarée par fichier (`{ gem: [x %, y %] }` à côté de l'image) ;
- un dos par défaut sert pour un cadre sans dos.

Les deux dos envoyés par l'utilisateur (cadre doré, gemmes bleues et roses, ailes, saphir sombre central ; cadre acier, grands cristaux rouges et bleus) vont dans `assets/` dès réception. En attendant, le prototype dessine un dos provisoire (panneau sombre, treillis, médaillon et gemme) sous le vrai cadre peint.

**Repères de son** (facultatifs, aucun fichier fourni). Le prototype émet ces événements :

| Instant | Son suggéré |
|---|---|
| back · appear | souffle grave |
| zoom · start | montée de tension |
| crack · start | verre qui craque, en montée |
| shatter | impact et pluie d'éclats de verre |
| sheen | tintement léger |
| reassemble · start | souffle inversé |
| reassemble · lock | clac métallique |

Le volume suit le réglage de l'app, et rien ne se joue en mouvement réduit.

### Lot 15, correction 1 (02/12)

Prototype à voir sur `http://localhost:5261/docs/design/refonte-ui/v2/41-lobby-reveal.html` (serveur `proto-root`).

1. **Le dos de carte est plein et opaque.** Avant la fissure, rien de la carte n'est visible : ni fond, ni champion, ni nom. En attendant les illustrations de l'utilisateur (`src/assets/card-backs/<cadre>.webp`), chaque cadre a un dos provisoire peint dans ses couleurs, en deux familles inspirées de ses deux exemples :
   - **orné** (MVP, Addicted, MVP + Grinder, MVP + Addicted, le triple) : toute la surface en damas de quatre-feuilles, rayons partant de la gemme, anneaux de filigrane festonnés, bande dorée, rosettes d'angle, cabochons sur l'anneau et les diagonales, deux gemmes taillées sur l'axe et une grande gemme taillée au centre (saphir sombre pour le triple, comme l'exemple a) ;
   - **cristal** (Grinder, Grinder + Addicted) : acier entièrement pavé de cristaux facettés (bleus, ou bleus et rouges comme l'exemple b), joints d'acier, bande et rivets, une grande gemme taillée sur une monture octogonale.
   Les fissures partent toujours de la gemme centrale.
2. **Cadre A → cadre B : la reconstruction est supprimée.** La carte A (champion, fond, nom) **se retourne** :
   - 0,35 → 0,6 s : A se referme jusqu'à la tranche, en s'assombrissant, soulevée de 4 % ;
   - 0,6 → 0,92 s : le dos B s'ouvre ;
   - 0,7 → 1,15 s : un reflet traverse B et le halo bat une fois.
   Le pseudo disparaît au début du retournement. Ensuite, la séquence 1 reprend au zoom (fissure, éclatement, révélation de B). Durée totale : environ 3,9 s.
   Repères de son : « flip » (carte qui pivote) et « back B · shown » (frappe sourde) remplacent « reassemble ».
3. Toujours **aucune image au-dessus de 4,3 ms** dans les deux séquences, mesuré dans une vraie fenêtre, avec 100 ms de préparation.

### Lot 15, correction 2 (02/12) : les vrais dos de carte

Les deux dos fournis par l'utilisateur sont dans `src/assets/cards-backs/` (PNG d'origine, 832 × 1456, opaques, intacts).

Copies compressées pour l'app et le prototype, recadrées sur la carte (marge noire retirée), à 720 × 1260 avec des coins arrondis :
- `dos-or-orne.webp` (264 Ko, tiré de `…legendary_ornate…c707abdf…png`) : or orné, gemmes bleues et roses, ailes, saphir au centre ;
- `dos-acier-cristal.webp` (168 Ko, tiré de `…ornate…empty_cente…d540e426…png`) : acier pavé de grands cristaux rouges et bleus, gemme rouge au centre.

**Attribution** :

| Dos | Cadres |
|---|---|
| Or orné | MVP, MVP + Grinder, MVP + Addicted, le triple |
| Acier cristal | Grinder, Grinder + Addicted, Addicted |

Un vrai dos est une carte complète avec sa propre bordure : il remplit seul la boîte du cadre (carte + 10 %), sans cadre posé dessus. Les fissures partent de sa gemme centrale, à 50 % / 48 % de la boîte, ce qui tombe juste sur les deux dos.

Le prototype utilise les vrais dos par défaut. Un bouton « Dos » permet de revoir les dos provisoires.

**Encore à faire** : avec deux dos pour sept cadres, la révélation n'annonce pas quel cadre arrive, puisque MVP et MVP + Grinder ont le même dos. Pour que chaque passage soit unique, il faudrait au moins un dos propre au triple (le rang légendaire) et un pour Addicted (rouge, braises). Sinon, le dos peut indiquer la famille et le cadre se découvre à l'explosion, ce qui fonctionne aussi.

### Lot 15, correction 3 (02/12) : un dos par cadre

L'utilisateur veut un dos différent pour chaque cadre. Les 7 dos sont reconstruits à partir de ses deux illustrations, en recolorant les pierres, les cristaux, le fond (et le métal) selon les pierres du cadre. Les PNG d'origine ne sont pas modifiés.

- Script : `docs/design/refonte-ui/cadres-v3/dos-par-cadre.mjs`.
- Sortie : `src/assets/cards-backs/dos-<cadre>.webp`, 720 × 1260 px, coins arrondis, 160 à 270 Ko chacun.

| Cadre | Base | Recoloration |
|---|---|---|
| MVP | or orné | gemmes en topaze et ambre, fond bleu-vert passé en brun chaud |
| MVP + Grinder | or orné | gemmes roses en saphir, l'or tourne à l'argent (comme le cadre argent et or) |
| MVP + Addicted | or orné | toutes les gemmes en rubis, fond bordeaux |
| Les trois | or orné | l'original (saphir central, gemmes roses et bleues) |
| Grinder | acier cristal | tous les cristaux en saphir |
| Addicted | acier cristal | tous les cristaux en rubis |
| Grinder + Addicted | acier cristal | l'original (bleu en haut, rouge en bas) |

Le prototype prend le dos du cadre B. Le bouton « Dos » montre encore les dos provisoires. Toujours aucune image au-dessus de 4,3 ms.

**Limite** : ce sont des variantes de couleur de deux dessins, pas sept dessins. Pour que chaque cadre ait aussi sa propre forme, il faudra de nouvelles illustrations (Midjourney, même format 832 × 1456). Elles passeront par le même script ou le remplaceront.

### Lot 15, correction 4 (02/12) : des motifs différents, pas seulement des couleurs

L'utilisateur : « tu m'as juste changé les couleurs, je veux aussi des motifs différents ». Chaque dos est maintenant composé de deux couches.
- **La bordure peinte de son propre cadre** : les 7 cadres sont différents (ailes, couronne, cristaux, braises, feuillages).
- **Au centre, un motif symétrique propre à ce cadre**, découpé dans ses dos recolorés.

| Cadre | Motif du centre |
|---|---|
| MVP | grand médallion doré en miroir 4 côtés (ailes et gemmes ambrées) |
| Grinder | damier de losanges de saphir, 2 × 3 |
| Addicted | losanges de rubis en écailles, 2 × 4 |
| MVP + Grinder | médaillon argent ovale avec un œil de saphir |
| MVP + Addicted | bandes dorées en miroir avec des rubis taillés |
| Grinder + Addicted | grand cristal bleu en losange, éclats rouges |
| Les trois | brocart or et rubis, 2 × 3, sous la couronne du cadre |

- Script : `docs/design/refonte-ui/cadres-v3/dos-motifs.mjs`, à lancer après `dos-par-cadre.mjs`.
- Sortie : `src/assets/cards-backs/dos-<cadre>.webp`. Les versions où seule la couleur change sont gardées en `dos-couleur-<cadre>.webp`, et les PNG d'origine restent intacts.
- Le prototype les utilise et reste à 4,3 ms par image au plus.

**Limite** : ce sont des compositions en miroir des deux illustrations fournies. Certains centres ont l'aspect symétrique d'un kaléidoscope, en particulier MVP + Grinder et Grinder + Addicted. Pour un rendu au niveau des originaux, la solution reste 7 illustrations dédiées, au format 832 × 1456. Graphic peut fournir les 7 descriptions Midjourney, une par cadre.

### Lot 15, correction 5 (02/12) : la transition A → B devient une transmutation

L'utilisateur trouvait le retournement trop générique (« transition PowerPoint »). La carte A **se transforme maintenant morceau par morceau** en dos B. Durée 2,0 s, puis le zoom, la fissure et l'explosion habituels.

| Temps | Ce qui se passe |
|---|---|
| 0 → 0,55 s | A tient. Un reflet dans la couleur de A passe sur son cadre, la gemme de A s'allume, le pseudo s'efface |
| 0,55 → 1,8 s | A est découpée en environ 380 tesselles en losange (18 px). Une onde partie de la gemme les retourne une à une, de l'intérieur vers les bords, en 0,34 s chacune et avec un léger décalage aléatoire. Chaque tesselle porte le morceau exact de A (portrait du champion, métal et gemmes du cadre A) puis le morceau correspondant du dos B. En basculant, elle se soulève (×1,22 au plus), pivote un peu, s'assombrit quand elle est de tranche, et son arête s'allume au moment du retournement |
| même temps | Un anneau de lumière suit le front de l'onde ; sa couleur passe de celle de A à celle de B, et il projette des étincelles |
| 1,62 → 2,0 s | B est en place, son halo bat une fois |

- Repères de son : « transmute · charge » (bourdonnement qui monte), « transmute · wave » (cascade de tuiles qui claquent), « back B · lock » (frappe sourde et tintement).
- Technique : les tesselles sont pré-découpées dans deux atlas (morceaux de A, morceaux de B), et une tesselle en vol coûte un `drawImage`. Mesuré : aucune image au-dessus de 4,3 ms, pour environ 215 ms de préparation.

### Lot 15, correction 6 (02/12) : les dos Gemini de l'utilisateur

Planche de 8 dos générée par l'utilisateur avec Gemini (1376 × 768), copiée dans `src/assets/cards-backs/gemini/`. Script : `docs/design/refonte-ui/cadres-v3/dos-gemini.mjs` (mode `hybrid`).

Traitement de chaque dos :
- découpe et détourage du fond blanc ;
- agrandissement ×1,9 (Lanczos et léger renfort de netteté) ;
- **allongement** de ≈ 0,9 au format 4:7 de la carte. Il combine un étirement vertical global ×1,2 et deux larges bandes étirées (15-37 % et 63-85 % du corps), ce qui laisse intacts les coins et la gemme centrale. Une répétition en miroir et un étirement de bandes fines ont été essayés et rejetés : zigzags et bavures.

Sortie : `dos-<cadre>.webp` (720 × 1260), avec les ailes et la couronne gardées dans la marge.

| Dos Gemini | Cadre |
|---|---|
| Or, topaze ambrée, laurier | MVP |
| Or, rubis, laurier | MVP + Addicted |
| Acier, ailes dorées, engrenages, saphir | MVP + Grinder |
| Or, couronne de cristal, ailes, rubis | Les trois |
| Acier bleu, saphir en losange | Grinder |
| Bronze noirci, braises, rubis | Addicted |
| Acier, cristaux bleus, rubis central | Grinder + Addicted |
| Améthyste et ronces | aucun pour l'instant (`dos-extra-amethyste.webp`, gardé pour un futur cadre) |

Ce n'est **pas de la vraie HD** : l'agrandissement ne crée pas de détail, et un agrandisseur IA (Real-ESRGAN ou équivalent) ferait mieux. Il reste un léger liseré blanc sur certains bords (le bas de MVP + Grinder). Le prototype est toujours à 4,3 ms par image au plus.

Prompts d'animation vidéo pour comparer avec Gemini : `cadres-v3/PROMPTS_ANIMATION.md`.

### Lot 15, correction 7 (02/12) : cadres et dos en HD, animation maison conservée

L'utilisateur a passé les dos et les cadres en HD avec Upscayl (×8 ; `assets/hd-a-faire` → `assets/hd-fait`).

Il a essayé les vidéos Gemini de transition (« fonte et reforge ») et **les abandonne** : le rendu n'est pas assez beau, et la taille du cadre change d'une vidéo à l'autre. **On garde la transmutation en tesselles** (correction 5). Les paires préparées dans `assets/hd-fait/paires/` ne servent plus.

- **Dos HD** : script `cadres-v3/dos-hd.mjs`. Allongés au format 4:7 avec la méthode hybride, dans la boîte du cadre :
  - `assets/hd-fait/dos-4-7/dos-<cadre>.png`, 1800 × 3150, la source ;
  - `src/assets/cards-backs/dos-<cadre>.webp`, 720 × 1260, pour l'app et le prototype.
- **Cadres HD** : `docs/design/refonte-ui/cadres-v3/hd/<cadre>.webp`, 1080 × 1890, chacun étiré à la même boîte (carte + 10 %, Lot 14 rév. 3), de 285 à 400 Ko. Le prototype les utilise.
- **Pour Front** : remplacer `src/assets/frames/*.webp` par ces fichiers HD. La géométrie par cadre (`AWARD_FRAME_GEOMETRY`) devient inutile, comme prévu au Lot 14.
- Performance : toujours 4 ms par image au plus, sur deux mesures.
- **Cadrage du champion** (retour de l'utilisateur : un bout du cadre passait sur le champion). L'illustration ne couvre plus toute la carte, mais **l'ouverture réelle du cadre**. Elle est mesurée sur la transparence du cadre : remplissage depuis le centre, resserré sur les lignes du quart pour exclure les ornements qui débordent vers l'intérieur. L'illustration recouvre cette ouverture plus 6 px sous le bord intérieur, ancrée vers le haut pour garder le visage. Le nom du champion et le rang se calent sur le bas de l'ouverture.
  Pour Front : calculer l'ouverture une fois par cadre (ou la déclarer à côté du fichier) et l'utiliser comme zone de l'illustration dans `PlayerCard`.

### Lot 15, correction 8 (02/12) : cadres plus fins, pseudo vertical

- **Cadres plus fins et moins encombrants.** Chaque cadre HD est dessiné en 9 morceaux autour de son ouverture mesurée :
  - les coins et les bords sont réduits à 70 % de leur épaisseur ;
  - les bords s'étirent seulement dans le sens de la longueur ;
  - l'ouverture tombe 3 px à l'intérieur du bord de la carte.
  Le champion occupe donc toute la carte et le cadre ne mord plus dessus. Les côtés et le bas tiennent dans la boîte carte + 10 %. Au-dessus, la carte a 90 px de marge pour que la couronne et les ailes dépassent sans être écrasées.
  Pour Front : même découpe en 9 avec `border-image`, ou un rendu canvas. Les épaisseurs sont celles de l'ouverture mesurée × 0,7.
- **Pseudo vertical**, comme dans l'app (`PlayerCard` › `CardName`) : écrit sur la carte, de haut en bas, le long du bord droit, dans la moitié basse. Big Shoulders 800, `#F3DCA4`, contour d'encre `#14091d` et ombre sombre. Il apparaît et se transforme avec la carte (tesselles, éclats). Au-dessus de la carte, il ne reste que la ligne « Nouveau cadre · … ». Le nom du champion en grand est retiré.
- Mesuré : 4 ms par image au plus.
- **Plus de vides entre le champion et le cadre** (retour de l'utilisateur). L'illustration ne s'arrête plus au rectangle d'ouverture : elle va jusqu'au vrai bord intérieur du cadre. Le cadre est rendu seul, puis on remplit son extérieur depuis les bords du canvas ; tout ce qui n'est pas extérieur reçoit l'illustration, sous le cadre.
  Pour Front : même masque, calculé une fois par cadre et mis en cache, ou `mask-image` avec un masque PNG exporté par cadre.

## Lot 16 · Statistiques (onglet Analyse) : mise en page (02/12, maquette à valider)

L'utilisateur : « le layout de la page Statistiques est immonde ».

Fichiers :
- avant : `v2/42-statistiques-avant.png` (harness, thème Or, 1 440 px, 7 400 px de haut) ;
- après : `v2/42-statistiques.png` (1 440 px), `v2/42-statistiques-1024.png`, `.html` et source `.mjs`.

Le langage est Cendre et or (Lot 14). **Toutes les données sont gardées.**

**Constat** (critique-composition, critique-information-density) :
- environ 25 blocs empilés sans ordre de lecture (bilan, progrès, tendances, empreinte, tableau, deux tableaux de pool, puis les habitudes et les moyennes) ;
- deux colonnes de hauteurs très inégales, dont une colonne droite flottante (radar minuscule et liste de 9 chiffres, nuage seul en bas) ;
- largeurs de blocs irrégulières, beaucoup d'espace mort ;
- une courbe « Progression au fil du temps » sans repère ;
- un donut qui répète les 55 %.
Le texte coupé à gauche signalé par l'utilisateur n'est pas reproduit dans le harness, ni à 1 440 ni à 1 024 px : il dépend sans doute de la largeur de sa fenêtre. La maquette n'utilise aucune largeur fixe.

**Mise en page** :
- colonne de contenu de 1 260 px maximum, centrée ;
- grille de 12 colonnes, gouttières de 16 px ;
- sommaire collant en haut, avec une puce par section ;
- à 1 024 px, les blocs passent à 6 ou 12 colonnes, sans trou.

**Les 6 sections, dans l'ordre de lecture** :
1. **Ta semaine** (8 + 4 colonnes). À gauche, le verdict (12 parties, 7 V, 58 %, 5 revues, et l'écart avec la semaine d'avant), le Focus avec son objectif suggéré, puis les 3 autres constats. À droite : priorité de la semaine, règle de l'équipe, progrès sur l'objectif (1,1 → 0,7), tendances détectées.
2. **Ce qui te fait gagner** :
   - filtres sur une ligne ;
   - la phrase « Devant à 15:00, tu gagnes 78 %… » à côté de son nuage (une partie par point, trait à 0 g, zone « devant » teintée, les deux taux écrits sur le dessin) ;
   - le tableau des 7 indicateurs (plage p25-p75 et trait de la valeur actuelle, repère du niveau, tendance) ;
   - trois cartes : ce qui compte pour toi, toi au meilleur vs au pire, durée, défaites et heure.
3. **Ton profil de joueur** : l'empreinte centrée et grande, avec la forme des 15 dernières parties (pleine, or) sur celle des 40 dernières (pointillés) et une légende d'une ligne. Le point faible est nommé, avec son recul (20, contre 28 sur 40 parties), et les valeurs s'affichent au survol ; la liste de 9 chiffres est retirée. À côté, les chiffres du moteur avec ta place sur 100 en barre.
4. **Champions, rôles et duos** : un seul tableau de pool (toutes les colonnes et la tendance), par rôle, avec qui tu gagnes.
5. **Tes habitudes de jeu** : quand tu joues le mieux (moment et jour, trait à 50 %, nombre de parties), longueur de séance, objectifs tenus par semaine.
6. **Moyennes de tes 20 dernières parties** :
   - la ligne d'en-tête reprend les totaux (84 parties, KDA 3,47, CS/min 6,1, vision 31,0, objectifs 72 %, sessions) ;
   - 7 indicateurs avec leur écart, plus « plus forte progression » et « à surveiller » ;
   - 6 familles en cartes égales (les mesures sans donnée sont regroupées sur une ligne grisée) ;
   - chiffres de match et participation aux objectifs.

**Retirés en tant que blocs** (leurs chiffres restent ailleurs) : le donut « Taux de victoire », la rangée des 6 totaux, la courbe « Progression au fil du temps » (règle du 02/12 : une courbe doit démontrer quelque chose ; les écarts sont écrits en ▲).

### Lot 16, révision 2 (02/12) : des onglets qui tiennent sans défiler

L'utilisateur : la page est mieux mais trop longue ; il la veut en onglets, chacun sur un écran sans défiler.

Fichiers :
- un écran par onglet, `v2/42-statistiques-r2-<n>.png` (1440 × 900, ligne rouge pointillée au bas de l'écran) et `.html` ;
- la planche des 7 : `v2/42-statistiques-r2-planche.png` ;
- la source : `42-statistiques-r2.mjs`.

L'en-tête est compacté sur une ligne : le titre et les onglets Analyse, Progression, Succès. En dessous, la barre des 7 onglets de section reste collée en haut.

| # | Onglet | Contenu | Hauteur à 1440 | À 1024 |
|---|---|---|---|---|
| 1 | Ta semaine | verdict et Focus, 3 constats ; priorité, règle d'équipe, progrès, tendances | 603 px | 844 px |
| 2 | Ce qui te fait gagner | filtres ; phrase « devant à 15:00 » et son nuage ; tableau des 7 indicateurs | 690 px | 784 px |
| 3 | Tes leviers | ce qui compte pour toi ; toi au meilleur vs au pire ; durée, défaites, heure | 554 px | 892 px |
| 4 | Profil | empreinte (15 vs 40 parties) ; chiffres du moteur | 679 px | 708 px |
| 5 | Champions | pool (une seule table) ; par rôle ; avec qui tu gagnes | 584 px | 733 px |
| 6 | Habitudes et matchs | quand tu joues le mieux, longueur de séance, objectifs tenus ; chiffres de match ; participation aux objectifs | 670 px | 804 px |
| 7 | Moyennes | ligne des totaux ; 7 indicateurs avec leur écart, plus forte progression, à surveiller ; 6 familles | 802 px | 886 px |

**Aucun onglet ne défile**, ni à 1440 × 900 ni à 1024 × 900. À 1024, les onglets gardent leurs colonnes (avec un texte un peu plus petit) au lieu de passer à une colonne, sinon « Tes leviers » débordait de 310 px.

Toutes les données de la révision 1 restent, sans tiroir « voir tout » nécessaire. Les valeurs de l'empreinte restent au survol.

## Lot 17 · Thèmes v4 : personnalisation précise et nouvelles palettes (02/12, maquette à valider)

L'utilisateur : la personnalisation n'est pas assez précise (couleurs de la barre latérale, du fond, du texte et des cartes séparées), une app noire à côté d'une barre rose n'a « aucun sens », et les thèmes de base ne sont pas assez différents.

Fichiers :
- page Paramètres › Apparence, interactive : `v2/43-themes.html` (`?t=<id>` pour une palette, `?demo=gris` reproduit le cas de l'utilisateur, `?board=1` pour la planche) ;
- captures :
  - `v2/43-themes.png` : les 14 palettes sur un vrai écran (Statistiques : chiffres, tableau V/D avec glyphes, bouton, lien) ;
  - `v2/43-themes-apparence.png` et `-apparence-latte.png` ;
  - `v2/43-themes-perso-alerte.png` ;
- noyau : `v2/themes-v4/kit.js` (palettes, calcul, contrôle APCA, correction, code de partage) ;
- rapport : `themes-v4/themes-v4.txt` et `.json`, source `report.cjs`.

**Le bogue de la capture** (pour Front), constaté dans le code : il y a deux réglages de fond indépendants.
- La barre latérale et les surfaces sont dérivées du fond du thème (`themeV3.derive`, `bg`).
- Le fond de l'application est écrasé par le réglage d'arrière-plan (`appearance.ts:125` : `--app-bg-color` = la couleur unie choisie), qui ne passe pas par le thème.

Avec un fond de thème gris clair rosé (`#B3A8A8`) et un arrière-plan noir, la barre vient du premier et l'app du second. Correction : un seul fond, celui du thème. L'arrière-plan (image ou couleur) se pose **par-dessus** ce fond avec un voile, et ne remplace jamais `--ground`. Dans le thème personnalisé, la barre a son propre sélecteur. Son texte est calculé à partir de **son** fond, plus jamais à partir du fond de l'app ni de l'accent.

### 1. Les palettes de base (14, toutes à 0 échec APCA)

| Palette | Type | Origine · licence |
|---|---|---|
| Cendre et or | sombre, défaut | Ascend (Lot 14) |
| Arène | sombre, encre marine et turquoise | Ascend, inspirée des habillages esport |
| Catppuccin Mocha | sombre, mauve | Catppuccin · MIT |
| Catppuccin Latte | clair, lavande | Catppuccin · MIT |
| Nord | sombre bleu-gris, givre | Arctic Ice Studio · MIT |
| Dracula | sombre, rose | Dracula Theme · MIT |
| Gruvbox | sombre chaud, jaune | morhetz/gruvbox · MIT |
| Rosé Pine | sombre prune, rose poudré | Rosé Pine · MIT |
| Rosé Pine Dawn | clair crème rosé | Rosé Pine · MIT |
| Ayu Light | clair blanc, orange | ayu-theme · MIT |
| Solarized Dark | sombre pétrole, bleu | Ethan Schoonover · MIT |
| Solarized Light | clair crème, bleu | Ethan Schoonover · MIT |
| Everforest | sombre vert de forêt | sainnhe/everforest · MIT |
| Kanagawa | sombre encre, or pâle | rebelot/kanagawa.nvim · MIT |

**Choix et vérification** :
- Tokyo Night a été écartée : trop proche de Catppuccin Mocha (distance OKLab moyenne de 0,04 sur le fond, la barre et l'accent).
- Dracula prend son rose au lieu du violet (trop proche de Mocha), et Solarized Dark prend son bleu au lieu du jaune (trop proche de Gruvbox).
- La paire la plus proche est maintenant Rosé Pine Dawn / Ayu Light, toutes deux claires : crème rosé contre blanc, accent vieux rose contre orange.

**Tokens** : chaque palette définit les 23 tokens.
- Repris de la palette : `sidebar`, `ground`, `surface`, `raised`, `rule`, `ruleStrong`, `textHi`, `text`, `textLow`, `accent`, `fatale`, `grave`, `win`, `blue`.
- Calculés : `sidebarText`, `sidebarHover`, `sidebarActive`, `sidebarActiveText`, `accentFill`, `onAccent`.
- `accentFill` est nouveau : c'est le fond des boutons. L'accent garde sa teinte pour le texte et les traits. Le fond du bouton s'éclaircit (ou s'assombrit) juste assez pour que son texte atteigne Lc 75. Sans lui, 11 palettes échouaient sur le texte des boutons.

**Contrôle** : seuils des thèmes v3 (titre 90, texte 75, secondaire 60, accent 60, bouton 75, données 60, bordure 7). Les couleurs publiées trop pâles pour un texte d'interface sont ajustées au plus petit pas qui passe. Chaque ajustement est écrit dans le rapport : les gris de commentaire de Dracula, Nord et Kanagawa, et presque tout Solarized, conçus pour du code, ne pour une interface. Les couleurs de victoire, défaite et gravité restent lisibles sur toutes les palettes.

### 2. Le thème personnalisé

**Sélecteurs séparés** : fond de la barre latérale, fond de l'application, couleur du texte, fond des cartes, accent (élément actif et boutons), et bordures (facultatif, sinon calculées). Chaque ligne a la pastille, le code hexadécimal modifiable et l'état de contraste mesuré. Les fonds clairs, sombres ou saturés sont tous permis.

**Calculé à partir de ces couleurs** :
- titres et texte secondaire, dérivés du texte et amenés à leur seuil ;
- surfaces surélevées et bordures ;
- texte de la barre : la couleur du texte si elle passe Lc 75 sur la barre, sinon un texte clair ou foncé choisi pour **ce** fond, avec une phrase qui le dit ;
- couleurs des données : teintes fixes (défaite 25°, ? 62°, victoire 150°, bleu 245°), amenées à Lc 60 **sur le fond des cartes**, là où elles s'affichent ;
- fond des boutons et encre.

**Garde-fou de lecture** :
- Contraste APCA mesuré en direct sur 13 paires (titre, texte sur le fond et sur les cartes, secondaire, barre, élément actif, accent, bouton, défaite, ?, victoire, bleu, bordure).
- Une paire sous le seuil affiche une alerte avec la valeur mesurée et le seuil, par exemple « ⚠ Texte sur les cartes : Lc 32 (il faut 75) », et un bouton **« Corriger »**.
- « Corriger » déplace **seulement** la couleur concernée, du plus petit pas qui passe. Si cette couleur ne peut pas suffire, il corrige le fond concerné à la place. Exemple : sur un fond de carte gris moyen, aucune couleur n'atteint Lc 60, pas même le noir. Le fond des cartes passe de `#B3A8A8` à `#827878`, et le texte et les données passent.
- Rien n'est jamais refusé : le joueur peut garder un thème sous le seuil.
- Tant que le thème personnalisé a une alerte, **la page Apparence reste dans le dernier thème lisible** ; l'aperçu, lui, montre le thème du joueur. Un bouton « Appliquer quand même » l'applique à toute l'app.

**Code de partage** : `ASC1-` suivi des 5 ou 6 couleurs en base64url (26 à 30 caractères), avec « Copier mon code » et « Importer ».

### 3. La page Paramètres › Apparence

Deux colonnes de hauteurs proches (règle du Lot 16).
- À gauche : la galerie (14 vignettes à la taille de leur contenu, plus « Le tien ») et l'éditeur personnalisé.
- À droite, collé au défilement : l'aperçu en direct (barre, chiffres, tableau V/D avec glyphes, bouton, lien, donnée bleue) et la liste des contrastes mesurés.

Les sous-sections des Paramètres passent en onglets horizontaux (audit layout du 02/12).

## Lot 18 · Cadre par défaut du Lobby (02/12, maquette à valider)

Demande : remettre l'ancien cadre par défaut (cartes sans cadre de récompense) et en proposer deux versions embellies, l'une à ornements asiatiques, l'autre à ornements hextech. Les cadres de récompense sont validés tels quels (même taille de carte, illustration jusqu'au cadre).

Fichiers :
- page `v2/44-cadre-defaut.html` (à ouvrir via `localhost:5261` : la page lit l'ouverture des cadres de récompense, ce qu'un navigateur refuse en `file://`) ;
- capture `v2/44-cadre-defaut.png` : rangée du Lobby à 1440, en thème Or puis Craie, avec les 3 options à côté des cadres MVP et Grinder (découpés comme au Lot 15), plus un gros plan du haut de carte ;
- les SVG pour Front : `docs/design/refonte-ui/cadres-v3/defaut/{ancien,asiatique,hextech}.svg` (viewBox 100 × 175 = la carte, `preserveAspectRatio="none"`) ;
- source : `44-cadre-defaut.mjs`.

**1. L'ancien cadre, restauré à l'identique.** Vérifié dans l'historique : de la première carte (19/11, `dee94ad`) jusqu'à la refonte v2 (`06300d5~1`), `PlayerCard` dessinait deux filets dorés.
- `inset 3.5cqw`, bord 1 px `#E4C285` à 55 % ;
- `inset 5.5cqw`, bord 1 px `#E4C285` à 20 %.

Depuis le 30/11, il est remplacé par le masque « Titulaire » du Lot 9 (`CardFrame`). Le SVG `ancien.svg` reproduit exactement ces deux traits.

**2. Ornements asiatiques.**
- Les deux filets sont gardés ; l'intérieur passe en laque rouge `#B3332A` à 55 %.
- Une équerre en grecque (motif 回) dans chaque coin, avec un petit losange de laque.
- Un nuage ruyi doré, de 18 % de la largeur, en haut et en bas au centre.

**3. Ornements hextech** (création originale, sans reprise d'un motif ni d'une ressource Riot).
- Filet extérieur en laiton `#C9A45E` aux coins chanfreinés ; filet intérieur bleu cristal `#6FD3F0` à 28 %.
- Équerres géométriques avec un rivet dans chaque coin.
- Un petit cristal taillé en losange, tenu par deux barres de laiton, en haut et en bas au centre.
- Deux éclats de cristal sur chaque côté.

**Règles communes aux trois** :
- Tout reste dans la bande des 6 % du bord : la carte et l'illustration gardent leur taille.
- Traits de 0,3 à 0,55 unité (environ 0,6 à 1,1 px sur une carte de 200 px).
- Rien ne dépasse de la carte : ni ailes, ni couronne, ni volume. C'est ce qui place ces cadres nettement en dessous des cadres de récompense en prestige ; le côte-à-côte le montre.
- Le fond de la carte reste sombre dans tous les thèmes.

**Pour Front** :
- remplacer `CardFrame` (masque Titulaire) par le SVG choisi pour les cartes sans cadre de récompense ;
- le SVG se pose sur toute la carte (`absolute inset-0`), sous le pseudo vertical et le rôle.

## Lot 19 · Coaching › Suivi équipe (03/12)

Maquettes : `v2/45-*.png/html`, générées par `v2/45-suivi-equipe.mjs`. Tous les écrans ont été mesurés à 1440×900, 1024×768 et 1920×1080 : rien ne déborde et aucun vide (les seuls signalements du détecteur sont des intérieurs de lignes, vérifiés à l'œil).

**Vue coach.** Un onglet « Suivi équipe » s'ajoute entre Joueurs et Review VOD. Il a 4 sous-onglets :
1. **Cette semaine** (`45-coach-1-semaine`). C'est l'essentiel :
   - à gauche, les points à travailler et l'ordre du jour de la prochaine séance ;
   - à droite, le suivi hebdo et 2 KPI suivis ;
   - une alerte orange signale un point sans nouvelle depuis 14 jours ou plus, avec la tendance de son KPI et deux actions : ajouter une note, repousser l'échéance.
2. **Points et KPI** (`45-coach-2-points-kpi`) :
   - le tableau complet des points (statut, échéance, KPI lié, évolution, dernière nouvelle) ;
   - 4 cartes KPI avec leur courbe ;
   - un champ « Ajouter un KPI suivi » qui cherche dans les KPI des Stats collectives et des fiches de session.
3. **Notes et ressources** (`45-coach-3-notes-ressources`) : les notes pour l'équipe, chacune rattachable à un point, et les liens (YouTube ou autres), rattachables à une note ou à un point.
4. **Ordres du jour** (`45-coach-4-ordres-du-jour`) :
   - à gauche, les séances du Planning, avec leur état : vide, brouillon, prêt et visible ;
   - à droite, l'ordre du jour, réordonnable, qui mêle VOD (un moment précis), points, ressources et texte ;
   - un interrupteur « Visible par les joueurs ».

**Courbe KPI.** Une courbe sert à démontrer quelque chose :
- un point par semaine sur 6 semaines ;
- une cible en pointillés verts ;
- un repère doré « point posé » sur la semaine où le coach a créé le point, ce qui montre l'avant et l'après ;
- un trait doré si le KPI va dans le bon sens, orange sinon.

Un KPI suivi passe en tête des Stats collectives et des fiches de session, avec le repère « suivi par le coach ».

**Rappel.** Un point qui n'a reçu ni note, ni changement de statut, ni ordre du jour depuis 14 jours prend le statut « Sans nouvelle · N j ». Ce statut est visible du coach seul : les joueurs voient « En cours ».

**Suivi hebdo.**
- Le coach donne une note de 1 à 5 et un mot, ou choisit « Pas cette semaine ».
- Les joueurs peuvent donner leur avis, facultatif et anonyme pour l'équipe.
- Le coach voit la moyenne, le nombre de réponses (par exemple « 4 sur 5 ») et les mots en chips.

**États vides** (`45-coach-vide`). Chaque carte dit en une phrase à quoi elle sert et propose une action :
- des points suggérés en chips ;
- « Ouvrir le Planning » ;
- « Choisir des KPI ».

**Objectif personnalisé** (`45-coach-joueurs-objectif-perso`), dans Coaching › Joueurs :
- le menu des objectifs propose les fondamentaux, puis « Personnalisé : texte libre » en dernier ;
- un objectif personnalisé n'a pas de mesure automatique : le coach le juge à la main.

**Vue joueur.** Le plan de développement quitte Management pour la page **Coaching** du joueur, organisée en 3 onglets :
- **Mon plan de développement** (`45-joueur-2-plan`) : les axes, les objectifs assignés (y compris les objectifs personnalisés) et le prochain 1:1 ;
- **Équipe** (`45-joueur-1-equipe`) : l'ordre du jour de la prochaine séance, les points de l'équipe, son avis sur la semaine et les KPI suivis ;
- **Ressources**.

Le Tableau de bord garde un bloc « Conseils du coach » (`45-joueur-dashboard-conseils`) : 2 points avec leur échéance et un lien vers l'ordre du jour du soir.

**Mobile web** (`45-joueur-mobile`, 390 px) : la vue Équipe se réduit à 3 cartes (prochaine séance, points, ta semaine). Les tableaux deviennent des lignes.

**Largeurs.** Sous 1200 px :
- le tableau des points de « Cette semaine » perd les colonnes KPI lié et Dernière nouvelle ;
- la carte KPI ne garde qu'une courbe ;
- la note de bas de l'ordre du jour disparaît.

Sans ces retraits, la page déborde de 105 px à 1024×768.

**Lot 19, rév. 2 (Chief 03/12) : chaque sous-onglet remplit la fenêtre.**

Il n'y a plus de vide sous le contenu, et aucun scroll à 1440×900, 1024×768 ni 1920×1080.

**Comment la page remplit la hauteur :**
- La zone de contenu prend toute la hauteur. Les colonnes s'étirent jusqu'en bas et finissent donc toutes à la même ligne.
- Dans chaque colonne, une carte « extensible » prend la place restante :
  - Cette semaine : Notes récentes à gauche, KPI suivis à droite ;
  - Points et KPI : les 4 cartes KPI ;
  - Notes et ressources : les deux listes ;
  - Ordres du jour : Séances du Planning et « À ajouter » (moments VOD récents, points ouverts, ressources, notes) ;
  - vue joueur : Notes du coach, KPI suivis, Ta progression, Retours de ton coach.
- Une liste extensible affiche autant de lignes que la place le permet, puis « +N plus anciennes · Tout afficher ».
- Une courbe KPI est dessinée à la taille de sa carte, avec des graduations rondes. Elle grandit avec la fenêtre.
- Les cartes KPI de Points et KPI ajoutent une lecture sous la courbe : progrès depuis le point posé, et délai pour atteindre la cible au rythme actuel.

**États vides.** Chaque carte vide montre un aperçu « exemple » en filigrane (opacité 38 %), qui remplit la carte : des lignes de points, un ordre du jour type, une courbe d'avis, une courbe KPI.

**Extraits.** `45-coach-joueurs-objectif-perso` et `45-joueur-dashboard-conseils` sont des extraits (un bloc d'une page existante), pas des pages entières.

**Mobile.** Le scroll vertical normal du mobile est gardé : la page fait 982 px pour une fenêtre de 844 px.

**Mesures** (script `v2/45-suivi-equipe.mjs`) :
- vide sous le contenu : 16 px partout, soit la marge de la page ;
- vide restant à la fin d'une liste : 47 px au plus, ce qui est moins qu'une ligne.

**Pour Front :**
- `45-fit.js` montre la logique : les lignes en trop sont masquées et remplacées par « +N », et les courbes sont redessinées au redimensionnement (ResizeObserver).
- Dans l'app, les cartes extensibles ont `flex: 1 1 auto; min-height: 0`.

**Lot 19, rectificatif (Chief, 03/12)** : sur consigne de l'utilisateur, la page Coaching › Joueurs côté coach reste telle quelle. `45-coach-joueurs-objectif-perso` et la partie « Objectif personnalisé » ci-dessus sont retirés du Lot 19. Leur emplacement est en attente de la réponse de l'utilisateur.

**Lot 19, rév. 3 : vue staff (décision de l'utilisateur, 03/12).** Le staff voit les mêmes onglets que le coach, mais en lecture seule. Il épaule ainsi le coach : veiller à l'assiduité et à la discipline des joueurs n'est pas l'affaire du coach seul.

Maquettes : `45-staff-{1-semaine,2-points-kpi,3-notes-ressources,4-ordres-du-jour}[-1024|-1920].png`, toutes mesurées pleine fenêtre, sans scroll.

**En lecture seule** :
- une pastille bleue « Lecture seule · seul le coach modifie » s'affiche à côté du groupe ;
- les boutons d'édition, les champs, les poignées de déplacement et la carte « À ajouter » disparaissent ;
- la navigation reste (« Tout voir › », les filtres) ;
- dans le Suivi hebdo, le staff lit l'avis du coach (étoiles et mot) au lieu du formulaire ;
- les cartes extensibles reprennent la place libérée : listes plus longues, courbes plus hautes.

**Nouvelle carte Assiduité**, dans Ordres du jour, pour le coach et le staff. Par joueur, pour la prochaine séance, elle montre :
- l'ordre du jour ouvert ou « pas encore » ;
- la ressource « à voir avant » vue ou non ;
- les fiches de session de la semaine ;
- la présence aux 6 dernières séances.

Côté staff, elle prend la hauteur restante avec la courbe « ordre du jour ouvert avant la séance (équipe) ». Côté coach, elle reste compacte au-dessus de « À ajouter » et se masque sous 1200 px.

La note sous l'ordre du jour nomme désormais qui ne l'a pas encore ouvert. Les avis hebdo restent anonymes : la carte ne dit pas qui a répondu.

**Portée.** La règle vaut pour toute la page Coaching côté staff. Coaching › Joueurs reste inchangée en attendant la réponse de l'utilisateur.


## Lot 20 · Stats collectives × Sessions d'équipe (03/12)

Décision du 03/12 : les deux pages montrent des stats semblables et l'utilisateur s'y perd. Audit et répartition dans
`AUDIT_LOT20.md` (10 doublons, D1 à D10). **Règle : une moyenne vit dans Stats collectives, un événement vit dans
Sessions d'équipe.** Un même chiffre moyen n'apparaît qu'une fois ; un moment précis se revoit seulement depuis Sessions.

Maquettes `v2/46-*` (générateur `v2/46-stats-sessions.mjs`, mêmes règles de remplissage que le Lot 19, `45-fit.js`).
Les 13 vues sont mesurées à 1440×900, 1024×768 et 1920×1080 : pas de scroll, 16 px de vide en bas, au plus 47 px de
vide en fin de liste.

### Stats collectives : « où on en est dans le temps »

En-tête : onglets **Stats · Fiches de session · Objectifs**. À droite des onglets : Parties importées, Importer
(staff seulement), Actualiser.

**Une seule barre de filtres pour les 3 onglets** :
- source (Toutes, Flex, Scrim, Tournoi) ;
- période (7 j, 30 j, Split, Saison) : la même liste que dans Sessions d'équipe ;
- **Joueurs** : une case par membre du roster (titulaires, subs, essais) et par invité. Décocher un joueur le
  retire des moyennes de l'équipe, qui se recalculent. Par défaut, les titulaires sont cochés. Ce filtre remplace
  « Joueurs affichés ». Un joueur décoché reste visible, grisé, avec « hors moyenne ». Sous 1200 px, les cases
  deviennent un menu « 5 joueurs sur 7 ▾ ».

**Stats** (`46-stats-coach-1-stats`, `-2-stats-replie`) :
- 5 KPI équipe ;
- tableau des joueurs dans l'ordre des rôles, avec le meilleur et le moins bon de l'équipe surlignés ;
- le tableau a un bouton **Replier ▴**. Replié, il devient une seule ligne de pastilles (nom, rôle, WR, KDA,
  courbe), et cliquer une pastille ouvre son détail. Le panneau du bas prend la hauteur libérée ;
- le panneau du bas a 2 onglets :
  - **Qui porte l'équipe** ;
  - **Détail : joueur**. À gauche, ses stats Riot par catégorie (combat, économie, impact, vision) avec son rang
    dans l'équipe et la moyenne de l'équipe, puis son winrate sur 8 semaines. À droite, le récap de ses fiches de
    session (5 lignes) et son Empreinte (10 axes) face à la moyenne de l'équipe.
- Sous 1200 px, le tableau garde 9 colonnes (Parties, WR, KDA, CS/M, G/M, Dmg/M, KP, Eff., VS) ; le reste défile
  en largeur.

**Fiches de session** (`46-stats-coach-3-fiches`) : le récap demandé (« pas tout ») :
- 4 cartes, chacune avec sa valeur, l'écart avec les 4 sessions d'avant, une ligne d'explication et une courbe
  sur les 6 dernières sessions, avec la cible quand il y en a une :
  - préparation des objectifs, prio incluse ;
  - conversion fight ;
  - morts isolées ;
  - vision (wards précises, setup) ;
- l'**Empreinte d'équipe** : 10 axes verrouillés, moyenne des joueurs cochés contre la période d'avant ;
- en bas, le tableau **Par joueur** sur les mêmes stats. Un invité décoché reste visible et grisé.
- « Voir ces sessions › » ouvre Sessions d'équipe avec les mêmes filtres.

**Objectifs** (`46-stats-coach-4-objectifs`) : le détail de ce que l'onglet Fiches résume.
- 6 tuiles avec les icônes Riot : drakes, grubs, héraut, baron, premier sang, première tour ;
- l'écart d'or moyen (la seule courbe d'or de l'équipe dans l'app) ;
- la frise des parties ;
- la préparation par objectif : pris, prio, wards dans les 60 s avant, supériorité numérique ;
- la crossmap : objectifs cédés échangés, justifiés ou sans échange, avec la courbe « sans échange par session ».

**Retirés de Stats collectives** : la moyenne complète des fiches sous « Stats détaillées », et la moyenne des fiches
dans le détail joueur, remplacée par les 5 lignes de récap.

### Sessions d'équipe : « ce qui s'est passé »

Onglets **Historique · À revoir · Reviews et notes**. Filtres : type (dont Réunion) et période. À droite des
onglets, un lien « Les moyennes sont dans Stats collectives › ».

**Historique** (`46-sessions-coach-1-historique`) :
- une bande en haut : sessions par type, **bilan V–D des parties sans pourcentage** (le winrate vit dans Stats),
  objectifs de session tenus, reviews faites ;
- à gauche, la liste des sessions groupée par semaine : date, type, titre, score, parties V/D, durée, objectifs de
  session tenus, état de la review, nombre de notes. La sélection multiple sert au staff (Review faite, Exporter,
  Supprimer) ;
- à droite, l'**aperçu de la session choisie** : score, parties (côté, durée, fiches), objectifs de la session tenus
  ou non, notes, puis les moments à revoir de la session (Revoir), et « Ouvrir la fiche ».

**À revoir** (`-2-a-revoir`) : tous les moments des sessions filtrées, filtrables par joueur et par type :
- morts isolées ;
- morts avant 14 min ;
- fights perdus ;
- objectifs cédés.

Chaque moment a son bouton ▶ Revoir, qui ouvre l'enregistrement au timer exact. À droite, le moment choisi :
- les positions et les wards lues sur la minimap ;
- qui l'a tué ;
- le jungler adverse ;
- les wards alliées ;
- la supériorité numérique.

Deux boutons : « Revoir à 12:30 » (10 s avant) et « Ajouter à l'ordre du jour » (coach). C'est ce que gardait
l'ancien onglet Individuel qui n'est pas une moyenne.

**Reviews et notes** (`-3-reviews-notes`) : reviews à faire (bouton « Faire », pour le staff), reviews faites,
notes de session, résumés de réunion.

**Retirés de Sessions d'équipe** : les onglets Collectif et Individuel, qui étaient des moyennes (elles sont dans
Stats collectives), et le winrate en pourcentage. **La fiche d'une session ne change pas.**

### Vue joueur et états vides

**Vue joueur :**
- Dans Stats collectives (`46-stats-joueur-1-stats-replie`, `-2-fiches`), sa ligne s'appelle « Toi », son détail
  « Détail : toi », « Tes fiches de session ». Il n'a ni Importer ni Parties importées. Le filtre Joueurs reste,
  parce que c'est une vue.
- Dans Sessions d'équipe (`46-sessions-joueur-1-historique`, `-2-a-revoir`), il n'a ni cases ni actions staff.
  Chaque session a « Ta fiche › ». L'aperçu montre sa fiche de la session, puis ses moments à revoir avant ceux de
  l'équipe. Le filtre À revoir est réglé sur « Toi ». Il n'a pas « Reviews à faire » et ne peut pas ajouter de note.
- L'onglet Objectifs est le même pour tous.

**États vides :**
- `46-stats-vide-fiches` : pas de fiche sur la période. Le bandeau explique quand une fiche se crée et propose
  « Élargir à la saison » et « Planifier une session ». L'aperçu en fantôme est marqué « exemple ».
- `46-sessions-vide` : pas de session terminée. Le bandeau propose « Voir toute la saison » et « Planifier dans le
  Planning › » ; la liste et l'aperçu sont en fantôme.

**Pour Front** :
- `45-fit.js` gagne 4 options, sans effet sur le Lot 19 :
  - `lab` : libellés d'axe libres (dates des sessions) ;
  - `nolab` ;
  - `ticks` : nombre de graduations voulu ;
  - un titre de groupe seul en fin de liste est masqué.
- Les polices sont chargées avant la mesure.

**À faire trancher par l'utilisateur** (AUDIT § 4) : la décision du 02/12 voulait la moyenne de toutes les fiches.
Cette maquette suit le récap du 03/12. Si l'utilisateur veut garder la moyenne complète, elle irait derrière un bouton
« Toutes les stats des fiches » dans l'onglet Fiches de session, pas dans Sessions d'équipe.

### Révision 2 (03/12, retours de l'utilisateur)

Elle remplace ce qui précède quand les deux se contredisent. Captures de l'ancien détail joueur :
`retours-lot20/ancien-detail-joueur-1.png` et `-2.png`.

**Courbes** : la règle du 02/12 s'applique, une courbe seulement si elle démontre quelque chose.
- Retirées : les 4 courbes de l'onglet Fiches de session, la courbe « sans échange par session » de la crossmap,
  les mini-courbes de la ligne de joueurs repliée.
- Gardées : la courbe d'écart d'or (Objectifs : l'avance fond après 15 min), le winrate du joueur sur 8 semaines
  (demandé, échelle fixe 30–70 %, option `lo`/`hi` de `45-fit.js`) et les courbes du Lot 13 validé (KPI équipe,
  colonne « 8 sem. » du tableau).
- Sessions d'équipe n'a aucune courbe.

**Stats collectives** :
- **Joueurs** redevient un menu déroulant, comme l'ancien « Joueurs affichés » : « 5 sur 7 titulaires ▾ ». Il
  s'ouvre sur 3 groupes (Titulaires, Subs, En essai) avec une case et le nombre de parties par joueur, et deux
  raccourcis : Titulaires, Tous. Décocher un joueur le retire des moyennes, qui se recalculent
  (`46-stats-coach-1-stats`, menu ouvert).
- **Replier** replie aussi les KPI équipe : la carte repliée « Joueurs et KPI » garde en titre WR, KDA, gold/min
  et vision de l'équipe, puis une pastille par joueur.
- **Fiches de session** (`46-stats-coach-3-fiches`) : chaque carte donne sa valeur, l'écart avec les 4 sessions
  d'avant et ce qui la compose (3 ou 4 lignes ; 3 sous 1200 px), sans courbe.
- **Crossmap** (Objectifs) : la courbe est remplacée par « Par objectif cédé » (drakes, baron, héraut avec les
  icônes Riot).

**Détail joueur** : l'ancien détail est gardé, réorganisé. Une bande d'onglets au-dessus du panneau (Qui porte
l'équipe · Détail : joueur), et à droite deux onglets **Liste + fiche · Stats détaillées** (les deux ne tiennent
pas ensemble sans scroll). Les deux onglets commencent par le bandeau KPI de l'ancien détail :
- KDA, CS/min, Or/min, Dégâts/min, Encaissés, Score CC, Vision, KP, XP/min ;
- chaque KPI a sa précision dessous (masquée sous 1200 px) et « ▲ meilleur » quand le joueur est le meilleur de
  l'équipe.

**Liste + fiche** (`46-stats-coach-2-stats-replie`, joueur : `46-stats-joueur-1-stats-replie`) :
- à gauche, **Par champion** : 5 champions au plus (portrait, V · D, barre, winrate), puis « Dérouler · 3 autres ▾ »
  qui montre les autres avec leur winrate. Dessous, **Winrate de ses parties d'équipe** sur 8 semaines ;
- à droite, **Ses fiches de session** (récap : 5 lignes et l'Empreinte face à l'équipe). Le bouton « Revoir ses
  moments » devient **« Voir sa fiche d'équipe détaillée › »**, qui ouvre Sessions d'équipe › Fiche individuelle
  sur ce joueur ;
- les deux colonnes ont la même hauteur.

**Stats détaillées** (`46-stats-coach-2b-detail-stats`, joueur : `46-stats-joueur-1b-detail-stats`) : les blocs
de l'ancien détail, 2 par ligne, avec le rang dans l'équipe et la moyenne de l'équipe :
- Combat (l'ancien « Par partie » : morts avant 14:00, morts isolées après 14:00, kills isolés, plates) et Impact
  (%gold → %dmg, Eff., %tank) ;
- Économie (CS/min, gold/min, XP/min) et Vision (score, posées, détruites, pinks) ;
- Objectifs (participations sur ce que l'équipe a pris, avec les icônes Riot) et Face au vis-à-vis (10:00, 15:00,
  fin de partie, écart avec la moyenne de l'équipe).

« Extras » disparaît, comme tout ce qui venait sous ces blocs dans l'ancien détail.

**Sessions d'équipe** :
- un 4e onglet, **Fiche individuelle**, est la cible de « Voir sa fiche d'équipe détaillée ». Son contenu est
  l'onglet Individuel actuel de l'app, inchangé et non maquetté. L'audit l'avait retiré (doublon D2) ; il revient à
  la demande de l'utilisateur. Le lien à droite des onglets devient « Tendances de l'équipe : Stats collectives › ».
- **À revoir** (`46-sessions-coach-2-a-revoir`, menu ouvert) : nouveaux filtres **Session** et **Partie** dans la
  barre du haut.
  - Session : un menu « Toutes » ou une session, avec son nombre de moments et ses parties.
  - Partie : Toutes, G1, G2… Les numéros restent grisés tant qu'aucune session n'est choisie.
  - Joueur devient un menu pour que tout tienne sur une ligne.
- **Reviews et notes** : chaque résumé de réunion se clique (›). Il ouvre un panneau à gauche ; la liste des
  réunions reste visible, la réunion ouverte en surbrillance (`46-sessions-coach-4-reunion`). Le panneau montre :
  - date, horaire, présents, absents, auteur du résumé ;
  - la **conclusion**, encadrée ;
  - l'ordre du jour venu du Planning ;
  - les **notes de réunion** avec leur auteur (« +N » si elles ne tiennent pas) ;
  - les points à travailler créés, avec un lien vers Coaching › Suivi équipe ;
  - Modifier (staff) et « Ouvrir dans le Planning ».
- Sans notes ni conclusion, le panneau dit « Aucune note ni conclusion pour cette réunion », avec « Écrire la
  conclusion » pour le staff.
- Dans Historique, choisir une réunion montre ce même contenu dans l'aperçu.

Toujours ouvert : AUDIT § 4 (moyenne complète des fiches ou récap seul).

## Lot 21 · Scouting : fiches de séries extérieures (03/12)

Source : DECISIONS 03/12 (deux lignes) et `docs/prod/RAPPORT_ROFL_EXTERIEURS_03-12.md`. Maquettes :
`v2/47-scouting-*` (générateur `v2/47-scouting.mjs`), aux 3 tailles, sans scroll.

### Place dans la navigation

- **Option A, recommandée** : une entrée **Scouting** dans Analyse, après Labo d'erreurs. C'est le mot des joueurs
  pour « étudier les parties des autres » (pros, tournoi, prochain adversaire). La fonctionnalité ne dépend pas d'un
  groupe : elle n'a rien à faire dans Équipe. Les maquettes utilisent cette option.
- **Option B** : un onglet « Parties extérieures » dans Analyse › Historique, à côté des parties du joueur. Pas de
  nouvelle entrée de menu, mais on risque de confondre ces parties avec les siennes, alors qu'elles n'entrent dans
  aucune de ses stats.

### Écrans

**Liste** (`47-scouting-1-liste`) :
- filtres Toutes, Pro, Tournoi, Adversaires, et une recherche ;
- à gauche, les séries, la plus récente en haut : nom, équipe suivie contre adversaire, score, nombre de parties,
  patch ;
- à droite, l'aperçu de la série choisie :
  - le score ;
  - ses parties, chacune avec ▶ Lancer le replay. Si le fichier a bougé : « fichier déplacé · Retrouver › » ;
  - L'essentiel en 4 lignes : objectifs (icônes Riot), joueur le plus décisif, résultats par côté, durée moyenne ;
  - les boutons Ouvrir la fiche, Export CSV, Export PDF, Supprimer.

**Import et ordre** (`47-scouting-2-import-ordre`) : étape 2 sur 3.
- À gauche, une ligne par partie :
  - la poignée ⋮⋮, puis G1, G2… ;
  - le nom du fichier, le patch, la durée, la date du fichier ;
  - les 10 champions, soulignés en bleu ou en rouge ;
  - l'état, et ✕ pour retirer la partie.
- On glisse une ligne pour changer l'ordre : la ligne soulevée porte une ombre, la place libre est en pointillés.
- L'ordre proposé suit la date du fichier, puis le numéro de partie.
- Sous la liste, la zone de dépôt prend la place qui reste.
- À droite, l'**équipe suivie** se choisit dans G1, en cliquant le côté bleu ou rouge (5 joueurs avec Riot ID,
  champion et poste). Dessous, « Reconnue dans les autres parties » : le côté et le nombre de joueurs retrouvés,
  avec « Changer ». Viennent ensuite le nom de la série et « Créer la fiche ».

**Erreurs** (`47-scouting-3-import-erreurs`) :
- les fichiers refusés restent visibles, en rouge, avec leur raison : « patch 15.24, saison 2025 » (seule la saison
  en cours est acceptée) ou « pas un replay LoL » (en-tête « RIOT » absent) ;
- une partie où l'équipe n'est pas reconnue (2 joueurs sur 5) demande Bleu ou Rouge ;
- « Créer la fiche » reste grisé tant qu'une partie est à vérifier.
- Au-delà de 7 fichiers, la zone de dépôt le dit.

**Fiche** (`47-scouting-4-fiche`, adversaire : `-5-fiche-adversaire`), l'essentiel d'abord :
1. le score, puis une pastille par partie (résultat, côté, durée, ▶ Replay) ;
2. Série complète ou G1, G2… ; à droite, les joueurs de l'équipe suivie ou de l'adversaire ;
3. la bande des objectifs, nous en or contre eux en gris : kills, or/min, drakes, barons, tours, inhibiteurs,
   CS/min, avec les icônes Riot ;
4. les **tuiles joueur** dans l'ordre des rôles : champions joués, KDA, CS/min, or/min, dmg/min, vision/min, %dmg,
   KP, morts, or comparé à l'équipe. Sous 1200 px, elles deviennent un tableau ;
5. **Par partie** : pour chaque partie, le champion et le K / D / A de chaque joueur ;
6. à droite, **Parts dans l'équipe** (part de l'or → part des dégâts, KP) et **Résultats** par côté et par durée.

Aucune case pour la prio, les morts isolées, la conversion ou les écarts à 15 min. Un « fiche de fin de partie ⓘ »
dans l'en-tête explique pourquoi (un replay ne contient pas la timeline). Aucune courbe.

**Aperçu du PDF** (`47-scouting-6-pdf`) : A4 portrait, fond blanc, texte foncé, titres et filets dans l'or du thème
(assombri pour rester lisible à l'impression), bleu et rouge des côtés assombris.
- Page 1 en grand :
  - en-tête (série, patch, score) ;
  - parties ;
  - objectifs nous / eux, avec les icônes Riot en gris foncé ;
  - résultats ;
  - joueurs des deux équipes, l'équipe suivie surlignée.
- Page 2 en petit à droite : le détail de chaque partie (10 joueurs).
- Options :
  - contenu : équipe suivie, adversaire, détail par partie, champions ;
  - couleurs : « Thème, fond blanc » ou « Noir et blanc » ;
  - Enregistrer le PDF…
- Pied de page : « fiche de fin de partie lue dans les replays (.rofl) · sans timeline ».

**Vide** (`47-scouting-7-vide`) : ce que fait la fonctionnalité, rien ne part dans les stats ; les 3 étapes ;
« Dans la fiche » et « Pas dans la fiche » ; où trouver les replays. Un exemple en fantôme dessous.

### Pour Front et Back

- Le .rofl n'est jamais copié : seul « Retrouver › » répare un chemin perdu (DECISIONS 03/12).
- **Export CSV** suit le rapport Back : « ; », virgule décimale, BOM, cellules neutralisées.
- **Export PDF** : la page d'impression reprend `47-scouting-6-pdf` (`printToPDF`, A4, `printBackground`).
- Le Héraut, les larves et les « premiers » ne figurent pas : on les ajoutera seulement si `statsJson` les contient
  (à vérifier, rapport Back).

## Lot 22 · Éditeur de l'annonce « Looking for team » (03/12)

Source : DECISIONS 03/12. Maquettes : `v2/48-lft-*` (générateur `v2/48-lft-editeur.mjs`), aux 3 tailles, sans scroll.
Les images sont les vraies affiches de `LftPoster`, rendues dans le harness (`v2/lft-src/`). Les zones, les pop-ups
et l'insigne « Peak » sont dessinés par-dessus.

### Principe

Plus de formulaire. L'éditeur occupe toute la fenêtre, et l'image y est aussi grande que possible.
- **En haut** : « Annonce LFT », puis Copier l'image, Enregistrer en PNG et ✕, toujours visibles.
- **La barre de style**, sous l'en-tête : format 16:9 ou 2:1, couleur, fond (art ou motif), filtre, lumière et flou
  en curseurs, « Style du fond ▾ », « Rangs ▾ » (réglage commun), langue de l'image, Relire les rangs. Sous
  1200 px, seuls restent le format, les couleurs, Style ▾, Rangs ▾ et FR/EN.
- **Au-delà de 1600 px**, la barre devient un rail à gauche (sinon l'image en 16:9 laisserait 110 px vides de chaque
  côté). Le rail ajoute **Zones de l'image** : la liste de toutes les zones avec leur valeur. On peut la parcourir au
  clavier (Tab puis Entrée), ce qui ouvre la même pop-up qu'un clic.
- **En bas**, une ligne d'aide et « rien n'est publié tant que tu n'as pas copié ou enregistré l'image ».

### Les zones

**Multi search** :
- format et accroche (Solo ou Multi search, et le petit texte du haut) ;
- titre (rempli seul tant qu'on ne l'écrit pas) ;
- région ;
- sous-titre (« On cherche… ») ;
- langues ;
- points forts recherchés ;
- minimum requis ;
- chaque place « + » (le rôle recherché, ou un joueur à mettre dedans) ;
- chaque carte joueur ;
- tags ;
- texte libre ;
- Discord.

**Solo** : les mêmes zones, plus le rôle, le joueur, « Rang et stats » et les champions affichés.

**États d'une zone** :
- au repos (`48-lft-1-repos`) : rien ne se voit ;
- au survol de l'image (`-2-survol`) : toutes les zones s'entourent de pointillés discrets. Celle sous la souris a
  un pointillé or plein, un fond léger et une étiquette « Titre ✎ ». Les ajouts possibles apparaissent en pastille
  pointillée (« + tag ») et ne sont jamais exportés ;
- choisie : trait or plein, le reste de l'image légèrement assombri, et une pop-up ancrée (à côté de la zone,
  gardée dans la fenêtre). Échap ferme, Entrée valide.

### Les pop-ups

- **Texte** (`-3-popup-texte`) : le champ, le compteur (78 / 140), « Affiché sur l'image », Effacer et OK. Le texte
  s'écrit en direct sur l'image.
- **Carte joueur** (`-4-popup-joueur`) :
  - place (5 rôles) et joueur ;
  - art (champion et skin) ;
  - **Rang** : Afficher, puis **Actuel** ou **Peak**, chacun avec son insigne et son libellé. Peak est le plus haut
    rang de la saison ; l'image écrit « PEAK » devant le rang ;
  - **Stats** : Afficher, puis LP, winrate et parties ;
  - champions affichés : 0 à 3 ;
  - points forts ;
  - « Retirer de l'annonce », « Rang et stats pour tous » et OK.
- **Rangs ▾**, dans la barre (`-6-rangs-tous`) : le réglage commun, Actuel, Peak ou Masqué, avec LP, WR et parties.
  Une carte réglée à part garde son choix, et la pop-up dit lesquelles.
- **Style du fond ▾** (`-5-style`) :
  - fond : art du champion ou motif ;
  - 7 motifs ;
  - filtre (couleur et intensité), lumière, flou ;
  - cadre ;
  - Réinitialiser.

  Le filtre, la lumière et le flou **ne touchent que le fond** : c'est le bug du 03/12 sur les champions.
- **Solo, rang et stats** (`-7-solo-rang`) : Actuel ou Peak, la file (Solo/Duo ou Flex), les stats, et « Rang lu
  chez Riot il y a 4 min » avec ↻ Relire.

### Pour Front et Back

- Rien ne s'exporte de l'éditeur : ni les pointillés, ni les étiquettes, ni les pastilles « + ».
- Le peak dépend de la vérification Back. S'il n'existe pas pour un joueur, l'option Peak est grisée, avec « peak
  inconnu ».
- J'ai lu la consigne « le format » comme la zone d'accroche (Solo ou Multi search). Le format d'image (16:9 ou
  2:1) est dans la barre.

### Lot 22, ajouts du 03/12 (liseré et nom)

- **Liseré** : chaque carte joueur de l'affiche porte son liseré, comme au Lobby : ancien liseré, asiatique ou hextech
  (`cadres-v3/defaut/*.svg`), ou un cadre de récompense gagné (MVP, Grinder…). La pop-up de la carte a une ligne
  « Liseré » avec les vignettes : les 3 liserés, puis les cadres gagnés. Par défaut, celui choisi au Lobby.
- **Nom** : un joueur qui a un compte Ascend affiche son **nom Ascend** (« Gemox »). Une option de la pop-up,
  « Afficher le Riot ID en petit », met « SLAY Gemox#ADC » dessous. Un invité sans compte garde son nom LoL
  (« めいい », #1803) ; la pop-up n'a pas cette option pour lui.
- L'affiche `lft-src/multi2.png` montre les deux cas : Gemox (membre, asiatique) et めいい (invitée, ancien liseré).
  Elle est rendue par LftPoster, avec le nom et les liserés posés par-dessus pour la maquette.

### Lot 22, ajouts du 03/12 (LP dès Maître, fond de l'annonce)

- **LP dès Maître** : Maître, Grand Maître et Challenger n'ont pas de division. Le rang s'écrit donc avec ses LP sur
  la même ligne : « MAÎTRE · 247 LP », « PEAK MAÎTRE · 312 LP ».
  - Ces LP font partie du rang et restent affichés même quand les stats sont masquées.
  - La ligne de stats perd alors ses LP (« 52 % WR · 186 parties »).
  - Dans la pop-up, la case LP devient « LP dans le rang », grisée.
  - Sous Maître, rien ne change.
- **Fond de l'annonce**, séparé du fond des cartes. « Style ▾ » a deux blocs.
  - **Fond de l'annonce** propose 4 choix :
    - comme les cartes (art ou motif) ;
    - fond Ascend (swirls, hero…) ;
    - image du PC, choisie puis cadrée à la souris sur l'affiche (zoom et position) ;
    - couleur unie (couleurs proposées, code hex, ou autre couleur).
  - Filtre, lumière et flou sont dans ce bloc : ils ne touchent que ce fond, jamais les cartes ni les textes.
  - **Fond des cartes** : art du champion ou motif (7 motifs), réglable aussi carte par carte.
  - Dans la barre, « Fond » montre le choix en cours.
  - Exemple en couleur unie #12262A : `48-lft-5-style`, affiche `lft-src/multi-uni.png`.

### Lot 22, ajouts du 03/12 (poste recherché, étiquettes libres)

- **Poste recherché** (`48-lft-8-poste-recherche`) : un clic sur une place « + » ouvre la pop-up « Poste recherché ».
  - **Rôle** : 5 icônes.
  - **Rang minimum** : « Aucun » ou « Choisir ». On choisit alors le palier (10 emblèmes) et la division (IV à I).
    Maître et au-dessus n'ont pas de division.
  - **Texte court**, facultatif : 40 caractères.
  - « Retirer la place ».
  - Sur l'affiche, sous « TOP RECHERCHÉ » : un petit emblème, « DIAMANT IV+ » et le texte (« Lane dominante, TP
    propre »).
- **Points forts recherchés et Minimum requis** (`48-lft-3-popup-texte`) : on écrit librement.
  - Le champ ajoute une étiquette avec Entrée. Une étiquette écrite à la main porte la mention « perso » et un bord
    en pointillés, dans la pop-up seulement.
  - « Liste ▾ » et les suggestions (les fondamentaux) se filtrent selon ce qu'on tape. Elles sont facultatives : même
    logique que l'objectif personnalisé.
  - 4 étiquettes au plus. Exemple : « Shotcall en anglais ».
- L'affiche `lft-src/multi3.png` et sa variante `multi3-seat.png` sont rendues par le LftPoster actuel du dépôt (nom
  Ascend et liserés déjà codés par Front). Le point fort écrit et le rang minimum sont posés par-dessus pour la
  maquette.

## Lot 23 · Garder en vidéo avant la mise à jour (03/12)

Source : DECISIONS 03/12 et `docs/prod/RAPPORT_VERSION_BACK_03-12.md` (§ alternative). Maquettes : `v2/49-video-*`
(générateur `v2/49-video-patch.mjs`), aux 3 tailles, sans scroll ni courbe.

Le problème : à chaque nouveau patch, les replays .rofl du patch qui finit ne se relisent plus. Ascend les relit donc
dans le client LoL et les enregistre en vidéo avec l'enregistreur existant. Il ne touche jamais à Vanguard.

**1. Bannière** (`49-video-1-banniere`), en haut d'Enregistrements quand le client télécharge le patch :
- « Le patch 16.24 arrive : 12 replays du 16.23 ne seront plus lisibles. Les garder en vidéo ? » ;
- Choisir les replays, Plus tard, « Pas pour ce patch » ;
- dessous, une bande par patch (16.23 à garder, avec ses sources ; 16.22 et 16.21 déjà en vidéo) et l'interrupteur
  « Prévenir avant chaque patch ». Le même texte part en notification Windows si Ascend est réduit.

**2. Choix** (`-2-liste`) :
- filtre par source (Replays du client, Replays extérieurs, Sessions d'équipe) ;
- une ligne par replay : case, champion, titre, source, date, durée. Les replays « ✓ déjà en vidéo » sont décochés et
  grisés ;
- à droite :
  - le nombre de replays cochés, réparti par source ;
  - le temps estimé (lecture en temps réel), l'espace disque, la qualité, l'heure de fin ;
  - « Mettre en pause si je lance une partie » et « Mettre le PC en veille à la fin » ;
  - « Lancer l'enregistrement (12) ».

**3. File** (`-3-file`) :
- un bandeau orange « Ne joue pas pendant l'enregistrement » ;
- le replay en cours : aperçu ● REC, minute en cours sur la durée, barre de progression, rang dans la file, reste au
  total, fin estimée ;
- la file à droite : gardée, en cours, en attente ;
- Pause et « Annuler la file » en haut.

**4. Fin** (`-4-fin`) :
- bande : vidéos gardées, échecs, durée, espace ;
- « Les .rofl du 16.23 » : les garder ou les supprimer ;
- la liste des vidéos, chacune **rattachée à sa partie** : Historique, fiche de session ou série extérieure, avec
  ▶ Ouvrir ;
- un échec en tête de liste, avec sa raison, Réessayer et Ignorer.

**5. Trop tard** (`-5-trop-tard`), quand le client est déjà en 16.24 :
- bandeau « Trop tard pour ces 12 replays », avec Garder les .rofl ou Supprimer les .rofl ;
- « La prochaine fois » : Prévenir avant chaque patch, Lancer tout seul la nuit avant le patch, Seulement mes sessions
  d'équipe ;
- la liste grisée, « plus lisible · stats gardées ».

**Pour Front** : la source « Replays extérieurs » suppose le nom retenu pour le Lot 21. Il est encore à trancher
(« Scouting » existe déjà dans l'app).

## Lot 24 · Cadres MVP / Grinder / Addicted : le calcul et la course de chaque joueur

Demande : « mvp xx pts sur x parties » doit dire comment c'est calculé, et chaque carte doit montrer ses points même sans
cadre. Générateur `v2/50-awards-course.mjs`, 6 vues × 3 tailles (1440, 1024, 1920) : 0 scroll, 16 px en bas.
Données : `WeeklyAwards.race` (valeur, parties, ordre) et `totals` ; rien à ajouter côté Back.

**Ce que la maquette fixe** :
- le cadre porté est celui de la **semaine dernière**, et l'encart montre la course de **cette semaine** ; la bande et
  l'en-tête de l'encart le disent (« cadre : sem. du 23/11 ») ;
- sous chaque carte, un encart **« Cette semaine »** avec trois lignes, MVP, Grinder et Addicted, chacune sur trois
  niveaux :
  - le badge et le rang (« en tête », « 2ᵉ », « hors course ») ;
  - la valeur et les parties (« 61,2 pts · 2 parties d'équipe », « +41 LP · 9 Solo/Duo », « 22 parties · dont 11
    classées ») ;
  - des points de progression vers le minimum (3 parties d'équipe, 5 parties) et ce qui manque (« encore 1 partie
    d'équipe », « encore 19 LP pour entrer », « pas encore de Solo/Duo ») ou l'écart (« à 4,3 pts de Nyra ») ;
- pour un joueur hors course, la valeur reste affichée : 61,2 pts sur 2 parties reste visible, même au-dessus du
  leader.

**Vues** :
- `-1-cartes` : la bande « Course de la semaine », le leader de chaque course avec un « ? », et les 5 cartes avec
  leur encart.
- `-2-survol` : l'infobulle de ta ligne MVP hors course. Elle dit ce qui manque, ce qu'est une partie d'équipe, ta
  place avec ce score et le calcul en une phrase, puis donne le lien « Comment ça se calcule ».
- `-3-aide-mvp`, `-4-aide-grinder`, `-5-aide-addicted` : le panneau « ? », avec un onglet par cadre. Chaque onglet
  contient :
  - la règle en « tu », 4 ou 5 lignes ;
  - pour le MVP, le tableau du poids de chaque stat par rôle (`ROLE_WEIGHTS`), avec ton rôle encadré ;
  - un exemple chiffré pour le Grinder (Émeraude II 34 LP → Émeraude I 20 LP = +86) et pour l'Addicted (19 + 12 =
    31), avec pour l'Addicted les files comptées ;
  - le classement : rang, valeur, parties, où il en est, « Déjà gagné » (`totals`) et une barre par joueur. Le trait de
    la barre marque le repère : 45 = joueur moyen pour le MVP, 0 LP pour le Grinder, 5 parties minimum pour l'Addicted.
- `-6-lundi` : la course vient de commencer. Personne n'est en course, chaque ligne dit ce qu'il faut.

**Pour Front** :
- les textes de l'encart viennent de `race` et des seuils de `weeklyAwardsCore` (`MVP_MIN_GAMES`,
  `ADDICTED_MIN_GAMES`, `GRINDER_MIN_LP`) ;
- l'écart se compte par rapport au premier joueur en course ;
- un joueur absent de `race.grinder` affiche « pas encore de Solo/Duo » ;
- le nombre de parties de l'Addicted qui s'affiche est `value`, et `games` est le nombre de classées.

### Lot 24 · Révision 1 (retours du Chief)

1. **Le pied de carte « Forme » reste** (`LobbyCardFooter` : 2 champions, 5 derniers V/D, KDA) :
   - à partir de 1200 px, il passe en tête de l'encart, compact, et « Cette semaine » vient dessous. Tout se voit sans
     clic ; les cartes perdent 24 px de large à 1440 ;
   - sous 1200 px, les deux ne tiennent pas ensemble. Un choix « Sous les cartes : Forme · Cette semaine », à droite des
     onglets, bascule les 5 encarts d'un coup ;
   - quand « Forme » est choisi sous 1200 px, l'encart remplit sa hauteur avec les champions, en portrait, leurs parties
     et leur WR, les V/D, puis le KDA et K / D / A. Ce sont les champs de `LobbyPlayerForm` ; vue `-7-forme` (1024).
2. **Panneau « ? » : plus aucun texte tronqué.**
   - Les parties passent sous la valeur, et la colonne « Où il en est » passe à la ligne au lieu de couper.
   - Le rang est un chiffre.
   - Sous 1200 px, l'onglet MVP masque les barres pour garder des lignes lisibles.
3. **« Cadres portés : semaine du 23/11 »** est maintenant dans la première colonne du bandeau, à toutes les tailles.
   Les colonnes de course y gagnent de la largeur.

## Lot 25 · Planning, types et rôles du staff

Décision : DECISIONS 04/12 « Planning, types et rôles du staff ». Générateur : `v2/51-planning-staff.mjs`.
12 vues × 3 tailles (1440, 1024, 1920) : 0 scroll, 16 px en bas, aucun débordement.
Coaching › Joueurs n'est pas touché.

**1. Formulaire d'événement** (`-1-scrim`, `-2-coaching`, `-3-entretien`). C'est le panneau actuel, en deux colonnes :
- à gauche : Quand (Jour, Début, Fin), puis Type d'activité ;
- à droite : les champs propres au type, Intitulé et Notes.

Types :
- « Scrim » remplace « Scrim BO3 ». Le format BO1 / BO3 / BO5 se choisit à part et propose la durée. Dans la
  grille, l'événement s'affiche « Scrim · BO3 ».
- « Coaching 1:1 » remplace « 1:1 ».
- Nouveau type « Entretien 1:1 », marqué « nouveau » dans les puces.
- Ces deux types ont un bloc « Avec qui · 2 personnes au plus ». La première personne est présélectionnée : le head
  coach pour un coaching, le manager référent pour un entretien. Elle a un ✕ pour la remplacer.
- La seconde personne se choisit dans une liste en ligne (radio), avec la dispo de chaque joueur sur le créneau.
- Le texte sous les horaires dit qui est libre.
- L'entretien propose 30 min, et ses notes ne sont visibles que de ces deux personnes.

**2. Format d'heure** (`-4-format-heure`, `-5-grille-ampm`) :
- le réglage va dans Paramètres › Apparence, ligne « Format d'heure » : « 0-23 h · 19:30 » ou « AM/PM · 7:30 PM » ;
- par défaut, il suit la langue : 0-23 h en français, AM/PM en anglais ;
- il s'applique au Planning, aux fiches de session, aux rappels et aux exports .ics ;
- l'aperçu montre les champs Début et Fin (7:00 PM, pas de 15 min) et la grille, dont les heures et les créneaux
  changent ;
- la vue 5 montre le Planning complet en AM/PM.

**3. Tags de staff** (`-6-tags-groupes`) :
- ils se donnent dans Management › Groupes, colonne « Tag de staff », avec un menu par membre : Manager référent,
  Head coach, Assistant coach ou Aucun tag. Chaque option dit ses droits ;
- donner « Manager référent » à un membre le retire à l'ancien, puisqu'il n'y en a qu'un par groupe ;
- la carte « Qui peut quoi » décrit en une phrase ce que permet chaque tag, et le rôle Joueur ;
- un bandeau dit qu'un coach existant devient head coach ;
- les tags reviennent aussi dans les listes de personnes du formulaire.

**4. Demandes d'événement** (`-8-demande-joueur`, `-9-demandes-staff`, `-10-placer-demande`) :
- sans le droit de créer, le bouton devient « Demander un événement ». Il ouvre le même formulaire : type, quand, avec
  qui, pourquoi, puis « Envoyer la demande ». Il remplace l'ancien formulaire en texte libre ;
- la demande apparaît en pointillés dans la grille du joueur, avec « en attente du staff » ;
- côté staff, le bouton « Demandes 3 » ouvre une colonne : qui demande, le type, le créneau voulu, la raison, et un
  contrôle (« Kael dispo · aucun conflit », « chevauche le Créneau SoloQ », « jour de Repos ») ;
- chaque demande a trois actions : Confirmer, Modifier et Refuser ;
- dans la grille, la demande est en pointillés jusqu'à la réponse. Si elle chevauche un événement, la colonne du jour
  se partage en deux ;
- « Modifier » ouvre « Placer la demande » : le formulaire déjà rempli, avec ce que le joueur voulait. Le bouton
  « Confirmer et prévenir Rook » le prévient du créneau retenu.

**5. Mes dispos** (`-11-dispos-vide`, `-12-dispos-habitudes`) :
- la fenêtre a deux onglets, « Cette semaine » et « Mes habitudes » ;
- sans habitudes, un bandeau dit que les jours en « Habituel » ne disent rien au staff, avec le bouton « Définir mes
  habitudes ». Chaque jour en Habituel affiche « rien de défini · Définir › » ;
- « Mes habitudes » donne un ou plusieurs créneaux par jour, un bouton « + créneau » et « Copier lundi sur les jours de
  semaine ». Ce sont les mêmes données que Management › Mon espace.

**À confirmer** :
- un coach existant devient head coach ;
- « 2 personnes » = 2 participants : recommandation de Back, en attente de la décision de l'utilisateur (voir Révision 1).

### Lot 25 · Révision 1 (retours du Chief)

- Vue 7 retirée : le Lobby ne change pas (décision 04/12), donc pas de bande Staff. Les tags se voient dans Management › Groupes et dans le formulaire 1:1.
- « 2 personnes » veut dire 2 participants ; l'organisateur n'en fait pas forcément partie. La vue 2 le montre déjà.
- Grille : un mot n'est jamais coupé. Si l'intitulé ne tient pas, il devient un libellé court (Scrim, Review, Officiel, Draft, 1:1, Entretien, Réunion, SoloQ, Repos). Si ce libellé ne tient pas non plus, il devient une icône : point de la couleur du type, ou « ? » en pointillés pour une demande. L'horaire passe à l'heure de début seule, puis disparaît. Le détail complet s'affiche au survol (title).

## Lot 26 · Tournois et salle des trophées

Source : `docs/notes/DEMANDE_TOURNOIS_04-12.md`. Générateur `v2/52-tournois-trophees.mjs`, 13 vues × 3 tailles
(`v2/52-*.png`). Aux 3 tailles : 0 scroll de page, 16 px en bas, pas de texte coupé, aucune courbe décorative.

**1. Formulaire Tournoi** (`-tournoi-1-nom`, `-2-nouveau-regulier`, `-3-type-match`) :
- « Officiel » devient « Tournoi » : tuile, libellé court de la grille, total de la semaine ;
- le nom a un bouton « Sauvegarder ». En tapant, les noms sauvegardés s'affichent avec leur logo et leur état (en cours,
  terminé). Un nom sauvegardé affiche « ✓ sauvegardé » ;
- Régulier / One-shot, avec le lien « + Nouveau tournoi régulier ». Pour un régulier choisi, une ligne rappelle ses dates,
  le nombre de games par semaine et le jour du rappel ;
- Format BO1/BO3/BO5 et Type de match (menu de la phase de poule à la finale, sur 2 colonnes), suivi du choix Winner
  bracket / Loser bracket. Les deux portent la pastille « pré-rempli ». Un bandeau explique d'où vient le pré-remplissage ;
- « Nouveau tournoi régulier » demande :
  - le nom (sauvegardé) ;
  - le logo (sa couleur teinte le trophée) ;
  - les dates de début et de fin ;
  - les games par semaine et le format ;
  - le bracket après les poules (le manager choisit son type) ;
  - le jour et l'heure du rappel au manager référent.

**2. Rappel hebdo** (`-4-rappel`) :
- une carte sur la droite du Planning : « Match de Ligue Nova · Div 2 cette semaine ? ». « Oui, le planifier » ouvre le
  formulaire déjà rempli ; « Non » n'ajoute rien ;
- la liste « Tournois réguliers » montre le jour du rappel de chaque tournoi, réglable dans un menu (lundi → dimanche) ;
- un tournoi déjà au Planning cette semaine affiche « pas de rappel cette semaine ».

**3. One-shot** (`-5-oneshot`, `-6-organiser`) :
- Format : élimination directe, ou poule + bracket avec le type de bracket ;
- la boîte « Équipe adverse » est un carrousel :
  - les flèches gauche et droite passent d'une équipe à l'autre (« équipe 3 sur 8 ») ;
  - chaque joueur a son rôle, son Riot ID, son rang et un lien OP.GG ;
  - il y a aussi l'OP.GG de l'équipe ;
- horaires : un seul bloc ou plusieurs jours, avec une ligne par jour. Puis les personnes concernées (titulaires, sub, staff) ;
- « Organiser les games plus tard » crée un bloc par jour. « Organiser les games » ouvre un tableau (match, jour, heure,
  adversaire, format) ; les adversaires du bracket se remplissent avec la poule.

**4. Bracket** (`-7-bracket`) :
- une grande fenêtre ouverte depuis le tournoi. La mise en page reprend l'exemple (winner bracket en haut, loser bracket
  en bas, grande finale à droite), avec nos plaques bronze, les en-têtes Big Shoulders et des liaisons orthogonales ;
- le chemin de SLAY est en or. La suite pré-remplie est en pointillés : « SLAY si victoire » en finale du winner bracket,
  « SLAY si défaite » en quarts du loser bracket ;
- « Corriger : clique un match » rend le match modifiable sur place (gagnant et score, puis Appliquer). Sans popover, rien
  ne se cache ;
- une légende en bas à gauche.

**5. Résultat inconnu** (`-8-resultat`) :
- « La game de tournoi a-t-elle été gagnée ? » s'adresse au responsable de la session, le lendemain ;
- il répond Oui / Non, avec le score du BO3 en option, et voit ce que la réponse change dans le bracket ;
- sans réponse, la question passe au manager référent (« Je ne sais pas » aussi).

**6. Salle des trophées** (`-trophees-1-salle`) :
- c'est un nouvel onglet du Lobby, « Roster · Salle des trophées » : l'exception voulue par l'utilisateur. Le roster ne
  change pas ;
- plaques 5 × 2. Chacune donne le logo, le nom, le type et la date, puis la récompense, puis le classement (« 2e place sur
  16 », « sur 32 équipes ») ;
- un top 1 teinte sa plaque à la couleur du logo ;
- au survol : qui a joué et qui était sub ;
- les filtres Tout / Régulier / One-shot et Par classement / Par date, plus les totaux.

**7. Palmarès** (`-3-profil`, `-4-dos-carte`, `-5-palmares`) :
- l'onglet « Salle des trophées perso » du profil a un résumé (trophées, médailles, tops, tournois, games, équipes) et une
  carte « Joués en sub » avec la part de games. Les plaques portent l'équipe et « 14/14 games » ou « sub 2/5 games » ;
- au dos des cartes du Lobby : un aperçu de 4 récompenses et le bouton « Palmarès ». Il ouvre une grande fenêtre de toutes
  les récompenses du joueur ;
- transparence : opacité = 30 % + 70 % × part des games jouées. Elle s'applique à la récompense seule, le texte reste
  lisible.

**Assets** (`-trophees-2-assets`, fichiers `v2/assets-lot26/*.svg`) :
- dessinés à la main en polygones à facettes, sans courbe et sans téléchargement. La teinte vient de `currentColor` ;
- trophée régulier : une coupe à anses anguleuses sur un socle ;
- trophée one-shot : un cristal serti sur un socle ;
- médailles top 2 (argent) et top 3 (bronze) :
  - régulier : disque hexagonal et ruban en V ;
  - one-shot : disque octogonal et ruban fanion ;
  - le ruban prend la couleur du logo ;
- tag « TOP x » au-delà du top 3 ;
- dans l'app, un trophée prend la couleur du logo mêlée à 28 % d'or.

**Questions** : toutes tranchées le 04/12 (voir Révision 2).

### Lot 26 · Révision 1 (les 12 décisions du 04/12)

42 rendus (14 vues × 3 tailles), mesures vertes aux 3 tailles.

- **Identité** : par défaut, un nom et une couleur choisie parmi 8. La pastille hexagonale aux initiales prend cette couleur, qui teinte le trophée et le ruban des médailles. « Logo officiel facultatif, si tu l'obtiens · Importer » est sous la couleur, dans les deux formulaires.
  - Un logo importé (carré) remplace la pastille partout. Dans la maquette, Ligue Nova et Nova Open #3 en ont un.
  - Les trophées et médailles ont un emplacement pour le logo : sur la coupe à la place du losange, sur le cristal, sur le ruban des médailles.
  - Fichiers `assets-lot26/*-logo.svg` : l'emplacement `#logo-slot` y est en pointillés.
- **Rappel** : le manager référent règle le jour et l'heure (« Rappel lundi à 10:00 »). Sans manager référent, ce sont les managers, sinon l'owner.
- **Bracket** :
  - interrupteurs « Reset de grande finale » et « Match pour la 3e place » (sinon Top 3-4), désactivés par défaut, dans le régulier et le one-shot ;
  - la grande finale affiche « sans reset » ;
  - la légende rappelle les ex aequo (Top 5-6, Top 7-8).
- **Poules** (nouvelle vue `-tournoi-9-poule`) :
  - onglet Poule de la fenêtre du tournoi, avec nos matchs seulement (date, adversaire, résultat, score) et le bilan ;
  - le manager indique « Qualifiée » ou « Éliminée », et la place s'il la connaît ;
  - la qualification ouvre et pré-remplit le bracket ;
  - le bracket et la question du résultat ne parlent plus de « 1re de la poule ».
- **Question du résultat** : posée en fin de session, ou le lendemain à 10:00 si la session finit après 23:00. Le manager référent la reçoit après 24 h.
- **Palmarès perso** : interrupteur « Rendre mon palmarès public », fermé par défaut (« Fermé : seuls toi et tes groupes le voient »). La fenêtre Palmarès indique « visible par ses groupes ».
- **OP.GG adverses** : « visible par toute l'équipe » dans le carrousel.
- **Classements** : Arena Cup sans match pour la 3e place = Top 3-4 ; Open des Gaules = Top 5-6 ; Nova Open #2 = Top 7-8.

### Lot 26 · Révision 2 (« Lot 26, maquette : précisions », 04/12)

45 rendus (15 vues × 3 tailles), mesures vertes aux 3 tailles.

- **« Notre parcours » par défaut** (`-tournoi-7-parcours`) : la fenêtre du tournoi ouvre sur notre chemin, pas sur le bracket.
  - En haut, les étapes reliées par des traits droits : poule (qualifiée, bilan), quart gagné (adversaire, score, date, « Corriger »), prochain match en or, étape suivante (si victoire / si défaite), grande finale.
  - Au centre, le prochain match : l'adversaire avec ses 5 joueurs, leurs rangs et leurs OP.GG (visibles par toute l'équipe), la date, puis « Voir au Planning » et « Préparer le draft ».
  - À droite, deux cartes « Si victoire » et « Si défaite » : l'étape pré-remplie, sa date et l'adversaire « à indiquer quand tu le connais ».
  - Une carte en pointillés « Bracket complet · facultatif » propose « Compléter le bracket (facultatif) ». Les onglets sont « Poule · Notre parcours ».
- **Bracket complet** (`-tournoi-7b-bracket-complet`, l'ancienne vue 7) : il ne s'affiche que si le manager l'a rempli. Les onglets deviennent alors « Poule · Notre parcours · Bracket complet », et le bandeau dit « rempli par Mira (facultatif) ».
- **Vues qui en dépendent** :
  - Poule : onglets « Poule · Notre parcours », « Valider et ouvrir notre parcours » ;
  - Type de match : « Pré-rempli d'après notre parcours ».
- **Couleur** : le trophée et le ruban prennent la couleur du tournoi, la médaille reste argent ou bronze (déjà le cas).
- **Sub** : 30 % + 70 % × part des games jouées, donc 30 % au minimum et 100 % seulement si toutes les games ont été jouées (déjà le cas).
- **Ligue** : « Top 4 ». **Libellé** : « Organiser les games plus tard ». Les deux étaient déjà dans les maquettes.

### Lot 26 · Trophées, révision « vibe Lobby » (DECISIONS 04/12 « partie Tournois validée, trophées à refaire »)

La partie Tournois (`v2/52-tournoi-*`) est validée : je n'y touche plus.

Les anciennes vues trophées sont remplacées, et la planche d'assets 2D est retirée : les objets viennent maintenant du module 3D de Front. Générateur `v2/52-trophees.mjs` ; 15 rendus, sans vide ni scroll de page aux 3 tailles.

**Règle :** une carte du Lobby ne change jamais sans demande explicite.
- `-trophees-4-dos-carte` est une **capture du vrai Lobby** : harness `cadres.html`, vrai `PlayerCard`, cadres, flammes et verso de Kaito, faite par `v2/52-trophees-4-capture.mjs`.
- Seul ajout : un bouton « Palmarès ». C'est un clone du bouton « Modifier » existant (même composant, mêmes classes, icône Trophy de lucide), placé juste au-dessus de lui et entouré de pointillés pour qu'on le repère.
- Tout le reste est identique au rendu réel.
- Le harness affiche les cartes sans le cadre de l'app. Il a besoin de `?theme=cendre-or&lang=fr` : le thème `or` qu'il demande par défaut n'existe plus.

**Cartes de récompense** : la même anatomie que la carte du Lobby (`PlayerCard.tsx`, mesures en cqw).
- Fond violet radial, motif `topo` et rayures (`src/assets/cards`), légère teinte à la couleur du tournoi, cadre par défaut « asiatique ».
- En haut, l'écusson du tournoi : son logo, sinon le blason du Lobby à ses initiales. Dessous, le libellé doré cerné (« 1re place », « 2e place », « 3e place », « Classement »), puis la série en mono (« Régulier », « One-shot », « Bague · … »).
- Au centre, l'objet : le **vrai rendu** de `src/lib/trophy3d` (`renderThumbnail`), dans `v2/assets-lot26/3d/`. Pour un Top x, une plaque gravée « TOP 3-4 ».
- À droite, le nom du tournoi en lettres verticales, comme le pseudo.
- En bas à gauche, des pastilles comme celles des récompenses du Lobby : date et nombre d'équipes, équipe, « 14/14 games » ou « sub · 2/5 games ».
- Le métal donne la teinte : liseré et libellé or, argent ou bronze ; un Top x est sourd.
- Un sub a l'objet transparent : 30 % + 70 % × la part des games jouées.

**Survol et inspection** :
- Au survol, la carte s'incline (comme `TiltCard`, ±9°). Un reflet glisse, un halo prend la couleur du tournoi et la pastille « ⟲ 3D » apparaît. La vue 1 montre une carte dans cet état.
- Au clic, l'inspection 3D s'ouvre (vue 2). C'est le composant de Front **`TrophyInspector`** : rotation, zoom, Remettre, raccourcis clavier.
- Elle s'ouvre depuis la Salle des trophées, l'onglet du profil et la fenêtre Palmarès. Les grilles n'affichent que des images fixes (`TrophyThumb`) : jamais une 3D en direct par carte.

**Vues** :
- `-1-salle` : Lobby › Salle des trophées, 6 × 2 cartes (5 × 2 à 1024). Les récompenses sont celles de l'équipe (trophées, médailles, tops), jamais de bague.
- `-2-inspection` : l'inspection du trophée Ascend Cup.
- `-3-profil` : Salle des trophées perso de Kaito.
  - Résumé : interrupteur « Rendre mon palmarès public » fermé, totaux et légende des subs.
  - Grille de 4 × 2 cartes (3 × 2 à 1024, 5 × 2 à 1920). Les bagues de champion remplacent le trophée pour les 1res places jouées en entier ; une 1re place jouée en sub garde le trophée, transparent.
- `-4-dos-carte` : la capture réelle avec « Palmarès ».
- `-5-palmares` : la fenêtre « Palmarès de Kaito » par-dessus cette même capture, en 5 × 2 cartes.

### Lot 26 · Trophées, correction (vrai Lobby, objets sculptés)

- **Dos de carte** (`-trophees-4-dos-carte`, 3 tailles) : capture de la **vraie page** du Lobby (harness `#/team-space` : TeamSpacePage, RosterTab, PlayerCard).
  - On y voit les cartes portrait à taille fixe, la forme d'équipe, le bandeau « Prochain », les boutons « Apparence des cartes », « Relier les comptes » et « Annonce LFT », et le pied de chaque carte (2 champions, V/D, KDA).
  - Seul ajout : « Palmarès » au verso de Kaito, en pointillés. J'ai comparé à la page sans ajout, à la même taille : rien d'autre ne change.
  - Script : `52-trophees-4-capture.mjs`. La fenêtre Palmarès (`-5`) est refaite par-dessus cette capture.
- **Objets** : les silhouettes voulues par l'utilisateur (`docs/notes/PROMPTS_MIDJOURNEY_TROPHEES.md`, références `docs/notes/lot26-trophees-refs/`), dessinées en vectoriel dans le générateur.
  - Régulier : une coupe ailée élancée (anses en lames, pied torsadé, filigrane).
  - One-shot : un halo d'orbites, dressé sur un pied torsadé.
  - Médailles : un blason à petites ailes ou un halo, en argent ou en bronze, avec un ruban de lumière.
  - Bagues : épaules en lames ou chaton entouré d'orbites, pseudo gravé.
  - Toutes : argent chromé irisé, pierres et halo à la couleur du tournoi, médaillon pour le logo.
  - Ce sont des illustrations de maquette : les images Midjourney de l'utilisateur, ou les modèles de Front refaits sur ces silhouettes, les remplaceront. Les rendus à facettes du module 3D actuel ne sont plus utilisés (`assets-lot26/3d` est supprimé).

### Lot 26 · Salle des trophées : carrousel par défaut et 3 autres vues (DECISIONS 04/12)

Générateur `v2/53-salle-vues.mjs`. Il ouvre la **vraie page** (harness `#/team-space?view=trophies`), clone le recto et le verso de chaque vraie carte (`RewardCard`, ratio 4/7, cadres entiers) et remplace seulement la grille. L'en-tête, les onglets, les filtres et les totaux restent ceux de l'app ; le Roster n'est pas touché.
- 15 rendus (`53-salle-*`, 1440, -1024, -1920) : aucun scroll de page, aucune carte rognée ni déformée, plus grand vide 31 px.
- Un choix de vue est ajouté en tête de la barre : **Carrousel** (par défaut) · Podium · Vitrine · Frise · Grille. En 1024, seule la vue active garde son libellé.

**Nouveau cadre de la 1re place** (l'utilisateur, 04/12) : `v2/assets-lot26/cadres/or.webp` (800 × 1400, fond noir, en screen) et `or-cut.webp` (silhouette extérieure, intérieur plein), à mettre à la place de `src/assets/cards/reward-frames/or.webp` et `cut/or.webp`.
- Sa fenêtre est noire, sans verre irisé : plus besoin de découpe. Elle est plus basse : `FRAME_ART.gold.hole` ≈ `{ x: 28.5, y: 65, w: 42.5, h: 76, r: 5 }` (viewBox 100 × 175).
- L'emblème, la lueur et le centre des rayons passent de 47 % à **59 %** de la hauteur. Les maquettes simulent déjà ces réglages.

**1. Carrousel** (`-1-carrousel`, `-1b-carrousel-verso`), d'après le croquis :
- Les 5 meilleurs résultats dans l'ordre de l'app : le N°1 au centre, en grand ; N°2 à gauche et N°3 à droite à 70 %, un peu plus hauts, tournés vers le centre (rotateY ±24°) ; N°4 et N°5 aux extrémités à 50 %, plus hauts, en retrait (assombris, ±34°, derrière les N°2/3 si la place manque).
- Sous chaque carte latérale, son reflet au sol puis sa légende (N°, place, tournoi) ; sous la carte centrale, le détail : rareté, place et tournoi, série, date, nombre d'équipes.
- Navigation : flèches, « 1 / 5 » et points ; clavier ← → ; glisser. La carte centrale s'inspecte sur place : elle s'incline avec la souris (le vrai `Sheen`) et « Retourner » ou Espace montre le verso (`-1b`).
- La liste complète est à droite : toutes les récompenses avec vignette, place, tournoi et date, le N° pour le top 5, et « Ouvrir en grille ». En 1024, elle devient un rail de vignettes.

**2. Podium** (`-2-podium`) : trois marches 2-1-3 **par place**. Sur chaque marche, la pile en éventail des cartes de cette place (1res, 2es, 3es), avec leur nombre et la plus récente. Dessous, les classements (Top x) en colonnes égales avec leur légende.

**3. Vitrine** (`-3-vitrine`) : l'équipe **choisit** jusqu'à 4 cartes à exposer (épingle). Elles sont en grand dans une vitrine, sous un faisceau de spot à la couleur du tournoi, sur une étagère, chacune avec sa plaque gravée. Dessous, la réserve : toute la collection, les cartes exposées marquées d'une épingle.

**4. Frise** (`-4-frise`) : un axe des 12 mois avec un losange par récompense à sa date (couleur du métal). Dessous, 4 saisons alignées sur leurs trimestres ; dans chacune, la meilleure carte en grand et les autres en petit, par date.

### Aura électrique d'équipe : abandonnée (05/12)

L'utilisateur l'a abandonnée après 3 révisions (« ça fait moche, supprime »). La maquette `v2/54-aura-electrique.*` et ses captures sont supprimées. Rien à coder.
