# Revue UI/UX de la refonte v2, 30/11

C'est la quatrième revue de la session UI/UX, après le lecteur et les tryouts (29/11), toute l'app (29/11), et le site avec la web app (29/11).
Le lot v2 a été annoncé « codé partout, `npm run check` vert, 2 883 tests ».
Rien n'a été modifié dans le code de l'app et rien n'a été commité.

**Comparé à :**
- les maquettes validées `docs/design/refonte-ui/v2/` (31 PNG et le prototype) ;
- les règles R1 à R59 de `docs/design/CONCLUSION_RECHERCHE_UIUX.md` ;
- mes constats précédents A-*, S-*, R-* et T-*.

## Comment la revue a été faite

- **App de bureau** : harnais `localhost:5199`.
  - 43 routes et onglets × FR/EN × 1280 et 1920, thème Or (`_scripts/v2-sweep.mjs desktop`) ;
  - puis les 43 routes en **Noir, Marine et Forêt** en 1280 FR, et en Noir en EN (`themes`).
  - Le script mesure, comme les fois précédentes, les polices, les capitales, les cartes, les styles de boutons et le texte trop petit. **Nouveau** : un **détecteur de textes de remplacement** (`‹…›`, `{{…}}`, `undefined`, `NaN`, `null`, `Invalid Date`, clés i18n brutes).
  - axe-core tourne en 1280 FR Or.
- **Web app** : le nouveau harnais `web.html` (`WebLayout` réel), 11 routes × FR/EN × **1440 et 375** (`web`).
- **break-ui** (`_scripts/break-ui.mjs`) : données de pire cas et données vides injectées à l'exécution dans `window.api` du harnais. Rien n'est modifié dans le harnais ni dans l'app.
  - 12 écrans clés × FR/EN × {pire cas, vide}.
  - Pire cas réaliste : champions à nom interne (`MonkeyKing`, `KogMaw`, `Belveth`…), Riot ID de 16 caractères avec diacritiques ou coréen, 31/0/47, remake de 3:11, partie de 59:59, 12 847 parties, 1 284 reviews en attente, tag de 92 caractères, nom d'affichage de 31 caractères.
- **Site** : build **brouillon** du 30/11 à 00:08 (`site/public`, 2 faits `‹…›` en attente), servi avec les en-têtes de production.
  - 6 pages × 375/1280/1920 (`_scripts/site-sweep.mjs`) ;
  - le **formulaire d'accès** est testé (`_scripts/site-form.mjs`) ;
  - axe avec la CSP désactivée pour le test.
- **Recontrôle** de mes constats précédents, dans le code et dans les captures.
- **Skills** :
  - comme avant : `ux-audit`, `accessibility-inspect` (sans `npx`), `impeccable`, `web-design-guidelines`, `emil-design-eng` ;
  - nouveaux : `break-ui`, `loading-states`, `feedback-patterns`, `tufte`, `game-ui-ux` (règles HUD : ancrage, échelle, cibles) et les `critique-*` (hiérarchie, typographie, couleur, densité, affordance, cohérence de marque, composition).
- **Captures** : `shots/` (environ 270). Mesures : `_facts-desktop.json`, `_facts-themes.json`, `_facts-web.json`, `_facts-site.json`, `_break.log`.
- **Pas vu** :
  - l'app Electron réelle ;
  - le Worker du formulaire d'accès (le serveur local n'en a pas : le formulaire affiche « ne répond pas », comme prévu) ;
  - la web app connectée à de vraies données ;
  - un lecteur d'écran réel.

---

## Verdict d'ensemble

**La refonte a changé la nature de l'app. Le « IA slop » structurel a disparu.**

