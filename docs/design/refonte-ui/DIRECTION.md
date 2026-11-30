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
