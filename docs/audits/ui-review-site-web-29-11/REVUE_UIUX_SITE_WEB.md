# Revue UI/UX du site vitrine (asc3nd.app) et de la web app, 29/11

Revue demandée par l'utilisateur via le Chief, juste après la revue de toute l'app. Session UI/UX, 29/11/2026.
Rien n'a été modifié et rien n'a été commité.

**Angle** :
- la première impression ;
- la crédibilité ;
- l'envie de télécharger.

**Persona principale** : un joueur de soloQ Gold à Diamond qui arrive depuis un lien Discord ou un post Reddit, sur son téléphone ou sur son PC de jeu. Il se demande en 10 secondes si c'est sérieux, si c'est autorisé par Riot, et ce que ça lui apporte. Persona secondaire : un coach d'équipe amateur qui cherche à remplacer ses tableurs.

`docs/design/RECHERCHE_UIUX.md`, écrit en parallèle par une session de recherche, **n'existait pas encore** au moment de cette revue : il n'est donc pas cité.

## Comment la revue a été faite

- **Site** : `site/public` (build du 29/11 à 00:07, après le dernier changement de `site/src`), servi par `site/serve.mjs` avec les en-têtes de production (configuration `site-headers`, port 5202).
- **11 pages** : accueil, Entraînement solo, Environnement d'équipe, Conditions, Confidentialité et 404, en FR et en EN. Largeurs 375, 1280 et 1920.
- **Scripts** (`_scripts/`) :
  - `site-sweep.mjs` : captures, structure, CTA, images, vidéos, LCP / CLS, liens internes ;
  - `site-axe.mjs` : axe-core avec la CSP désactivée **pour le test seulement**, puisque la vraie CSP bloque, à raison, tout script injecté ;
  - `site-mobile.mjs` : premier écran, menu et section d'accès à 375.
- **Captures** : dans `shots/`.
- **Web app** : l'écran déconnecté (FR / EN, 375 / 1280) et les pages partagées à 375 sont déjà couverts dans `docs/audits/ui-review-app-29-11/REVUE_UIUX_APP.md` (constats A-5, A-20, A-26). Ils sont résumés ici, et les constats propres à la web app sont ajoutés. La web app connectée n'a pas pu être vue : il n'y a pas de mode maquette, et je ne me connecte pas à la production.
- **Skills** : `ux-audit`, `accessibility-inspect` (sans `npx`), `impeccable`, `web-design-guidelines` et `emil-design-eng`, comme pour les deux revues précédentes.

## Verdicts

| Surface | Verdict | En une phrase |
|---|---|---|
| **Site vitrine** | **Bonne base, mais il montre le mauvais produit.** À corriger avant toute campagne. | Le site est techniquement exemplaire : axe quasi propre, LCP < 0,25 s en local, 0 décalage, CSP stricte, conformité Riot soignée. Son texte est bon et parle au joueur. Mais **toutes ses captures montrent l'ancienne app, en anglais et dans un thème rouge**, c'est-à-dire exactement l'interface que les joueurs trouvent « IA slop ». Et le seul chemin pour obtenir l'accès est **un e-mail vers une adresse Gmail personnelle**. |
| **Web app** | **Pas prête pour le téléphone ; écran de connexion à refaire.** | Connexion générique (bouclier Lucide, hiérarchie inversée, vouvoiement, pas de choix de langue). Les pages d'équipe sont compressées plutôt que pensées pour 375 px. |

| Grille Nielsen (0 à 4) | 1 état | 2 langage | 3 contrôle | 4 cohérence | 5 prévention | 6 reconnaissance | 7 efficacité | 8 sobriété | 9 récupération | 10 aide | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Site vitrine | 3 | 3 | 3 | 2 | 3 | 4 | 2 | 3 | 3 | 4 | **30/40** |
| Web app (connexion et téléphone) | 3 | 2 | 2 | 2 | 3 | 2 | 1 | 2 | 3 | 3 | **23/40** |

---

## Ce qui est bon (à garder)

- **La technique du site est solide** :
  - LCP de 40 à 430 ms et CLS de 0 sur toutes les pages, à toutes les largeurs (en local) ;
  - les vidéos sont légères : `preload="none"`, une image d'attente, lecture à l'entrée dans l'écran (`IntersectionObserver`), et `prefers-reduced-motion` est respecté ;
  - les images sont en `loading="lazy"` avec un vrai texte alternatif descriptif, en FR et en EN ;
  - aucun débordement horizontal, aucun lien interne cassé (14 vérifiés) ;
  - en-têtes de sécurité stricts (`script-src 'self'`, `frame-ancestors 'none'`) ;
  - `hreflang`, `canonical`, `og:image` et données structurées `SoftwareApplication` sont présents.
