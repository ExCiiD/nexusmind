# Revue UI/UX de toute l'app, 29/11

Revue demandée par l'utilisateur (« fais la revue ui/ux sur toute l'app au complet maintenant »). Session UI/UX, 29/11/2026. Rien n'a été modifié dans le code de l'app et rien n'a été commité.

**Angle principal : le retour « IA slop » des joueurs, et la direction A « partie annotée »** (`docs/design/refonte-ui/DIRECTION.md`).
Pour chaque écran, la question posée est : est-ce qu'il ressemble à Ascend, ou à n'importe quel tableau de bord généré ?

## Comment la revue a été faite

- **Harnais** : `http://localhost:5199`, avec les mocks `.harness/`. Il est piloté par Playwright + Edge et par le navigateur intégré.
- **Balayage automatique** : 40 routes et onglets × FR/EN × 1280 et 1920, plus 375 (`_scripts/app-sweep.mjs`).
  - Chaque page reçoit axe-core 4 (en 1280 FR et en 375) et une capture.
  - Le script relève aussi des indices de style : polices utilisées, titres en capitales, styles de boutons, cartes et cartes imbriquées, dégradés, petites tailles de texte.
  - Les mesures brutes sont dans `_facts-desktop.json` et `_facts-mobile.json`, les captures dans `shots/`.
