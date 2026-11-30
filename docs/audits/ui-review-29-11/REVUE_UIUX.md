# Revue UI/UX du 29/11 : lecteur de replay et tryouts

Session de revue UI/UX (demandée par l'utilisateur), 29/11/2026. Lot non commité, `npm run check` vert selon Front.
Rien n'a été modifié dans le code de l'app : cette revue constate et recommande.

## Verdicts

| Lot | Verdict | En une phrase |
|---|---|---|
| **Lecteur de replay** | **À corriger avant release** (1 High, 1 Critical d'accessibilité) | Les interactions demandées marchent presque toutes et le chargement progressif est propre. Mais **H + P ne donne pas la vidéo seule** (P envoie d'abord le panneau à gauche), et deux `tablist` contiennent des boutons qui ne sont pas des onglets. |
| **Tryouts** | **Bon pour release après corrections moyennes** (0 Critical, 0 High) | Le parcours d'ajout est très clair et la grille est agréable. Quatre points coûtent cher aux utilisateurs : en français, « Invité » veut dire deux choses ; les noms de champions sont les noms internes de Riot (`Kaisa`) ; un « Refusé » s'applique sans confirmation ni annulation ; une grille remplie se perd sans prévenir. |

## Comment la revue a été faite

- **Harnais** `http://localhost:5199` (Vite, mocks `.harness/`), piloté avec Playwright + Edge et avec le navigateur intégré. Les routes sont `#/record/rec-kaisa` (plus `?stage=progressive`, `rec-novideo`, `rec-orphan`, `rec-yt`, `rec-moved`, `rec-missing`), `#/management?tab=trials`, `#/team-space` et `#/team`.
- **Scripts rejouables** : `_scripts/player-review.mjs` et `_scripts/tryouts-review.mjs`, qui se lancent avec `node docs/audits/ui-review-29-11/_scripts/<script> 5199 [partie]`. Ils produisent les PNG de ce dossier et affichent les mesures citées ici.
- **Couverture** : FR et EN, largeurs 1280×800 et 1920×1080, thème **Or** (hextech).
- **Skills utilisés, dans l'ordre demandé** :
  1. `ux-audit` : parcours par l'interaction. Les recettes d'authentification ont été ignorées.
  2. `accessibility-inspect` : parcours clavier en lot, focus, états, et axe-core 4 injecté depuis `node_modules`. Aucune commande `npx @accesslint` n'a été lancée.
  3. `impeccable` : critique et détecteur.
  4. `web-design-guidelines`.
  5. `emil-design-eng`.
  6. `review-animations` : ce skill **n'est pas installé** dans cette session (« Unknown skill »). Le mouvement a été revu à la main avec les règles d'`emil-design-eng` et de `web-design-guidelines`.
- **Ce qui n'a pas pu être testé :**
  - Le **thème Noir n'existe pas encore dans le code** : `COLOR_THEMES` ne contient que hextech et les anciens thèmes, et le lot police + thèmes est global, à venir. Le Noir n'a donc pas été testé ; seuls les risques visibles dans le code sont signalés (R-9).
  - L'app Electron n'a pas été lancée : le vrai plein écran de la fenêtre et le format des champs de date selon la langue d'Electron n'ont pas été vérifiés.
  - Aucun lecteur d'écran réel n'a été utilisé.
- **Mode de la critique `impeccable`** : ⚠️ DEGRADED: single-context. L'évaluation a été faite dans cette session, sans les deux sous-agents isolés prévus par le skill, pour respecter la règle d'économie de tokens de l'équipe. Le détecteur, lui, a bien tourné (voir l'annexe).

Persona retenue (`PRODUCT.md`) : un **joueur de soloQ, Silver à Master**, qui revoit sa partie le soir sur l'écran où il joue, souvent en 1280 ou 1920, et qui utilise le clavier. Pour les tryouts : un **coach ou manager d'équipe amateur**, qui évalue 3 ou 4 candidats par semaine entre deux scrims.

---

## Ce qui est bon

**Lecteur**
- **Plein écran fidèle à la règle du 21/11** (`rp-02`, `rp-03`, `rp-04`) :
  - aucun masquage automatique ;
  - la barre reste sous la vidéo, qui se redimensionne (vidéo de 12 à 616 px, barre à partir de 616) ;
  - H masque la barre et la vidéo prend alors 776 px de haut ;
  - la flèche apparaît au mouvement de la souris et disparaît après 3 s ;
  - un second H fait revenir la barre, et Échap quitte le plein écran.