- **L'accessibilité** : un seul constat axe sur tout le site (Low, S-12). Les titres sont hiérarchisés. Le menu mobile a `aria-expanded`, prend le focus et se ferme avec Échap.
- **Le texte parle au joueur, au tu, sans phrases vides** :
  - « Arrête de jouer en autopilot » ;
  - « Trois moments, quarante-cinq secondes » ;
  - « La semaine de l'équipe, sans tableur » ;
  - « Ta prochaine game peut déjà compter ».

  Les titres de section disent ce que fait la fonction. C'est la meilleure voix du produit, bien meilleure que celle de l'app (A-2 du rapport app).
- **La conformité Riot** : texte de non-affiliation sur chaque page, en EN et en FR ; pas d'art officiel ; une FAQ « Est-ce autorisé par Riot Games ? ».
- **La sobriété voulue par `site/DESIGN.md`** : chrome carré et plat, un seul accent, aucun dégradé ni lueur dans le chrome. Le site respecte sa propre charte, à une exception près (S-5).
- **La page 404** : bilingue, avec un retour vers l'accueil.

---

## Tous les constats, du plus grave au moins grave

Les captures sont dans `shots/`. Leurs noms suivent la forme `<page>-<largeur>.png` ; pour le téléphone, `m-<langue>-<étape>.png`.

### High

**S-1 · High · Le site montre l'ancienne app, en anglais, dans un thème rouge**
- **Reproduire** : ouvrir l'accueil FR (`fr-accueil-1920.png`), puis Entraînement solo et Environnement d'équipe.
- **Observé** :
  - la grande capture sous le titre est le tableau de bord **en anglais** (« WELCOME BACK, EXCIID », « Biggest stat changes », « Fundamentals footprint ») sur une **page française** ;
  - elle est dans un **thème rouge**, qui n'est pas le thème Or par défaut de l'app ;
  - on y voit les capitales condensées, les tuiles « gros chiffre », le radar et les pastilles.

  C'est l'interface que les joueurs décrivent comme « IA slop » (`DIRECTION.md` § 1), et elle sert de preuve principale du site. Les autres captures et vidéos (Record Hub, Labo d'erreurs, planning, stats d'équipe) ont le même âge.
- **Pourquoi c'est High** : c'est la première chose qu'on voit après le titre. Le texte promet un outil soigné, et l'image montre l'inverse. De plus, la refonte va rendre ces captures fausses.
- **Où** : `site/public/media/home-*.webp|mp4` et `demo-*.webp|mp4`, produits par `site/capture.cjs`, `site/capture-app.cjs` et `site/shots-app.cjs`.
- **Correction** : voir « À refaire entièrement » (point 1). En attendant, recapturer au moins la capture d'accueil **en FR pour la page FR** et dans le thème **Or**.

**S-2 · High · « Demander l'accès » ouvre un e-mail vers une adresse Gmail personnelle**
- **Reproduire** : accueil, cliquer sur « Demander l'accès » (en-tête ou hero). La page descend à `#acces`, puis le bouton de cette section est un `mailto:` vers une adresse Gmail personnelle, avec un message prérempli. L'adresse s'affiche aussi en clair dans la FAQ et sur les pages légales.
- **Observé** :
  - sur un téléphone sans application de messagerie configurée, ou sur un PC sans client mail, **le clic ne fait rien de visible**, et le visiteur part ;
  - le message prérempli demande au joueur d'écrire lui-même son Riot ID et son profil : c'est un formulaire sans formulaire ;
  - une adresse Gmail personnelle comme seul canal fait « projet perso », alors que tout le reste du site fait « produit » ;
  - la CSP interdit tout formulaire (`form-action 'none'`).
- **Où** : `site/public/index.html`, section `#acces` (générée depuis `site/src/pages`) ; CSP dans `site/public/_headers`.
- **Correction** : voir « À refaire entièrement » (point 2). Au minimum : une adresse de contact au nom de domaine (`acces@asc3nd.app`), affichée avec un bouton « Copier » à côté du `mailto:`.