- **Web app (`web/`)** :
  - Écran déconnecté seulement, piloté sur le serveur `web-dev` à jour : `_scripts/web-signedout.mjs`. Le `web-preview` sert un build du 21/11, trop ancien.
  - La web app n'a pas de mode maquette, et je ne me connecte pas à la production.
  - Ses pages partagées (Management, Coaching, Sessions d'équipe, Stats, Lobby) ont été prises **à 375 px avec la barre latérale masquée**, ce qui approche `WebLayout` sur un téléphone : `_scripts/web-375-pages.mjs`.
- **Recontrôle du lecteur et des tryouts** : mes scripts du premier rapport, relancés (`_scripts/recheck-*.mjs`, captures `shots/recheck/`).
- **Skills, dans l'ordre demandé** :
  - `ux-audit` ;
  - `accessibility-inspect`, sans `npx` ;
  - `impeccable` ;
  - `web-design-guidelines` ;
  - `emil-design-eng`.
  - `impeccable` a été utilisé en un seul contexte, sans ses deux sous-agents, par économie de tokens. Son détecteur a tourné.
- **Ce qui n'a pas été vu :**
  - **l'onboarding**, que le harnais ne monte pas : il est relu dans le code seulement ;
  - la web app connectée ;
  - le thème Noir, qui n'est pas encore codé ;
  - l'app Electron réelle ;
  - un lecteur d'écran réel.

Personas (`PRODUCT.md`) :
- **Le joueur de soloQ**, Silver à Master, entre deux parties le soir.
- **Le coach ou manager d'équipe amateur**, qui prépare un scrim et revoit une session.
- **Le nouveau joueur**, pour la lecture « première visite ».

---

## Verdict d'ensemble

**L'app fonctionne bien et elle est riche ; c'est sa surface qui la trahit.**

Sur 40 écrans, le balayage n'a trouvé **aucun plantage, aucun débordement horizontal et aucune erreur de rendu**, hors 2 avertissements de console. Les données sont justes, les états vides existent presque partout, et le clavier marche.

Mais presque chaque écran est fait des mêmes pièces :
- un titre de page en **capitales condensées Big Shoulders** (39 écrans sur 40) ;
- des **cartes brunes à bord fin empilées** (jusqu'à 26 par page, et 13 cartes dans des cartes sur Paramètres) ;
- des **rangées de 4 à 7 tuiles « gros chiffre »** ;
- du **JetBrains Mono** pour les chiffres et les petites étiquettes (jusqu'à 228 éléments en mono sur la fiche joueur) ;
- des **petites étiquettes en capitales espacées** partout.

C'est exactement la liste A1 à A13 de `DIRECTION.md`. Ce qui fait dire « IA slop » aux joueurs n'est donc pas un écran raté : c'est **la même grammaire appliquée à tout**, si bien que rien ne dit ce qui compte.

À cela s'ajoutent **trois incohérences qui se voient tout de suite** :
1. Le français passe du **tu au vous** d'un écran à l'autre, et parfois sur le même écran : 339 textes au vous, 286 au tu.
2. Les **noms de champions internes** de Riot apparaissent (`LeeSin`, `JarvanIV`, `Monk…`) à côté des vrais noms (`Lee Sin`, `Wukong`) ailleurs.
3. Les **formats de nombres et de dates changent** d'un écran à l'autre : `3.61` et `6,2` sur la même page ; `2026-11-19`, `19/11/2026` et `27 novembre` sur le même écran.

| Zone | Verdict | Nielsen |
|---|---|---|
| Coque : barre latérale, titres, thèmes | **À refaire avec le lot refonte** | 26/40 |
| Tableau de bord | **À refaire entièrement** (la maquette A existe) | 24/40 |
| Mon plan | À corriger | 27/40 |
| Session | À corriger | 27/40 |
| Record Hub | Correct | 29/40 |
| Lecteur de replay (recontrôle) | **Bon**, les corrections sont en place | 34/40 |
| Revue post-partie | À corriger | 26/40 |
| Historique | À corriger | 27/40 |
| Statistiques | **À restructurer** (navigation) | 24/40 |
| Labo d'erreurs | **À refaire entièrement** (la maquette A existe) | 26/40 |
| Profil | À corriger | 25/40 |
| Paramètres et Apparence | **À refaire entièrement** | 23/40 |
| Aide | Correct | 28/40 |
| Onboarding et connexion | **À refaire** (premier écran vu) | 24/40 (relu dans le code) |
| Lobby d'équipe | Correct | 29/40 |
| Stats collectives | À corriger | 25/40 |
| Sessions d'équipe et fiche joueur | À corriger (densité, mono) | 26/40 |
| Management | À corriger | 26/40 |
| Tryouts (recontrôle) | **Bon**, les corrections sont en place | 32/40 |
| Coaching | À corriger, avec **1 bug visible** (Draft Sim) | 24/40 |
| Notifications et bulles | À corriger | 27/40 |
| Web app | **Pas prête pour le téléphone** sur les pages d'équipe | 23/40 |

Le détail de la grille Nielsen par zone est en annexe A.

---

## Ce qui est bon (à garder tel quel)

- **La solidité** :
  - 0 plantage et 0 limite d'erreur déclenchée sur 240 chargements de page (40 routes × 6 combinaisons) ;
  - 0 débordement horizontal, même à 375 ;
  - un anneau de focus visible partout où je l'ai mesuré.
- **Le lecteur de replay** après correctifs, et les **tryouts** après correctifs : voir le recontrôle plus bas.
- **Le Lobby d'équipe** : les cartes joueurs sont le seul visuel vraiment propre à Ascend. Le rôle Titulaire / Sub est clair et atteignable au clavier.
- **La planification** (`management?tab=planning`) : la grille de la semaine avec les disponibilités, les créneaux communs et la carte de chaleur des dispos est un vrai outil. Elle est dense, mais elle sert.
- **Le Draft Sim** : l'écran de travail est sérieux (deux côtés, grille de champions, pools par joueur), une fois le bug d'affichage corrigé.
- **Les textes d'aide de la Revue et du Labo d'erreurs** (« Qu'est-ce qui a coûté ce moment ? », « Décision justifiée : ne compte pas contre toi ») : c'est la meilleure voix de l'app, celle d'un coach qui parle au joueur.
- **Les états vides et d'erreur des pages d'équipe** (`NoGroupNotice`, « Stats indisponibles pour G3 », « 1 game sans timeline ») disent pourquoi et quoi faire.

---

## Recontrôle : lecteur et tryouts (depuis `ui-review-29-11/REVUE_UIUX.md`)

| Constat | Avant | Maintenant |
|---|---|---|
| R-1 : H + P = la vidéo seule | P envoyait le panneau à gauche | ✓ P masque puis réaffiche (`recheck/rp-05-*`) |
| R-2 : `tablist` mal formés (Critical axe) | 2 nœuds | ✓ 0 |
| R-3 : erreurs auto masquées par défaut | 7 annoncées, 2 visibles | ✓ les 7 sont visibles |
| R-4 : la vidéo en 1280 | 684×336, en-tête de 132 px | ✓ 716×403, en-tête de 84 px, barre de 172 px |
| R-5 : Échap sur la fiche des raccourcis | ne fermait pas | ✓ ferme ; la fiche liste aussi I / O |
| R-11 : × des pop-overs | 14 px | ✓ 24 px |
| R-12 : la barre après Échap | restait masquée | ✓ réaffichée |
| R-8 : précision des poignées du clip | 1 px ≈ 2 s | ✗ inchangé (Low) |
| T-1 : badge « Invité » | à double sens | ✓ « Externe » |
| T-2 : noms de champions en SoloQ | `Kaisa` | ✓ nom localisé (`SoloqTab.tsx:28`) |
| T-3 : Refusé | sans annulation | ✓ toast avec Annuler (`CandidateDetail.tsx:74`) |
| T-4 : grille quittée sans enregistrer | perdue | ✓ boîte de confirmation |
| T-5 : grille au clavier | 50 arrêts de Tab, flèches muettes | ✓ `tabIndex` itinérant, les flèches changent la note |
| T-7 : Riot ID en capitales | « SAPHIR#EUW » | ✓ casse normale |
| T-8 : Entrée et focus | Entrée muette, focus perdu | ✓ `<form>`, focus sur la ligne suivante |
| T-9 : pluriels | « 1 parties » | ✓ `more_one` / `more_other` |

Il reste dans ces deux lots les constats Low du premier rapport (R-7, R-8, R-9, T-10). Ils sont repris dans le « lot refonte » quand ils en dépendent.

---

## Tous les constats, du plus grave au moins grave

Format : **ID · gravité · écran**, puis reproduction, ce qui est observé, la capture, l'endroit dans le code et la correction.
Les captures sont dans `shots/`. Leurs noms suivent la forme `<route>-<langue>-<largeur>.png`.

### High

**A-1 · High · Coaching › Draft Sim : un commentaire de code s'affiche à l'écran**
- **Reproduire** : Coaching › Draft Sim (`#/coaching?tab=draft`).
- **Observé** : sous les onglets, on lit en clair « // grid takes EXACTLY the space remaining below whatever chrome // (title, team selector, tabs, toolbar) sits above. Page never // scrolls; all 4 columns are exactly the same height. ». Capture : `coach-draft-fr-1920.png`.
- **Où** : `src/pages/Team/DraftTab.tsx:496-498`. Les lignes `//` sont dans le JSX, hors d'un `{/* */}`.
- **Correction** : les mettre dans le commentaire JSX de la ligne 495. Ajouter à `npm run check` une règle lint qui refuse `//` en texte JSX (`react/jsx-no-comment-textnodes`).

**A-2 · High · Partout : le français mélange le tu et le vous**
- **Reproduire** :
  - Tableau de bord : le titre « Sur **vos** 10 dernières parties » est suivi de la carte « 16 parties depuis **ta** dernière calibration », puis de l'encart « ExCiiD, voici **votre** semaine ».
  - Session : « Concentrez-**vous** sur **votre** objectif », alors que la bulle dit « Ajoute un objectif ».
  - Connexion web : « entrez votre e-mail ».
- **Observé** : 339 textes au vous et 286 au tu dans `src/i18n/locales/fr.json`. Les zones les plus touchées sont `assistant` (76), `team` (28), `review` (26), `help` (21), `settings` (20) et `cloud` (19).
- **Pourquoi c'est High** : c'est le signe le plus net d'un texte assemblé par morceaux, donc le premier argument « IA slop » qu'un joueur francophone sentira, avant même le visuel.
- **Correction** : la règle est **le tu partout**. C'est déjà la voix des écrans de coaching et du site, et c'est celle d'un coach. Faire un passage `copy-editing` sur les 339 clés, revu à la main pour les textes légaux, qui peuvent rester au vous. Inscrire la règle dans `docs/DECISIONS.md`.

**A-3 · High · Session, Historique, Revue : noms de champions internes de Riot**
- **Reproduire** : Session › parties de la session ; Historique ; Revue (« LeeSin vs Diana »).
- **Observé** : `LeeSin`, `JarvanIV` et `Monk…`, où MonkeyKing est en plus tronqué. Statistiques et Labo d'erreurs affichent pourtant « Lee Sin », « Jarvan IV » et « Wukong ». Captures : `session-fr-1920.png`, `history-fr-1920.png`, `review-fr-1920.png`.
- **Où** : la ligne de partie partagée par Session et Historique (`src/pages/History/HistoryPage.tsx`, rendu des lignes) et l'en-tête de `ReviewPage`. Elles affichent `championName` brut.
- **Correction** : un seul utilitaire `championDisplayName(key)` (la carte `useAllChampions` déjà utilisée dans `SoloqTab.tsx:28`), appelé partout où un champion s'affiche. Ajouter une règle d'audit qui cherche `championName}` dans le JSX.

**A-4 · High · Partout : la grammaire visuelle « IA slop » n'a pas changé**
Les mesures viennent de `_facts-desktop.json`, en 1280 FR.

| Motif (DIRECTION.md) | Mesure | Pires écrans |
|---|---|---|
| A2, titres en capitales condensées | h1 en capitales sur **35 / 35** pages avec un h1 ; jusqu'à **92 éléments en capitales** sur une page | Fiche joueur 92, Stats Flex 67, Statistiques 38, Planning 38, Coaching › Joueurs 38 |
| Police mono pour l'interface | JetBrains Mono : 228 éléments sur la fiche joueur, 110 sur la session d'équipe, 75 sur Statistiques, 72 dans le Lobby | Fiche joueur, Session d'équipe, Lobby, Planning |
| A1 et A8, cartes et cartes dans des cartes | 26 cartes dont 13 imbriquées (Paramètres), 19 dont 13 (Coaching › Joueurs), 16 dont 7 (Mon plan) | Paramètres, Coaching, Mon plan, Appearance |
| A5, rangées de tuiles « gros chiffre » | 4 tuiles (Tableau de bord, Revue), 5 (Labo d'erreurs), 7 (fiche joueur) | Ces 4 écrans |
| A10, dégradés | 10 éléments à dégradé sur le Tableau de bord, 16 dans le Lobby (cartes, gardées) ; `text-gradient-gold` sur le titre de l'onboarding | Tableau de bord, Onboarding |
| A4, pastilles | 42 pastilles sur l'Historique (3 par ligne : résultat, compte, statut) | Historique |
| Texte < 11 px | 176 éléments (Stats Flex), 103 (fiche joueur), 98 (Draft) | Pages d'équipe |

- **Où** :
  - `src/index.css:346-358` met tous les `h1-h3` en Big Shoulders et en capitales ;
  - `font-mono` apparaît 462 fois dans `src/` ;
  - `uppercase` 309 fois, avec `tracking-wider` 182 fois.
- **Correction** : c'est le **lot refonte** (police Sofia Sans, casse normale, une seule ombre, tokens). Il est détaillé plus bas. Ce lot ne se corrige pas écran par écran.

**A-5 · High · Web app sur téléphone : les pages d'équipe ne sont pas faites pour 375 px**
- **Reproduire** : les pages partagées à 375 sans la barre latérale (`web-*-375.png`).
- **Observé** :
  - Management › Planning : le titre « MANAGEMENT », le kicker « PLANNING OPÉRATIONNEL », la pastille, le titre « PLANNING & CRÉNEAUX COMMUNS », 4 boutons empilés et l'annonce épinglée prennent **plus d'un écran et demi** avant le calendrier (`web-mgmt-planning-fr-375.png`) ;
  - le sélecteur de groupe sort du bord droit ;
  - la rangée d'onglets est coupée sans indice qu'elle défile ;
  - Session d'équipe : le tableau déborde (`table.w-full.text-xs`, `web-team-session-fr-375.png`) ;
  - jusqu'à **23 cibles sur 36** font moins de 32 px (Session d'équipe), et 21 sur 42 dans le Lobby.
- **Où** : `WebLayout.tsx` est bien prévu pour le téléphone (barre du bas, `md:` à la ligne 40), mais les pages partagées n'ont presque pas de point de rupture. `src/components/Planning/*` n'en a qu'un ou deux en tout.
- **Correction** : sous `md`, mettre les actions de page dans un menu « ⋯ » et faire défiler les onglets avec un fondu de bord. Afficher le planning **jour par jour** (liste) au lieu de la grille de 7 colonnes. Envelopper les tableaux de stats dans `overflow-x-auto` avec la 1re colonne figée. Mettre `min-h-10` sur les cibles.

### Medium

**A-6 · Medium · Statistiques : trois niveaux d'onglets et des doublons de pages**
- **Observé** :
  - 5 onglets de page (Stats détaillées, Progression, **Historique des parties**, Succès, **Stats**), puis un filtre de rôle, un choix de compte, puis 3 sous-onglets (Analyse, Moyennes 20 parties, **Progression**) ;
  - « Historique des parties » refait la page Historique, et « Progression » existe à deux niveaux ;
  - un onglet « Stats » vit dans la page « Statistiques ».

  Capture : `stats-fr-1920.png`.
- **Où** : `src/pages/Analytics/AnalyticsPage.tsx:112-277`.
- **Correction** : voir « À refaire entièrement » (Statistiques).

**A-7 · Medium · Partout : nombres et dates sans format commun**
- **Observé** :
  - Statistiques : `3.61` (KDA du pool) et `6,2` (KDA victoires / défaites) sur la même page ;
  - Coaching › Joueurs : `19/11/2026 → 19/12/2026` dans une tuile et `2026-11-19 → 2026-12-19` dans le plan, sur le même écran ;
  - Mon plan : `2026-11-19 → 2026-12-19` ;
  - Session : « 1W 2L » en français, où il faudrait « 1V 2D » ;
  - les champs de date natifs affichent `mm/dd/yyyy` en FR (10 champs `type="date"`).
- **Où** :
  - 114 appels à `.toFixed(` dans `src/pages` et `src/components`, contre 5 usages d'`Intl.NumberFormat` ;
  - « 1W 2L » vient de `fr.json:1186` (`record`) ;
  - `toISOString().slice(0, 10)` est affiché tel quel à 5 endroits.
- **Correction** :
  - un module `src/lib/format.ts` avec `fmtNumber(n, digits)`, `fmtPercent`, `fmtDate(d, 'short' | 'range')` sur `Intl` ;
  - remplacer les `.toFixed` affichés ;
  - « {{wins}} V {{losses}} D » en FR ;
  - un sélecteur de date maison (ou au moins `lang` sur l'input), à valider dans Electron.

**A-8 · Medium · Historique : textes en anglais codés en dur et pagination presque invisible**
- **Observé** :
  - « JGL only » et « All roles » en FR ;
  - « Précédent » et « Suivant » en haut à droite, en texte gris foncé, presque illisible ;
  - chaque ligne répète le compte « ExCiiD », toujours le même pour un joueur à un seul compte ;
  - la ligne entière est une carte teintée rouge ou verte.

  Capture : `history-fr-1920.png`.
- **Où** : `src/pages/History/HistoryPage.tsx:330` et `:341` ; table de rôles `:190`.
- **Correction** :
  - i18n `history.roleOnly` / `history.allRoles` ;
  - pagination en bas de liste, en boutons au contraste AA, ou un défilement continu ;
  - ne montrer le compte que si le joueur en a plusieurs ;
  - lignes de tableau de 36 px avec le glyphe V / D au lieu du fond teinté.

**A-9 · Medium · Fiche joueur : un enum brut s'affiche**
- **Observé** : « Dragon · HEXTECH_DRAGON » dans « Participation aux objectifs » (`player-sheet-fr-1920.png`). Coaching › Joueurs affiche aussi « DOSSIER JOUEUR · MIDDLE » (le rôle Riot brut).
- **Où** : `src/components/TeamSession/PlayerTimelineBlocks.tsx:363` (`e.subType` affiché tel quel) ; dossier joueur dans `src/components/Coaching/` (rôle `MIDDLE`).
- **Correction** :
  - i18n `drake.HEXTECH_DRAGON` → « Drake hextech » (avec la même liste que la timeline du lecteur) ;
  - passer le rôle par la table `ROLE_LABELS` existante.
  - Trois tables `MIDDLE → Mid` existent déjà (`MatchHistoryPicker.tsx:15`, `StatsLandingPage.tsx:43`, `HistoryPage.tsx:190`, cette dernière en capitales) : les fusionner en une seule dans `src/lib/`.

**A-10 · Medium · Tableau de bord et Mon plan : la même carte deux fois, et la page ne dit pas quoi faire**
- **Observé** :
  - « Calibration flash » est en tête du Tableau de bord **et** de Mon plan ;
  - le Tableau de bord empile 12 cartes de même poids : calibration, session, courbe d'objectifs, 4 tuiles, radar, équipe, assistant, dernière partie ;
  - le nom du joueur est mis en capitales (« BON RETOUR, EXCIID ») ;
  - le score du radar est en mono vert (« Score : 60/100 »).

  Captures : `dashboard-fr-1920.png`, `plan-fr-1920.png`.
- **Correction** : voir « À refaire entièrement » (Tableau de bord, maquette A). En attendant : ne montrer la calibration que sur Mon plan, et `normal-case` sur le nom du joueur.

**A-11 · Medium · Session : 7 boutons de même poids sur une ligne**
- **Observé** :
  - « Revoir la dernière partie » (principal), puis « Mes stats › », « Terminer la session », « Modifier », « Annuler la session » (rouge), « Partager » (plus petit, une autre hauteur), « Copier », et « Importer depuis l'historique » sur une 2e ligne ;
  - l'action destructive est collée à « Modifier » ;
  - dans chaque partie, trois styles d'action se suivent : « Fiche › » encadré, « Stats » en texte, une corbeille.

  Capture : `session-fr-1920.png`.
- **Où** : la page Session (`src/pages/Session/`).
- **Correction** :
  - 1 bouton principal (« Revoir la dernière partie »), 1 secondaire (« Terminer la session »), le reste dans un menu « ⋯ » ;
  - « Annuler la session » en dernier dans ce menu, avec confirmation ;
  - une seule forme d'action par ligne (liens texte « Fiche · Stats », corbeille au survol).

**A-12 · Medium · Revue post-partie : la colonne principale est vide sans vidéo, et « Défaite » ressemble à un bouton**
- **Observé** :
  - sans enregistrement, les deux tiers gauches de la page sont vides sous « Aucun fichier vidéo lié » ;
  - tout le travail (micro-review) est tassé dans la colonne de droite de 360 px ;
  - « Défaite » en haut à droite est un bloc rouge plein, de la taille et de la forme d'un bouton principal.

  Capture : `review-fr-1920.png`.
- **Correction** :
  - sans vidéo, la micro-review prend la colonne principale et l'encart « Lier une vidéo » passe en bandeau fin ;
  - le résultat s'écrit comme sur le lecteur (« Défaite » en texte coloré à côté du score), pas en bouton.

**A-13 · Medium · Paramètres : l'Apparence d'abord, une page de 1 821 lignes, les thèmes « régions » encore là**
- **Observé** :
  - la page commence par l'Apparence (thèmes, fonds), alors que les comptes, l'enregistrement et la confidentialité comptent davantage ;
  - 26 cartes, dont 13 imbriquées, sur un seul défilement ;
  - les 8 thèmes « régions » (Piltover, Noxus…) sont encore proposés alors qu'ils sont **retirés** (DECISIONS 29/11, lot refonte) ;
  - les sous-titres sont au vous ;
  - axe signale `button-name` (critical) ×1.

  Capture : `settings-fr-1920.png`.
- **Où** : `src/pages/Settings/SettingsPage.tsx` (1 821 lignes ; `AppearanceCard` à la ligne 220).
- **Correction** : voir « À refaire entièrement » (Paramètres).

**A-14 · Medium · Profil : la grille des titres est coupée, et les couleurs de rareté font « jeu mobile »**
- **Observé** :
  - « Titres » est une boîte de 17 rem qui défile, avec la 4e ligne coupée à mi-hauteur (« Autocritique ») et aucun indice de défilement ;
  - les cartes de titre sont colorées par rareté (violet « Épique », bleu « Rare ») ;
  - une lueur verte entoure la carte de joueur ;
  - un grand vide s'étend sous la carte ;
  - axe signale `color-contrast` ×11 et `scrollable-region-focusable`.

  Capture : `profile-fr-1920.png`.
- **Où** : `src/pages/Profile/ProfilePage.tsx:201` (`max-h-[17rem] overflow-y-auto`).
- **Correction** :
  - supprimer la hauteur maximale et afficher tous les titres ;
  - mettre la rareté en mot (« Rare »), pas en fond ;
  - retirer la lueur ;
  - mettre la carte et le « Chemin d'ascension » côte à côte, à hauteur de contenu.

**A-15 · Medium · Labo d'erreurs : noms d'erreurs en anglais au milieu du français, et pas de glyphes de gravité**
- **Observé** :
  - « No ward pre-objective », « Forgot trinket up », « Died before a lost objective », « Bad positioning » dans un écran en français ;
  - « Caught out alone » et « Overstay » sont du jargon accepté ; « Died before a lost objective » ne l'est pas ;
  - les gravités s'affichent en « ••• » colorés au lieu des glyphes `??` `?` `?!` de la direction A ;
  - 5 tuiles « gros chiffre ».

  Capture : `mistake-lab-fr-1920.png`.
- **Où** : `src/pages/Stats/MistakeStatsPage.tsx:182-183` (tuiles) ; libellés des tags.
- **Correction** :
  - faire traduire par Engine les tags qui ne sont pas du jargon, avec une liste « jargon gardé en anglais » ;
  - reprendre les glyphes du lecteur (`annotation.ts`) ;
  - écran entier : voir « À refaire entièrement ».

**A-16 · Medium · Coaching › Joueurs : un écran de staff surchargé**
- **Observé** :
  - 19 cartes, dont 13 imbriquées ;
  - un kicker « DOSSIER JOUEUR · MIDDLE », une alerte rouge en pastille ;
  - 4 tuiles, puis le plan de développement **en double** de Mon plan, avec deux formats de date (A-7) ;
  - le bouton « ASSIGNER » en capitales sur fond or terni (il a l'air désactivé) ;
  - `button-name` (critical) ×6.

  Capture : `coach-players-fr-1920.png`.
- **Correction** :
  - une colonne « dossier » (plan, objectifs, notes 1:1) et une colonne « action » (assigner) ;
  - supprimer les tuiles ;
  - donner un nom à chaque bouton icône (corbeilles des axes) ;
  - mettre le bouton principal en état normal.

**A-17 · Medium · Management › Planning : deux titres de page l'un sous l'autre**
- **Observé** : « MANAGEMENT » (h1) et « PLANNING & CRÉNEAUX COMMUNS », à la même taille, avec un kicker et une pastille entre les deux. 6 boutons d'en-tête : Mes dispos, Exporter .ics, Nouvel événement, Activer la synchro live, Tout voir (3), Publier une annonce. axe signale `aria-prohibited-attr` ×35 (cases de la grille) et `color-contrast` ×6. Capture : `mgmt-planning-fr-1920.png`.
- **Correction** :
  - garder un seul titre (l'onglet sert de titre de section) ;
  - « Nouvel événement » en principal, le reste dans « ⋯ » ;
  - retirer les `aria-label` interdits des `div` de la grille, ou leur donner `role="gridcell"`.

**A-18 · Medium · Accessibilité : boutons icônes sans nom sur les pages de staff**
- **Observé** : axe `button-name` (critical) sur Coaching › VOD ×12, Coaching › Joueurs ×6, Management › Tâches ×7, Groupes ×2, Paramètres ×1 et Rapports ×1. Management › Tâches a aussi `label` (critical) ×1. Coaching › Draft a `nested-interactive` ×20 (bouton dans un bouton : les cases de pick) et `label-content-name-mismatch` ×20.
- **Où** : les composants de ces onglets (`src/components/Coaching/`, `src/pages/Team/DraftTab.tsx`).
- **Correction** :
  - `aria-label` sur chaque bouton icône (corbeille, crayon, flèche) ;
  - case de draft : un seul bouton, avec le « + » en `span aria-hidden` ;
  - case à cocher de tâche : un `label` associé.

**A-19 · Medium · Stats collectives : le tableau des joueurs est trop petit et ses camemberts sont muets**
- **Observé** :
  - 176 textes de moins de 11 px sur l'onglet Stats Flex ;
  - les en-têtes de colonnes sont en capitales de 10 px ;
  - les 15 secteurs de camembert n'ont pas de texte alternatif (`svg-img-alt` ×15) ;
  - un en-tête de colonne est vide (`empty-table-header`).

  Capture : `team-stats-flex-fr-1920.png`.
- **Correction** :
  - texte de tableau à 13 px minimum, avec des petites capitales (`smcp`) pour les en-têtes, selon la direction ;
  - remplacer les camemberts « part de dégâts / d'or » par des barres horizontales triées avec leur valeur (plus lisibles, accessibles en texte) ;
  - donner un texte à l'en-tête vide.

**A-20 · Medium · Onboarding et connexion : le premier écran est le plus générique**
- **Observé** :
  - Connexion web : un **bouclier Lucide** à la place du logo « A d'éclats » ;
  - le titre « CONNEXION À ASCEND » en capitales ;
  - le bouton principal « Recevoir un code » a l'air désactivé (or terni) tant que le champ est vide, alors que « Télécharger Ascend pour Windows » en dessous est le bouton le plus vif de la carte : la hiérarchie est inversée ;
  - le texte est au vous ;
  - aucun choix de langue avant connexion ;
  - aucun `h1` ni `main` (axe `page-has-heading-one`, `landmark-one-main`).

  Capture : `web-login-fr-1280.png`, `web-login-fr-375.png`.
- **Onboarding desktop** (relu dans le code) : le titre « Ascend » est en `text-gradient-gold` (`src/pages/Onboarding/OnboardingPage.tsx:54`), le seul dégradé de texte restant dans l'app, et c'est un motif interdit par la direction.
- **Correction** : voir « À refaire entièrement » (Onboarding et connexion).

**A-21 · Medium · Le français et l'anglais se mélangent dans l'interface FR (hors jargon LoL)**
- **Observé** :
  - « games » à côté de « parties » selon les écrans (Tableau de bord « parties », pages d'équipe « 2 games ») ;
  - « New draft », « BLUE / RED » (Draft) ;
  - « JGL only » (A-8) ;
  - « 1W 2L » (A-7) ;
  - le texte de non-affiliation Riot reste en anglais sur la connexion FR.
- **Correction** :
  - choisir une fois pour toutes. « Partie » en FR sauf dans les étiquettes compactes de scrim (« G1 », « BO3 »), qui restent du jargon ;
  - inscrire la liste du jargon gardé dans `DECISIONS.md` (shotcalling, spacing, trades, jungle tracking, scrim, draft, KDA, CS) ;
  - le texte Riot peut être traduit (Riot fournit le texte officiel en français).

**A-22 · Medium · Le texte de 10 px en capitales est partout**
- **Observé** : 40 textes de moins de 11 px sur le Tableau de bord, 80 sur l'Historique, 98 dans le Draft. Exemples : étiquettes de section (« PRATIQUE »), pastilles de statut, en-têtes de colonnes, « AUTO ».
- **Correction** : un plancher de **12 px** pour le texte d'interface, 11 px seulement pour les petites capitales `smcp` en en-tête. Ce point relève du lot refonte, avec une règle lint sur `text-[10px]` / `text-[9px]`.

**A-23 · Medium · Notifications : avertissement React sur des clés en double**
- **Reproduire** : `#/bubbles`, console.
- **Observé** : « Encountered two children with the same key », en FR comme en EN, à chaque largeur. La pile de bulles peut donc dupliquer ou perdre une bulle quand elles arrivent vite.
- **Où** : `src/components/Announcements/` (`AnnouncementBubbleStack`).
- **Correction** : utiliser comme clé l'identifiant de l'annonce, combiné à sa date, au lieu du titre ou de l'index.

**A-24 · Medium · Bulle « Session lancée automatiquement » par-dessus le contenu**
- **Observé** : déjà vu sur le lecteur (R-6). Elle couvre aussi le bas de la Session, du Labo et des Stats en 1280 quand une session auto est en cours.
- **Où** : `src/components/Session/AutoSessionBubble.tsx:46`.
- **Correction** : la réduire à une pastille dans la barre latérale (à côté de « Session ● ») après 8 s, ou la placer en haut à droite.

### Low

**A-25 · Low · Barre latérale : kickers « 01 // PRATIQUE » et badge « 2 obj. » en mono.** C'est le motif A3. Où : `src/components/Layout/Sidebar.tsx:230`. Correction (lot refonte) : un filet et un libellé en petites capitales, sans numéro.

**A-26 · Low · Deux numéros de version pour la même app.** La barre latérale affiche « v0.2.0-beta.107 » ; la carte de connexion web propose « v1.0.0-beta.29 » au téléchargement (tag GitHub, `web/src/useLatestRelease.ts:24`). Correction : afficher la même version (le tag de release) partout, ou n'en afficher aucune sur la carte de connexion.

**A-27 · Low · `heading-order` sur 20 pages.** Des `h3` suivent un `h1` sans `h2`. Correction : le composant de section de page rend un `h2` ; les sous-sections, un `h3`.

**A-28 · Low · Revue externe : avertissement Radix « Missing Description ».** Où : `ExternalReviewWizard` (Radix `DialogContent`). Correction : `aria-describedby={undefined}` explicite ou un `DialogDescription`.

**A-29 · Low · Contraste insuffisant sur le numéro de version de la barre latérale (2,66:1) et sur la barre XP sans nom (`aria-progressbar-name`).** Ils sont présents sur toutes les pages. Correction : `text-hextech-text-dim` sans `/60` ; `aria-label="Niveau 10, 225 XP sur 351"`.

**A-30 · Low · Mon plan : champs de texte de 1 550 px de large en 1920, avec un bouton « Enregistrer la note » par axe.** Correction : limiter la colonne de lecture à 72 caractères (`max-w-3xl`) et enregistrer à la sortie du champ, avec un indicateur « Enregistré ».

**A-31 · Low · Session d'équipe : bordure d'accent sur un seul côté de l'en-tête** (motif A7), et 8 sections en accordéon en capitales mono. Correction : en-tête sans bordure latérale ; sections titrées en casse normale.

**A-32 · Low · Le lecteur garde ses constats Low** : R-7 (le mode clip grandit de 72 px), R-8 (précision des poignées), R-9 (couleurs de calque en dur). Ce dernier passe à Medium quand le thème Noir arrive.

**A-33 · Low · Lobby : `label-content-name-mismatch` ×5** (« Voir la fiche de Kaito » ne contient pas le texte visible). Correction : `aria-label` = nom visible + « , voir la fiche ».

---

## À refaire entièrement

Ces écrans ne se corrigent pas par retouches : leur structure même produit le « tout se vaut ». L'utilisateur accepte de les refaire. Pour chacun : **pourquoi** et **ce qu'il doit devenir**.

1. **La coque : police, titres, tokens et barre latérale (lot refonte, prérequis de tout le reste).**
   - *Pourquoi* : la règle `src/index.css:346-358` met tous les titres en Big Shoulders capitales. 462 `font-mono`, 309 `uppercase`, 772 `hextech-border`. Corriger écran par écran reviendrait à refaire 40 fois la même chose.
   - *Ce que ça devient* :
     - Sofia Sans et Sofia Sans Condensed en casse normale (`DIRECTION.md` § 3) ;
     - chiffres tabulaires de Sofia Sans au lieu du mono ;
     - tokens ground / surface / raised / rule / text ×3 / accent pour Or, Noir, Marine et Forêt ;
     - une seule ombre, aucune lueur ni dégradé ;
     - barre latérale à groupes séparés par un filet.
   - La voix FR au tu (A-2) se fait dans le même lot, parce qu'elle touche toutes les pages.
2. **Tableau de bord.**
   - *Pourquoi* : 12 cartes de même poids, un radar, 4 tuiles, une courbe à 3 points et deux voix. Le joueur ne sait pas quoi faire en ouvrant l'app.
   - *Ce que ça devient* : la maquette A validée (`A-partie-annotee-tableau-de-bord.png`) :
     - en tête, la session en cours (objectif, parties, prochaine action) ;
     - la dernière partie en **courbe annotée** avec ses glyphes ;
     - les erreurs récurrentes en lignes annotées ;
     - à droite, l'équipe (prochain scrim) et les conseils ;
     - le radar gardé, en traits fins.
3. **Labo d'erreurs.**
   - *Pourquoi* : 5 tuiles, des pastilles « ••• », trois rangées de filtres en pastilles et des noms en anglais. C'est la page la plus « tableau de bord générique » alors que c'est le cœur du produit.
   - *Ce que ça devient* : la maquette A validée (`A-partie-annotee-mistake-lab.png`) :
     - une barre de filtres (période, rôle, champion, tier) ;
     - un classement en tableau dense avec glyphes `??` `?` `?!` ;
     - un panneau de détail avec la courbe de la partie et les occurrences.
4. **Statistiques (structure).**
   - *Pourquoi* : 3 niveaux d'onglets, des doublons (Historique, Progression) et un onglet « Stats » dans « Statistiques » (A-6).
   - *Ce que ça devient* : une page « Statistiques » à **3 onglets** :
     - *Analyse* (ce qui fait gagner, pool, victoires contre défaites, durée et heure, tilt) ;
     - *Progression* (dans le temps) ;
     - *Succès*.

     « Historique des parties » sort (la page Historique existe déjà). Le choix du compte et le filtre de rôle forment **une seule barre de filtres** collée en haut.
5. **Paramètres.**
   - *Pourquoi* : 1 821 lignes dans un seul fichier, 26 cartes dont 13 imbriquées, l'Apparence en premier, les thèmes retirés encore présents (A-13).
   - *Ce que ça devient* : une page à **navigation latérale par section** (Comptes, Enregistrement, Vidéos et YouTube, Confidentialité et données, Notifications, Apparence, À propos). Chaque section est une liste de réglages ligne par ligne (libellé à gauche, contrôle à droite), sans cartes. L'Apparence ne propose plus que Or, Noir, Marine, Forêt et Personnalisé. Le fichier est découpé par section.
6. **Onboarding et connexion.**
   - *Pourquoi* : c'est la première impression, et elle accumule les motifs génériques : bouclier Lucide, titre en dégradé, capitales, hiérarchie inversée, vous (A-20).
   - *Ce que ça devient* : un écran à deux temps :
     - **à gauche**, une vraie promesse avec une capture de la ligne annotée (« Ce qui t'a coûté la partie, coup par coup ») ;
     - **à droite**, le formulaire (e-mail → code), avec le logo « A d'éclats », un sélecteur FR / EN et un bouton principal net ;
     - le téléchargement Windows en lien secondaire.
     - Onboarding desktop : les 3 étapes gardées, avec la même typographie, sans dégradé.
7. **Coaching › Joueurs (dossier joueur).**
   - *Pourquoi* : il recopie Mon plan avec d'autres formats, empile 19 cartes et 4 tuiles, et son action principale a l'air désactivée (A-16).
   - *Ce que ça devient* : la même structure que la fiche joueur d'une session d'équipe, sur deux colonnes :
     - **dossier** : plan (le même composant que Mon plan, en lecture et écriture pour le coach), objectifs, notes 1:1 ;
     - **action** : assigner un objectif, prochaine échéance.
8. **Pages d'équipe sur téléphone (web app).**
   - *Pourquoi* : les pages sont pensées pour 1440 et seulement compressées (A-5).
   - *Ce que ça devient* :
     - Planning en **liste par jour** sous `md` ;
     - Session d'équipe en sections repliées avec des tableaux qui défilent ;
     - actions dans « ⋯ » ;
     - onglets qui défilent ;
     - cibles de 40 px.

     Ce n'est pas une nouvelle maquette par écran : c'est une règle responsive commune à poser dans `TeamSectionHeader` et `SectionTabs`.

---

## Lot refonte : police, thèmes et tokens

À faire en un seul lot, Graphic puis Front, avant les écrans à refaire. Tout ce qui suit est global.

1. **Police** :
   - charger Sofia Sans et Sofia Sans Condensed (woff2 variables, auto-hébergées) et retirer Big Shoulders de l'app (le logo et le site la gardent) ;
   - retirer **JetBrains Mono** de l'interface, avec `font-variant-numeric: tabular-nums` sur les chiffres ;
   - échelle de titres : page 32/36, section 20/26 ; texte 14/20 et 13/18 dense.
2. **Casse** : supprimer `text-transform: uppercase` de `src/index.css:353-358` ; garder `smcp` pour les en-têtes de colonnes ; retirer les `tracking-wider` qui suivent.
3. **Tokens de thème** : ground / surface / raised / rule / rule-strong / field / text-hi / text / text-low / accent / on-accent pour **Or** (défaut), **Noir**, **Marine** et **Forêt** (valeurs dans `DIRECTION.md` § 4). Les 7 thèmes « régions » sont retirés, et un joueur qui en avait un passe sur Or (migration de `getStoredTheme`, `src/lib/theme.ts:14`).
4. **Couleurs codées en dur** à passer en tokens :
   - `LAYER_STYLE` du lecteur (`PlayerBarV2.tsx:11-23`, notes et morts) ;
   - `bg-black` / `text-black` / `border-white/30` dans `StatsPlayerPicker.tsx:75` et `EvaluationGrid.tsx` ;
   - les fonds teintés rouge / vert des lignes d'Historique.
5. **Élévation et effets** :
   - retirer `.gold-glow`, `.hextech-glow` et `.text-gradient-gold` (onboarding) ;
   - retirer les 37 `bg-gradient-to-*` décoratifs (à revoir un par un : les cartes du Lobby gardent les leurs) ;
   - une seule ombre `0 8px 24px rgb(0 0 0 / .45)` pour menus, pop-overs et toasts.
6. **Rayons** : 6 px pour les surfaces et contrôles, 4 px pour les puces. Le balayage trouve aujourd'hui 0, 4, 8, 9999 px et des rayons asymétriques sur les mêmes pages.
7. **Boutons** : 3 variantes seulement (principale, secondaire, texte), 2 hauteurs (32 et 36). Le balayage trouve jusqu'à **37 styles de boutons** différents sur Paramètres, 18 sur la Revue et 17 sur le lecteur.
8. **Plancher de texte** à 12 px (A-22), avec une règle lint sur `text-[9px]` et `text-[10px]`.
9. **Glyphes de gravité** `??` `?` `?!` `·` `!` (déjà dans `src/components/Recording/annotation.ts`) réutilisés dans le Labo d'erreurs, la Revue, le Tableau de bord et la fiche joueur.
10. **Formats** : `src/lib/format.ts` (nombres, pourcentages, dates, intervalles) sur `Intl` (A-7).
11. **Voix** : le tu partout en FR, et la liste du jargon gardé en anglais (A-2, A-21).
12. **Barre latérale** : groupes sans numérotation « 01 // », badges en texte (A-25).
13. **Fond d'écran** : le fond texturé n'est plus le défaut. Il reste une option dans Apparence (`DIRECTION.md` § 5, point 3).

---

## Ordre dans lequel je ferais tout

1. **Tout de suite, des correctifs isolés de quelques lignes :**
   - A-1, le commentaire affiché dans le Draft ;
   - A-3, les noms de champions ;
   - A-9, les enums bruts ;
   - A-8, les textes anglais de l'Historique ;
   - A-23, les clés en double ;
   - A-28 et A-29 ;
   - A-18, les boutons sans nom (les critical axe).
2. **Le lot refonte** (Graphic → Front, une branche à lui seul) : police, casse, tokens et thèmes, boutons, rayons, plancher de texte, effets, barre latérale. Dans le même passage : la voix FR au tu (A-2) et le module `format.ts` (A-7, A-21).
3. **Les écrans à refaire qui ont déjà une maquette validée** : Tableau de bord, puis Labo d'erreurs. Ce sont les deux écrans que le joueur voit le plus, et les maquettes A existent.
4. **Statistiques (structure)**, puis **Paramètres** : ils demandent une petite maquette de navigation à Graphic, sans nouvelle direction.
5. **Onboarding et connexion** : maquette Graphic, puis Front. À faire avant toute campagne d'acquisition.
6. **Écrans de travail du staff** : Coaching › Joueurs (refait), Management › Planning (A-17), Session (A-11), Revue (A-12), Profil (A-14), Stats collectives (A-19), Session d'équipe (A-31).
7. **Web app sur téléphone** (A-5 et le point 8 de « À refaire ») : règle responsive commune, puis vérification réelle en se connectant sur un compte de test. Il faudrait un compte de test dédié, ou un mode maquette pour `web/`.
8. **Les Low restants** (A-25 à A-33, et R-7, R-8, R-9 du lecteur), au fil de l'eau.

À chaque étape, relancer `_scripts/app-sweep.mjs desktop` : les colonnes capitales, mono, cartes, styles de boutons et texte < 11 px doivent baisser, et axe doit rester à 0 critical.

---

## Annexe A : grille Nielsen par zone (0 à 4)

Colonnes : 1 état visible · 2 langage du joueur · 3 contrôle · 4 cohérence · 5 prévention · 6 reconnaissance · 7 efficacité · 8 sobriété · 9 récupération · 10 aide.

| Zone | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Coque | 3 | 2 | 3 | 2 | 3 | 3 | 3 | 1 | 3 | 3 | 26 |
| Tableau de bord | 3 | 2 | 3 | 2 | 3 | 2 | 2 | 1 | 3 | 3 | 24 |
| Mon plan | 3 | 3 | 3 | 2 | 3 | 3 | 2 | 2 | 3 | 3 | 27 |
| Session | 3 | 2 | 3 | 2 | 2 | 3 | 3 | 2 | 3 | 4 | 27 |
| Record Hub | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 3 | 3 | 29 |
| Lecteur | 4 | 3 | 4 | 3 | 3 | 4 | 4 | 3 | 3 | 3 | 34 |
| Revue | 3 | 2 | 3 | 2 | 3 | 3 | 2 | 2 | 3 | 3 | 26 |
| Historique | 3 | 2 | 3 | 2 | 3 | 3 | 3 | 2 | 3 | 3 | 27 |
| Statistiques | 3 | 2 | 2 | 1 | 3 | 2 | 2 | 2 | 3 | 4 | 24 |
| Labo d'erreurs | 3 | 2 | 3 | 2 | 3 | 3 | 3 | 1 | 3 | 3 | 26 |
| Profil | 2 | 3 | 3 | 2 | 3 | 3 | 3 | 1 | 3 | 2 | 25 |
| Paramètres | 3 | 2 | 3 | 2 | 2 | 2 | 2 | 1 | 3 | 3 | 23 |
| Aide | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 2 | 3 | 3 | 28 |
| Onboarding et connexion | 3 | 2 | 3 | 2 | 3 | 3 | 2 | 1 | 3 | 2 | 24 |
| Lobby | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 3 | 3 | 29 |
| Stats collectives | 3 | 2 | 3 | 2 | 3 | 2 | 3 | 1 | 3 | 3 | 25 |
| Sessions d'équipe et fiche joueur | 3 | 2 | 3 | 2 | 3 | 3 | 3 | 1 | 3 | 3 | 26 |
| Management | 3 | 3 | 3 | 2 | 3 | 3 | 2 | 1 | 3 | 3 | 26 |
| Tryouts | 3 | 3 | 4 | 3 | 4 | 3 | 3 | 3 | 3 | 3 | 32 |
| Coaching | 3 | 2 | 3 | 2 | 3 | 2 | 3 | 1 | 2 | 3 | 24 |
| Notifications | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 2 | 2 | 3 | 27 |
| Web app (téléphone) | 3 | 2 | 2 | 2 | 3 | 2 | 1 | 2 | 3 | 3 | 23 |

## Annexe B : mesures brutes

- **Console**, 240 chargements :
  - « Encountered two children with the same key » (`#/bubbles`, A-23) ;
  - « Missing Description » (`#/external-reviews`, A-28) ;
  - un 404 d'une ressource du harnais sur la plupart des pages (non identifié, pas de 5xx) ;
  - les avertissements « React Router Future Flag » sont filtrés (bruit connu).
- **axe-core (1280 FR, dans `main`)** :
  - critical : `button-name` sur 6 pages (A-18), `label` sur Management › Tâches ;
  - serious : `nested-interactive` ×20 et `label-content-name-mismatch` ×20 (Draft), `svg-img-alt` ×15 (Stats collectives, Scouting), `aria-prohibited-attr` ×35 (Planning), `color-contrast` (Profil ×11, Sessions d'équipe ×7, Planning ×6) ;
  - moderate : `heading-order` sur 20 pages.
- **Détecteur impeccable** (premier rapport) : ses 21 constats d'URL portent sur la barre latérale (`undersized-ui-text` ×18, `low-contrast` ×2, `dark-glow` ×1), couverte par A-22, A-25 et A-29.
- **Web app déconnectée** (FR / EN, 375 / 1280) : `color-contrast` ×1, `landmark-one-main`, `page-has-heading-one`, `region` ×9 ; pas de débordement ; e-mail en `type="email"` avec `autocomplete="email"` (bien).