- **Chargement progressif sans saut de mise en page** (`rp-18`, `rp-19`) :
  - la vidéo, la barre, le panneau et la zone du bas gardent exactement la même position et la même hauteur avant et après l'arrivée des erreurs (mesures identiques au pixel, en FR et en EN) ;
  - la ligne d'état dit précisément ce qui est prêt ;
  - le panneau montre des lignes vides de la bonne forme.
- **Pop-overs Erreur, Note et Repère** (`rp-12` à `rp-16`) :
  - ce sont de vrais `role="dialog"`, avec un nom (« Erreur à 11:40 ») ;
  - le focus va dans le champ et la vidéo se met en pause ;
  - Échap les ferme ;
  - **taper « hpcfn » dans la recherche ne déclenche aucun raccourci** ;
  - dans la note, Maj+Entrée fait une nouvelle ligne et Entrée enregistre ;
  - la gravité est un vrai `radiogroup` (`?!` `?` `??`).
- **Clip** (`rp-09`, `rp-10`) :
  - la fenêtre de 30 s est centrée sur la position de lecture ;
  - les poignées sont des boutons nommés, avec capture du pointeur ;
  - l'aperçu tourne en boucle ;
  - Entrée ouvre la boîte « Valider le clip », qui piège bien le focus (Tab ne sort jamais) et se ferme avec Échap ;
  - **la vitesse (1,5×) et la coupure du son sont gardées** après le clip ;
  - I et O fixent une borne à la position courante, ce qui donne une alternative au glisser-déposer.
- **Panneau** : P passe de droite à gauche puis à masqué, et **le choix tient après un rechargement**.
- **États** (`rp-20-*`) : « Aucun fichier vidéo lié » propose 3 actions claires, et « Aucun marqueur — Actualiser » est en rouge avec sa raison.
- **Clavier en général** : les 73 éléments atteignables au clavier ont tous un anneau de focus visible (0 sans indicateur), en FR et en EN.
- **Fidélité à la maquette 1** : la ligne annotée, les glyphes de gravité et la double rangée Toi / Partie sont bien rendus, et c'est le geste de la direction A.