**S-3 · High · Web app : l'écran de connexion est le plus générique de tout le produit**
Déjà relevé comme A-20 dans le rapport app ; c'est la porte d'entrée de la web app.
- **Observé** :
  - un bouclier Lucide à la place du logo « A d'éclats » ;
  - le titre « CONNEXION À ASCEND » en capitales ;
  - le bouton principal « Recevoir un code » a l'air désactivé (or terni) tant que le champ est vide, alors que « Télécharger Ascend pour Windows » est le bouton le plus vif de la carte ;
  - le texte est au vous, alors que le site est au tu ;
  - aucun choix FR / EN ;
  - aucun `h1` ni `main`.

  Captures : `docs/audits/ui-review-app-29-11/shots/web-login-fr-1280.png` et `-375.png`.
- **Où** : le composant de connexion cloud (`src/components/Cloud/`, `CloudLogin`) et `web/src/main.tsx`.
- **Correction** : voir « À refaire entièrement » (point 3).

### Medium

**S-4 · Medium · Web app sur téléphone : les pages d'équipe sont compressées, pas adaptées**
Repris de A-5 (rapport app).
- **Observé** :
  - Management › Planning prend plus d'un écran et demi avant le calendrier ;
  - le sélecteur de groupe sort du bord ;
  - les onglets sont coupés ;
  - les tableaux débordent ;
  - jusqu'à 23 cibles sur 36 font moins de 32 px.

  `WebLayout` est prêt pour le téléphone (barre du bas), ce sont les pages qui ne le sont pas. Captures : `ui-review-app-29-11/shots/web-*-375.png`.
- **Correction** : règle responsive commune dans `TeamSectionHeader` et `SectionTabs`, planning en liste par jour, tableaux qui défilent avec la 1re colonne figée, cibles de 40 px.

**S-5 · Medium · Le hero contredit la charte du site : une étiquette en mono au-dessus du titre**
- **Observé** : « Pour League of Legends · Windows 10 et 11 · bêta sur invitation » en JetBrains Mono, au-dessus du H1, sur chaque page produit. `site/DESIGN.md` dit pourtant : « no label sitting above a heading ». À 375, cette étiquette prend 2 lignes (`m-fr-1-premier-ecran.png`).
- **Correction** : mettre ces trois faits **sous** le bouton « Demander l'accès », sur une ligne en Inter, comme la section d'accès le fait déjà (« Gratuit pendant la bêta · Windows 10 et 11 »).