Sur 43 écrans en Or FR 1280 :
- **0 élément en capitales** (contre 20 à 92 par page le 29/11) ;
- **0 JetBrains Mono et 0 Inter** (contre jusqu'à 228 éléments en mono) ;
- Sofia Sans et Sofia Sans Condensed partout ;
- les titres sont en casse normale ;
- les cartes imbriquées passent de 13 à 6 au pire ;
- la barre latérale n'a plus de « 01 // » ;
- le tableau de bord suit la maquette 1 (bandeau de la dernière partie, erreurs récurrentes en tableau, mini-frises) ;
- le français est au tu (1 texte au vous restant, contre 339) ;
- les noms de champions sont corrects partout, même avec `MonkeyKing` et `Belveth` injectés ;
- les 4 thèmes fonctionnent sur toutes les routes, sans débordement ni erreur propre au thème.

C'est sérieux, dense et lisible. Le côté « tryhard » est là : grands chiffres en condensée grasse, glyphes `??` `?` `?!`, timers à la seconde.

**Ce qui empêche encore de sortir**, à corriger avant release :
- **deux textes de remplacement visibles** :
  - `{{eventTitle}}` en clair dans Management › Groupes, sur toutes les langues et tous les thèmes ;
  - « Exemple : partie inventée, en attendant une vraie capture de l'app » dans le hero du site ;
- **un identifiant interne affiché** (`no-ward-pre-obj`, en colonne « Pire moment » de l'Historique) ;
- **les dates en anglais dans l'Historique en FR** ;
- **la virgule décimale** qui change d'un bloc à l'autre sur le même écran ;
- **le tableau de l'Historique qui déborde en 1280** dès qu'un nom est long ;
- **les boutons icônes sans nom** (critical axe), déjà signalés le 29/11 et toujours là.

Rien de structurel : c'est une liste de correctifs.

| Zone | Verdict 29/11 | Verdict v2 | En une phrase |
|---|---|---|---|
| Coque (police, titres, thèmes, barre latérale) | À refaire | **Bon** | Plus de capitales ni de mono. Restent la jauge XP / niveau / série (R49) et la version tronquée. |
| Tableau de bord | À refaire | **Bon, à finir** | Proche de la maquette 1 ; décimales mixtes, tendance illisible, courbe absente sans données. |
| Mon plan, Session | À corriger | Correct | 11 et 3 cartes, plus de capitales ; la Session garde 12 styles de boutons. |
| Record Hub et lecteur | Bon | **Bon** | Plus de mono. Le constat axe restant est mineur. |
| Revue post-partie | À corriger | À corriger | Bouton dans un bouton dans la ligne annotée (erreur React et axe). |
| Historique | À corriger | **À corriger avant release** | Mini-frises réussies ; mais dates en anglais, identifiant brut et débordement en pire cas. |
| Statistiques | À restructurer | Correct | Navigation simplifiée ; décimales à aligner. |
| Labo d'erreurs | À refaire | **Bon, à finir** | Verdict d'abord (R38), glyphes ; restent les pastilles en série, les noms en anglais, et le cyan décoratif. |
| Profil | À corriger | À corriger | 12 dégradés, contraste ×3, zone défilante sans focus. |
| Paramètres | À refaire | **Bon** | Navigation par section. Reste « 4.8 MB » et quelques cartes dans des cartes. |
| Onboarding et connexion | À refaire | **Bon** | Connexion web exemplaire (FR/EN, tu, hiérarchie nette). |
| Lobby, tryouts | Bon | Bon | Les cartes gardent Big Shoulders (voulu) ; constats axe mineurs. |
| Stats collectives, Session d'équipe, fiche joueur | À corriger | Correct, **trop petit** | 103 à 174 textes de moins de 11 px. |
| Management | À corriger | **À corriger avant release** | `{{eventTitle}}` dans Groupes ; Tâches a 7 boutons sans nom. |
| Coaching | À corriger | À corriger | Le commentaire de code a disparu ; restent `MIDDLE` brut et 12 boutons sans nom (VOD). |
| Notifications | À corriger | À corriger | Clés React en double, maintenant aussi **sur toutes les pages web**. |
| Web app (1440 / 375) | Pas prête | **Correcte** | Barre du bas, planning en liste par jour ; la bulle d'annonce couvre la page sur téléphone. |
| Site vitrine | Bonne base, mauvais produit | **Bon, à finir** | Fidèle à la maquette 31 ; un texte de remplacement et 2 faits `‹…›` (attendus en brouillon). |

---

## Constats de la v2, du plus grave au moins grave

Format : **ID · gravité · zone**, puis reproduction, ce qui est observé, la capture, l'endroit dans le code et la correction.

### High (à corriger avant release)

**V-1 · High · Management › Groupes : `{{eventTitle}}` en clair**
- **Reproduire** : `#/management?tab=groups`, en FR et en EN, dans les 4 thèmes.
- **Observé** : le détecteur trouve `{{eventTitle}}` dans le texte de la page, sur 8 combinaisons sur 8.
- **Où** : `src/i18n/locales/fr.json:4569-4584` (`… « {{eventTitle}} » …`, « Réponds à {{eventTitle}} »). Ces clés sont rendues sans la variable `eventTitle`, et i18next laisse alors l'accolade telle quelle.
- **Correction** :
  - passer `eventTitle` à l'appel `t()`, avec un repli `eventTitle ?? t('planning.untitledEvent')` (« un événement ») ;
  - ajouter au `check:i18n` un test qui rend chaque clé à variables avec un objet vide et refuse `{{` dans la sortie.
  - Capture : `shots/mgmt-groups-fr-1280.png`.

**V-2 · High · Site : un texte de remplacement dans le hero**
- **Reproduire** : le site, accueil, au-dessus de la ligne annotée.
- **Observé** : « Exemple : partie inventée, en attendant une vraie capture de l'app » (FR et EN). La maquette 31 dit qu'à cet endroit vient une vraie capture. Le texte est honnête, mais c'est un échafaudage, et il dit au visiteur que la démonstration est fausse au moment même où elle doit le convaincre (R55, R58).
- **Où** : `site/src/pages` (bloc de démo du hero).
- **Correction** :
  - avant la mise en ligne, remplacer la partie inventée par **une vraie ligne annotée** issue d'une vraie partie du compte de démo ;
  - si elle n'est pas prête, garder une partie de démo **étiquetée « Partie de démonstration »**, sans « en attendant ».
  - Les 2 faits `‹…›` de la FAQ (règle Riot, mesure de FPS) sont attendus en brouillon : `build.mjs:279` bloquera la mise en ligne tant qu'ils manquent, et c'est voulu.
  - Capture : `shots/fr-accueil-1920.png`.

**V-3 · High · Historique : identifiant interne en colonne « Pire moment »**
- **Reproduire** : `#/history`.
- **Observé** : `?? no-ward-pre…` et `no-ward-pre-obj` tronqué, au lieu du libellé de l'erreur (`shots/break-worst-history-fr.png`, et aussi avec les données par défaut).
- **Où** : la colonne « Pire moment » de `src/pages/History/HistoryPage.tsx`. Elle affiche `tagSlug` quand le tag n'a pas de libellé.
- **Correction** : passer par le même résolveur de libellé que le Labo et la Revue ; repli sur « Erreur sans nom » plutôt que le slug.

**V-4 · High · Historique : dates en anglais dans l'app en français**
- **Observé** : la colonne « Quand » affiche « Nov 29 », « Nov 28 ».
- **Où** : `src/pages/History/HistoryPage.tsx:404` (`toLocaleDateString(undefined, …)`, qui prend la langue du navigateur ou du système, pas celle de l'app). Dans Electron sur un Windows en anglais, tout joueur francophone verra « Nov 29 ».
- **Correction** : `toLocaleDateString(i18n.language, …)`, ou le module de formats (`fmtDate`) proposé en A-7. Chercher les autres `toLocaleDateString(undefined` / `toLocaleString()` sans langue.

**V-5 · High · Historique : le tableau déborde en 1280 dès qu'un nom est long**
- **Reproduire** : break-ui, pire cas (« Nunu & Willump », compte « WiśniewskaKowal »).
- **Observé** : la table dépasse la fenêtre, et les colonnes « Revue » et la suivante sont coupées au bord droit. « Revue partielle » passe sur 2 lignes. En 1280, la largeur minimale de l'app, la dernière action d'une ligne devient inaccessible. Capture : `shots/break-worst-history-fr.png`.
- **Correction** : `table-fixed` avec des largeurs de colonnes, troncature du compte (`max-w`, `truncate`) et du champion, « Revue partielle » → « Partielle » dans la colonne Revue, et `overflow-x-auto` sur le conteneur en dernier recours.

**V-6 · High · Accessibilité : boutons sans nom (critical axe), toujours présents**
- **Observé** : `button-name` critical sur Coaching › VOD ×12, Management › Tâches ×7 (plus `label` ×1), Coaching › Joueurs ×4, Groupes ×2, Paramètres ×1 et Rapports ×1. Labo d'erreurs : `aria-allowed-attr` critical ×5 (nouveau).
- **Où** : les boutons icônes de ces onglets ; dans le Labo, un `aria-pressed` ou `aria-selected` posé sur un rôle qui ne l'accepte pas, sur les pastilles de filtre.
- **Correction** : `aria-label` sur chaque bouton icône ; pour les filtres du Labo, `role="radio"` avec `aria-checked`, ou des boutons avec `aria-pressed` sans autre rôle. C'était A-18 dans le rapport du 29/11.

### Medium

**V-7 · Medium · Nombres : virgule et point sur le même écran**
- **Observé** :
  - Tableau de bord : « 7,4 » dans le bandeau, mais « 0.7 », « 1.1 », « 1.2 » dans les erreurs récurrentes, et « 1.1 → 0.7 » dans Progrès ;
  - Labo : « 1.0 par partie », « 0.3 » ;
  - Paramètres : « 4.8 MB » (on attend « 4,8 Mo » en français).

  La maquette 1 écrit « 0,7 » et « 1,1 ».
- **Où** : 99 appels `.toFixed(` restent dans `src/pages` et `src/components`. Le bandeau utilise déjà `formatIndicator`, et c'est pour cela qu'il est juste.
- **Correction** : remplacer chaque `.toFixed` affiché par le formateur `Intl` de l'app, et les unités par i18n (Mo / MB). Ajouter une règle lint sur `.toFixed(` dans le JSX. C'est A-7 du 29/11, corrigé en partie.

**V-8 · Medium · Revue : un bouton dans un bouton dans la ligne annotée**
- **Observé** : erreur React `validateDOMNesting: <button> cannot appear as a descendant of <button>` sur `#/review` (FR et EN, 4 thèmes). axe : `nested-interactive` ×3. Un clic sur l'action interne déclenche aussi la ligne, et un lecteur d'écran n'annonce qu'un seul bouton.
- **Où** : le composant de ligne annotée (`Annota…` dans la pile : `src/components/` ou la Revue), où une ligne cliquable contient le bouton « Clip » ou le bouton de gravité.
- **Correction** : la ligne devient un conteneur avec un bouton principal étiré (`::after inset-0`) ; les actions internes sont des boutons frères, posés au-dessus (`relative z-10`).

**V-9 · Medium · Notifications : clés React en double, maintenant sur toutes les pages web**
- **Observé** : « Encountered two children with the same key » sur `#/bubbles`, et désormais **sur les 11 pages de la web app**, à 1440 comme à 375, en FR comme en EN.
- **Où** : `AnnouncementBubbleStack`, ou la liste de la barre du bas de `WebLayout`.
- **Correction** : comme A-23, clé = identifiant.

**V-10 · Medium · Web app sur téléphone : l'annonce épinglée s'ouvre par-dessus la page**
- **Observé** : sur `management?tab=planning` à 375, la carte d'annonce « Bootcamp samedi » couvre la moitié haute du planning, avec le texte complet de l'annonce, avant toute action (`shots/w-mgmt-planning-fr-375.png`). Elle masque la semaine et les créneaux.
- **Correction** : sur téléphone, ouvrir l'annonce en feuille du bas après un toucher seulement. Ne rien ouvrir tout seul.

**V-11 · Medium · Tableau de bord : la tendance des erreurs récurrentes est illisible**
- **Observé** : la colonne « Tendance » trace une dent de scie serrée (`WWWW`) qui ne dit pas si ça monte ou si ça baisse. Seul le mot « en baisse » ou « stable » à côté porte l'information. La maquette 1 montre une ligne lissée descendante ou montante.
- **Lecture tufte** : chartjunk ; la donnée par partie (0 ou 1) ne se trace pas brute.
- **Correction** : tracer la **moyenne glissante sur 5 parties** (ou par semaine), sur 60 px, avec un point à la dernière valeur. Masquer la sparkline sous 8 parties (R37 : petits échantillons).

**V-12 · Medium · Tableau de bord : sans analyse, la courbe et les moments disparaissent sans un mot**
- **Observé** : dans le harnais, le bandeau de la dernière partie n'affiche ni la courbe de gold ni les 3 moments de la maquette 1. Seuls restent le K/D/A et 3 chiffres.
- **Où** : `src/pages/Dashboard/DashboardPage.tsx:644-670`. `GoldCurve` n'est rendu que si `useMomentRows` renvoie un `block`.
- **Pourquoi c'est Medium** : c'est l'objet signature (R3, R21), et son absence n'est pas expliquée.
- **Correction** :
  - sans `block` : la ligne d'état du lecteur (« Analyse en cours… » ou « Pas de timeline pour cette partie »), avec un squelette de la courbe de même forme (R17, `loading-states`) ;
  - côté harnais, donner un `localId` à la dernière partie pour que la courbe soit testée.

**V-13 · Medium · Labo d'erreurs : une soupe de pastilles, et du cyan décoratif**
- **Observé** :
  - trois rangées de filtres en pastilles : 5 catégories, 5 tiers avec des « ••• », et 3 tris ;
  - la catégorie « Mécaniques & laning » est en **cyan saturé**, avec sa barre pleine, dans **tous les thèmes** (Noir compris) ;
  - « Quand elle arrive » reste une rangée de 3 tuiles ;
  - les noms d'erreurs restent en anglais au milieu du français (« CS deficit at 10 min », « Died before a lost objective »).

  Captures : `shots/mistake-lab-fr-1280.png`, `-noir.png`.
- **Règles** : R28 (pas de soupe de pastilles), R7 (couleur saturée = sens), A-15.
- **Correction** :
  - les filtres en **une barre** de menus déroulants (catégorie, tier, tri), comme la maquette 2 ;
  - la catégorie en texte neutre ;
  - « Quand elle arrive » en une ligne de 3 valeurs alignées ;
  - les libellés de tags traduits par Engine, sauf le jargon listé.

**V-14 · Medium · Barre latérale : niveau, XP et série toujours au premier plan**
- **Observé** : « Niveau 10 · 225/351 XP », une jauge et « 4 jours de série » en bas de la barre latérale, sur chaque écran et dans chaque thème. La maquette 1 ne garde que le nom, le rang et le rôle (« ExCiiD · Emerald II · mid »).
- **Règles** : R49 (pas de faux XP, le seul rang est le vrai) et R48 (série discrète, hebdomadaire). C'est la dernière trace de gamification « jeu mobile » sur l'écran principal.
- **Où** : `src/components/Layout/Sidebar.tsx:71-72` et `255-256`.
- **Correction** : remplacer par le rang réel et le rôle ; la série passe sur Mon plan, en hebdomadaire. Le niveau et l'XP sortent, ou partent dans Profil. **Décision utilisateur** (la gamification avait été voulue) : la poser par le Chief.

**V-15 · Medium · Texte trop petit sur les pages d'équipe**
- **Observé** : 174 textes de moins de 11 px sur Stats Flex, 103 sur la fiche joueur, 92 dans le Draft, 82 dans le Scouting, 49 dans le Planning. R15 fixe un plancher absolu de 12 px.
- **Correction** : `text-[10px]` → `text-xs` (12 px) dans ces tableaux, avec une règle lint ; densité gagnée en réduisant le padding des lignes plutôt que la taille.

**V-16 · Medium · `MIDDLE` brut dans Coaching › Joueurs**
- **Observé** : le rôle Riot brut, avec les données par défaut comme en pire cas (`_break.log`, coach-players).
- **Où** : le dossier joueur de Coaching. C'était A-9 ; la correction n'a été faite que pour la fiche de session.
- **Correction** : passer par la table de rôles commune.

**V-17 · Medium · La bulle « Session lancée automatiquement » couvre toujours le contenu**
- **Observé** : en bas à gauche, par-dessus l'Historique et le Tableau de bord en 1280 (`shots/break-worst-history-fr.png`). C'était A-24 et R-6.
- **Correction** : la réduire en pastille dans la barre latérale après 8 s.

**V-18 · Medium · Profil : 12 dégradés, contraste insuffisant, zone défilante non focalisable**
- **Observé** : 12 éléments à dégradé (R25), `color-contrast` ×3, `scrollable-region-focusable`.
- **Correction** : retirer les dégradés (titres de rareté, halo), corriger les contrastes, et rendre la liste des titres pleine hauteur (A-14).

### Low

**V-19 · Low · Version tronquée dans la barre latérale** (« v0.2.0-beta.1… »), et toujours **deux numérotations** : 0.2.0-beta.107 dans l'app, 1.0.0-beta.29 sur le site et sur la connexion web (A-26, S-8). Correction : une seule numérotation, affichée en entier dans À propos et en court dans la barre latérale.

**V-20 · Low · Deux promesses différentes sur deux portes d'entrée** : le site dit « Les trois moments qui t'ont coûté la game. », la connexion web dit « Ce qui t'a coûté la partie, coup par coup. ». « Coup » est du vocabulaire d'échecs, que la recherche (§ 7, ajout 14) écarte au profit de « game ». Correction : reprendre le titre du site sur la connexion.

**V-21 · Low · Site : la description du message du formulaire s'affiche comme une erreur.** À l'envoi d'un formulaire vide, la liste des messages visibles inclut « 1 000 caractères au plus. » pour un champ facultatif vide. ◐ C'est peut-être l'aide permanente du champ et non une erreur, à vérifier à l'œil (`shots/site-form-vide-1280.png`). Le reste de la validation est exemplaire : erreurs sous chaque champ, focus sur le premier champ en erreur, `aria-invalid`, bouton « Envoi… ».

**V-22 · Low · Site : `_redirects` n'est pas appliqué par `serve.mjs`** (les anciennes pages `/entrainement-solo` répondent 404 en local). En production, Cloudflare applique `_redirects`, à vérifier une fois avec la configuration `site-cloudflare`. Les liens partagés vers les anciennes pages en dépendent.

**V-23 · Low · « Ascend EsportPropriétaire »** : le badge de rôle est collé au nom du groupe dans le sélecteur (web à 375 et desktop). Correction : un espace, ou un `gap` dans le bouton.

**V-24 · Low · Connexion et onboarding dans le harnais : `main` imbriqué** (`landmark-no-duplicate-main`). ◐ Cela vient sans doute du harnais, qui monte ces écrans dans `AppLayout`. À vérifier dans l'app réelle.

**V-25 · Low · Constats Low anciens toujours ouverts** :
- R-7 et R-8 (mode clip) ;
- A-27 (`heading-order` sur 16 pages) ;
- A-28 (« Missing Description », Revue externe) ;
- A-33 (`label-content-name-mismatch` dans le Lobby ×5, la fiche joueur ×2, le Draft ×20) ;
- `aria-prohibited-attr` ×35 dans la grille du Planning ;
- `svg-img-alt` ×15 (camemberts des Stats collectives et du Scouting, qui gardent leurs donuts, contre R36).

---

## État des constats précédents

| Constat | État |
|---|---|
| **A-1** commentaire de code dans le Draft | ✓ corrigé |
| **A-2** tu / vous | ✓ corrigé (1 texte au vous restant, contre 339) |
| **A-3** noms de champions internes | ✓ corrigé, même en pire cas |
| **A-4** grammaire « slop » (capitales, mono, cartes, tuiles) | ✓ corrigé pour l'essentiel ; restent les tuiles du Labo et du Profil (V-13, V-18) |
| **A-5** pages d'équipe sur téléphone | ✓ en grande partie (barre du bas, planning en liste) ; reste V-10 |
| **A-6** Statistiques, 3 niveaux d'onglets | ✓ corrigé |
| **A-7** formats de nombres et de dates | ◐ partiel (V-4, V-7) |
| **A-8** anglais codé en dur dans l'Historique | ✓ « JGL seulement » corrigé ; dates : V-4 |
| **A-9** enums bruts | ✗ `MIDDLE` reste (V-16) ; `PlayerTimelineBlocks.tsx:363` affiche toujours `e.subType` brut (`HEXTECH_DRAGON`), même correctif |
| **A-10** tableau de bord | ✓ refait selon la maquette ; V-11 et V-12 |
| **A-11** Session, 7 boutons | ◐ 12 styles de boutons mesurés |
| **A-12** Revue sans vidéo | ✓ ; nouveau V-8 |
| **A-13** Paramètres | ✓ refait ; « 4.8 MB » (V-7) |
| **A-14** Profil | ✗ (V-18) |
| **A-15** Labo, anglais et glyphes | ◐ glyphes ✓, anglais ✗ (V-13) |
| **A-16** Coaching › Joueurs | ◐ ; V-6, V-16 |
| **A-17** Planning, deux titres | ✓ |
| **A-18** boutons sans nom | ✗ (V-6) |
| **A-19** Stats collectives | ◐ texte trop petit (V-15), camemberts (V-25) |
| **A-20** connexion et onboarding | ✓ exemplaire |
| **A-21** mélange FR / EN | ◐ tags du Labo (V-13), « MB » (V-7) |
| **A-22** texte de 10 px | ✗ sur les pages d'équipe (V-15) |
| **A-23** clés en double | ✗, et étendu au web (V-9) |
| **A-24** bulle de session auto | ✗ (V-17) |
| **A-25** kickers « 01 // » | ✓ |
| **A-26** deux numéros de version | ✗ (V-19) |
| **S-1** captures de l'ancienne app sur le site | ✓ remplacées par une ligne annotée en HTML ; texte de remplacement (V-2) |
| **S-2** mailto vers une Gmail | ✓ vrai formulaire (Worker non vérifié en local) |
| **S-3** connexion web générique | ✓ |
| **S-5** étiquette au-dessus du titre | ✓ |
| **S-7** titre générique | ✓ « Les trois moments qui t'ont coûté la game. » |
| **S-11** langue avant connexion | ✓ FR / EN sur la connexion |
| **S-12** lien EN | ✓ axe propre |
| **R-*** et **T-*** (lecteur, tryouts) | ✓ comme au 29/11 ; R-7 et R-8 Low ouverts |

---

## À corriger avant release

1. **V-1** `{{eventTitle}}` (et le test i18n qui l'empêchera de revenir).
2. **V-2** le texte de remplacement du hero du site, et les 2 faits `‹…›`. La mise en ligne est déjà bloquée tant qu'ils manquent.
3. **V-3** l'identifiant brut dans l'Historique.
4. **V-4** les dates de l'Historique dans la langue de l'app.
5. **V-5** le débordement de l'Historique en 1280.
6. **V-6** les boutons sans nom et `aria-allowed-attr` (les critical axe).
7. **V-7** les décimales et unités au format français sur le Tableau de bord, le Labo et les Paramètres (les écrans que voit tout joueur).
8. **V-8** le bouton dans un bouton de la Revue (erreur React).
9. **V-9** les clés React en double (toute la web app).

Peuvent suivre en 1.0.x : V-10 à V-18, en commençant par V-12 (courbe absente sans analyse) et V-14 (XP et niveau, sur décision de l'utilisateur), puis les Low.

## Annexe : mesures brutes

- **Console** (232 chargements desktop, thèmes et web) :
  - `validateDOMNesting` (Revue) ;
  - clés React en double (notifications, toutes les pages web) ;
  - « Missing Description » (Revue externe) ;
  - 403 sur l'API GitHub (connexion web et compte : limite de débit de l'API non authentifiée pendant mes tests ; le site et la web app gardent la version de repli, donc rien de cassé pour l'utilisateur) ;
  - aucun plantage ni limite d'erreur ;
  - aucun débordement de document, à aucune largeur et dans aucun thème.
- **Polices** (Or FR 1280, 43 écrans) : Sofia Sans de 5 à 422 éléments par page, Sofia Sans Condensed de 1 à 19, Big Shoulders seulement sur le logo et les cartes du Lobby ; Inter 0, JetBrains Mono 0, capitales 0.
- **break-ui**, données vides : aucun écran cassé ; chaque liste a son état vide. Pire cas : V-3, V-5, V-16 ; « 12847 » sans espace des milliers sur le Tableau de bord (rattaché à V-7).
- **Site** (brouillon) : LCP de 44 à 360 ms, CLS de 0, 14 liens internes sur 14 en 200 ; Sofia Sans 94, condensée 4, Big Shoulders 4 (logo) ; formulaire avec validation par champ et état « Envoi… ».