**Tryouts**
- **L'ajout d'un candidat est exemplaire** (`tr-05`, `tr-06`, `tr-07`) :
  - la lecture se fait en direct (« Lu : Hide on bush#KR1 · région KR, prise dans le lien ») ;
  - la région est verrouillée quand elle vient du lien ;
  - les erreurs sont précises et disent quoi faire (« Il manque le #TAG, par exemple Kestrel#EUW. ») ;
  - les espaces autour du `#` sont tolérés ;
  - le bouton dit ce qu'il fait (« Ajouter et chercher ses parties ») ;
  - un bandeau `role="status"` donne le résultat (« 3 parties déjà jouées avec l'équipe ont été retrouvées ») ;
  - la ligne « une seule requête Riot » rassure.
- **L'onglet SoloQ** (`tr-02` à `tr-04`) : 12 lignes, puis « Chercher plus de parties » en ajoute 12 (24 au total), avec l'état « Recherche… ». Le résumé « 8V 4D · 67 % · ADC 10, Mid 2 · KDA moyen 3.74 » est lisible d'un coup d'œil.
- **La grille d'évaluation** (`tr-09`, `tr-10`) :
  - elle est dense et lisible ;
  - la moyenne par famille se met à jour en direct ;
  - on voit « 7 critères sur 10 · non noté = non compté » ;
  - la note par critère est repliée ;
  - le jargon reste en anglais, comme demandé.
- **Lobby** (`tr-14`) : le rôle Titulaire / Sub / Sans rôle est un contrôle segmenté **toujours visible**, donc atteignable au clavier (meilleur qu'un contrôle au survol). L'encart « Essais en cours » renvoie à la page Essais.
- **Le sélecteur des stats** (`tr-15`) :
  - groupes Titulaires (cochés) / Subs / Invités ;
  - le libellé « Joueurs affichés : 5 sur 10 » et la mention « Titulaires, par défaut » sont visibles ;
  - « Revenir aux titulaires » est présent ;
  - Échap le ferme ;
  - les cases se manient au clavier.
- **Analyste** (`tr-13`) : lecture seule réelle, sans bouton d'ajout ni contrôle de statut.

---

## Constats : lecteur de replay

### R-1 · High · H + P ne donne pas « la vidéo seule »
- **Reproduire** :
  1. Ouvrir `#/record/rec-kaisa` (panneau à droite par défaut).
  2. Appuyer sur H, puis sur P.
- **Observé** : la barre est masquée mais **le panneau passe à gauche** ; il faut un second P pour le masquer. La fiche des raccourcis promet pourtant « H + P : Lecteur épuré : la vidéo seule » (`rp-17`). Le script donne P#1 → panneau à x = 12 (gauche), P#2 → masqué. Captures : `rp-05-lecteur-epure-plein-ecran-fr-1280.png`, `rp-07-panneau-gauche-fr-1280.png`.
- **Où** : `src/components/Recording/VideoReviewPlayer.tsx:556` (`cycleSidebar`, droite → gauche → masqué) et `:1026-1030` (touche P) ; la ligne de la fiche est dans `src/components/Recording/PlayerBarV2.tsx:351`.
- **Correctif recommandé** : P fait **masquer / réafficher** (bascule entre masqué et le dernier côté utilisé), comme dans le lecteur de la Review. Le changement de côté passe sur Maj+P et sur le bouton « Panneau ▸ / ◂ Panneau ». Garder la mémorisation de la position. Mettre à jour la fiche : « P : afficher / masquer le panneau · Maj+P : changer de côté ».

### R-2 · Critical (axe) · Deux `tablist` contiennent des boutons qui ne sont pas des onglets
- **Reproduire** : axe-core sur `#/record/rec-kaisa`, règle `aria-required-children`, 2 nœuds, en FR et en EN.
- **Observé** :
  - le bouton « Masquer le panneau » (×) est dans le `tablist` du panneau latéral ;
  - « + Nouveau clip » est dans le `tablist` Clips / Partager.

  Un lecteur d'écran annonce donc une liste d'onglets mal formée. Les onglets n'ont ni `aria-controls` ni flèches gauche / droite, et chacun est un arrêt de Tab.
- **Où** : `src/components/Recording/RecordSidePanel.tsx:62-71` et `src/pages/Record/RecordPlayerPage.tsx:860`.
- **Correctif** : sortir le × et « + Nouveau clip » du conteneur `role="tablist"` (un `div` frère dans la même rangée flex). Ajouter `id` / `aria-controls` / `aria-labelledby` entre les onglets et le `tabpanel`, et un `tabIndex` itinérant avec ← et →.

### R-3 · Medium · Erreurs auto masquées par défaut : « Erreurs (7) » en haut, « Erreurs 2 » dans le panneau
- **Reproduire** : un nouvel utilisateur (localStorage vide) ouvre une partie.
- **Observé** :
  - le bouton d'en-tête dit 7 et l'onglet du panneau dit 2 ;
  - la pastille « Auto 5 » est barrée, et c'est le seul indice que 5 erreurs sont cachées ;
  - la maquette 1 montre les 7 erreurs.

  Les erreurs détectées automatiquement sont la valeur principale du lecteur, et un joueur peut croire qu'il n'en a que 2. Captures : `rp-01-lecture-fr-1280.png`, `rp-01-lecture-en-1920.png`.
- **Où** : `VideoReviewPlayer.tsx:379-380` (`nm.player.showAutoDetected` vaut `false` par défaut).
- **Correctif** : passer la valeur par défaut à `true`, comme sur la maquette. Si le masquage est gardé, écrire « Erreurs 2 · 5 auto masquées » dans l'onglet, avec un lien « Afficher ».

### R-4 · Medium · En 1280×800, la vidéo n'occupe que 684×336 px
- **Reproduire** : ouvrir le lecteur en 1280×800.
- **Observé** :
  - les 5 boutons d'en-tête passent sous le titre (en-tête de 132 px, contre 84 en 1920) ;
  - la barre fait 202 px parce que les filtres passent sur une seconde ligne ;
  - la liste des clips sort de l'écran (y = 746 + 102 > 800) ;
  - la vidéo ne fait que 42 % de la hauteur.

  1280 est la plus petite fenêtre prévue (`PRODUCT.md`). Capture : `rp-01-lecture-fr-1280.png`.
- **Où** : l'en-tête de `RecordPlayerPage.tsx` (environ :720-790) et la rangée des filtres de `PlayerFilterChips`.
- **Correctif** :
  - sous 1440, garder Review et Erreurs dans l'en-tête et mettre Événements, Laning phase et Délier dans un menu « ⋯ » ;
  - mettre les pastilles de filtre sur une seule ligne qui défile horizontalement (`overflow-x-auto`, `flex-nowrap`) ;
  - viser une vidéo d'au moins 440 px de haut en 1280×800.

### R-5 · Medium · La fiche des raccourcis ne se ferme pas avec Échap, et elle est incomplète
- **Reproduire** : cliquer sur l'icône clavier en bas à droite, puis appuyer sur Échap.
- **Observé** :
  - la fiche reste ouverte (seul un clic dehors la ferme) ;
  - son ouverture fait aussi défiler la page d'environ 160 px ;
  - la fiche ne liste pas I / O (bornes du clip), ni Entrée / Échap en mode clip, ni Maj+Entrée dans la note.

  Capture : `rp-17-raccourcis-fr-1280.png`.
- **Où** : `PlayerBarV2.tsx:137-144` (seul `mousedown` ferme la fiche) et `:343-363` (`ShortcutSheet`).
- **Correctif** : dans le même `useEffect`, ajouter un écouteur `keydown` sur Échap qui ferme la fiche et rend le focus au bouton. Ajouter les lignes « I / O : début / fin du clip » et « Entrée / Échap : valider / annuler le clip ».

### R-6 · Medium · Le bandeau « Session lancée automatiquement » couvre la barre en 1280
- **Reproduire** : en 1280×800, avec une session auto active, ouvrir le lecteur et appuyer sur C.
- **Observé** : la bulle en bas à gauche recouvre la durée du clip, le bouton lecture et le volume. Captures : `rp-09-clip-mode-fr-1280.png`, `rp-10-clip-dialog-fr-1280.png`.
- **Où** : `src/components/Session/AutoSessionBubble.tsx:46`. Ce composant est hors du lot, mais il touche le lecteur.
- **Correctif** : sur la route `/record/:id`, ne pas afficher la bulle, ou la remonter en haut à droite de la zone de contenu, ou la réduire à une pastille.

### R-7 · Low · Le mode clip fait grandir la barre de 72 px
- **Observé** : `pt-[72px]` sur la zone des poignées pousse les filtres sous le bord de l'écran en 1280, puis tout remonte à la sortie du mode clip (`rp-09` comparé à `rp-01`).
- **Où** : `PlayerBarV2.tsx:198`.
- **Correctif** : poser les drapeaux Début / Fin dans la zone des marqueurs (masquer les marqueurs pendant le mode clip) au lieu d'ajouter de la hauteur, ou réserver la hauteur en permanence.

### R-8 · Low · Précision des poignées : 1 px ≈ 2 s en zoom 1×
- **Observé** : glisser la poignée de fin de 60 px fait passer le clip de 0:30 à 2:33.
- **Correctif** : passer automatiquement la timeline en zoom 5× autour de la sélection à l'entrée en mode clip, ou faire que les flèches déplacent la poignée qui a le focus de 1 s (Maj+flèche : 5 s). Ces boutons n'ont aujourd'hui que des gestionnaires de pointeur (`PlayerBarV2.tsx:203-211`).

### R-9 · Low (Medium quand le Noir arrivera) · Couleurs de calque codées en dur
- **Observé** : les notes sont en `#D4A24C` (l'accent Or) et les morts en `#B5A68C` (le texte Or). Avec le Noir, dont l'accent est blanc, les notes resteront dorées.
- **Où** : `PlayerBarV2.tsx:11-23` (`LAYER_STYLE`).
- **Correctif** : notes → `var(--accent)`, morts → `var(--text)`. Garder en dur seulement les couleurs de données communes à tous les thèmes (V/D, gravités), comme le prévoit `DIRECTION.md` § 4.

### R-10 · Low · Raccourcis sensibles à la casse
- **Observé** : `switch (e.key)` compare des minuscules. Avec Verr. Maj ou Maj enfoncée, F, H, P, E, N et B ne font rien, alors que le mode clip met déjà la touche en minuscule.
- **Où** : `VideoReviewPlayer.tsx:1010`.
- **Correctif** : faire `switch (e.key.length === 1 ? e.key.toLowerCase() : e.key)`, en gardant `?` et les touches à symbole.

### R-11 · Low · Petits défauts des pop-overs
- Le × de fermeture des pop-overs Erreur et Repère fait **14 px** de haut, sous la cible de 24 px. Où : `VideoReviewPlayer.tsx:1285` et `:1315`. Correctif : `h-6 w-6` avec l'icône centrée.
- Une recherche de tag sans résultat (« hpcfn ») ne montre rien. Ajouter « Aucun tag — Entrée crée "hpcfn" », ou au moins « Aucun tag trouvé » (`rp-13`).
- Le titre « VALIDER LE CLIP » est en capitales condensées, et le champ répète son libellé en placeholder (`rp-10`). Les capitales seront traitées par le lot police global ; changer le placeholder pour un exemple : « Outplay 2v1 bot… ».
- Pendant l'analyse, « Erreurs détectées : analyse en cours… » à gauche répète « erreurs en cours… » à droite (`rp-18`). Garder une seule des deux mentions.

### R-12 · Low · Après Échap, la barre reste masquée dans le lecteur fenêtré
- **Observé** : H en plein écran est gardé dans `sessionStorage` (`VideoReviewPlayer.tsx:343`). Après Échap, le lecteur fenêtré n'a plus de barre ; seule la flèche au survol la ramène (`rp-06`). C'est voulu, mais surprenant.
- **Correctif** : réafficher la barre à la sortie du plein écran, ou garder « barre masquée » seulement pour le mode dans lequel elle a été masquée.

### Accessibilité, autres relevés (axe-core, lecteur)
- `label-content-name-mismatch`, 12 à 13 nœuds (serious) : `aria-label` / `title` des marqueurs de la timeline sans le texte visible (« Dr », « ?? »). Correctif : préfixer le nom accessible par le texte visible (« Dr · 5:40 · Drake infernal »).
- 34 cibles sur 73 font moins de 24×24 px. Les marqueurs font 17×17, mais leur espacement les fait passer l'exception 2.5.8. Les vraies fautes sont « Supprimer », 14×16 dans le panneau, et le × des pop-overs (R-11).
- Hors du lot, signalés seulement : la barre XP de la barre latérale (`progressbar` sans nom) et le numéro de version (contraste 2.66:1).

---

## Constats : tryouts

### T-1 · Medium · En français, « Invité » veut dire deux choses
- **Observé** : le badge « Invité » (joueur sans compte Ascend) s'affiche sur des candidats en essai et retenus, sous des titres de groupe « Invité · 2 » qui désignent le statut. « Saphir#EUW **Invité** » apparaît sous « En essai », et « Orion#EUW **Invité** » sous « Retenu ». Le même mot revient dans le Lobby et dans le sélecteur des stats. En anglais, il n'y a pas d'ambiguïté (« Guest » / « Invited »). Captures : `tr-01-essais-fr-1280.png`, `tr-14-lobby-fr-1280.png`, `tr-15-stats-selecteur-fr-1280.png`.
- **Où** : `src/i18n/locales/fr.json:6952` (`tryouts.guestBadge`).
- **Correctif** : badge **« Externe »** (ou « Sans compte »), et garder « Invité » pour le statut seulement. C'est une ligne d'i18n.

### T-2 · Medium · Noms de champions internes de Riot dans l'onglet SoloQ
- **Observé** : la colonne Champion affiche `championName` brut de match-v5. En vrai, cela donne « Kaisa », « MonkeyKing » (Wukong) ou « FiddleSticks » (`tr-02-soloq-fr-1920.png`, données du harnais au même format).
- **Où** : `src/lib/trialSoloqCore.ts:69`, affiché tel quel par `src/components/Trials/SoloqTab.tsx`.
- **Correctif** : à l'affichage, passer par le nom localisé que le reste de l'app utilise (`src/lib/ddragon.ts`), avec repli sur l'identifiant.

### T-3 · Medium · « Refusé » s'applique tout de suite, sans confirmation ni annulation
- **Reproduire** :
  1. Ouvrir Talon#7781.
  2. Cliquer sur « Refusé » dans le contrôle segmenté.
- **Observé** :
  - aucune boîte de confirmation, aucun toast d'annulation ;
  - le candidat disparaît de la liste visible, dans « Refusé · 2 » replié ;
  - plus aucune ligne n'est sélectionnée.

  `DIRECTION.md` demande pourtant : « ce qu'on retire est barré avec "Annuler" ». Capture : `tr-11-statut-refuse-fr-1280.png`.
- **Où** : `src/components/Trials/CandidateDetail.tsx:53` (`setStatus`) et `:112` (contrôle segmenté).
- **Correctif** : après un passage à Refusé, afficher un toast « Talon#7781 refusé · Annuler » pendant 8 s, et ouvrir le groupe Refusé pour que la ligne reste visible et sélectionnée.

### T-4 · Medium · Une grille d'évaluation commencée se perd sans prévenir
- **Reproduire** :
  1. « Voir la grille » sur Orion.
  2. Noter 3 critères.
  3. Cliquer sur un autre candidat dans la liste.
- **Observé** : la grille disparaît, rien n'est enregistré et aucun avertissement ne s'affiche (`tr-10-grille-notee-fr-1280.png`). Remplir 10 critères prend plusieurs minutes.
- **Où** : `src/components/Trials/TryoutsView.tsx:82` (clic sur une ligne → `setPane({ kind: 'detail' })`) et `EvaluationGrid.tsx` (état local).
- **Correctif** : remonter un `dirty` de la grille à `TryoutsView`. Quand il est vrai, un clic sur une ligne ou sur « Ajouter un candidat » ouvre `ConfirmDialog` (« Quitter sans enregistrer ? 3 notes seront perdues »). Même chose pour le formulaire d'ajout quand il est rempli.

### T-5 · Medium · La grille fait 50 arrêts de Tab
- **Observé** : chaque note de 1 à 5 est un arrêt de Tab. Les `radiogroup` ne réagissent pas aux flèches (← et → ne changent rien, `aria-checked` reste à false). Il faut 77 arrêts de Tab pour atteindre « Enregistrer ». Un nouveau clic sur la note choisie l'efface, ce qu'un bouton radio ne fait pas.
- **Où** : `src/components/Trials/EvaluationGrid.tsx:68-74`.
- **Correctif** : `tabIndex` itinérant (seule la note cochée, ou la 1 si rien n'est noté, reste à `0`). Les flèches changent la note, et Suppr ou Retour arrière l'efface. Avec cela, une grille se remplit au clavier en environ 30 secondes.

### T-6 · Medium · La liste des parties d'équipe est plus pauvre que la maquette
- **Observé** : chaque ligne montre la date, Flex / Scrim et « avec 3 joueurs du groupe ». La maquette `tryouts-1` montre aussi **le champion, le K/D/A et les noms des coéquipiers** (« avec Kaito, Vexa, Nyra, Lumi »), ce qu'un coach regarde en premier. Capture : `tr-01-essais-fr-1280.png`.
- **Où** : `CandidateDetail.tsx`, liste de l'onglet Équipe (vers la ligne 146).
- **Correctif** : si les données d'équipe exposent déjà le champion et le K/D/A par partie, les ajouter comme dans l'onglet SoloQ. Sinon, le demander au Back. C'est un écart avec la maquette validée : à confirmer par le Chief.

### T-7 · Medium · Riot ID et titres en capitales
- **Observé** : le titre de la fiche affiche « SAPHIR#EUW » (`text-transform: uppercase`, Big Shoulders). Un Riot ID ne doit pas être réécrit : « Saphir » et « SAPHIR » ne sont pas le même nom à l'écran. Les titres de groupe (« EN ESSAI · 2 ») et « ÉVALUER ORION » sont aussi en capitales, ce que la direction A retire.
- **Où** : `CandidateDetail.tsx:60`, `EvaluationGrid.tsx:88` et `AddCandidatePanel.tsx:66` (`font-display`).
- **Correctif** : ajouter tout de suite `normal-case` sur ces titres (Riot ID compris), sans attendre le lot police.

### T-8 · Low · Ni Entrée ni le focus ne suivent l'action
- Entrée dans le champ Riot ID ne valide pas le formulaire, parce qu'il n'y a pas de `<form>` (`AddCandidatePanel.tsx`). Correctif : entourer les champs d'un `<form onSubmit>`.
- Après « Ajouter… », après « Chercher plus de parties » et à la fermeture du sélecteur des stats avec Échap, **le focus retombe sur `<body>`**, et un utilisateur au clavier repart du haut de la page.
  - Où : `SoloqTab.tsx:119`, où le bouton désactivé perd le focus, et `StatsPlayerPicker.tsx:38-41`.
  - Correctif : ne pas désactiver le bouton (`aria-disabled` et ignorer le clic), puis amener le focus sur la 13e ligne. Rendre le focus au bouton déclencheur à Échap. Après l'ajout, mettre le focus sur le titre de la fiche (`tabIndex={-1}`).

### T-9 · Low · Textes à reprendre
- « 1 parties de plus › » (`fr.json:7072`) : passer en pluriel i18next (`more_one` / `more_other`).
- « 2 invité(s) · 1 retenu(s) » (`fr.json:6944`) : faire des pluriels.
- « Dernière recherche il y a 0 min » (`fr.json:6984`) : prévoir le cas « à l'instant ».

### T-10 · Low · Divers
- **Champs de date** : `mm/dd/yyyy` dans le harnais en FR, parce que le format natif suit la langue du navigateur et pas celle de l'app (`tr-06`). ◐ À vérifier dans Electron : si l'app est lancée en anglais, un utilisateur francophone verra ce format. Correctif possible : un petit sélecteur de date maison.
- **Tableau SoloQ en 1920** : il s'étire sur 1 215 px, et la date se retrouve loin du champion (`tr-02-soloq-fr-1920.png`). Correctif : `max-w-3xl` sur le tableau.
- **Grille et évaluations de plusieurs membres du staff** : la grille préremplit la dernière note de chaque critère, quel que soit son auteur. Correctif : afficher « 3 · ExCiiD, 28 nov. » en info-bulle, ou partir d'une grille vide pour chaque membre du staff. C'est une question de contrat à poser au Chief.
- **Sélecteur des stats** : décocher le dernier joueur coché ne fait rien, sans aucun message. Correctif : désactiver sa case avec le titre « Au moins un joueur ».
- **axe-core** : `heading-order` (moderate), car les titres de groupe sont des `h3` sans `h2` avant eux ; et `label-content-name-mismatch` sur les cartes du Lobby (« Voir la fiche de Kaito », cartes existantes).

---

## Mouvement (emil-design-eng, et review-animations absent)

| Avant | Après | Pourquoi |
| --- | --- | --- |
| Les pop-overs E, N et B s'ouvrent sans animation | Garder ainsi | Ils sont ouverts au clavier, des dizaines de fois par partie : aucune animation, c'est le bon choix. |
| Flèche « Afficher la barre » : `transition-opacity duration-300` | `duration-200` à l'entrée, 150 à la sortie | C'est un retour d'information au mouvement de la souris, il doit être plus vif. |
| Marqueurs : `hover:scale-110` sans condition | Le placer dans `@media (hover: hover)` | La web app fonctionne au doigt, où le survol reste « collé ». |
| Progression YouTube : `transition-all` (`RecordPlayerPage.tsx:911`) | `transition-[width] duration-300 ease-linear` | Ne jamais animer `all`. |
| Boutons de la barre (`ActionBtn`) sans état `:active` | `active:scale-[0.97] transition-transform` | Un retour à la pression pour Clip, Erreur et Note. |
| `prefers-reduced-motion` | Déjà géré globalement (`src/index.css:415`) | ✓ |

Aucun mouvement gênant n'a été relevé. Le chargement progressif ne fait ni fondu ni saut, et c'est très bien.

## Grille Nielsen (impeccable, en un seul contexte)

| # | Heuristique | Lecteur | Tryouts | Point clé |
|---|---|---|---|---|
| 1 | Visibilité de l'état | 4 | 3 | Ligne d'état du chargement exemplaire ; focus perdu après « Chercher plus » |
| 2 | Langage du joueur | 3 | 2 | « Invité » à double sens, `Kaisa` |
| 3 | Contrôle et liberté | 3 | 2 | Refusé sans annulation, grille perdue |
| 4 | Cohérence | 2 | 3 | H + P contre la fiche ; 7 contre 2 erreurs |
| 5 | Prévention des erreurs | 3 | 2 | Pas de garde sur une saisie non enregistrée |
| 6 | Reconnaître plutôt que se souvenir | 3 | 4 | Fiche des raccourcis incomplète |
| 7 | Efficacité | 4 | 2 | Raccourcis riches ; 50 arrêts de Tab dans la grille |
| 8 | Esthétique et sobriété | 3 | 3 | Fidèle à la direction A ; capitales et ancienne police encore là (lot global) |
| 9 | Récupération après erreur | 4 | 4 | Messages d'ajout et états vides précis |
| 10 | Aide | 3 | 3 | Fiche des raccourcis ; textes d'aide sous l'ajout |
| | **Total** | **32/40** | **28/40** | Bon pour le lecteur, correct pour les tryouts |

## Les 5 corrections à faire d'abord (impact × facilité)

1. **R-1, P = afficher / masquer le panneau.** C'est l'interaction que l'utilisateur a nommée, et la fiche promet le contraire de ce qui se passe. Quelques lignes dans `VideoReviewPlayer.tsx`.
2. **T-1, « Externe » au lieu de « Invité » pour le badge.** Une ligne d'i18n qui supprime l'ambiguïté sur trois écrans.
3. **R-3, erreurs auto visibles par défaut.** Un booléen : sans lui, le joueur croit avoir 2 erreurs au lieu de 7.
4. **T-3 et T-4, annulation sur Refusé et garde sur une saisie non enregistrée.** Ce sont les deux seuls endroits où un coach perd du travail ou une décision sans le vouloir.
5. **R-2, sortir le × et « + Nouveau clip » des `tablist`.** C'est le seul Critical axe, et le correctif ne déplace que le balisage.

**Corrections rapides (moins d'un jour)** : R-1, R-2, R-3, R-5, R-10, R-11, T-1, T-7, T-8, T-9.
**Structurelles** : R-4 (en-tête et filtres à 1280), T-4, T-5, T-6 (données du Back ?), R-9 (au moment du Noir).

## En main

Le lecteur donne déjà l'impression d'un outil d'analyste : la ligne annotée et les glyphes de gravité lui donnent une identité qu'aucun autre outil LoL n'a. Il se manie entièrement au clavier, et l'arrivée progressive des marqueurs est d'un calme rare. Il lui manque surtout de la place en 1280 et de la constance sur une touche (P). Les tryouts paraissent sérieux et honnêtes ; l'ajout par lien op.gg est le meilleur moment du lot. On les tiendrait volontiers en main dès que le mot « Invité » ne voudra plus dire deux choses et qu'une évaluation ne pourra plus disparaître d'un clic.

---

## Annexe : mesures brutes

- **Console** (ux-audit, porte « 0 erreur ») :
  - « React Router Future Flag Warning » ×2 : bruit du harnais, déjà connu ;
  - un 404 sur `#/record/rec-kaisa`, `#/management?tab=trials` et `#/team-space` : ressource du harnais non identifiée (pas de 5xx). ◐ Vérifier si ce 404 apparaît aussi dans l'app réelle.
- **axe-core, lecteur (FR = EN)** : `aria-required-children` critical ×2 (R-2) ; `aria-progressbar-name` serious ×1 et `color-contrast` serious ×1, tous deux dans la barre latérale, hors du lot ; `label-content-name-mismatch` serious ×12 à 13.
- **axe-core, Essais** : `heading-order` moderate ×1. **Lobby** : `heading-order` ×1 et `label-content-name-mismatch` ×5. **Stats** : `svg-img-alt` ×15 (graphiques Recharts existants, hors du lot) et `empty-table-header` ×1.
- **Détecteur impeccable** :
  - sur les sources du lot : **0 constat** (10 fichiers) ;
  - sur les URL : 21 constats (`undersized-ui-text` ×18, `low-contrast` ×2, `dark-glow` ×1), qui portent tous sur la barre latérale de l'app (anciens titres « 01 // »), hors du lot. Ils seront traités par le lot police.
- **Géométrie du lecteur** :

  | Fenêtre | Vidéo | Barre | En-tête |
  |---|---|---|---|
  | 1280×800 | 684×336 | 202 px | 132 px |
  | 1920×1080 | 1324×616 | 172 px | 84 px |
