# Rapport de recherche UI/UX — Refonte visuelle complète d’Ascend

> [!NOTE]
> **Objet :** Socle de recherche UI/UX sourcé pour guider la refonte intégrale d’**Ascend** (application desktop Electron, web app PWA et site vitrine).  
> **Cible produit :** Joueurs *League of Legends* compétitifs (« tryhards » qui veulent grimper) et staffs/équipes (coachs, scrims, scouting, tryouts).  
> **Problème actuel :** L’interface est perçue comme du « AI slop » (générique, formatée, sans âme).  
> **Direction envisagée :** *Annotated game* (glyphes d’annotation d’échecs `??`, `?`, `?!`, `·`), typographie **Sofia Sans**, thèmes sombres (`gold`, `black/gray`, `navy`, `forest`).

---

## Méthodologie et légende des règles

Pour chaque axe de recherche, ce rapport distingue les **constats** (ce que la recherche et le terrain démontrent) puis formule des **règles concrètes pour Ascend**. Chaque règle comporte trois indicateurs :

| Indicateur | Valeurs possibles | Signification |
| :--- | :--- | :--- |
| **Niveau de preuve** | `Recherche` | Étude empirique publiée, article revu par les pairs ou protocole mesuré (NN/g, Baymard, Stanford, HCI). |
| | `Pratique forte` | Consensus industriel documenté sur des design systems ou outils de référence (Linear, Material, WCAG/APCA, design engineering). |
| | `Opinion` | Analyse terrain, retour d’expérience ou synthèse experte sans étude empirique directe (**non sourcé académiquement**). |
| **Fit Tryhard** | `Convient` | Renforce la crédibilité compétitive et le sentiment de maîtrise. |
| | `Nuance` | Utile si dosé avec retenue ; peut nuire si sur-joué. |
| | `Risque d'aliénation` | Peut faire fuir les joueurs sérieux (perçu comme trop « corporate », trop enfantin ou trop gadget). |

---

## 1. Attention : ce qui attire et guide l’œil dans une interface

### Constats

1. **Le jugement esthétique se joue en 50 millisecondes.** L’étude de référence de Lindgaard et al. (2006) montre que les utilisateurs forment un avis esthétique stable en **50 ms** (plus vite qu’un clignement d’œil), et que ce jugement instantané est fortement corrélé ($r \approx 0,90$) avec l’évaluation finale après observation libre. Avant même de lire un seul chiffre de KDA ou un timeline de replay, le joueur a déjà classé Ascend comme « outil sérieux » ou « truc générique ».
2. **Ce qui est beau est perçu comme plus utilisable (Effet esthétique-utilisabilité).** Mis en évidence par Kurosu & Kashimura (1995) puis répliqué par Tractinsky et al. (2000) et synthétisé par Nielsen Norman Group (NN/g), cet effet montre qu’une interface soignée déclenche un halo positif : les utilisateurs la trouvent plus fiable, plus simple et pardonnent davantage les petites frictions techniques. Attention toutefois : NN/g rappelle que cet effet masque les défauts mineurs mais **ne sauve jamais** un workflow cassé.
3. **Faible complexité visuelle + familiarité structurelle = meilleure première impression.** Tuch et al. (2012) ont démontré que deux variables dominent le jugement immédiat : la **complexité visuelle** (quantité d’éléments en concurrence) et la **prototypicalité** (ressemblance avec les codes mentaux attendus du domaine). Une interface surchargée mais originale perd face à une interface lisible et immédiatement reconnaissable.
4. **Les attributs pré-attentifs guident l’œil en moins de 250 ms.** Les travaux de Colin Ware (*Information Visualization*) et leur adaptation aux tableaux de bord par Stephen Few et NN/g montrent que le cerveau détecte automatiquement, avant toute lecture consciente, un petit nombre de propriétés visuelles : **position**, **taille/longueur**, **teinte (couleur)**, **contraste/luminosité**, **forme** et **mouvement**. Mais cet effet s’effondre dès que tout brille ou que trop d’éléments réclament l’attention en même temps.
5. **Le mouvement capture l’attention de force.** Dans le champ visuel périphérique, tout mouvement déclenche un réflexe d’orientation involontaire. Utile pour signaler un changement d’état réel (enregistrement démarré, nouvelle erreur détectée), catastrophique s’il s’agit d’animations décoratives en boucle.

### Règles concrètes pour Ascend