**S-6 · Medium · Sur téléphone, on ne voit le produit qu'au bas du premier écran**
- **Observé** : à 375, le titre en 3 lignes, le texte de 8 lignes, puis le bouton à 596 px. La première capture de l'app n'apparaît qu'à 1 460 px : dernière bande du premier écran, réduite à une vignette illisible de 335 px de large (`m-fr-1-premier-ecran.png`).
- **Correction** :
  - à 375, couper le texte du hero à 2 phrases (« Arrête de jouer en autopilot. Ascend te montre les trois moments qui t'ont coûté la game. ») ;
  - montrer tout de suite après le bouton **un recadrage** de la capture (la micro-revue, lisible en 335 px) plutôt que l'écran entier réduit.

**S-7 · Medium · Le titre principal est la phrase la plus générique du site**
- **Observé** : « Ton assistant personnel de progression. » pourrait vendre n'importe quel outil d'IA. Le reste du site a des titres précis et propres à Ascend : « Trois moments, quarante-cinq secondes », « Ta VOD, annotée ». Le produit a aussi un geste signature, la partie annotée façon échecs (`DIRECTION.md` § 2), que le site n'utilise pas.
- **Correction** : un titre qui dit le mécanisme. Par exemple « Chaque game, annotée comme une partie d'échecs. », ou « Les trois moments qui t'ont coûté la game. », avec le sous-titre actuel raccourci. À faire valider par l'utilisateur : c'est une décision de positionnement, à passer par `copywriting`.

**S-8 · Medium · Trois numéros de version pour le même produit**
- **Observé** :
  - le site propose « v1.0.0-beta.29 · 202 Mo » (`m-fr-3-acces.png`), lu en direct sur GitHub, alors que sa valeur de repli dans la page est `1.0.0-beta.28` ;
  - la web app affiche la même chose sur sa connexion ;
  - l'app installée affiche « v0.2.0-beta.107 » dans sa barre latérale.

  Un joueur qui compare croira avoir téléchargé une autre version.
- **Où** : `site/public/index.html` (`#data-release`), `web/src/useLatestRelease.ts:24` et la barre latérale de l'app.
- **Correction** : une seule numérotation (celle du tag de release), affichée dans l'app aussi.

**S-9 · Medium · Aucune preuve sociale ni visage derrière le produit**
- **Observé** : pas un chiffre (joueurs, parties revues), pas une citation de joueur ou de coach, pas de « qui fait Ascend ». La crédibilité repose sur les captures (S-1) et sur la FAQ. Pour une bêta sur invitation qui demande d'installer un enregistreur d'écran, c'est le point qui bloque le plus le téléchargement.
- **Correction** :
  - une bande « Déjà utilisé par… » avec 2 ou 3 citations **réelles** de bêta-testeurs (avec leur accord), ou un chiffre vérifiable (« 1 200 parties revues cette semaine ») ;
  - une ligne « Fait par ExCiiD, joueur et coach à La Réunion » dans la section d'accès.

  Ne rien inventer : si les citations ne sont pas encore là, ne pas faire la bande.

**S-10 · Medium · Le site et l'app vont diverger visuellement**
- **Observé** : le site garde Big Shoulders en capitales, Inter et JetBrains Mono (décision du 29/11 : « le logo et le site gardent la leur »). L'app passe à Sofia Sans en casse normale.
- **Conséquence** : après la refonte, le joueur passera d'un site en capitales condensées à une app qui n'en a plus. Les nouvelles captures (S-1) montreront une autre typographie que la page qui les entoure.
- **Correction** : décision à reposer à l'utilisateur au moment de la refonte. Ma recommandation : garder Big Shoulders pour le logo et le H1 du site seulement, et passer le reste du site (H2, texte, chiffres) en Sofia Sans, pour que le site et l'app se ressemblent. Je ne l'ajoute pas à `DECISIONS.md` : c'est à l'utilisateur de trancher.

**S-11 · Medium · Web app : impossible de choisir la langue avant de se connecter**
- **Observé** : l'écran de connexion suit la langue du navigateur (`fr` ou `en`), sans aucun sélecteur. Un joueur francophone dont le navigateur est en anglais ne peut pas lire l'écran en français avant de se connecter.
- **Correction** : un sélecteur FR / EN en haut à droite de la carte, le même que sur le site.

### Low

**S-12 · Low · Le lien « EN » s'annonce « English version »** (axe `label-content-name-mismatch`, serious, 1 nœud par page). Un utilisateur de commande vocale qui dit « clique EN » ne le trouve pas. Correction : `aria-label="EN, English version"`, ou supprimer l'`aria-label` (le `lang="en"` et le `hreflang` suffisent).

**S-13 · Low · Pages longues pour 3 boutons d'appel seulement** : l'accueil fait 7 700 px en 1280, et Entraînement solo 9 600 px. Le bouton d'en-tête reste visible (bien), mais aucun appel n'apparaît entre la 1re section et la section d'accès finale. Correction : un lien « Demander l'accès » discret en fin de chaque grande section (solo, équipe).

**S-14 · Low · « Ouvrir l'app web » n'existe que dans le pied de page**, alors que les coachs et managers en ont besoin. Correction : sur Environnement d'équipe, l'ajouter à côté de « Demander l'accès » dans le hero, en lien secondaire.

**S-15 · Low · Les pages légales sont au vous, le reste du site au tu.** C'est acceptable pour un texte juridique ; à garder tel quel, mais à écrire comme règle (voir A-2 du rapport app).

**S-16 · Low · Web app : avertissements « React Router Future Flag » dans la console** à chaque chargement. C'est sans effet pour l'utilisateur, mais cela pollue les rapports d'erreur. Correction : activer `v7_startTransition` et `v7_relativeSplatPath` dans le routeur.

**S-17 · Low · Web app : contraste insuffisant sur un texte de la carte de connexion** (axe `color-contrast` ×1) et 9 zones hors de tout repère (`region`). Correction : `main` autour de la carte, et le texte d'aide en `text-low` (4,5:1).

---

## À refaire entièrement

1. **Les captures et vidéos du site**
   - *Pourquoi* : elles montrent l'app d'avant la refonte, en anglais sur les pages FR, dans un thème rouge (S-1). Les retoucher ne sert à rien : la refonte les rendra fausses dans quelques semaines.
   - *Ce qu'elles deviennent* : une **nouvelle série capturée après le lot refonte** :
     - thème Or, compte de démonstration, **FR pour les pages FR et EN pour les pages EN** (les scripts `site/capture*.cjs` savent déjà faire deux passes) ;
     - **recadrées sur un geste** plutôt que des écrans entiers réduits : la ligne annotée de la micro-revue, la courbe de partie avec ses glyphes, la grille de planning ;
     - pour le hero, une courte vidéo de la micro-revue (« trois moments, quarante-cinq secondes ») plutôt que le tableau de bord.
   - **Ordre** : après la refonte de l'app. Ne rien recapturer avant.
2. **Le parcours « Demander l'accès »**
   - *Pourquoi* : un `mailto:` vers une Gmail personnelle est le seul chemin vers le produit. Il échoue sans bruit sur téléphone et fait « projet perso » (S-2).
   - *Ce qu'il devient* : un **vrai formulaire court** sur le site :
     - Riot ID, rôle (joueur / coach / équipe), e-mail, et « comment tu as connu Ascend » ;
     - envoyé à un Worker Cloudflare déjà présent dans le projet (`site/worker.ts`), qui écrit la demande dans Supabase ou l'envoie au Discord du staff ;
     - un message de confirmation sur la page (« Demande reçue, tu recevras ton code par e-mail ») ;
     - une adresse au nom de domaine en repli.
   - Cela demande d'ouvrir `form-action` à `'self'` dans `site/public/_headers` : à faire revoir par Cyber. Le coût doit rester dans les quotas gratuits ou Pro existants (plafond de 2 € de l'utilisateur).
3. **L'écran de connexion de la web app**
   - *Pourquoi* : c'est la première impression de la web app, et il cumule les motifs génériques (S-3, S-11).
   - *Ce qu'il devient*, en reprenant le point 6 du rapport app :
     - la même grammaire que le site : logo « A d'éclats », titre en casse normale, tu ;
     - **à gauche** une promesse avec un recadrage de la ligne annotée, **à droite** le formulaire e-mail → code ;
     - un bouton principal net, un sélecteur FR / EN ;
     - le téléchargement Windows en lien secondaire, avec la même version que l'app (S-8).

---

## Ordre dans lequel je ferais tout

1. **Tout de suite (quelques lignes)** : S-12, S-16 et S-17. Une adresse de contact au nom de domaine à la place de la Gmail (S-2, version minimale). Le hero : étiquette sous le bouton (S-5) et texte raccourci à 375 (S-6).
2. **Décisions de l'utilisateur**, à poser par le Chief en un seul message :
   - le titre principal (S-7, proposer 2 ou 3 variantes) ;
   - la police du site après la refonte (S-10) ;
   - le formulaire d'accès et son stockage (point 2 de « À refaire ») ;
   - les citations de bêta-testeurs (S-9).
3. **Le parcours d'accès** (point 2 de « À refaire ») : Back pour le Worker et le stockage, Cyber pour la CSP, Front ou Graphic pour la section.
4. **Le lot refonte de l'app** (voir le rapport app), puis **la nouvelle connexion web** (point 3) et **les pages d'équipe sur téléphone** (S-4).
5. **La nouvelle série de captures et de vidéos du site** (point 1), une fois l'app refaite, avec une seule numérotation de version partout (S-8).
6. **Les Low restants** : S-13, S-14, S-15.

## Annexe : mesures brutes

- **Performance** (local, sans limitation réseau) : LCP de 40 à 430 ms et CLS de 0,000 sur les 33 combinaisons page × largeur.
- **axe-core** (CSP désactivée pour le test, 375 et 1280, 6 pages) : 1 constat par page, `label-content-name-mismatch` sur `.lang` (S-12). La web app déconnectée est notée dans le rapport app (annexe B).
- **Console du site** : aucune erreur propre au site. Le seul message est la CSP qui bloque le script de test injecté, et c'est le comportement voulu.
- **Liens internes** : 14 sur 14 répondent 200.
- **Hauteur des pages en 1280** : accueil 7 700 px, Entraînement solo 9 600 px, Environnement d'équipe 9 070 px. Il y a 3 boutons « Demander l'accès » par page (en-tête, hero, section finale).
- **Polices du site** (accueil, 1280) : Inter 71 éléments, Big Shoulders 18, JetBrains Mono 18, et 16 éléments en capitales.