- **Règle 1.1 — Un seul point focal dominant par écran (règle du « 1-2-3 » visuel).**  
  Sur chaque vue d’Ascend, définir explicitement ce que l’œil doit voir en #1 (ex. : la frise vidéo avec les glyphes `??` dans la review ; l’objectif de session actif sur le dashboard), en #2 (le détail de l’erreur ou les métriques de la partie), et en #3 (les actions secondaires). Supprimer tout badge, glow ou bannière qui rivalise avec le niveau #1.  
  - **Preuve :** `Recherche` — [Tuch et al., 2012 (DOI)](https://doi.org/10.1016/j.ijhcs.2012.06.003) ; [NN/g — Visual Hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/).  
  - **Fit Tryhard :** `Convient` — Les joueurs compétitifs scannent vite (habitude de la minimap et du Tab scoreboard) ; ils détestent chercher où regarder.

- **Règle 1.2 — Réserver la couleur vive exclusivement au signal analytique (sévérité et delta).**  
  Dans une review ou un tableau de bord, garder 85–90 % de l’interface neutre (surfaces sombres, gris calibrés) pour que les glyphes de sévérité (`??` rouge/corail, `?` ambre, `?!` jaune/or doux, `·` neutre) et les écarts de performance (win/loss, delta CS/or) sautent aux yeux de façon pré-attentive sans effort de lecture.  
  - **Preuve :** `Recherche` — Colin Ware (*Information Visualization*, 2020) ; [NN/g — Preattentive Attributes in Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/).  
  - **Fit Tryhard :** `Convient` — Exactement la logique d’un HUD tactique : le calme visuel rend l’alerte immédiatement lisible.

- **Règle 1.3 — Exploiter le double encodage (forme + couleur) sur les glyphes `??`, `?`, `?!`, `·`.**  
  Ne jamais coder la sévérité uniquement par la couleur (problème pour les daltoniens et ambiguïté en vision périphérique). Associer systématiquement un glyphe typographique distinct (`??`, `?`, `?!`, `·`), un niveau de contraste différent et, sur la timeline vidéo, une hauteur de marqueur proportionnelle à la gravité.  
  - **Preuve :** `Recherche` — [W3C WCAG 2.2 (Use of Color)](https://www.w3.org/TR/WCAG22/) ; [NN/g — Preattentive Attributes in Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/).  
  - **Fit Tryhard :** `Convient` — Permet de repérer instantanément les 2 blunders critiques d’une game de 35 minutes sur la timeline.

- **Règle 1.4 — Zéro animation ambiante en boucle sur les écrans d’analyse.**  
  Aucun gradient qui pulse, aucune carte qui flotte, aucun shimmer décoratif au repos. Le mouvement est réservé aux transitions d’état déclenchées par l’utilisateur ou à un indicateur discret d’enregistrement en cours (`REC`).  
  - **Preuve :** `Recherche` — Colin Ware (détection périphérique du mouvement) ; `Pratique forte` — [Emil Kowalski — Great Animations](https://emilkowal.ski/ui/great-animations).  
  - **Fit Tryhard :** `Convient` — Une interface qui gigote en arrière-plan fatigue pendant une session de VOD review de 45 minutes.

- **Règle 1.5 — Soigner la toute première vue post-lancement pour le verdict des 50 ms.**  
  La structure de la fenêtre Electron à l’ouverture (sidebar stable, alignement strict au pixel, contraste maîtrisé, densité équilibrée) doit immédiatement projeter « instrument de précision » plutôt que « dashboard web générique ».  
  - **Preuve :** `Recherche` — [Lindgaard et al., 2006 (DOI)](https://doi.org/10.1080/01449290500330448) ; [Kurosu & Kashimura, 1995 (DOI)](https://doi.org/10.1145/223355.223680) ; [Tractinsky et al., 2000 (DOI)](https://doi.org/10.1016/S0953-5438(00)00031-X) ; [NN/g — Aesthetic-Usability Effect](https://www.nngroup.com/articles/aesthetic-usability-effect/).  
  - **Fit Tryhard :** `Convient` — Les joueurs jugent en une fraction de seconde si un logiciel mérite de tourner en arrière-plan pendant leurs ranked.

---

## 2. Rétention : ce qui fait rester et revenir les utilisateurs

### Constats

1. **La motivation durable repose sur la compétence et l’autonomie, pas la culpabilisation.** Selon la théorie de l’autodétermination (*Self-Determination Theory*, Ryan & Deci, 2000), la motivation intrinsèque tient sur trois piliers : **Compétence** (sentir qu’on progresse réellement), **Autonomie** (choisir ses objectifs sans contrainte artificielle) et **Appartenance** (lien sain avec son équipe/coach). Les *dark patterns* de gamification (streaks punitifs, notifications culpabilisantes type « Tu as cassé ta série ! ») détruisent l’autonomie et provoquent du rejet à moyen terme.
2. **La vitesse perçue conditionne le « flow » et le retour quotidien.** Les seuils classiques de Jakob Nielsen (NN/g) et le *Doherty Threshold* (Doherty & Thadani, IBM 1982) établissent trois repères clés :
   - **< 100 ms** : sensation de réponse instantanée (manipulation directe).
   - **< 400 ms** (Doherty) : maintien de l’attention et de la productivité dans le flux.
   - **> 1 s** : rupture du fil de pensée ; **> 10 s** : l’utilisateur quitte l’écran mentalement.
3. **La progression visible accélère l’effort (Goal-Gradient & Endowed Progress).** Kivetz, Urminsky & Zheng (2006) ont prouvé que plus une personne se sent proche d’un objectif mesurable, plus elle accélère ses efforts. Nunes & Drèze (2006) ont montré (*Endowed Progress Effect*) qu’afficher une première étape déjà accomplie (ex. : compte Riot relié + première game détectée = 1/3 du diagnostic initial prêt) augmente nettement le taux de complétion.
4. **Les états vides (*empty states*) décident de l’abandon au jour 1.** NN/g souligne que dans les applications complexes dépendant de données utilisateur (exactement le cas d’Ascend avant la première game enregistrée), un écran vide mal conçu ressemble à un bug ou à un mur infranchissable. Un bon état vide explique *pourquoi* c’est vide, montre *à quoi cela ressemblera* (aperçu réaliste ou replay démo), et propose *une action unique* pour lancer la boucle.
5. **La boucle d’amélioration des échecs est un modèle directement transposable à LoL.** Ce qui rend Lichess et Chess.com addictifs sans être toxiques, c’est la brièveté de la boucle post-partie : *Partie terminée → Résumé des 3 moments clés (`??`) → Compréhension immédiate → Objectif pour la partie suivante*.

```mermaid
flowchart LR
    A["Fin de partie LoL (Auto-capture silencieuse)"] --> B["Synthèse post-game en < 30s (Top 3 moments ??)"]
    B --> C["Micro-review ciblée (Clip + annotation)"]
    C --> D["Mise à jour du Plan d'amélioration (1 focus actif)"]
    D --> E["Rappel discret avant la partie suivante"]
    E --> A
```

### Règles concrètes pour Ascend

- **Règle 2.1 — Concevoir une boucle post-game « 90 secondes chrono ».**  
  Après une ranked, un joueur tryhard enchaîne souvent sa file ou veut souffler 2 minutes. Dès la fin de partie, présenter une vue synthétique ultra-rapide : résultat + état de l’objectif de session + les **3 pires moments (`??`)** cliquables directement au bon timestamp vidéo. La review profonde reste accessible en un clic, jamais imposée.  
  - **Preuve :** `Pratique forte` — Modèle *Key Moments* / *Learn from my mistakes* ([Chess.com](https://www.chess.com/), [Lichess](https://lichess.org/)) ; `Recherche` — [NN/g — Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/).  
  - **Fit Tryhard :** `Convient` — C’est le levier #1 de rétention : zéro friction entre jouer et s’améliorer.

- **Règle 2.2 — Vitesse perçue sous 100 ms sur toute interaction locale + scrubbing vidéo instantané.**  
  Navigation entre onglets, filtres de match, saut d’un glyphe `??` au suivant au clavier, ouverture d’un menu : tout doit réagir en **< 100 ms** (optimistic UI, préchargement local des métadonnées et vignettes de la timeline). Pour l’analyse post-game qui prend plusieurs secondes, afficher des étapes concrètes (« Lecture timeline → Détection erreurs → Prêt ») plutôt qu’un spinner muet.  
  - **Preuve :** `Recherche` — [NN/g — Response Times: The 3 Important Limits](https://www.nngroup.com/articles/response-times-3-important-limits/) ; [Laws of UX — Doherty Threshold](https://lawsofux.com/doherty-threshold/).  
  - **Fit Tryhard :** `Convient` — Les joueurs LoL sont allergiques aux apps lourdes (traumatisme Overwolf et client Riot lent). La rapidité *est* une preuve de sérieux.

- **Règle 2.3 — Des séries (« streaks ») de discipline hebdomadaire, jamais de culpabilisation quotidienne.**  
  Remplacer le streak quotidien punitif (qui incite à spammer des games en tilt) par des **objectifs de bloc/session** (ex. : « Bloc de 3 games avec review », « 3 sessions disciplinées cette semaine ») et un suivi de **réduction d’une erreur récurrente** (ex. : « Morts gank pré-6 min : 1,8 → 0,9 / game sur 15 games »). Aucun rappel culpabilisant, aucune mascotte triste.  
  - **Preuve :** `Recherche` — [Ryan & Deci, 2000 — Self-Determination Theory (DOI)](https://doi.org/10.1037/0003-066X.55.1.68) ; [Kivetz et al., 2006 — Goal-Gradient (DOI)](https://doi.org/10.1509/jmkr.43.1.39).  
  - **Fit Tryhard :** `Convient` — Valorise la qualité de l’entraînement (qualité > volume), ce que les coachs et joueurs haut elo respectent profondément. *(Un streak quotidien style Duolingo serait en `Risque d'aliénation`.)*

- **Règle 2.4 — Des états vides actifs avec une partie « démo annotée » explorable immédiatement.**  
  À la première ouverture, avant même qu’une partie du joueur ne soit enregistrée, proposer dans le replay viewer une vraie partie LoL pré-annotée (cliquable, avec glyphes `??` `?` `?!` et timeline) + un bandeau discret montrant que l’auto-enregistrement est armé et prêt. Appliquer l’*Endowed Progress Effect* : afficher dès la connexion du compte Riot que les 2 premières étapes du profil sont déjà cochées.  
  - **Preuve :** `Recherche` — [NN/g — Designing Empty States](https://www.nngroup.com/articles/empty-states/) ; [Nunes & Drèze, 2006 — Endowed Progress (DOI)](https://doi.org/10.1086/500480) ; [NN/g — Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/).  
  - **Fit Tryhard :** `Convient` — Permet de tester la valeur de l’outil en 30 secondes sans subir un tutoriel forcé de 8 pop-ups.

- **Règle 2.5 — Onboarding « par l’action », zéro visite guidée forcée.**  
  Bannir les carrousels marketing et les chaînes de 10 tooltips modaux (« Suivant → Suivant »). Un joueur compétitif ferme ces pop-ups par réflexe. Guider uniquement par 3 étapes visibles et non bloquantes dans la barre latérale ou l’état vide (1. Lier Riot ID, 2. Vérifier le dossier/capture auto, 3. Choisir 1 axe de travail).  
  - **Preuve :** `Recherche` — [NN/g — Mobile App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/).  
  - **Fit Tryhard :** `Convient` — Respecte l’intelligence et l’autonomie du joueur.

---

## 3. Appréciation (« Liking ») : ce qui fait aimer une application

### Constats

1. **Le « delight » de surface ne compense jamais le « deep delight ».** NN/g distingue deux niveaux de plaisir utilisateur : le *surface delight* (animations sympas, illustrations, sons) et le *deep delight* (l’outil fonctionne exactement comme attendu, anticipe les besoins, ne bugge jamais, fait gagner du temps). Le plaisir de surface sans solidité fonctionnelle agace vite ; combiné à une exécution irréprochable, il crée l’attachement émotionnel.
2. **Les détails invisibles s’additionnent (« unseen details compound »).** Les écrits de design engineering de Rauno Freiberg (*Invisible Details of Interaction Design*) et d’Emil Kowalski (*Great Animations*, *7 Practical Animation Tips*) démontrent que ce qui fait « aimer » un logiciel sans toujours savoir pourquoi vient d’une somme de micro-justesses :
   - **Boutons réactifs** (micro-échelle `scale(0.97)` sur `:active` en 120–160 ms).
   - **Courbes d’accélération sur mesure** (`ease-out` nerveux, jamais `ease-in` qui paraît mou, jamais les courbes CSS par défaut trop faibles).
   - **Animations courtes (< 250–300 ms) et interruptibles** (transitions CSS ou springs, pas de keyframes qui redémarrent de zéro).
   - **Zéro animation sur les raccourcis clavier fréquents** (comme Raycast : ce qu’on déclenche 100 fois par jour doit être instantané).
   - **Popovers qui s’ouvrent depuis leur bouton déclencheur** (`transform-origin` calibré), jamais en partant de `scale(0)` mais de `scale(0.95)` + `opacity: 0`.
   - **Tooltips intelligents** : léger délai au premier survol, puis ouverture instantanée sans délai en glissant vers les icônes voisines.
3. **La typographie porte la personnalité et la lisibilité des chiffres.** Le choix de **Sofia Sans** est techniquement très pertinent : dessinée par Botio Nikoltchev et Ani Petrova (Lettersoup) pour la signalétique municipale de Sofia, c’est une **superfamille variable à 4 chasses** (*Normal*, *SemiCondensed*, *Condensed*, *ExtraCondensed*) dotée d’une grande hauteur d’x (très lisible en petite taille) et de **chiffres tabulaires intégrés** (`tabular-nums`). Elle évite la froideur générique d’Inter tout en étant conçue pour la densité.
4. **Le son UI subtil renforce le lien tactile — s’il est rare et désactivable.** Les recommandations de Material Design et d’Apple HIG convergent : le son UI doit rester court (< 150–200 ms), discret, harmonisé en famille acoustique, réservé aux événements à forte valeur (ex. : fin d’analyse, validation d’un objectif, changement de moment clé en review, comme le clic mat des pièces sur Lichess/Chess.com), **jamais** sur chaque survol ou clic banal, et toujours désactivable en un clic.

### Règles concrètes pour Ascend

- **Règle 3.1 — Appliquer la « matrice de fréquence » aux animations d’Ascend.**  
  - Actions clavier répétées 100×/jour (saut de clip `J/K/L`, navigation entre glyphes `N/P`, palette de commande `Ctrl+K`) : **0 ms, aucune animation**.  
  - Survols de lignes, changements d’onglets : **instantané ou ≤ 120 ms**.  
  - Popovers, menus, filtres : **150–220 ms** avec `cubic-bezier(0.23, 1, 0.32, 1)` (`ease-out` franc), départ `scale(0.96)` depuis le déclencheur.  
  - Moments rares à forte émotion (validation d’un jalon du plan d’amélioration, fin d’un bloc de session réussi) : **micro-célébration sobre** (250–400 ms, jamais de confettis criards).  
  - Respect strict de `prefers-reduced-motion`.  
  - **Preuve :** `Pratique forte` — [Emil Kowalski — Great Animations](https://emilkowal.ski/ui/great-animations) ; [Emil Kowalski — 7 Practical Animation Tips](https://emilkowal.ski/ui/7-practical-animation-tips) ; [Rauno Freiberg — Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design).  
  - **Fit Tryhard :** `Convient` — Rend l’outil nerveux, précis et « snappy » comme un bon périphérique esport.

- **Règle 3.2 — Exploiter toute l’étendue de Sofia Sans (chasses + chiffres tabulaires).**  
  Activer `font-variant-numeric: tabular-nums` sur **100 % des chiffres** (timestamps, KDA, CS/min, gold diff, winrate, LP, chronos) pour que les colonnes s’alignent parfaitement et que les compteurs ne « dansent » jamais. Utiliser **Sofia Sans Condensed / SemiCondensed** pour les titres de section, les en-têtes de tableaux, les badges de rôles et les bandeaux façon broadcast esport, et **Sofia Sans Normal** pour les notes de coach, descriptions d’erreurs et paragraphes.  
  - **Preuve :** `Pratique forte` — [Google Fonts — Sofia Sans](https://fonts.google.com/specimen/Sofia+Sans) (documentation officielle de la superfamille).  
  - **Fit Tryhard :** `Convient` — Donne immédiatement une signature visuelle propre, sportive et éditoriale, loin des templates Inter.

- **Règle 3.3 — Ajouter une signature sonore micro-tactile, optionnelle et calibrée.**  
  Concevoir 3 à 4 micro-sons ultra-secs (< 120 ms, inspiration clic mécanique/échiquier mat, pas de synthés sci-fi bruyants) pour : (1) capture démarrée/terminée, (2) marquage d’une note/validation d’un objectif, (3) bascule vers une erreur `??` dans la review (optionnel). Volume bas par défaut, silencieux quand LoL est au premier plan, et bouton mute accessible en un clic.  
  - **Preuve :** `Pratique forte` — Guidelines sonores Material Design / Apple HIG (synthèse terrain) ; [NN/g — Theory of User Delight](https://www.nngroup.com/articles/theory-user-delight/).  
  - **Fit Tryhard :** `Nuance` — Adoré s’il est discret, sec et coupé en jeu ; immédiatement détesté s’il parle par-dessus Discord ou les pings de LoL.

- **Règle 3.4 — Intégrer des « raccourcis d’attention » de niveau pro.**  
  Ajouter les petits détails que les joueurs remarquent au bout d’une semaine : touches `1/2/3/4` ou `Space / ← / →` dans la review vidéo avec affichage discret de touches clavier (`kbd`) façon instrument matériel, copie en 1 clic d’un clip annoté pour l’envoyer sur Discord au coach, et inférence d’intention (coller une liste de pseudos du lobby dans le scouting importe automatiquement les 5 joueurs).  
  - **Preuve :** `Pratique forte` — [Rauno Freiberg — Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design).  
  - **Fit Tryhard :** `Convient` — C’est exactement ce qui déclenche le « ok, les gars qui ont fait ça jouent vraiment à League ».

---

## 4. « AI Slop » : pourquoi une interface fait générique/IA et comment en sortir

### Constats

Il n’existe pas encore de papier académique revu par les pairs formalisant le terme « AI slop » en UI, mais le diagnostic est remarquablement convergent chez les design engineers et designers produit. Le phénomène vient de la **convergence distributionnelle** des LLM : entraînés sur des millions de templates Tailwind/shadcn/Dribbble 2021–2024, les modèles produisent la « moyenne statistique » du web SaaS moderne.

**Les 9 marqueurs visuels qui crient « AI slop » chez les joueurs :**
1. **Le syndrome violet/indigo/cyan néon** : dégradés diagonaux `#7c3aed → #3b82f6`, lueurs diffuses (`blur-3xl`) derrière chaque bloc, boutons pilules brillants.
2. **La « cardite aiguë » (bento grid partout)** : tout est enfermé dans des boîtes `rounded-2xl` / `rounded-3xl` identiques, espacées symétriquement, avec `bg-white/5`, `backdrop-blur` et bordures qui s’illuminent au survol, sans que le contenu dicte la mise en page.
3. **Les icônes génériques en pilules pastel** : chaque petite carte commence par un carré arrondi teinté contenant une icône Lucide générique (étincelles ✨, fusée 🚀, bouclier 🛡️, cerveau 🧠).
4. **La monoculture typographique plate** : police sans-serif neutre unique (Inter/Geist), gros titres en dégradé gris-blanc (`bg-clip-text text-transparent`), aucune vraie échelle éditoriale ni contraste de graisse/chasse.
5. **Le vide mal dosé** : trop de padding inutile sur des vues analytiques (faible densité d’information) qui donne l’impression d’une maquette vide plutôt que d’un poste de travail.
6. **Les badges et pilules partout** : chaque ligne accumule 4–5 pilules colorées (`rounded-full`) qui saturent la hiérarchie visuelle.
7. **Les micro-textes « marketing IA »** : formules creuses (*« Boostez votre gameplay grâce à l’IA »*, *« Débloquez votre plein potentiel »*, *« Insights intelligents »*) qui sonnent faux dès la première seconde.
8. **Les graphiques décoratifs** : jauges circulaires inutiles, courbes lissées aux couleurs fluo avec remplissage en dégradé qui masquent les vraies valeurs.
9. **L’absence d’objets métier singuliers** : rien dans la géométrie, les composants ou les micro-interactions n’appartient spécifiquement à *League of Legends* ou à l’analyse de partie.

### Règles concrètes pour Ascend

- **Règle 4.1 — Interdire explicitement la « panoplie AI slop » dans les tokens du design system.**  
  Bannir de la codebase : les dégradés violet/indigo/néon, les halos `blur` décoratifs derrière les cartes, le `text-transparent bg-clip-text` sur les titres, les icônes dans des pastilles carrées pastel, les emojis ✨/🚀/🧠 dans l’UI, et les rayons excessifs (`rounded-3xl`) sur les panneaux de travail. Adopter des rayons tendus et nets (**4 px à 8 px** pour les panneaux/contrôles, **2–4 px** pour les badges techniques).  
  - **Preuve :** `Opinion` — Analyse terrain et consensus design engineering (non sourcé académiquement).  
  - **Fit Tryhard :** `Convient` — C’est la réponse directe au reproche actuel des joueurs.

- **Règle 4.2 — Remplacer la « soupe de cartes » par une architecture de panneaux structurés (hairlines & séparateurs).**  
  Au lieu d’empiler des cartes flottantes avec de gros espaces vides entre elles, organiser l’app desktop comme un vrai outil professionnel : zones séparées par des **filets fins de 1 px** (`hairlines`), listes tabulaires compactes, panneaux redimensionnables/ancrés (ex. : lecteur vidéo + timeline annotée + panneau latéral des notes). Réserver les cartes élevées aux vrais objets autonomes ou modales.  
  - **Preuve :** `Pratique forte` — [Linear — How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui) ; `Opinion` — Analyse terrain.  
  - **Fit Tryhard :** `Convient` — Fait passer Ascend de « site SaaS dans Electron » à « vrai logiciel desktop sérieux ».

- **Règle 4.3 — Ancrer l’identité dans des artefacts métier uniques (les glyphes `??` et la feuille de match annotée).**  
  Un produit ne fait plus « IA » dès qu’il possède des composants qui **n’existent dans aucun template générique** : la **frise chronologique de partie annotée** (événements LoL + glyphes `??`/`?`/`?!`/`·` + courbe d’or synchronisée), la **fiche de notation de partie** inspirée d’une feuille d’échecs/carnet de coach, et les **vues de draft/scrim** conçues spécifiquement pour la structure 5v5 de League.  
  - **Preuve :** `Opinion` — Analyse terrain (non sourcé académiquement).  
  - **Fit Tryhard :** `Convient` — Crée une identité immédiatement mémorable et impossible à confondre avec un clone Blitz/Mobalytics.

- **Règle 4.4 — Écrire un wording sec, précis et « joueur », sans jamais mentionner « propulsé par l’IA ».**  
  Parler le langage réel de la progression LoL : *« Erreur de tempo avant Drake »*, *« Mort évitable (pas de flash, 0 vision rivière) »*, *« 2 blunders en mid-game »*, *« Bloc de 3 games »*. Supprimer toute rhétorique grandiloquente. Les joueurs compétitifs jugent la précision du diagnostic, pas le mot « IA » (qui déclenche aujourd’hui de la méfiance).  
  - **Preuve :** `Opinion` — Analyse terrain (non sourcé académiquement) ; aligné avec `Recherche` sur la crédibilité ([Fogg, 2002 — Stanford Web Credibility](https://credibility.stanford.edu/guidelines.html)).  
  - **Fit Tryhard :** `Convient` — Un langage de coach sérieux crée instantanément du respect.

---

## 5. Esthétique des outils professionnels (Linear, Raycast, Arc, Figma, trading/analytics)

### Constats

Pourquoi Linear, Raycast, Figma, TradingView ou le terminal Bloomberg dégagent-ils immédiatement un sentiment « premium » et « sérieux » ?

1. **La densité maîtrisée est un luxe d’expert.** Contrairement aux apps grand public qui étirent le contenu avec beaucoup de vide, Linear et Figma optimisent la **densité utile** : lignes compactes (32–40 px de haut), alignement rigoureux sur une grille de 4 px, typographie fine et lisible à 12–13 px, permettant de voir beaucoup de contexte sans scroller.
2. **Des surfaces neutres à la précision horlogère.** Linear (décrit dans *How we redesigned the Linear UI*) a refondu son système de thèmes en passant de HSL à l’espace perceptuel **LCH** pour générer des surfaces sombres cohérentes et des bordures de 1 px presque imperceptibles. L’interface s’efface pour laisser le travail de l’utilisateur (issues, canvas Figma, chandeliers boursiers, replays LoL) être le héros.
3. **Clavier d’abord (*Keyboard-first*) et palette de commandes.** Raycast, Linear et Arc traitent le clavier comme une voie express : `Ctrl/Cmd+K` pour tout atteindre, raccourcis d’une seule touche dans les vues de travail, touches affichées comme des micro-keycaps subtils.
4. **Une personnalité assumée sans compromettre la rigueur.** C’est la leçon d’Arc et de Linear : un outil sérieux n’a pas besoin d’être triste ou bureaucratique (façon Jira). On peut injecter une forte personnalité via **les thèmes teintés** (exactement ce que prévoit Ascend avec `gold`, `navy`, `forest`), la **typographie de caractère** (Sofia Sans) et **quelques moments de craft tactile**, tout en gardant un squelette ultra-discipliné.
5. **Cohérence totale entre Chrome de l’app et contenu.** Dans les meilleurs outils desktop Electron/natifs, la barre de titre, la sidebar, les raccourcis, les états de chargement et les micro-transitions obéissent au même langage. Rien ne « dépasse ».

### Règles concrètes pour Ascend

- **Règle 5.1 — Adopter une géométrie « poste de travail » (grille 4 px, lignes denses 36–44 px, chrome discret).**  
  Réduire la hauteur des barres de navigation et des en-têtes pour consacrer **75 %+ de la fenêtre** au contenu utile (lecteur replay, historique des parties, grille de scrims/scouting). Un historique de matchs où l’on voit 12 parties d’un coup avec leurs glyphes `??`/`?` est infiniment plus pro que 4 grosses cartes qui obligent à scroller.  
  - **Preuve :** `Pratique forte` — [Linear — How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui) ; Stephen Few (*Information Dashboard Design*).  
  - **Fit Tryhard :** `Convient` — Les joueurs et coachs veulent scanner une session entière ou une semaine de scrims d’un seul regard.

- **Règle 5.2 — Faire du clavier un citoyen de première classe (notamment en VOD review).**  
  Intégrer une palette rapide (`Ctrl+K` : sauter à un champion, une partie, un joueur du roster, une vue coach) et des raccourcis dédiés à la review vidéo (`Space` play/pause, `←/→` ±5 s, `[` / `]` erreur précédente/suivante, `N` ajouter une note au timestamp, `1–4` classer la sévérité).  
  - **Preuve :** `Pratique forte` — [Raycast](https://www.raycast.com/) ; [Linear — How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui).  
  - **Fit Tryhard :** `Convient` — Un joueur LoL a la main gauche sur le clavier en permanence : piloter sa review au clavier donne une sensation de maîtrise immédiate.

- **Règle 5.3 — Garder le chrome d’Ascend calme pour laisser les visuels LoL respirer.**  
  Les icônes de champions, sorts, items, minimaps et vidéos LoL sont déjà très colorés et visuellement chargés. Le cadre d’Ascend doit donc rester sobre, mat et discipliné (surfaces sombres nuancées, bordures 1 px subtiles) pour absorber cette richesse chromatique sans créer un « sapin de Noël ».  
  - **Preuve :** `Pratique forte` — Modèle Figma/DaVinci Resolve/Linear (outils où le contenu utilisateur est coloré) ; [Linear UI Redesign](https://linear.app/now/how-we-redesigned-the-linear-ui).  
  - **Fit Tryhard :** `Convient` — Évite la surcharge visuelle tout en gardant un look studio/pro-esport.

- **Règle 5.4 — Offrir des modes d’espace clairs (« Solo Climb » vs « Équipe / Coach ») façon Spaces d’Arc/Linear.**  
  Séparer proprement l’espace individuel (recording, review perso, plan d’amélioration) et l’espace équipe (scrims, scouting, tryouts, suivi joueurs) via un sélecteur d’espace rapide en haut de sidebar, sans mélanger toutes les rubriques dans un menu géant de 15 items.  
  - **Preuve :** `Pratique forte` — Architecture d’espaces d’Arc et de Linear ; `Recherche` — [NN/g — Visual Hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/).  
  - **Fit Tryhard :** `Convient` — Un joueur soloQ n’est pas pollué par des onglets de gestion de tryouts, et un coach entre dans un vrai cockpit d’équipe.

---

## 6. UI Gaming & Esport qui reste sérieuse : ce que l’écosystème LoL réussit et rate

### Constats (analyse comparée de l’écosystème)

| Acteur | Ce qu’il fait très bien | Ce qu’il fait mal / ce que les joueurs rejettent |
| :--- | :--- | :--- |
| **Client Riot (Hextech UI)** | Identité forte (or métallique, bleu nuit, matériaux travaillés), vraie sensation d’univers, hiérarchie sonore/visuelle en champ select. | Lenteur chronique, fuites mémoire, navigation polluée par la monétisation (passes, boutique, événements), manque de réactivité. |
| **HUD in-game LoL** | Lisibilité instantanée par mémoire musculaire, codage chromatique clair (allié/ennemi, objectifs), densité fonctionnelle sans fioritures. | Scoreboard rigide et exigeant ; peu adaptable. |
| **OP.GG** | Vitesse de recherche, codes couleur victoire/défaite immédiats, *Multisearch* taillé pour le scouting de lobby, densité d’historique efficace. | Surcharge publicitaire, pages post-game vieillissantes et touffues, beaucoup d’onglets pour trouver une info simple. |
| **U.GG** | Tableaux ultra-propres et scannables, hiérarchie claire (tiers, builds, matchups), réputation de fiabilité statistique. | Très orienté « quoi builder » plutôt que « comment mieux jouer » ; contexte de lane/micro limité. |
| **Mobalytics** | Visualisation synthétique des forces/faiblesses (score GPI, graphes radar par axe), boucle d’amélioration structurée. | Dépendance historique à Overwolf (rejet massif chez les tryhards pour la RAM/pubs), densité parfois verbeuse et « gamifiée » (badges/cartes). |
| **Blitz** | Automatisation sans friction (runes, timers), esthétique sombre moderne. | Publicités agressives, bruit visuel des overlays en jeu, perception d’un outil « béquille » plus que d’un outil d’apprentissage profond. |
| **FACEIT** | Crédibilité compétitive (aspect tournoi/ligue), palette sombre très sobre à fort accent (orange/noir), structure claire des matchs et ladders. | Couches multiples de clients/fenêtres qui créent de la friction technique. |
| **Tracker.gg** | Suivi de tendances dans le temps (14 jours, saisons), graphiques de progression lisibles. | Esthétique multi-jeux un peu générique, sensation de wrapper lourd sur desktop. |
| **Broadcasts Esports (LEC / LCK / Worlds)** | Maîtrise exceptionnelle de la **typographie condensée**, des **chiffres tabulaires**, des bandeaux ultra-nets, des comparaisons symétriques 5v5 (or, objectifs, items) et des **codes couleur d’équipe clairs** sur fonds sombres. | Conçus pour la lecture passive à distance (TV/stream), pas pour l’interaction fine ; certains effets 3D/animations de transition seraient trop lents dans un logiciel quotidien. |

*Note sur la psychologie du jeu vidéo :* Celia Hodent (*The Gamer's Brain*, 2017) rappelle que les meilleurs jeux réduisent le **bruit cognitif** afin que toute l’attention du joueur reste disponible pour la prise de décision tactique.

### Règles concrètes pour Ascend

- **Règle 6.1 — Emprunter aux broadcasts LEC/LCK leur précision typographique et leurs barres de comparaison 5v5 — pas leurs effets TV.**  
  Pour les vues de match, de scrim et de scouting, s’inspirer directement de la grammaire graphique du broadcast esport pro : titres en **Sofia Sans Condensed**, colonnes de stats alignées au millimètre, barres comparatives Blue Side vs Red Side, icônes d’objectifs (Drake, Grubs, Herald, Baron, Tours) alignées sur la frise temporelle. Zéro transition « spectacle » lente.  
  - **Preuve :** `Opinion` — Analyse comparée LEC/LCK et outils LoL (non sourcé académiquement) ; `Pratique forte` — [Riot Games Technology — Hextech UI](https://technology.riotgames.com/news/under-hood-league-client%E2%80%99s-hextech-ui).  
  - **Fit Tryhard :** `Convient` — C’est le langage visuel exact que les joueurs tryhard associent au « niveau pro ».

- **Règle 6.2 — Se démarquer frontalement d’Overwolf/Blitz par la légèreté, la sobriété et l’absence de bruit.**  
  Afficher et prouver une empreinte minimale : pas de bannières promo dans l’app, pas de pop-ups intrusifs au retour au bureau, un indicateur discret d’état d’enregistrement/performance système. Si l’app paraît aussi propre que FACEIT/Linear et aussi rapide qu’U.GG, elle gagne immédiatement en statut.  
  - **Preuve :** `Opinion` — Analyse terrain de l’écosystème LoL (non sourcé académiquement) ; `Recherche` — Celia Hodent (*The Gamer's Brain*, 2017, réduction du bruit cognitif).  
  - **Fit Tryhard :** `Convient` — « Sans Overwolf, rapide, sans pub, pensé pour progresser » est l’argument le plus crédible auprès de cette cible.

- **Règle 6.3 — Préserver la reconnaissance instantanée des codes visuels de League of Legends.**  
  Ne jamais réinventer ce que les joueurs lisent en 50 ms par réflexe : portraits de champions nets (sans filtres de couleur qui les dénaturent), badges de rôles standard (Top/Jgl/Mid/Bot/Sup), distinction claire Blue/Red side (désaturée pour le mode sombre), et icônes d’items/sorts fidèles.  
  - **Preuve :** `Recherche` — [Tuch et al., 2012 — Prototypicalité (DOI)](https://doi.org/10.1016/j.ijhcs.2012.06.003) ; Celia Hodent (*The Gamer's Brain*, 2017).  
  - **Fit Tryhard :** `Convient` — Respecte la mémoire musculaire visuelle du joueur.

- **Règle 6.4 — Éviter les avatars/rangs « faux jeux vidéo » qui concurrencent le vrai rang LoL.**  
  Ne pas inventer un faux système d’XP, de coffres ou de titres fantaisistes (« Guerrier de l’Ascension Niv. 14 »). Le seul rang qui compte pour un tryhard est son **vrai elo LoL** et sa **maîtrise mesurable** (taux d’erreurs `??` par game, score de qualité d’exécution, atteinte des objectifs de session).  
  - **Preuve :** `Recherche` — [Quantic Foundry — Gamer Motivation Model](https://quanticfoundry.com/) (clusters *Mastery* et *Competition*) ; `Opinion` — Analyse terrain.  
  - **Fit Tryhard :** `Convient` — Évite le rejet immédiat lié à la « sur-gamification » artificielle.

---

## 7. Tableaux de bord denses en données et graphiques pour joueurs et coachs

### Constats

1. **Hiérarchie scientifique de la perception graphique (Cleveland & McGill, 1984).** L’être humain compare les quantités avec une précision décroissante selon l’encodage :
   1. **Position sur une échelle commune** (barres alignées, courbes, dot plots) — *le plus précis*.
   2. **Longueur** (barres empilées non alignées).
   3. **Angle / pente** (camemberts, jauges) — *médiocre*.
   4. **Aire / surface** (bulles, radars pleins) — *imprécis*.
   5. **Saturation / teinte** (heatmaps) — *bon pour les tendances globales, mauvais pour la valeur exacte*.
2. **Maximiser le « data-ink ratio » (Tufte, 1983 ; Few, 2006).** Supprimer tout « chartjunk » : grilles épaisses, effets 3D, bordures redondantes, légendes séparées quand une étiquette directe suffit, et fonds dégradés sous les courbes qui brouillent la ligne zéro.
3. **Les graphiques radar (type Mobalytics) ont une limite connue.** Très populaires dans le sport/esport comme « empreinte de profil », ils déforment la perception visuelle car l’aire du polygone change de façon non linéaire selon l’ordre des axes. Ils ne doivent jamais remplacer des barres horizontales ou des courbes temporelles quand un coach compare deux joueurs de tryout ou l’évolution sur 20 matchs.
4. **Deux utilisateurs = deux densités (Joueur vs Coach/Staff).**
   - Le **joueur** entre deux games veut un diagnostic hiérarchisé (1 synthèse + 3–5 métriques liées à son objectif actif + accès direct au replay).
   - Le **coach / analyste** (scrims, scouting, tryouts) veut des **matrices comparatives denses**, triables, filtrables par patch/side/champion, avec les valeurs brutes + sparklines d’évolution + accès direct aux séquences vidéo correspondantes (le modèle Bloomberg/Tufte : *« tables loaded with data »*).
5. **Une statistique sans contexte ni action est un bruit.** Dire « 6,2 CS/min » ne sert à rien sans référence (vs moyenne de son elo, vs objectif de session, vs moyenne des 10 dernières parties) et sans lien vers les séquences où le farm a été perdu.

### Règles concrètes pour Ascend

- **Règle 7.1 — Choisir les bons graphiques selon la question analytique (hiérarchie Cleveland & McGill).**  
  - **Évolution sur une partie** (or, XP, rythme d’erreurs `??`) : courbe linéaire fine avec **marqueurs d’annotation `??`/`?` directement posés sur la courbe** et ligne zéro nette.  
  - **Comparaison de joueurs (tryouts, scouting, scrims)** : tableaux denses avec **barres horizontales intégrées** + **sparklines** sur les 10 dernières parties.  
  - **Répartition d’erreurs par phase de jeu (Early / Mid / Late)** : barres horizontales alignées, jamais de camembert ni de jauge circulaire décorative.  
  - **Cartographie spatiale (morts, vision, positionnement)** : heatmap / nuage de points sur la minimap LoL (seul cas où l’encodage spatial 2D + intensité est roi).  
  - **Preuve :** `Recherche` — [Cleveland & McGill, 1984 (DOI)](https://doi.org/10.1080/01621459.1984.10478080) ; Edward Tufte (*The Visual Display of Quantitative Information*, 1983) ; Stephen Few (*Information Dashboard Design*, 2006).  
  - **Fit Tryhard :** `Convient` — Les joueurs sérieux et coachs repèrent immédiatement la différence entre un vrai outil analytique et des « jolis graphes marketing ».

- **Règle 7.2 — Toujours accompagner une métrique de son contexte (delta + fenêtre + baseline).**  
  Chaque KPI clé affiché dans Ascend doit montrer : la **valeur exacte** (en chiffres tabulaires), la **fenêtre temporelle** (ex. `20 dernières games` ou `Patch 14.23`), et le **delta par rapport à la référence** (sa propre moyenne précédente ou son objectif). Ne jamais afficher un chiffre flottant sans repère.  
  - **Preuve :** `Pratique forte` — Stephen Few (*Show Me the Numbers*, 2012) ; [NN/g — Preattentive Attributes in Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/).  
  - **Fit Tryhard :** `Convient` — Donne de la rigueur statistique et évite le biais de récence après une seule mauvaise game.

- **Règle 7.3 — Relier chaque donnée à la preuve vidéo (« Click any number to watch it »).**  
  Dans les dashboards joueur et coach, cliquer sur une catégorie d’erreur (ex. : *« 7 morts isolées en side-lane »*) ou sur un pic de la courbe d’or ouvre directement la liste des clips correspondants au bon timestamp. C’est la passerelle unique entre les stats froides et le terrain réel.  
  - **Preuve :** `Opinion` — Analyse terrain coaching esport (non sourcé académiquement).  
  - **Fit Tryhard :** `Convient` — Transformer une stat abstraite en clip concret est exactement ce qui rend un outil indispensable aux joueurs et coachs.

- **Règle 7.4 — Appliquer la divulgation progressive (synthèse → détail → matrice complète) entre vue Joueur et vue Coach.**  
  Sur l’écran joueur : 1 bloc de focus actif + 1 graphique de tendance + liste compacte des dernières games annotées. Sur l’écran Coach/Scouting/Tryouts : tableaux multi-colonnes denses, en-têtes fixes (*sticky headers*), filtres combinables en barre haute, et densité commutable (*Confort / Compact*).  
  - **Preuve :** `Pratique forte` — Stephen Few (*Information Dashboard Design*) ; modèle Bloomberg/Linear pour utilisateurs experts.  
  - **Fit Tryhard :** `Convient` — Ne noie pas le joueur soloQ, ne bride pas le coach d’équipe.

---

## 8. Maîtrise des thèmes sombres : couleur, contraste, élévation et accents

### Constats

1. **Le mode sombre est plus exigeant que le mode clair pour l’œil.** L’étude empirique de Piepenbrock et al. (2013) et la synthèse de NN/g sur le dark mode montrent que la polarité sombre (texte clair sur fond sombre) réduit légèrement l’acuité visuelle sur du texte long par rapport au mode clair — notamment à cause de la **halation** (bavement optique du texte blanc pur `#FFFFFF` sur fond noir pur `#000000`, amplifié chez les personnes astigmates). Pour un outil gaming utilisé tard le soir sur grand écran, le dark mode reste pourtant **non négociable** (préférence culturelle massive + confort en pièce sombre + cohérence avec le jeu), mais il impose une rigueur optique supérieure.
2. **Pas de noir pur `#000000` ni de blanc pur `#FFFFFF` pour les grandes surfaces et le corps de texte.** Material Design (M2/M3) et le design engineering moderne (Linear) convergent : utiliser des fonds sombres calibrés (luminosité ~5–9 %, ex. `#0D0F12` à `#14171C` selon la teinte) et un texte principal blanc cassé (~88–93 % de luminosité, ex. `#E8EAEE` ou `#F0EDE6` sur thème chaud) pour éliminer la halation tout en gardant un contraste tranchant.
3. **L’élévation en mode sombre passe par la luminosité de surface + des filets de 1 px, pas par les ombres portées.** Sur un fond sombre, une `box-shadow` est quasi invisible. La hiérarchie de profondeur s’exprime par une **échelle de surfaces** (*surface ladder*) qui s’éclaircissent progressivement à mesure qu’un panneau est proche de l’utilisateur (Niveau 0 canvas → Niveau 1 sidebar/panneau → Niveau 2 carte/hover → Niveau 3 popover/modale), renforcée par de très fins filets (`rgba(255,255,255,0.06)` à `0.12`).
4. **WCAG 2.x trompe souvent sur le mode sombre ; APCA (WCAG 3) corrige le tir.** L’algorithme WCAG 2.2 (ratio 4,5:1) ne tient pas compte de la polarité ni de la graisse typographique : il surestime souvent la lisibilité de certains gris moyens sur fond sombre et sous-estime l’éblouissement de certains accents. **APCA** (*Advanced Perceptual Contrast Algorithm*) intègre la polarité et la taille/graisse, avec des cibles fiables en dark mode : **$L_c \ge 75$** pour le texte courant, **$L_c \ge 60$** pour les labels/titres moyens, et **$L_c \ge 45$** pour les métadonnées secondaires non critiques.
5. **Les 4 thèmes d’Ascend (`gold`, `black/gray`, `navy`, `forest`) sont un atout — à condition qu’ils partagent une grammaire stricte en OKLCH/LCH.** Changer la teinte de fond (`navy`, `forest`, `gold` chaud, `black/gray` neutre) sans garder exactement la même luminosité perceptuelle ($L$) casse les contrastes des glyphes de sévérité (`??`, `?`, `?!`). Sur un thème `forest` (vert sombre), un indicateur vert de victoire doit rester distinct du fond ; sur un thème `gold` (or/noir), l’accent de marque or ne doit pas être confondu avec le glyphe d’avertissement `?` ou `?!`.

### Règles concrètes pour Ascend

- **Règle 8.1 — Construire les 4 thèmes dans un espace perceptuel (OKLCH / LCH) avec une échelle de 4 niveaux de surface identiques.**  
  Définir pour `black/gray`, `navy`, `forest` et `gold` exactement la même échelle de luminosité perceptuelle :
  - `bg-canvas` (Niveau 0, fond profond, jamais `#000000`)
  - `bg-panel` (Niveau 1, panneaux principaux et sidebar)
  - `bg-elevated` (Niveau 2, lignes sélectionnées, cartes, contrôles)
  - `bg-overlay` (Niveau 3, popovers, modales, palette de commande)  
  Garder une chroma (saturation) très faible sur les fonds (`navy` et `forest` doivent être des **neutres subtilement teintés**, pas des fonds bleu roi ou vert sapin criards).  
  - **Preuve :** `Pratique forte` — [Linear — How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui) ; [Material Design — Dark Theme](https://m2.material.io/design/color/dark-theme) ; [Material Design 3](https://m3.material.io/).  
  - **Fit Tryhard :** `Convient` — Donne 4 ambiances haut de gamme (façon éditions spéciales d’un instrument pro) sans jamais devenir illisible.

- **Règle 8.2 — Auditer chaque couple texte/fond et glyphe/fond avec APCA (et minimum WCAG AA) sur les 4 thèmes.**  
  Garantir sur tous les niveaux de surface (`bg-canvas` jusqu’à `bg-overlay`) : texte principal à **$L_c \ge 80$** (blanc cassé, pas `#FFFFFF` pur), texte secondaire à **$L_c \ge 60$**, bordures structurelles discrètes (6–10 % d’opacité claire, jamais de bordures grises épaisses), et audit spécifique de la lisibilité des glyphes `??`, `?`, `?!`, `·` sur **chaque** thème.  
  - **Preuve :** `Recherche` — [Piepenbrock et al., 2013 (DOI)](https://doi.org/10.1080/00140139.2013.790485) ; [NN/g — Dark Mode](https://www.nngroup.com/articles/dark-mode/) ; `Pratique forte` — [APCA Contrast](https://apcacontrast.com/) ; [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/).  
  - **Fit Tryhard :** `Convient` — Confort oculaire maximal sur des sessions nocturnes de 4–6 heures.

- **Règle 8.3 — Résoudre la collision sémantique sur les thèmes `gold` et `forest`.**  
  C’est un piège critique spécifique à Ascend :  
  - Sur le thème **`gold`**, l’or est la couleur d’accent interactif (CTA, onglet actif, focus). Si `?` ou `?!` utilise le même jaune/or, le joueur confond « bouton actif » et « imprécision ». Solution : réserver un **or désaturé/champagne métallique** à l’accent de marque, et calibrer les sévérités sur un spectre distinct (`??` cramoisi/corail, `?` orange ambré vif, `?!` jaune-sable ou bleu-ardoise clair selon convention, `·` gris neutre).  
  - Sur le thème **`forest`**, s’assurer que la couleur « victoire / progression positive » utilise un vert menthe/émeraude nettement plus lumineux et froid que la teinte vert-forêt sombre des surfaces.  
  - **Preuve :** `Pratique forte` — [Material Design — Dark Theme](https://m2.material.io/design/color/dark-theme) (désaturation des accents et séparation sémantique) ; `Opinion` — Analyse terrain Ascend.  
  - **Fit Tryhard :** `Convient` — Évite toute confusion de lecture en plein débriefing.

- **Règle 8.4 — Utiliser la « lumière de bordure supérieure » (1 px top highlight) avec parcimonie sur les éléments élevés.**  
  Pour les boutons primaires, la palette de commande et les modales, un filet supérieur très subtil (`rgba(255,255,255,0.10)`) + une ombre très douce donne un rendu matériel précis façon Linear/Raycast sans jamais tomber dans le glassmorphism flou ou les bordures néon.  
  - **Preuve :** `Pratique forte` — [Linear UI Redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) ; [Raycast](https://www.raycast.com/).  
  - **Fit Tryhard :** `Convient` — Rend l’interface tactile et « construite en métal/verre mat », pas en plastique web.

---

## 9. Site vitrine et web app : première impression, crédibilité et conversion au téléchargement

### Constats

1. **La crédibilité perçue d’un site repose d’abord sur sa qualité visuelle et sa transparence.** Les études fondatrices du Stanford Persuasive Technology Lab (B.J. Fogg, 2002) montrent que près de la moitié des jugements de crédibilité d’un site portent sur l’esthétique visuelle, la mise en page et le sérieux perçu — et que la moindre incohérence (faute, capture floue, lien douteux, promesse exagérée) détruit la confiance instantanément.
2. **Pour un logiciel desktop à télécharger, le frein #1 est la méfiance (sécurité, performance, conformité Riot).** Contrairement à un SaaS web qu’on essaie dans un onglet, installer un `.exe` Electron sur un PC gaming déclenche immédiatement 4 questions chez un joueur LoL : *« Est-ce que c’est safe / pas banni par Vanguard/Riot ? »*, *« Est-ce que ça va bouffer mes FPS / installer Overwolf ? »*, *« Est-ce que c’est vraiment utile ? »*, *« Combien ça coûte ? »*.
3. **Les utilisateurs logiciels sont « affamés d’interface réelle » (Baymard / NN/g).** Les recherches de Baymard sur les sites logiciels/SaaS et de NN/g sur les pages d’atterrissage montrent que cacher le vrai produit derrière des illustrations abstraites ou des slogans vagues fait chuter la conversion. Montrer la **vraie interface en action** au-dessus de la ligne de flottaison (et idéalement permettre d’interagir avec un vrai extrait dans la web app sans installer) réduit massivement l’incertitude.
4. **Clarté en 5 secondes au-dessus de la ligne de flottaison.** Les visiteurs scannent en F ou en *layer-cake* (NN/g). Au-dessus de la ligne de flottaison, quatre éléments suffisent : promesse concrète en moins de 10 mots, preuve visuelle réelle du produit, signal de confiance mesurable, et CTA principal sans friction.

### Règles concrètes pour Ascend

- **Règle 9.1 — Montrer la vraie timeline annotée (`??` `?` `?!`) au-dessus de la ligne de flottaison — idéalement interactive.**  
  Ne jamais utiliser d’illustrations 3D abstraites ni de faux mockups floutés. Dès l’arrivée sur le site vitrine, afficher une capture nette ou un **mini-lecteur interactif réel** d’une partie LoL annotée où le visiteur peut cliquer sur un glyphe `??` et voir instantanément le moment critique + l’explication. C’est le modèle « essayer avant d’installer » (comme Sonner ou Linear).  
  - **Preuve :** `Recherche` — [Baymard Institute](https://baymard.com/) (transparence UI sur les sites logiciels) ; [Fogg, 2002 — Stanford Guidelines for Web Credibility](https://credibility.stanford.edu/guidelines.html).  
  - **Fit Tryhard :** `Convient` — Les joueurs ne croient pas les promesses marketing ; ils croient ce qu’ils voient fonctionner sous leurs yeux.

- **Règle 9.2 — Répondre aux 4 objections des joueurs LoL dès le bloc Hero (sous le CTA).**  
  Juste sous le bouton principal *« Télécharger pour Windows »* (et CTA secondaire *« Explorer la démo web »*), placer une micro-ligne factuelle et vérifiable : **Sans Overwolf · Zéro impact FPS en jeu · Conforme aux règles Riot · Gratuit pour démarrer** (uniquement ce qui est 100 % vrai et vérifiable).  
  - **Preuve :** `Recherche` — [Fogg, 2002 — Stanford Web Credibility](https://credibility.stanford.edu/guidelines.html) ; `Pratique forte` — Réduction de friction pré-téléchargement (analyse terrain).  
  - **Fit Tryhard :** `Convient` — Lève instantanément les peurs Vanguard / FPS / bloatware qui tuent la conversion des apps LoL.

- **Règle 9.3 — Utiliser la PWA web comme « sas de confiance » avant le téléchargement desktop.**  
  Permettre à un visiteur qui arrive d’un lien partagé (ex. : un clip annoté partagé par un ami ou un coach sur Discord, ou une fiche de review publique) de **consulter la partie dans la web app sans compte ni installation**, avec un bandeau discret : *« Enregistre et annote tes propres parties automatiquement → Télécharger Ascend »*.  
  - **Preuve :** `Pratique forte` — Boucle de croissance *product-led* (modèle Figma/Lichess) ; `Recherche` — [Baymard Institute](https://baymard.com/) (réduction de friction avant engagement).  
  - **Fit Tryhard :** `Convient` — Le partage d’un clip `??` sur un Discord d’équipe devient le meilleur vecteur d’acquisition organique.

- **Règle 9.4 — Séparer clairement le parcours « Joueur SoloQ » et le parcours « Équipe / Coach » sans diluer le Hero.**  
  Le Hero parle d’abord au joueur compétitif qui veut grimper (volume majoritaire), avec un onglet ou une section dédiée très visible « Pour les équipes, coachs et structures » présentant scrims, scouting et tryouts avec des captures réelles de tableaux coach.  
  - **Preuve :** `Recherche` — [NN/g — Visual Hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) ; `Pratique forte` — Segmentation SaaS (analyse terrain).  
  - **Fit Tryhard :** `Convient` — Un joueur soloQ comprend immédiatement que c’est pour lui, tout en sentant le prestige d’utiliser le même outil que des équipes et des coachs sérieux.

- **Règle 9.5 — Prouver la crédibilité par des chiffres et des joueurs/coachs réels, jamais par des témoignages génériques.**  
  Un faux avis « Super app ! — Alex, Gold II » avec avatar stock détruit la crédibilité (effet « AI slop »). Préférer des preuves vérifiables : rangs/rôles réels de testeurs ou coachs partenaires (avec leur pseudo/structure), changelog public montrant un produit vivant et maintenu, et transparence technique sur le fonctionnement de la détection.  
  - **Preuve :** `Recherche` — [Fogg, 2002 — Stanford Guidelines for Web Credibility](https://credibility.stanford.edu/guidelines.html).  
  - **Fit Tryhard :** `Convient` — La communauté LoL détecte le fake marketing à des kilomètres et respecte la transparence brute.

---

## 10. L’audience « tryhard » : ce qu’elle valorise, ce qu’elle rejette et comment viser juste

### Constats

Les données empiriques de **Quantic Foundry** sur les motivations des joueurs placent les joueurs compétitifs de MOBA (*League of Legends* ranked) au croisement de deux moteurs dominants :
- **Mastery (Maîtrise / Stratégie / Défi)** : comprendre les systèmes profonds, optimiser, corriger ses erreurs, sentir une vraie montée en compétence.
- **Competition (Compétition / Classement)** : se mesurer aux autres, grimper le ladder, préparer ses affrontements.

En croisant ce profil motivationnel avec la culture communautaire LoL (Reddit r/summonerschool, Discords de coaching, scènes ERL/LFL/LEC), quatre **zones de rejet visuel** se dégagent nettement :

| Registre visuel | Comment le tryhard le perçoit | Verdict pour Ascend |
| :--- | :--- | :--- |
| **Trop « corporate / B2B SaaS »** (blanc immaculé, tons pastel, wording RH, cartes arrondies molles) | *« On dirait Notion ou un CRM de compta. Les créateurs ne jouent pas à League. »* | **Rejet** |
| **Trop « mou / bien-être »** (couleurs douces, encouragements bébés, « Bravo tu as essayé ! ») | *« Je ne veux pas qu’on me caresse dans le sens du poil, je veux savoir pourquoi j’ai throw ma lane. »* | **Rejet fort** |
| **Trop « gamifié »** (faux niveaux XP, coffres, streaks Duolingo, confettis, mascottes) | *« Gadget pour casus / arnaque de rétention. »* | **Rejet fort** |
| **Trop « gamer RGB / flashy 2015 »** (néons criards, angles biseautés partout, effets feu/éclairs, textures métal lourdes) | *« Cheap, fatiguant pour les yeux, ça fait pub de chaise gaming ou overlay Overwolf. »* | **Rejet** |

**Le point d’équilibre gagnant — « L’instrument de performance sportive » :**  
Ce qui séduit à la fois les joueurs tryhard et les coachs pros, c’est l’esthétique des **outils de haute performance** : la rigueur froide d’un **poste de télémétrie F1**, la sobriété tactique d’une **table d’analyse d’échecs (Lichess)**, la netteté typographique d’un **broadcast LCK/LEC**, et la qualité tactile d’un **logiciel pro moderne (Linear / Raycast)**. C’est tendu, sombre, précis, exigeant, rapide et profondément respectueux de l’intelligence du joueur.

### Règles concrètes pour Ascend

- **Règle 10.1 — Adopter un ton visuel et éditorial « exigeant mais juste » (ni punitif, ni complaisant).**  
  L’annotation `??` doit être franche, factuelle et objective (comme Stockfish aux échecs) : pas de blague condescendante, pas de fausse bienveillance. Exemple : *`?? 14:22 — Mort sans vision alors que le jungler adverse a été vu top il y a 18 s.`* Le respect passe par la vérité analytique.  
  - **Preuve :** `Recherche` — [Ryan & Deci, 2000 — Compétence & Autonomie (DOI)](https://doi.org/10.1037/0003-066X.55.1.68) ; [Quantic Foundry](https://quanticfoundry.com/) ; `Opinion` — Analyse culturelle LoL.  
  - **Fit Tryhard :** `Convient` — C’est exactement le ton des meilleurs coachs LoL reconnus par la communauté.

- **Règle 10.2 — Traduire l’esprit « esport / tryhard » par la géométrie tendue, la typographie condensée et les matériaux sobres — jamais par le néon.**  
  Pour conserver l’énergie compétitive sans tomber ni dans le SaaS mou ni dans le RGB cheap : utiliser des **angles nets (4–6 px)**, des **filets fins**, des **majuscules serrées en Sofia Sans Condensed** pour les métadonnées/tags techniques, des **chiffres tabulaires bien marqués**, et des **accents métalliques ou minéraux maîtrisés** (or brossé, bleu marine profond, vert forêt sombre, graphite).  
  - **Preuve :** `Opinion` — Direction artistique comparée (FACEIT, LEC, Linear) (non sourcé académiquement).  
  - **Fit Tryhard :** `Convient` — Donne la « dimension supplémentaire » recherchée : sérieux, affûté, compétitif.

- **Règle 10.3 — Valoriser la maîtrise réelle plutôt que le temps passé.**  
  Mettre en avant des indicateurs dont un tryhard est fier de montrer la capture sur Discord : courbe de baisse des `??` par game, taux de respect de son objectif de session, comparaison de performance sur son pool de 3 champions. Concevoir les résumés de session/match comme de vrais **rapports partageables propres** (export image PNG en 1 clic, façon feuille de match annotée).  
  - **Preuve :** `Recherche` — [Quantic Foundry — Mastery & Competition](https://quanticfoundry.com/) ; `Opinion` — Analyse terrain.  
  - **Fit Tryhard :** `Convient` — Flatte l’orgueil sain de la progression sans jamais basculer dans la gamification enfantine.

- **Règle 10.4 — Assumer la richesse technique tout en gardant un défaut simple (mode standard vs détails avancés).**  
  Ne pas infantiliser l’interface en cachant les chiffres derrière des notes opaques « B+ » sans explication. Afficher un résumé clair en surface, mais permettre en un clic d’ouvrir le détail exact (timings, gold diff, états de wave/objectifs, critères de détection).  
  - **Preuve :** `Pratique forte` — Modèle Lichess vs Chess.com ; Stephen Few (*Information Dashboard Design*).  
  - **Fit Tryhard :** `Convient` — Un joueur Diamant/Master ou un coach rejette toute « boîte noire » qu’il ne peut pas vérifier.

---

## Synthèse opérationnelle

### Les 15 règles qui comptent le plus pour Ascend

Par ordre d’impact direct sur la perception (« sortir de l’AI slop »), l’attachement et la rétention :

| # | Règle prioritaire | Axe | Effet attendu |
| :--- | :--- | :--- | :--- |
| **1** | **Bannir la panoplie AI slop dans les tokens** (zéro violet/indigo, zéro glow flou, zéro pilule pastel d’icônes, zéro wording « propulsé par l’IA », rayons nets 4–6 px). | Anti-slop | Supprime instantanément le stigmate « généré par IA ». |
| **2** | **Remplacer la soupe de cartes par un layout « poste de travail »** (panneaux structurés par filets de 1 px, lignes denses 36–44 px, 75 %+ d’espace utile). | Pro tool | Fait ressentir un vrai logiciel desktop sérieux dès les 50 premières ms. |
| **3** | **Faire de la timeline annotée (`??` `?` `?!` `·`) l’objet signature d’Ascend** (double encodage forme + couleur + hauteur, synchronisée avec la vidéo et la courbe d’or). | Identité / Attention | Crée un artefact unique, mémorable et impossible à confondre avec un template. |
| **4** | **Construire les 4 thèmes sombres en OKLCH avec une échelle de 4 surfaces calibrées** (jamais `#000000` ni `#FFFFFF` pur, fonds teintés très faiblement saturés). | Dark mode | Élimine la halation et garantit une qualité perçue niveau Linear. |
| **5** | **Résoudre les collisions sémantiques sur `gold` et `forest`** (séparer clairement accent de marque et couleur de sévérité/victoire) + audit APCA ($L_c \ge 75–80$). | Dark mode | Garantit une lecture sans erreur ni fatigue sur 4 thèmes. |
| **6** | **Exploiter toute la superfamille Sofia Sans** (`Condensed/SemiCondensed` pour titres, tableaux et bandeaux esport ; `Normal` pour les notes ; `tabular-nums` sur 100 % des chiffres). | Typographie | Donne une identité sportive/éditoriale forte et des tableaux impeccables. |
| **7** | **Réserver la couleur vive exclusivement au signal analytique** (85–90 % de chrome neutre pour que `??`, `?`, deltas et visuels LoL ressortent sans bruit). | Attention | Rend les écrans scannables en moins d’une seconde. |
| **8** | **Concevoir la boucle post-game « 90 secondes chrono »** (fin de partie → statut de l’objectif + Top 3 moments `??` cliquables instantanément). | Rétention | Ancre l’habitude après chaque partie sans casser le rythme de grind. |
| **9** | **Viser < 100 ms de réponse locale et zéro animation sur les raccourcis clavier** (review pilotable entièrement au clavier + `Ctrl+K`). | Rétention / Craft | Donne la nervosité attendue par des joueurs compétitifs. |
| **10** | **Appliquer des animations courtes (< 220 ms), `ease-out` custom et interruptibles**, zéro boucle ambiante décorative. | Craft / Attention | Crée le « ressenti premium » sans jamais ralentir ou distraire. |
| **11** | **Remplacer les streaks quotidiens par des blocs de discipline et le suivi de réduction d’erreurs** (zéro culpabilisation, zéro faux XP). | Rétention / Tryhard | Fidélise durablement sans aliéner l’audience compétitive. |
| **12** | **Livrer des états vides actifs avec une partie démo annotée cliquable** (zéro tutoriel modal forcé). | Onboarding | Prouve la valeur du produit en 30 secondes au Jour 1. |
| **13** | **Utiliser des visualisations rigoureuses liées aux clips vidéo** (courbes + marqueurs, barres horizontales + sparklines, minimap ; chaque stat renvoie vers les clips). | Data / Coach | Crédibilise Ascend auprès des hauts elo et des coachs d’équipe. |
| **14** | **Séparer proprement l’espace SoloQ et l’espace Équipe/Coach** (switch d’espace rapide, densités adaptées). | Architecture | Garde l’app claire pour le joueur solo et puissante pour un staff. |
| **15** | **Sur le site vitrine : montrer la vraie review annotée interactive dans le Hero + lever les 4 objections LoL** (sans Overwolf, 0 impact FPS, conforme Riot, démo web sans compte). | Conversion | Transforme la curiosité en téléchargement qualifié. |

---

### Les erreurs à éviter absolument

1. **Refaire un « beau SaaS générique » juste avec une nouvelle couleur.** Remplacer le violet Tailwind par de l’or tout en gardant les mêmes bento grids, les mêmes cartes `rounded-2xl`, les mêmes icônes Lucide en pilules et les mêmes titres en dégradé produira… du « AI slop doré ». Le changement doit être **structurel** (densité, filets, artefacts métier, typographie, micro-interactions).
2. **Sur-animer l’app desktop pour « prouver » le polish.** Des animations de 400–600 ms sur les changements de vue, les filtres ou les sauts de clips détruisent la sensation de rapidité au bout de 10 minutes. Le vrai polish est sec, rapide et souvent invisible.
3. **Mélanger la couleur de marque `gold` avec la sévérité `?` / `?!`.** Si l’or sert à la fois pour les boutons actifs, les onglets sélectionnés et les imprécisions de jeu, la hiérarchie pré-attentive s’effondre.
4. **Céder à la gamification infantile (streaks punitifs, badges fantaisistes, mascottes, faux rangs).** Chez les joueurs tryhard de LoL, cela fait perdre immédiatement toute crédibilité « pro ».
5. **Traiter les thèmes `navy` et `forest` comme des thèmes colorés saturés.** Un fond bleu marine trop saturé ou vert sapin vif jure horriblement avec les splash arts/icônes multicolores de League of Legends et fatigue les yeux. Ces thèmes doivent rester des **sombres quasi-neutres subtilement teintés**.
6. **Imposer la complexité « Coach/Staff » aux joueurs SoloQ (ou brider les coachs avec des vues trop simplistes).** Deux contextes d’usage très différents dans une même app exigent deux espaces dédiés partageant le même design system.
7. **Lancer un site vitrine qui parle d’« IA révolutionnaire » sans montrer une vraie review cliquable.** Les joueurs LoL sont saturés de promesses IA vides ; seule la démonstration concrète d’une erreur bien diagnostiquée sur une vraie game convertit.

---

### Critique constructive de la direction « Annotated Game » : quoi garder, renforcer ou modifier

La direction choisie (*annotated game* + glyphes d’échecs `??` `?` `?!` `·` + Sofia Sans + 4 thèmes sombres) est **excellente stratégiquement**. Elle répond exactement au problème d’identité : elle marie la **rigueur intellectuelle des échecs** (Lichess/Chess.com, univers très respecté des joueurs compétitifs) avec la **tension tactique de League of Legends**, tout en offrant un angle visuel radicalement différent de Mobalytics, Blitz et OP.GG.

Voici concrètement ce qu’il faut **garder**, **ajouter** et **ajuster** pour l’amener à un niveau exceptionnel :

#### Ce qu’il faut garder et pousser encore plus loin
- **La métaphore de la « partie annotée » comme fil conducteur intégral.** Ne pas la limiter à de petites icônes dans un coin du lecteur vidéo : en faire la grammaire de toute l’app — une **feuille de match annotée** (comme une notation PGN d’échecs adaptée au MOBA : timestamp + phase + glyphe + description factuelle en une ligne), des **mini-frises d’annotations** directement visibles dans chaque ligne de l’historique de matchs (on voit d’un coup d’œil la « signature d’erreurs » d’une game avant même de l’ouvrir), et des **fiches exportables** pour Discord/coaching.
- **Sofia Sans comme pilier typographique.** C’est un très bon choix, mais il faut absolument charger et exploiter **au moins deux chasses** (`Sofia Sans` + `Sofia Sans Condensed` ou `SemiCondensed`) + `tabular-nums`, sinon on perd la moitié de ce qui la rend unique.

#### Ce qu’il faut ajouter
1. **Un glyphe positif sobre (ex. `!` ou `!!` — « Coup clé / Bonne décision ») ou au minimum un marqueur d’exécution réussie lié à l’objectif de session.**  
   *Pourquoi :* Aujourd’hui la gamme `??`, `?`, `?!`, `·` ne couvre que les erreurs et les coups neutres. Psychologiquement (théorie de l’autodétermination — besoin de compétence) et pédagogiquement (coaching esport), un joueur progresse plus vite et revient plus volontiers quand il voit aussi **ce qu’il a bien exécuté** (ex. : `!` sur un bon timing de reset, un dive propre ou le respect de son objectif de session). Attention à rester strict et rare sur `!` (style Lichess/coach exigeant, pas la distribution gratuite de « Brilliant!! » façon Chess.com qui finit par perdre son sens).
2. **Une police monospace technique en binôme discret (ou usage strict des chiffres tabulaires + style code pour les métadonnées).**  
   Associer Sofia Sans à une monospace fine et sobre (ex. *JetBrains Mono* ou *IBM Plex Mono*, uniquement pour les timestamps `14:22`, raccourcis clavier `kbd`, numéros de patch `14.23` et glyphes `??`/`?!` si les glyphes sont stylisés comme des tampons typographiques) renforce immédiatement le côté « instrument d’analyse / feuille d’annotation » et augmente l’écart avec l’AI slop. *(À tester visuellement : si Sofia Sans en `tabular-nums` suffit pour les chiffres, garder la monospace uniquement pour les timestamps/glyphes afin d’éviter trop de polices.)*
3. **Un mode « Feuille de match / Carnet de coach » (annotations manuelles + automatiques unifiées).**  
   Permettre au joueur ou au coach d’apposer ses propres annotations sur la même grammaire que l’analyse automatique (avec une distinction visuelle subtile entre détection auto et note humaine/coach) transforme Ascend en véritable standard de travail d’équipe.
4. **Une signature matérielle subtile d’« encre et grille de notation ».**  
   De très fins repères gradués sur la timeline (façon règle de précision ou ruban temporel de montage vidéo), des filets nets de 1 px et des étiquettes de phases (`EARLY 0–14m`, `MID 14–25m`, `LATE 25m+`) ancrent la direction « annotated game » dans quelque chose de tangible et d’unique.

#### Ce qu’il faut modifier ou recadrer
1. **Rendre `black/gray` (Obsidian/Graphite) ou `navy` le thème par défaut — et faire de `gold` un thème de caractère soigneusement calibré plutôt qu’un piège chromatique.**  
   *Pourquoi :* Un thème par défaut `black/gray` avec des touches d’or très parcimonieuses (accent de marque minimal) ou `navy` très sombre offre le contraste le plus neutre possible pour les glyphes `??` `?` `?!` et les visuels colorés de LoL. Si `gold` signifie « fonds brun-or chauds + accent or », il faut le calibrer avec une très faible saturation de surface (charbon chaud / bronze sombre) pour qu’il reste élégant et n’entre jamais en collision avec les glyphes d’avertissement `?` / `?!`.
2. **Ne pas utiliser le même symbole visuel sans distinction de poids entre `??`, `?` et `?!`.**  
   À petite taille (sur une timeline de 35 minutes), `?` et `?!` peuvent se confondre au premier coup d’œil. Recommandation :
   - Sur la **timeline vidéo** : encoder par **hauteur de barre + couleur + forme de tête** (ex. : barre haute cramoisie pour `??`, moyenne ambrée pour `?`, courte sable/ocre pour `?!`, micro-point discret pour `·` masquable par défaut).
   - Dans la **liste d’annotations et le lecteur** : afficher le **glyphe typographique complet** (`??`, `?`, `?!`, `·`) dans un micro-cartouche net (pas une grosse pilule ronde) pour une lecture immédiate et iconique.
3. **Définir une hiérarchie claire des 4 thèmes comme « surfaces neutres teintées » (et non 4 palettes arc-en-ciel).**  
   Les 4 thèmes (`black/gray`, `gold`, `navy`, `forest`) doivent partager **100 % des tokens de typographie, d’espacement, de bordures et de sévérité** ; seule la teinte subtile du substrat (chroma très bas en OKLCH) et l’accent d’interaction principal changent. C’est la garantie d’un système maintenable, cohérent entre Electron, PWA et site vitrine, et irréprochable sur le plan optique.

---

## Bibliographie et sources vérifiées

### Études académiques et recherche empirique
- **Cleveland, W. S., & McGill, R. (1984).** *Graphical Perception: Theory, Experimentation, and Application to the Development of Graphical Methods.* Journal of the American Statistical Association. [DOI: 10.1080/01621459.1984.10478080](https://doi.org/10.1080/01621459.1984.10478080)
- **Fogg, B. J. (2002).** *Stanford Guidelines for Web Credibility.* Stanford Persuasive Technology Lab. [credibility.stanford.edu/guidelines.html](https://credibility.stanford.edu/guidelines.html)
- **Kivetz, R., Urminsky, O., & Zheng, Y. (2006).** *The Goal-Gradient Hypothesis Resurrected: Purchase Acceleration, Illusionary Goal Progress, and Customer Retention.* Journal of Marketing Research. [DOI: 10.1509/jmkr.43.1.39](https://doi.org/10.1509/jmkr.43.1.39)
- **Kurosu, M., & Kashimura, K. (1995).** *Apparent usability vs. inherent usability: experimental analysis on the determinants of the apparent usability.* CHI '95. [DOI: 10.1145/223355.223680](https://doi.org/10.1145/223355.223680)
- **Lindgaard, G., Fernandes, G., Dudek, C., & Brown, J. (2006).** *Attention web designers: You have 50 milliseconds to make a good first impression!* Behaviour & Information Technology. [DOI: 10.1080/01449290500330448](https://doi.org/10.1080/01449290500330448)
- **Nunes, J. C., & Drèze, X. (2006).** *The Endowed Progress Effect: How Artificial Advancement Increases Effort.* Journal of Consumer Research. [DOI: 10.1086/500480](https://doi.org/10.1086/500480)
- **Piepenbrock, C., Mayr, S., Mund, I., & Buchner, A. (2013).** *Positive display polarity is advantageous for both younger and older adults.* Ergonomics. [DOI: 10.1080/00140139.2013.790485](https://doi.org/10.1080/00140139.2013.790485)
- **Ryan, R. M., & Deci, E. L. (2000).** *Self-determination theory and the facilitation of intrinsic motivation, social development, and well-being.* American Psychologist. [DOI: 10.1037/0003-066X.55.1.68](https://doi.org/10.1037/0003-066X.55.1.68)
- **Tractinsky, N., Katz, A. S., & Ikar, D. (2000).** *What is beautiful is usable.* Interacting with Computers. [DOI: 10.1016/S0953-5438(00)00031-X](https://doi.org/10.1016/S0953-5438(00)00031-X)
- **Tuch, A. N., Presslaber, E. E., Stöcklin, M. K., Opwis, K., & Bargas-Avila, J. A. (2012).** *The role of visual complexity and prototypicality regarding first impression of websites.* Int. Journal of Human-Computer Studies. [DOI: 10.1016/j.ijhcs.2012.06.003](https://doi.org/10.1016/j.ijhcs.2012.06.003)

### Recherche UX, standards et ouvrages de référence
- **Nielsen Norman Group (NN/g) :**
  - [The Aesthetic-Usability Effect](https://www.nngroup.com/articles/aesthetic-usability-effect/)
  - [Visual Hierarchy in UX](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/)
  - [Preattentive Attributes in Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/)
  - [Response Times: The 3 Important Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)
  - [Designing Empty States in Complex Applications](https://www.nngroup.com/articles/empty-states/)
  - [Mobile App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)
  - [A Theory of User Delight](https://www.nngroup.com/articles/theory-user-delight/)
  - [Dark Mode vs. Light Mode](https://www.nngroup.com/articles/dark-mode/) & [Dark Mode: How Users Think About It](https://www.nngroup.com/articles/dark-mode-users-think-about-it/)
- **Baymard Institute :** [baymard.com](https://baymard.com/)
- **Laws of UX (Doherty & Thadani, IBM 1982) :** [Doherty Threshold](https://lawsofux.com/doherty-threshold/)
- **W3C & Accessibilité :** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) ; [APCA Contrast](https://apcacontrast.com/)
- **Google Material Design :** [Material Design 2 — Dark Theme](https://m2.material.io/design/color/dark-theme) ; [Material Design 3](https://m3.material.io/)
- **Ouvrages cités :**
  - Colin Ware, *Information Visualization: Perception for Design* (Morgan Kaufmann, 2020)
  - Edward R. Tufte, *The Visual Display of Quantitative Information* (Graphics Press, 1983/2001)
  - Stephen Few, *Information Dashboard Design* (Analytics Press, 2006/2013) & *Show Me the Numbers* (2012)
  - Celia Hodent, *The Gamer's Brain: How Neuroscience and UX Can Impact Video Game Design* (CRC Press, 2017)

### Design engineering, typographie et références produit/gaming
- **Linear :** [How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui)
- **Rauno Freiberg :** [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design)
- **Emil Kowalski :** [Why Custom Easing / Great Animations](https://emilkowal.ski/ui/great-animations) & [7 Practical Animation Tips](https://emilkowal.ski/ui/7-practical-animation-tips)
- **Raycast :** [raycast.com](https://www.raycast.com/)
- **Riot Games Technology :** [Under the Hood of the League Client's Hextech UI](https://technology.riotgames.com/news/under-hood-league-client%E2%80%99s-hextech-ui)
- **Quantic Foundry :** [Gamer Motivation Model](https://quanticfoundry.com/)
- **Google Fonts :** [Sofia Sans (Lettersoup)](https://fonts.google.com/specimen/Sofia+Sans)
- **Références d’annotation de parties :** [Lichess](https://lichess.org/) ; [Chess.com](https://www.chess.com/)
